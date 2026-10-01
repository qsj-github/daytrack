"""try_consume_quota / try_consume_scoring_quota 原子配额扣减测试。

重点:并发调用下成功次数不得超过配额上限——旧实现"先 count 后 insert"
两步之间存在超发窗口,原子化后单语句内的检查+插入不可分割。
"""
import os
import tempfile
import threading

import pytest


@pytest.fixture
def quota_env(monkeypatch):
    """隔离的 llm_usage 临时库 + 收紧的配额常量（函数调用时读取模块全局，patch 生效）。"""
    import models as models_mod
    from sqlalchemy import create_engine
    from sqlalchemy.orm import sessionmaker

    fd, path = tempfile.mkstemp(suffix=".db")
    os.close(fd)
    temp_engine = create_engine(
        f"sqlite:///{path}",
        connect_args={"check_same_thread": False, "timeout": 30},
    )
    # 仅创建 llm_usage 表（复用真实映射类，不重建全局元数据）
    models_mod.LLMUsage.__table__.create(bind=temp_engine, checkfirst=True)
    session_factory = sessionmaker(autocommit=False, autoflush=False, bind=temp_engine)

    monkeypatch.setattr(models_mod, "FREE_RATE_LIMIT_PER_MINUTE", 5)
    monkeypatch.setattr(models_mod, "FREE_DAILY_LIMIT", 5)
    monkeypatch.setattr(models_mod, "PAID_RATE_LIMIT_PER_MINUTE", 5)
    monkeypatch.setattr(models_mod, "PAID_DAILY_LIMIT", 5)
    monkeypatch.setattr(models_mod, "SCORING_RATE_LIMIT_PER_MINUTE", 5)
    monkeypatch.setattr(models_mod, "SCORING_DAILY_LIMIT_FREE", 5)
    monkeypatch.setattr(models_mod, "SCORING_DAILY_LIMIT_PAID", 5)

    yield session_factory

    temp_engine.dispose()
    for f in (path, path + "-wal", path + "-shm"):
        try:
            os.unlink(f)
        except (PermissionError, FileNotFoundError):
            pass


def test_consume_within_and_beyond_limit(quota_env):
    from models import try_consume_quota

    for _ in range(5):
        db = quota_env()
        try:
            allowed, msg, info, usage_id = try_consume_quota(db, 1, "chat", is_paid=False)
            assert allowed
            assert usage_id is not None
        finally:
            db.close()

    db = quota_env()
    try:
        allowed, msg, info, usage_id = try_consume_quota(db, 1, "chat", is_paid=False)
        assert not allowed
        assert usage_id is None
        assert info["limit"] == 5
    finally:
        db.close()


def test_refund_restores_quota(quota_env):
    from models import try_consume_quota, refund_usage

    db = quota_env()
    try:
        results = [try_consume_quota(db, 1, "chat", is_paid=False) for _ in range(5)]
        assert all(allowed for allowed, *_ in results)
        last_usage_id = results[-1][3]
        assert last_usage_id is not None
        refund_usage(db, last_usage_id)
        allowed, *_ = try_consume_quota(db, 1, "chat", is_paid=False)
        assert allowed
    finally:
        db.close()


def test_weighted_daily_cost(quota_env):
    """questions 端点消耗权重 2：5 点额度只够 2 次 questions，第 3 次拒绝。"""
    from models import try_consume_quota

    db = quota_env()
    try:
        a1, _, _, _ = try_consume_quota(db, 1, "questions", is_paid=False)
        a2, _, _, _ = try_consume_quota(db, 1, "questions", is_paid=False)
        a3, _, _, u3 = try_consume_quota(db, 1, "questions", is_paid=False)
        assert (a1, a2) == (True, True)
        assert a3 is False and u3 is None
    finally:
        db.close()


