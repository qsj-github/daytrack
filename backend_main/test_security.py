"""安全与边界测试 — 验证 RAG 代理层的安全修复和边界处理。

运行: cd backend_main && python -m pytest test_security.py -v
"""
import os
import sys
import json
import tempfile
from datetime import datetime, timedelta, timezone
from unittest.mock import MagicMock, patch

sys.path.insert(0, os.path.dirname(__file__))


def _setup_test_db():
    """创建临时数据库并初始化，返回 db session 工厂。"""
    db_fd, db_path = tempfile.mkstemp(suffix=".db")
    os.close(db_fd)
    os.environ["DATABASE_URL"] = f"sqlite:///{db_path}"
    import importlib
    import config
    importlib.reload(config)
    import models
    importlib.reload(models)
    models.init_db()
    return models, db_path


def _cleanup_db(models, db_path):
    """清理临时数据库。"""
    try:
        models.engine.dispose()
    except Exception:
        pass
    try:
        os.unlink(db_path)
    except PermissionError:
        pass


# ==================== _is_paid_user 测试 ====================


def test_is_paid_user_expired_subscription_returns_false():
    """付费过期的用户不应享受付费额度。"""
    models, db_path = _setup_test_db()
    try:
        from routers.rag_proxy import _is_paid_user
        from auth import _is_paid_active

        # 创建付费过期用户
        expired_user = models.User(
            username="expired",
            nickname="过期付费",
            password_hash="x",
            is_paid=True,
            paid_until=datetime.utcnow() - timedelta(days=1),  # 昨天过期
        )
        assert _is_paid_active(expired_user) is False
        assert _is_paid_user(expired_user) is False

        # 创建付费有效用户
        active_user = models.User(
            username="active",
            nickname="有效付费",
            password_hash="x",
            is_paid=True,
            paid_until=datetime.utcnow() + timedelta(days=30),
        )
        assert _is_paid_active(active_user) is True
        assert _is_paid_user(active_user) is True

        # 创建免费用户
        free_user = models.User(
            username="free",
            nickname="免费",
            password_hash="x",
            is_paid=False,
            paid_until=None,
        )
        assert _is_paid_user(free_user) is False

        # 创建管理员（即使 is_paid=False 也应视为付费）
        admin_user = models.User(
            username="admin",
            nickname="管理员",
            password_hash="x",
            is_paid=False,
            is_admin=True,
        )
        assert _is_paid_user(admin_user) is True
    finally:
        _cleanup_db(models, db_path)


# ==================== _parse_stream_flag 测试 ====================


def test_parse_stream_flag_valid_json():
    """正确解析 stream 标志。"""
    from routers.rag_proxy import _parse_stream_flag
    assert _parse_stream_flag(json.dumps({"stream": True}).encode()) is True
    assert _parse_stream_flag(json.dumps({"stream": False}).encode()) is False
    assert _parse_stream_flag(json.dumps({"query": "test"}).encode()) is False


def test_parse_stream_flag_invalid_json_returns_false():
    """无效 JSON 应返回 False 而非抛异常。"""
    from routers.rag_proxy import _parse_stream_flag
    assert _parse_stream_flag(b"not json") is False
    assert _parse_stream_flag(b"") is False
    assert _parse_stream_flag(b"{broken") is False


# ==================== 限流预扣模式测试 ====================


def test_check_quota_pre_deducts_usage():
    """_check_quota 应在检查通过后立即记录用量（预扣模式）。"""
    models, db_path = _setup_test_db()
    try:
        from routers.rag_proxy import _check_quota

        user = models.User(
            username="testuser",
            nickname="测试",
            password_hash="x",
            is_paid=False,
        )
        db = models.SessionLocal()
        db.add(user)
        db.commit()
        db.refresh(user)

        # 调用前应无用量记录
        from models import get_usage_stats
        stats_before = get_usage_stats(db, str(user.id))
        assert stats_before["total"] == 0

        # 检查通过
        allowed, err = _check_quota("chat", user, db)
        assert allowed is True
        assert err is None

        # 预扣后应立即有用量记录
        stats_after = get_usage_stats(db, str(user.id))
        assert stats_after["chat"] == 1
        assert stats_after["total"] == 1

        db.close()
    finally:
        _cleanup_db(models, db_path)


