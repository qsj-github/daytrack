"""本地 embedding（bge-small-zh-v1.5 via fastembed/ONNX）——零 API 成本。

- 首次运行自动从 HuggingFace（可用 HF_ENDPOINT 指向 hf-mirror 加速国内下载）拉取模型并缓存到本机
- 仅依赖 onnxruntime（fastembed 内置），不引入 torch，适配小内存服务器（session 约 150-300MB）
- bge 系模型需归一化后算余弦相似，fastembed 默认已做 normalize
- embed 调用加锁串行执行（单条 CPU <50ms，to_thread 已隔离事件循环）
"""
import logging
import threading
from typing import List, Optional

logger = logging.getLogger("daytrack.rag.local_embedding")


class LocalEmbedding:
    def __init__(self, model_name: Optional[str] = None):
        from config import LOCAL_EMBEDDING_MODEL

        self.model_name = model_name or LOCAL_EMBEDDING_MODEL
        self._lock = threading.Lock()
        self._model = None

    def _ensure_model(self) -> None:
        if self._model is not None:
            return
        with self._lock:
            if self._model is not None:
                return
            from fastembed import TextEmbedding

            # 首次加载自动下载 tokenizer + onnx 模型（约 95MB）；下载失败抛异常由上层回退智谱
            self._model = TextEmbedding(self.model_name)
            logger.info("本地 embedding 模型加载完成: %s (512 维)", self.model_name)

    def embed(self, texts: List[str]) -> List[List[float]]:
        if not texts:
            return []
        self._ensure_model()
        # 串行推理：FastEmbed 非线程安全，多请求由 to_thread 排队
        with self._lock:
            return [list(map(float, v)) for v in self._model.embed(texts.copy())]