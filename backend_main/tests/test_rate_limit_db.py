import os
import tempfile
from datetime import datetime, timedelta
import pytest


@pytest.fixture
def db_limiter():
    """使用隔离的临时 SQLite 库测试 DBRateLimiter。

    采用「临时替换 models.SessionLocal 指向独立引擎」而非 reload(models)，
    避免重建 Base 与映射类破坏同进程内共享的全局状态（会污染后续测试模块）。
    测试结束后恢复原始 SessionLocal/engine 并清理临时文件。
    """
    import models as models_mod
    from sqlalchemy import create_engine
    from sqlalchemy.orm import sessionmaker

    fd, path = tempfile.mkstemp(suffix=".db")
    os.close(fd)
    temp_engine = create_engine(
        f"sqlite:///{path}",
        connect_args={"check_same_thread": False, "timeout": 30},
    )
    # 仅在隔离库中创建 rate_limits 表（复用真实映射类，不重建全局元数据）
    models_mod.RateLimit.__table__.create(bind=temp_engine, checkfirst=True)
    temp_session = sessionmaker(autocommit=False, autoflush=False, bind=temp_engine)

    orig_engine = models_mod.engine
    orig_session = models_mod.SessionLocal
    models_mod.engine = temp_engine
    models_mod.SessionLocal = temp_session

    from db_rate_limit import DBRateLimiter

    try:
        yield DBRateLimiter(scope="test", window_seconds=60, max_requests=3)
    finally:
        models_mod.engine = orig_engine
        models_mod.SessionLocal = orig_session
        temp_engine.dispose()
        for f in (path, path + "-wal", path + "-shm"):
            try:
                os.unlink(f)
            except (PermissionError, FileNotFoundError):
                pass


def test_count_and_record_hit(db_limiter):
    assert db_limiter.count("u") == 0
    db_limiter.record_hit("u")
    db_limiter.record_hit("u")
    assert db_limiter.count("u") == 2


def test_check_raises_when_over_limit(db_limiter):
    for _ in range(3):
        db_limiter.record_hit("k")
    with pytest.raises(ValueError):
        db_limiter.check("k")


def test_check_records_on_allow(db_limiter):
    """check 放行时必须记录命中（bug fix：曾只读不写导致 auth IP / sync 用户限流恒失效）。"""
    assert db_limiter.count("allow") == 0
    db_limiter.check("allow")  # 放行并计数
    assert db_limiter.count("allow") == 1
    db_limiter.check("allow")
    assert db_limiter.count("allow") == 2


def test_reset_clears(db_limiter):
    db_limiter.record_hit("k")
    db_limiter.reset("k")
    assert db_limiter.count("k") == 0


def test_expired_rows_not_counted(db_limiter):
    from models import RateLimit, SessionLocal
    old = datetime.utcnow() - timedelta(seconds=120)
    db = SessionLocal()
    db.add(RateLimit(scope="test", key="k", created_at=old))
    db.commit()
    db.close()
    assert db_limiter.count("k") == 0