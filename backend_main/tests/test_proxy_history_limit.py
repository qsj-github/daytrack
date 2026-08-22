"""代理层 history 条数与 RAG 后端一致性测试。

运行: cd backend_main && python -m pytest tests/test_proxy_history_limit.py -v
"""
import pytest
from pydantic import ValidationError

from routers.rag_proxy import ProxyChatRequest


def _history(n: int) -> list[dict]:
    return [{"role": "user", "content": "hi"} for _ in range(n)]


def test_history_20_accepted():
    """20 条（RAG 后端上限）应通过代理校验。"""
    req = ProxyChatRequest(query="测试", history=_history(20))
    assert len(req.history) == 20


def test_history_21_rejected():
    """21 条在代理层直接 422（此前 50 上限会放行，被 RAG 后端 422 拒绝）。"""
    with pytest.raises(ValidationError, match="history too long"):
        ProxyChatRequest(query="测试", history=_history(21))


def test_history_default_empty():
    req = ProxyChatRequest(query="测试")
    assert req.history == []
