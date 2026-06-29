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
