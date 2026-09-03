import os
from dotenv import load_dotenv

# 关闭 chromadb 遥测上报（小型服务器减少无谓网络请求与告警日志）
os.environ.setdefault("ANONYMIZED_TELEMETRY", "False")

load_dotenv()

ZHIPU_API_KEY: str = os.getenv("ZHIPU_API_KEY", "")
# embedding 后端：local（fastembed/bge，零成本，默认）| zhipu（在线 API）
EMBEDDING_BACKEND: str = os.getenv("EMBEDDING_BACKEND", "local").lower()
LOCAL_EMBEDDING_MODEL: str = os.getenv("LOCAL_EMBEDDING_MODEL", "BAAI/bge-small-zh-v1.5")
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
