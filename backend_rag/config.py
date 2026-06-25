import os
from dotenv import load_dotenv

load_dotenv()

ZHIPU_API_KEY: str = os.getenv("ZHIPU_API_KEY", "")
CHROMA_PERSIST_DIR: str = os.getenv("CHROMA_PERSIST_DIR", "./data")
SERVER_PORT: int = int(os.getenv("SERVER_PORT", "8000"))
EMBEDDING_MODEL: str = os.getenv("EMBEDDING_MODEL", "embedding-2")
MAX_INPUT_LENGTH: int = int(os.getenv("MAX_INPUT_LENGTH", "1000"))
RATE_LIMIT_PER_SECOND: int = int(os.getenv("RATE_LIMIT_PER_SECOND", "10"))
RAG_API_KEY: str = os.getenv("RAG_API_KEY", "")

# LLM 配置
LLM_MODEL: str = os.getenv("LLM_MODEL", "glm-4-flash")

# 检索质量提升配置
ENABLE_QUERY_REWRITING: bool = os.getenv("ENABLE_QUERY_REWRITING", "true") == "true"
ENABLE_RERANKING: bool = os.getenv("ENABLE_RERANKING", "true") == "true"
JINA_API_KEY: str = os.getenv("JINA_API_KEY", "")
RERANK_TOP_K: int = int(os.getenv("RERANK_TOP_K", "20"))  # 检索多少条做重排
RERANK_TOP_N: int = int(os.getenv("RERANK_TOP_N", "5"))   # 重排后返回多少条
