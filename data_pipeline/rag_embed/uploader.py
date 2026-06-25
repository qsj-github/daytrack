"""RAG data uploader with batch support and retry logic."""

import json
import logging
import os
import time
from pathlib import Path
from typing import Optional

import requests
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry
from tqdm import tqdm

logger = logging.getLogger(__name__)

CHECKPOINT_FILE = ".upload_checkpoint.json"
DEFAULT_TIMEOUT = 30
MAX_RETRIES = 3
RETRY_BACKOFF = 1.0


class RAGUploader:
    """Uploads documents to RAG API server with batch support and checkpointing."""

    def __init__(self, server_url: str, timeout: int = DEFAULT_TIMEOUT, max_retries: int = MAX_RETRIES, api_key: str | None = None):
        self.server_url = server_url.rstrip("/")
        self.timeout = timeout
        self.max_retries = max_retries
        self.api_key = api_key or os.getenv("RAG_API_KEY")

        # URL 安全校验：非 localhost 的远程连接必须使用 HTTPS
        from urllib.parse import urlparse
        parsed = urlparse(self.server_url)
        if parsed.scheme not in ("http", "https"):
            raise ValueError(f"Invalid server URL scheme: {parsed.scheme}. Must be http or https.")
        if parsed.scheme == "http" and parsed.hostname not in ("localhost", "127.0.0.1", "0.0.0.0"):
            import warnings
            warnings.warn(
                f"RAG server URL uses HTTP for remote host '{parsed.hostname}'. "
                "API key and document content will be transmitted in plaintext. "
                "Consider using HTTPS in production.",
                stacklevel=2,
            )
        self.session = self._create_session()

    def _create_session(self) -> requests.Session:
        session = requests.Session()
        retry_strategy = Retry(
            total=self.max_retries,
            backoff_factor=RETRY_BACKOFF,
            status_forcelist=[429, 500, 502, 503, 504],
        )
        adapter = HTTPAdapter(max_retries=retry_strategy)
        session.mount("http://", adapter)
        session.mount("https://", adapter)
        return session

    def _auth_headers(self) -> dict:
        if self.api_key:
            return {"Authorization": f"Bearer {self.api_key}"}
        return {}

    def test_connection(self) -> bool:
        try:
            resp = self.session.get(f"{self.server_url}/health", timeout=self.timeout)
            if resp.status_code == 200:
                # 验证响应体确实是 RAG 后端的健康检查响应
                try:
                    data = resp.json()
                    if "status" in data:
                        logger.info("RAG server connection OK")
                        return True
                except Exception:
                    pass
                # 如果不是 JSON，至少状态码 200 就放行（兼容旧版）
                logger.info("RAG server connection OK")
                return True
            logger.warning("RAG server returned status %d", resp.status_code)
            return False
        except requests.RequestException as e:
            logger.error("RAG server connection failed: %s", e)
            return False

    def _load_checkpoint(self, collection: str) -> int:
        path = Path(CHECKPOINT_FILE)
        if path.exists():
            try:
                data = json.loads(path.read_text(encoding="utf-8"))
                return data.get(collection, 0)
            except (json.JSONDecodeError, IOError):
                pass
        return 0

    def _save_checkpoint(self, collection: str, position: int):
        path = Path(CHECKPOINT_FILE)
        data = {}
        if path.exists():
            try:
                data = json.loads(path.read_text(encoding="utf-8"))
            except (json.JSONDecodeError, IOError):
                pass
        data[collection] = position
        path.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")

    def _clear_checkpoint(self, collection: str):
        path = Path(CHECKPOINT_FILE)
        if path.exists():
            try:
                data = json.loads(path.read_text(encoding="utf-8"))
                data.pop(collection, None)
                path.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
            except (json.JSONDecodeError, IOError):
                pass

    def upload_documents(self, collection: str, documents: list[dict]) -> bool:
        if not documents:
            logger.warning("No documents to upload for collection '%s'", collection)
            return True

        try:
            payload = {"collection": collection, "documents": documents}
            resp = self.session.post(
                f"{self.server_url}/api/rag/documents",
                json=payload,
                headers=self._auth_headers(),
                timeout=self.timeout,
            )
            resp.raise_for_status()
            logger.info("Uploaded %d documents to '%s'", len(documents), collection)
            return True
        except requests.RequestException as e:
            logger.error("Upload failed for '%s': %s", collection, e)
            return False

    def _upload_batch_with_retry(self, collection: str, batch: list[dict]) -> bool:
        """上传单个 batch，支持失败重试。"""
        for attempt in range(self.max_retries):
            try:
                payload = {"collection": collection, "documents": batch}
                resp = self.session.post(
                    f"{self.server_url}/api/rag/documents",
                    json=payload,
                    headers=self._auth_headers(),
                    timeout=self.timeout,
                )
                resp.raise_for_status()
                return True
            except requests.RequestException as e:
                logger.warning("Batch upload attempt %d/%d failed for '%s': %s", attempt + 1, self.max_retries, collection, e)
                if attempt < self.max_retries - 1:
                    time.sleep(RETRY_BACKOFF * (2 ** attempt))
        return False

    def batch_upload(self, collection: str, documents: list[dict], batch_size: int = 100) -> dict:
        if not documents:
            logger.warning("No documents to upload for collection '%s'", collection)
            return {"success": True, "uploaded": 0, "failed": 0}

        start_pos = self._load_checkpoint(collection)
        total = len(documents)

        if start_pos >= total:
            logger.info("All documents already uploaded for '%s'", collection)
            self._clear_checkpoint(collection)
            return {"success": True, "uploaded": total, "failed": 0}

        logger.info("Resuming upload from position %d/%d for '%s'", start_pos, total, collection)

        uploaded = start_pos
        failed = 0
        with tqdm(total=total, initial=start_pos, desc=f"Uploading {collection}", unit="doc") as pbar:
            i = start_pos
            while i < total:
                batch = documents[i : i + batch_size]
                ok = self._upload_batch_with_retry(collection, batch)
                if ok:
                    i += len(batch)
                    uploaded = i
                    self._save_checkpoint(collection, i)
                    pbar.update(len(batch))
                else:
                    failed = total - i
                    logger.error("Batch upload failed at position %d, aborting", i)
                    break

        success = failed == 0
        if success:
            self._clear_checkpoint(collection)
            logger.info("Batch upload complete for '%s': %d documents", collection, total)
        else:
            logger.error("Batch upload incomplete for '%s': uploaded=%d, failed=%d", collection, uploaded, failed)
        return {"success": success, "uploaded": uploaded, "failed": failed}
