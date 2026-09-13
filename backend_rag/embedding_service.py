import time
import hashlib
import httpx
from collections import OrderedDict
from typing import Optional
from config import (
    EMBEDDING_API_KEY,
    EMBEDDING_BASE_URL,
    EMBEDDING_MODEL,
    MAX_INPUT_LENGTH,
    RATE_LIMIT_PER_SECOND,
)


class LLMProviderError(RuntimeError):
    """模型/embedding 供应商级错误（余额不足、密钥无效、被限流拒绝）。

    与网络抖动/临时失败区分：这类错误重试无用，端点上应映射为
    503 + 用户可读文案，而不是笼统的 500。
    """


# 余额/密钥类错误的典型特征（出现在错误文本中即判定为供应商级）
_PROVIDER_HINTS = ("429", "401", "403", "余额不足", "充值", "invalid api key", "unauthorized", "资源包")


def is_provider_error(err: Exception) -> bool:
    text = str(err).lower()
    return any(h in text for h in _PROVIDER_HINTS)


class EmbeddingService:
    def __init__(self, backend: Optional[str] = None):
        from config import EMBEDDING_BACKEND

        # 显式 backend 参数用于测试注入；生产默认读 config（local）
        self.backend = (backend or EMBEDDING_BACKEND).lower()

        # LRU 缓存与批量参数对所有后端通用（初始化需在分支之前）
        self.cache: OrderedDict[str, list[float]] = OrderedDict()
        self.cache_max_size = 10000
        self.request_timestamps: list[float] = []
        self.max_retries = 3
        # embedding 批量上限：限制来自智谱 API（64 条/次、总字符约 8000）；
        # 本地后端不敏感，沿用同一上限保持行为一致
        self.batch_size = 64
        self.max_batch_chars = 8000

        # 后端选择：local（fastembed/bge，默认，零成本）> online（OpenAI 兼容在线 API）
        self._local = None
        if self.backend == "local":
            try:
                from local_embedding import LocalEmbedding
                self._local = LocalEmbedding()
            except Exception as e:
                logging.getLogger("daytrack.rag").warning(
                    "本地 embedding 初始化失败，自动回退在线 API: %s", e
                )
                self.backend = "online"

        if self.backend != "local":
            if not EMBEDDING_API_KEY:
                raise ValueError("EMBEDDING_API_KEY is not configured")
            # OpenAI 兼容在线 embedding 端点
            self.base_url = EMBEDDING_BASE_URL
            self.api_key = EMBEDDING_API_KEY
            # 显式设置超时：embedding 是短请求，挂起时长时间占用线程池线程
            self.client = httpx.Client(timeout=30.0)

    def _cache_get(self, key: str) -> Optional[list[float]]:
        """LRU 读取：命中时移到末尾（最近使用）"""
        if key not in self.cache:
            return None
        self.cache.move_to_end(key)
        return self.cache[key]

    def _cache_put(self, key: str, value: list[float]) -> None:
        """LRU 写入：超出上限时淘汰最久未访问的（头部）"""
        if key in self.cache:
            self.cache.move_to_end(key)
        self.cache[key] = value
        if len(self.cache) > self.cache_max_size:
            self.cache.popitem(last=False)

    def _truncate_text(self, text: str) -> str:
        return text[:MAX_INPUT_LENGTH]

    def _get_cache_key(self, text: str) -> str:
        return hashlib.md5(text.encode()).hexdigest()

    def _rate_limit(self):
        now = time.time()
        self.request_timestamps = [
            ts for ts in self.request_timestamps if now - ts < 1.0
        ]
        if len(self.request_timestamps) >= RATE_LIMIT_PER_SECOND:
            sleep_time = 1.0 - (now - self.request_timestamps[0])
            if sleep_time > 0:
                time.sleep(sleep_time)
        self.request_timestamps.append(time.time())

    def _call_api_with_retry(self, texts: list[str]) -> list[list[float]]:
        last_error: Optional[Exception] = None
        for attempt in range(self.max_retries):
            try:
                self._rate_limit()
                response = self.client.post(
                    f"{self.base_url}/embeddings",
                    headers={
                        "Authorization": f"Bearer {self.api_key}",
                        "Content-Type": "application/json",
                    },
                    json={"model": EMBEDDING_MODEL, "input": texts},
                )
                response.raise_for_status()
                data = response.json()
                return [item["embedding"] for item in data["data"]]
            except Exception as e:
                last_error = e
                if attempt < self.max_retries - 1:
                    wait_time = 2 ** attempt
                    time.sleep(wait_time)
        # 失败时打印批量信息以便诊断
        import logging
        logging.getLogger(__name__).error(
            "Embedding batch failed (size=%d): %s. Text lengths: %s. First 3 previews: %s",
            len(texts), last_error,
            [len(t) for t in texts[:10]],
            [repr(t[:80]) for t in texts[:3]],
        )
        if is_provider_error(last_error):
            raise LLMProviderError(f"Embedding API provider error: {last_error}")
        raise RuntimeError(f"Embedding API failed after {self.max_retries} retries: {last_error}")

    def embed_texts(self, texts: list[str]) -> list[list[float]]:
        if not texts:
            return []

        truncated_texts = [self._truncate_text(t) for t in texts]
        results: list[Optional[list[float]]] = [None] * len(truncated_texts)
        texts_to_fetch: list[tuple[int, str]] = []

        for i, text in enumerate(truncated_texts):
            cache_key = self._get_cache_key(text)
            cached = self._cache_get(cache_key)
            if cached is not None:
                results[i] = cached
            else:
                texts_to_fetch.append((i, text))

        # 动态分批：同时满足 条数 ≤ batch_size 和 总字符数 ≤ max_batch_chars
        batch: list[tuple[int, str]] = []
        batch_chars = 0
        for item in texts_to_fetch:
            text = item[1]
            # 如果加入当前文本会超限，先提交当前批次
            if batch and (len(batch) >= self.batch_size or batch_chars + len(text) > self.max_batch_chars):
                batch_texts = [t for _, t in batch]
                batch_embeddings = self._embed_batch(batch_texts)
                for (idx, t), embedding in zip(batch, batch_embeddings):
                    results[idx] = embedding
                    self._cache_put(self._get_cache_key(t), embedding)
                batch = []
                batch_chars = 0
            batch.append(item)
            batch_chars += len(text)

        # 提交最后一批
        if batch:
            batch_texts = [t for _, t in batch]
            batch_embeddings = self._embed_batch(batch_texts)
            for (idx, t), embedding in zip(batch, batch_embeddings):
                results[idx] = embedding
                self._cache_put(self._get_cache_key(t), embedding)

        return [r for r in results if r is not None]

    def _embed_batch(self, texts: list[str]) -> list[list[float]]:
        """按后端分派单批 embedding：本地 fastembed 零成本，在线走 OpenAI 兼容 API（含重试）。"""
        if self.backend == "local" and self._local is not None:
            return self._local.embed(texts)
        return self._call_api_with_retry(texts)
