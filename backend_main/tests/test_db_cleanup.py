"""cleanup_old_llm_usage 保留期清理测试。

背景：llm_usage 只增不删会在 4G SQLite 上缓慢膨胀；该表仅被配额窗口
（60s / 北京时间当日）消费，30 天保留远超任何读取窗口。每小时后台任务
（main._periodic_cleanup）调用此函数，本测试锁定清理边界语义。
"""
import os
import tempfile
from datetime import datetime, timedelta

import pytest


@pytest.fixture
def usage_env():
    """隔离的 llm_usage 临时库（复用真实映射类，不触碰全局 engine）。"""
    import models as models_mod
    from sqlalchemy import create_engine
    from sqlalchemy.orm import sessionmaker

    fd, path = tempfile.mkstemp(suffix=".db")
    os.close(fd)
    temp_engine = create_engine(
        f"sqlite:///{path}",
        connect_args={"check_same_thread": False, "timeout": 30},
    )
    models_mod.LLMUsage.__table__.create(bind=temp_engine, checkfirst=True)
    session_factory = sessionmaker(autocommit=False, autoflush=False, bind=temp_engine)

    yield session_factory

    temp_engine.dispose()
    for f in (path, path + "-wal", path + "-shm"):
        try:
            os.unlink(f)
        except (PermissionError, FileNotFoundError):
            pass


def _insert_usage(db, days_ago: float, endpoint: str = "chat") -> int:
    from models import LLMUsage

    row = LLMUsage(
        user_id=1,
        endpoint=endpoint,
        created_at=datetime.utcnow() - timedelta(days=days_ago),
    )
    db.add(row)
    db.commit()
    return row.id


def test_cleanup_removes_only_expired_rows(usage_env):
    """31 天前的行被清、29 天前与近期的行保留，返回清理数量准确。"""
    from models import LLMUsage, cleanup_old_llm_usage

    db = usage_env()
    try:
        old_id = _insert_usage(db, days_ago=31)
        recent_id = _insert_usage(db, days_ago=1)
        edge_keep_id = _insert_usage(db, days_ago=29)

        count = cleanup_old_llm_usage(db, retention_days=30)
        assert count == 1

        remaining = {r.id for r in db.query(LLMUsage).all()}
        assert remaining == {recent_id, edge_keep_id}
        assert old_id not in remaining
    finally:
        db.close()


def test_cleanup_default_retention_is_30_days(usage_env):
    """默认保留 30 天：31 天前删除、当天保留。"""
    from models import LLMUsage, cleanup_old_llm_usage

    db = usage_env()
    try:
        _insert_usage(db, days_ago=31)
        _insert_usage(db, days_ago=0)
        assert cleanup_old_llm_usage(db) == 1
        assert db.query(LLMUsage).count() == 1
    finally:
        db.close()


def test_cleanup_empty_table_returns_zero(usage_env):
    """空表清理不报错且返回 0（幂等，后台任务每小时执行）。"""
    from models import cleanup_old_llm_usage

    db = usage_env()
    try:
        assert cleanup_old_llm_usage(db) == 0
    finally:
        db.close()


@pytest.fixture
def error_report_env():
    """隔离的 error_reports 临时库（复用真实映射类，不触碰全局 engine）。"""
    import models as models_mod
    from sqlalchemy import create_engine
    from sqlalchemy.orm import sessionmaker

    fd, path = tempfile.mkstemp(suffix=".db")
    os.close(fd)
    temp_engine = create_engine(
        f"sqlite:///{path}",
        connect_args={"check_same_thread": False, "timeout": 30},
    )
    models_mod.ErrorReport.__table__.create(bind=temp_engine, checkfirst=True)
    session_factory = sessionmaker(autocommit=False, autoflush=False, bind=temp_engine)

    yield session_factory

    temp_engine.dispose()
    for f in (path, path + "-wal", path + "-shm"):
        try:
            os.unlink(f)
        except (PermissionError, FileNotFoundError):
            pass


def _insert_report(db, days_ago: float, kind: str = "window-error") -> int:
    from models import ErrorReport

    row = ErrorReport(
        kind=kind,
        message="boom",
        created_at=datetime.utcnow() - timedelta(days=days_ago),
    )
    db.add(row)
    db.commit()
    return row.id


def test_cleanup_error_reports_removes_only_expired(error_report_env):
    """默认保留 90 天：91 天前（含服务端异常）被清、89 天前与近期保留。"""
    from models import ErrorReport, cleanup_old_error_reports

    db = error_report_env()
    try:
        _insert_report(db, days_ago=91, kind="server-error")
        recent_id = _insert_report(db, days_ago=1)
        edge_keep_id = _insert_report(db, days_ago=89)

        assert cleanup_old_error_reports(db) == 1
        remaining = {r.id for r in db.query(ErrorReport).all()}
        assert remaining == {recent_id, edge_keep_id}
    finally:
        db.close()


def test_cleanup_error_reports_empty_returns_zero(error_report_env):
    """空表清理不报错且返回 0（幂等，后台任务每小时执行）。"""
    from models import cleanup_old_error_reports

    db = error_report_env()
    try:
        assert cleanup_old_error_reports(db) == 0
    finally:
        db.close()