"""统一的 429 限流/配额响应头构造工具。

在 429 响应上统一输出：
- Retry-After: 距离窗口/额度重置的剩余秒数（至少 1）
- X-RateLimit-Limit: 当前窗口/日额度上限
- X-RateLimit-Remaining: 当前剩余额度（不小于 0）
- X-RateLimit-Reset: 窗口/额度重置时间（Unix 时间戳，秒）
"""
from datetime import datetime, timezone
import math
import time
from typing import Any, Mapping

from fastapi import HTTPException
from fastapi.responses import JSONResponse


def _reset_to_epoch(reset_at: Any) -> float:
    """把 ISO 字符串 / datetime 统一转为 Unix 时间戳（naive 视为 UTC）。"""
    if isinstance(reset_at, datetime):
        dt = reset_at
    else:
        raw = str(reset_at).strip()
        if raw.endswith("Z"):
            raw = raw[:-1] + "+00:00"
        dt = datetime.fromisoformat(raw)
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.timestamp()


def build_rate_limit_headers(
    limit: int, remaining: int, reset_at: Any, *, now: float | None = None
) -> dict[str, str]:
    reset_ts = _reset_to_epoch(reset_at)
    now_ts = time.time() if now is None else now
    retry_after = max(1, math.ceil(reset_ts - now_ts))
    return {
        "Retry-After": str(retry_after),
        "X-RateLimit-Limit": str(max(0, int(limit))),
        "X-RateLimit-Remaining": str(max(0, int(remaining))),
        "X-RateLimit-Reset": str(int(math.ceil(reset_ts))),
    }


def headers_from_quota_info(info: Mapping[str, Any]) -> dict[str, str]:
    limit = int(info.get("limit", 0) or 0)
    used = int(info.get("used", 0) or 0)
    reset_at = info.get("reset_at") or datetime.now(timezone.utc)
    return build_rate_limit_headers(limit, limit - used, reset_at)


def quota_exceeded_response(message: str, info: Mapping[str, Any]) -> JSONResponse:
    return JSONResponse(
        status_code=429,
        content={"error": message, "detail": info},
        headers=headers_from_quota_info(info),
    )


def rate_limit_exception(detail: str, limit: int, remaining: int, reset_at: Any) -> HTTPException:
    return HTTPException(
        status_code=429,
        detail=detail,
        headers=build_rate_limit_headers(limit, remaining, reset_at),
    )
