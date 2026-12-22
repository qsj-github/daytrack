"""前端错误上报 router + 服务端异常落库入口。

POST /api/errors：无强制登录（get_optional_user 尽力归因），按 IP 限流，
字段上限校验后入库。GET /api/admin/errors：管理员查看，时间范围 + 分页。
record_server_error()：供 main.py 全局异常处理器调用，把后端未处理异常
以 kind='server-error' 写入同一张表，与管理台查看入口共用。

已知可接受面：无 Origin 的裸客户端（curl 等）可直接打 POST /api/errors，
防护依赖 IP 限流（DBRateLimiter 10 次/60s）与 Pydantic 字段上限。浏览器
请求必带 Origin，会被 main.py 的 CSRF origin guard 校验，与 CORS 体系不冲突。
"""
import logging
import time
import traceback
from datetime import datetime, timedelta
from typing import Literal, Optional

from fastapi import APIRouter, Depends, Query, Request
from pydantic import BaseModel, field_validator
from sqlalchemy.orm import Session

from auth import get_optional_user, require_admin
from db_rate_limit import DBRateLimiter
from models import ErrorReport, SessionLocal, User, get_db

logger = logging.getLogger("daytrack.errors")

router = APIRouter(prefix="/api", tags=["errors"])

_error_limiter = DBRateLimiter(scope="error_ip", window_seconds=60, max_requests=10)

VALID_KINDS = ("window-error", "unhandledrejection", "errorboundary")
SERVER_ERROR_KIND = "server-error"
MAX_MESSAGE = 500
MAX_STACK = 4000
MAX_PAGE_URL = 500
MAX_USER_AGENT = 300
MAX_APP_VERSION = 40

# 服务端异常落库的进程内限额：崩溃风暴（如数据库不可用引发连环 500）时
# 防止刷爆 error_reports 表；超出后仅保留 journald 日志
_SERVER_ERROR_MAX_PER_MINUTE = 30
_server_error_timestamps: list[float] = []


def reset_server_error_budget() -> None:
    """测试专用：重置服务端异常落库的进程内限额。"""
    _server_error_timestamps.clear()


def _within_server_error_budget(now: float) -> bool:
    cutoff = now - 60.0
    while _server_error_timestamps and _server_error_timestamps[0] < cutoff:
        _server_error_timestamps.pop(0)
    if len(_server_error_timestamps) >= _SERVER_ERROR_MAX_PER_MINUTE:
        return False
    _server_error_timestamps.append(now)
    return True


def record_server_error(request: Request, exc: Exception) -> None:
    """把未处理的服务端异常写入 error_reports（kind='server-error'）。

    在全局异常处理器内调用，任何失败都必须静默——此处再抛异常会吞掉原始错误。
    不做用户归因（异常上下文里再解析会话代价高且易错），page_url 记录请求路径。
    """
    try:
        if not _within_server_error_budget(time.monotonic()):
            return
        try:
            page_url = str(request.url)
        except Exception:
            page_url = request.url.path
        stack = "".join(traceback.format_exception(type(exc), exc, exc.__traceback__))
        db = SessionLocal()
        try:
            db.add(ErrorReport(
                user_id=None,
                kind=SERVER_ERROR_KIND,
                message=f"{request.method} {request.url.path}: {type(exc).__name__}: {exc}"[:MAX_MESSAGE],
                stack=stack[:MAX_STACK] or None,
                page_url=(page_url or "")[:MAX_PAGE_URL] or None,
                user_agent=(request.headers.get("user-agent") or "")[:MAX_USER_AGENT] or None,
                app_version=None,
            ))
            db.commit()
        finally:
            db.close()
    except Exception:
        logger.warning("record_server_error failed (report dropped)", exc_info=True)


