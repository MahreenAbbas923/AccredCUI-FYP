import json
import os
import re
import time
from dataclasses import dataclass, field
from pathlib import Path

from knowledge.database import read_env

ENV_FILE = Path(__file__).resolve().parent.parent / ".env"
KEY_PATTERN = re.compile(r"AIza[0-9A-Za-z_\-]{20,}")
TRANSIENT_CODES = {500, 502, 503, 504}


class ProviderError(Exception):
    kind = "provider_error"
    retryable = False


class ConfigurationError(ProviderError):
    kind = "configuration"


class QuotaExceededError(ProviderError):
    kind = "quota_exhausted"


class RateLimitError(ProviderError):
    kind = "rate_limited"
    retryable = True


class ProviderTimeoutError(ProviderError):
    kind = "timeout"
    retryable = True


class ProviderUnavailableError(ProviderError):
    kind = "unavailable"
    retryable = True


class InvalidResponseError(ProviderError):
    kind = "invalid_response"


@dataclass
class ProviderResult:
    text: str
    provider: str
    model: str
    usage: dict = field(default_factory=dict)
    latency_ms: int = 0
    attempts: int = 1


def sanitize(message, secret=None):
    message = str(message)
    if secret:
        message = message.replace(secret, "***")
    return KEY_PATTERN.sub("***", message)


def settings_from_env(path=ENV_FILE):
    values = dict(read_env(path))
    values.update({k: v for k, v in os.environ.items() if k.startswith("GEMINI_")})
    return values


def retry_delay(error):
    text = json.dumps(getattr(error, "details", None) or {}, default=str)
    match = re.search(r'"retryDelay":\s*"(\d+(?:\.\d+)?)s"', text)
    return float(match.group(1)) if match else None


def classify(error, secret=None):
    if isinstance(error, ProviderError):
        return error
    code = getattr(error, "code", None)
    message = sanitize(getattr(error, "message", None) or error, secret)
    details = json.dumps(getattr(error, "details", None) or {}, default=str)
    if code == 429:
        if re.search(r"PerDay|per day|limit:\s*0\b", details + message, re.IGNORECASE):
            return QuotaExceededError(f"Gemini quota exhausted for today: {message}")
        failure = RateLimitError(f"Gemini rate limit reached: {message}")
        failure.delay = retry_delay(error)
        return failure
    if code in (401, 403):
        return ConfigurationError(f"Gemini rejected the API key or permission ({code}). Check GEMINI_API_KEY.")
    if code == 404:
        return ConfigurationError(f"Gemini model not found or not available to this key: {message}. Run: python main.py gemini-check")
    if code == 400:
        return ProviderError(f"Gemini rejected the request (400): {message}")
    if code in TRANSIENT_CODES:
        return ProviderUnavailableError(f"Gemini service error ({code}): {message}")
    if "timeout" in type(error).__name__.lower() or "timed out" in message.lower():
        return ProviderTimeoutError(f"Gemini request timed out: {message}")
    return ProviderError(f"Gemini request failed: {message}")


def gemini_config(system, schema, max_output_tokens, temperature, thinking_budget):
    from google.genai import types

    config = {"system_instruction": system, "response_mime_type": "application/json", "response_schema": schema,
              "max_output_tokens": max_output_tokens, "temperature": temperature}
    if thinking_budget is not None:
        config["thinking_config"] = types.ThinkingConfig(thinking_budget=thinking_budget)
    return types.GenerateContentConfig(**config)


def gemini_client(api_key, timeout_seconds):
    from google import genai
    from google.genai import types

    options = types.HttpOptions(timeout=int(timeout_seconds * 1000), retry_options=types.HttpRetryOptions(attempts=1))
    return genai.Client(api_key=api_key, http_options=options)


