"""Scoring API endpoint tests."""
from unittest.mock import patch, AsyncMock

import pytest
from fastapi.testclient import TestClient

from main import app
from auth import create_access_token
from models import User, SessionLocal, init_db, LLMUsage

_TEST_USERNAME = "test_scorer"


@pytest.fixture(scope="module")
def client():
    init_db()
    # 预创建 admin 用户，避免 lifespan 因缺少 ADMIN_PASSWORD 而失败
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
def _clean_usage():
    """每个测试前清理 test_scorer 的用量记录，避免限流污染。"""
    db = SessionLocal()
    try:
        user = db.query(User).filter(User.username == _TEST_USERNAME).first()
        if user:
            db.query(LLMUsage).filter(LLMUsage.user_id == user.id).delete()
            db.commit()
    finally:
        db.close()
    yield


def test_score_essay_unauthorized(client):
    resp = client.post("/api/score/essay", json={})
    assert resp.status_code == 401


def test_score_essay_invalid_question_type(client, auth_headers):
    resp = client.post("/api/score/essay", json={
        "questionId": "q1",
        "questionType": "choice",
        "questionText": "...",
        "referenceAnswer": "...",
        "userAnswer": "...",
        "maxScore": 5,
    }, headers=auth_headers)
    # Pydantic field_validator 抛 ValueError → FastAPI 标准 422
    assert resp.status_code == 422


def test_score_essay_short_answer_returns_zero(client, auth_headers):
    """用户答案 <5 字符直接返回 0 分，不调 LLM，也不扣配额（bug fix：原先白扣评分次数）。"""
    resp = client.post("/api/score/essay", json={
        "questionId": "q1",
        "questionType": "essay",
        "questionText": "...",
        "referenceAnswer": "...",
        "userAnswer": "ab",
        "maxScore": 10,
    }, headers=auth_headers)
    assert resp.status_code == 200
    data = resp.json()
    assert data["score"] == 0
    assert data["maxScore"] == 10

    # 短路路径不应产生任何 scoring 用量记录
    db = SessionLocal()
    try:
        user = db.query(User).filter(User.username == _TEST_USERNAME).first()
        usage_count = db.query(LLMUsage).filter(
            LLMUsage.user_id == user.id, LLMUsage.endpoint == "scoring"
        ).count()
        assert usage_count == 0
    finally:
        db.close()


@patch("routers.scoring.scorer")
def test_score_essay_success(mock_scorer, client, auth_headers):
    from services.llm_scorer import ScoringResult, SubScore
    mock_scorer.score = AsyncMock(return_value=ScoringResult(
        score=9, maxScore=13,
        subScores=[SubScore("1", "思路", 4, 3), SubScore("2", "代码", 6, 4), SubScore("3", "复杂度", 3, 2)],
    ))
    resp = client.post("/api/score/essay", json={
        "questionId": "q1",
        "questionType": "essay",
        "questionText": "(1) 思路 (2) 代码 (3) 复杂度",
        "referenceAnswer": "参考答案",
        "userAnswer": "用户答案足够长",
        "maxScore": 13,
    }, headers=auth_headers)
    assert resp.status_code == 200
    data = resp.json()
    assert data["score"] == 9
    assert len(data["subScores"]) == 3


@patch("routers.scoring.scorer")
def test_score_essay_llm_parse_failure_returns_502(mock_scorer, client, auth_headers):
    from services.llm_scorer import ScoringParseError
    mock_scorer.score = AsyncMock(side_effect=ScoringParseError("bad json"))
    resp = client.post("/api/score/essay", json={
        "questionId": "q1",
        "questionType": "essay",
        "questionText": "...",
        "referenceAnswer": "...",
        "userAnswer": "用户答案足够长",
        "maxScore": 10,
    }, headers=auth_headers)
    assert resp.status_code == 502
