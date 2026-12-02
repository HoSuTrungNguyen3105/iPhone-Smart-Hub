"""FastAPI backend (tuỳ chọn) cho iPhone Smart Hub.

Phục vụ hai mục đích:
  1. Serve thư mục `web/` tĩnh để có cùng origin khi deploy.
  2. Cung cấp API cho Phase 2: proxy thời tiết, gọi AI qua server (giấu key),
     đồng bộ Shortcut/Workflow.

Phase 1 của frontend KHÔNG phụ thuộc backend này: mở `web/index.html` bằng một
static server là đủ. Các endpoint ở đây chưa được nối vào giao diện Phase 1.
"""
from __future__ import annotations

import urllib.error
import urllib.parse
import urllib.request
from typing import Any, Literal

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from . import __version__, storage
from .ai import AIError, complete
from .config import WEB_DIR, settings

app = FastAPI(
    title=settings.app_name,
    version=__version__,
    description="API tuỳ chọn cho iPhone Smart Hub. API key chỉ tồn tại ở server.",
    docs_url="/api/docs",
    openapi_url="/api/openapi.json",
)

if settings.cors_origins:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=list(settings.cors_origins),
        allow_credentials=False,
        allow_methods=["GET", "POST", "PUT", "DELETE"],
        allow_headers=["Content-Type"],
    )


class ShortcutPayload(BaseModel):
    id: str | None = None
    name: str = Field(min_length=1, max_length=80)
    description: str = Field(default="", max_length=400)
    category: str = Field(default="Custom", max_length=40)
    favorite: bool = False
    shortcutName: str = Field(default="", max_length=120)
    runUrl: str = Field(default="", max_length=500)


class WorkflowPayload(BaseModel):
    id: str | None = None
    title: str = Field(min_length=1, max_length=120)
    description: str = Field(default="", max_length=400)
    prompt: str = Field(default="", max_length=1200)
    blocks: list[dict[str, Any]] = Field(default_factory=list)
    confidence: float | None = None


class AIRequest(BaseModel):
    text: str = Field(min_length=1, max_length=20000)
    task: Literal["summarize", "translate", "analyze"] = "summarize"


@app.get("/api/health")
def health() -> dict[str, Any]:
    return {
        "status": "ok",
        "version": __version__,
        "environment": settings.environment,
        "ai": {
            "provider": settings.ai_provider,
            "configured": settings.ai_ready,
            "mock_allowed": settings.ai_mock,
        },
        "storage": {"driver": "json", **storage.stats()},
        "web_dir": str(WEB_DIR),
        "web_available": WEB_DIR.is_dir(),
    }


@app.get("/api/weather")
def weather(
    lat: float = Query(..., ge=-90, le=90),
    lon: float = Query(..., ge=-180, le=180),
    label: str = Query("Vị trí", max_length=60),
) -> dict[str, Any]:
    """Proxy Open-Meteo để tránh CORS và giữ một điểm gọi mạng duy nhất."""
    query = urllib.parse.urlencode(
        {
            "latitude": lat,
            "longitude": lon,
            "current": "temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m",
            "daily": "temperature_2m_max,temperature_2m_min",
            "timezone": "auto",
            "forecast_days": 1,
        }
    )
    url = f"https://api.open-meteo.com/v1/forecast?{query}"
    try:
        with urllib.request.urlopen(url, timeout=8) as response:
            payload = __import__("json").loads(response.read().decode("utf-8"))
    except (urllib.error.URLError, TimeoutError) as exc:
        raise HTTPException(status_code=502, detail=f"Không lấy được dữ liệu thời tiết: {exc}") from exc
    current = payload.get("current") or {}
    daily = payload.get("daily") or {}
    return {
        "label": label,
        "temperature": current.get("temperature_2m"),
        "feelsLike": current.get("apparent_temperature"),
        "humidity": current.get("relative_humidity_2m"),
        "wind": current.get("wind_speed_10m"),
        "weatherCode": current.get("weather_code"),
        "high": (daily.get("temperature_2m_max") or [None])[0],
        "low": (daily.get("temperature_2m_min") or [None])[0],
        "fetchedAt": __import__("datetime").datetime.now(__import__("datetime").timezone.utc).isoformat(),
    }


@app.post("/api/ai/complete")
def ai_complete(payload: AIRequest) -> JSONResponse:
    if not settings.ai_ready and not settings.ai_mock:
        raise HTTPException(
            status_code=503,
            detail="Chưa cấu hình AI. Đặt AI_PROVIDER và API key trong .env của server.",
        )
    try:
        result = complete(payload.text, payload.task)
    except AIError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc
    return JSONResponse({**result, "task": payload.task})


@app.get("/api/shortcuts")
def list_shortcuts() -> dict[str, Any]:
    return {"items": storage.list_items("shortcuts")}


@app.post("/api/shortcuts", status_code=201)
def add_shortcut(payload: ShortcutPayload) -> dict[str, Any]:
    item = payload.model_dump()
    item["id"] = item.get("id") or f"sc-{__import__('uuid').uuid4().hex[:10]}"
    storage.append_item("shortcuts", item)
    return item


@app.delete("/api/shortcuts/{item_id}")
def delete_shortcut(item_id: str) -> dict[str, bool]:
    if not storage.delete_item("shortcuts", item_id):
        raise HTTPException(status_code=404, detail="Không tìm thấy Shortcut")
    return {"deleted": True}


@app.get("/api/workflows")
def list_workflows() -> dict[str, Any]:
    return {"items": storage.list_items("workflows")}


@app.post("/api/workflows", status_code=201)
def add_workflow(payload: WorkflowPayload) -> dict[str, Any]:
    item = payload.model_dump()
    item["id"] = item.get("id") or f"wf-{__import__('uuid').uuid4().hex[:10]}"
    storage.append_item("workflows", item)
    return item


@app.delete("/api/workflows/{item_id}")
def delete_workflow(item_id: str) -> dict[str, bool]:
    if not storage.delete_item("workflows", item_id):
        raise HTTPException(status_code=404, detail="Không tìm thấy workflow")
    return {"deleted": True}


if WEB_DIR.is_dir():
    app.mount("/", StaticFiles(directory=str(WEB_DIR), html=True), name="web")
