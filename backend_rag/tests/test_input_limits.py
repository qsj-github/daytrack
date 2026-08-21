import pytest
from pydantic import ValidationError
from main import EmbeddingRequest, RAGDocumentUploadRequest


def test_embedding_texts_over_256_rejected():
    with pytest.raises(ValidationError):
        EmbeddingRequest(texts=["x"] * 300)


def test_embedding_single_text_over_2000_rejected():
    with pytest.raises(ValidationError):
        EmbeddingRequest(texts=["a" * 2001])


def test_embedding_valid_passes():
    req = EmbeddingRequest(texts=["ok", "fine"])
    assert len(req.texts) == 2


def test_documents_over_512_rejected():
    with pytest.raises(ValidationError):
        RAGDocumentUploadRequest(collection="c", documents=[{}] * 600)


def test_document_text_over_8000_rejected():
    with pytest.raises(ValidationError):
        RAGDocumentUploadRequest(collection="c", documents=[{"text": "a" * 8001}])


def test_document_valid_passes():
    req = RAGDocumentUploadRequest(collection="c", documents=[{"id": "1", "text": "hi"}])
    assert len(req.documents) == 1