"""可变学习实体同步测试 — /api/sync/entities/{type} 上行/删除/下行。

覆盖：LWW 新者胜（stale 跳过）、软墓碑删除传播、墓碑后写入复活、
幂等去重、逐条校验（单条非法不影响同批）、游标翻页、鉴权、用户隔离。

运行: cd backend_main && python -m pytest tests/test_sync_entities.py -v
"""
import uuid

import pytest
from fastapi.testclient import TestClient

from main import app
from models import init_db, User, SessionLocal
from auth import create_access_token
from routers.sync import _pull_limiter, _sync_limiter

NOW_MS = 1_700_000_000_000


def _unique_login():
    username = f"syncent_{uuid.uuid4().hex[:8]}"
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
    _sync_limiter.reset()
    _pull_limiter.reset()
    with TestClient(app) as c:
        yield c
    _sync_limiter.reset()
    _pull_limiter.reset()


def _upsert(client, headers, etype, items, expect=200):
    r = client.post(f"/api/sync/entities/{etype}", json={"items": items}, headers=headers)
    assert r.status_code == expect, r.text
    return r.json()


def _pull_all(client, headers, etype):
    items, after_id = [], 0
    for _ in range(5):  # 防御：游标失效死循环
        r = client.get(f"/api/sync/entities/{etype}?after_id={after_id}&limit=100", headers=headers)
        assert r.status_code == 200, r.text
        body = r.json()
        items.extend(body["items"])
        if not body["has_more"]:
            break
        after_id = body["last_id"]
    return items


def test_upsert_and_pull_roundtrip(client):
    """上行一条笔记实体后可拉回，payload 原样、游标语义正确。"""
    token, _ = _unique_login()
    headers = {"Authorization": f"Bearer {token}"}
    body = _upsert(client, headers, "question_note", [
        {"client_id": "note-1", "updated_at": NOW_MS,
         "payload": {"id": "note-1", "questionId": "q1", "content": "二分注意边界"}},
    ])
    assert body["accepted"] == 1 and body["stale"] == 0 and body["invalid"] == 0

    items = _pull_all(client, headers, "question_note")
    assert len(items) == 1
    assert items[0]["client_id"] == "note-1"
    assert items[0]["deleted"] is False
    assert items[0]["updated_at"] == NOW_MS
    assert items[0]["payload"]["content"] == "二分注意边界"


def test_upsert_idempotent_same_timestamp(client):
    """同 updated_at 重复上行按 accepted 处理（幂等重推），不产生重复行。"""
    token, _ = _unique_login()
    headers = {"Authorization": f"Bearer {token}"}
    item = {"client_id": "mark-1", "updated_at": NOW_MS, "payload": {"type": "bookmark"}}
    _upsert(client, headers, "question_mark", [item])
    _upsert(client, headers, "question_mark", [item])
    items = _pull_all(client, headers, "question_mark")
    assert len(items) == 1


def test_lww_stale_upsert_skipped(client):
    """迟到的旧写入（updated_at 更小）被 stale 跳过，不覆盖新版本。"""
    token, _ = _unique_login()
    headers = {"Authorization": f"Bearer {token}"}
    _upsert(client, headers, "question_note", [
        {"client_id": "note-1", "updated_at": NOW_MS + 100, "payload": {"content": "新版本"}},
    ])
    body = _upsert(client, headers, "question_note", [
        {"client_id": "note-1", "updated_at": NOW_MS, "payload": {"content": "迟到旧版"}},
    ])
    assert body["accepted"] == 0 and body["stale"] == 1
    items = _pull_all(client, headers, "question_note")
    assert items[0]["payload"]["content"] == "新版本"


def test_lww_newer_upsert_overwrites(client):
    """更新的写入覆盖既有版本。"""
    token, _ = _unique_login()
    headers = {"Authorization": f"Bearer {token}"}
    _upsert(client, headers, "weak_plan", [
        {"client_id": "plan-1", "updated_at": NOW_MS, "payload": {"phase": "learning", "mastery": 40}},
    ])
    _upsert(client, headers, "weak_plan", [
        {"client_id": "plan-1", "updated_at": NOW_MS + 500, "payload": {"phase": "practicing", "mastery": 72}},
    ])
    items = _pull_all(client, headers, "weak_plan")
    assert len(items) == 1
    assert items[0]["payload"]["phase"] == "practicing"
    assert items[0]["payload"]["mastery"] == 72


