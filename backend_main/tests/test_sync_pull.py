"""下行拉取链路测试 — GET /api/sync/practice 游标增量翻页语义。

覆盖：空结果、游标翻页、after_id 过滤、鉴权、用户隔离、
下行限流独立于上行（sync_pull 与 sync_user scope 互不挤占）。

运行: cd backend_main && python -m pytest tests/test_sync_pull.py -v
"""
import uuid

import pytest
from fastapi.testclient import TestClient

from main import app
from models import init_db, User, SessionLocal
from auth import create_access_token
from routers.sync import _pull_limiter

NOW_MS = 1_700_000_000_000


def _unique_login():
    """为每次测试创建独立用户，避免共享 DB 上跨运行残留导致隔离失败。"""
    username = f"syncpull_{uuid.uuid4().hex[:8]}"
    db = SessionLocal()
    try:
        u = User(username=username, password_hash="x", is_active=True)
        db.add(u)
        db.commit()
        db.refresh(u)
        token = create_access_token({"sub": str(u.id)})
        return token, u.id
    finally:
        db.close()


@pytest.fixture
def client():
    init_db()
    _pull_limiter.reset()
    with TestClient(app) as c:
        yield c
    _pull_limiter.reset()


def _upload(client, headers, n, offset=0):
    """上传 n 条记录（分批 ≤100），返回响应列表。"""
    responses = []
    while n > 0:
        batch = min(n, 100)
        payload = {"records": [
            {
                "question_id": f"q{offset + i}", "subject": "408",
                "is_correct": i % 2 == 0, "answered_at": NOW_MS + offset + i,
                "client_id": f"c-{uuid.uuid4().hex[:12]}-{offset + i}",
                "data": {"userAnswer": "A", "correctAnswer": "B"},
            }
            for i in range(batch)
        ]}
        r = client.post("/api/sync/practice", json=payload, headers=headers)
        assert r.status_code == 200, r.text
        responses.append(r)
        n -= batch
        offset += batch
    return responses


def test_pull_empty(client):
    """无记录时返回空页，游标原样回传。"""
    token, _ = _unique_login()
    headers = {"Authorization": f"Bearer {token}"}
    r = client.get("/api/sync/practice", headers=headers)
    assert r.status_code == 200
    body = r.json()
    assert body["records"] == []
    assert body["has_more"] is False
    assert body["last_id"] == 0


def test_pull_pagination_cursor(client):
    """250 条记录按 limit=100 翻 3 页拉尽，id 单调递增、has_more 语义正确。"""
    token, _ = _unique_login()
    headers = {"Authorization": f"Bearer {token}"}
    _upload(client, headers, 250)

    collected, after_id, pages = [], 0, 0
    while True:
        r = client.get(f"/api/sync/practice?after_id={after_id}&limit=100", headers=headers)
        assert r.status_code == 200, r.text
        body = r.json()
        pages += 1
        collected.extend(body["records"])
        if not body["has_more"]:
            break
        assert body["last_id"] > after_id
        after_id = body["last_id"]
        assert pages <= 3  # 防御：游标失效会导致死循环

    assert pages == 3
    assert len(collected) == 250
    ids = [rec["id"] for rec in collected]
    assert ids == sorted(ids)
    assert len(set(ids)) == 250
    # 线格式字段完整性
    rec = collected[0]
    assert rec["client_id"] and rec["question_id"] and isinstance(rec["is_correct"], bool)
    assert isinstance(rec["answered_at"], int)
    assert rec["data"] == {"userAnswer": "A", "correctAnswer": "B"}


def test_pull_after_id_filter(client):
    """after_id 只返回其后（id 更大）的记录，游标推进不重不漏。"""
    token, _ = _unique_login()
    headers = {"Authorization": f"Bearer {token}"}
    _upload(client, headers, 5)

    first_page = client.get("/api/sync/practice?after_id=0&limit=2", headers=headers).json()
    assert len(first_page["records"]) == 2
    assert first_page["has_more"] is True
    cursor = first_page["last_id"]

    second_page = client.get(f"/api/sync/practice?after_id={cursor}&limit=2", headers=headers).json()
    first_ids = {rec["id"] for rec in first_page["records"]}
    second_ids = {rec["id"] for rec in second_page["records"]}
    assert first_ids & second_ids == set()  # 不重
    assert all(i > cursor for i in second_ids)  # 过滤生效


def test_pull_auth_required(client):
    """无凭证调用返回 401。"""
    r = client.get("/api/sync/practice")
    assert r.status_code == 401


def test_pull_user_isolation(client):
    """用户 B 拉不到用户 A 的记录（按 user_id 过滤，越权不可见）。"""
    token_a, _ = _unique_login()
    token_b, _ = _unique_login()
    _upload(client, {"Authorization": f"Bearer {token_a}"}, 3)

    r = client.get("/api/sync/practice", headers={"Authorization": f"Bearer {token_b}"})
    assert r.status_code == 200
    assert r.json()["records"] == []
    assert r.json()["has_more"] is False

    r_a = client.get("/api/sync/practice", headers={"Authorization": f"Bearer {token_a}"})
    assert len(r_a.json()["records"]) == 3


def test_pull_limit_independent_of_upload(client):
    """下行打满 sync_pull 限流后，上行 sync_user 额度不受影响仍可写入。"""
    token, _ = _unique_login()
    headers = {"Authorization": f"Bearer {token}"}

    # 打满下行限流（10 次/60s）：前 10 次 200，第 11 次 429
    for _ in range(10):
        r = client.get("/api/sync/practice", headers=headers)
        assert r.status_code == 200
    r = client.get("/api/sync/practice", headers=headers)
    assert r.status_code == 429
    assert r.json()["detail"] == "拉取过于频繁，请稍后再试"

    # 上行走独立 scope，不受下行限流影响
    r = client.post("/api/sync/practice", json={"records": [{
        "question_id": "q-isolated", "subject": "408", "is_correct": True,
        "client_id": f"c-{uuid.uuid4().hex[:8]}", "data": {},
    }]}, headers=headers)
    assert r.status_code == 200, r.text
    assert r.json()["inserted"] == 1
