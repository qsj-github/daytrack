from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from sqlalchemy import func
from pydantic import BaseModel
from typing import Optional
from models import User, KnowledgeNode, get_db
from auth import require_admin

router = APIRouter(prefix="/api/admin", tags=["admin"])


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
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    if user.id == admin.id:
        raise HTTPException(status_code=400, detail="Cannot disable yourself")
    user.is_active = req.is_active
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
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    existing = db.query(KnowledgeNode).filter(KnowledgeNode.node_id == req.node_id).first()
    if existing:
        raise HTTPException(status_code=400, detail="Node ID already exists")
    node = KnowledgeNode(**req.model_dump())
    db.add(node)
    db.commit()
    return {"status": "success", "node_id": node.node_id}


@router.put("/knowledge-tree/{node_id}")
def update_knowledge_node(
    node_id: str,
    req: KnowledgeNodeUpdate,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    node = db.query(KnowledgeNode).filter(KnowledgeNode.node_id == node_id).first()
    if not node:
        raise HTTPException(status_code=404, detail="Node not found")
    node.label = req.label
    db.commit()
    return {"status": "success"}


@router.delete("/knowledge-tree/{node_id}")
def delete_knowledge_node(
    node_id: str,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    node = db.query(KnowledgeNode).filter(KnowledgeNode.node_id == node_id).first()
    if not node:
        raise HTTPException(status_code=404, detail="Node not found")
    db.delete(node)
    db.commit()
    return {"status": "success"}
