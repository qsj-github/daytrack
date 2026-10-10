import json
import time

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from sqlalchemy import and_
from sqlalchemy.exc import IntegrityError
from pydantic import BaseModel, Field, field_validator
from typing import List, Optional, Tuple
from datetime import datetime, timezone
from models import PracticeRecord, SyncedEntity, get_db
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
            # 同一 client_id 行是客户端权威数据。两类增量放行（其余 insert-only）：
            # 1) 错因标签补写：记录首次上报时 AI 诊断可能尚未完成（data 无 errorGenes），
            #    诊断结束后客户端会把记录重推（syncStatus 置回 pending）；
            # 2) SM-2 复习状态跨端合并：闪卡评分/复习后 lastReviewedAt 更新，按 LWW
            #    新者胜整行替换 data（换设备拉取后复习进度恢复）；基因"有则随行、无则保留"，
            #    防止晚到诊断因复习重推而丢失。双方均无 lastReviewedAt 的普通记录行为不变。
            incoming_genes = record.data.get("errorGenes") if isinstance(record.data, dict) else None
            existing_genes = existing.data.get("errorGenes") if isinstance(existing.data, dict) else None
            incoming_lra = record.data.get("lastReviewedAt") if isinstance(record.data, dict) else None
            existing_lra = existing.data.get("lastReviewedAt") if isinstance(existing.data, dict) else None
            # 缺失/非法的 lastReviewedAt 视为 0：从未复习的普通作答记录双方均为 0，
            # 走原 genes/skipped 路径（存量行为不变）
            incoming_ms = incoming_lra if isinstance(incoming_lra, int) and not isinstance(incoming_lra, bool) else 0
            existing_ms = existing_lra if isinstance(existing_lra, int) and not isinstance(existing_lra, bool) else 0
            sm2_newer = incoming_ms > existing_ms
            genes_changed = (
                isinstance(incoming_genes, list) and incoming_genes
                and incoming_genes != existing_genes
            )
            if sm2_newer:
                merged = dict(record.data)
                if not (isinstance(incoming_genes, list) and incoming_genes) \
                        and isinstance(existing_genes, list) and existing_genes:
                    merged["errorGenes"] = existing_genes
                existing.data = merged
                updated += 1
                continue
            if record.client_id and genes_changed:
                merged = dict(existing.data or {})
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


# ──────────────────── 可变学习实体同步（weakPlans / questionNotes / questionMarks） ────────────────────
#
# 与 practice_records（纯追加、insert-only）不同，这三类实体会被更新与删除：
# - 冲突裁决走 LWW（client_updated_at 新者胜）：迟到的旧写入按 stale 跳过，
#   由拉取端按 updated_at 收敛，不回环覆盖其他设备的新版本；
# - 删除为软墓碑：晚于墓碑的写入可复活该行（典型场景：取消收藏后重新收藏），
#   对不存在的 client_id 也落墓碑，防并发窗口内的上行写入绕过删除；
# - 逐条校验、逐条返回结果（invalid 不影响同批其余条目），客户端无需毒丸二分。

ENTITY_TYPES = ("weak_plan", "question_note", "question_mark")
MAX_ENTITY_PAYLOAD_BYTES = 64 * 1024
MAX_ENTITY_UPDATED_AT_SKEW_MS = 24 * 60 * 60 * 1000


def _entity_type_or_404(entity_type: str) -> str:
    if entity_type not in ENTITY_TYPES:
        raise HTTPException(status_code=404, detail=f"unknown entity type: {entity_type}")
    return entity_type


def _validate_entity_item(item: dict) -> Tuple[Optional[Tuple[str, int, dict]], Optional[str]]:
    """校验单个实体条目，返回 ((client_id, updated_at, payload), None) 或 (None, 错误原因)。"""
    if not isinstance(item, dict):
        return None, "item must be an object"
    client_id = item.get("client_id")
    if not isinstance(client_id, str) or not (1 <= len(client_id) <= 128):
        return None, "client_id must be a string of 1-128 chars"
    updated_at = item.get("updated_at")
    if not isinstance(updated_at, int) or isinstance(updated_at, bool) or updated_at < 0:
        return None, "updated_at must be a non-negative integer (epoch ms)"
    if updated_at > int(time.time() * 1000) + MAX_ENTITY_UPDATED_AT_SKEW_MS:
        return None, "updated_at is too far in the future"
    payload = item.get("payload", {})
    if not isinstance(payload, dict):
        return None, "payload must be an object"
    try:
        serialized = json.dumps(payload, ensure_ascii=False)
    except (TypeError, ValueError):
        return None, "payload must be JSON-serializable"
    if len(serialized.encode("utf-8")) > MAX_ENTITY_PAYLOAD_BYTES:
        return None, "payload too large (max 64KB per entity)"
    return (client_id, updated_at, payload), None


class EntitySyncRequest(BaseModel):
    """items 为原始 dict：逐条手工校验并逐条返回结果，避免整批 422
    （一条非法条目不拖累同批其余条目，客户端按 status 落 synced/failed）。"""

    items: List[dict]

    @field_validator("items")
    @classmethod
    def _v_items_count(cls, v: List[dict]) -> List[dict]:
        if len(v) > 100:
            raise ValueError("单次最多同步100条实体")
        return v


