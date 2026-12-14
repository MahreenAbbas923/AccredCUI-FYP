"""Configuration of the internal AI service API, read from ai-service/.env and the environment."""
import os
from dataclasses import dataclass
from pathlib import Path

from generation.providers import read_env

ROOT = Path(__file__).resolve().parents[1]
ENVIRONMENTS = ("development", "test", "production")
RETRIEVAL_MODES = ("hybrid", "bm25", "semantic")


class SettingsError(ValueError):
    pass


@dataclass(frozen=True)
class Settings:
    service_key: str
    environment: str = "production"
    processed_dir: Path = ROOT / "data" / "processed"
    retrieval_source: str = "local"
    retrieval_mode: str = "hybrid"
    request_timeout_seconds: float = 150.0
    mock_provider: bool = False
    max_refine_attempts: int = 2

    @property
    def mock_allowed(self):
        return self.environment in ("development", "test")


def _number(values, name, default, low, high, cast=float):
    raw = values.get(name)
    try:
        value = cast(raw) if raw not in (None, "") else default
    except ValueError:
        raise SettingsError(f"{name} must be a number")
    if not low <= value <= high:
        raise SettingsError(f"{name} must be between {low} and {high}")
    return value


def load_settings(overrides=None):
    values = {**read_env(ROOT / ".env"), **{k: v for k, v in os.environ.items() if k.startswith("AI_")}, **(overrides or {})}
    key = (values.get("AI_SERVICE_KEY") or "").strip()
    if len(key) < 24:
        raise SettingsError("AI_SERVICE_KEY must be set to a random value of at least 24 characters")
    environment = (values.get("AI_ENVIRONMENT") or "production").strip().lower()
    if environment not in ENVIRONMENTS:
        raise SettingsError(f"AI_ENVIRONMENT must be one of {', '.join(ENVIRONMENTS)}")
    source = (values.get("AI_RETRIEVAL_SOURCE") or "local").strip().lower()
    if source not in ("local", "db"):
        raise SettingsError("AI_RETRIEVAL_SOURCE must be local or db")
    mode = (values.get("AI_RETRIEVAL_MODE") or "hybrid").strip().lower()
    if mode not in RETRIEVAL_MODES:
        raise SettingsError(f"AI_RETRIEVAL_MODE must be one of {', '.join(RETRIEVAL_MODES)}")
    mock = str(values.get("AI_MOCK_PROVIDER") or "").strip().lower() in ("1", "true", "yes")
    if mock and environment == "production":
        raise SettingsError("AI_MOCK_PROVIDER is only allowed when AI_ENVIRONMENT is development or test")
    processed = Path(values.get("AI_PROCESSED_DIR") or ROOT / "data" / "processed")
    return Settings(service_key=key, environment=environment, processed_dir=processed, retrieval_source=source, retrieval_mode=mode,
                    request_timeout_seconds=_number(values, "AI_REQUEST_TIMEOUT_SECONDS", 150.0, 10, 600),
                    mock_provider=mock, max_refine_attempts=int(_number(values, "AI_MAX_REFINE_ATTEMPTS", 2, 0, 2, int)))
