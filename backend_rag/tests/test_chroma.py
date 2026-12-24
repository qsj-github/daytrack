import pytest

import chroma_service as chroma_service_mod
from chroma_service import ChromaService
from chromadb.api.client import SharedSystemClient


@pytest.fixture
def chroma_service(tmp_path):
    # 直接改模块常量：config 在测试收集阶段已被其他测试导入，
    # 只设环境变量不会生效，会误连本地生产向量库 ./data（schema 不兼容）
    chroma_service_mod.CHROMA_PERSIST_DIR = str(tmp_path)
    service = ChromaService()
    yield service
    # 关闭 Chroma 系统释放 sqlite/hnsw 文件句柄，避免 Windows 文件占用
    service.client._system.stop()
    SharedSystemClient.clear_system_cache()


def test_create_and_delete_collection(chroma_service):
    collection = chroma_service.create_collection("test_collection")
    assert collection is not None
    collections = chroma_service.list_collections()
    assert "test_collection" in collections
    result = chroma_service.delete_collection("test_collection")
    assert result is True
    collections = chroma_service.list_collections()
    assert "test_collection" not in collections


def test_add_documents(chroma_service):
    chroma_service.create_collection("test_docs")
    documents = [
        {
            "id": "doc1",
            "text": "Hello world",
            "embedding": [0.1, 0.2, 0.3],
            "metadata": {"source": "test"}
        },
        {
            "id": "doc2",
            "text": "Python programming",
            "embedding": [0.4, 0.5, 0.6],
            "metadata": {"source": "book"}
        }
    ]
    result = chroma_service.add_documents("test_docs", documents)
    assert result is True


def test_search(chroma_service):
    chroma_service.create_collection("test_search")
    documents = [
        {
            "id": "doc1",
            "text": "Hello world",
            "embedding": [0.1, 0.2, 0.3],
            "metadata": {"source": "test"}
        }
    ]
    chroma_service.add_documents("test_search", documents)
    results = chroma_service.search("test_search", [0.1, 0.2, 0.3], top_k=1)
    assert len(results) == 1
    assert results[0]["id"] == "doc1"


def test_metadata_filter(chroma_service):
    chroma_service.create_collection("test_filter")
    documents = [
        {
            "id": "doc1",
            "text": "Hello",
            "embedding": [0.1, 0.2, 0.3],
            "metadata": {"category": "greeting"}
        },
        {
            "id": "doc2",
            "text": "World",
            "embedding": [0.4, 0.5, 0.6],
            "metadata": {"category": "noun"}
        }
    ]
    chroma_service.add_documents("test_filter", documents)
    results = chroma_service.search(
        "test_filter",
        [0.1, 0.2, 0.3],
        top_k=10,
        filter={"category": "greeting"}
    )
    assert len(results) == 1
    assert results[0]["metadata"]["category"] == "greeting"


def test_persistence(chroma_service):
    chroma_service.create_collection("test_persist")
    documents = [
        {
            "id": "doc1",
            "text": "Persistent data",
            "embedding": [0.1, 0.2, 0.3],
            "metadata": {}
        }
    ]
    chroma_service.add_documents("test_persist", documents)
    collections = chroma_service.list_collections()
    assert "test_persist" in collections
