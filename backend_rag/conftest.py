import sys
import os
from unittest.mock import MagicMock

# zhipuai SDK 在当前测试环境无法安装（沙箱限制 pip install 写入 site-packages）。
# main.py 经 embedding_service / llm_service 间接 import zhipuai，
# 这里在 main 被加载前注入 mock，使 ExplainRequest 等纯模型可在隔离环境下测试。
# 仅当真实模块缺失时才注入，不影响已安装真实依赖的环境。
if "zhipuai" not in sys.modules:
    sys.modules["zhipuai"] = MagicMock()

# 测试环境强制 zhipu 后端：lifespan 新增的 embedding 启动预热（_warmup_embedding）
# 只预热 local 后端，若沿用默认 local，TestClient 测试会在 CI 触发 95MB 模型下载。
# setdefault 在 config.load_dotenv() 之前执行，优先于 .env 中的同名配置。
os.environ.setdefault("EMBEDDING_BACKEND", "zhipu")
# zhipu 后端构造 EmbeddingService 需要 API key（占位值，测试不会真实调用：
# 已安装真实 SDK 的环境构造 client 不发请求，未安装的环境 zhipuai 是 mock）
os.environ.setdefault("ZHIPU_API_KEY", "test-placeholder-key")
