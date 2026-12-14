"""HTTP adapter tests. They need fastapi and httpx (pip install -r requirements-api.txt httpx) and skip otherwise."""
import unittest
from types import SimpleNamespace

try:
    from fastapi.testclient import TestClient
    from api.app import create_app
    from api.service import ServiceError
except ImportError:  # pragma: no cover
    TestClient = None

KEY = "k" * 32


class FakeService:
    settings = SimpleNamespace(service_key=KEY)

    def __init__(self):
        self.calls = []

    def health(self):
        return {"status": "ok"}

    def readiness(self):
        return {"ready": True}

    def list_cdfs(self, program, course):
        self.calls.append(("list", program, course))
        return {"items": []}

    def find_cdf(self, course, program, version):
        raise ServiceError(404, "CDF_NOT_FOUND", "No CDF")

    def get_cdf(self, document_id):
        return {"document": {"document_id": document_id}}

    def topics(self, body):
        return {"query": body.query}

    def generate(self, body):
        if body.course == "ZZZ999":
            raise ServiceError(429, "RATE_LIMITED", "Wait", retry_after=30)
        self.calls.append(("generate", body.mode))
        return {"status": "DRAFT - requires academic review"}

    def validate(self, body):
        return {"status": "no_issues_found"}

    def refine(self, body):
        return {"refinement": {}}


@unittest.skipIf(TestClient is None, "fastapi/httpx not installed")
class AppTests(unittest.TestCase):
    def setUp(self):
        self.service = FakeService()
        self.client = TestClient(create_app(self.service))
        self.headers = {"X-Internal-Key": KEY}

    def test_health_is_public_everything_else_needs_the_key(self):
        self.assertEqual(self.client.get("/health").json(), {"status": "ok"})
        for method, path in [("get", "/ready"), ("get", "/cdfs"), ("post", "/generate"), ("post", "/validate")]:
            response = getattr(self.client, method)(path, headers={"X-Internal-Key": "wrong"}, **({"json": {}} if method == "post" else {}))
            self.assertEqual(response.status_code, 401, path)
            self.assertEqual(response.json()["error"]["code"], "UNAUTHORIZED")
        self.assertEqual(self.client.get("/ready", headers=self.headers).status_code, 200)

    def test_request_validation_and_errors(self):
        response = self.client.post("/generate", headers=self.headers, json={"mode": "bogus", "program": "BSSE"})
        self.assertEqual(response.status_code, 422)
        self.assertEqual(response.json()["error"]["code"], "INVALID_REQUEST")
        ok = self.client.post("/generate", headers=self.headers, json={"mode": "revision", "program": "BSSE", "course": "CSE302"})
        self.assertEqual(ok.status_code, 200)
        limited = self.client.post("/generate", headers=self.headers, json={"mode": "revision", "program": "BSSE", "course": "ZZZ999"})
        self.assertEqual(limited.status_code, 429)
        self.assertEqual(limited.headers["Retry-After"], "30")
        self.assertEqual(self.client.get("/cdfs/lookup?course=CSE302&program=BSSE", headers=self.headers).status_code, 404)
        self.assertEqual(self.client.get("/cdfs/../etc", headers=self.headers).status_code, 404)

    def test_no_public_docs(self):
        self.assertEqual(self.client.get("/docs").status_code, 404)
        self.assertEqual(self.client.get("/openapi.json").status_code, 404)


if __name__ == "__main__":
    unittest.main()