@router.post("/entities/{entity_type}")
def upsert_entities(
    entity_type: str,
    req: EntitySyncRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    _check_sync_rate_limit(current_user.id)
    etype = _entity_type_or_404(entity_type)
    accepted = 0
    stale = 0
    invalid = 0
    results: List[dict] = []

    for item in req.items:
        parsed, err = _validate_entity_item(item)
        if parsed is None:
            invalid += 1
            bad_id = item.get("client_id") if isinstance(item, dict) else None
            results.append({
                "client_id": bad_id[:128] if isinstance(bad_id, str) else "",
                "status": "invalid",
                "reason": err,
            })
            continue
        client_id, updated_at, payload = parsed
        existing = db.query(SyncedEntity).filter(
            and_(
                SyncedEntity.user_id == current_user.id,
                SyncedEntity.entity_type == etype,
                SyncedEntity.client_id == client_id,
            )
        ).first()
        if existing:
            if updated_at < existing.client_updated_at:
                stale += 1
                results.append({"client_id": client_id, "status": "stale"})
                continue
            existing.payload = payload
            existing.client_updated_at = updated_at
            existing.deleted = False  # 晚于墓碑的写入复活该行
        else:
            row = SyncedEntity(
                user_id=current_user.id,
                entity_type=etype,
                client_id=client_id,
                payload=payload,
                client_updated_at=updated_at,
                deleted=False,
            )
            try:
                # savepoint 兜底并发首写竞争：唯一约束冲突仅回滚本条，
                # 该 id 的胜出行已由并发请求写入，本条按 stale 处理，拉取端收敛
                with db.begin_nested():
                    db.add(row)
            except IntegrityError:
                stale += 1
                results.append({"client_id": client_id, "status": "stale"})
                continue
        accepted += 1
        results.append({"client_id": client_id, "status": "accepted"})

    db.commit()
    return {"status": "success", "accepted": accepted, "stale": stale, "invalid": invalid, "results": results}


@router.post("/entities/{entity_type}/delete")
def delete_entities(
    entity_type: str,
    req: EntitySyncRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """批量打删除墓碑（items 同上行格式，payload 被忽略并清空）。"""
    _check_sync_rate_limit(current_user.id)
    etype = _entity_type_or_404(entity_type)
    accepted = 0
    stale = 0
    invalid = 0
    results: List[dict] = []

    for item in req.items:
        parsed, err = _validate_entity_item(item)
        if parsed is None:
            invalid += 1
            bad_id = item.get("client_id") if isinstance(item, dict) else None
            results.append({
                "client_id": bad_id[:128] if isinstance(bad_id, str) else "",
                "status": "invalid",
                "reason": err,
            })
            continue
        client_id, updated_at, _payload = parsed
        existing = db.query(SyncedEntity).filter(
            and_(
                SyncedEntity.user_id == current_user.id,
                SyncedEntity.entity_type == etype,
                SyncedEntity.client_id == client_id,
            )
        ).first()
        if existing:
            if updated_at < existing.client_updated_at:
                stale += 1
                results.append({"client_id": client_id, "status": "stale"})
                continue
            existing.deleted = True
            existing.client_updated_at = updated_at
            existing.payload = {}  # 墓碑行不留载荷，省空间
        else:
            row = SyncedEntity(
                user_id=current_user.id,
                entity_type=etype,
                client_id=client_id,
                payload={},
                client_updated_at=updated_at,
                deleted=True,
            )
            try:
                with db.begin_nested():
                    db.add(row)
            except IntegrityError:
                stale += 1
                results.append({"client_id": client_id, "status": "stale"})
                continue
        accepted += 1
        results.append({"client_id": client_id, "status": "accepted"})

    db.commit()
    return {"status": "success", "accepted": accepted, "stale": stale, "invalid": invalid, "results": results}


@router.get("/entities/{entity_type}")
def pull_entities(
    entity_type: str,
    after_id: int = Query(0, ge=0),
    limit: int = Query(200, ge=1, le=200),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """下行拉取实体（含墓碑行）。

    墓碑必须回传：其他设备的删除靠 deleted 行传播，拉取端据 deleted 删本地；
    游标推进覆盖墓碑行，之后不再重放。仅返回 current_user 自己的行。
    """
    etype = _entity_type_or_404(entity_type)
    _pull_limiter.check(
        str(current_user.id),
        raise_exc=lambda: HTTPException(status_code=429, detail="拉取过于频繁，请稍后再试"),
    )
    rows = (
        db.query(SyncedEntity)
        .filter(
            and_(
                SyncedEntity.user_id == current_user.id,
                SyncedEntity.entity_type == etype,
                SyncedEntity.id > after_id,
            )
        )
        .order_by(SyncedEntity.id.asc())
        .limit(limit)
        .all()
    )
    return {
        "items": [
            {
                "id": r.id,
                "client_id": r.client_id,
                "payload": r.payload or {},
                "updated_at": r.client_updated_at,
                "deleted": bool(r.deleted),
            }
            for r in rows
        ],
        "has_more": len(rows) == limit,
        "last_id": rows[-1].id if rows else after_id,
    }
