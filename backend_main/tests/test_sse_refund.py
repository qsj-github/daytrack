"""SSE 流式代理退款语义测试 — 验证配额绕过修复。

背景（bug fix）：旧实现在客户端断开（CancelledError）时无条件退款，
攻击者可在接收完内容后掐断连接实现零配额消耗的免费循环调用。
修复后：仅当尚未向前端发出任何内容事件时才退款。

运行: cd backend_main && python -m pytest tests/test_sse_refund.py -v
"""
import asyncio
from unittest.mock import MagicMock

import pytest

import routers.rag_proxy as rag_proxy_mod


class _FakeAiter:
    def __init__(self, lines, hang_before_first=False):
        self._lines = list(lines)
        self._hang = hang_before_first
        self._emitted = False

    def __aiter__(self):
        return self

    async def __anext__(self):
        if self._hang and not self._emitted:
            # 模拟 LLM 仍在生成、尚未返回任何行
            await asyncio.sleep(3600)
        if self._lines:
            self._emitted = True
            return self._lines.pop(0)
        raise StopAsyncIteration


class _FakeStreamResponse:
    status_code = 200

    def __init__(self, aiter):
        self._aiter = aiter

    def aiter_lines(self):
        return self._aiter

    async def __aenter__(self):
        return self

    async def __aexit__(self, *args):
        return False


class _FakeClientContext:
    def __init__(self, resp):
        self._resp = resp

    async def __aenter__(self):
        return self

    async def __aexit__(self, *args):
        return False

    def stream(self, *args, **kwargs):
        return self._resp


def _install_fake_httpx(monkeypatch, lines, hang_before_first=False):
    resp = _FakeStreamResponse(_FakeAiter(lines, hang_before_first=hang_before_first))
    monkeypatch.setattr(
        rag_proxy_mod.httpx,
        "AsyncClient",
        lambda *a, **kw: _FakeClientContext(resp),
    )


def _run(coro):
    return asyncio.run(coro)


def test_cancel_after_content_delivered_no_refund(monkeypatch):
    """已向前端发出内容后客户端断开：不退款（防配额绕过）。"""
    _install_fake_httpx(monkeypatch, ['data: {"content": "hello"}'])
    refunds = []
    monkeypatch.setattr(rag_proxy_mod, "_safe_refund", lambda db, usage: refunds.append(usage))
    usage = MagicMock()

    async def scenario():
        response = await rag_proxy_mod._proxy_stream("chat", b"{}", 1, None, usage)
        iterator = response.body_iterator
        first = await iterator.__anext__()
        assert first is not None  # 内容已送达
        # 客户端断开：生成器在 yield 挂起点收到 CancelledError
        with pytest.raises(asyncio.CancelledError):
            await iterator.athrow(asyncio.CancelledError())

    _run(scenario())
    assert refunds == []


def test_cancel_before_any_content_refunds(monkeypatch):
    """尚未发出任何内容时客户端断开：退款（LLM 未实际送达）。"""
    # hang_before_first：模拟生成器已启动、挂在等待 LLM 首行
    _install_fake_httpx(monkeypatch, ['data: {"content": "hello"}'], hang_before_first=True)
    refunds = []
    monkeypatch.setattr(rag_proxy_mod, "_safe_refund", lambda db, usage: refunds.append(usage))
    usage = MagicMock()

    async def scenario():
        response = await rag_proxy_mod._proxy_stream("chat", b"{}", 1, None, usage)
        iterator = response.body_iterator
        # 启动生成器（进入 try 块、挂起在等待 LLM 首行），再取消
        task = asyncio.ensure_future(iterator.__anext__())
        await asyncio.sleep(0.01)
        task.cancel()
        with pytest.raises(asyncio.CancelledError):
            await task

    _run(scenario())
    assert refunds == [usage]


def test_stream_completes_normally_no_refund(monkeypatch):
    """流正常结束：不退款（配额正常消耗）。"""
    _install_fake_httpx(monkeypatch, ['data: {"content": "a"}', 'data: {"content": "b"}'])
    refunds = []
    monkeypatch.setattr(rag_proxy_mod, "_safe_refund", lambda db, usage: refunds.append(usage))
    usage = MagicMock()

    async def scenario():
        response = await rag_proxy_mod._proxy_stream("chat", b"{}", 1, None, usage)
        chunks = [chunk async for chunk in response.body_iterator]
        return chunks

    chunks = _run(scenario())
    assert len(chunks) == 2
    assert refunds == []
