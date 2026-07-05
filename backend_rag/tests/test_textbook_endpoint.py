import pytest
from unittest.mock import MagicMock, patch
from fastapi.testclient import TestClient


@pytest.fixture
def client():
    with patch('main.chroma_service') as mock_chroma, \
         patch('main.embedding_service'), \
         patch('main.llm_service'), \
         patch('main.reranker_service'), \
         patch('main.RAG_API_KEY', 'test-key'):
        from main import app
        # 跳过 lifespan 初始化（services 已 mock）
        with TestClient(app) as c:
            # lifespan 内 `global chroma_service; chroma_service = ChromaService()`
            # 会覆盖 patch，这里在 lifespan 完成后重新注入 mock。
            import main as _m
            _m.chroma_service = mock_chroma
            yield c, mock_chroma


@pytest.fixture
def auth_headers():
    """绕过 API Key 鉴权（测试环境配置 RAG_API_KEY=test-key）。"""
    return {"Authorization": "Bearer test-key"}


def test_textbook_by_node_valid_request(client, auth_headers):
    """合法请求返回按 chunk id 排序的 chunks。"""
    c, mock_chroma = client
    mock_chroma.get_by_metadata.return_value = [
        {"id": "ds-1.1-concept-1", "text": "第二段", "metadata": {"node_id": "ds-1.1-concept", "section": "1.1"}},
        {"id": "ds-1.1-concept-0", "text": "第一段", "metadata": {"node_id": "ds-1.1-concept", "section": "1.1"}},
    ]
    resp = c.post(
        "/api/rag/textbook/by-node",
        json={"subject": "wangdao-structures", "node_id": "ds-1.1-concept"},
        headers=auth_headers,
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["total"] == 2
    assert body["chunks"][0]["id"] == "ds-1.1-concept-0"  # 排序后第一段在前
    assert body["chunks"][0]["text"] == "第一段"
    assert body["has_more"] is False
    assert body["node_id"] == "ds-1.1-concept"
    # 回归保护：where 过滤器只用 node_id，不含 subject。
    # 数据管道写入的 subject 是中文（如"数据结构"），与前端英文 code 不匹配，
    # 加上 subject 会导致 AND 过滤永远查不到 chunks，整个教材功能失效。
    _args, kwargs = mock_chroma.get_by_metadata.call_args
    assert kwargs["where"] == {"node_id": "ds-1.1-concept"}
    assert "subject" not in kwargs["where"]


def test_textbook_by_node_empty_result(client, auth_headers):
    """无 chunks 时返回 total=0。"""
    c, mock_chroma = client
    mock_chroma.get_by_metadata.return_value = []
    resp = c.post(
        "/api/rag/textbook/by-node",
        json={"subject": "wangdao-structures", "node_id": "ds-99.99-nonexistent"},
        headers=auth_headers,
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["total"] == 0
    assert body["chunks"] == []
    assert body["has_more"] is False


def test_textbook_by_node_pagination(client, auth_headers):
    """offset+limit 分页正确。"""
    c, mock_chroma = client
    mock_chroma.get_by_metadata.return_value = [
        {"id": f"ds-1.1-concept-{i}", "text": f"段{i}", "metadata": {}}
        for i in range(10)
    ]
    resp = c.post(
        "/api/rag/textbook/by-node",
        json={"subject": "wangdao-structures", "node_id": "ds-1.1-concept", "offset": 3, "limit": 5},
        headers=auth_headers,
    )
    body = resp.json()
    assert body["total"] == 10
    assert len(body["chunks"]) == 5
    assert body["has_more"] is True


def test_textbook_by_node_rejects_invalid_subject(client, auth_headers):
    """非白名单 subject 返回 422。"""
    c, _ = client
    resp = c.post(
        "/api/rag/textbook/by-node",
        json={"subject": "wangdao-math", "node_id": "ds-1.1-concept"},
        headers=auth_headers,
    )
    assert resp.status_code == 422


def test_textbook_by_node_rejects_invalid_node_id(client, auth_headers):
    """非法 node_id 格式返回 422（防注入）。"""
    c, _ = client
    resp = c.post(
        "/api/rag/textbook/by-node",
        json={"subject": "wangdao-structures", "node_id": "../etc/passwd"},
        headers=auth_headers,
    )
    assert resp.status_code == 422


def test_textbook_by_node_rejects_invalid_offset(client, auth_headers):
    """offset 超出范围返回 422。"""
    c, _ = client
    resp = c.post(
        "/api/rag/textbook/by-node",
        json={"subject": "wangdao-structures", "node_id": "ds-1.1-concept", "offset": -1},
        headers=auth_headers,
    )
    assert resp.status_code == 422


def test_textbook_by_node_rejects_unauthorized(client):
    """无 API Key 返回 401。"""
    c, _ = client
    resp = c.post(
        "/api/rag/textbook/by-node",
        json={"subject": "wangdao-structures", "node_id": "ds-1.1-concept"},
    )
    assert resp.status_code == 401
