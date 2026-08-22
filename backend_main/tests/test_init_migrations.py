"""init_db 迁移测试 — 验证 SQLite WAL 模式启用。

测试内 reload config/models 切换到临时库，结束前必须 reload 回原 DATABASE_URL，
否则全局 engine 停留在临时库，污染后续所有测试。

运行: cd backend_main && python -m pytest tests/test_init_migrations.py -v
"""
import os
import sqlite3
import tempfile


def _fresh_db_path():
    fd, path = tempfile.mkstemp(suffix=".db")
    os.close(fd)
    return path


def _restore_original_modules(original_db_url: str):
    """恢复全局 config/models 到原 DATABASE_URL（reload 回原状态）。"""
    import importlib
    os.environ["DATABASE_URL"] = original_db_url
    import config
    importlib.reload(config)
    import models
    importlib.reload(models)


def test_wal_journal_mode_enabled():
    """init_db 后 SQLite 处于 WAL 模式。"""
    import config as config_mod
    original_db_url = os.environ.get("DATABASE_URL", config_mod.DATABASE_URL)
    db_path = _fresh_db_path()
    try:
        import importlib
        with patch_dict_env({"DATABASE_URL": f"sqlite:///{db_path}", "ADMIN_PASSWORD": "aB123456"}):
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
        # 释放临时库连接后，恢复全局模块到原 DATABASE_URL，避免污染后续测试
        _restore_original_modules(original_db_url)
        for suffix in ("", "-wal", "-shm"):
            try:
                os.unlink(db_path + suffix)
            except (PermissionError, FileNotFoundError):
                pass


class patch_dict_env:
    """os.environ 上下文管理器（等同 unittest.mock.patch.dict，独立实现避免依赖）。"""

    def __init__(self, env: dict):
        self._env = env
        self._saved: dict = {}

    def __enter__(self):
        for k, v in self._env.items():
            self._saved[k] = os.environ.get(k)
            os.environ[k] = v
        return self

    def __exit__(self, *args):
        for k, v in self._saved.items():
            if v is None:
                os.environ.pop(k, None)
            else:
                os.environ[k] = v
