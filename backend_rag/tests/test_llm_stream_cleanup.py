"""_chat_stream 同步流清理测试。

客户端断连时 Starlette 会 aclose 异步生成器，finally 必须关闭底层 SSE 响应，
否则在途的 next() 工作线程最长阻塞至 httpx 超时（60s），反复断连会耗尽线程池。
"""
import asyncio
import json

from llm_service import LLMService


def _sse_line(text):
    return "data: " + json.dumps(
        {"choices": [{"delta": {"content": text}}]}
    )


class FakeSyncStream:
    """模拟 OpenAI 兼容 SSE 流响应，记录 close 调用。"""

    def __init__(self, chunks):
        self._lines = iter(_sse_line(c) for c in chunks)
        self.closed = False

    def raise_for_status(self):
        pass

    def iter_lines(self):
        return self._lines

    def close(self):
        self.closed = True


class FakeClient:
    def __init__(self, stream):
        self.stream = stream

    def post(self, *args, **kwargs):
        return self.stream


def _make_service(stream) -> LLMService:
    # 跳过 __init__ 的 LLM_API_KEY 校验，注入假的流对象
    svc = LLMService.__new__(LLMService)
    svc.model = "test-model"
    svc.base_url = "https://test"
    svc.client = FakeClient(stream)
    return svc


def test_stream_closed_after_exhaustion():
    stream = FakeSyncStream(["a", "b"])
    svc = _make_service(stream)

    async def run():
        gen = svc._chat_stream([])
        return [c async for c in gen]

    assert asyncio.run(run()) == ["a", "b"]
    assert stream.closed is True


def test_stream_closed_on_client_disconnect():
    """下游断连：收到首个 chunk 后 aclose 生成器，底层流必须被关闭。"""
    stream = FakeSyncStream(["a", "b", "c"])
    svc = _make_service(stream)

    async def run():
        gen = svc._chat_stream([])
        await gen.__anext__()
        await gen.aclose()

    asyncio.run(run())
    assert stream.closed is True


def test_close_tolerates_stream_without_close():
    """流对象没有可调用的 close 方法时不得抛错。"""

    class NoCloseStream(FakeSyncStream):
        close = None  # getattr 取到 None，不可调用

    stream = NoCloseStream(["a"])
    svc = _make_service(stream)

    async def run():
        gen = svc._chat_stream([])
        return [c async for c in gen]

    assert asyncio.run(run()) == ["a"]