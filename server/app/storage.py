"""Lưu trữ JSON đơn giản cho giai đoạn chuyển tiếp.

Phase 1 chạy hoàn toàn trên thiết bị (localStorage). Backend này chỉ dùng khi
bạn muốn đồng bộ nhiều thiết bị ở Phase 2. Ở đây chọn tệp JSON thay vì MongoDB
để không phụ thuộc dịch vụ ngoài; khi lên production nhiều người dùng, thay
lớp này bằng MongoDB/Postgres mà không đổi API.
"""
from __future__ import annotations

import json
import threading
from pathlib import Path
from typing import Any

from .config import DATA_DIR

_LOCK = threading.Lock()
_FILE = DATA_DIR / "store.json"


def _empty() -> dict[str, Any]:
    return {"shortcuts": [], "workflows": []}


def _read() -> dict[str, Any]:
    if not _FILE.exists():
        return _empty()
    try:
        with _FILE.open("r", encoding="utf-8") as handle:
            data = json.load(handle)
    except (json.JSONDecodeError, OSError):
        return _empty()
    if not isinstance(data, dict):
        return _empty()
    data.setdefault("shortcuts", [])
    data.setdefault("workflows", [])
    return data


def _write(data: dict[str, Any]) -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    tmp = _FILE.with_suffix(".tmp")
    with tmp.open("w", encoding="utf-8") as handle:
        json.dump(data, handle, ensure_ascii=False, indent=2)
    tmp.replace(_FILE)


def list_items(collection: str) -> list[dict[str, Any]]:
    with _LOCK:
        return list(_read().get(collection, []))


def replace_items(collection: str, items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    with _LOCK:
        data = _read()
        data[collection] = items
        _write(data)
        return items


def append_item(collection: str, item: dict[str, Any]) -> list[dict[str, Any]]:
    with _LOCK:
        data = _read()
        bucket = data.setdefault(collection, [])
        bucket.insert(0, item)
        _write(data)
        return bucket


def delete_item(collection: str, item_id: str) -> bool:
    with _LOCK:
        data = _read()
        bucket = data.get(collection, [])
        remaining = [entry for entry in bucket if entry.get("id") != item_id]
        if len(remaining) == len(bucket):
            return False
        data[collection] = remaining
        _write(data)
        return True


def stats() -> dict[str, int]:
    with _LOCK:
        data = _read()
        return {key: len(value) for key, value in data.items() if isinstance(value, list)}
