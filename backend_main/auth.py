from datetime import datetime, timedelta
from typing import Optional
import jwt  # PyJWT（python-jose 3.3.0 已停维护，替换为活跃维护的 PyJWT）
from jwt.exceptions import PyJWTError
import bcrypt  # passlib 1.7.4 已停维护，改为 bcrypt 直连
from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from sqlalchemy.orm import Session
from models import User, RefreshToken, get_db
from config import SECRET_KEY, ALGORITHM, ACCESS_TOKEN_EXPIRE_MINUTES, REFRESH_TOKEN_EXPIRE_DAYS
import secrets
import hashlib

security = HTTPBearer(auto_error=False)

# 会话 Cookie 名：body 不再返回 token，前端全量携带 HttpOnly Cookie
ACCESS_COOKIE = "daytrack_at"
REFRESH_COOKIE = "daytrack_rt"


def _token_hash(token: str) -> str:
    """对明文 refresh token 做 SHA-256 摘要。

    DB 中只存摘要（64 hex），客户端拿到的是明文。即使 DB 泄漏，明文口令也无法从
    摘要反推，防止会话被直接劫持。
    """
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def _to_bcrypt_secret(password: str) -> bytes:
    """UTF-8 编码并截断到 bcrypt 的 72 字节硬限制。

    与 passlib 1.7.4 的静默截断语义一致：既有用户的长密码哈希迁移后仍可验证。
    """
    return password.encode("utf-8")[:72]


def hash_password(password: str) -> str:
    # gensalt 默认 12 轮 + $2b$ 前缀，与 passlib CryptContext(schemes=["bcrypt"]) 默认一致
    return bcrypt.hashpw(_to_bcrypt_secret(password), bcrypt.gensalt()).decode("utf-8")


def verify_password(plain_password: str, hashed_password: str) -> bool:
    return bcrypt.checkpw(
        _to_bcrypt_secret(plain_password), hashed_password.encode("utf-8")
    )


def create_access_token(data: dict, expires_delta: Optional[timedelta] = None) -> str:
    to_encode = data.copy()
    # PyJWT 2.10+/OIDC 规范要求 sub 必须是 string（与此前 python-jose 行为一致）
    if "sub" in to_encode and not isinstance(to_encode["sub"], str):
        to_encode["sub"] = str(to_encode["sub"])
    expire = datetime.utcnow() + (expires_delta or timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES))
    to_encode.update({"exp": expire, "type": "access"})
    return jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)


def create_refresh_token(db: Session, user_id: int) -> str:
    """Create a refresh token and store encrypted hash in DB for rotation/revocation.

    DB 只存 SHA-256 摘要（_token_hash），客户端获取的是明文 token。
    """
    token = secrets.token_urlsafe(48)
    expires_at = datetime.utcnow() + timedelta(days=REFRESH_TOKEN_EXPIRE_DAYS)
    db_token = RefreshToken(
        token=_token_hash(token),
        user_id=user_id,
        expires_at=expires_at,
        revoked=False,
    )
    db.add(db_token)
    db.commit()
    return token


def verify_refresh_token(db: Session, token: str) -> Optional[User]:
    """Verify refresh token and return associated user. Token rotation supported."""
    db_token = db.query(RefreshToken).filter(
        RefreshToken.token == _token_hash(token),
        RefreshToken.revoked == False,
    ).first()
    if not db_token:
        return None
    if db_token.expires_at < datetime.utcnow():
        # Cleanup expired token
        db.delete(db_token)
        db.commit()
        return None
    user = db.query(User).filter(User.id == db_token.user_id, User.is_active == True).first()
    return user


def revoke_refresh_token(db: Session, token: str) -> bool:
    """幂等吊销 refresh token（供登出/轮换使用）。

    使用单条原子 UPDATE（WHERE revoked = False）而不是 ORM 实例赋值：
    并发注销、清理任务删除行等场景不会触发 SQLAlchemy StaleDataError；
    行不存在或已吊销时返回 False，由调用方按幂等成功处理。
    """
    updated = (
        db.query(RefreshToken)
        .filter(RefreshToken.token == _token_hash(token), RefreshToken.revoked == False)
        .update({RefreshToken.revoked: True}, synchronize_session=False)
    )
    db.commit()
    return updated > 0


def _is_paid_active(user: User) -> bool:
    """判断用户付费状态是否有效（paid_until 未过期）。"""
    if not user.is_paid:
        return False
    if user.paid_until and user.paid_until < datetime.utcnow():
        return False
    return True


def is_paid_or_admin(user: User) -> bool:
    """统一的付费/管理员额度判断：管理员视为付费；普通用户需付费且未过期。

    供 rag_proxy / scoring 等限流场景复用，避免多处重复实现。
    """
    if getattr(user, "is_admin", False):
        return True
    return _is_paid_active(user)


def get_current_user(
    request: Request,
    credentials: HTTPAuthorizationCredentials = Depends(security),
    db: Session = Depends(get_db),
) -> User:
    # 会话优先走 HttpOnly Cookie；Authorization header 保留为兼容路径（脚本/旧客户端/测试）
    token = request.cookies.get(ACCESS_COOKIE)
    if not token:
        if not credentials:
            raise HTTPException(status_code=401, detail="Not authenticated")
        token = credentials.credentials

    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        user_id_raw = payload.get("sub")
        if user_id_raw is None:
            raise HTTPException(status_code=401, detail="Invalid token")
        # sub 现在是 string，转回 int 查询数据库
        user_id = int(user_id_raw)
    except (PyJWTError, ValueError, TypeError):
        raise HTTPException(status_code=401, detail="Invalid token")

    user = db.query(User).filter(User.id == user_id).first()
    if not user or not user.is_active:
        raise HTTPException(status_code=401, detail="User not found or inactive")
    return user


def get_optional_user(
    request: Request,
    credentials: HTTPAuthorizationCredentials = Depends(security),
    db: Session = Depends(get_db),
) -> Optional[User]:
    """尽力归因用户身份：Cookie/Bearer 解析成功返回用户，任何失败返回 None。

    与 get_current_user 的区别：不抛 401——用于「登录则归因、未登录也放行」
    的端点（如前端错误上报），调用方拿到 None 时按匿名处理。
    """
    token = request.cookies.get(ACCESS_COOKIE)
    if not token and credentials:
        token = credentials.credentials
    if not token:
        return None
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        user_id = int(payload.get("sub"))
    except (PyJWTError, ValueError, TypeError):
        return None
    user = db.query(User).filter(User.id == user_id).first()
    if not user or not user.is_active:
        return None
    return user


def require_admin(current_user: User = Depends(get_current_user)) -> User:
    if not current_user.is_admin:
        raise HTTPException(status_code=403, detail="Admin access required")
    return current_user
