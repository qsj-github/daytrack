"""Shared test configuration — 必须在收集任何测试模块前设置环境变量。

test_llm_scorer.py 会间接 import config.py，若不在此预先设置，
config.py 将使用默认空值（如 LLM_API_KEY=""），导致 test_scoring_api.py
的短答案短路测试因 ScoringParseError("LLM_API_KEY 未配置") 而失败。
"""
import os

os.environ.setdefault("ADMIN_PASSWORD", "test-admin-password-123")
os.environ.setdefault("SECRET_KEY", "test-secret-key-for-scoring-tests")
os.environ.setdefault("LLM_API_KEY", "test-key-placeholder")
