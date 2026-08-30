"""测试 is_paid 列迁移。运行: cd backend_main && python -m pytest test_migration.py -v"""
import os
import sys
import tempfile

sys.path.insert(0, os.path.dirname(__file__))


def _restore_original_modules(original_db_url):
    """恢复全局 config/models 到原 DATABASE_URL。"""
    import importlib
    if original_db_url is None:
        os.environ.pop("DATABASE_URL", None)
    else:
        os.environ["DATABASE_URL"] = original_db_url
    import config
    importlib.reload(config)
    import models
    importlib.reload(models)


def test_is_paid_column_added_to_existing_users_table():
    """迁移后 User 模型应包含 is_paid 和 paid_until 列。"""
    from sqlalchemy import create_engine, inspect, Column, Integer, String, Boolean, DateTime
    from sqlalchemy.orm import declarative_base

    with tempfile.NamedTemporaryFile(suffix=".db", delete=False) as f:
        db_path = f.name

    try:
        # 先用旧 schema 建表（无 is_paid/paid_until）
        OldBase = declarative_base()

        class OldUser(OldBase):
            __tablename__ = "users"
            id = Column(Integer, primary_key=True, index=True)
            username = Column(String, unique=True, index=True, nullable=False)
            nickname = Column(String, default="")
            password_hash = Column(String, nullable=False)
            is_admin = Column(Boolean, default=False)
            is_active = Column(Boolean, default=True)
            created_at = Column(DateTime)

        old_engine = create_engine(f"sqlite:///{db_path}")
        OldBase.metadata.create_all(old_engine)
        old_engine.dispose()

        # 覆盖 DATABASE_URL 指向临时库，运行 init_db 触发迁移
        original_db_url = os.environ.get("DATABASE_URL")
        os.environ["DATABASE_URL"] = f"sqlite:///{db_path}"
        import importlib
        import config
        importlib.reload(config)
        import models
        importlib.reload(models)
        models.init_db()

        # 验证列已添加
        new_engine = create_engine(f"sqlite:///{db_path}")
        inspector = inspect(new_engine)
        columns = [c["name"] for c in inspector.get_columns("users")]
        assert "is_paid" in columns, f"is_paid not in {columns}"
        assert "paid_until" in columns, f"paid_until not in {columns}"
        new_engine.dispose()
    finally:
        try:
            models.engine.dispose()
        except Exception:
            pass
        _restore_original_modules(original_db_url)
        for suffix in ("", "-wal", "-shm"):
            try:
                os.unlink(db_path + suffix)
            except (FileNotFoundError, PermissionError):
                pass


def test_new_db_has_is_paid_column():
    """全新数据库应直接包含 is_paid 列。"""
    from sqlalchemy import create_engine, inspect
    from sqlalchemy.orm import declarative_base

    with tempfile.NamedTemporaryFile(suffix=".db", delete=False) as f:
        db_path = f.name

    try:
        original_db_url = os.environ.get("DATABASE_URL")
        os.environ["DATABASE_URL"] = f"sqlite:///{db_path}"
        import importlib
        import config
        importlib.reload(config)
        import models
        importlib.reload(models)
        models.init_db()

        engine = create_engine(f"sqlite:///{db_path}")
        inspector = inspect(engine)
        columns = [c["name"] for c in inspector.get_columns("users")]
        assert "is_paid" in columns
        assert "paid_until" in columns
        engine.dispose()
    finally:
        try:
            models.engine.dispose()
        except Exception:
            pass
        _restore_original_modules(original_db_url)
        for suffix in ("", "-wal", "-shm"):
            try:
                os.unlink(db_path + suffix)
            except (FileNotFoundError, PermissionError):
                pass
