import json

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from sqlalchemy import and_
from sqlalchemy.exc import IntegrityError
from pydantic import BaseModel, Field, field_validator
from typing import List, Optional
from datetime import datetime, timezone
from models import PracticeRecord, get_db
from auth import get_current_user, User
from db_rate_limit import DBRateLimiter

router = APIRouter(prefix="/api/sync", tags=["sync"])

_sync_limiter = DBRateLimiter(scope="sync_user", window_seconds=60, max_requests=10)

# 单条记录 data 字段序列化后的大小上限（64KB）：
# 无上限时注册用户可持续写入超大 payload 耗尽磁盘/内存，导致全站写入端点 500
MAX_RECORD_DATA_BYTES = 64 * 1024
# answered_at 上限（当前时间 + 1 天），拦截会导致 fromtimestamp OverflowError 的超大值
MAX_ANSWERED_AT_SKEW_MS = 24 * 60 * 60 * 1000


def _check_sync_rate_limit(user_id: int) -> None:
    _sync_limiter.check(
        str(user_id),
        raise_exc=lambda: HTTPException(status_code=429, detail="同步请求过于频繁，请稍后再试"),
    )


class PracticeRecordSync(BaseModel):
    question_id: str = Field(..., min_length=1, max_length=128)
    subject: str = Field(..., min_length=1, max_length=64)
    is_correct: bool
    answered_at: Optional[int] = Field(None, ge=0)
    data: dict = Field(default_factory=dict)
    client_id: Optional[str] = Field(None, max_length=128)

    @field_validator('answered_at')
    @classmethod
    def _v_answered_at(cls, v: Optional[int]) -> Optional[int]:
        if v is not None:
            import time
            if v > int(time.time() * 1000) + MAX_ANSWERED_AT_SKEW_MS:
                raise ValueError('answered_at is too far in the future')
        return v

    @field_validator('data')
    @classmethod
    def _v_data_size(cls, v: dict) -> dict:
        try:
            serialized = json.dumps(v, ensure_ascii=False)
        except (TypeError, ValueError):
            raise ValueError('data must be JSON-serializable')
        if len(serialized.encode('utf-8')) > MAX_RECORD_DATA_BYTES:
            raise ValueError('data field too large (max 64KB per record)')
        return v


class SyncRequest(BaseModel):
    records: List[PracticeRecordSync]

    @field_validator('records')
    @classmethod
    def validate_records(cls, v: List[PracticeRecordSync]) -> List[PracticeRecordSync]:
        if len(v) > 100:
            raise ValueError("单次最多同步100条记录")
        return v


@router.post("/practice")
def sync_practice_records(
    req: SyncRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    _check_sync_rate_limit(current_user.id)
    inserted = 0
    skipped = 0
    updated = 0

    for record in req.records:
        answered_at = datetime.fromtimestamp(record.answered_at / 1000, tz=timezone.utc).replace(tzinfo=None) if record.answered_at is not None else datetime.utcnow()

        existing = None
        if record.client_id:
            existing = db.query(PracticeRecord).filter(
                and_(
                    PracticeRecord.user_id == current_user.id,
                    PracticeRecord.client_id == record.client_id,
                )
            ).first()

        if existing is None:
            existing = db.query(PracticeRecord).filter(
                and_(
                    PracticeRecord.user_id == current_user.id,
                    PracticeRecord.question_id == record.question_id,
                    PracticeRecord.answered_at == answered_at,
                )
            ).first()

        if existing:
            skipped += 1
            continue

        db_record = PracticeRecord(
            user_id=current_user.id,
            question_id=record.question_id,
            subject=record.subject,
            is_correct=record.is_correct,
            answered_at=answered_at,
            data=record.data,
            client_id=record.client_id,
        )
        try:
            # 用 savepoint 触发 (user_id, client_id) 部分唯一约束：
            # begin_nested 内部 flush 在唯一冲突时抛 IntegrityError，
            # 仅回滚当前这条而保留本事务其它已 flush 的记录。
            with db.begin_nested():
                db.add(db_record)
        except IntegrityError:
            skipped += 1
            continue
        inserted += 1

    db.commit()
    return {"status": "success", "inserted": inserted, "skipped": skipped, "updated": updated}
