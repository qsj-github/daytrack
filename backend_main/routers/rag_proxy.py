"""RAG 代理路由 — 将前端 RAG 请求转发到 RAG 后端，避免前端直接暴露 RAG API Key。"""

import json
import os
import logging
import asyncio
import httpx
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel, field_validator
from typing import Optional
from sqlalchemy.orm import Session
from auth import get_current_user, is_paid_or_admin
from models import get_db, refund_usage, try_consume_quota
from config import ENABLE_AI
from rate_limit_headers import quota_exceeded_response

logger = logging.getLogger("daytrack.rag")

router = APIRouter(prefix="/api/rag", tags=["rag"])

RAG_BACKEND_URL = os.getenv("RAG_BACKEND_URL", "http://localhost:8000")
RAG_API_KEY = os.getenv("RAG_API_KEY", "")
_IS_PRODUCTION = os.getenv("ENV") == "production"

# 代理层请求体大小上限（256KB），拦截 oversized payload，避免消耗代理层带宽
MAX_BODY_BYTES = 256 * 1024

# 共享 HTTP 客户端：复用连接池，避免每请求新建 AsyncClient 造成连接/TLS 重复握手
# 与连接池内存抖动（小服务器上并发 RAG 请求时明显）。不同端点的超时通过每次调用的
# timeout 参数覆盖；客户端在应用关闭时由 close_rag_http_client() 统一关闭。
_shared_client: httpx.AsyncClient | None = None
_SHARED_LIMITS = httpx.Limits(max_connections=100, max_keepalive_connections=20)


def _get_rag_client() -> httpx.AsyncClient:
    """惰性创建并复用共享 AsyncClient（首次请求时初始化）。"""
    global _shared_client
    if _shared_client is None:
        _shared_client = httpx.AsyncClient(limits=_SHARED_LIMITS)
    return _shared_client


async def close_rag_http_client() -> None:
    """关闭共享客户端（主后端 lifespan 关闭时调用）。"""
    global _shared_client
    if _shared_client is not None:
        client, _shared_client = _shared_client, None
        await client.aclose()


# ---- 代理层最小化请求模型（字段白名单 + 边界校验，业务校验仍由 RAG 后端负责）----
# 与前端 ragService.search 发送的格式对齐（query 为字符串，嵌入由 RAG 后端完成）
class ProxySearchRequest(BaseModel):
    query: str
    collection: Optional[str] = None
    topK: int = 5
    filter: Optional[dict] = None

    @field_validator('query')
    @classmethod
    def _v_query(cls, v: str) -> str:
        if len(v) > 2000:
            raise ValueError('Query must be 2000 characters or fewer')
        return v

    @field_validator('topK')
    @classmethod
    def _v_topK(cls, v: int) -> int:
        if v < 1 or v > 100:
            raise ValueError('topK must be between 1 and 100')
        return v


class ProxyBatchSearchRequest(BaseModel):
    queries: list[str]
    collection: Optional[str] = None
    topK: int = 5
    filter: Optional[dict] = None

    @field_validator('queries')
    @classmethod
    def _v_queries(cls, v: list[str]) -> list[str]:
        if len(v) > 10:
            raise ValueError('Maximum 10 queries per batch')
        for q in v:
            if len(q) > 2000:
                raise ValueError('Each query must be 2000 characters or fewer')
        return v

    @field_validator('topK')
    @classmethod
    def _v_topK(cls, v: int) -> int:
        if v < 1 or v > 100:
            raise ValueError('topK must be between 1 and 100')
        return v


class ProxyChatRequest(BaseModel):
    query: str
    subject: Optional[str] = None
    history: list[dict] = []
    stream: bool = False

    @field_validator('query')
    @classmethod
    def _v_query(cls, v: str) -> str:
        if len(v) > 2000:
            raise ValueError('Query must be 2000 characters or fewer')
        return v

    @field_validator('history')
    @classmethod
    def _v_history(cls, v: list[dict]) -> list[dict]:
        # 与 RAG 后端 ChatRequest 的上限一致（此前 50 vs 20，
        # 21~50 条的"合法"代理请求会被后端 422 拒绝）
        if len(v) > 20:
            raise ValueError('history too long')
        return v


