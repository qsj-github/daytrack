import os

# 测试环境强制走在线 embedding 后端：lifespan 新增的 embedding 启动预热（_warmup_embedding）
# 只预热 local 后端，若沿用默认 local，TestClient 测试会在 CI 触发 95MB 模型下载。
# setdefault 在 config.load_dotenv() 之前执行，优先于 .env 中的同名配置。
os.environ.setdefault("EMBEDDING_BACKEND", "zhipu")
# 在线 embedding 需要 API key（占位值，测试不会真实调用）。
# ZHIPU_API_KEY 现为 LLM_API_KEY 的兼容回退源（见 config.py），测试依赖它提供占位 key。
os.environ.setdefault("ZHIPU_API_KEY", "test-placeholder-key")
