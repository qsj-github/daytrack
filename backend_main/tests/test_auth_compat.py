"""依赖迁移兼容性测试 — python-jose→PyJWT / passlib→bcrypt 直连。

钉住迁移前旧库（python-jose 3.3.0 / passlib 1.7.4）生成的真实产物，保证依赖替换后：
- 旧会话的 HS256 access token 仍可解码（签名校验/claims 解析不漂移）
- 既有用户的 $2b$12$ bcrypt 密码哈希仍可登录（哈希格式与轮次不漂移）
- passlib 对 >72 字节密码的静默截断语义保持一致（老用户长密码不因迁移而失效）

夹具均为迁移前用旧栈实际生成的产物，硬编码于此。
运行: cd backend_main && python -m pytest tests/test_auth_compat.py -v
"""
from datetime import timedelta

import jwt
import pytest
from fastapi.testclient import TestClient

from auth import ACCESS_COOKIE, create_access_token, hash_password, verify_password
from main import app

# conftest.py 中固定的测试 SECRET_KEY
_SECRET = "test-secret-key-for-scoring-tests"

# python-jose 3.3.0 迁移前签发的真实 token（payload: sub="424242", type=access, exp=2099）
_LEGACY_JOSE_TOKEN = (
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9."
    "eyJzdWIiOiI0MjQyNDIiLCJ0eXBlIjoiYWNjZXNzIiwiZXhwIjo0MDcwOTA4ODAwfQ."
    "fvHrAEnvieQK8bOSlI0ulHNEyG-4ap6oqydac77C0uM"
)

# passlib 1.7.4 迁移前生成的真实 bcrypt 哈希（$2b$12$，12 轮为 passlib 默认）
_LEGACY_PASSLIB_HASH = "$2b$12$jT2MIQ2XqcRUGY10OGBi3OIO2K902t7rhw3uZpu05om2ZV/qmDBwm"
# passlib 对 100 字节密码（'x'*100）静默截断到 72 字节后生成的哈希
_LEGACY_PASSLIB_HASH_72_TRUNCATED = "$2b$12$EFtHf8w2x9UElkGVi6uz2OlqPPzNU8yeVahU2nzQj3/uIqKAVjqbq"


def test_legacy_jose_signed_token_decodes_under_pyjwt():
    """python-jose 签发的旧 token 在 PyJWT 下签名校验与 claims 解析一致。"""
    payload = jwt.decode(_LEGACY_JOSE_TOKEN, _SECRET, algorithms=["HS256"])
    assert payload["sub"] == "424242"
    assert payload["type"] == "access"


def test_create_access_token_roundtrip_matches_legacy_format():
    """新签发 token 可解码，且 header 与旧库产物同为 HS256 JWT（兼容 Cookie 会话）。"""
    from auth import ALGORITHM

    token = create_access_token({"sub": "424242", "type": "access"})
    header = jwt.get_unverified_header(token)
    assert header["alg"] == ALGORITHM
    payload = jwt.decode(token, _SECRET, algorithms=["HS256"])
    assert payload["sub"] == "424242"


def test_tampered_token_rejected_401():
    """签名被篡改 → 401（覆盖 PyJWT 异常类型映射，替代原 JWTError）。"""
    with TestClient(app) as client:
        client.post(
            "/api/auth/register", json={"username": "tamper_user", "password": "Abcd1234"}
        )
        client.post("/api/auth/login", json={"username": "tamper_user", "password": "Abcd1234"})
        token = client.cookies.get(ACCESS_COOKIE)
        assert token
        # 篡改签名段最后一个字符
        tampered = token[:-1] + ("A" if token[-1] != "A" else "B")
        # 先清空 Cookie jar，避免同时携带原有效 Cookie 与篡改 Cookie；
        # 同名 Cookie 重复时服务端取最后一个值，而 jar 遍历顺序在 Python 3.10/3.11 不同
        client.cookies.clear()
        client.cookies.set(ACCESS_COOKIE, tampered)
        assert client.get("/api/auth/me").status_code == 401


def test_expired_token_rejected_401():
    """过期 token → 401（PyJWT 默认校验 exp）。"""
    expired = create_access_token({"sub": "424242"}, expires_delta=timedelta(seconds=-10))
    with TestClient(app) as client:
        client.cookies.set(ACCESS_COOKIE, expired)
        assert client.get("/api/auth/me").status_code == 401


def test_legacy_passlib_hash_verifies():
    """既有用户（passlib 生成的 $2b$12$ 哈希）迁移后仍可验证登录。"""
    assert verify_password("Abcd1234", _LEGACY_PASSLIB_HASH) is True
    assert verify_password("wrong-password", _LEGACY_PASSLIB_HASH) is False


def test_hash_output_format_preserved():
    """新哈希仍为 $2b$12$ 格式（bcrypt 默认 12 轮，与 passlib 默认一致）。"""
    hashed = hash_password("Abcd1234")
    assert hashed.startswith("$2b$12$")


def test_long_password_72_byte_truncation_compat():
    """>72 字节密码：不抛错，且与 passlib 静默截断语义互通。"""
    long_password = "x" * 100
    # passlib 旧哈希（截断存储）在新实现下可验证
    assert verify_password(long_password, _LEGACY_PASSLIB_HASH_72_TRUNCATED) is True
    # 新哈希自洽往返
    assert verify_password(long_password, hash_password(long_password)) is True