class ProxyExplainRequest(BaseModel):
    question: dict
    subject: Optional[str] = None
    stream: bool = False
    mode: str = 'explain'
    user_answer: Optional[str] = None
    chapter: Optional[str] = None

    @field_validator('question')
    @classmethod
    def _v_question(cls, v: dict) -> dict:
        if not v:
            raise ValueError('question must not be empty')
        return v

    @field_validator('user_answer')
    @classmethod
    def _v_user_answer(cls, v: Optional[str]) -> Optional[str]:
        if v is not None and len(v) > 5000:
            raise ValueError('user_answer too long')
        return v


class ProxyTextbookByNodeRequest(BaseModel):
    subject: str
    node_id: str
    offset: int = 0
    limit: int = 5

    @field_validator('node_id')
    @classmethod
    def _v_node_id(cls, v: str) -> str:
        if len(v) > 128:
            raise ValueError('node_id too long')
        return v

    @field_validator('offset')
    @classmethod
    def _v_offset(cls, v: int) -> int:
        if v < 0:
            raise ValueError('offset must be >= 0')
        return v

    @field_validator('limit')
    @classmethod
    def _v_limit(cls, v: int) -> int:
        if v < 1 or v > 50:
            raise ValueError('limit must be between 1 and 50')
        return v


def _validate_body(model_cls: type[BaseModel], body: bytes) -> bytes:
    """校验请求体大小与字段合法性，通过后返回原始 body 透传。

    - 超过 MAX_BODY_BYTES 返回 413
    - 非合法 JSON 返回 400
    - 字段不合规返回 422
    业务层校验仍由 RAG 后端负责，代理层只做边界保护。
    """
    if len(body) > MAX_BODY_BYTES:
        raise HTTPException(status_code=413, detail="请求体过大")
    try:
        payload = json.loads(body)
    except (json.JSONDecodeError, ValueError):
        raise HTTPException(status_code=400, detail="请求体不是合法 JSON")
    if not isinstance(payload, dict):
        raise HTTPException(status_code=400, detail="请求体必须是 JSON 对象")
    try:
        model_cls(**payload)
    except Exception as e:
        raise HTTPException(status_code=422, detail=str(e))
    return body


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


def _parse_stream_flag(body: bytes) -> bool:
    """从请求体解析 stream 标志。"""
    try:
        payload = json.loads(body)
        return bool(isinstance(payload, dict) and payload.get("stream", False))
    except (json.JSONDecodeError, ValueError, TypeError):
        return False


# 原子额度检查：单条 INSERT...SELECT 同时完成窗口检查与预扣（见 models.try_consume_quota），
# 消除旧实现"先 count 后 insert"两步之间的并发超发窗口
def _check_quota(endpoint: str, user, db: Session):
    """统一的额度检查（L1 速率限制 + L2 每日额度），检查通过即已原子预扣配额。

    返回 (allowed, error_response_or_None, usage_id_or_None)。若 allowed 为 False，
    error_response 为可直接返回的 JSONResponse(429)，usage_id 为 None。
    预扣的 usage_id 在调用失败时由 _refund 回滚，避免"扣费但未消费"。
    """
    allowed, msg, info, usage_id = try_consume_quota(
        db, user.id, endpoint, is_paid_or_admin(user)
    )
    if not allowed:
        return False, quota_exceeded_response(msg, info), None
    return True, None, usage_id


def _safe_refund(db: Session, usage_id) -> None:
    """安全回滚预扣用量，失败不影响错误响应流程。"""
    if usage_id is not None:
        refund_usage(db, usage_id)


