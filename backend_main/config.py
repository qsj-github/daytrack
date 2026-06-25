import os
import secrets
import warnings

DATABASE_URL = os.getenv("DATABASE_URL", "sqlite:///./daytrack.db")

SECRET_KEY = os.getenv("SECRET_KEY")
if not SECRET_KEY:
    SECRET_KEY = secrets.token_hex(32)
    warnings.warn("SECRET_KEY not set! Using random key (tokens will be invalid after restart)")

ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = 60 * 24 * 7

# LLM 用量限制
FREE_RATE_LIMIT_PER_MINUTE = int(os.getenv("FREE_RATE_LIMIT_PER_MINUTE", "5"))
PAID_RATE_LIMIT_PER_MINUTE = int(os.getenv("PAID_RATE_LIMIT_PER_MINUTE", "20"))
FREE_DAILY_LIMIT = int(os.getenv("FREE_DAILY_LIMIT", "30"))
PAID_DAILY_LIMIT = int(os.getenv("PAID_DAILY_LIMIT", "200"))
