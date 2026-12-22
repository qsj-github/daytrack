import re
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy.orm import Session
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm.exc import StaleDataError
from pydantic import BaseModel, Field, field_validator
from models import User, get_db
from auth import (
    ACCESS_COOKIE, REFRESH_COOKIE,
    hash_password, verify_password, create_access_token, create_refresh_token,
    verify_refresh_token, revoke_refresh_token, _is_paid_active, get_current_user
)
from config import COOKIE_SAMESITE, COOKIE_SECURE, ACCESS_TOKEN_EXPIRE_MINUTES
# 【M-1】使用公共限流器（DB 存储跨 worker 精确一致）
from db_rate_limit import DBRateLimiter

router = APIRouter(prefix="/api/auth", tags=["auth"])

# 通用认证限流：账号+IP 双键，每分钟 5 次。
# 校园 NAT 下不同账号各自分桶互不挤占；单账号暴力破解由下方 10 分钟 5 次失败锁定承担。
_rate_limiter = DBRateLimiter(scope="auth_ip", window_seconds=60, max_requests=5)

# 账户级登录失败限流：同一用户名 10 分钟内失败 5 次后锁定
_login_fail_limiter = DBRateLimiter(scope="login_fail", window_seconds=600, max_requests=5)

# 密码校验正则：至少8位，包含字母和数字
_PASSWORD_PATTERN = re.compile(r'^(?=.*[A-Za-z])(?=.*\d)[A-Za-z\d@$!%*#?&_]{8,}$')


def _validate_password_strength(password: str) -> str | None:
    """校验密码强度。返回错误信息，None表示通过。"""
    if len(password) < 8:
        return "密码长度至少8位"
    if len(password) > 128:
        return "密码长度不能超过128位"
    if not re.search(r'[A-Za-z]', password):
        return "密码必须包含至少一个字母"
    if not re.search(r'\d', password):
        return "密码必须包含至少一个数字"
    return None


def _check_rate_limit(key: str) -> None:
    _rate_limiter.check_with_headers(key, "请求过于频繁，请稍后再试")


def _check_login_fail_limit(username: str) -> None:
    """检查账户级登录失败次数，超出则锁定。锁定窗口结束后由 RateLimiter 自动释放。

    只读检查（count），不写入时间戳——写入由 _record_login_failure 在
    验证失败后单独完成，成功登录则 reset 清零。
    """
    count = _login_fail_limiter.count(username)
    if count >= 5:
        raise _login_fail_limiter.rate_limit_exception_for(
            username, "登录失败次数过多，请10分钟后再试", count=count
        )


def _record_login_failure(username: str) -> None:
    """记录一次登录失败（登录成功前的失败计数，锁定窗口内累计）。"""
    _login_fail_limiter.record_hit(username)


class RegisterRequest(BaseModel):
    username: str = Field(..., min_length=3, max_length=32, pattern=r'^[a-zA-Z0-9_]+$')
    password: str = Field(..., min_length=8, max_length=128)
    nickname: str = Field("", max_length=64)

    @field_validator('password')
    @classmethod
    def validate_password(cls, v: str) -> str:
        err = _validate_password_strength(v)
        if err:
            raise ValueError(err)
        return v


class LoginRequest(BaseModel):
    username: str = Field(..., min_length=1, max_length=32)
    password: str = Field(..., min_length=1, max_length=128)


class RefreshRequest(BaseModel):
    # Cookie 为主（HttpOnly 会话）；body 传入保留为兼容路径
    refresh_token: str | None = Field(None, min_length=32, max_length=256)


class LogoutRequest(BaseModel):
    refresh_token: str | None = None


class AuthResponse(BaseModel):
    # token 改由 HttpOnly Cookie 携带，body 只回业务字段（缩小 XSS 窃取面）
    user: dict
    expires_in: int = ACCESS_TOKEN_EXPIRE_MINUTES * 60  # 与 access token TTL 对齐


def _set_auth_cookies(response: Response, access_token: str, refresh_token: str) -> None:
    """签发会话 Cookie。max_age 与 config.ACCESS_TOKEN_EXPIRE_MINUTES / REFRESH_TOKEN_EXPIRE_DAYS 对齐。"""
    common = {"httponly": True, "secure": COOKIE_SECURE, "samesite": COOKIE_SAMESITE, "path": "/"}
    response.set_cookie(key=ACCESS_COOKIE, value=access_token, max_age=ACCESS_TOKEN_EXPIRE_MINUTES * 60, **common)
    response.set_cookie(key=REFRESH_COOKIE, value=refresh_token, max_age=7 * 24 * 60 * 60, **common)


def _clear_auth_cookies(response: Response) -> None:
    common = {"httponly": True, "secure": COOKIE_SECURE, "samesite": COOKIE_SAMESITE, "path": "/"}
    response.delete_cookie(key=ACCESS_COOKIE, **common)
    response.delete_cookie(key=REFRESH_COOKIE, **common)


