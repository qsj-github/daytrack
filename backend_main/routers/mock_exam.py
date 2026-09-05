"""真题整卷模考成绩云同步：批量 upsert（幂等）+ 拉取。

仅做用户维度的成绩备份/恢复，不参与 LLM 限流、不参与练习同步 outbox：
- POST /api/mock-exam/results  批量 upsert，按 (user_id, result_id) 幂等
- GET  /api/mock-exam/results  拉取当前用户全部整卷成绩

payload 为前端 MockExamResult 全量 JSON；限制单条体积与批次数，防滥用。
"""
import json

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, field_validator
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from typing import List

from models import MockExamResult, get_db
from auth import get_current_user, User
from db_rate_limit import DBRateLimiter

router = APIRouter(prefix="/api/mock-exam", tags=["mock-exam"])

# 单条 payload 序列化后上限（整卷 47 题明细 JSON，正常 < 100KB，预留余量）
MAX_PAYLOAD_BYTES = 256 * 1024
# 单批最多条数，防止超大请求体拖垮 SQLite 写入
MAX_BATCH = 200

# 与 practice sync 一致的用户级写限流：10 次/60s
_mock_exam_limiter = DBRateLimiter(scope="mock_exam_user", window_seconds=60, max_requests=10)


class ResultItem(BaseModel):
    id: str
    year: int
    payload: dict

    @field_validator("id")
    @classmethod
    def validate_id(cls, v: str) -> str:
        if len(v) > 128:
            raise ValueError("id too long")
        return v

    @field_validator("year")
    @classmethod
    def validate_year(cls, v: int) -> int:
        if not (2000 <= v <= 2100):
            raise ValueError("year must be between 2000 and 2100")
        return v


class ResultsRequest(BaseModel):
    results: List[ResultItem]

    @field_validator("results")
    @classmethod
    def validate_results(cls, v: List[ResultItem]) -> List[ResultItem]:
        if len(v) > MAX_BATCH:
            raise ValueError(f"results batch too large (max {MAX_BATCH})")
        for item in v:
            size = len(json.dumps(item.payload, ensure_ascii=False).encode("utf-8"))
            if size > MAX_PAYLOAD_BYTES:
                raise ValueError(f"payload for {item.id} exceeds {MAX_PAYLOAD_BYTES} bytes")
        return v


def _find_row(db: Session, user_id: int, result_id: str):
    return (
        db.query(MockExamResult)
        .filter(MockExamResult.user_id == user_id, MockExamResult.result_id == result_id)
        .first()
    )


def _upsert_one(db: Session, user_id: int, item: ResultItem) -> None:
    """单条 upsert：命中则覆盖 payload，否则插入。

    并发竞态兜底（与 sync.py 的 savepoint 模式一致）：双设备同时 push 同一
    result_id 时，后到者的 SELECT 可能早于对方 commit 而未命中，直接 INSERT
    会撞 uq_mock_exam_user_result 唯一约束导致整批 500。用 savepoint 捕获
    IntegrityError 后转为覆盖更新。
    """
    row = _find_row(db, user_id, item.id)
    if row:
        row.payload = item.payload
        row.year = item.year
        return
    try:
        with db.begin_nested():
            db.add(
                MockExamResult(user_id=user_id, result_id=item.id, year=item.year, payload=item.payload)
            )
    except IntegrityError:
        row = _find_row(db, user_id, item.id)
        if row:
            row.payload = item.payload
            row.year = item.year


@router.post("/results")
def upsert_results(
    request: ResultsRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """批量 upsert：客户端幂等键 result_id 已存在则整行覆盖 payload。"""
    _mock_exam_limiter.check(
        str(user.id),
        raise_exc=lambda: HTTPException(status_code=429, detail="同步请求过于频繁，请稍后再试"),
    )
    for item in request.results:
        _upsert_one(db, user.id, item)
    db.commit()
    return {"ok": True, "count": len(request.results)}


@router.get("/results")
def list_results(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """拉取当前用户全部整卷成绩（按更新时间倒序）。"""
    rows = (
        db.query(MockExamResult)
        .filter(MockExamResult.user_id == user.id)
        .order_by(MockExamResult.updated_at.desc())
        .all()
    )
    return [
        {
            "id": r.result_id,
            "year": r.year,
            "updated_at": r.updated_at.isoformat() if r.updated_at else None,
            "payload": r.payload,
        }
        for r in rows
    ]


@router.delete("/results/{result_id}")
def delete_result(
    result_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """删除单条成绩（user_id 隔离；不存在时 deleted=0，幂等）。

    前端本地删除后由云同步按 tombstone 重试本端点，清除服务端残留副本，
    防止 pull 补缺失逻辑复活已删除的记录（含跨设备场景）。
    """
    if len(result_id) > 128:
        raise HTTPException(status_code=422, detail="id too long")
    deleted = (
        db.query(MockExamResult)
        .filter(MockExamResult.user_id == user.id, MockExamResult.result_id == result_id)
        .delete(synchronize_session=False)
    )
    db.commit()
    return {"ok": True, "deleted": deleted}