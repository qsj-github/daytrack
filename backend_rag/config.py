import os
from dotenv import load_dotenv

load_dotenv()

ZHIPU_API_KEY: str = os.getenv("ZHIPU_API_KEY", "")
CHROMA_PERSIST_DIR: str = os.getenv("CHROMA_PERSIST_DIR", "./data")
SERVER_PORT: int = int(os.getenv("SERVER_PORT", "8000"))
EMBEDDING_MODEL: str = os.getenv("EMBEDDING_MODEL", "embedding-2")
MAX_INPUT_LENGTH: int = int(os.getenv("MAX_INPUT_LENGTH", "1000"))
RATE_LIMIT_PER_SECOND: int = int(os.getenv("RATE_LIMIT_PER_SECOND", "10"))
