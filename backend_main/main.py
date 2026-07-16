import os
import logging
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from contextlib import asynccontextmanager
from dotenv import load_dotenv
from models import init_db, User, SessionLocal
from auth import hash_password
from routers import auth, admin, sync, rag_proxy, scoring, feedback, payment
# 【M-1】后台定时清理内存限流器过期 key
from rate_limit import start_background_prune, stop_background_prune

load_dotenv()

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("daytrack.main")


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    db = SessionLocal()
    try:
        admin_user = db.query(User).filter(User.username == "admin").first()
        if not admin_user:
            admin_password = os.getenv("ADMIN_PASSWORD", "")
            if not admin_password or len(admin_password) < 8:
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
    # 【M-1】启动后台限流器清理任务（每 60s 自动 prune 所有已注册限流器）
    start_background_prune()
    yield
    # 【M-1】应用关闭时取消后台任务
    stop_background_prune()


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
)

# 生产环境CORS安全校验
if _is_production:
    for origin in ALLOWED_ORIGINS:
        if "localhost" in origin or "127.0.0.1" in origin:
            logger.warning("生产环境CORS包含localhost地址: %s，请确认是否为调试遗留", origin)


# 全局异常处理：生产环境不暴露内部异常堆栈
@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    logger.error("Unhandled exception on %s %s: %s", request.method, request.url.path, type(exc).__name__, exc_info=True)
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


@app.get("/health")
def health():
    return {"status": "healthy"}


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=3001)
