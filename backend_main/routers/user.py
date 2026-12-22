"""用户数据管理路由：数据导出和账户删除。"""
import logging
from datetime import datetime
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session
from typing import Dict, Any

from models import (
    User, PracticeRecord, LLMUsage, Feedback, RefreshToken,
    SyncedEntity, MockExamResult, ErrorReport, get_db, AdminAuditLog,
)
from auth import get_current_user, verify_password
from config import ENABLE_DATA_EXPORT, ENABLE_ACCOUNT_DELETION

logger = logging.getLogger("daytrack.user")

router = APIRouter(prefix="/api/user", tags=["user"])


class DeleteAccountRequest(BaseModel):
    password: str = Field(..., min_length=1, max_length=128)


@router.get("/export")
def export_user_data(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """导出当前用户的所有数据（GDPR 合规）。"""
    if not ENABLE_DATA_EXPORT:
        raise HTTPException(status_code=403, detail="数据导出功能暂未开放")

    user_id = current_user.id

    records = db.query(PracticeRecord).filter(PracticeRecord.user_id == user_id).all()
    llm_usages = db.query(LLMUsage).filter(LLMUsage.user_id == user_id).all()
    feedbacks = db.query(Feedback).filter(Feedback.user_id == user_id).all()
    entities = db.query(SyncedEntity).filter(SyncedEntity.user_id == user_id).all()

    export_data: Dict[str, Any] = {
        "exported_at": datetime.utcnow().isoformat() + "Z",
        "user": {
            "id": current_user.id,
            "username": current_user.username,
            "nickname": current_user.nickname,
            "created_at": current_user.created_at.isoformat() if current_user.created_at else None,
            "is_paid": current_user.is_paid,
            "paid_until": current_user.paid_until.isoformat() if current_user.paid_until else None,
        },
        "practice_records": [
            {
                "id": r.id,
                "question_id": r.question_id,
                "subject": r.subject,
                "is_correct": r.is_correct,
                "answered_at": r.answered_at.isoformat() if r.answered_at else None,
                "data": r.data,
                "client_id": r.client_id,
            }
            for r in records
        ],
        "llm_usage_summary": {
            "total_calls": len(llm_usages),
            "by_endpoint": {},
        },
        "feedbacks": [
            {
                "id": f.id,
                "content": f.content,
                "created_at": f.created_at.isoformat() if f.created_at else None,
            }
            for f in feedbacks
        ],
        # 跨端同步的可变实体（补弱计划/题目笔记/题目标记），含墓碑行以保真导出
        "synced_entities": [
            {
                "entity_type": e.entity_type,
                "client_id": e.client_id,
                "payload": e.payload,
                "updated_at": e.client_updated_at,
                "deleted": e.deleted,
            }
            for e in entities
        ],
    }

    endpoint_counts: Dict[str, int] = {}
    for u in llm_usages:
        endpoint_counts[u.endpoint] = endpoint_counts.get(u.endpoint, 0) + 1
    export_data["llm_usage_summary"]["by_endpoint"] = endpoint_counts

    return JSONResponse(
        content=export_data,
        headers={
            "Content-Disposition": f'attachment; filename="daytrack-export-{user_id}.json"',
        },
    )


@router.delete("")
def delete_account(
    req: DeleteAccountRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """永久删除当前用户账户及其所有数据（GDPR 合规）。

    需要密码重新认证，防止 JWT 劫持导致账户被恶意删除。
    """
    if not ENABLE_ACCOUNT_DELETION:
        raise HTTPException(status_code=403, detail="账户删除功能暂未开放")

    if not verify_password(req.password, current_user.password_hash):
        raise HTTPException(status_code=401, detail="密码不正确")

    user_id = current_user.id
    username_snapshot = current_user.username

    if current_user.is_admin:
        other_active_admins = db.query(User).filter(
            User.is_admin == True,
            User.is_active == True,
            User.id != user_id,
        ).count()
        if other_active_admins == 0:
            raise HTTPException(
                status_code=400,
                detail="无法删除最后一个活跃管理员账户。请先指定另一个活跃管理员。"
            )

    db.query(RefreshToken).filter(RefreshToken.user_id == user_id).delete(synchronize_session=False)
    db.query(LLMUsage).filter(LLMUsage.user_id == user_id).delete(synchronize_session=False)
    db.query(Feedback).filter(Feedback.user_id == user_id).delete(synchronize_session=False)
    db.query(PracticeRecord).filter(PracticeRecord.user_id == user_id).delete(synchronize_session=False)
    db.query(SyncedEntity).filter(SyncedEntity.user_id == user_id).delete(synchronize_session=False)
    db.query(MockExamResult).filter(MockExamResult.user_id == user_id).delete(synchronize_session=False)
    db.query(ErrorReport).filter(ErrorReport.user_id == user_id).delete(synchronize_session=False)
    db.delete(current_user)

    log = AdminAuditLog(
        admin_id=user_id,
        admin_username=username_snapshot,
        action="delete_account",
        target_type="user",
        target_id=str(user_id),
        detail={"username": username_snapshot, "self_deleted": True},
    )
    db.add(log)
    db.commit()

    logger.info("User %s (id=%d) deleted their own account", username_snapshot, user_id)

    return {"status": "success", "message": "账户已永久删除"}
