"""
配置管理模块

加载方式（优先级从高到低）：
  1. 环境变量（docker/prod）
  2. .env 文件（本地开发）
  3. 默认值

用法：
  from config import settings
  print(settings.DEEPSEEK_API_KEY)
"""

import os
from pathlib import Path
from dataclasses import dataclass, field
from typing import Optional


def _load_dotenv():
    """读取 .env 文件（如果存在）"""
    env_path = Path(__file__).parent / ".env"
    if not env_path.exists():
        return
    with open(env_path, encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, _, value = line.partition("=")
            os.environ.setdefault(key.strip(), value.strip())


_load_dotenv()


@dataclass
class Settings:
    SERVICE_PORT: int = 8765

    CHROMA_DB_PATH: str = "./chroma_db"

    EMBEDDING_MODEL: str = "BAAI/bge-m3"

    LLM_PROVIDER: str = "deepseek"

    DEEPSEEK_API_KEY: Optional[str] = None
    DEEPSEEK_BASE_URL: str = "https://api.deepseek.com"
    DEEPSEEK_MODEL: str = "deepseek-chat"

    QWEN_API_KEY: Optional[str] = None
    QWEN_BASE_URL: str = "https://dashscope.aliyuncs.com/compatible-mode/v1"
    QWEN_MODEL: str = "qwen-turbo"

    RETRIEVAL_TOP_K: int = 5

    # 数据源路径（相对于项目根目录）
    DAYTRACK_SRC: str = ""

    def __post_init__(self):
        for key in self.__dataclass_fields__:
            env_val = os.environ.get(key)
            if env_val is not None:
                field_type = self.__dataclass_fields__[key].type
                if field_type == int:
                    try:
                        setattr(self, key, int(env_val))
                    except ValueError:
                        pass
                elif field_type == bool:
                    setattr(self, key, env_val.lower() in ("1", "true", "yes"))
                else:
                    setattr(self, key, env_val)

        if not self.DAYTRACK_SRC:
            self.DAYTRACK_SRC = str(Path(__file__).parent.parent / "src")


settings = Settings()
