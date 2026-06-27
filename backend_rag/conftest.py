import sys
from unittest.mock import MagicMock

# zhipuai SDK 在当前测试环境无法安装（沙箱限制 pip install 写入 site-packages）。
# main.py 经 embedding_service / llm_service 间接 import zhipuai，
# 这里在 main 被加载前注入 mock，使 ExplainRequest 等纯模型可在隔离环境下测试。
# 仅当真实模块缺失时才注入，不影响已安装真实依赖的环境。
if "zhipuai" not in sys.modules:
    sys.modules["zhipuai"] = MagicMock()
