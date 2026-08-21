import os
import tempfile
import pytest
from main import app
from auth import create_refresh_token, verify_refresh_token, revoke_refresh_token


@pytest.fixture
def models_env():
    fd, path = tempfile.mkstemp(suffix=".db")
    os.close(fd)
    os.environ["DATABASE_URL"] = f"sqlite:///{path}"
    import importlib
    import config
    importlib.reload(config)
    import models
    importlib.reload(models)
    models.init_db()
    yield models
    try:
        models.engine.dispose()
    except Exception:
        pass
    try:
        os.unlink(path)
    except (PermissionError, FileNotFoundError):
        pass
    for suffix in ("-wal", "-shm"):
        try:
            os.unlink(path + suffix)
        except FileNotFoundError:
            pass


def test_db_stores_sha256_digest_not_plaintext(models_env):
    models = models_env
    db = models.SessionLocal()
    try:
        u = models.User(username="h-u1", password_hash="x", is_active=True)
        db.add(u)
        db.commit()
        db.refresh(u)
        uid = u.id
        plain = create_refresh_token(db, uid)
    finally:
        db.close()

    db = models.SessionLocal()
    try:
        stored = db.query(models.RefreshToken).filter(models.RefreshToken.user_id == uid).first()
        assert stored is not None
        assert stored.token != plain
        assert len(stored.token) == 64
        assert all(c in "0123456789abcdef" for c in stored.token)
    finally:
        db.close()


def test_verify_and_revoke_with_hash(models_env):
    models = models_env
    db = models.SessionLocal()
    try:
        u = models.User(username="h-u2", password_hash="x", is_active=True)
        db.add(u)
        db.commit()
        db.refresh(u)
        plain = create_refresh_token(db, u.id)
        assert verify_refresh_token(db, plain).id == u.id
        assert revoke_refresh_token(db, plain) is True
        assert verify_refresh_token(db, plain) is None  # 已吊销
    finally:
        db.close()