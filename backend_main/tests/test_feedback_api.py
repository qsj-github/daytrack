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
        json={"content": "这是一个测试反馈，描述了一个 bug：" + "x" * 20},
        headers=auth_headers,
    )
    assert resp.status_code == 200
    data = resp.json()
    assert "id" in data
    assert "created_at" in data


def test_submit_feedback_too_short(client, auth_headers):
    """内容短于 30 字返回 422。"""
    resp = client.post(
        "/api/feedback",
        json={"content": "太短了"},
        headers=auth_headers,
    )
    assert resp.status_code == 422


def test_submit_feedback_too_long(client, auth_headers):
    """内容超过 500 字返回 422。"""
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
        json={"content": "x" * 30},
    )
    assert resp.status_code == 401


def test_submit_feedback_rate_limited(client, auth_headers):
    """1 小时内第 3 次提交返回 429。"""
    content = "x" * 30
    for _ in range(2):
        resp = client.post("/api/feedback", json={"content": content}, headers=auth_headers)
        assert resp.status_code == 200
    # 第 3 次应被限流
    resp = client.post("/api/feedback", json={"content": content}, headers=auth_headers)
    assert resp.status_code == 429
    assert "频繁" in resp.json().get("detail", "")
