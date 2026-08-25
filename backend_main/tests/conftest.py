"""Shared test configuration — 必须在收集任何测试模块前设置环境变量。

test_llm_scorer.py 会间接 import config.py，若不在此预先设置，
config.py 将使用默认空值（如 LLM_API_KEY=""），导致 test_scoring_api.py
的短答案短路测试因 ScoringParseError("LLM_API_KEY 未配置") 而失败。
"""
import os

os.environ.setdefault("ADMIN_PASSWORD", "test-admin-password-123")
os.environ.setdefault("SECRET_KEY", "test-secret-key-for-scoring-tests")
os.environ.setdefault("LLM_API_KEY", "test-key-placeholder")


import importlib  # noqa: E402
import tempfile  # noqa: E402
import pytest  # noqa: E402


@pytest.fixture
def isolated_models_db():
    """提供指向临时 SQLite 库的全局 models，测试结束无损还原。"""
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
        try:
            models.engine.dispose()
        except Exception:
            pass
        if had_env:
            os.environ["DATABASE_URL"] = original_db_url
        else:
            os.environ.pop("DATABASE_URL", None)
        importlib.reload(config)
        importlib.reload(models)
        for suffix in ("", "-wal", "-shm"):
            try:
                os.unlink(db_path + suffix)
            except (FileNotFoundError, PermissionError):
                pass
