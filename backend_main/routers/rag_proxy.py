"""RAG 代理路由 — 将前端 RAG 请求转发到 RAG 后端，避免前端直接暴露 RAG API Key。"""

import json
import os
import httpx
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import JSONResponse, StreamingResponse
from sqlalchemy.orm import Session
from auth import get_current_user, _is_paid_active
from models import get_db, check_rate_limit, record_usage

router = APIRouter(prefix="/api/rag", tags=["rag"])

RAG_BACKEND_URL = os.getenv("RAG_BACKEND_URL", "http://localhost:8000")
RAG_API_KEY = os.getenv("RAG_API_KEY", "")


def _rag_headers() -> dict:
    """构造转发到 RAG 后端的认证头。"""
    if not RAG_API_KEY:
        raise HTTPException(status_code=503, detail="RAG_API_KEY not configured")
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


@router.post("/search")
async def rag_search(request: Request, user=Depends(get_current_user), db: Session = Depends(get_db)):
    """代理 RAG 搜索请求。"""
    body = await request.body()
    allowed, err_resp = _check_quota("search", user, db)
    if not allowed:
        return err_resp
    try:
        async with httpx.AsyncClient(timeout=30.0) as client:
            resp = await client.post(
                f"{RAG_BACKEND_URL}/api/rag/search",
                content=body,
                headers=_rag_headers(),
            )
    except (httpx.TimeoutException, httpx.ConnectError, httpx.HTTPError) as e:
        raise HTTPException(status_code=503, detail=f"RAG 后端不可用: {type(e).__name__}")
    if resp.status_code != 200:
        raise HTTPException(status_code=resp.status_code, detail=resp.text)
    return resp.json()


@router.post("/batch-search")
async def rag_batch_search(request: Request, user=Depends(get_current_user), db: Session = Depends(get_db)):
    """代理 RAG 批量搜索请求。"""
    body = await request.body()
    allowed, err_resp = _check_quota("search", user, db)
    if not allowed:
        return err_resp
    try:
        async with httpx.AsyncClient(timeout=60.0) as client:
            resp = await client.post(
                f"{RAG_BACKEND_URL}/api/rag/batch-search",
                content=body,
                headers=_rag_headers(),
            )
    except (httpx.TimeoutException, httpx.ConnectError, httpx.HTTPError) as e:
        raise HTTPException(status_code=503, detail=f"RAG 后端不可用: {type(e).__name__}")
    if resp.status_code != 200:
        raise HTTPException(status_code=resp.status_code, detail=resp.text)
    return resp.json()


def _check_quota(endpoint: str, user, db: Session):
    """统一的额度检查（L1 速率限制 + L2 每日额度）。

    采用预扣模式：检查通过后立即记录用量并提交，避免并发竞态。
    返回 (allowed, error_response_or_None)。若 allowed 为 False，
    error_response 为可直接返回的 JSONResponse(429)。
    """
    allowed, msg, info = check_rate_limit(
        db, str(user.id), endpoint, _is_paid_user(user)
    )
    if not allowed:
        return False, JSONResponse(
            status_code=429,
            content={"error": msg, "detail": info},
        )
    # 预扣：立即记录用量，避免并发请求绕过限流
    record_usage(db, str(user.id), endpoint)
    return True, None


async def _proxy_non_stream(endpoint: str, body: bytes, user, db: Session):
    """非流式透传：转发请求到 RAG 后端并返回 JSON。

    用量已在 _check_quota 中预扣，此处不再记录。
    网络异常（超时、连接失败）转为 503 错误，避免暴露内部堆栈。
    """
    try:
        async with httpx.AsyncClient(timeout=60.0) as client:
            resp = await client.post(
                f"{RAG_BACKEND_URL}/api/rag/{endpoint}",
                content=body,
                headers=_rag_headers(),
            )
    except (httpx.TimeoutException, httpx.ConnectError, httpx.HTTPError) as e:
        raise HTTPException(status_code=503, detail=f"RAG 后端不可用: {type(e).__name__}")

    if resp.status_code != 200:
        raise HTTPException(status_code=resp.status_code, detail=resp.text)

    try:
        return resp.json()
    except (json.JSONDecodeError, ValueError):
        raise HTTPException(status_code=502, detail="RAG 后端返回无效响应")


async def _proxy_stream(endpoint: str, body: bytes, user):
    """SSE 流式透传：转发请求到 RAG 后端并透传 SSE 事件。

    用量已在 _check_quota 中预扣，此处不再记录。
    网络异常通过 SSE error 事件通知前端，避免连接中断。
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
                        yield f"data: {json.dumps({'type': 'error', 'message': 'RAG backend error'})}\n\n"
                        return
                    async for line in resp.aiter_lines():
                        if line.startswith("data: "):
                            yield line + "\n\n"
        except (httpx.TimeoutException, httpx.ConnectError, httpx.HTTPError):
            err = json.dumps({"type": "error", "message": "RAG 后端连接超时，请稍后重试"})
            yield f"data: {err}\n\n"

    return StreamingResponse(generate(), media_type="text/event-stream")


@router.post("/chat")
async def rag_chat(request: Request, user=Depends(get_current_user), db: Session = Depends(get_db)):
    """代理 RAG 对话请求，支持 SSE 流式透传。"""
    body = await request.body()
    is_stream = _parse_stream_flag(body)

    allowed, err_resp = _check_quota("chat", user, db)
    if not allowed:
        return err_resp

    if is_stream:
        return await _proxy_stream("chat", body, user)
    return await _proxy_non_stream("chat", body, user, db)


@router.post("/explain")
async def rag_explain(request: Request, user=Depends(get_current_user), db: Session = Depends(get_db)):
    """代理 RAG 解析请求，支持 SSE 流式透传。"""
    body = await request.body()
    is_stream = _parse_stream_flag(body)

    allowed, err_resp = _check_quota("explain", user, db)
    if not allowed:
        return err_resp

    if is_stream:
        return await _proxy_stream("explain", body, user)
    return await _proxy_non_stream("explain", body, user, db)


@router.post("/questions")
async def rag_questions(request: Request, user=Depends(get_current_user), db: Session = Depends(get_db)):
    """代理 RAG 出题请求，支持 SSE 流式透传。出题消耗 2 次额度。"""
    body = await request.body()
    is_stream = _parse_stream_flag(body)

    allowed, err_resp = _check_quota("questions", user, db)
    if not allowed:
        return err_resp

    if is_stream:
        return await _proxy_stream("questions", body, user)
    return await _proxy_non_stream("questions", body, user, db)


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
        raise HTTPException(status_code=503, detail=f"RAG 后端不可用: {type(e).__name__}")

    if resp.status_code != 200:
        raise HTTPException(status_code=resp.status_code, detail=resp.text)

    try:
        return resp.json()
    except (json.JSONDecodeError, ValueError):
        raise HTTPException(status_code=502, detail="RAG 后端返回无效响应")
