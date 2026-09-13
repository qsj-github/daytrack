import os
from dotenv import load_dotenv

# 关闭 chromadb 遥测上报（小型服务器减少无谓网络请求与告警日志）
os.environ.setdefault("ANONYMIZED_TELEMETRY", "False")

load_dotenv()

# 兼容回退：旧的智谱专用 key（现已被通用 LLM_API_KEY 替代；留空即可忽略）
ZHIPU_API_KEY: str = os.getenv("ZHIPU_API_KEY", "")
# embedding 后端：local（fastembed/bge，零成本，默认）| online（OpenAI 兼容在线 API）
EMBEDDING_BACKEND: str = os.getenv("EMBEDDING_BACKEND", "local").lower()
LOCAL_EMBEDDING_MODEL: str = os.getenv("LOCAL_EMBEDDING_MODEL", "BAAI/bge-small-zh-v1.5")
CHROMA_PERSIST_DIR: str = os.getenv("CHROMA_PERSIST_DIR", "./data")
SERVER_PORT: int = int(os.getenv("SERVER_PORT", "8000"))
MAX_INPUT_LENGTH: int = int(os.getenv("MAX_INPUT_LENGTH", "1000"))
RATE_LIMIT_PER_SECOND: int = int(os.getenv("RATE_LIMIT_PER_SECOND", "10"))
RAG_API_KEY: str = os.getenv("RAG_API_KEY", "")

# === LLM / Embedding 客户端（标准 OpenAI 兼容 HTTP，chat + embeddings）===
# 默认火山方舟（豆包）。可换任意 OpenAI 兼容厂商：
#   豆包：https://ark.cn-beijing.volces.com/api/v3
#   Kimi：https://api.moonshot.cn/v1
#   硅基流动：https://api.siliconflow.cn/v1
LLM_BASE_URL: str = os.getenv("LLM_BASE_URL", "https://ark.cn-beijing.volces.com/api/v3").rstrip("/")
LLM_API_KEY: str = os.getenv("LLM_API_KEY") or os.getenv("ZHIPU_API_KEY", "")
LLM_MODEL: str = os.getenv("LLM_MODEL", "doubao-seed-1-6-lite-251015")
# 在线 embedding 默认复用 LLM 端点；如需独立厂商（如仍用智谱 embedding）可单独配置
EMBEDDING_BASE_URL: str = os.getenv("EMBEDDING_BASE_URL", LLM_BASE_URL).rstrip("/")
EMBEDDING_API_KEY: str = os.getenv("EMBEDDING_API_KEY") or LLM_API_KEY
# embedding 模型名（默认保留智谱专用 embedding-2，本地/在线均可按厂商自行替换）
EMBEDDING_MODEL: str = os.getenv("EMBEDDING_MODEL", "embedding-2")

# 检索质量提升配置
ENABLE_QUERY_REWRITING: bool = os.getenv("ENABLE_QUERY_REWRITING", "true") == "true"
ENABLE_RERANKING: bool = os.getenv("ENABLE_RERANKING", "true") == "true"
JINA_API_KEY: str = os.getenv("JINA_API_KEY", "")
RERANK_TOP_K: int = int(os.getenv("RERANK_TOP_K", "20"))  # 检索多少条做重排
RERANK_TOP_N: int = int(os.getenv("RERANK_TOP_N", "5"))   # 重排后返回多少条
