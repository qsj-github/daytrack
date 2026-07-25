from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from sqlalchemy import and_
from pydantic import BaseModel, Field, field_validator
from typing import List, Optional
from datetime import datetime, timezone
from models import PracticeRecord, get_db
from auth import get_current_user, User
from rate_limit import RateLimiter

router = APIRouter(prefix="/api/sync", tags=["sync"])

_sync_limiter = RateLimiter(window_seconds=60, max_requests=10, name="sync:user")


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
        db.add(db_record)
        inserted += 1

    db.commit()
    return {"status": "success", "inserted": inserted, "skipped": skipped, "updated": updated}
