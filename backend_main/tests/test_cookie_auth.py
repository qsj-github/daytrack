"""Cookie 会话链路测试 — JWT 迁移 HttpOnly Cookie 后的核心语义。

覆盖：登录签发 HttpOnly Cookie（body 不再含 token）、/me 以 Cookie 鉴权、
刷新轮换（旧 refresh token 被吊销）、CSRF Origin 校验、登出清理、
Authorization header 兼容路径仍可用。

运行: cd backend_main && python -m pytest tests/test_cookie_auth.py -v
"""
import pytest
from fastapi.testclient import TestClient

from main import app
from models import User, SessionLocal, init_db
from auth import create_access_token, hash_password
from routers.auth import _rate_limiter, _login_fail_limiter

_PASSWORD = "Abcd1234"


@pytest.fixture
def client():
    init_db()
    db = SessionLocal()
    try:
        for uname in ("cookie_user", "csrf_user", "header_user"):
            db.query(User).filter(User.username == uname).delete()
        db.commit()
    finally:
        db.close()
    with TestClient(app) as c:
        yield c


@pytest.fixture(autouse=True)
def reset_limiters():
    """每个测试前后重置限流器，避免 IP 级 5/min 限额跨用例串扰。"""
    init_db()
    _rate_limiter.reset()
    _login_fail_limiter.reset()
    yield
    _rate_limiter.reset()
    _login_fail_limiter.reset()


def _cookie_value(resp, name: str) -> str:
    """从 Set-Cookie 头列表中取指定 cookie 的值。"""
    for raw in resp.headers.get_list("set-cookie"):
        if raw.startswith(f"{name}="):
            return raw.split("=", 1)[1].split(";", 1)[0]
    raise AssertionError(f"cookie {name} not found in response")


def test_login_sets_httponly_cookies_and_body_has_no_token(client):
    resp = client.post(
        "/api/auth/register", json={"username": "cookie_user", "password": _PASSWORD}
    )
    assert resp.status_code == 200, resp.text

    # body 不再返回 token
    body = resp.json()
    assert "token" not in body and "refresh_token" not in body
    assert body["user"]["username"] == "cookie_user"

    # Cookie 已签发且带 HttpOnly
    set_cookies = "\n".join(resp.headers.get_list("set-cookie"))
    assert "daytrack_at=" in set_cookies and "daytrack_rt=" in set_cookies
    assert "httponly" in set_cookies.lower()


def test_me_with_cookie_session(client):
    client.post("/api/auth/register", json={"username": "cookie_user", "password": _PASSWORD})
    client.post("/api/auth/login", json={"username": "cookie_user", "password": _PASSWORD})

    # TestClient 的 cookie jar 自动携带会话
    me = client.get("/api/auth/me")
    assert me.status_code == 200, me.text
    assert me.json()["username"] == "cookie_user"


def test_refresh_rotates_and_revokes_old_token(client):
    client.post("/api/auth/register", json={"username": "cookie_user", "password": _PASSWORD})
    login_resp = client.post("/api/auth/login", json={"username": "cookie_user", "password": _PASSWORD})
    old_rt = _cookie_value(login_resp, "daytrack_rt")

    # 用旧 rt 显式刷新 → 成功并下发新 Cookie
    # 清空 jar 确保本次请求只携带显式传入的旧 rt，不产生同名重复 Cookie
    client.cookies.clear()
    resp = client.post("/api/auth/refresh", cookies={"daytrack_rt": old_rt})
    assert resp.status_code == 200, resp.text
    assert "token" not in resp.json()

    # 旧 rt 已被轮换吊销 → 再次使用应 401
    # 上次刷新已向 jar 写入新 rt，先清空再显式携带旧 rt（避免版本相关的 Cookie 顺序差异）
    client.cookies.clear()
    resp2 = client.post("/api/auth/refresh", cookies={"daytrack_rt": old_rt})
    assert resp2.status_code == 401


def test_csrf_origin_rejected(client):
    client.post("/api/auth/register", json={"username": "csrf_user", "password": _PASSWORD})

    # 恶意 Origin：浏览器跨站写请求必带 Origin，不在白名单 → 403（在限流/认证之前拦截）
    evil = client.post(
        "/api/auth/login",
        json={"username": "csrf_user", "password": _PASSWORD},
        headers={"Origin": "https://evil.example"},
    )
    assert evil.status_code == 403

    # 白名单 Origin（开发默认 CORS_ORIGINS）→ 正常放行
    ok = client.post(
        "/api/auth/login",
        json={"username": "csrf_user", "password": _PASSWORD},
        headers={"Origin": "http://localhost:5173"},
    )
    assert ok.status_code == 200


def test_logout_clears_cookies(client):
    client.post("/api/auth/register", json={"username": "cookie_user", "password": _PASSWORD})
    client.post("/api/auth/login", json={"username": "cookie_user", "password": _PASSWORD})

    resp = client.post("/api/auth/logout")
    assert resp.status_code == 200
    set_cookies = "\n".join(resp.headers.get_list("set-cookie"))
    assert "daytrack_at=" in set_cookies and "daytrack_rt=" in set_cookies

    # 清理后的 Cookie 不再能通过 /me
    me = client.get("/api/auth/me")
    assert me.status_code == 401


def test_authorization_header_still_supported(client):
    """兼容路径：直接签发的 access token 经 Authorization header 仍可鉴权（脚本/旧客户端）。"""
    db = SessionLocal()
    try:
        user = User(
            username="header_user",
            nickname="header",
            password_hash=hash_password(_PASSWORD),
        )
        db.add(user)
        db.commit()
        db.refresh(user)
        token = create_access_token({"sub": user.id})
    finally:
        db.close()

    resp = client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert resp.status_code == 200
    assert resp.json()["username"] == "header_user"
