"""RAG 代理路由 — 将前端 RAG 请求转发到 RAG 后端，避免前端直接暴露 RAG API Key。"""

import json
import os
import logging
import httpx
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import JSONResponse, StreamingResponse
from sqlalchemy.orm import Session
from auth import get_current_user, _is_paid_active
from models import get_db, check_rate_limit, record_usage

logger = logging.getLogger("daytrack.rag")

router = APIRouter(prefix="/api/rag", tags=["rag"])

RAG_BACKEND_URL = os.getenv("RAG_BACKEND_URL", "http://localhost:8000")
RAG_API_KEY = os.getenv("RAG_API_KEY", "")
_IS_PRODUCTION = os.getenv("ENV") == "production"


def _rag_error_message(e: Exception, fallback: str = "RAG 服务暂时不可用") -> str:
    """生产环境返回通用错误信息，开发环境暴露详细异常类型用于调试。"""
    if _IS_PRODUCTION:
        logger.error("RAG backend error: %s", type(e).__name__)
        return fallback
    return f"{fallback}: {type(e).__name__}"


def _rag_headers() -> dict:
    """构造转发到 RAG 后端的认证头。"""
    if not RAG_API_KEY:
        raise HTTPException(status_code=503, detail="RAG 服务未配置")
    return {"Authorization": f"Bearer {RAG_API_KEY}", "Content-Type": "application/json"}


def _is_paid_user(user) -> bool:
    """判断用户是否享有付费额度。

    管理员视为付费；普通用户需 is_paid=True 且 paid_until 未过期。
    """
    if getattr(user, "is_admin", False):
        return True
    return _is_paid_active(user)


def _parse_stream_flag(body: bytes) -> bool:
    """从请求体解析 stream 标志。"""
    try:
        payload = json.loads(body)
        return bool(isinstance(payload, dict) and payload.get("stream", False))
    except (json.JSONDecodeError, ValueError, TypeError):
        return False


# _check_quota 做速率限制/配额检查并在通过后立即预扣配额（防止并发超发）
def _check_quota(endpoint: str, user, db: Session):
    """统一的额度检查（L1 速率限制 + L2 每日额度），检查通过后立即预扣配额。

    返回 (allowed, error_response_or_None)。若 allowed 为 False，
    error_response 为可直接返回的 JSONResponse(429)。
    """
    allowed, msg, info = check_rate_limit(
        db, user.id, endpoint, _is_paid_user(user)
    )
    if not allowed:
        return False, JSONResponse(
            status_code=429,
            content={"error": msg, "detail": info},
        )
    # 预扣：检查通过立即记录用量，防止并发请求超额
    record_usage(db, user.id, endpoint)
    return True, None


@router.post("/search")
async def rag_search(request: Request, user=Depends(get_current_user), db: Session = Depends(get_db)):
    """代理 RAG 向量搜索请求。仅做向量检索，不调用 LLM，不消耗 LLM 配额。"""
    body = await request.body()
    # search 是纯向量检索，不消耗 LLM 配额，不做 LLM 限流检查
    try:
        async with httpx.AsyncClient(timeout=30.0) as client:
            resp = await client.post(
                f"{RAG_BACKEND_URL}/api/rag/search",
                content=body,
                headers=_rag_headers(),
            )
    except (httpx.TimeoutException, httpx.ConnectError, httpx.HTTPError) as e:
        raise HTTPException(status_code=503, detail=_rag_error_message(e, "检索服务暂时不可用"))
    if resp.status_code != 200:
        raise HTTPException(status_code=resp.status_code, detail=resp.text if not _IS_PRODUCTION else "检索服务错误")
    return resp.json()


@router.post("/batch-search")
async def rag_batch_search(request: Request, user=Depends(get_current_user), db: Session = Depends(get_db)):
    """代理 RAG 批量向量搜索请求。仅做向量检索，不调用 LLM，不消耗 LLM 配额。"""
    body = await request.body()
    # batch-search 是纯向量检索，不消耗 LLM 配额
    try:
        async with httpx.AsyncClient(timeout=60.0) as client:
            resp = await client.post(
                f"{RAG_BACKEND_URL}/api/rag/batch-search",
                content=body,
                headers=_rag_headers(),
            )
    except (httpx.TimeoutException, httpx.ConnectError, httpx.HTTPError) as e:
        raise HTTPException(status_code=503, detail=_rag_error_message(e, "检索服务暂时不可用"))
    if resp.status_code != 200:
        raise HTTPException(status_code=resp.status_code, detail=resp.text if not _IS_PRODUCTION else "检索服务错误")
    return resp.json()