@router.post("/search")
async def rag_search(request: Request, user=Depends(get_current_user), db: Session = Depends(get_db)):
    """代理 RAG 向量搜索请求。仅做向量检索，不调用 LLM，但复用 RAG 限流/配额口径。"""
    body = _validate_body(ProxySearchRequest, await request.body())
    allowed, err_resp, usage = _check_quota("search", user, db)
    if not allowed:
        return err_resp
    try:
        client = _get_rag_client()
        resp = await client.post(
            f"{RAG_BACKEND_URL}/api/rag/search",
            content=body,
            headers=_rag_headers(),
            timeout=30.0,
        )
    except (httpx.TimeoutException, httpx.ConnectError, httpx.HTTPError) as e:
        _safe_refund(db, usage)
        raise HTTPException(status_code=503, detail=_rag_error_message(e, "检索服务暂时不可用"))
    if resp.status_code != 200:
        _safe_refund(db, usage)
        raise HTTPException(status_code=resp.status_code, detail=resp.text if not _IS_PRODUCTION else "检索服务错误")
    try:
        return resp.json()
    except (json.JSONDecodeError, ValueError):
        _safe_refund(db, usage)
        raise HTTPException(status_code=502, detail="检索服务返回无效响应")


@router.post("/batch-search")
async def rag_batch_search(request: Request, user=Depends(get_current_user), db: Session = Depends(get_db)):
    """代理 RAG 批量向量搜索请求。仅做向量检索，不调用 LLM，但复用 RAG 限流/配额口径。"""
    body = _validate_body(ProxyBatchSearchRequest, await request.body())
    allowed, err_resp, usage = _check_quota("batch-search", user, db)
    if not allowed:
        return err_resp
    try:
        client = _get_rag_client()
        resp = await client.post(
            f"{RAG_BACKEND_URL}/api/rag/batch-search",
            content=body,
            headers=_rag_headers(),
            timeout=60.0,
        )
    except (httpx.TimeoutException, httpx.ConnectError, httpx.HTTPError) as e:
        _safe_refund(db, usage)
        raise HTTPException(status_code=503, detail=_rag_error_message(e, "检索服务暂时不可用"))
    if resp.status_code != 200:
        _safe_refund(db, usage)
        raise HTTPException(status_code=resp.status_code, detail=resp.text if not _IS_PRODUCTION else "检索服务错误")
    try:
        return resp.json()
    except (json.JSONDecodeError, ValueError):
        _safe_refund(db, usage)
        raise HTTPException(status_code=502, detail="批量检索服务返回无效响应")


async def _proxy_non_stream(endpoint: str, body: bytes, user_id: int, db: Session, usage=None):
    """非流式透传：转发请求到 RAG 后端并返回 JSON。

    网络异常（超时、连接失败）转为 503 错误，避免暴露内部堆栈。
    配额已在 _check_quota 中预扣；调用失败时回滚预扣用量。
    """
    try:
        client = _get_rag_client()
        resp = await client.post(
            f"{RAG_BACKEND_URL}/api/rag/{endpoint}",
            content=body,
            headers=_rag_headers(),
            timeout=60.0,
        )
    except (httpx.TimeoutException, httpx.ConnectError, httpx.HTTPError) as e:
        _safe_refund(db, usage)
        raise HTTPException(status_code=503, detail=_rag_error_message(e, "AI 服务暂时不可用"))

    if resp.status_code != 200:
        _safe_refund(db, usage)
        raise HTTPException(status_code=resp.status_code, detail=resp.text if not _IS_PRODUCTION else "AI 服务错误")

    try:
        return resp.json()
    except (json.JSONDecodeError, ValueError):
        _safe_refund(db, usage)
        raise HTTPException(status_code=502, detail="AI 服务返回无效响应")


