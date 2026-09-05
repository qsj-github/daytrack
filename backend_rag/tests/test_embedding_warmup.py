"""lifespan embedding 预热测试。

背景：本地 fastembed 模型是惰性加载（LocalEmbedding._ensure_model），
若不在启动期预热，首个用户请求会同步承担 95MB 模型下载 + ONNX 初始化
（可能超过代理层超时）。_warmup_embedding 在 lifespan 中 await 执行，
本地加载失败时回退智谱在线 API（与 EmbeddingService 构造期降级语义一致）。

运行: cd backend_rag && python -m pytest tests/test_embedding_warmup.py -v
"""
import asyncio
from types import SimpleNamespace
from unittest.mock import MagicMock

import main as main_mod


class FakeLocalService:
    """可注入的 local 后端 fake：记录 embed_texts 调用，可选注入失败。"""

    backend = "local"

    def __init__(self, fail: bool = False):
        self.fail = fail
        self.calls: list[list[str]] = []

    def embed_texts(self, texts):
        self.calls.append(list(texts))
        if self.fail:
            raise RuntimeError("model download failed")
        return [[0.0] * 4]


def test_warmup_local_backend_triggers_embed(monkeypatch):
    """local 后端：启动时预跑一次 embed，模型加载完成前不对外服务。"""
    fake = FakeLocalService()
    monkeypatch.setattr(main_mod, "embedding_service", fake)

    asyncio.run(main_mod._warmup_embedding())

    assert fake.calls == [["预热"]]


def test_warmup_skipped_for_non_local_backend(monkeypatch):
    """zhipu 在线后端无需预热（无模型加载成本）。"""
    fake = SimpleNamespace(backend="zhipu", embed_texts=MagicMock())
    monkeypatch.setattr(main_mod, "embedding_service", fake)

    asyncio.run(main_mod._warmup_embedding())

    fake.embed_texts.assert_not_called()


def test_warmup_local_failure_falls_back_to_zhipu(monkeypatch):
    """本地模型加载/下载失败：切换到智谱在线 API 并验证其可用。"""
    failing = FakeLocalService(fail=True)
    created = []

    class FakeFallback:
        backend = "zhipu"

        def __init__(self, backend=None):
            self.calls = []
            created.append(self)

        def embed_texts(self, texts):
            self.calls.append(list(texts))
            return [[0.0] * 4]

    monkeypatch.setattr(main_mod, "embedding_service", failing)
    monkeypatch.setattr(main_mod, "EmbeddingService", FakeFallback)

    asyncio.run(main_mod._warmup_embedding())

    # 全局服务已切换到回退实例，且回退路径也被实际验证（预跑成功）
    assert main_mod.embedding_service is created[0]
    assert created[0].calls == [["预热"]]


def test_warmup_local_failure_and_fallback_failure_keeps_original(monkeypatch):
    """本地与回退都失败：不抛异常阻断启动，保留原服务（惰性加载继续按需重试）。"""
    failing = FakeLocalService(fail=True)

    class FakeFallback:
        backend = "zhipu"

        def __init__(self, backend=None):
            pass

        def embed_texts(self, texts):
            raise RuntimeError("zhipu also down")

    monkeypatch.setattr(main_mod, "embedding_service", failing)
    monkeypatch.setattr(main_mod, "EmbeddingService", FakeFallback)

    asyncio.run(main_mod._warmup_embedding())  # 不应抛出

    assert main_mod.embedding_service is failing
