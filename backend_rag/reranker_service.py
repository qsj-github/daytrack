import logging
import httpx
from config import JINA_API_KEY, RERANK_TOP_N

logger = logging.getLogger(__name__)


class RerankerService:
    """Jina Reranker 服务，对检索结果进行重排序以提升相关性。"""

    def __init__(self):
        self.api_key = JINA_API_KEY
        self.api_url = "https://api.jina.ai/v1/rerank"
        self.model = "jina-reranker-v2-base-multilingual"
        self.timeout = 10  # 秒

    async def rerank(
        self, query: str, documents: list[str], top_n: int = RERANK_TOP_N
    ) -> list[dict] | None:
        """对文档列表重排序。
        返回 [{"index": int, "relevance_score": float, "text": str}]。
        如果 API Key 未配置或调用失败，返回 None（调用方应降级为原始排序）。
        """
        if not self.api_key:
            logger.warning("JINA_API_KEY not configured, skipping reranking")
            return None
        if not documents:
            return []

        payload = {
            "model": self.model,
            "query": query,
            "documents": documents,
            "top_n": top_n,
        }
        headers = {
            "Authorization": f"Bearer {self.api_key}",
            "Content-Type": "application/json",
        }

        try:
            async with httpx.AsyncClient(timeout=self.timeout) as client:
                response = await client.post(
                    self.api_url, json=payload, headers=headers
                )
                response.raise_for_status()
                data = response.json()
            # 解析结果，补充 text 字段
            results = []
            for item in data.get("results", []):
                idx = item.get("index")
                score = item.get("relevance_score", 0.0)
                results.append({
                    "index": idx,
                    "relevance_score": score,
                    "text": documents[idx] if idx is not None and idx < len(documents) else "",
                })
            return results
        except httpx.TimeoutException:
            logger.error("Jina Reranker request timed out")
            return None
        except Exception:
            logger.error("Jina Reranker call failed", exc_info=True)
            return None
