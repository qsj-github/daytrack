"""根级测试配置 — 让根级测试模块与 tests/ 目录下的测试共用临时库隔离夹具。"""

import os
import importlib
import tempfile

import pytest


@pytest.fixture
def isolated_models_db():
    """提供指向临时 SQLite 库的全局 models，测试结束无损还原。

    根级 test_migration.py / test_security.py 通过 reload config/models 切换
    临时库。若结束时不还原 DATABASE_URL 与全局 modules，后续测试会对着已删除的
    空库运行（401/403/断言失败）。本 fixture 封装
    "配置临时库 -> 测试 -> dispose -> 还原 env -> reload 回原库" 的完整闭环。
    """
    had_env = "DATABASE_URL" in os.environ
    original_db_url = os.environ.get("DATABASE_URL")

    db_fd, db_path = tempfile.mkstemp(suffix=".db")
    os.close(db_fd)
    os.environ["DATABASE_URL"] = f"sqlite:///{db_path}"

    import config
    importlib.reload(config)
    import models
    importlib.reload(models)
    models.init_db()

    try:
        yield models, db_path
    finally:
        # 1) 释放临时库连接（Windows 删文件前提）
        try:
            models.engine.dispose()
        except Exception:
            pass
        # 2) 还原 DATABASE_URL 到原状态
        if had_env:
            os.environ["DATABASE_URL"] = original_db_url
        else:
            os.environ.pop("DATABASE_URL", None)
        # 3) reload 回原库（失败必须抛出，避免静默污染后续测试）
        importlib.reload(config)
        importlib.reload(models)
        # 4) 清理临时文件（含 WAL 衍生文件）
        for suffix in ("", "-wal", "-shm"):
            try:
                os.unlink(db_path + suffix)
            except (FileNotFoundError, PermissionError):
                pass