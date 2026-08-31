"""注册接口并发同名测试 — 验证 IntegrityError 兜底返回 400 而非 500。

运行: cd backend_main && python -m pytest tests/test_register_dup.py -v
"""
import threading
import uuid

import pytest
from fastapi.testclient import TestClient

from main import app
from models import init_db, User, SessionLocal


@pytest.fixture
def client():
    init_db()
    with TestClient(app) as c:
        yield c


def _reset_ip_limiter():
    """重置 IP 限流（注册共享 5/min IP 限额，测试多次注册需清零）。"""
    from routers.auth import _rate_limiter
    _rate_limiter.reset()


def test_duplicate_register_returns_400(client):
    """已存在用户名再次注册 → 400（先查路径）。"""
    _reset_ip_limiter()
    username = f"dup_{uuid.uuid4().hex[:8]}"
    r1 = client.post("/api/auth/register", json={"username": username, "password": "Abcd1234"})
    assert r1.status_code == 200
    _reset_ip_limiter()
    r2 = client.post("/api/auth/register", json={"username": username, "password": "Abcd1234"})
    assert r2.status_code == 400
    assert r2.json()["detail"] == "用户名已存在"


def test_concurrent_same_username_never_500(client):
    """真实并发同名注册：一个 200、其余 400，绝不应出现 500。

    绕过 HTTP 层直接并发调用路由函数：TestClient 的请求在同进程内串行化，
    无法可靠触发"先查后插"竞态；直接在服务层并发调用 register 逻辑
    等价于两个 worker 同时处理注册请求。
    """
    username = f"conc_{uuid.uuid4().hex[:8]}"
    _reset_ip_limiter()

    from routers.auth import RegisterRequest
    from routers.auth import register
    from models import get_db
    # Cookie 会话迁移后 register 需要真实 Response 对象签发 HttpOnly Cookie
    from fastapi import Response as FastAPIResponse

    class _FakeRequest:
        class client:
            host = "127.0.0.1"

    results = []
    barrier = threading.Barrier(2)

    def _register():
        barrier.wait()  # 两线程同时通过先查阶段，最大化竞态窗口
        db_gen = get_db()
        db = next(db_gen)
        try:
            try:
                register(
                    RegisterRequest(username=username, password="Abcd1234"),
                    _FakeRequest(),
                    FastAPIResponse(),
                    db,
                )
                results.append(("ok", 200))
            except Exception as e:
                # HTTPException 携带状态码；IntegrityError 未捕获则表现为 500 路径
                status = getattr(e, "status_code", 500)
                results.append(("err", status, type(e).__name__))
        finally:
            try:
                next(db_gen, None)
            except StopIteration:
                pass

    t1 = threading.Thread(target=_register)
    t2 = threading.Thread(target=_register)
    t1.start()
    t2.start()
    t1.join()
    t2.join()

    statuses = [r[1] for r in results]
    # 并发结果：一个成功(200)，另一个因唯一约束返回 400；绝无 500
    assert 200 in statuses, f"unexpected: {results}"
    for s in statuses:
        assert s != 500, f"register returned 500: {results}"
    assert all(s in (200, 400) for s in statuses), f"unexpected statuses: {results}"

    # DB 中同名用户仅 1 条
    db = SessionLocal()
    try:
        count = db.query(User).filter(User.username == username).count()
        assert count == 1
    finally:
        db.close()
