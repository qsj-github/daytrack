import time
import hashlib
from typing import Optional
from zhipuai import ZhipuAI
from config import ZHIPU_API_KEY, EMBEDDING_MODEL, MAX_INPUT_LENGTH, RATE_LIMIT_PER_SECOND


class EmbeddingService:
    def __init__(self):
        if not ZHIPU_API_KEY:
            raise ValueError("ZHIPU_API_KEY is not configured")
        self.client = ZhipuAI(api_key=ZHIPU_API_KEY)
        self.cache: dict[str, list[float]] = {}
        self.request_timestamps: list[float] = []
        self.max_retries = 3
        self.batch_size = 100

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
                response = self.client.embeddings.create(
                    model=EMBEDDING_MODEL,
                    input=texts
                )
                return [item.embedding for item in response.data]
            except Exception as e:
                last_error = e
                if attempt < self.max_retries - 1:
                    wait_time = 2 ** attempt
                    time.sleep(wait_time)
        raise RuntimeError(f"Embedding API failed after {self.max_retries} retries: {last_error}")

    def embed_texts(self, texts: list[str]) -> list[list[float]]:
        if not texts:
            return []

        truncated_texts = [self._truncate_text(t) for t in texts]
        results: list[Optional[list[float]]] = [None] * len(truncated_texts)
        texts_to_fetch: list[tuple[int, str]] = []

        for i, text in enumerate(truncated_texts):
            cache_key = self._get_cache_key(text)
            if cache_key in self.cache:
                results[i] = self.cache[cache_key]
            else:
                texts_to_fetch.append((i, text))

        for batch_start in range(0, len(texts_to_fetch), self.batch_size):
            batch = texts_to_fetch[batch_start:batch_start + self.batch_size]
            batch_texts = [text for _, text in batch]
            batch_embeddings = self._call_api_with_retry(batch_texts)
            for (idx, text), embedding in zip(batch, batch_embeddings):
                results[idx] = embedding
                cache_key = self._get_cache_key(text)
                self.cache[cache_key] = embedding

        return [r for r in results if r is not None]
