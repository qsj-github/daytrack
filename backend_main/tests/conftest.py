"""Shared test configuration — 必须在收集任何测试模块前设置环境变量。

test_llm_scorer.py 会间接 import config.py，若不在此预先设置，
config.py 将使用默认空值（如 LLM_API_KEY=""），导致 test_scoring_api.py
的短答案短路测试因 ScoringParseError("LLM_API_KEY 未配置") 而失败。
"""
import os

import pytest

os.environ.setdefault("ADMIN_PASSWORD", "test-admin-password-123")
os.environ.setdefault("SECRET_KEY", "test-secret-key-for-scoring-tests")
os.environ.setdefault("LLM_API_KEY", "test-key-placeholder")
os.environ.setdefault("RAG_API_KEY", "test-rag-api-key-placeholder")


@pytest.fixture(autouse=True)
def _reset_shared_http_clients():
    """每个测试前重置 rag_proxy 的共享 httpx 客户端。

    rag_proxy 改为复用模块级共享 AsyncClient 后，各测试 monkeypatch 的
    httpx.AsyncClient（fake）会被缓存并跨测试泄漏（上一个测试的 fake 被下一个
    测试复用导致行内容错乱；泄漏的 fake 还缺少 aclose，触发 lifespan 关闭报错）。
    测试前后均重置，保证每个测试拿到全新的客户端实例。
    """
    import routers.rag_proxy as rag_proxy_mod

    rag_proxy_mod._shared_client = None
    yield
    rag_proxy_mod._shared_client = None
