import pytest
from unittest.mock import patch, MagicMock
from embedding_service import EmbeddingService


@pytest.fixture
def mock_embedding_service():
    with patch("embedding_service.ZhipuAI") as mock_client:
        # 显式指定 zhipu 后端，覆盖智谱在线路径（默认配置已是 local）
        service = EmbeddingService(backend="zhipu")
        yield service, mock_client


def test_embed_texts_normal(mock_embedding_service):
    service, mock_client = mock_embedding_service
    mock_response = MagicMock()
    mock_response.data = [
        MagicMock(embedding=[0.1, 0.2, 0.3]),
        MagicMock(embedding=[0.4, 0.5, 0.6])
    ]
    mock_client.return_value.embeddings.create.return_value = mock_response
    result = service.embed_texts(["hello", "world"])
    assert len(result) == 2
    assert result[0] == [0.1, 0.2, 0.3]
    assert result[1] == [0.4, 0.5, 0.6]


def test_embed_texts_empty(mock_embedding_service):
    service, _ = mock_embedding_service
    result = service.embed_texts([])
    assert result == []


def test_embed_texts_truncation(mock_embedding_service):
    service, mock_client = mock_embedding_service
    long_text = "a" * 2000
    mock_response = MagicMock()
    mock_response.data = [MagicMock(embedding=[0.1, 0.2, 0.3])]
    mock_client.return_value.embeddings.create.return_value = mock_response
    service.embed_texts([long_text])
    call_args = mock_client.return_value.embeddings.create.call_args
    assert len(call_args[1]["input"][0]) == 1000


def test_embed_texts_api_failure(mock_embedding_service):
    service, mock_client = mock_embedding_service
    mock_client.return_value.embeddings.create.side_effect = Exception("API Error")
    with pytest.raises(RuntimeError, match="Embedding API failed"):
        service.embed_texts(["test"])


def test_embed_texts_cache_hit(mock_embedding_service):
    service, mock_client = mock_embedding_service
    mock_response = MagicMock()
    mock_response.data = [MagicMock(embedding=[0.1, 0.2, 0.3])]
    mock_client.return_value.embeddings.create.return_value = mock_response
    service.embed_texts(["cached text"])
    service.embed_texts(["cached text"])
    assert mock_client.return_value.embeddings.create.call_count == 1


def test_local_backend_uses_fastembed_with_cache():
    """本地后端走 fastembed 且 LRU 缓存生效（重复文本只推理一次）。"""
    with patch("local_embedding.LocalEmbedding") as mock_local:
        mock_inst = MagicMock()
        mock_inst.embed.side_effect = lambda texts: [[0.1, 0.2] for _ in texts]
        mock_local.return_value = mock_inst

        service = EmbeddingService(backend="local")
        assert service.backend == "local"
        assert service.embed_texts(["缓存命中测试"]) == [[0.1, 0.2]]
        assert service.embed_texts(["缓存命中测试"]) == [[0.1, 0.2]]
        assert mock_inst.embed.call_count == 1
