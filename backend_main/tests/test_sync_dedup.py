import uuid

import pytest
from fastapi.testclient import TestClient
from main import app
from models import init_db, User, PracticeRecord, SessionLocal
from auth import create_access_token


def _unique_login():
    """为每次测试创建独立用户，避免共享 DB 上跨运行残留导致隔离失败。"""
    username = f"sync_{uuid.uuid4().hex[:8]}"
    db = SessionLocal()
    try:
        u = User(username=username, password_hash="x", is_active=True)
        db.add(u)
        db.commit()
        db.refresh(u)
        token = create_access_token({"sub": str(u.id)})
        return token, username
    finally:
        db.close()


@pytest.fixture
def client():
    init_db()
    db = SessionLocal()
    try:
        if not db.query(User).filter(User.username == "admin").first():
            db.add(User(username="admin", password_hash="x", is_admin=True))
            db.commit()
    finally:
        db.close()
    with TestClient(app) as c:
        yield c


def test_same_client_id_second_sync_skipped(client):
    # 每个测试用独立用户 + 随机 client_id，保证从头开始、互不污染
    token, _ = _unique_login()
    headers = {"Authorization": f"Bearer {token}"}
    client_id = f"c-{uuid.uuid4().hex[:8]}"
    payload = {"records": [{
        "question_id": "q1", "subject": "408", "is_correct": True,
        "client_id": client_id, "data": {},
    }]}
    r1 = client.post("/api/sync/practice", json=payload, headers=headers)
    assert r1.status_code == 200
    assert r1.json()["inserted"] == 1

    r2 = client.post("/api/sync/practice", json=payload, headers=headers)
    assert r2.status_code == 200
    assert r2.json()["inserted"] == 0
    assert r2.json()["skipped"] == 1

    db = SessionLocal()
    try:
        count = db.query(PracticeRecord).filter(PracticeRecord.client_id == client_id).count()
        assert count == 1
    finally:
        db.close()


def test_same_client_id_different_user_both_inserted(client):
    # 两个不同用户使用相同 client_id 应各自插入成功（user_id 维度隔离）
    token1, _ = _unique_login()
    token2, _ = _unique_login()
    client_id = f"shared-{uuid.uuid4().hex[:8]}"
    payload = {"records": [{
        "question_id": "q1", "subject": "408", "is_correct": True,
        "client_id": client_id, "data": {},
    }]}
    r1 = client.post("/api/sync/practice", json=payload, headers={"Authorization": f"Bearer {token1}"})
    assert r1.status_code == 200
    assert r1.json()["inserted"] == 1
    r2 = client.post("/api/sync/practice", json=payload, headers={"Authorization": f"Bearer {token2}"})
    assert r2.status_code == 200
    assert r2.json()["inserted"] == 1

    db = SessionLocal()
    try:
        count = db.query(PracticeRecord).filter(PracticeRecord.client_id == client_id).count()
        assert count == 2
    finally:
        db.close()


def test_error_genes_backfilled_on_repush(client):
    """记录重推仅补写 data.errorGenes（AI 诊断晚于首次上报），其余字段不覆盖。

    背景：首次上报时错因诊断可能尚未完成（data 无 errorGenes），诊断结束后
    客户端把记录 syncStatus 置回 pending 重推；服务端 insert-only 语义下需
    单独放行 genes 补写，否则错因标签永远不随行（换设备恢复时缺失）。
    """
    token, _ = _unique_login()
    headers = {"Authorization": f"Bearer {token}"}
    client_id = f"c-{uuid.uuid4().hex[:8]}"
    genes = [{
        "id": f"{client_id}-gene-0",
        "category": "concept-forgotten",
        "knowledgePoint": "二叉树的遍历",
        "reason": "混淆前中后序遍历顺序",
        "confidence": 0.8,
        "createdAt": 1_700_000_000_000,
    }]
    base = {
        "question_id": "q1", "subject": "408", "is_correct": False,
        "client_id": client_id,
        "data": {"userAnswer": "A", "correctAnswer": "B"},
    }
    r1 = client.post("/api/sync/practice", json={"records": [base]}, headers=headers)
    assert r1.status_code == 200
    assert r1.json()["inserted"] == 1

    # 无 genes 的重推：仍走 skipped，updated 不增加
    r2 = client.post("/api/sync/practice", json={"records": [base]}, headers=headers)
    assert r2.json()["skipped"] == 1
    assert r2.json()["updated"] == 0

    # 诊断完成后携带 genes 重推：updated=1，仅补写 genes
    repush = {**base, "data": {**base["data"], "errorGenes": genes}}
    r3 = client.post("/api/sync/practice", json={"records": [repush]}, headers=headers)
    assert r3.status_code == 200
    assert r3.json()["updated"] == 1
    assert r3.json()["inserted"] == 0

    # 幂等：相同 genes 再推不重复计 updated
    r4 = client.post("/api/sync/practice", json={"records": [repush]}, headers=headers)
    assert r4.json()["updated"] == 0
    assert r4.json()["skipped"] == 1

    db = SessionLocal()
    try:
        row = db.query(PracticeRecord).filter(PracticeRecord.client_id == client_id).first()
        # 原有字段保留（不覆盖），genes 已补写
        assert row.data["userAnswer"] == "A"
        assert row.data["errorGenes"] == genes
    finally:
        db.close()