def test_concurrent_consume_never_exceeds_limit(quota_env):
    """10 线程并发扣减 5 点额度:成功数必须恰好为 5,且 usage_id 互不相同。"""
    from models import LLMUsage, try_consume_quota

    results = []
    barrier = threading.Barrier(10)

    def _worker():
        barrier.wait()
        db = quota_env()
        try:
            allowed, _, _, usage_id = try_consume_quota(db, 1, "chat", is_paid=False)
            results.append((allowed, usage_id))
        finally:
            db.close()

    threads = [threading.Thread(target=_worker) for _ in range(10)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()

    ok = [uid for allowed, uid in results if allowed]
    assert len(ok) == 5, f"expected exactly 5 allowed, got {len(ok)}: {results}"
    assert len(set(ok)) == len(ok), f"usage_id 必须唯一: {ok}"

    db = quota_env()
    try:
        assert db.query(LLMUsage).filter(LLMUsage.user_id == 1).count() == 5
    finally:
        db.close()


def test_scoring_quota_is_independent(quota_env):
    """评分配额与 RAG 配额窗口互不挤占。"""
    from models import try_consume_quota, try_consume_scoring_quota

    db = quota_env()
    try:
        for _ in range(5):
            allowed, *_ = try_consume_scoring_quota(db, 1, is_paid=False)
            assert allowed
        # RAG 配额未被评分消耗
        allowed, *_ = try_consume_quota(db, 1, "chat", is_paid=False)
        assert allowed
        # 评分已到每分钟上限
        allowed, msg, info, usage_id = try_consume_scoring_quota(db, 1, is_paid=False)
        assert not allowed and usage_id is None
    finally:
        db.close()


def test_upgrade_hint_gated_by_payment_flag(quota_env, monkeypatch):
    """日额度耗尽时：支付关闭（纯免费上线）不出现无法完成的"升级到 PRO"引导。

    触发 L2 日额度分支需绕开 L1 分钟限流（check_rate_limit 先查 L1），
    因此单独放宽分钟上限、收紧日额度。
    """
    import models as models_mod
    from models import try_consume_quota

    monkeypatch.setattr(models_mod, "FREE_RATE_LIMIT_PER_MINUTE", 100)
    monkeypatch.setattr(models_mod, "FREE_DAILY_LIMIT", 1)

    db = quota_env()
    try:
        allowed, _, _, _ = try_consume_quota(db, 1, "chat", is_paid=False)
        assert allowed

        # ENABLE_PAYMENT=false（公测默认）：hint 为 None，仅保留额度信息
        monkeypatch.setattr(models_mod, "ENABLE_PAYMENT", False)
        allowed, msg, info, _ = try_consume_quota(db, 1, "chat", is_paid=False)
        assert not allowed and info["limit"] == 1
        assert info.get("upgrade_hint") is None

        # ENABLE_PAYMENT=true（接入支付后）：hint 恢复
        monkeypatch.setattr(models_mod, "ENABLE_PAYMENT", True)
        allowed, msg, info, _ = try_consume_quota(db, 1, "chat", is_paid=False)
        assert not allowed
        assert info.get("upgrade_hint") is not None
    finally:
        db.close()


def test_scoring_upgrade_hint_gated_by_payment_flag(quota_env, monkeypatch):
    """评分配额同理：支付关闭时 429 明细不含升级引导。"""
    import models as models_mod
    from models import try_consume_scoring_quota

    monkeypatch.setattr(models_mod, "SCORING_RATE_LIMIT_PER_MINUTE", 100)
    monkeypatch.setattr(models_mod, "SCORING_DAILY_LIMIT_FREE", 1)

    db = quota_env()
    try:
        allowed, *_ = try_consume_scoring_quota(db, 1, is_paid=False)
        assert allowed

        monkeypatch.setattr(models_mod, "ENABLE_PAYMENT", False)
        allowed, msg, info, _ = try_consume_scoring_quota(db, 1, is_paid=False)
        assert not allowed
        assert info.get("upgrade_hint") is None

        monkeypatch.setattr(models_mod, "ENABLE_PAYMENT", True)
        allowed, msg, info, _ = try_consume_scoring_quota(db, 1, is_paid=False)
        assert not allowed
        assert info.get("upgrade_hint") is not None
    finally:
        db.close()
