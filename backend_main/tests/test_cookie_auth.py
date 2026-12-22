"""Cookie 会话链路测试 — JWT 迁移 HttpOnly Cookie 后的核心语义。

覆盖：登录签发 HttpOnly Cookie（body 不再含 token）、/me 以 Cookie 鉴权、
刷新轮换（旧 refresh token 被吊销）、CSRF Origin 校验、登出清理、
Authorization header 兼容路径仍可用。

运行: cd backend_main && python -m pytest tests/test_cookie_auth.py -v
"""
import pytest
from fastapi.testclient import TestClient

from main import app
from models import User, RefreshToken, SessionLocal, init_db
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


def test_concurrent_logout_idempotent_and_stale_returns_204(monkeypatch):
    """并发注销幂等（D4）：同一 refresh token 并发注销不 500，StaleDataError 收敛为 204。

    用 asyncio + ASGITransport 同时发出两个 logout 请求，并将其中一个吊销调用模拟为
    并发事务导致的 StaleDataError：期望状态码为 200 + 204（无 500），两个响应都清理
    Cookie，且 refresh token 最终为 revoked=True。
    """
    import asyncio
    import threading
    import uuid

    import httpx
    from sqlalchemy.orm.exc import StaleDataError

    from auth import create_refresh_token
    from routers import auth as auth_router

    init_db()
    db = SessionLocal()
    try:
        user = User(
            username=f"logout_race_{uuid.uuid4().hex[:8]}",
            password_hash="x",
            is_active=True,
        )
        db.add(user)
        db.commit()
        db.refresh(user)
        user_id = user.id
        refresh_token = create_refresh_token(db, user_id)
    finally:
        db.close()

    real_revoke = auth_router.revoke_refresh_token
    calls = {"n": 0}
    lock = threading.Lock()

    def flaky_revoke(db_session, token):
        with lock:
            calls["n"] += 1
            n = calls["n"]
        if n == 1:
            raise StaleDataError("simulated concurrent refresh_tokens update")
        return real_revoke(db_session, token)

    monkeypatch.setattr(auth_router, "revoke_refresh_token", flaky_revoke)

    async def one_logout():
        # 每次请求独立 AsyncClient：避免第一个响应的清 Cookie Set-Cookie 影响第二个并发请求
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as ac:
            return await ac.post(
                "/api/auth/logout", headers={"Cookie": f"daytrack_rt={refresh_token}"}
            )

    async def run_concurrent():
        return await asyncio.gather(one_logout(), one_logout())

    responses = asyncio.run(run_concurrent())
    statuses = sorted(r.status_code for r in responses)
    assert statuses == [200, 204], statuses
    for resp in responses:
        cookies = "\n".join(resp.headers.get_list("set-cookie")).lower()
        assert "daytrack_at=" in cookies and "daytrack_rt=" in cookies

    from auth import _token_hash

    db = SessionLocal()
    try:
        # 按 token 摘要精确查询：SQLite 复用被删除用户的最大 id，仅按 user_id 会查到历史残留行
        token_row = (
            db.query(RefreshToken)
            .filter(RefreshToken.token == _token_hash(refresh_token))
            .first()
        )
        assert token_row is not None and token_row.revoked is True
    finally:
        db.close()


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
