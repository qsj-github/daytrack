"""verify_api_key 鉴权函数测试 — 验证非 ASCII Bearer 头不会打挂鉴权。

背景（bug fix）：旧实现 hmac.compare_digest(str, str) 遇到非 ASCII str 会抛
TypeError，导致未经认证的请求（如 Bearer é）把鉴权函数打成 500 而非 401。

运行: cd backend_rag && python -m pytest tests/test_verify_api_key.py -v
"""
import asyncio
from unittest.mock import MagicMock

import pytest
from fastapi import HTTPException

import main


def _make_credentials(token: str):
    creds = MagicMock()
    creds.credentials = token
    return creds


def test_non_ascii_bearer_token_returns_401_not_500(monkeypatch):
    monkeypatch.setattr(main, "RAG_API_KEY", "secret")
    creds = _make_credentials("é")  # 非 ASCII Bearer 头

    with pytest.raises(HTTPException) as exc_info:
        asyncio.run(main.verify_api_key(creds))

    assert exc_info.value.status_code == 401


def test_wrong_ascii_key_returns_401(monkeypatch):
    monkeypatch.setattr(main, "RAG_API_KEY", "secret")

    with pytest.raises(HTTPException) as exc_info:
        asyncio.run(main.verify_api_key(_make_credentials("wrong")))

    assert exc_info.value.status_code == 401


def test_correct_key_passes(monkeypatch):
    monkeypatch.setattr(main, "RAG_API_KEY", "secret")

    result = asyncio.run(main.verify_api_key(_make_credentials("secret")))
    assert result is None


def test_missing_credentials_returns_401(monkeypatch):
    monkeypatch.setattr(main, "RAG_API_KEY", "secret")

    with pytest.raises(HTTPException) as exc_info:
        asyncio.run(main.verify_api_key(None))

    assert exc_info.value.status_code == 401
