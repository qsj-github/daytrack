"""refresh token 盲存 SHA-256 测试 — 验证 DB 只存摘要、verify/revoke 换算 hash 命中。

使用独立临时 SQLite 构造 Session（不 reload 全局 models，避免污染其它测试的全局 engine）。

运行: cd backend_main && python -m pytest tests/test_refresh_hash.py -v
"""
import hashlib
import os
import tempfile

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

import models as global_models


@pytest.fixture
def fresh_session():
    """独立临时库：仅建 refresh_tokens/users 表，与全局 engine 完全隔离。"""
    fd, path = tempfile.mkstemp(suffix=".db")
    os.close(fd)
    engine = create_engine(
        f"sqlite:///{path}",
        connect_args={"check_same_thread": False, "timeout": 30},
    )
    # 只建本测试需要的两张表（复用全局 Base 的表定义，不 reload 模块）
    global_models.RefreshToken.__table__.create(engine, checkfirst=True)
    global_models.User.__table__.create(engine, checkfirst=True)
    Session = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    yield Session()
    try:
        engine.dispose()
    except Exception:
        pass
    for suffix in ("", "-wal", "-shm"):
        try:
            os.unlink(path + suffix)
        except (PermissionError, FileNotFoundError):
            pass


def test_db_stores_sha256_digest_not_plaintext(fresh_session):
    from auth import create_refresh_token

    db = fresh_session
    u = global_models.User(username="h-u1", password_hash="x", is_active=True)
    db.add(u)
    db.commit()
    db.refresh(u)
    uid = u.id

    plain = create_refresh_token(db, uid)

    stored = db.query(global_models.RefreshToken).filter(
        global_models.RefreshToken.user_id == uid
    ).first()
    assert stored is not None
    assert stored.token != plain
    assert stored.token == hashlib.sha256(plain.encode("utf-8")).hexdigest()
    assert len(stored.token) == 64
    assert all(c in "0123456789abcdef" for c in stored.token)


def test_verify_and_revoke_with_hash(fresh_session):
    from auth import create_refresh_token, verify_refresh_token, revoke_refresh_token

    db = fresh_session
    u = global_models.User(username="h-u2", password_hash="x", is_active=True)
    db.add(u)
    db.commit()
    db.refresh(u)
    uid = u.id

    plain = create_refresh_token(db, uid)
    assert verify_refresh_token(db, plain).id == uid
    assert revoke_refresh_token(db, plain) is True
    assert verify_refresh_token(db, plain) is None  # 已吊销


def test_wrong_token_not_matched(fresh_session):
    from auth import create_refresh_token, verify_refresh_token

    db = fresh_session
    u = global_models.User(username="h-u3", password_hash="x", is_active=True)
    db.add(u)
    db.commit()
    db.refresh(u)

    create_refresh_token(db, u.id)
    # 伪造 token 的 hash 不命中任何记录
    assert verify_refresh_token(db, "forged-token-value-123456") is None
