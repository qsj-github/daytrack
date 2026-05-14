"""
Embedding 模块 — BGE-M3 本地向量化

为什么选 BGE-M3：
  ┌───────────────────────────────────────────────────┐
  │  ● BAAI 出品，中文语义理解效果领先                 │
  │  ● 支持 8192 token 长度，教材长文本也能处理        │
  │  ● 输出 1024 维向量（BGE 系列标准维度）            │
  │  ● 完全本地运行，数据不出机器                      │
  │  ● 开源免费，MIT 协议                              │
  └───────────────────────────────────────────────────┘

替代方案：
  - text2vec-base-chinese（更轻量，但召回率略低）
  - m3e-base（训练数据包含考研语料）
  - gte-Qwen2（通义出品，英文更强）

用法：
  embedder = Embedder()
  vector = embedder.encode("操作系统的进程管理")
"""

from __future__ import annotations
import logging
import numpy as np
from typing import Optional

logger = logging.getLogger(__name__)


class Embedder:
    """
    BGE-M3 Embedding 封装

    单例模式：全局只加载一次模型（~2.2GB 显存/内存）
    """

    _instance: Optional[Embedder] = None
    _model = None

    def __new__(cls, model_name: str = "BAAI/bge-m3"):
        if cls._instance is None:
            cls._instance = super().__new__(cls)
            cls._instance._model_name = model_name
            cls._instance._loaded = False
        return cls._instance

    def load(self):
        """加载 BGE-M3 模型（首次调用时自动下载）"""
        if self._loaded:
            return
        logger.info("正在加载 Embedding 模型: %s ...", self._model_name)
        from sentence_transformers import SentenceTransformer
        self._model = SentenceTransformer(
            self._model_name,
            # 使用 CPU 或自动检测设备
            device="cpu",
        )
        self._loaded = True
        logger.info("Embedding 模型加载完成，输出维度: %d", self.dimension)
        logger.info("  如果首次运行，模型会下载到 ~/.cache/huggingface/ 目录")

    @property
    def dimension(self) -> int:
        return self._model.get_sentence_embedding_dimension() if self._model else 1024

    @property
    def is_loaded(self) -> bool:
        return self._loaded

    def encode(self, text: str) -> list[float]:
        """
        将文本转为向量

        处理逻辑：
          1. BGE 模型需添加 instruction prefix 提升检索效果
          2. 返回 Python list[float] 便于序列化
        """
        if not self._loaded:
            self.load()

        # BGE 检索场景推荐的前缀
        instruction = "为这个句子生成表示以用于检索相关文章："
        full_text = instruction + text

        embedding = self._model.encode(full_text, normalize_embeddings=True)
        return embedding.tolist()

    def encode_batch(self, texts: list[str]) -> list[list[float]]:
        """批量编码（带进度条）"""
        if not self._loaded:
            self.load()

        prefixed = [f"为这个句子生成表示以用于检索相关文章：{t}" for t in texts]
        embeddings = self._model.encode(
            prefixed,
            normalize_embeddings=True,
            show_progress_bar=True,
            batch_size=32,
        )
        return [emb.tolist() for emb in embeddings]

    def cosine_similarity(self, a: list[float], b: list[float]) -> float:
        """计算两个向量的余弦相似度"""
        arr_a = np.array(a, dtype=np.float32)
        arr_b = np.array(b, dtype=np.float32)
        dot = float(np.dot(arr_a, arr_b))
        norm = float(np.linalg.norm(arr_a) * np.linalg.norm(arr_b))
        return dot / norm if norm > 0 else 0.0