@router.post("/register", response_model=AuthResponse)
def register(req: RegisterRequest, request: Request, response: Response, db: Session = Depends(get_db)):
    client_ip = request.client.host if request.client else "unknown"
    _check_rate_limit(f"register:{client_ip}:{req.username}")

    # 密码强度校验（Pydantic已校验，这里防御性重复检查）
    pwd_err = _validate_password_strength(req.password)
    if pwd_err:
        raise HTTPException(status_code=400, detail=pwd_err)

    existing = db.query(User).filter(User.username == req.username).first()
    if existing:
        raise HTTPException(status_code=400, detail="用户名已存在")

    user = User(
        username=req.username,
        nickname=req.nickname or req.username,
        password_hash=hash_password(req.password),
    )
    db.add(user)
    try:
        db.commit()
    except IntegrityError:
        # 并发同名注册：先查后插竞态，唯一约束兜底，返回 400 而非 500
        db.rollback()
        raise HTTPException(status_code=400, detail="用户名已存在")
    db.refresh(user)

    access_token = create_access_token({"sub": user.id})
    refresh_token = create_refresh_token(db, user.id)
    _set_auth_cookies(response, access_token, refresh_token)
    return AuthResponse(
        user={"id": user.id, "username": user.username, "is_paid": _is_paid_active(user), "role": "user"},
    )


@router.post("/login", response_model=AuthResponse)
def login(req: LoginRequest, request: Request, response: Response, db: Session = Depends(get_db)):
    client_ip = request.client.host if request.client else "unknown"
    _check_rate_limit(f"login:{client_ip}:{req.username}")
    _check_login_fail_limit(req.username)

    user = db.query(User).filter(User.username == req.username).first()
    if not user or not verify_password(req.password, user.password_hash):
        _record_login_failure(req.username)
        raise HTTPException(status_code=401, detail="用户名或密码错误")

    if not user.is_active:
        raise HTTPException(status_code=403, detail="账户已被禁用")

    # 登录成功：清零失败计数，避免正常用户反复登录（多设备/重装）被累计锁定
    _login_fail_limiter.reset(req.username)

    access_token = create_access_token({"sub": user.id})
    refresh_token = create_refresh_token(db, user.id)
    _set_auth_cookies(response, access_token, refresh_token)
    return AuthResponse(
        user={"id": user.id, "username": user.username, "is_paid": _is_paid_active(user), "role": "admin" if user.is_admin else "user"},
    )


@router.post("/refresh", response_model=AuthResponse)
def refresh_token(
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
    req: RefreshRequest | None = None,
):
    """使用 refresh token 换发新会话。优先读 HttpOnly Cookie，body 传入保留为兼容路径。

    轮换语义：吊销旧 refresh token，签发新的并重写 Cookie。
    body 为可选：Cookie 会话刷新时前端不携带 body（缺失时 FastAPI 不可返回 422）。
    """
    token = request.cookies.get(REFRESH_COOKIE) or (req.refresh_token if req else None)
    if not token:
        raise HTTPException(status_code=401, detail="Missing refresh token")

    user = verify_refresh_token(db, token)
    if not user:
        raise HTTPException(status_code=401, detail="Refresh token 无效或已过期")

    # 轮换：吊销旧 refresh token，签发新的。
    # 并发刷新/注销时若旧 token 已被其他请求吊销或行被清理，按无效 refresh 返回 401，
    # 避免重复签发新 token 或把 StaleDataError 暴露为 500。
    try:
        revoked = revoke_refresh_token(db, token)
    except StaleDataError:
        db.rollback()
        raise HTTPException(status_code=401, detail="Refresh token 无效或已过期")
    if not revoked:
        raise HTTPException(status_code=401, detail="Refresh token 无效或已过期")
    new_access = create_access_token({"sub": user.id})
    new_refresh = create_refresh_token(db, user.id)
    _set_auth_cookies(response, new_access, new_refresh)
    return AuthResponse(
        user={"id": user.id, "username": user.username, "is_paid": _is_paid_active(user), "role": "admin" if user.is_admin else "user"},
    )


@router.post("/logout")
def logout(
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
    req: LogoutRequest | None = None,
):
    """用户登出：吊销 refresh token（Cookie 或 body 提供）并清除会话 Cookie。

    不依赖 access token 有效性：即使 access token 已过期/缺失（get_current_user
    会 401），也必须清理 HttpOnly Cookie 并吊销 refresh token，返回成功（幂等）。
    body 为可选：前端登出不携带 body（缺失时 FastAPI 不可返回 422，否则 Cookie 无法清除）。
    """
    token = request.cookies.get(REFRESH_COOKIE) or (req.refresh_token if req else None)
    stale_error = False
    if token:
        try:
            revoke_refresh_token(db, token)
        except StaleDataError:
            # 并发注销/清理导致 ORM 更新目标行已不存在：幂等收敛为 204，仍清理 Cookie。
            db.rollback()
            stale_error = True
    if stale_error:
        resp = Response(status_code=204)
        _clear_auth_cookies(resp)
        return resp
    _clear_auth_cookies(response)
    return {"success": True}


@router.get("/me")
def get_me(current_user: User = Depends(get_current_user)):
    """获取当前用户信息。"""
    return {
        "id": current_user.id,
        "username": current_user.username,
        "nickname": current_user.nickname,
        "is_paid": _is_paid_active(current_user),
        "is_admin": current_user.is_admin,
        "role": "admin" if current_user.is_admin else "user",
    }
