"""Error report API endpoint tests."""
from datetime import datetime, timedelta

import pytest
from fastapi.testclient import TestClient

from main import app
from auth import create_access_token
from db_rate_limit import DBRateLimiter
from models import User, ErrorReport, SessionLocal, init_db

_TEST_USERNAME = "test_errors_user"


@pytest.fixture(scope="module")
def client():
    init_db()
    db = SessionLocal()
    try:
        if not db.query(User).filter(User.username == "admin").first():
            db.add(User(username="admin", password_hash="x", is_admin=True))
            db.commit()
    finally:
        db.close()
    with TestClient(app) as c:
        yield c


@pytest.fixture
def auth_token():
    db = SessionLocal()
    try:
        user = db.query(User).filter(User.username == _TEST_USERNAME).first()
        if not user:
            user = User(username=_TEST_USERNAME, password_hash="x", is_active=True)
            db.add(user)
            db.commit()
            db.refresh(user)
        token = create_access_token({"sub": str(user.id)})
        return (token, user.id)
    finally:
        db.close()


@pytest.fixture
def auth_headers(auth_token):
    return {"Authorization": f"Bearer {auth_token[0]}"}


# error_ip 限流器与模块内单例同 scope，测试间需清零
_limiter = DBRateLimiter(scope="error_ip", window_seconds=60, max_requests=10)


@pytest.fixture(autouse=True)
def clean_reports_and_rate_limit():
    """每个测试前清空 error_reports 表与 IP 限流计数。"""
    db = SessionLocal()
    try:
        db.query(ErrorReport).delete()
        db.commit()
    finally:
        db.close()
    _limiter.reset()
    yield


def _valid_payload(**overrides) -> dict:
    base = {
        "kind": "window-error",
        "message": "TypeError: x is undefined",
        "stack": "at foo (bar.ts:1:1)\n    at baz (qux.ts:2:2)",
        "page_url": "http://localhost:5173/practice",
        "user_agent": "Mozilla/5.0 (Windows NT 10.0) TestClient",
        "app_version": "0.1.0",
    }
    base.update(overrides)
    return base


def test_client_ip_falls_back_when_client_host_none():
    """client.host 为 None/缺失时确定性回落为 unknown（不抛异常、不读 XFF）。"""
    from starlette.requests import Request

    from routers.errors import _client_ip

    base_scope = {
        "type": "http",
        "method": "POST",
        "path": "/api/errors",
        "headers": [],
        "query_string": b"",
        "server": ("testserver", 80),
        "scheme": "http",
    }
    assert _client_ip(Request({**base_scope, "client": (None, 0)})) == "unknown"
    assert _client_ip(Request(base_scope)) == "unknown"
    assert _client_ip(Request({**base_scope, "client": ("203.0.113.9", 12345)})) == "203.0.113.9"


def test_submit_error_logged_in_attributed(client, auth_headers, auth_token):
    """登录用户上报，user_id 归因入库。"""
    resp = client.post("/api/errors", json=_valid_payload(), headers=auth_headers)
    assert resp.status_code == 200
    assert "id" in resp.json()

    db = SessionLocal()
    try:
        report = db.query(ErrorReport).first()
        assert report is not None
        assert report.user_id == auth_token[1]
        assert report.kind == "window-error"
        assert report.message == "TypeError: x is undefined"
        assert report.app_version == "0.1.0"
    finally:
        db.close()


def test_submit_error_anonymous_user_id_null(client):
    """未登录上报成功，user_id 为 NULL。"""
    resp = client.post("/api/errors", json=_valid_payload(kind="unhandledrejection"))
    assert resp.status_code == 200

    db = SessionLocal()
    try:
        report = db.query(ErrorReport).first()
        assert report is not None
        assert report.user_id is None
        assert report.kind == "unhandledrejection"
    finally:
        db.close()


def test_submit_error_invalid_kind_422(client, auth_headers):
    """非法 kind 返回 422。"""
    resp = client.post(
        "/api/errors",
        json=_valid_payload(kind="not-a-kind"),
        headers=auth_headers,
    )
    assert resp.status_code == 422


def test_submit_error_message_too_long_422(client, auth_headers):
    """message 超过 500 字返回 422。"""
    resp = client.post(
        "/api/errors",
        json=_valid_payload(message="x" * 501),
        headers=auth_headers,
    )
    assert resp.status_code == 422


