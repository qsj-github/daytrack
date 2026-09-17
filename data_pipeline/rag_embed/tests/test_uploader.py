"""Tests for RAGUploader."""

import json
import sys
from pathlib import Path
from unittest.mock import MagicMock, patch

sys.path.insert(0, str(Path(__file__).parent.parent))

import pytest
import requests
from uploader import RAGUploader, CHECKPOINT_FILE


@pytest.fixture
def uploader():
    u = RAGUploader("http://localhost:8000", max_retries=1)
    yield u
    p = Path(CHECKPOINT_FILE)
    if p.exists():
        p.unlink()


@pytest.fixture
def sample_docs():
    return [
        {"content": f"文档{i}", "source_type": "test", "id": f"doc-{i}"}
        for i in range(10)
    ]


class TestUploadDocuments:
    @patch("uploader.requests.Session.post")
    def test_normal_upload(self, mock_post, uploader, sample_docs):
        mock_post.return_value = MagicMock(status_code=200)
        mock_post.return_value.raise_for_status = MagicMock()

        result = uploader.upload_documents("test_col", sample_docs[:2])
        assert result is True
        mock_post.assert_called_once()

    @patch("uploader.requests.Session.post")
    def test_empty_docs(self, mock_post, uploader):
        result = uploader.upload_documents("test_col", [])
        assert result is True
        mock_post.assert_not_called()


class TestBatchUpload:
    @patch("uploader.requests.Session.post")
    def test_batch_upload(self, mock_post, uploader, sample_docs):
        mock_post.return_value = MagicMock(status_code=200)
        mock_post.return_value.raise_for_status = MagicMock()

        result = uploader.batch_upload("test_col", sample_docs, batch_size=3)
        assert result == {"success": True, "uploaded": 10, "failed": 0}
        assert mock_post.call_count == 4

    @patch("uploader.requests.Session.post")
    def test_server_unavailable_graceful(self, mock_post, uploader, sample_docs):
        mock_post.side_effect = requests.ConnectionError("Connection refused")

        result = uploader.batch_upload("test_col", sample_docs, batch_size=5)
        assert result["success"] is False
        assert result["uploaded"] == 0
        assert result["failed"] == 10

    @patch("uploader.requests.Session.post")
    def test_checkpoint_resume(self, mock_post, uploader, sample_docs):
        call_count = [0]

        def side_effect(*args, **kwargs):
            call_count[0] += 1
            if call_count[0] == 1:
                resp = MagicMock(status_code=200)
                resp.raise_for_status = MagicMock()
                return resp
            raise requests.ConnectionError("Temporary failure")

        mock_post.side_effect = side_effect

        result = uploader.batch_upload("test_col", sample_docs, batch_size=5)
        assert result["success"] is False

        checkpoint_path = Path(CHECKPOINT_FILE)
        assert checkpoint_path.exists()
        data = json.loads(checkpoint_path.read_text(encoding="utf-8"))
        assert data["test_col"] == 5

        mock_post.side_effect = None
        mock_post.return_value = MagicMock(status_code=200)
        mock_post.return_value.raise_for_status = MagicMock()

        result = uploader.batch_upload("test_col", sample_docs, batch_size=5)
        assert result == {"success": True, "uploaded": 10, "failed": 0}


class TestConnection:
    @patch("uploader.requests.Session.get")
    def test_connection_ok(self, mock_get, uploader):
        mock_get.return_value = MagicMock(status_code=200)
        assert uploader.test_connection() is True

    @patch("uploader.requests.Session.get")
    def test_connection_fail(self, mock_get, uploader):
        mock_get.side_effect = requests.ConnectionError("refused")
        assert uploader.test_connection() is False
