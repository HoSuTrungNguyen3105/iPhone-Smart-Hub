"""Lớp gọi nhà cung cấp AI — API key chỉ nằm ở server.

Chỉ dùng thư viện chuẩn (urllib) để backend nhẹ và dễ triển khai. Nếu chưa cấu
hình key, endpoint trả lỗi 503 rõ ràng thay vì bịa kết quả. Chế độ AI_MOCK chỉ
dùng cho phát triển giao diện và luôn được đánh dấu `mock: true` trong phản hồi.
"""
from __future__ import annotations

import json
import urllib.error
import urllib.request
from typing import Any

from .config import settings

SYSTEM_PROMPT = (
    "Bạn là trợ lý trong iPhone Smart Hub. Trả lời ngắn gọn bằng tiếng Việt, "
    "không bịa dữ liệu, và nêu rõ khi thiếu thông tin."
)


class AIError(RuntimeError):
    """Lỗi cấu hình hoặc gọi nhà cung cấp AI."""

    def __init__(self, message: str, status_code: int = 503) -> None:
        super().__init__(message)
        self.status_code = status_code


def _post_json(url: str, payload: dict[str, Any], headers: dict[str, str]) -> dict[str, Any]:
    body = json.dumps(payload).encode("utf-8")
    request = urllib.request.Request(url, data=body, method="POST")
    request.add_header("Content-Type", "application/json")
    for key, value in headers.items():
        request.add_header(key, value)
    try:
        with urllib.request.urlopen(request, timeout=settings.ai_timeout_seconds) as response:
            return json.loads(response.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", errors="replace")[:400]
        raise AIError(f"Nhà cung cấp AI trả về HTTP {exc.code}: {detail}", 502) from exc
    except urllib.error.URLError as exc:
        raise AIError(f"Không kết nối được nhà cung cấp AI: {exc.reason}", 502) from exc
    except json.JSONDecodeError as exc:
        raise AIError("Phản hồi của nhà cung cấp AI không phải JSON hợp lệ.", 502) from exc


def _openai(prompt: str) -> str:
    data = _post_json(
        "https://api.openai.com/v1/chat/completions",
        {
            "model": settings.openai_model,
            "temperature": 0.3,
            "messages": [
                {"role": "system", "content": SYSTEM_PROMPT},
                {"role": "user", "content": prompt},
            ],
        },
        {"Authorization": f"Bearer {settings.openai_api_key}"},
    )
    try:
        return data["choices"][0]["message"]["content"].strip()
    except (KeyError, IndexError, TypeError) as exc:
        raise AIError("Không đọc được nội dung trả về từ OpenAI.", 502) from exc


def _anthropic(prompt: str) -> str:
    data = _post_json(
        "https://api.anthropic.com/v1/messages",
        {
            "model": settings.anthropic_model,
            "max_tokens": 800,
            "system": SYSTEM_PROMPT,
            "messages": [{"role": "user", "content": prompt}],
        },
        {
            "x-api-key": settings.anthropic_api_key,
            "anthropic-version": "2023-06-01",
        },
    )
    try:
        parts = [block.get("text", "") for block in data["content"] if block.get("type") == "text"]
        return "".join(parts).strip()
    except (KeyError, TypeError) as exc:
        raise AIError("Không đọc được nội dung trả về từ Anthropic.", 502) from exc


def _gemini(prompt: str) -> str:
    url = (
        "https://generativelanguage.googleapis.com/v1beta/models/"
        f"{settings.gemini_model}:generateContent?key={settings.gemini_api_key}"
    )
    data = _post_json(
        url,
        {
            "systemInstruction": {"parts": [{"text": SYSTEM_PROMPT}]},
            "contents": [{"parts": [{"text": prompt}]}],
        },
        {},
    )
    try:
        candidates = data["candidates"][0]["content"]["parts"]
        return "".join(part.get("text", "") for part in candidates).strip()
    except (KeyError, IndexError, TypeError) as exc:
        raise AIError("Không đọc được nội dung trả về từ Gemini.", 502) from exc


def complete(text: str, task: str = "summarize") -> dict[str, Any]:
    """Trả về {output, provider, model, mock}."""
    prompt = _build_prompt(text, task)

    if not settings.ai_ready:
        if settings.ai_mock:
            return {
                "output": (
                    "[MÔ PHỎNG] Chưa cấu hình AI_PROVIDER và API key trên server, nên đây không phải "
                    "kết quả từ mô hình thật. Nội dung nhận được dài "
                    f"{len(text)} ký tự và bắt đầu bằng: “{text[:120].strip()}…”."
                ),
                "provider": "mock",
                "model": "mock",
                "mock": True,
            }
        raise AIError(
            "Chưa cấu hình nhà cung cấp AI. Đặt AI_PROVIDER và API key tương ứng trong .env của server.",
            503,
        )

    provider = settings.ai_provider
    if provider == "openai":
        output, model = _openai(prompt), settings.openai_model
    elif provider == "anthropic":
        output, model = _anthropic(prompt), settings.anthropic_model
    elif provider == "gemini":
        output, model = _gemini(prompt), settings.gemini_model
    else:
        raise AIError(f"AI_PROVIDER không hợp lệ: {provider}", 500)

    if not output:
        raise AIError("Nhà cung cấp AI trả về nội dung rỗng.", 502)
    return {"output": output, "provider": provider, "model": model, "mock": False}


def _build_prompt(text: str, task: str) -> str:
    clipped = text[: settings.max_text_chars]
    instructions = {
        "summarize": "Tóm tắt nội dung sau trong tối đa 5 gạch đầu dòng.",
        "translate": "Dịch nội dung sau sang tiếng Việt, giữ nguyên ý và định dạng.",
        "analyze": "Phân tích nội dung sau: chủ đề, các ý chính và việc cần làm nếu có.",
    }
    instruction = instructions.get(task, instructions["summarize"])
    return f"{instruction}\n\n---\n{clipped}"
