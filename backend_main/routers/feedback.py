"""Bug 反馈 router。"""
from datetime import datetime, timedelta
from html import escape

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, field_validator
from sqlalchemy.orm import Session

from auth import get_current_user
from models import Feedback, User, get_db

router = APIRouter(prefix="/api", tags=["feedback"])


class FeedbackCreate(BaseModel):
    content: str

    @field_validator("content")
    @classmethod
    def validate_content(cls, v: str) -> str:
        v = v.strip()
        if len(v) < 30:
            raise ValueError("反馈内容至少 30 字")
        if len(v) > 500:
            raise ValueError("反馈内容不能超过 500 字")
        return v


def _check_rate_limit(user_id: int, db: Session) -> None:
    """每用户每小时最多提交 2 条反馈。"""
    one_hour_ago = datetime.utcnow() - timedelta(hours=1)
    recent_count = (
        db.query(Feedback)
        .filter(Feedback.user_id == user_id, Feedback.created_at >= one_hour_ago)
        .count()
    )
    if recent_count >= 2:
        raise HTTPException(
            status_code=429,
            detail="提交过于频繁，请1小时后再试",
        )


@router.post("/feedback")
def submit_feedback(
    req: FeedbackCreate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    _check_rate_limit(user.id, db)

    feedback = Feedback(
        user_id=user.id,
        username=user.username,
        content=escape(req.content),  # HTML 转义防 XSS
    )
    db.add(feedback)
    db.commit()
    db.refresh(feedback)

    return {"id": feedback.id, "created_at": feedback.created_at.isoformat()}
