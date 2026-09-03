"""_retrieve_context 并行检索与降级测试。

背景：检索从串行 for 循环重构为 asyncio.gather 并行（小服务器降低单请求检索延迟）。
关键回归风险：单集合失败必须与其他集合隔离（跳过而非整体 500），全部失败返回空上下文，
questions 长文本截断、结果按 score 降序（rerank 关闭时的降级排序路径）。

运行: cd backend_rag && python -m pytest tests/test_retrieve_context.py -v
"""
import asyncio
from types import SimpleNamespace

import pytest

import main as main_mod
from main import _retrieve_context, QUESTION_TEXT_MAX_CHARS


class FakeEmbeddingService:
    def __init__(self):
        self.calls = []

    def embed_texts(self, texts):
        self.calls.append(texts)
        # 返回与文本长度无关的固定向量
        return [[0.1] * 8 for _ in texts]


class FakeChromaService:
    """按 collection 名路由结果的 fake：results[collection] 或 raise failures[collection]。"""

    def __init__(self, results: dict[str, list[dict]], failures: dict[str, Exception] | None = None):
        self.results = results
        self.failures = failures or {}
        self.searched: list[str] = []

    def search(self, collection_name, query, top_k, filter=None):
        self.searched.append(collection_name)
        if collection_name in self.failures:
            raise self.failures[collection_name]
        return self.results.get(collection_name, [])


@pytest.fixture
def disable_llm_stages(monkeypatch):
    """关闭查询改写与重排序，直测向量检索-合并-排序主干。"""
    monkeypatch.setattr(main_mod, "ENABLE_QUERY_REWRITING", False)
    monkeypatch.setattr(main_mod, "ENABLE_RERANKING", False)
    monkeypatch.setattr(main_mod, "JINA_API_KEY", "")


def _doc(score: float, text: str = "内容") -> dict:
    return {"id": f"doc-{score}", "text": text, "metadata": {}, "score": score}


@pytest.mark.asyncio
async def test_single_collection_failure_degrades_to_others(monkeypatch, disable_llm_stages):
    """textbook 集合查询失败：knowledge/questions 结果正常返回，不抛异常。"""
    fake_chroma = FakeChromaService(
        results={
            "knowledge": [_doc(0.9)],
            "questions": [_doc(0.8)],
        },
        failures={"textbook": RuntimeError("collection not found")},
    )
    monkeypatch.setattr(main_mod, "embedding_service", FakeEmbeddingService())
    monkeypatch.setattr(main_mod, "chroma_service", fake_chroma)

    context, sources = await _retrieve_context("什么是进程", None)

    assert fake_chroma.searched == ["knowledge", "textbook", "questions"]
    assert len(sources) == 2
    assert context == "内容\n\n内容"
    # 降级排序：按原始向量 score 降序
    assert [s["score"] for s in sources] == [0.9, 0.8]
    assert {s["collection"] for s in sources} == {"knowledge", "questions"}


@pytest.mark.asyncio
async def test_all_collections_fail_returns_empty(monkeypatch, disable_llm_stages):
    """三个集合全部失败：返回空上下文与空 sources，不抛异常。"""
    fake_chroma = FakeChromaService(
        results={},
        failures={
            "knowledge": RuntimeError("boom"),
            "textbook": RuntimeError("boom"),
            "questions": RuntimeError("boom"),
        },
    )
    monkeypatch.setattr(main_mod, "embedding_service", FakeEmbeddingService())
    monkeypatch.setattr(main_mod, "chroma_service", fake_chroma)

    context, sources = await _retrieve_context("什么是进程", None)
    assert context == ""
    assert sources == []


@pytest.mark.asyncio
async def test_questions_text_truncated(monkeypatch, disable_llm_stages):
    """questions 集合超长文本截断至 QUESTION_TEXT_MAX_CHARS，其他集合不截断。"""
    long_text = "题" * (QUESTION_TEXT_MAX_CHARS + 100)
    fake_chroma = FakeChromaService({
        "questions": [_doc(0.9, long_text)],
        "knowledge": [],
        "textbook": [],
    })
    monkeypatch.setattr(main_mod, "embedding_service", FakeEmbeddingService())
    monkeypatch.setattr(main_mod, "chroma_service", fake_chroma)

    _, sources = await _retrieve_context("什么是进程", None)
    assert len(sources[0]["text"]) == QUESTION_TEXT_MAX_CHARS + 1  # 截断 + 省略号


@pytest.mark.asyncio
async def test_parallel_failure_does_not_block_successful_collections(monkeypatch, disable_llm_stages):
    """慢失败集合不阻塞其余集合（并行重构的核心价值：单集合挂起不影响整体返回）。"""
    import time

    class SlowFailingChroma(FakeChromaService):
        def search(self, collection_name, query, top_k, filter=None):
            self.searched.append(collection_name)
            if collection_name == "knowledge":
                time.sleep(0.05)
                raise RuntimeError("slow failure")
            return self.results.get(collection_name, [])

    fake_chroma = SlowFailingChroma({
        "textbook": [_doc(0.7)],
        "questions": [_doc(0.6)],
    })
    monkeypatch.setattr(main_mod, "embedding_service", FakeEmbeddingService())
    monkeypatch.setattr(main_mod, "chroma_service", fake_chroma)

    _, sources = await _retrieve_context("什么是进程", None)
    assert {s["collection"] for s in sources} == {"textbook", "questions"}
