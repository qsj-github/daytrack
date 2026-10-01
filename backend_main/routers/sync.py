import json

from fastapi import APIRouter, Depends, HTTPException, Query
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
            # 错因标签补写：记录首次上报时 AI 诊断可能尚未完成（data 无 errorGenes），
            # 诊断结束后客户端会把记录重推（syncStatus 置回 pending）；此处仅补写
            # data.errorGenes，其余字段维持 insert-only 语义（不覆盖本地权威数据）。
            incoming_genes = record.data.get("errorGenes") if isinstance(record.data, dict) else None
            if record.client_id and isinstance(incoming_genes, list) and incoming_genes:
                merged = dict(existing.data or {})
                if merged.get("errorGenes") != incoming_genes:
                    merged["errorGenes"] = incoming_genes
                    existing.data = merged
                    updated += 1
                    continue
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


# 下行拉取限流：独立 scope，避免与上行 sync_user（10次/60s）互相挤占额度
_pull_limiter = DBRateLimiter(scope="sync_pull", window_seconds=60, max_requests=10)


@router.delete("/practice/{client_id}")
def delete_practice_record(
    client_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """删除单条练习记录（按 user_id + client_id 隔离，不存在时 deleted=0，幂等）。

    前端删除本地记录后写入墓碑队列并重试本端点，清除服务端残留副本，
    防止下行拉取的"补缺失"逻辑复活已删除的记录（与 mock-exam 删除语义一致）。
    上行限流 scope 与上报共用（同属写路径）。
    """
    if len(client_id) > 128:
        raise HTTPException(status_code=422, detail="client_id too long")
    _check_sync_rate_limit(current_user.id)
    deleted = (
        db.query(PracticeRecord)
        .filter(
            and_(
                PracticeRecord.user_id == current_user.id,
                PracticeRecord.client_id == client_id,
            )
        )
        .delete(synchronize_session=False)
    )
    db.commit()
    return {"ok": True, "deleted": deleted}


@router.get("/practice")
def pull_practice_records(
    after_id: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=200),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """下行拉取当前用户的练习记录（游标增量翻页）。

    practice_records 为纯追加表（无更新/删除），自增 id 直接作游标：
    客户端携带上次返回的 last_id 续拉，has_more=false 表示已到尽头。
    仅返回 current_user 自己的记录，越权不可见。
    """
    _pull_limiter.check(
        str(current_user.id),
        raise_exc=lambda: HTTPException(status_code=429, detail="拉取过于频繁，请稍后再试"),
    )
    rows = (
        db.query(PracticeRecord)
        .filter(
            and_(
                PracticeRecord.user_id == current_user.id,
                PracticeRecord.id > after_id,
            )
        )
        .order_by(PracticeRecord.id.asc())
        .limit(limit)
        .all()
    )
    return {
        "records": [
            {
                "id": r.id,
                "client_id": r.client_id,
                "question_id": r.question_id,
                "subject": r.subject,
                "is_correct": r.is_correct,
                # 存储为 naive UTC（上行时 fromtimestamp 后 replace(tzinfo=None)），
                # 此处按 UTC 还原为 epoch ms，与上行线格式对齐
                "answered_at": int(r.answered_at.replace(tzinfo=timezone.utc).timestamp() * 1000) if r.answered_at else None,
                "data": r.data or {},
            }
            for r in rows
        ],
        "has_more": len(rows) == limit,
        "last_id": rows[-1].id if rows else after_id,
    }