def test_delete_tombstone_propagates(client):
    """删除打墓碑：拉取返回 deleted=true，行不物理删除。"""
    token, _ = _unique_login()
    headers = {"Authorization": f"Bearer {token}"}
    _upsert(client, headers, "question_mark", [
        {"client_id": "mark-9", "updated_at": NOW_MS, "payload": {"type": "bookmark"}},
    ])
    body = _upsert(client, headers, "question_mark/delete", [
        {"client_id": "mark-9", "updated_at": NOW_MS + 10, "payload": {}},
    ])
    assert body["accepted"] == 1
    items = _pull_all(client, headers, "question_mark")
    assert len(items) == 1
    assert items[0]["deleted"] is True
    assert items[0]["updated_at"] == NOW_MS + 10


def test_write_newer_than_tombstone_revives(client):
    """墓碑后的新写入（updated_at 更大）复活该行——取消收藏后重新收藏。"""
    token, _ = _unique_login()
    headers = {"Authorization": f"Bearer {token}"}
    _upsert(client, headers, "question_mark", [
        {"client_id": "mark-1", "updated_at": NOW_MS, "payload": {"type": "bookmark"}},
    ])
    _upsert(client, headers, "question_mark/delete", [
        {"client_id": "mark-1", "updated_at": NOW_MS + 10, "payload": {}},
    ])
    _upsert(client, headers, "question_mark", [
        {"client_id": "mark-1", "updated_at": NOW_MS + 20, "payload": {"type": "bookmark", "re": True}},
    ])
    items = _pull_all(client, headers, "question_mark")
    assert len(items) == 1
    assert items[0]["deleted"] is False
    assert items[0]["payload"]["re"] is True


def test_write_older_than_tombstone_stays_deleted(client):
    """墓碑后迟到的旧写入被 stale 跳过，行保持已删。"""
    token, _ = _unique_login()
    headers = {"Authorization": f"Bearer {token}"}
    _upsert(client, headers, "question_note", [
        {"client_id": "note-2", "updated_at": NOW_MS + 100, "payload": {"content": "v2"}},
    ])
    _upsert(client, headers, "question_note/delete", [
        {"client_id": "note-2", "updated_at": NOW_MS + 200, "payload": {}},
    ])
    body = _upsert(client, headers, "question_note", [
        {"client_id": "note-2", "updated_at": NOW_MS, "payload": {"content": "迟到旧版"}},
    ])
    assert body["stale"] == 1
    items = _pull_all(client, headers, "question_note")
    assert items[0]["deleted"] is True


def test_delete_unknown_client_creates_tombstone(client):
    """对从未上行的 client_id 删除也落墓碑（防并发窗口内上行绕过删除）。"""
    token, _ = _unique_login()
    headers = {"Authorization": f"Bearer {token}"}
    body = _upsert(client, headers, "weak_plan/delete", [
        {"client_id": "ghost-plan", "updated_at": NOW_MS, "payload": {}},
    ])
    assert body["accepted"] == 1
    items = _pull_all(client, headers, "weak_plan")
    assert len(items) == 1
    assert items[0]["deleted"] is True


def test_invalid_item_does_not_poison_batch(client):
    """单条非法（payload 超限）不影响同批其余条目，逐条返回结果。"""
    token, _ = _unique_login()
    headers = {"Authorization": f"Bearer {token}"}
    body = _upsert(client, headers, "question_note", [
        {"client_id": "note-ok", "updated_at": NOW_MS, "payload": {"content": "合法"}},
        {"client_id": "note-bad", "updated_at": NOW_MS, "payload": {"blob": "x" * (70 * 1024)}},
        {"client_id": "note-bad2", "updated_at": -1, "payload": {}},
    ])
    assert body["accepted"] == 1 and body["invalid"] == 2
    by_id = {r["client_id"]: r["status"] for r in body["results"]}
    assert by_id["note-ok"] == "accepted"
    assert by_id["note-bad"] == "invalid"
    assert by_id["note-bad2"] == "invalid"
    items = _pull_all(client, headers, "question_note")
    assert [i["client_id"] for i in items] == ["note-ok"]


def test_unknown_entity_type_404(client):
    token, _ = _unique_login()
    headers = {"Authorization": f"Bearer {token}"}
    r = client.post("/api/sync/entities/not_a_type", json={"items": []}, headers=headers)
    assert r.status_code == 404
    r = client.get("/api/sync/entities/not_a_type", headers=headers)
    assert r.status_code == 404


