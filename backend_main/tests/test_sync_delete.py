"""练习记录删除端点测试 — DELETE /api/sync/practice/{client_id}。

覆盖：删除后拉取不再返回该行、重复删除幂等 deleted=0、用户隔离（B 删不掉 A 的）、
鉴权 401、超长 client_id 422、删除后同 client_id 可重新上报（本地撤销删除后的复活路径）。

运行: cd backend_main && python -m pytest tests/test_sync_delete.py -v
"""
import uuid

import pytest
from fastapi.testclient import TestClient

from main import app
from models import init_db, User, SessionLocal
from auth import create_access_token


def _unique_login():
    """为每次测试创建独立用户，避免共享 DB 上跨运行残留导致隔离失败。"""
    username = f"syncdel_{uuid.uuid4().hex[:8]}"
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
    with TestClient(app) as c:
        yield c


def _upload(client, headers, client_ids):
    payload = {"records": [
        {
            "question_id": f"q-{cid}", "subject": "408", "is_correct": False,
            "client_id": cid, "data": {"userAnswer": "A"},
        }
        for cid in client_ids
    ]}
    r = client.post("/api/sync/practice", json=payload, headers=headers)
    assert r.status_code == 200, r.text
    assert r.json()["inserted"] == len(client_ids)


def _pull_all(client, headers):
    return client.get("/api/sync/practice", headers=headers).json()["records"]


def test_delete_removes_record_from_pull_and_is_idempotent(client):
    """删除命中行后拉取不再返回；重复删除返回 deleted=0（幂等重试安全）。"""
    token, _ = _unique_login()
    headers = {"Authorization": f"Bearer {token}"}
    c1 = f"c-{uuid.uuid4().hex[:10]}"
    c2 = f"c-{uuid.uuid4().hex[:10]}"
    _upload(client, headers, [c1, c2])

    r = client.delete(f"/api/sync/practice/{c1}", headers=headers)
    assert r.status_code == 200, r.text
    assert r.json() == {"ok": True, "deleted": 1}

    remaining = _pull_all(client, headers)
    assert [rec["client_id"] for rec in remaining] == [c2]

    r2 = client.delete(f"/api/sync/practice/{c1}", headers=headers)
    assert r2.status_code == 200
    assert r2.json()["deleted"] == 0


def test_delete_user_isolation(client):
    """用户 B 删除用户 A 的 client_id：deleted=0 且 A 的记录不受影响。"""
    token_a, _ = _unique_login()
    token_b, _ = _unique_login()
    c1 = f"c-{uuid.uuid4().hex[:10]}"
    _upload(client, {"Authorization": f"Bearer {token_a}"}, [c1])

    r = client.delete(f"/api/sync/practice/{c1}", headers={"Authorization": f"Bearer {token_b}"})
    assert r.status_code == 200
    assert r.json()["deleted"] == 0

    assert len(_pull_all(client, {"Authorization": f"Bearer {token_a}"})) == 1


def test_delete_auth_required(client):
    """无凭证调用返回 401。"""
    r = client.delete("/api/sync/practice/some-id")
    assert r.status_code == 401


def test_delete_rejects_too_long_client_id(client):
    """client_id 超长（>128）返回 422，不触库。"""
    token, _ = _unique_login()
    long_id = "x" * 129
    r = client.delete(f"/api/sync/practice/{long_id}", headers={"Authorization": f"Bearer {token}"})
    assert r.status_code == 422


def test_delete_then_reupload_restores(client):
    """删除后再以同 client_id 上报可重新入库（前端撤销删除后置 pending 重推的路径）。"""
    token, _ = _unique_login()
    headers = {"Authorization": f"Bearer {token}"}
    c1 = f"c-{uuid.uuid4().hex[:10]}"
    _upload(client, headers, [c1])
    assert client.delete(f"/api/sync/practice/{c1}", headers=headers).json()["deleted"] == 1

    _upload(client, headers, [c1])
    records = _pull_all(client, headers)
    assert [rec["client_id"] for rec in records] == [c1]