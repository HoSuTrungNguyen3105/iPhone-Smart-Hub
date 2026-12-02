"""Cấu hình đọc từ biến môi trường (không bao giờ đọc key từ frontend)."""
from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
REPO_ROOT = BASE_DIR.parent
WEB_DIR = Path(os.environ.get("SMART_HUB_WEB_DIR", REPO_ROOT / "web")).resolve()
DATA_DIR = Path(os.environ.get("SMART_HUB_DATA_DIR", BASE_DIR / "data")).resolve()


def _bool(name: str, default: bool = False) -> bool:
    raw = os.environ.get(name)
    if raw is None:
        return default
    return raw.strip().lower() in {"1", "true", "yes", "on"}


def _int(name: str, default: int) -> int:
    try:
        return int(os.environ.get(name, default))
    except (TypeError, ValueError):
        return default


@dataclass(frozen=True)
class Settings:
    app_name: str = "iPhone Smart Hub API"
    version: str = "1.0.0-phase1"
    environment: str = field(default_factory=lambda: os.environ.get("SMART_HUB_ENV", "development"))
    # AI
    ai_provider: str = field(default_factory=lambda: os.environ.get("AI_PROVIDER", "none").strip().lower())
    openai_api_key: str = field(default_factory=lambda: os.environ.get("OPENAI_API_KEY", "").strip())
    openai_model: str = field(default_factory=lambda: os.environ.get("OPENAI_MODEL", "gpt-4o-mini"))
    anthropic_api_key: str = field(default_factory=lambda: os.environ.get("ANTHROPIC_API_KEY", "").strip())
    anthropic_model: str = field(default_factory=lambda: os.environ.get("ANTHROPIC_MODEL", "claude-3-5-sonnet-latest"))
    gemini_api_key: str = field(default_factory=lambda: os.environ.get("GEMINI_API_KEY", "").strip())
    gemini_model: str = field(default_factory=lambda: os.environ.get("GEMINI_MODEL", "gemini-1.5-flash"))
    ai_timeout_seconds: int = field(default_factory=lambda: _int("AI_TIMEOUT_SECONDS", 30))
    ai_mock: bool = field(default_factory=lambda: _bool("AI_MOCK", True))
    # Cho phép trình duyệt gọi API từ domain khác (khi tách frontend/backend).
    cors_origins: tuple[str, ...] = field(
        default_factory=lambda: tuple(
            origin.strip()
            for origin in os.environ.get("CORS_ORIGINS", "").split(",")
            if origin.strip()
        )
    )
    max_text_chars: int = field(default_factory=lambda: _int("MAX_TEXT_CHARS", 8000))

    @property
    def ai_ready(self) -> bool:
        if self.ai_provider == "openai":
            return bool(self.openai_api_key)
        if self.ai_provider == "anthropic":
            return bool(self.anthropic_api_key)
        if self.ai_provider == "gemini":
            return bool(self.gemini_api_key)
        return False


settings = Settings()