def test_batch_over_100_422(client):
    token, _ = _unique_login()
    headers = {"Authorization": f"Bearer {token}"}
    items = [{"client_id": f"c-{i}", "updated_at": NOW_MS, "payload": {}} for i in range(101)]
    r = client.post("/api/sync/entities/question_note", json={"items": items}, headers=headers)
    assert r.status_code == 422


def test_pull_cursor_pagination(client):
    """250 条按 limit=100 翻 3 页拉尽，id 单调不重不漏。"""
    token, _ = _unique_login()
    headers = {"Authorization": f"Bearer {token}"}
    items_payload = [
        {"client_id": f"note-{i}", "updated_at": NOW_MS + i, "payload": {"n": i}}
        for i in range(250)
    ]
    for i in range(0, 250, 100):
        _upsert(client, headers, "question_note", items_payload[i:i + 100])

    collected, after_id, pages = [], 0, 0
    while True:
        r = client.get(f"/api/sync/entities/question_note?after_id={after_id}&limit=100", headers=headers)
        assert r.status_code == 200
        body = r.json()
        pages += 1
        collected.extend(body["items"])
        if not body["has_more"]:
            break
        after_id = body["last_id"]
        assert pages <= 3
    assert pages == 3
    assert len(collected) == 250
    ids = [i["id"] for i in collected]
    assert ids == sorted(ids) and len(set(ids)) == 250


def test_auth_required(client):
    r = client.post("/api/sync/entities/question_note", json={"items": []})
    assert r.status_code == 401
    r = client.get("/api/sync/entities/question_note")
    assert r.status_code == 401


def test_user_isolation(client):
    """用户 B 看不到用户 A 的实体，删除/上行互不可见。"""
    token_a, _ = _unique_login()
    token_b, _ = _unique_login()
    ha = {"Authorization": f"Bearer {token_a}"}
    hb = {"Authorization": f"Bearer {token_b}"}
    _upsert(client, ha, "question_note", [
        {"client_id": "note-a", "updated_at": NOW_MS, "payload": {"content": "A 的笔记"}},
    ])

    assert _pull_all(client, hb, "question_note") == []
    # B 无法通过删除影响 A 的行（墓碑按 user_id 隔离）
    _upsert(client, hb, "question_note/delete", [
        {"client_id": "note-a", "updated_at": NOW_MS + 999, "payload": {}},
    ])
    items = _pull_all(client, ha, "question_note")
    assert len(items) == 1 and items[0]["deleted"] is False


# ──────────────────── 边界与安全补充 ────────────────────

def test_lww_equal_timestamp_upsert_overwrites(client):
    """同刻写入按 accepted 处理（幂等重推语义），内容以后到者为准。"""
    token, _ = _unique_login()
    headers = {"Authorization": f"Bearer {token}"}
    _upsert(client, headers, "question_note", [
        {"client_id": "note-eq", "updated_at": NOW_MS, "payload": {"content": "first"}},
    ])
    body = _upsert(client, headers, "question_note", [
        {"client_id": "note-eq", "updated_at": NOW_MS, "payload": {"content": "second"}},
    ])
    assert body["accepted"] == 1 and body["stale"] == 0
    items = _pull_all(client, headers, "question_note")
    assert items[0]["payload"]["content"] == "second"


def test_lww_equal_timestamp_delete_accepted(client):
    """删除时刻与既存版本同刻时按 accepted 处理（幂等重删）。"""
    token, _ = _unique_login()
    headers = {"Authorization": f"Bearer {token}"}
    _upsert(client, headers, "question_mark", [
        {"client_id": "mark-eq", "updated_at": NOW_MS, "payload": {"type": "marked"}},
    ])
    body = _upsert(client, headers, "question_mark/delete", [
        {"client_id": "mark-eq", "updated_at": NOW_MS, "payload": {}},
    ])
    assert body["accepted"] == 1 and body["stale"] == 0
    items = _pull_all(client, headers, "question_mark")
    assert items[0]["deleted"] is True


def test_future_updated_at_invalid(client):
    """updated_at 超前当前时间 24h 以上 → invalid（防时钟投毒/OverflowError）。"""
    import time as _time
    token, _ = _unique_login()
    headers = {"Authorization": f"Bearer {token}"}
    body = _upsert(client, headers, "question_note", [
        {"client_id": "note-future", "updated_at": int(_time.time() * 1000) + 25 * 60 * 60 * 1000, "payload": {}},
    ])
    assert body["invalid"] == 1
    assert _pull_all(client, headers, "question_note") == []