def test_submit_error_stack_truncated(client, auth_headers):
    """stack 超 4000 字符时截断入库（不 422，错误栈可无损截断）。"""
    resp = client.post(
        "/api/errors",
        json=_valid_payload(stack="s" * 5000),
        headers=auth_headers,
    )
    assert resp.status_code == 200

    db = SessionLocal()
    try:
        report = db.query(ErrorReport).first()
        assert report is not None
        assert len(report.stack) == 4000
    finally:
        db.close()


def test_submit_error_rate_limited_429(client, auth_headers):
    """60s 内第 11 次上报返回 429（IP 限流 10 次/60s）。"""
    for _ in range(10):
        resp = client.post("/api/errors", json=_valid_payload(), headers=auth_headers)
        assert resp.status_code == 200
    resp = client.post("/api/errors", json=_valid_payload(), headers=auth_headers)
    assert resp.status_code == 429


@pytest.fixture
def admin_token():
    db = SessionLocal()
    try:
        user = db.query(User).filter(User.username == "admin").first()
        token = create_access_token({"sub": str(user.id)})
        return token
    finally:
        db.close()


@pytest.fixture
def admin_headers(admin_token):
    return {"Authorization": f"Bearer {admin_token}"}


def _seed_report(db, message="seed error", days_ago=0, user_id=None):
    """插入一条错误上报。"""
    report = ErrorReport(
        user_id=user_id,
        kind="errorboundary",
        message=message,
        stack="at seed (seed.ts:1:1)",
        page_url="http://localhost:5173/home",
        user_agent="seed-agent",
        app_version="0.1.0",
        created_at=datetime.utcnow() - timedelta(days=days_ago),
    )
    db.add(report)
    db.commit()
    db.refresh(report)
    return report


def test_admin_list_errors_with_username(client, admin_headers, auth_token):
    """admin 列表返回归因 username 与分页字段。"""
    db = SessionLocal()
    try:
        _seed_report(db, user_id=auth_token[1])
    finally:
        db.close()

    resp = client.get("/api/admin/errors", headers=admin_headers)
    assert resp.status_code == 200
    data = resp.json()
    assert data["total"] >= 1
    assert data["page"] == 1
    item = data["items"][0]
    assert item["user_id"] == auth_token[1]
    assert item["username"] == _TEST_USERNAME
    assert item["kind"] == "errorboundary"
    assert item["stack"] == "at seed (seed.ts:1:1)"
    assert item["app_version"] == "0.1.0"


def test_admin_list_errors_anonymous_username_null(client, admin_headers):
    """匿名上报在列表中 username 为 null。"""
    db = SessionLocal()
    try:
        _seed_report(db, message="anonymous error")
    finally:
        db.close()

    resp = client.get("/api/admin/errors", headers=admin_headers)
    assert resp.status_code == 200
    item = next(i for i in resp.json()["items"] if i["message"] == "anonymous error")
    assert item["username"] is None


def test_admin_list_errors_forbidden_for_normal_user(client, auth_headers):
    """普通用户访问 admin 端点返回 403。"""
    resp = client.get("/api/admin/errors", headers=auth_headers)
    assert resp.status_code == 403


def test_admin_list_errors_time_range_filter(client, admin_headers):
    """时间范围筛选生效。"""
    db = SessionLocal()
    try:
        _seed_report(db, message="old error ten days ago", days_ago=10)
        _seed_report(db, message="fresh error today")
    finally:
        db.close()

    resp = client.get("/api/admin/errors?range=7d", headers=admin_headers)
    assert resp.status_code == 200
    messages = [i["message"] for i in resp.json()["items"]]
    assert "old error ten days ago" not in messages
    assert "fresh error today" in messages

    resp = client.get("/api/admin/errors?range=all", headers=admin_headers)
    assert resp.status_code == 200
    messages = [i["message"] for i in resp.json()["items"]]
    assert "old error ten days ago" in messages


def test_admin_list_errors_pagination(client, admin_headers):
    """分页生效：pageSize=1 时 total 为全部、每页 1 条。"""
    db = SessionLocal()
    try:
        _seed_report(db, message="page item 1")
        _seed_report(db, message="page item 2")
    finally:
        db.close()

    resp = client.get("/api/admin/errors?pageSize=1", headers=admin_headers)
    assert resp.status_code == 200
    data = resp.json()
    assert data["total"] >= 2
    assert len(data["items"]) == 1
    assert data["pageSize"] == 1

    resp = client.get("/api/admin/errors?pageSize=1&page=2", headers=admin_headers)
    assert resp.status_code == 200
    assert len(resp.json()["items"]) == 1