class GeminiProvider:
    name = "gemini"

    def __init__(self, api_key, model, timeout_seconds=90, max_attempts=3, backoff_seconds=2.0, max_backoff_seconds=60.0,
                 thinking_budget=None, client=None, config_builder=gemini_config, sleep=time.sleep):
        if not api_key:
            raise ConfigurationError("GEMINI_API_KEY is not set in ai-service/.env")
        if not model:
            raise ConfigurationError("GEMINI_MODEL is not set in ai-service/.env; run python main.py gemini-check to see available models")
        self._api_key = api_key
        self.model = model
        self.timeout_seconds = timeout_seconds
        self.max_attempts = max(1, max_attempts)
        self.backoff_seconds = backoff_seconds
        self.max_backoff_seconds = max_backoff_seconds
        self.thinking_budget = thinking_budget
        self._client = client
        self._config_builder = config_builder
        self._sleep = sleep

    @classmethod
    def from_env(cls, path=ENV_FILE, model=None, **kwargs):
        values = settings_from_env(path)
        budget = values.get("GEMINI_THINKING_BUDGET")
        return cls(values.get("GEMINI_API_KEY"), model or values.get("GEMINI_MODEL"),
                   timeout_seconds=float(values.get("GEMINI_TIMEOUT_SECONDS") or 90),
                   max_attempts=int(values.get("GEMINI_MAX_ATTEMPTS") or 3),
                   thinking_budget=int(budget) if budget not in (None, "") else None, **kwargs)

    @property
    def client(self):
        if self._client is None:
            self._client = gemini_client(self._api_key, self.timeout_seconds)
        return self._client

    def describe(self):
        return {"name": self.name, "model": self.model, "timeout_seconds": self.timeout_seconds, "max_attempts": self.max_attempts,
                "thinking_budget": self.thinking_budget}

    def generate(self, system, prompt, schema, max_output_tokens=8192, temperature=0.2):
        config = self._config_builder(system, schema, max_output_tokens, temperature, self.thinking_budget)
        last = None
        for attempt in range(1, self.max_attempts + 1):
            started = time.monotonic()
            try:
                response = self.client.models.generate_content(model=self.model, contents=prompt, config=config)
            except Exception as error:
                last = classify(error, self._api_key)
                if not last.retryable or attempt == self.max_attempts:
                    raise last from None
                delay = getattr(last, "delay", None) or self.backoff_seconds * (2 ** (attempt - 1))
                self._sleep(min(delay, self.max_backoff_seconds))
                continue
            latency = int((time.monotonic() - started) * 1000)
            return ProviderResult(text=self._text(response), provider=self.name, model=self.model, usage=self._usage(response),
                                  latency_ms=latency, attempts=attempt)
        raise last

    def _text(self, response):
        candidates = getattr(response, "candidates", None) or []
        reason = str(getattr(candidates[0], "finish_reason", "") or "") if candidates else ""
        text = getattr(response, "text", None)
        if "MAX_TOKENS" in reason:
            raise InvalidResponseError("Gemini stopped at the output token limit; the JSON is incomplete. Increase --max-output-tokens.")
        if not text:
            raise InvalidResponseError(f"Gemini returned no text (finish reason: {reason or 'unknown'}).")
        return text

    @staticmethod
    def _usage(response):
        meta = getattr(response, "usage_metadata", None)
        if meta is None:
            return {}
        names = {"prompt_tokens": "prompt_token_count", "output_tokens": "candidates_token_count", "thinking_tokens": "thoughts_token_count",
                 "total_tokens": "total_token_count"}
        return {key: getattr(meta, attr) for key, attr in names.items() if getattr(meta, attr, None) is not None}

    def list_models(self):
        models = []
        for model in self.client.models.list():
            actions = list(getattr(model, "supported_actions", None) or [])
            models.append({"name": (model.name or "").removeprefix("models/"), "display_name": getattr(model, "display_name", None),
                           "input_token_limit": getattr(model, "input_token_limit", None), "output_token_limit": getattr(model, "output_token_limit", None),
                           "thinking": getattr(model, "thinking", None), "generate_content": "generateContent" in actions})
        return models

    def check(self, ping=False):
        try:
            models = self.list_models()
        except Exception as error:
            raise classify(error, self._api_key) from None
        usable = [m for m in models if m["generate_content"]]
        report = {"connected": True, "configured_model": self.model, "configured_model_available": any(m["name"] == self.model for m in usable),
                  "generate_content_models": usable,
                  "flash_candidates": [m["name"] for m in usable if "flash" in m["name"] and "image" not in m["name"] and "tts" not in m["name"]]}
        if ping and report["configured_model_available"]:
            from google.genai import types
            started = time.monotonic()
            try:
                response = self.client.models.generate_content(model=self.model, contents="Reply with the single word OK.",
                                                               config=types.GenerateContentConfig(max_output_tokens=16, temperature=0))
            except Exception as error:
                raise classify(error, self._api_key) from None
            report["ping"] = {"text": (getattr(response, "text", "") or "").strip()[:20], "latency_ms": int((time.monotonic() - started) * 1000),
                              "usage": self._usage(response)}
        return report
