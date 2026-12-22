"""登录失败锁定语义测试 — 验证锁定只统计真实失败、成功登录清零计数。

背景（bug fix）：旧实现用 RateLimiter.check() 做锁定检查，check() 在放行时
也会写入时间戳，导致：成功登录也被计数（10 分钟内 5 次成功登录即锁定正常用户）、
每次失败净 +2（实际 3 次失败即触发设计值为 5 次的锁定）。

运行: cd backend_main && python -m pytest tests/test_auth_lockout.py -v
"""
import pytest
from fastapi.testclient import TestClient

from main import app
from models import User, SessionLocal, init_db
from routers.auth import _rate_limiter, _login_fail_limiter

_PASSWORD = "Abcd1234"


@pytest.fixture
def client():
    init_db()
    # 清理本测试文件可能残留的历史用户（共享 SQLite，重复运行时已注册用户会 400）
    db = SessionLocal()
    try:
        for uname in ("ok_user", "lock_user", "reset_user"):
            db.query(User).filter(User.username == uname).delete()
        db.commit()
    finally:
        db.close()
    with TestClient(app) as c:
        yield c


@pytest.fixture(autouse=True)
def reset_limiters():
    """每个测试前后重置限流器，避免跨测试/跨用例计数串扰。

    限流器已迁移到 DB 存储，先确保 rate_limits 表存在（init_db 幂等）。
    """
    init_db()
    _rate_limiter.reset()
    _login_fail_limiter.reset()
    yield
    _rate_limiter.reset()
    _login_fail_limiter.reset()


def _register(client: TestClient, username: str):
    resp = client.post(
        "/api/auth/register",
        json={"username": username, "password": _PASSWORD},
    )
    assert resp.status_code == 200, resp.text


def _login(client: TestClient, username: str, password: str):
    # login 使用账号+IP 双键限流（5/min），测试内多次登录需重置避免干扰
    _rate_limiter.reset()
    return client.post("/api/auth/login", json={"username": username, "password": password})


def test_login_success_does_not_count_toward_lockout(client):
    """修复点：成功登录不应累计失败计数——10 分钟内 6 次成功登录不应被锁。"""
    _register(client, "ok_user")

    for i in range(6):
        resp = _login(client, "ok_user", _PASSWORD)
        assert resp.status_code == 200, f"attempt {i + 1} got {resp.status_code}: {resp.text}"


def test_lockout_after_five_real_failures(client):
    """恰好 5 次真实失败后第 6 次被锁定（设计语义，修复前实际 3 次即锁）。"""
    _register(client, "lock_user")

    for _ in range(5):
        resp = _login(client, "lock_user", "wrong-password")
        assert resp.status_code == 401

    # 第 6 次：即使携带正确密码也应被 429 锁定
    resp = _login(client, "lock_user", _PASSWORD)
    assert resp.status_code == 429


def test_success_resets_failure_counter(client):
    """修复点：成功登录清零失败计数。"""
    _register(client, "reset_user")

    # 4 次失败（未达锁定阈值）
    for _ in range(4):
        resp = _login(client, "reset_user", "wrong-password")
        assert resp.status_code == 401

    # 成功登录 → 计数清零
    resp = _login(client, "reset_user", _PASSWORD)
    assert resp.status_code == 200

    # 再 4 次失败：仍应放行（401），若计数未清零则此处会 429
    for _ in range(4):
        resp = _login(client, "reset_user", "wrong-password")
        assert resp.status_code == 401

    # 第 5 次失败（清零后的第 5 条记录）仍放行
    resp = _login(client, "reset_user", "wrong-password")
    assert resp.status_code == 401


def test_ip_rate_limit_enforced(client):
    """账号+IP 双键限流生效：同 IP 同用户名第 6 次 429；同 IP 不同用户名不受影响。

    bug fix：限流迁移 SQLite 时 DBRateLimiter.check 曾只读不写，
    auth_ip scope 无任何 record_hit 调用 → count 恒为 0 → 认证限流完全失效。
    校园 NAT 场景改为账号+IP 双键：不同学生各自分桶，单账号爆破由账号锁定承担。
    """
    _rate_limiter.reset()
    _login_fail_limiter.reset()
    try:
        # 同 IP + 同用户名：前 5 次失败放行（401），第 6 次触发账号+IP 限流 429
        for i in range(5):
            resp = client.post(
                "/api/auth/login",
                json={"username": "nat_limit_user", "password": "Wrong123"},
            )
            assert resp.status_code == 401, f"attempt {i + 1}: {resp.text}"

        resp = client.post(
            "/api/auth/login",
            json={"username": "nat_limit_user", "password": "Wrong123"},
        )
        assert resp.status_code == 429
        assert resp.json()["detail"] == "请求过于频繁，请稍后再试"

        # 同出口 IP 的另一用户名（校园 NAT 其他学生）不共享限流桶，仍可正常尝试
        other = client.post(
            "/api/auth/login",
            json={"username": "nat_other_user", "password": "Wrong123"},
        )
        assert other.status_code == 401, other.text
    finally:
        _rate_limiter.reset()
        _login_fail_limiter.reset()
