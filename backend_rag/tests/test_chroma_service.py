import pytest
from unittest.mock import MagicMock, patch
from chroma_service import ChromaService


@pytest.fixture
def mock_chroma_service():
    with patch('chroma_service.chromadb.PersistentClient') as mock_client:
        service = ChromaService()
        service.client = MagicMock()
        return service


def test_get_by_metadata_returns_chunks(mock_chroma_service):
    """按 metadata 过滤返回 chunks 列表，每个含 id/text/metadata。"""
    mock_collection = MagicMock()
    mock_collection.get.return_value = {
        "ids": ["ds-1.1-concept", "ds-1.1-concept-0"],
        "documents": ["内容A", "内容B"],
        "metadatas": [
            {"node_id": "ds-1.1-concept", "section": "1.1"},
            {"node_id": "ds-1.1-concept", "section": "1.1"},
        ],
    }
    mock_chroma_service.client.get_or_create_collection.return_value = mock_collection

    result = mock_chroma_service.get_by_metadata(
        collection_name="textbook",
        where={"node_id": "ds-1.1-concept"},
    )

    assert len(result) == 2
    assert result[0]["id"] == "ds-1.1-concept"
    assert result[0]["text"] == "内容A"
    assert result[0]["metadata"]["node_id"] == "ds-1.1-concept"
    mock_collection.get.assert_called_once_with(where={"node_id": "ds-1.1-concept"})


def test_get_by_metadata_empty_result(mock_chroma_service):
    """无匹配时返回空列表。"""
    mock_collection = MagicMock()
    mock_collection.get.return_value = {"ids": [], "documents": [], "metadatas": []}
    mock_chroma_service.client.get_or_create_collection.return_value = mock_collection

    result = mock_chroma_service.get_by_metadata("textbook", {"node_id": "nonexistent"})

    assert result == []


def test_get_by_metadata_handles_exception(mock_chroma_service):
    """异常时抛出 RuntimeError。"""
    mock_collection = MagicMock()
    mock_collection.get.side_effect = Exception("DB error")
    mock_chroma_service.client.get_or_create_collection.return_value = mock_collection

    with pytest.raises(RuntimeError, match="Failed to get_by_metadata"):
        mock_chroma_service.get_by_metadata("textbook", {"node_id": "x"})


# ==================== search_all 测试 ====================


def _make_query_result(ids, docs, distances):
    mock_collection = MagicMock()
    mock_collection.query.return_value = {
        "ids": [ids],
        "documents": [docs],
        "metadatas": [[{}] * len(ids)],
        "distances": [distances],
    }
    return mock_collection


def test_search_all_merges_collections_and_sorts_by_distance(mock_chroma_service):
    """跨默认三集合检索：合并后按距离升序取 top_k（bug fix：该方法此前不存在，请求不带 collection 必 500）。"""
    mock_chroma_service.client.get_collection.return_value = _make_query_result(
        ["a", "b"], ["ta", "tb"], [0.5, 0.1]
    )

    result = mock_chroma_service.search_all(query=[0.1, 0.2], top_k=3)

    # 3 个默认集合 × 每集合 2 条 = 6 条，按距离升序截取前 3
    assert len(result) == 3
    assert [r["distance"] for r in result] == [0.1, 0.1, 0.1]
    # 检索覆盖全部三个默认集合
    assert mock_chroma_service.client.get_collection.call_count == 3


def test_search_all_skips_failing_collection(mock_chroma_service):
    """单个集合缺失/查询失败时跳过，不抛异常（降级而非 500）。"""
    def get_collection(name):
        if name == "textbook":
            raise Exception("collection not found")
        return _make_query_result([f"{name}-1"], [f"t-{name}"], [0.2])

    mock_chroma_service.client.get_collection.side_effect = get_collection

    result = mock_chroma_service.search_all(query=[0.1], top_k=5)

    # knowledge + questions 两个集合各 1 条
    assert len(result) == 2
    assert all(r["id"] != "textbook-1" for r in result)


def test_search_all_respects_custom_collection_names(mock_chroma_service):
    """支持显式指定集合列表。"""
    mock_chroma_service.client.get_collection.return_value = _make_query_result(
        ["x"], ["tx"], [0.3]
    )

    result = mock_chroma_service.search_all(
        query=[0.1], top_k=5, collection_names=["knowledge"]
    )

    assert len(result) == 1
    assert result[0]["id"] == "x"
