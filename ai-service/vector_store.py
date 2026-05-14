"""
向量数据库模块 — ChromaDB 封装

为什么选 ChromaDB：
  ┌──────────────────────────────────────────────────┐
  │  ● 纯 Python，pip install 即可使用               │
  │  ● 持久化到磁盘（SQLite 后端），无需独立服务      │
  │  ● 支持 metadata 过滤（按学科/章节筛选）          │
  │  ● 支持 collection 隔离（教材 / 题库分隔）        │
  │  ● 比 Qdrant 轻量，适合本地原型                   │
  └──────────────────────────────────────────────────┘

Collection 设计：
  ┌─────────────────────────────────────────────────────┐
  │  textbook   → 教材知识点（每个 point 为一个 chunk）  │
  │  questions  → 练习题目（题目 + 解析）               │
  └─────────────────────────────────────────────────────┘

metadata 字段：
  - subject:     所属学科（operating-system, data-structure...）
  - chapter:     章节名
  - source_type: "textbook" | "question"
  - importance:  "core" | "important" | "supplementary"
  - difficulty:  "easy" | "medium" | "hard"（仅 questions）
"""

from __future__ import annotations
import logging
import chromadb
from chromadb.config import Settings as ChromaSettings
from typing import Optional

from config import settings
from embedder import Embedder

logger = logging.getLogger(__name__)


class VectorStore:
    """ChromaDB 向量存储封装"""

    def __init__(self, embedder: Embedder):
        self.embedder = embedder
        self._client: Optional[chromadb.PersistentClient] = None
        self._textbook_collection = None
        self._question_collection = None

    def _get_client(self) -> chromadb.PersistentClient:
        if self._client is None:
            self._client = chromadb.PersistentClient(
                path=settings.CHROMA_DB_PATH,
                settings=ChromaSettings(anonymized_telemetry=False),
            )
            logger.info("ChromaDB 已连接，持久化路径: %s", settings.CHROMA_DB_PATH)
        return self._client

    def _get_collection(self, name: str):
        """获取或创建 collection"""
        client = self._get_client()
        try:
            return client.get_collection(name)
        except ValueError:
            return client.create_collection(
                name=name,
                metadata={"hnsw:space": "cosine"},
            )

    @property
    def textbook_collection(self):
        """教材知识点 collection"""
        if self._textbook_collection is None:
            self._textbook_collection = self._get_collection("textbook")
        return self._textbook_collection

    @property
    def question_collection(self):
        """题库 collection"""
        if self._question_collection is None:
            self._question_collection = self._get_collection("questions")
        return self._question_collection

    # ─── 写入 ───────────────────────────────────────────

    def add_textbook_chunks(
        self,
        ids: list[str],
        texts: list[str],
        metadatas: list[dict],
    ):
        """批量添加教材知识点"""
        if not texts:
            return
        embeddings = self.embedder.encode_batch(texts)
        self.textbook_collection.add(
            ids=ids,
            embeddings=embeddings,
            documents=texts,
            metadatas=metadatas,
        )
        logger.info("已添加 %d 条教材知识点到向量库", len(texts))

    def add_questions(
        self,
        ids: list[str],
        texts: list[str],
        metadatas: list[dict],
    ):
        """批量添加题目"""
        if not texts:
            return
        embeddings = self.embedder.encode_batch(texts)
        self.question_collection.add(
            ids=ids,
            embeddings=embeddings,
            documents=texts,
            metadatas=metadatas,
        )
        logger.info("已添加 %d 道题目到向量库", len(texts))

    # ─── 检索 ───────────────────────────────────────────

    def search_textbook(
        self,
        query: str,
        top_k: int = 5,
        subject_filter: Optional[str] = None,
    ) -> list[dict]:
        """检索教材知识点"""
        query_vec = self.embedder.encode(query)

        where = None
        if subject_filter:
            where = {"subject": subject_filter}

        results = self.textbook_collection.query(
            query_embeddings=[query_vec],
            n_results=top_k,
            where=where,
        )

        return self._format_results(results)

    def search_questions(
        self,
        query: str,
        top_k: int = 5,
        subject_filter: Optional[str] = None,
    ) -> list[dict]:
        """检索相似题目"""
        query_vec = self.embedder.encode(query)

        where = None
        if subject_filter:
            where = {"subject": subject_filter}

        results = self.question_collection.query(
            query_embeddings=[query_vec],
            n_results=top_k,
            where=where,
        )

        return self._format_results(results)

    def hybrid_search(
        self,
        query: str,
        top_k: int = 5,
        subject_filter: Optional[str] = None,
    ) -> list[dict]:
        """
        混合检索：同时搜索教材 + 题库，按分数合并排序

        这是核心检索方法：
          1. 分别搜索 textbook 和 questions 两个 collection
          2. 合并结果按相似度降序排列
          3. 取 Top-K 作为最终上下文
        """
        textbook_results = self.search_textbook(query, top_k, subject_filter)
        question_results = self.search_questions(query, top_k, subject_filter)

        merged = textbook_results + question_results
        merged.sort(key=lambda x: x["relevance"], reverse=True)
        return merged[:top_k]

    # ─── 工具 ───────────────────────────────────────────

    def _format_results(self, raw) -> list[dict]:
        """将 ChromaDB 的原始输出格式化为统一格式"""
        items = []
        if not raw["ids"] or not raw["ids"][0]:
            return items

        for i in range(len(raw["ids"][0])):
            items.append({
                "id": raw["ids"][0][i],
                "title": raw["metadatas"][0][i].get("title", ""),
                "content": raw["documents"][0][i],
                "relevance": 1.0 - (raw["distances"][0][i] if raw.get("distances") else 0),
                "source_type": raw["metadatas"][0][i].get("source_type", ""),
                "subject": raw["metadatas"][0][i].get("subject", ""),
                "chapter": raw["metadatas"][0][i].get("chapter", ""),
                "metadata": raw["metadatas"][0][i],
            })
        return items

    def count(self) -> dict:
        """获取各 collection 的文档数量"""
        return {
            "textbook": self.textbook_collection.count(),
            "questions": self.question_collection.count(),
        }

    def reset(self):
        """清空所有数据（重新初始化时使用）"""
        client = self._get_client()
        try:
            client.delete_collection("textbook")
        except ValueError:
            pass
        try:
            client.delete_collection("questions")
        except ValueError:
            pass
        self._textbook_collection = None
        self._question_collection = None
        logger.info("向量库已清空")
