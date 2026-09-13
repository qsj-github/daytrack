"""LLMService OpenAI 兼容适配测试：/chat/completions 格式、返回解析、SSE 流式。"""
import asyncio
import json
from unittest.mock import MagicMock

from llm_service import LLMService


def _json_response(data):
    resp = MagicMock()
    resp.json.return_value = data
    return resp


def _make_service():
    svc = LLMService.__new__(LLMService)
    svc.model = "test-model"
    svc.base_url = "https://test-base"
    svc.client = MagicMock()
    return svc


def test_chat_non_stream_sends_openai_format():
    svc = _make_service()
    svc.client.post.return_value = _json_response(
        {"choices": [{"message": {"content": "hi"}}]}
    )
    out = asyncio.run(svc.chat([{"role": "user", "content": "hello"}], stream=False))
    assert out == "hi"
    svc.client.post.assert_called_once()
    args, kwargs = svc.client.post.call_args
    assert args[0] == "https://test-base/chat/completions"
    assert kwargs["headers"]["Authorization"].startswith("Bearer ")
    assert kwargs["headers"]["Content-Type"] == "application/json"
    assert kwargs["json"]["model"] == "test-model"
    assert kwargs["json"]["messages"] == [{"role": "user", "content": "hello"}]
    assert kwargs["json"]["stream"] is False


def test_chat_returns_content():
    svc = _make_service()
    svc.client.post.return_value = _json_response(
        {"choices": [{"message": {"content": "hi"}}]}
    )
    assert asyncio.run(svc.chat([{"role": "user", "content": "hello"}])) == "hi"


class FakeSyncStream:
    def __init__(self, chunks):
        self.closed = False
        self._lines = iter(
            "data: " + json.dumps({"choices": [{"delta": {"content": c}}]})
            for c in chunks
        )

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


def test_chat_stream_yields_tokens():
    stream = FakeSyncStream(["你好", "，", "世界"])
    svc = LLMService.__new__(LLMService)
    svc.model = "test-model"
    svc.base_url = "https://test-base"
    svc.client = FakeClient(stream)

    async def run():
        gen = await svc.chat([{"role": "user", "content": "hi"}], stream=True)
        return [c async for c in gen]

    assert asyncio.run(run()) == ["你好", "，", "世界"]
    assert stream.closed is True


def test_parse_stream_line_handles_done_and_garbage():
    """SSE 行解析：空行、[DONE] 与非法 JSON 均应安全返回 None。"""
    svc = _make_service()
    assert svc._parse_stream_line("") is None
    assert svc._parse_stream_line("data: [DONE]") is None
    assert svc._parse_stream_line("data: {not-json") is None
    assert svc._parse_stream_line("data: {}") is None
    assert svc._parse_stream_line(
        'data: {"choices":[{"delta":{"content":"ok"}}]}'
    ) == "ok"