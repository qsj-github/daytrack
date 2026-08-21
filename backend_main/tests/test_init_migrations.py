import sqlite3
import os
import tempfile
from unittest.mock import patch
import pytest


def _fresh_db_path():
    fd, path = tempfile.mkstemp(suffix=".db")
    os.close(fd)
    return path


def test_wal_journal_mode_enabled():
    """init_db 后 SQLite 处于 WAL 模式。"""
    db_path = _fresh_db_path()
    try:
        with patch.dict(os.environ, {"DATABASE_URL": f"sqlite:///{db_path}", "ADMIN_PASSWORD": "aB123456"}):
            import importlib
            import config
            importlib.reload(config)
            import models
            importlib.reload(models)
            models.init_db()
        conn = sqlite3.connect(db_path)
        try:
            journal_mode = conn.execute("PRAGMA journal_mode;").fetchone()[0]
            assert journal_mode == "wal"
        finally:
            conn.close()
    finally:
        # 释放 models 全局 engine 的池连接，否则 -wal/-shm 文件在 Windows 上仍被占用无法删除
        try:
            models.engine.dispose()
        except Exception:
            pass
        try:
            os.unlink(db_path)
        except PermissionError:
            pass
        for suffix in ("-wal", "-shm"):
            try:
                os.unlink(db_path + suffix)
            except FileNotFoundError:
                pass