async def _proxy_stream(endpoint: str, body: bytes, user_id: int, db: Session, usage=None):
    """SSE 流式透传：转发请求到 RAG 后端并透传 SSE 事件。

    网络异常或客户端断开通过 SSE error 事件通知前端。
    配额已在 _check_quota 中预扣；只有在传输失败（含客户端取消）时才回滚，
    正常传输完成（流结束）时不回滚。

    防配额绕过：一旦已向前端发出任何内容事件，客户端断开（CancelledError）
    不再退款——LLM 生成内容已实际消费并送达，退款会让攻击者
    "接收内容后掐断连接"实现零配额消耗的免费循环调用。
    """
    async def generate():
        yielded = False
        try:
            client = _get_rag_client()
            async with client.stream(
                "POST",
                f"{RAG_BACKEND_URL}/api/rag/{endpoint}",
                content=body,
                headers=_rag_headers(),
                timeout=120.0,
            ) as resp:
                if resp.status_code != 200:
                    _safe_refund(db, usage)
                    yield f"data: {json.dumps({'type': 'error', 'message': 'AI 服务暂时不可用'})}\n\n"
                    return
                async for line in resp.aiter_lines():
                    if line.startswith("data: "):
                        # 先置位再 yield：生成器在 yield 处挂起时消费者已拿到事件，
                        # 若在 yield 后置位，断连恰好发生在首个事件送达后会被误退款
                        yielded = True
                        yield line + "\n\n"
        except (httpx.TimeoutException, httpx.ConnectError, httpx.HTTPError):
            _safe_refund(db, usage)
            err = json.dumps({"type": "error", "message": "AI 服务连接超时，请稍后重试"})
            yield f"data: {err}\n\n"
        except asyncio.CancelledError:
            # 客户端断开：仅在尚未发出任何内容时退款（LLM 未实际产出/送达）
            if not yielded:
                _safe_refund(db, usage)
            raise
        except Exception:
            _safe_refund(db, usage)
            err = json.dumps({"type": "error", "message": "AI 服务连接异常，请稍后重试"})
            yield f"data: {err}\n\n"

    return StreamingResponse(generate(), media_type="text/event-stream")


@router.post("/chat")
async def rag_chat(request: Request, user=Depends(get_current_user), db: Session = Depends(get_db)):
    """代理 RAG 对话请求，支持 SSE 流式透传。消耗 LLM 配额。"""
    if not ENABLE_AI:
        return JSONResponse(
            status_code=503,
            content={"error": "AI 服务维护中", "detail": "AI 功能暂时关闭进行维护，请稍后重试"},
        )
    body = _validate_body(ProxyChatRequest, await request.body())
    is_stream = _parse_stream_flag(body)

    allowed, err_resp, usage = _check_quota("chat", user, db)
    if not allowed:
        return err_resp

    user_id = user.id
    if is_stream:
        return await _proxy_stream("chat", body, user_id, db, usage)
    return await _proxy_non_stream("chat", body, user_id, db, usage)


@router.post("/explain")
async def rag_explain(request: Request, user=Depends(get_current_user), db: Session = Depends(get_db)):
    """代理 RAG 解析请求，支持 SSE 流式透传。消耗 LLM 配额。"""
    if not ENABLE_AI:
        return JSONResponse(
            status_code=503,
            content={"error": "AI 服务维护中", "detail": "AI 功能暂时关闭进行维护，请稍后重试"},
        )
    body = _validate_body(ProxyExplainRequest, await request.body())
    is_stream = _parse_stream_flag(body)

    allowed, err_resp, usage = _check_quota("explain", user, db)
    if not allowed:
        return err_resp

    user_id = user.id
    if is_stream:
        return await _proxy_stream("explain", body, user_id, db, usage)
    return await _proxy_non_stream("explain", body, user_id, db, usage)


@router.post("/textbook/by-node")
async def textbook_by_node(
    request: Request,
    user=Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """代理教材章节拉取（不调用 LLM，但复用 chat/explain 的 RAG 限流/配额口径）。"""
    body = _validate_body(ProxyTextbookByNodeRequest, await request.body())
    allowed, err_resp, usage = _check_quota("textbook", user, db)
    if not allowed:
        return err_resp
    try:
        client = _get_rag_client()
        resp = await client.post(
            f"{RAG_BACKEND_URL}/api/rag/textbook/by-node",
            content=body,
            headers=_rag_headers(),
            timeout=30.0,
        )
    except (httpx.TimeoutException, httpx.ConnectError, httpx.HTTPError) as e:
        _safe_refund(db, usage)
        raise HTTPException(status_code=503, detail=_rag_error_message(e, "教材服务暂时不可用"))

    if resp.status_code != 200:
        _safe_refund(db, usage)
        raise HTTPException(status_code=resp.status_code, detail=resp.text if not _IS_PRODUCTION else "教材服务错误")

    try:
        return resp.json()
    except (json.JSONDecodeError, ValueError):
        _safe_refund(db, usage)
        raise HTTPException(status_code=502, detail="教材服务返回无效响应")
