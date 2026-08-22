"""Feedback API endpoint tests."""
from datetime import datetime, timedelta

import pytest
from fastapi.testclient import TestClient

from main import app
from auth import create_access_token
from models import User, Feedback, SessionLocal, init_db

_TEST_USERNAME = "test_feedback_user"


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
        return token
    finally:
        db.close()


@pytest.fixture
def auth_headers(auth_token):
    return {"Authorization": f"Bearer {auth_token}"}


@pytest.fixture(autouse=True)
def clean_feedbacks():
    """每个测试前清空 feedbacks 表，避免限流累积。"""
    db = SessionLocal()
    try:
        db.query(Feedback).delete()
        db.commit()
    finally:
        db.close()
    yield


def test_submit_feedback_success(client, auth_headers):
    """登录用户成功提交反馈。"""
    resp = client.post(
        "/api/feedback",
        json={"content": "这是一个测试反馈"},
        headers=auth_headers,
    )
    assert resp.status_code == 200
    data = resp.json()
    assert "id" in data
    assert "created_at" in data


def test_submit_feedback_too_short(client, auth_headers):
    """内容短于 5 字返回 422。"""
    resp = client.post(
        "/api/feedback",
        json={"content": "太短"},
        headers=auth_headers,
    )
    assert resp.status_code == 422


def test_submit_feedback_too_long(client, auth_headers):
    """内容超过 500 字返回 422（实现上限为 500 字，见 FeedbackCreate.validate_content）。"""
    resp = client.post(
        "/api/feedback",
        json={"content": "x" * 501},
        headers=auth_headers,
    )
    assert resp.status_code == 422


def test_submit_feedback_unauthorized(client):
    """未登录返回 401。"""
    resp = client.post(
        "/api/feedback",
        json={"content": "合法长度反馈"},
    )
    assert resp.status_code == 401


def test_submit_feedback_rate_limited(client, auth_headers):
    """1 小时内第 3 次提交返回 429。"""
    content = "合法长度反馈内容"
    for _ in range(2):
        resp = client.post("/api/feedback", json={"content": content}, headers=auth_headers)
        assert resp.status_code == 200
    # 第 3 次应被限流
    resp = client.post("/api/feedback", json={"content": content}, headers=auth_headers)
    assert resp.status_code == 429
    assert "频繁" in resp.json().get("detail", "")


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


def _seed_feedback(db, username="alice", content="测试反馈内容" + "x" * 20):
    """插入一条反馈记录。"""
    user = db.query(User).filter(User.username == username).first()
    if not user:
        user = User(username=username, password_hash="x", is_active=True)
        db.add(user)
        db.commit()
        db.refresh(user)
    fb = Feedback(user_id=user.id, username=user.username, content=content)
    db.add(fb)
    db.commit()
    db.refresh(fb)
    return fb


def test_admin_list_feedback_success(client, admin_headers):
    """admin 能查看反馈列表。"""
    db = SessionLocal()
    try:
        _seed_feedback(db, "alice", "做题时点击选项没反应" + "x" * 15)
    finally:
        db.close()

    resp = client.get("/api/admin/feedback", headers=admin_headers)
    assert resp.status_code == 200
    data = resp.json()
    assert "items" in data
    assert "total" in data
    assert data["total"] >= 1
    item = data["items"][0]
    assert "id" in item
    assert "username" in item
    assert "content" in item
    assert "created_at" in item


def test_admin_list_feedback_forbidden_for_normal_user(client, auth_headers):
    """普通用户访问 admin 端点返回 403。"""
    resp = client.get("/api/admin/feedback", headers=auth_headers)
    assert resp.status_code == 403


def test_admin_list_feedback_time_range_filter(client, admin_headers):
    """时间范围筛选生效。"""
    db = SessionLocal()
    try:
        # 插入一条 10 天前的反馈
        old_fb = Feedback(
            user_id=db.query(User).filter(User.username == "admin").first().id,
            username="admin",
            content="十天前的反馈" + "x" * 20,
            created_at=datetime.utcnow() - timedelta(days=10),
        )
        db.add(old_fb)
        db.commit()
    finally:
        db.close()

    # 7d 范围应不含 10 天前的
    resp = client.get("/api/admin/feedback?range=7d", headers=admin_headers)
    assert resp.status_code == 200
    assert all("十天前的反馈" not in item["content"] for item in resp.json()["items"])

    # all 范围应包含
    resp = client.get("/api/admin/feedback?range=all", headers=admin_headers)
    assert resp.status_code == 200
    assert any("十天前的反馈" in item["content"] for item in resp.json()["items"])
