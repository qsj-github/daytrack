from fastapi import APIRouter, Depends, HTTPException, Query, Request
from sqlalchemy.orm import Session
from sqlalchemy import func
from pydantic import BaseModel
from typing import Optional
from models import User, KnowledgeNode, AdminAuditLog, get_db, record_admin_audit
from auth import require_admin

router = APIRouter(prefix="/api/admin", tags=["admin"])


def _get_client_ip(request: Request) -> str | None:
    """获取客户端真实 IP。"""
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else None


def _escape_like(value: str) -> str:
    """Escape LIKE wildcards to prevent injection."""
    return value.replace('\\', '\\\\').replace('%', '\\%').replace('_', '\\_')


class UserStatusUpdate(BaseModel):
    is_active: bool


class KnowledgeNodeCreate(BaseModel):
    subject: str
    node_id: str
    label: str
    parent_id: Optional[str] = None
    level: int = 0
    chapter: Optional[str] = None


class KnowledgeNodeUpdate(BaseModel):
    label: str


@router.get("/stats")
def get_stats(admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    total_users = db.query(func.count(User.id)).scalar()
    active_users = db.query(func.count(User.id)).filter(User.is_active == True).scalar()
    admin_users = db.query(func.count(User.id)).filter(User.is_admin == True).scalar()
    return {
        "total_users": total_users,
        "active_users": active_users,
        "admin_users": admin_users,
        "total_questions": 0,
    }


@router.get("/users")
def list_users(
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    search: Optional[str] = Query(None, max_length=64),
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    query = db.query(User)
    if search:
        escaped = _escape_like(search)
        query = query.filter(
            (User.username.contains(escaped, escape='\\'))
            | (User.nickname.contains(escaped, escape='\\'))
        )
    total = query.count()
    users = query.offset(skip).limit(limit).all()
    return {
        "users": [
            {
                "id": u.id,
                "username": u.username,
                "nickname": u.nickname,
                "is_admin": u.is_admin,
                "is_active": u.is_active,
                "created_at": u.created_at.isoformat() if u.created_at else None,
            }
            for u in users
        ],
        "total": total,
    }


@router.put("/users/{user_id}/status")
def update_user_status(
    user_id: int,
    req: UserStatusUpdate,
    request: Request,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    if user.id == admin.id:
        raise HTTPException(status_code=400, detail="Cannot disable yourself")
    old_status = user.is_active
    user.is_active = req.is_active
    record_admin_audit(
        db, admin.id, admin.username,
        action="update_user_status",
        target_type="user",
        target_id=str(user_id),
        detail={"old_is_active": old_status, "new_is_active": req.is_active, "target_username": user.username},
        ip_address=_get_client_ip(request),
    )
    db.commit()
    return {"status": "success"}


@router.get("/knowledge-tree")
def list_knowledge_tree(
    subject: Optional[str] = None,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    query = db.query(KnowledgeNode)
    if subject:
        query = query.filter(KnowledgeNode.subject == subject)
    nodes = query.all()
    return [
        {
            "id": n.node_id,
            "subject": n.subject,
            "label": n.label,
            "parent_id": n.parent_id,
            "level": n.level,
            "chapter": n.chapter,
        }
        for n in nodes
    ]


@router.post("/knowledge-tree")
def create_knowledge_node(
    req: KnowledgeNodeCreate,
    request: Request,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    existing = db.query(KnowledgeNode).filter(KnowledgeNode.node_id == req.node_id).first()
    if existing:
        raise HTTPException(status_code=400, detail="Node ID already exists")
    node = KnowledgeNode(**req.model_dump())
    db.add(node)
    record_admin_audit(
        db, admin.id, admin.username,
        action="create_knowledge_node",
        target_type="knowledge_node",
        target_id=req.node_id,
        detail=req.model_dump(),
        ip_address=_get_client_ip(request),
    )
    db.commit()
    return {"status": "success", "node_id": node.node_id}


@router.put("/knowledge-tree/{node_id}")
def update_knowledge_node(
    node_id: str,
    req: KnowledgeNodeUpdate,
    request: Request,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    node = db.query(KnowledgeNode).filter(KnowledgeNode.node_id == node_id).first()
    if not node:
        raise HTTPException(status_code=404, detail="Node not found")
    old_label = node.label
    node.label = req.label
    record_admin_audit(
        db, admin.id, admin.username,
        action="update_knowledge_node",
        target_type="knowledge_node",
        target_id=node_id,
        detail={"old_label": old_label, "new_label": req.label},
        ip_address=_get_client_ip(request),
    )
    db.commit()
    return {"status": "success"}


@router.delete("/knowledge-tree/{node_id}")
def delete_knowledge_node(
    node_id: str,
    request: Request,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    node = db.query(KnowledgeNode).filter(KnowledgeNode.node_id == node_id).first()
    if not node:
        raise HTTPException(status_code=404, detail="Node not found")
    node_info = {"node_id": node.node_id, "label": node.label, "subject": node.subject}
    db.delete(node)
    record_admin_audit(
        db, admin.id, admin.username,
        action="delete_knowledge_node",
        target_type="knowledge_node",
        target_id=node_id,
        detail=node_info,
        ip_address=_get_client_ip(request),
    )
    db.commit()
    return {"status": "success"}


@router.get("/audit-logs")
def list_audit_logs(
    skip: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=200),
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """查询管理员操作审计日志。"""
    query = db.query(AdminAuditLog).order_by(AdminAuditLog.created_at.desc())
    total = query.count()
    logs = query.offset(skip).limit(limit).all()
    return {
        "logs": [
            {
                "id": l.id,
                "admin_username": l.admin_username,
                "action": l.action,
                "target_type": l.target_type,
                "target_id": l.target_id,
                "detail": l.detail,
                "ip_address": l.ip_address,
                "created_at": l.created_at.isoformat() if l.created_at else None,
            }
            for l in logs
        ],
        "total": total,
    }
