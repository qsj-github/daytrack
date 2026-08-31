"""_chat_stream 同步迭代器清理测试。

客户端断连时 Starlette 会 aclose 异步生成器，finally 必须关闭底层同步迭代器，
否则在途的 next() 工作线程最长阻塞至 SDK 超时（60s），反复断连会耗尽线程池。
"""
import asyncio
from types import SimpleNamespace

from llm_service import LLMService


class FakeSyncStream:
    """模拟 zhipuai SDK 的同步流式迭代器，记录 close 调用。"""

    def __init__(self, chunks):
        self._chunks = list(chunks)
        self.closed = False

    def __iter__(self):
        return self

    def __next__(self):
        if self._chunks:
            return self._chunks.pop(0)
        raise StopIteration

    def close(self):
        self.closed = True


def _chunk(text):
    return SimpleNamespace(choices=[SimpleNamespace(delta=SimpleNamespace(content=text))])


def _make_service(stream) -> LLMService:
    # 跳过 __init__ 的 ZHIPU_API_KEY 校验，注入假的 completions.create
    svc = LLMService.__new__(LLMService)
    svc.model = "test-model"
    svc.client = SimpleNamespace(
        chat=SimpleNamespace(
            completions=SimpleNamespace(create=lambda **kwargs: stream)
        )
    )
    return svc


def test_stream_closed_after_exhaustion():
    stream = FakeSyncStream([_chunk("a"), _chunk("b")])
    svc = _make_service(stream)

    async def run():
        gen = svc._chat_stream([])
        return [c async for c in gen]

    assert asyncio.run(run()) == ["a", "b"]
    assert stream.closed is True


def test_stream_closed_on_client_disconnect():
    """下游断连：收到首个 chunk 后 aclose 生成器，同步迭代器必须被关闭。"""
    stream = FakeSyncStream([_chunk("a"), _chunk("b"), _chunk("c")])
    svc = _make_service(stream)

    async def run():
        gen = svc._chat_stream([])
        await gen.__anext__()
        await gen.aclose()

    asyncio.run(run())
    assert stream.closed is True


def test_close_tolerates_stream_without_close():
    """SDK 返回对象没有可调用的 close 方法时不得抛错。"""

    class NoCloseStream(FakeSyncStream):
        close = None  # getattr 取到 None，不可调用

    stream = NoCloseStream([_chunk("a")])
    svc = _make_service(stream)

    async def run():
        gen = svc._chat_stream([])
        return [c async for c in gen]

    assert asyncio.run(run()) == ["a"]
