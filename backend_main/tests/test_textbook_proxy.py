"""Textbook proxy route tests.

代理路由 /api/rag/textbook/by-node：JWT 鉴权 + 透传到 RAG 后端，不消耗 LLM 配额。
"""
from unittest.mock import patch, AsyncMock, MagicMock

import pytest
from fastapi.testclient import TestClient


@pytest.fixture
def client(monkeypatch):
    # RAG_API_KEY 在 rag_proxy.py 模块加载时已读取（conftest 未设置），
    # 需直接 patch module 属性，否则 _rag_headers() 会抛 503
    import routers.rag_proxy as rag_proxy_mod
    monkeypatch.setattr(rag_proxy_mod, "RAG_API_KEY", "test-key")

    # 预初始化 DB 并将 admin 密码重置为 testpassword
    # （lifespan 仅在 admin 不存在时创建，已有 admin 不会被改密）
    from models import init_db, User, SessionLocal
    from auth import hash_password
    init_db()
    db = SessionLocal()
    try:
        admin = db.query(User).filter(User.username == "admin").first()
        if admin:
            admin.password_hash = hash_password("testpassword")
        db.commit()
    finally:
        db.close()

    # 重置登录失败与 IP 限流计数（避免其他测试模块留下的状态触发锁）
    import routers.auth as auth_mod
    auth_mod._login_fail_limiter.reset()
    auth_mod._rate_limiter.reset()

    from main import app
    with TestClient(app) as c:
        yield c


def _auth_headers(client):
    """登录获取 JWT token。"""
    resp = client.post(
        "/api/auth/login",
        json={"username": "admin", "password": "testpassword"},
    )
    assert resp.status_code == 200, f"login failed: {resp.text}"
    token = resp.json()["token"]
    return {"Authorization": f"Bearer {token}"}


def test_textbook_proxy_forwards_request(client):
    """代理路由转发请求到 RAG 后端。"""
    headers = _auth_headers(client)
    with patch("routers.rag_proxy.httpx.AsyncClient") as mock_client_cls:
        # httpx.Response.json() 是同步方法 → 用 MagicMock 而非 AsyncMock
        mock_resp = MagicMock()
        mock_resp.status_code = 200
        mock_resp.json.return_value = {
            "chunks": [],
            "total": 0,
            "has_more": False,
            "node_id": "x",
        }
        mock_client = AsyncMock()
        mock_client.post.return_value = mock_resp
        mock_client.__aenter__.return_value = mock_client
        mock_client.__aexit__.return_value = None
        mock_client_cls.return_value = mock_client

        resp = client.post(
            "/api/rag/textbook/by-node",
            json={"subject": "wangdao-structures", "node_id": "ds-1.1-concept"},
            headers=headers,
        )
        assert resp.status_code == 200
        assert resp.json()["node_id"] == "x"


def test_textbook_proxy_requires_auth(client):
    """无 JWT 返回 401。"""
    resp = client.post(
        "/api/rag/textbook/by-node",
        json={"subject": "wangdao-structures", "node_id": "ds-1.1-concept"},
    )
    assert resp.status_code == 401


def test_textbook_proxy_handles_backend_unavailable(client):
    """RAG 后端不可用时返回 503。"""
    headers = _auth_headers(client)
    with patch("routers.rag_proxy.httpx.AsyncClient") as mock_client_cls:
        import httpx
        mock_client = AsyncMock()
        mock_client.post.side_effect = httpx.ConnectError("connection refused")
        mock_client.__aenter__.return_value = mock_client
        mock_client.__aexit__.return_value = None
        mock_client_cls.return_value = mock_client

        resp = client.post(
            "/api/rag/textbook/by-node",
            json={"subject": "wangdao-structures", "node_id": "ds-1.1-concept"},
            headers=headers,
        )
        assert resp.status_code == 503
