import os
import secrets
import warnings
from pathlib import Path
from dotenv import load_dotenv

load_dotenv()

# SQLite 默认路径锚定在本文件所在目录（backend_main/），避免从仓库根目录启动时
# 因 CWD 不同静默产生第二份数据库。显式设置 DATABASE_URL 时不受影响。
_DEFAULT_SQLITE = "sqlite:///" + str(Path(__file__).resolve().parent / "daytrack.db").replace("\\", "/")
DATABASE_URL = os.getenv("DATABASE_URL", _DEFAULT_SQLITE)

SECRET_KEY = os.getenv("SECRET_KEY")
if not SECRET_KEY:
    if os.getenv("ENV") == "production":
        raise RuntimeError(
            "SECRET_KEY must be set in production. "
            "Generate one with: openssl rand -hex 32"
        )
    SECRET_KEY = secrets.token_hex(32)
    warnings.warn("SECRET_KEY not set! Using random key (tokens will be invalid after restart)")

ALGORITHM = "HS256"
# Access Token: 15 minutes（缩短登出后旧 access token 的自然失效窗口；
# refresh token 仍为 7 天，由前端/客户端按需刷新，不改变 refresh 轮换逻辑）
ACCESS_TOKEN_EXPIRE_MINUTES = 15
# Refresh Token: 7 days (longer-lived, used to get new access tokens)
REFRESH_TOKEN_EXPIRE_DAYS = 7

# === 认证 Cookie（HttpOnly 会话）===
# SameSite：生产默认 None——前端部署在独立 CDN 域名（BytePlus Edge Pages），跨站携带必须 None+Secure；
# 开发默认 Lax——localhost:5173 → 3001 的端口差异不参与 SameSite 判定（同站点），Lax 即可。
# 可用 COOKIE_SAMESITE 显式覆盖（lax/strict/none）。
_IS_PROD_ENV = os.getenv("ENV") == "production"
COOKIE_SAMESITE = os.getenv("COOKIE_SAMESITE", "none" if _IS_PROD_ENV else "lax").lower()
COOKIE_SECURE = os.getenv("COOKIE_SECURE", "true" if _IS_PROD_ENV else "false").lower() == "true"

# LLM 用量限制
FREE_RATE_LIMIT_PER_MINUTE = int(os.getenv("FREE_RATE_LIMIT_PER_MINUTE", "5"))
PAID_RATE_LIMIT_PER_MINUTE = int(os.getenv("PAID_RATE_LIMIT_PER_MINUTE", "20"))
FREE_DAILY_LIMIT = int(os.getenv("FREE_DAILY_LIMIT", "30"))
PAID_DAILY_LIMIT = int(os.getenv("PAID_DAILY_LIMIT", "200"))

# === 评分 LLM 配置 ===
LLM_API_KEY = os.getenv("LLM_API_KEY", "")
LLM_BASE_URL = os.getenv("LLM_BASE_URL", "https://open.bigmodel.cn/api/paas/v4")
LLM_MODEL = os.getenv("LLM_MODEL", "glm-4-flash")
LLM_MAX_TOKENS = int(os.getenv("LLM_MAX_TOKENS", "2048"))
LLM_TIMEOUT_SECONDS = float(os.getenv("LLM_TIMEOUT_SECONDS", "30.0"))

# === 评分专用限流（独立于 RAG 限流，避免互相挤占）===
SCORING_RATE_LIMIT_PER_MINUTE = int(os.getenv("SCORING_RATE_LIMIT_PER_MINUTE", "3"))
SCORING_DAILY_LIMIT_FREE = int(os.getenv("SCORING_DAILY_LIMIT_FREE", "10"))
SCORING_DAILY_LIMIT_PAID = int(os.getenv("SCORING_DAILY_LIMIT_PAID", "50"))

# === 功能开关 ===
ENABLE_PAYMENT = os.getenv("ENABLE_PAYMENT", "false").lower() == "true"
ENABLE_AI = os.getenv("ENABLE_AI", "true").lower() == "true"
ENABLE_DATA_EXPORT = os.getenv("ENABLE_DATA_EXPORT", "true").lower() == "true"
ENABLE_ACCOUNT_DELETION = os.getenv("ENABLE_ACCOUNT_DELETION", "true").lower() == "true"