def test_bool_updated_at_invalid(client):
    """Python 语义 isinstance(True, int) 为真：布尔 updated_at 必须显式拒绝。"""
    token, _ = _unique_login()
    headers = {"Authorization": f"Bearer {token}"}
    body = _upsert(client, headers, "question_note", [
        {"client_id": "note-bool", "updated_at": True, "payload": {}},
    ])
    assert body["invalid"] == 1


def test_client_id_length_boundary(client):
    """client_id 恰好 128 字符合法，129 字符 invalid。"""
    token, _ = _unique_login()
    headers = {"Authorization": f"Bearer {token}"}
    body = _upsert(client, headers, "question_note", [
        {"client_id": "a" * 128, "updated_at": NOW_MS, "payload": {"ok": True}},
        {"client_id": "b" * 129, "updated_at": NOW_MS, "payload": {}},
    ])
    assert body["accepted"] == 1 and body["invalid"] == 1


def test_delete_batch_over_100_422(client):
    token, _ = _unique_login()
    headers = {"Authorization": f"Bearer {token}"}
    items = [{"client_id": f"d-{i}", "updated_at": NOW_MS, "payload": {}} for i in range(101)]
    r = client.post("/api/sync/entities/question_note/delete", json={"items": items}, headers=headers)
    assert r.status_code == 422


def test_nested_payload_roundtrip(client):
    """嵌套 dict/list/中文/空串载荷原样往返（recordIds 数组是计划实体的常态）。"""
    token, _ = _unique_login()
    headers = {"Authorization": f"Bearer {token}"}
    payload = {
        "recordIds": ["r-1", "r-2", "r-3"],
        "learningMaterial": "含中文与 $LaTeX$ 的材料",
        "meta": {"deep": {"deeper": [1, 2, {"k": None}]}},
        "empty": "",
    }
    _upsert(client, headers, "weak_plan", [
        {"client_id": "plan-nested", "updated_at": NOW_MS, "payload": payload},
    ])
    items = _pull_all(client, headers, "weak_plan")
    assert items[0]["payload"] == payload


def test_entity_type_case_sensitive(client):
    """entity_type 大小写敏感，白名单外一律 404。"""
    token, _ = _unique_login()
    headers = {"Authorization": f"Bearer {token}"}
    assert client.post("/api/sync/entities/Weak_plan", json={"items": []}, headers=headers).status_code == 404
    assert client.get("/api/sync/entities/QUESTION_NOTE", headers=headers).status_code == 404


def test_export_includes_synced_entities(client):
    """/api/user/export 覆盖实体数据（含墓碑行），GDPR 导出完整。"""
    token, _ = _unique_login()
    headers = {"Authorization": f"Bearer {token}"}
    _upsert(client, headers, "question_note", [
        {"client_id": "note-exp", "updated_at": NOW_MS, "payload": {"content": "导出我"}},
    ])
    _upsert(client, headers, "question_note/delete", [
        {"client_id": "note-gone", "updated_at": NOW_MS, "payload": {}},
    ])
    r = client.get("/api/user/export", headers=headers)
    assert r.status_code == 200, r.text
    data = r.json()
    ents = {e["client_id"]: e for e in data["synced_entities"]}
    assert ents["note-exp"]["deleted"] is False
    assert ents["note-exp"]["payload"]["content"] == "导出我"
    assert ents["note-gone"]["deleted"] is True


def test_account_deletion_cascades_entities(client):
    """注销账户级联清除 sync_entities，不留孤儿行。"""
    username = f"del_{uuid.uuid4().hex[:8]}"
    password = "test-password-123"
    r = client.post("/api/auth/register", json={"username": username, "password": password})
    assert r.status_code == 200, r.text
    # TestClient 在同一实例内保持 Cookie 会话
    body = _upsert(client, {}, "question_note", [
        {"client_id": "note-del", "updated_at": NOW_MS, "payload": {"content": "将随账号消亡"}},
    ])
    assert body["accepted"] == 1

    from models import SyncedEntity
    db = SessionLocal()
    try:
        user_id = db.query(User).filter(User.username == username).one().id
        assert db.query(SyncedEntity).filter(SyncedEntity.user_id == user_id).count() == 1
    finally:
        db.close()

    r = client.request("DELETE", "/api/user", json={"password": password})
    assert r.status_code == 200, r.text

    db = SessionLocal()
    try:
        assert db.query(User).filter(User.username == username).count() == 0
        assert db.query(SyncedEntity).filter(SyncedEntity.user_id == user_id).count() == 0
    finally:
        db.close()
