import os
import logging
import asyncio
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from contextlib import asynccontextmanager
from dotenv import load_dotenv
from models import init_db, User, SessionLocal, cleanup_expired_tokens, cleanup_old_llm_usage, cleanup_old_error_reports
from auth import hash_password
from routers import auth, admin, sync, rag_proxy, scoring, feedback, payment, user, errors, mock_exam
from routers.rag_proxy import close_rag_http_client
from routers.scoring import scorer
from config import ENABLE_AI, ENABLE_PAYMENT, ENABLE_DATA_EXPORT, ENABLE_ACCOUNT_DELETION

load_dotenv()

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("daytrack.main")

_background_tasks: list[asyncio.Task] = []


async def _periodic_cleanup():
    """每小时清理一次过期 RefreshToken、超期 llm_usage（保留 30 天）与超期错误上报（保留 90 天）。"""
    while True:
        try:
            await asyncio.sleep(3600)
            db = SessionLocal()
            try:
                deleted = cleanup_expired_tokens(db)
                if deleted > 0:
                    logger.info("Cleaned up %d expired/revoked refresh tokens", deleted)
                purged = cleanup_old_llm_usage(db)
                if purged > 0:
                    logger.info("Purged %d llm_usage rows older than retention window", purged)
                purged_reports = cleanup_old_error_reports(db)
                if purged_reports > 0:
                    logger.info("Purged %d error_reports rows older than retention window", purged_reports)
            finally:
                db.close()
        except asyncio.CancelledError:
            break
        except Exception as e:
            logger.error("Cleanup task error: %s", e)


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    db = SessionLocal()
    try:
        admin_user = db.query(User).filter(User.username == "admin").first()
        admin_password = os.getenv("ADMIN_PASSWORD", "")
        # 每次启动都校验强度（已设置时），防止弱密码随存量 admin 账号长期潜伏
        if admin_password and len(admin_password) < 8:
            raise RuntimeError(
                "ADMIN_PASSWORD environment variable must be a strong password "
                "(at least 8 characters) when set."
            )
        if not admin_user:
            if not admin_password:
                raise RuntimeError(
                    "ADMIN_PASSWORD environment variable must be set to a strong password "
                    "(at least 8 characters) before starting the server."
                )
            db.add(User(
                username="admin",
                nickname="管理员",
                password_hash=hash_password(admin_password),
                is_admin=True,
            ))
            db.commit()
    finally:
        db.close()
    cleanup_task = asyncio.create_task(_periodic_cleanup())
    _background_tasks.append(cleanup_task)
    yield
    for task in _background_tasks:
        task.cancel()
    await close_rag_http_client()
    await scorer.aclose()


_is_production = os.getenv("ENV") == "production"
app = FastAPI(
    title="DayTrack Backend",
    version="1.0.0",
    lifespan=lifespan,
    docs_url=None if _is_production else "/docs",
    redoc_url=None if _is_production else "/redoc",
    openapi_url=None if _is_production else "/openapi.json",
)

# CORS 配置：生产环境必须显式配置 CORS_ORIGINS，不提供安全的默认值
_cors_origins_str = os.getenv("CORS_ORIGINS", "")
if _cors_origins_str:
    ALLOWED_ORIGINS = [o.strip() for o in _cors_origins_str.split(",") if o.strip()]
else:
    # 生产环境未配置 CORS_ORIGINS 则禁止跨域；开发环境默认允许 localhost
    if _is_production:
        ALLOWED_ORIGINS = []
        logger.warning("生产环境未配置 CORS_ORIGINS，已禁止所有跨域请求")
    else:
        ALLOWED_ORIGINS = ["http://localhost:5173", "http://localhost:3000"]

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "DELETE"],
    allow_headers=["Content-Type", "Authorization"],
    # 429 限流/配额响应头需显式暴露，跨域前端（CDN 域名）才能读取并做退避
    expose_headers=[
        "Retry-After",
        "X-RateLimit-Limit",
        "X-RateLimit-Remaining",
        "X-RateLimit-Reset",
    ],
)


# CSRF 防护（Cookie 会话的必要补充）：会话令牌迁入 HttpOnly Cookie 后，SameSite=None
# 场景下恶意站点的跨站写请求会自动携带 Cookie。浏览器对跨站 POST/PUT/DELETE/PATCH
# 必带 Origin 头，校验其是否在 CORS 白名单即可拦截；无 Origin（curl/测试）放行。
@app.middleware("http")
async def csrf_origin_guard(request: Request, call_next):
    if request.method in {"POST", "PUT", "DELETE", "PATCH"}:
        origin = request.headers.get("origin")
        if origin and origin not in ALLOWED_ORIGINS:
            return JSONResponse(status_code=403, content={"detail": "Origin not allowed"})
    return await call_next(request)

# 生产环境CORS安全校验
if _is_production:
    for origin in ALLOWED_ORIGINS:
        if "localhost" in origin or "127.0.0.1" in origin:
            logger.warning("生产环境CORS包含localhost地址: %s，请确认是否为调试遗留", origin)


# 全局异常处理：生产环境不暴露内部异常堆栈。
# 未处理异常同时落库 error_reports（kind='server-error'），管理台错误上报 tab 可见，
# 不再只能靠 journalctl 翻日志（落库失败静默，见 routers.errors.record_server_error）。
@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    logger.error("Unhandled exception on %s %s: %s", request.method, request.url.path, type(exc).__name__, exc_info=True)
    errors.record_server_error(request, exc)
    if _is_production:
        return JSONResponse(
            status_code=500,
            content={"detail": "服务器内部错误，请稍后重试"},
        )
    # 开发环境继续抛出，让 FastAPI 返回详细错误
    raise exc

app.include_router(auth.router)
app.include_router(admin.router)
app.include_router(sync.router)
app.include_router(rag_proxy.router)
app.include_router(scoring.router)
app.include_router(feedback.router)
app.include_router(payment.router)
app.include_router(user.router)
app.include_router(errors.router)
app.include_router(mock_exam.router)


@app.get("/health")
def health():
    return {"status": "healthy"}


@app.get("/api/config")
def get_public_config():
    """返回前端可公开访问的功能开关配置（无需认证）。"""
    return {
        "features": {
            "enable_payment": ENABLE_PAYMENT,
            "enable_ai": ENABLE_AI,
            "enable_data_export": ENABLE_DATA_EXPORT,
            "enable_account_deletion": ENABLE_ACCOUNT_DELETION,
        }
    }


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=3001)
