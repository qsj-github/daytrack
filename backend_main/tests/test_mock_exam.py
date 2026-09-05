import uuid

import pytest
from fastapi.testclient import TestClient
from main import app
from models import init_db, User, SessionLocal
from auth import create_access_token


def _unique_login():
    """每次测试独立用户，避免共享 DB 跨运行残留。"""
    username = f"mexam_{uuid.uuid4().hex[:8]}"
    db = SessionLocal()
    try:
        u = User(username=username, password_hash="x", is_active=True)
        db.add(u)
        db.commit()
        db.refresh(u)
        token = create_access_token({"sub": str(u.id)})
        return token
    finally:
        db.close()


@pytest.fixture
def client():
    init_db()
    with TestClient(app) as c:
        yield c


def _headers(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


def _payload(result_id: str, year: int = 2022, total: int = 120, **extra) -> dict:
    payload = {
        "id": result_id,
        "userId": "1",
        "year": year,
        "examId": f"exam-408-{year}",
        "objectiveScore": 80,
        "subjectiveScore": 35,
        "totalScore": total,
        "fullScore": 150,
        "duration": 60000,
        "startedAt": 0,
        "finishedAt": 1000,
        "selfGradingComplete": True,
        "details": [],
        **extra,
    }
    return {"id": result_id, "year": year, "payload": payload}


def test_upsert_then_get_roundtrip(client):
    token = _unique_login()
    rid = f"r-{uuid.uuid4().hex[:8]}"
    resp = client.post(
        "/api/mock-exam/results",
        json={"results": [_payload(rid)]},
        headers=_headers(token),
    )
    assert resp.status_code == 200
    assert resp.json()["count"] == 1

    listed = client.get("/api/mock-exam/results", headers=_headers(token)).json()
    assert len(listed) == 1
    assert listed[0]["id"] == rid
    assert listed[0]["payload"]["totalScore"] == 120


def test_upsert_same_id_is_idempotent_overwrite(client):
    token = _unique_login()
    rid = f"r-{uuid.uuid4().hex[:8]}"
    client.post("/api/mock-exam/results", json={"results": [_payload(rid, total=100)]}, headers=_headers(token))
    # 二次同 id 推送（如本地续评回写），应为覆盖而非新增
    client.post("/api/mock-exam/results", json={"results": [_payload(rid, total=135)]}, headers=_headers(token))

    listed = client.get("/api/mock-exam/results", headers=_headers(token)).json()
    assert len(listed) == 1
    assert listed[0]["payload"]["totalScore"] == 135


def test_results_isolated_by_user(client):
    token_a = _unique_login()
    token_b = _unique_login()
    rid = f"r-{uuid.uuid4().hex[:8]}"
    client.post("/api/mock-exam/results", json={"results": [_payload(rid)]}, headers=_headers(token_a))

    assert len(client.get("/api/mock-exam/results", headers=_headers(token_b)).json()) == 0
    assert len(client.get("/api/mock-exam/results", headers=_headers(token_a)).json()) == 1


def test_batch_of_multiple_results(client):
    token = _unique_login()
    items = [_payload(f"r-{uuid.uuid4().hex[:8]}") for _ in range(5)]
    resp = client.post("/api/mock-exam/results", json={"results": items}, headers=_headers(token))
    assert resp.status_code == 200
    assert len(client.get("/api/mock-exam/results", headers=_headers(token)).json()) == 5


def test_rejects_invalid_year_and_oversized_payload(client):
    token = _unique_login()

    # year 越界 → 422
    bad_year = client.post(
        "/api/mock-exam/results",
        json={"results": [_payload("bad-year", year=1999)]},
        headers=_headers(token),
    )
    assert bad_year.status_code == 422

    # payload 超限（>256KB）→ 422
    huge = _payload("big", details=[{"blob": "x" * 300 * 1024}])
    oversize = client.post("/api/mock-exam/results", json={"results": [huge]}, headers=_headers(token))
    assert oversize.status_code == 422

    # 批次超 200 条 → 422
    many = [_payload(f"m-{i}") for i in range(201)]
    too_many = client.post("/api/mock-exam/results", json={"results": many}, headers=_headers(token))
    assert too_many.status_code == 422


def test_requires_auth(client):
    resp = client.get("/api/mock-exam/results")
    assert resp.status_code in (401, 403)


def test_upsert_rate_limited_after_10_per_minute(client):
    """限流：同一用户 60s 内第 11 次推送返回 429（与 practice sync 限流语义一致）。"""
    token = _unique_login()
    headers = _headers(token)
    for i in range(10):
        resp = client.post(
            "/api/mock-exam/results",
            json={"results": [_payload(f"rl-{i}")]},
            headers=headers,
        )
        assert resp.status_code == 200
    blocked = client.post(
        "/api/mock-exam/results",
        json={"results": [_payload("rl-blocked")]},
        headers=headers,
    )
    assert blocked.status_code == 429


def test_concurrent_duplicate_insert_falls_back_to_update(monkeypatch):
    """并发竞态：SELECT 未命中 + INSERT 撞唯一约束 → 转为覆盖更新而非 500。

    场景：双设备同时 push 同一 result_id，后到者的 SELECT 早于对方 commit。
    """
    from routers import mock_exam as me
    from models import SessionLocal, MockExamResult as DBResult

    db = SessionLocal()
    try:
        u = User(username=f"race_{uuid.uuid4().hex[:8]}", password_hash="x", is_active=True)
        db.add(u)
        db.commit()
        db.refresh(u)

        # 模拟并发对手：另一请求已提交同一 (user_id, result_id) 的行
        db.add(DBResult(user_id=u.id, result_id="race-rid", year=2022,
                        payload={"id": "race-rid", "totalScore": 100}))
        db.commit()

        item = me.ResultItem(id="race-rid", year=2022,
                             payload={"id": "race-rid", "totalScore": 135})

        real_find = me._find_row
        seen = {"n": 0}

        def racing_find(db, user_id, result_id):
            seen["n"] += 1
            if seen["n"] == 1:
                return None  # 模拟 SELECT 与对方 commit 之间的竞态窗口
            return real_find(db, user_id, result_id)

        monkeypatch.setattr(me, "_find_row", racing_find)

        me._upsert_one(db, u.id, item)  # 不应抛 IntegrityError
        db.commit()

        rows = db.query(DBResult).filter_by(user_id=u.id, result_id="race-rid").all()
        assert len(rows) == 1
        assert rows[0].payload["totalScore"] == 135
    finally:
        db.close()


def test_delete_result_removes_own_row_only(client):
    """删除端点：只删当前用户的行，返回删除数（幂等，不存在返回 0）。"""
    token_a = _unique_login()
    token_b = _unique_login()
    rid = f"del-{uuid.uuid4().hex[:8]}"
    client.post("/api/mock-exam/results", json={"results": [_payload(rid)]}, headers=_headers(token_a))

    # B 无法删除 A 的行（user 隔离，deleted=0 不泄露）
    resp_b = client.delete(f"/api/mock-exam/results/{rid}", headers=_headers(token_b))
    assert resp_b.status_code == 200
    assert resp_b.json()["deleted"] == 0
    assert len(client.get("/api/mock-exam/results", headers=_headers(token_a)).json()) == 1

    # A 删除自己的行
    resp_a = client.delete(f"/api/mock-exam/results/{rid}", headers=_headers(token_a))
    assert resp_a.status_code == 200
    assert resp_a.json()["deleted"] == 1
    assert len(client.get("/api/mock-exam/results", headers=_headers(token_a)).json()) == 0

    # 重复删除幂等
    resp_again = client.delete(f"/api/mock-exam/results/{rid}", headers=_headers(token_a))
    assert resp_again.json()["deleted"] == 0


def test_delete_result_rejects_oversized_id(client):
    token = _unique_login()
    resp = client.delete(f"/api/mock-exam/results/{'x' * 129}", headers=_headers(token))
    assert resp.status_code == 422


def test_delete_result_requires_auth(client):
    resp = client.delete("/api/mock-exam/results/some-id")
    assert resp.status_code in (401, 403)