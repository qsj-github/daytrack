from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from pydantic import BaseModel
from typing import List, Optional
from datetime import datetime
from models import PracticeRecord, get_db
from auth import get_current_user, User

router = APIRouter(prefix="/api/sync", tags=["sync"])


class PracticeRecordSync(BaseModel):
    question_id: str
    subject: str
    is_correct: bool
    answered_at: Optional[int] = None
    data: dict = {}


class SyncRequest(BaseModel):
    records: List[PracticeRecordSync]


@router.post("/practice")
def sync_practice_records(
    req: SyncRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    synced = 0
    for record in req.records:
        answered_at = datetime.fromtimestamp(record.answered_at / 1000) if record.answered_at is not None else datetime.utcnow()
        db_record = PracticeRecord(
            user_id=current_user.username,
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