class ErrorReportCreate(BaseModel):
    kind: str
    message: str
    stack: Optional[str] = None
    page_url: Optional[str] = None
    user_agent: Optional[str] = None
    app_version: Optional[str] = None

    @field_validator("kind")
    @classmethod
    def validate_kind(cls, v: str) -> str:
        if v not in VALID_KINDS:
            raise ValueError(f"kind must be one of {VALID_KINDS}")
        return v

    @field_validator("message")
    @classmethod
    def validate_message(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("message 不能为空")
        if len(v) > MAX_MESSAGE:
            raise ValueError(f"message 不能超过 {MAX_MESSAGE} 字")
        return v

    @field_validator("stack")
    @classmethod
    def validate_stack(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        return v[:MAX_STACK]

    @field_validator("page_url")
    @classmethod
    def validate_page_url(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        return v[:MAX_PAGE_URL]

    @field_validator("user_agent")
    @classmethod
    def validate_user_agent(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        return v[:MAX_USER_AGENT]

    @field_validator("app_version")
    @classmethod
    def validate_app_version(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        return v[:MAX_APP_VERSION]


def _client_ip(request: Request) -> str:
    """取客户端 IP（无代理部署时直接 remote_addr）。

    uvicorn 信任代理场景下（如客户端与代理同为 127.0.0.1）可能解析出
    client=(None, 0)：此时确定性回落为 "unknown"，避免 None 写入
    rate_limits.key 触发 NOT NULL 500；仍只信任 request.client，不读取
    可被客户端伪造的 X-Forwarded-For。
    """
    host = request.client.host if request.client else None
    return host or "unknown"


@router.post("/errors")
def submit_error_report(
    request: Request,
    req: ErrorReportCreate,
    user: Optional[User] = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    # 无 Origin 的裸客户端可打此接口，防护靠 IP 限流 + 字段上限（见模块 docstring）
    _error_limiter.check_with_headers(_client_ip(request), "错误上报过于频繁")

    report = ErrorReport(
        user_id=user.id if user else None,
        kind=req.kind,
        message=req.message,
        stack=req.stack,
        page_url=req.page_url,
        user_agent=req.user_agent,
        app_version=req.app_version,
    )
    db.add(report)
    db.commit()
    db.refresh(report)

    return {"id": report.id, "created_at": report.created_at.isoformat()}


class ErrorReportOut(BaseModel):
    id: int
    user_id: Optional[int]
    username: Optional[str]
    kind: str
    message: str
    stack: Optional[str]
    page_url: Optional[str]
    user_agent: Optional[str]
    app_version: Optional[str]
    created_at: Optional[str]


class ErrorReportListResponse(BaseModel):
    items: list[ErrorReportOut]
    total: int
    page: int
    pageSize: int


@router.get("/admin/errors")
def list_error_reports(
    range: Literal["today", "7d", "30d", "all"] = Query("7d"),
    page: int = Query(1, ge=1),
    pageSize: int = Query(20, ge=1, le=50),
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    now = datetime.utcnow()
    if range == "today":
        start = now.replace(hour=0, minute=0, second=0, microsecond=0)
    elif range == "7d":
        start = now - timedelta(days=7)
    elif range == "30d":
        start = now - timedelta(days=30)
    else:  # all
        start = None

    query = db.query(ErrorReport)
    if start is not None:
        query = query.filter(ErrorReport.created_at >= start)

    total = query.count()
    items = (
        query.order_by(ErrorReport.created_at.desc())
        .offset((page - 1) * pageSize)
        .limit(pageSize)
        .all()
    )

    # 批量取 username 归因展示（避免 N+1：一次性取 involved user map）
    user_ids = {r.user_id for r in items if r.user_id is not None}
    users_map: dict[int, str] = {}
    if user_ids:
        for u in db.query(User).filter(User.id.in_(user_ids)).all():
            users_map[u.id] = u.username

    return {
        "items": [
            {
                "id": r.id,
                "user_id": r.user_id,
                "username": users_map.get(r.user_id) if r.user_id else None,
                "kind": r.kind,
                "message": r.message,
                "stack": r.stack,
                "page_url": r.page_url,
                "user_agent": r.user_agent,
                "app_version": r.app_version,
                "created_at": r.created_at.isoformat() if r.created_at else None,
            }
            for r in items
        ],
        "total": total,
        "page": page,
        "pageSize": pageSize,
    }