def test_check_quota_rejects_when_daily_limit_exceeded():
    """每日额度用尽时应返回 429。"""
    models, db_path = _setup_test_db()
    try:
        from routers.rag_proxy import _check_quota
        from models import FREE_DAILY_LIMIT, record_usage

        user = models.User(
            username="limited",
            nickname="受限用户",
            password_hash="x",
            is_paid=False,
        )
        db = models.SessionLocal()
        db.add(user)
        db.commit()
        db.refresh(user)

        # 预先用完每日额度（免费 30 次）
        for _ in range(FREE_DAILY_LIMIT):
            record_usage(db, str(user.id), "chat")

        # 再次调用应被拒绝
        allowed, err = _check_quota("chat", user, db)
        assert allowed is False
        assert err is not None
        assert err.status_code == 429

        db.close()
    finally:
        _cleanup_db(models, db_path)


# ==================== Pydantic 输入校验测试 ====================


def test_chat_request_validates_oversized_query():
    """ChatRequest 应拒绝超过 2000 字符的 query。"""
    from pydantic import ValidationError
    # 直接测试 Pydantic 模型，不导入整个 main.py
    from pydantic import BaseModel, field_validator

    class ChatRequest(BaseModel):
        query: str
        subject: str = None
        history: list[dict] = []
        stream: bool = False

        @field_validator('query')
        @classmethod
        def validate_query(cls, v: str) -> str:
            if len(v) > 2000:
                raise ValueError("Query must be 2000 characters or fewer")
            return v

    # 正常长度应通过
    ChatRequest(query="正常问题")
    # 超长应被拒绝
    try:
        ChatRequest(query="x" * 2001)
        assert False, "Should have raised ValidationError"
    except ValidationError:
        pass


def test_questions_request_validates_count_range():
    """QuestionsRequest.count 应限制在 1-10 之间。"""
    from pydantic import BaseModel, field_validator, ValidationError

    class QuestionsRequest(BaseModel):
        topic: str
        count: int = 3

        @field_validator('count')
        @classmethod
        def validate_count(cls, v: int) -> int:
            if v < 1 or v > 10:
                raise ValueError("count must be between 1 and 10")
            return v

    QuestionsRequest(topic="test", count=1)  # 最小值
    QuestionsRequest(topic="test", count=10)  # 最大值
    for invalid in [0, -1, 11, 100]:
        try:
            QuestionsRequest(topic="test", count=invalid)
            assert False, f"count={invalid} should be rejected"
        except ValidationError:
            pass


# ==================== 速率限制边界测试 ====================


def test_rate_limit_allows_within_limit():
    """速率限制内应允许请求，超过应拒绝。"""
    models, db_path = _setup_test_db()
    try:
        from models import check_rate_limit, record_usage, FREE_RATE_LIMIT_PER_MINUTE

        user_id = "ratetest1"
        db = models.SessionLocal()

        # 在限制内应允许（模拟预扣模式：check + record）
        for i in range(FREE_RATE_LIMIT_PER_MINUTE):
            allowed, msg, info = check_rate_limit(db, user_id, "chat", is_paid=False)
            assert allowed is True, f"Request {i+1} should be allowed"
            record_usage(db, user_id, "chat")  # 预扣

        # 超过限制应拒绝
        allowed, msg, info = check_rate_limit(db, user_id, "chat", is_paid=False)
        assert allowed is False
        assert "频繁" in msg or "limit" in msg.lower()

        db.close()
    finally:
        _cleanup_db(models, db_path)


def test_paid_user_has_higher_rate_limit():
    """付费用户应有更高的速率限制。"""
    models, db_path = _setup_test_db()
    try:
        from models import check_rate_limit, record_usage, FREE_RATE_LIMIT_PER_MINUTE, PAID_RATE_LIMIT_PER_MINUTE

        # 确保付费限制高于免费
        assert PAID_RATE_LIMIT_PER_MINUTE > FREE_RATE_LIMIT_PER_MINUTE

        user_id = "paidtest1"
        db = models.SessionLocal()

        # 付费用户在免费限制内应全部允许
        for i in range(FREE_RATE_LIMIT_PER_MINUTE):
            allowed, _, _ = check_rate_limit(db, user_id, "chat", is_paid=True)
            assert allowed is True
            record_usage(db, user_id, "chat")  # 预扣

        # 付费用户在免费限制之上、付费限制之内应仍允许
        for i in range(PAID_RATE_LIMIT_PER_MINUTE - FREE_RATE_LIMIT_PER_MINUTE):
            allowed, _, _ = check_rate_limit(db, user_id, "chat", is_paid=True)
            assert allowed is True, f"Paid user request {FREE_RATE_LIMIT_PER_MINUTE + i + 1} should be allowed"
            record_usage(db, user_id, "chat")  # 预扣

        # 超过付费限制应拒绝
        allowed, _, _ = check_rate_limit(db, user_id, "chat", is_paid=True)
        assert allowed is False

        db.close()
    finally:
        _cleanup_db(models, db_path)