def test_sm2_state_merged_on_repush_when_newer(client):
    """复习状态跨端闭环（上行侧）：同 client_id 重推且 lastReviewedAt 更新时，
    data 整行以客户端最新为准（LWW）；错因基因"有则随行、无则保留"。"""
    token, _ = _unique_login()
    headers = {"Authorization": f"Bearer {token}"}
    client_id = f"c-{uuid.uuid4().hex[:8]}"
    genes = [{
        "id": f"{client_id}-gene-0", "category": "concept-forgotten",
        "knowledgePoint": "二叉树", "reason": "混淆遍历顺序",
        "confidence": 0.8, "createdAt": 1_700_000_000_000,
    }]
    # 首次上报：无复习状态（lra 缺省），带 genes
    r1 = client.post("/api/sync/practice", json={"records": [{
        "question_id": "q1", "subject": "408", "is_correct": False,
        "client_id": client_id, "data": {"userAnswer": "A", "errorGenes": genes},
    }]}, headers=headers)
    assert r1.json()["inserted"] == 1

    # 闪卡评分后重推：lastReviewedAt 更新，SM-2 字段随行（本推不含 genes）
    sm2_data = {
        "userAnswer": "A",
        "lastReviewedAt": 1_800_000_000_000,
        "sm2EfFactor": 2.6, "sm2Interval": 6, "sm2Repetitions": 2,
        "sm2LastQuality": 4, "nextReviewAt": 1_800_086_400_000,
        "reviewedCount": 1,
    }
    r2 = client.post("/api/sync/practice", json={"records": [{
        "question_id": "q1", "subject": "408", "is_correct": False,
        "client_id": client_id, "data": sm2_data,
    }]}, headers=headers)
    assert r2.json()["updated"] == 1
    assert r2.json()["skipped"] == 0

    db = SessionLocal()
    try:
        row = db.query(PracticeRecord).filter(PracticeRecord.client_id == client_id).first()
        # SM-2 状态已合并，且服务端已有 genes 被保留（本推未携带）
        assert row.data["sm2EfFactor"] == 2.6
        assert row.data["lastReviewedAt"] == 1_800_000_000_000
        assert row.data["errorGenes"] == genes
    finally:
        db.close()

    # 幂等：相同 lra 再推不再计 updated
    r3 = client.post("/api/sync/practice", json={"records": [{
        "question_id": "q1", "subject": "408", "is_correct": False,
        "client_id": client_id, "data": sm2_data,
    }]}, headers=headers)
    assert r3.json()["updated"] == 0
    assert r3.json()["skipped"] == 1


def test_sm2_older_repush_not_applied(client):
    """lastReviewedAt 更旧（迟到重推）时不覆盖服务端较新的复习状态。"""
    token, _ = _unique_login()
    headers = {"Authorization": f"Bearer {token}"}
    client_id = f"c-{uuid.uuid4().hex[:8]}"
    newer = {
        "userAnswer": "B", "lastReviewedAt": 1_900_000_000_000,
        "sm2EfFactor": 2.8, "sm2Interval": 15, "sm2Repetitions": 4,
        "sm2LastQuality": 5, "nextReviewAt": 1_900_129_600_000, "reviewedCount": 4,
    }
    r1 = client.post("/api/sync/practice", json={"records": [{
        "question_id": "q1", "subject": "408", "is_correct": True,
        "client_id": client_id, "data": newer,
    }]}, headers=headers)
    assert r1.json()["inserted"] == 1

    # 迟到的旧复习状态重推：不覆盖
    older = {**newer, "lastReviewedAt": 1_700_000_000_000, "sm2EfFactor": 2.5}
    r2 = client.post("/api/sync/practice", json={"records": [{
        "question_id": "q1", "subject": "408", "is_correct": True,
        "client_id": client_id, "data": older,
    }]}, headers=headers)
    assert r2.json()["updated"] == 0
    assert r2.json()["skipped"] == 1

    db = SessionLocal()
    try:
        row = db.query(PracticeRecord).filter(PracticeRecord.client_id == client_id).first()
        assert row.data["sm2EfFactor"] == 2.8
        assert row.data["lastReviewedAt"] == 1_900_000_000_000
    finally:
        db.close()