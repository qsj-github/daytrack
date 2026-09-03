"""真题整卷模考成绩云同步：批量 upsert（幂等）+ 拉取。

仅做用户维度的成绩备份/恢复，不参与 LLM 限流、不参与练习同步 outbox：
- POST /api/mock-exam/results  批量 upsert，按 (user_id, result_id) 幂等
- GET  /api/mock-exam/results  拉取当前用户全部整卷成绩

payload 为前端 MockExamResult 全量 JSON；限制单条体积与批次数，防滥用。
"""
import json

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, field_validator
from sqlalchemy.orm import Session
from typing import List

from models import MockExamResult, get_db
from auth import get_current_user, User

router = APIRouter(prefix="/api/mock-exam", tags=["mock-exam"])

# 单条 payload 序列化后上限（整卷 47 题明细 JSON，正常 < 100KB，预留余量）
MAX_PAYLOAD_BYTES = 256 * 1024
# 单批最多条数，防止超大请求体拖垮 SQLite 写入
MAX_BATCH = 200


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


@router.post("/results")
def upsert_results(
    request: ResultsRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """批量 upsert：客户端幂等键 result_id 已存在则整行覆盖 payload。"""
    for item in request.results:
        row = (
            db.query(MockExamResult)
            .filter(MockExamResult.user_id == user.id, MockExamResult.result_id == item.id)
            .first()
        )
        if row:
            row.payload = item.payload
            row.year = item.year
        else:
            db.add(
                MockExamResult(user_id=user.id, result_id=item.id, year=item.year, payload=item.payload)
            )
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