async def _proxy_non_stream(endpoint: str, body: bytes, user_id: int, db: Session):
    """非流式透传：转发请求到 RAG 后端并返回 JSON。

    网络异常（超时、连接失败）转为 503 错误，避免暴露内部堆栈。
    配额已在 _check_quota 中预扣。
    """
    try:
        async with httpx.AsyncClient(timeout=60.0) as client:
            resp = await client.post(
                f"{RAG_BACKEND_URL}/api/rag/{endpoint}",
                content=body,
                headers=_rag_headers(),
            )
    except (httpx.TimeoutException, httpx.ConnectError, httpx.HTTPError) as e:
        raise HTTPException(status_code=503, detail=_rag_error_message(e, "AI 服务暂时不可用"))

    if resp.status_code != 200:
        raise HTTPException(status_code=resp.status_code, detail=resp.text if not _IS_PRODUCTION else "AI 服务错误")

    try:
        return resp.json()
    except (json.JSONDecodeError, ValueError):
        raise HTTPException(status_code=502, detail="AI 服务返回无效响应")


async def _proxy_stream(endpoint: str, body: bytes, user_id: int, db: Session):
    """SSE 流式透传：转发请求到 RAG 后端并透传 SSE 事件。

    网络异常通过 SSE error 事件通知前端，避免连接中断。
    配额已在 _check_quota 中预扣。
    """
    async def generate():
        try:
            async with httpx.AsyncClient(timeout=120.0) as client:
                async with client.stream(
                    "POST",
                    f"{RAG_BACKEND_URL}/api/rag/{endpoint}",
                    content=body,
                    headers=_rag_headers(),
                ) as resp:
                    if resp.status_code != 200:
                        yield f"data: {json.dumps({'type': 'error', 'message': 'AI 服务暂时不可用'})}\n\n"
                        return
                    async for line in resp.aiter_lines():
                        if line.startswith("data: "):
                            yield line + "\n\n"
        except (httpx.TimeoutException, httpx.ConnectError, httpx.HTTPError):
            err = json.dumps({"type": "error", "message": "AI 服务连接超时，请稍后重试"})
            yield f"data: {err}\n\n"

    return StreamingResponse(generate(), media_type="text/event-stream")


@router.post("/chat")
async def rag_chat(request: Request, user=Depends(get_current_user), db: Session = Depends(get_db)):
    """代理 RAG 对话请求，支持 SSE 流式透传。消耗 LLM 配额。"""
    body = await request.body()
    is_stream = _parse_stream_flag(body)

    allowed, err_resp = _check_quota("chat", user, db)
    if not allowed:
        return err_resp

    user_id = user.id
    if is_stream:
        return await _proxy_stream("chat", body, user_id, db)
    return await _proxy_non_stream("chat", body, user_id, db)


@router.post("/explain")
async def rag_explain(request: Request, user=Depends(get_current_user), db: Session = Depends(get_db)):
    """代理 RAG 解析请求，支持 SSE 流式透传。消耗 LLM 配额。"""
    body = await request.body()
    is_stream = _parse_stream_flag(body)

    allowed, err_resp = _check_quota("explain", user, db)
    if not allowed:
        return err_resp

    user_id = user.id
    if is_stream:
        return await _proxy_stream("explain", body, user_id, db)
    return await _proxy_non_stream("explain", body, user_id, db)


@router.post("/questions")
async def rag_questions(request: Request, user=Depends(get_current_user), db: Session = Depends(get_db)):
    """代理 RAG 出题请求，支持 SSE 流式透传。出题消耗 2 次额度。"""
    body = await request.body()
    is_stream = _parse_stream_flag(body)

    allowed, err_resp = _check_quota("questions", user, db)
    if not allowed:
        return err_resp

    user_id = user.id
    if is_stream:
        return await _proxy_stream("questions", body, user_id, db)
    return await _proxy_non_stream("questions", body, user_id, db)


@router.post("/textbook/by-node")
async def textbook_by_node(
    request: Request,
    user=Depends(get_current_user),
):
    """代理教材章节拉取（不消耗 LLM 配额，仅做 JWT 鉴权）。

    教材阅读是基础学习行为，不应计入 LLM 限流。仅做 JWT 鉴权后透传到 RAG 后端。
    """
    body = await request.body()
    try:
        async with httpx.AsyncClient(timeout=30.0) as client:
            resp = await client.post(
                f"{RAG_BACKEND_URL}/api/rag/textbook/by-node",
                content=body,
                headers=_rag_headers(),
            )
    except (httpx.TimeoutException, httpx.ConnectError, httpx.HTTPError) as e:
        raise HTTPException(status_code=503, detail=_rag_error_message(e, "教材服务暂时不可用"))

    if resp.status_code != 200:
        raise HTTPException(status_code=resp.status_code, detail=resp.text if not _IS_PRODUCTION else "教材服务错误")

    try:
        return resp.json()
    except (json.JSONDecodeError, ValueError):
        raise HTTPException(status_code=502, detail="教材服务返回无效响应")
