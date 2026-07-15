from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from pydantic import BaseModel, field_validator
from typing import List, Optional
from datetime import datetime
from models import PracticeRecord, get_db
from auth import get_current_user, User
# 【M-1】使用公共限流器，消除与 auth.py 的重复实现
from rate_limit import RateLimiter

router = APIRouter(prefix="/api/sync", tags=["sync"])

# 同步接口频率限制：每用户每分钟最多10次
_sync_limiter = RateLimiter(window_seconds=60, max_requests=10, name="sync:user")


def _check_sync_rate_limit(user_id: int) -> None:
    # 【M-5】内存限流器 key 保持字符串（dict key 可任意类型，但为统一语义用 str(id)）
    _sync_limiter.check(
        str(user_id),
        raise_exc=lambda: HTTPException(status_code=429, detail="同步请求过于频繁，请稍后再试"),
    )


class PracticeRecordSync(BaseModel):
    question_id: str
    subject: str
    is_correct: bool
    answered_at: Optional[int] = None
    data: dict = {}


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
    synced = 0
    for record in req.records:
        answered_at = datetime.fromtimestamp(record.answered_at / 1000) if record.answered_at is not None else datetime.utcnow()
        db_record = PracticeRecord(
            # 【M-5】统一使用整数 user.id（与 LLMUsage/Feedback 表保持一致）
            user_id=current_user.id,
            question_id=record.question_id,
            subject=record.subject,
            is_correct=record.is_correct,
            answered_at=answered_at,
            data=record.data,
        )
        db.add(db_record)
        synced += 1

    db.commit()
    return {"status": "success", "synced": synced}
