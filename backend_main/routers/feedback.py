"""Bug 反馈 router。"""
from datetime import datetime, timedelta
from typing import Literal

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, field_validator
from sqlalchemy.orm import Session

from auth import get_current_user, require_admin
from models import Feedback, User, get_db
from rate_limit_headers import rate_limit_exception

router = APIRouter(prefix="/api", tags=["feedback"])


class FeedbackCreate(BaseModel):
    content: str

    @field_validator("content")
    @classmethod
    def validate_content(cls, v: str) -> str:
        v = v.strip()
        if len(v) < 5:
            raise ValueError("反馈内容至少 5 字")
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
        oldest = (
            db.query(Feedback.created_at)
            .filter(Feedback.user_id == user_id, Feedback.created_at >= one_hour_ago)
            .order_by(Feedback.created_at.asc())
            .limit(1)
            .scalar()
        )
        reset_at = (
            oldest + timedelta(hours=1)
            if oldest is not None
            else datetime.utcnow() + timedelta(hours=1)
        )
        raise rate_limit_exception(
            "提交过于频繁，请1小时后再试",
            2,
            max(0, 2 - recent_count),
            reset_at,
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
        # 存储原始文本，XSS 转义由渲染层（前端 React 文本节点）负责，
        # 避免入库转义导致管理员看到双重转义文本且无法复用原始内容。
        content=req.content,
    )
    db.add(feedback)
    db.commit()
    db.refresh(feedback)

    return {"id": feedback.id, "created_at": feedback.created_at.isoformat()}


class FeedbackOut(BaseModel):
    id: int
    user_id: int
    username: str
    content: str
    created_at: str


class FeedbackListResponse(BaseModel):
    items: list[FeedbackOut]
    total: int
    page: int
    pageSize: int


@router.get("/admin/feedback")
def list_feedback(
    range: Literal["today", "7d", "30d", "all"] = Query("7d"),
    page: int = Query(1, ge=1),
    pageSize: int = Query(20, ge=1, le=50),
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    now = datetime.utcnow()
    if range == "today":
        start = now.replace(hour=0, minute=0, second=0, microsecond=0)
    elif range == "7d":
        start = now - timedelta(days=7)
    elif range == "30d":
        start = now - timedelta(days=30)
    else:  # all
        start = None

    query = db.query(Feedback)
    if start is not None:
        query = query.filter(Feedback.created_at >= start)

    total = query.count()
    items = (
        query.order_by(Feedback.created_at.desc())
        .offset((page - 1) * pageSize)
        .limit(pageSize)
        .all()
    )

    return {
        "items": [
            {
                "id": f.id,
                "user_id": f.user_id,
                "username": f.username,
                "content": f.content,
                "created_at": f.created_at.isoformat() if f.created_at else None,
            }
            for f in items
        ],
        "total": total,
        "page": page,
        "pageSize": pageSize,
    }
