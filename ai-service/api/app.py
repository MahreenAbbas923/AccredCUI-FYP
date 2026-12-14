"""Internal FastAPI application for the AccredCUI AI service.

Run (from ai-service, after `pip install -r requirements-api.txt`):
    uvicorn api.app:app --host 127.0.0.1 --port 8001
Only the AccredCUI backend should call it; every endpoint except /health requires the X-Internal-Key header.
"""
import hmac
from contextlib import asynccontextmanager
from typing import Optional

from fastapi import Depends, FastAPI, Header, Query, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from .runtime import Runtime
from .schemas import GenerateRequest, RefineRequest, TopicRequest, ValidateRequest
from .service import AIService, ServiceError
from .settings import load_settings


def create_app(service=None):
    state = {"service": service}

    @asynccontextmanager
    async def lifespan(_app):
        if state["service"] is None:
            settings = load_settings()
            state["service"] = AIService(Runtime(settings).load())
        yield

    app = FastAPI(title="AccredCUI AI service", version="1.0", lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)

    def get_service():
        return state["service"]

    def authorize(x_internal_key: Optional[str] = Header(default=None)):
        expected = state["service"].settings.service_key
        if not x_internal_key or not hmac.compare_digest(x_internal_key.encode(), expected.encode()):
            raise ServiceError(401, "UNAUTHORIZED", "Missing or invalid internal service key.")

    @app.exception_handler(ServiceError)
    async def service_error(_request: Request, error: ServiceError):
        headers = {"Retry-After": str(int(error.retry_after))} if error.retry_after else None
        return JSONResponse(error.body(), status_code=error.status, headers=headers)

    @app.exception_handler(RequestValidationError)
    async def validation_error(_request: Request, error: RequestValidationError):
        fields = {".".join(str(p) for p in item["loc"][1:]) or "body": item["msg"] for item in error.errors()}
        return JSONResponse({"error": {"code": "INVALID_REQUEST", "message": "The request is invalid.", "fields": fields}}, status_code=422)

    @app.exception_handler(Exception)
    async def unexpected_error(_request: Request, error: Exception):
        return JSONResponse({"error": {"code": "INTERNAL_ERROR", "message": f"Unexpected AI service error ({type(error).__name__})."}}, status_code=500)

    protected = [Depends(authorize)]

    @app.get("/health")
    def health(service: AIService = Depends(get_service)):
        return service.health()

    @app.get("/ready", dependencies=protected)
    def ready(service: AIService = Depends(get_service)):
        report = service.readiness()
        return JSONResponse(report, status_code=200 if report["ready"] else 503)

    @app.get("/cdfs", dependencies=protected)
    def list_cdfs(program: Optional[str] = Query(default=None, max_length=10), course: Optional[str] = Query(default=None, max_length=12),
                  service: AIService = Depends(get_service)):
        return service.list_cdfs(program, course)

    @app.get("/cdfs/lookup", dependencies=protected)
    def find_cdf(course: str = Query(max_length=12), program: str = Query(max_length=10), version: Optional[str] = Query(default=None, max_length=10),
                 service: AIService = Depends(get_service)):
        return service.find_cdf(course.upper(), program.upper(), version)

    @app.get("/cdfs/{document_id}", dependencies=protected)
    def get_cdf(document_id: str, service: AIService = Depends(get_service)):
        if not document_id.isalnum() or len(document_id) > 64:
            raise ServiceError(404, "CDF_NOT_FOUND", "No institutional CDF with this identifier.")
        return service.get_cdf(document_id)

    @app.post("/topics", dependencies=protected)
    def topics(body: TopicRequest, service: AIService = Depends(get_service)):
        return service.topics(body)

    @app.post("/generate", dependencies=protected)
    def generate(body: GenerateRequest, service: AIService = Depends(get_service)):
        return service.generate(body)

    @app.post("/validate", dependencies=protected)
    def validate(body: ValidateRequest, service: AIService = Depends(get_service)):
        return service.validate(body)

    @app.post("/refine", dependencies=protected)
    def refine(body: RefineRequest, service: AIService = Depends(get_service)):
        return service.refine(body)

    return app


app = create_app()
