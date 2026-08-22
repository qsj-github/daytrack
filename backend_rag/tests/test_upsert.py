"""add_documents upsert 幂等测试 — 验证重跑数据管道上传同一文档不再 500。

运行: cd backend_rag && python -m pytest tests/test_upsert.py -v
"""
import pytest
from unittest.mock import MagicMock, patch
from chroma_service import ChromaService


@pytest.fixture
def mock_chroma_service():
    with patch('chroma_service.chromadb.PersistentClient') as mock_client:
        service = ChromaService()
        service.client = MagicMock()
        return service


def _docs():
    return [
        {"id": "doc-1", "text": "内容A", "embedding": [0.1, 0.2], "metadata": {"source": "k"}},
        {"id": "doc-2", "text": "内容B", "embedding": [0.3, 0.4], "metadata": {"source": "k"}},
    ]


def test_add_documents_uses_upsert_not_add(mock_chroma_service):
    """add_documents 应调用 upsert（幂等）而非 add（重复 ID 抛异常）。"""
    mock_collection = MagicMock()
    mock_chroma_service.client.get_collection.return_value = mock_collection

    ok = mock_chroma_service.add_documents("knowledge", _docs())

    assert ok is True
    mock_collection.upsert.assert_called_once()
    mock_collection.add.assert_not_called()


def test_add_documents_upsert_same_docs_twice_no_error(mock_chroma_service):
    """同一批文档上传两次（重跑数据管道）均成功。"""
    mock_collection = MagicMock()
    mock_chroma_service.client.get_collection.return_value = mock_collection

    assert mock_chroma_service.add_documents("knowledge", _docs()) is True
    assert mock_chroma_service.add_documents("knowledge", _docs()) is True
    assert mock_collection.upsert.call_count == 2
