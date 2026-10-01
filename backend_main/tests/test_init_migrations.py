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


def test_perf_pragmas_applied_on_every_pooled_connection():
    """性能 PRAGMA（synchronous/cache_size/temp_store）必须作用于连接池中的每个新连接。

    回归背景：这些是连接级设置，仅在 init_db 的首个连接上执行会随连接池扩容
    失效（回落 synchronous=FULL，每次 commit 都 fsync）。通过 SQLAlchemy connect
    事件监听器应用到每个连接，若监听器被移除本测试应失败。
    """
    from sqlalchemy import text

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
        # 从连接池取新连接（触发 connect 事件），再开第二个连接验证池外连接同样生效
        for _ in range(2):
            with models.engine.connect() as conn:
                assert conn.execute(text("PRAGMA synchronous")).scalar() == 1   # 1 = NORMAL
                assert conn.execute(text("PRAGMA cache_size")).scalar() == -16000
                assert conn.execute(text("PRAGMA temp_store")).scalar() == 2   # 2 = MEMORY
    finally:
        import models
        try:
            models.engine.dispose()
        except Exception:
            pass
        _restore_original_modules(original_db_url)
        for suffix in ("", "-wal", "-shm"):
            try:
                os.unlink(db_path + suffix)
            except (PermissionError, FileNotFoundError):
                pass


def test_init_db_creates_practice_pull_index():
    """init_db 应创建 practice_records (user_id, id) 复合索引。

    回归背景：GET /api/sync/practice 下行拉取按 (user_id, id) 游标翻页
    （WHERE user_id=? AND id>? ORDER BY id LIMIT n），此前仅 user_id 单列索引，
    大表上 id>? 条件只能逐行过滤。索引若被移除本测试应失败。
    """
    from sqlalchemy import text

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
        with models.engine.connect() as conn:
            rows = conn.execute(text(
                "SELECT name FROM sqlite_master WHERE type='index' AND tbl_name='practice_records'"
            )).fetchall()
        index_names = {r[0] for r in rows}
        assert "ix_practice_user_id_id" in index_names
    finally:
        import models
        try:
            models.engine.dispose()
        except Exception:
            pass
        _restore_original_modules(original_db_url)
        for suffix in ("", "-wal", "-shm"):
            try:
                os.unlink(db_path + suffix)
            except (PermissionError, FileNotFoundError):
                pass


def test_init_db_creates_rate_limits_composite_index():
    """init_db 应创建 rate_limits (scope, key, created_at) 复合索引。

    回归背景：DBRateLimiter.count 是每请求热路径，此前仅有 scope/created_at
    单列索引，SQLite 只能命中其一后逐行过滤。索引若被移除本测试应失败。
    """
    from sqlalchemy import text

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
        with models.engine.connect() as conn:
            rows = conn.execute(text(
                "SELECT name FROM sqlite_master WHERE type='index' AND tbl_name='rate_limits'"
            )).fetchall()
        index_names = {r[0] for r in rows}
        assert "ix_rate_limits_scope_key_created" in index_names
    finally:
        import models
        try:
            models.engine.dispose()
        except Exception:
            pass
        _restore_original_modules(original_db_url)
        for suffix in ("", "-wal", "-shm"):
            try:
                os.unlink(db_path + suffix)
            except (PermissionError, FileNotFoundError):
                pass
