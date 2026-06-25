import re
import time
from collections import defaultdict
from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session
from pydantic import BaseModel, Field
from models import User, get_db
from auth import hash_password, verify_password, create_access_token, _is_paid_active

router = APIRouter(prefix="/api/auth", tags=["auth"])

# Simple in-memory rate limiter
_rate_limits: dict[str, list[float]] = defaultdict(list)
RATE_LIMIT_WINDOW = 60  # seconds
RATE_LIMIT_MAX = 5  # requests per window

# 账户级登录失败限流：同一用户名失败 5 次后锁定 10 分钟
_login_failures: dict[str, list[float]] = defaultdict(list)
LOGIN_FAIL_WINDOW = 600  # 10 minutes
LOGIN_FAIL_MAX = 5


def _check_rate_limit(key: str) -> None:
    now = time.time()
    _rate_limits[key] = [t for t in _rate_limits[key] if now - t < RATE_LIMIT_WINDOW]
    if len(_rate_limits[key]) >= RATE_LIMIT_MAX:
        raise HTTPException(status_code=429, detail="Too many requests, try again later")
    _rate_limits[key].append(now)


def _check_login_fail_limit(username: str) -> None:
    """检查账户级登录失败次数，超出则锁定。"""
    now = time.time()
    _login_failures[username] = [t for t in _login_failures[username] if now - t < LOGIN_FAIL_WINDOW]
    if len(_login_failures[username]) >= LOGIN_FAIL_MAX:
        raise HTTPException(status_code=429, detail="Too many failed login attempts. Try again later.")


def _record_login_failure(username: str) -> None:
    """记录一次登录失败。"""
    _login_failures[username].append(time.time())


class RegisterRequest(BaseModel):
    username: str = Field(..., min_length=3, max_length=32, pattern=r'^[a-zA-Z0-9_]+$')
    password: str = Field(..., min_length=6, max_length=128)
    nickname: str = Field("", max_length=64)


class LoginRequest(BaseModel):
    username: str = Field(..., min_length=1, max_length=32)
    password: str = Field(..., min_length=1, max_length=128)


class AuthResponse(BaseModel):
    token: str
    user: dict


@router.post("/register", response_model=AuthResponse)
def register(req: RegisterRequest, request: Request, db: Session = Depends(get_db)):
    client_ip = request.client.host if request.client else "unknown"
    _check_rate_limit(f"register:{client_ip}")

    existing = db.query(User).filter(User.username == req.username).first()
    if existing:
        raise HTTPException(status_code=400, detail="Username already exists")

    user = User(
        username=req.username,
        nickname=req.nickname or req.username,
        password_hash=hash_password(req.password),
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    token = create_access_token({"sub": user.id})
    return AuthResponse(
        token=token,
        user={"id": user.id, "username": user.username, "is_paid": _is_paid_active(user), "role": "user"},
    )


@router.post("/login", response_model=AuthResponse)
def login(req: LoginRequest, request: Request, db: Session = Depends(get_db)):
    client_ip = request.client.host if request.client else "unknown"
    _check_rate_limit(f"login:{client_ip}")
    _check_login_fail_limit(req.username)

    user = db.query(User).filter(User.username == req.username).first()
    if not user or not verify_password(req.password, user.password_hash):
        _record_login_failure(req.username)
        raise HTTPException(status_code=401, detail="Invalid credentials")

    if not user.is_active:
        raise HTTPException(status_code=403, detail="Account disabled")

    token = create_access_token({"sub": user.id})
    return AuthResponse(
        token=token,
        user={"id": user.id, "username": user.username, "is_paid": _is_paid_active(user), "role": "admin" if user.is_admin else "user"},
    )
