from typing import Optional, Tuple
import hashlib
import re
from sqlalchemy import create_engine, BigInteger, Column, Integer, String, Boolean, DateTime, Text, JSON, func, text, event, UniqueConstraint
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.orm import sessionmaker, Session
from datetime import datetime, timedelta, timezone
from config import (
    DATABASE_URL,
    ENABLE_PAYMENT,
    FREE_RATE_LIMIT_PER_MINUTE,
    PAID_RATE_LIMIT_PER_MINUTE,
    FREE_DAILY_LIMIT,
    PAID_DAILY_LIMIT,
    SCORING_RATE_LIMIT_PER_MINUTE,
    SCORING_DAILY_LIMIT_FREE,
    SCORING_DAILY_LIMIT_PAID,
)

engine = create_engine(DATABASE_URL, connect_args={"check_same_thread": False, "timeout": 30})
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


@event.listens_for(engine, "connect")
def _apply_sqlite_pragmas(dbapi_conn, connection_record):
    """每个新建连接都应用性能相关 PRAGMA。

    WAL 模式是持久化的（写入库文件），但仍在每个新连接初始化时显式设置，
    保证新库/新连接首次即处于 WAL；synchronous / busy_timeout / cache_size /
    temp_store 是连接级设置，必须在新连接上重放，否则连接池扩容/回收后会
    回落到默认值（如 synchronous=FULL、busy_timeout=0）。
    100 人档基线：WAL + synchronous=NORMAL + busy_timeout=30000 + cache_size=-16000（16MB）。
    """
    cursor = dbapi_conn.cursor()
    try:
        cursor.execute("PRAGMA journal_mode=WAL")
        cursor.execute("PRAGMA synchronous=NORMAL")
        cursor.execute("PRAGMA busy_timeout=30000")
        cursor.execute("PRAGMA cache_size=-16000")  # 16MB page cache
        cursor.execute("PRAGMA temp_store=MEMORY")
    finally:
        cursor.close()


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    username = Column(String, unique=True, index=True, nullable=False)
    nickname = Column(String, default="")
    password_hash = Column(String, nullable=False)
    is_admin = Column(Boolean, default=False)
    is_active = Column(Boolean, default=True)
    is_paid = Column(Boolean, default=False)
    paid_until = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)


class KnowledgeNode(Base):
    __tablename__ = "knowledge_nodes"

    id = Column(Integer, primary_key=True, index=True)
    subject = Column(String, index=True, nullable=False)
    node_id = Column(String, unique=True, nullable=False)
    label = Column(String, nullable=False)
    parent_id = Column(String, nullable=True)
    level = Column(Integer, default=0)
    chapter = Column(String, nullable=True)


class PracticeRecord(Base):
    __tablename__ = "practice_records"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, index=True, nullable=False)
    question_id = Column(String, nullable=False)
    subject = Column(String, nullable=False)
    is_correct = Column(Boolean, nullable=False)
    answered_at = Column(DateTime, default=datetime.utcnow)
    data = Column(JSON, default=dict)
    # 单列普通索引去掉，去重由 (user_id, client_id) 部分唯一索引负责（见 init_db）
    client_id = Column(String, nullable=True, index=False)


class MockExamResult(Base):
    """真题整卷模考成绩（云同步副本，payload 存前端 MockExamResult 全量）。"""

    __tablename__ = "mock_exam_results"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, index=True, nullable=False)
    result_id = Column(String, nullable=False)  # 前端 safeId，客户端幂等键
    year = Column(Integer, nullable=False)
    payload = Column(JSON, default=dict)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    __table_args__ = (
        UniqueConstraint("user_id", "result_id", name="uq_mock_exam_user_result"),
    )


class LLMUsage(Base):
    __tablename__ = "llm_usage"

    id = Column(Integer, primary_key=True, index=True)
    # 【M-5】user_id 统一为 Integer，关联 users.id
    user_id = Column(Integer, index=True, nullable=False)
    endpoint = Column(String, nullable=False)  # "chat" / "explain" / "questions" / "scoring"
    created_at = Column(DateTime, default=datetime.utcnow, index=True)


class SyncedEntity(Base):
    """跨端同步的可变学习实体（补弱计划 / 题目笔记 / 题目标记）。

    与 practice_records（纯追加、insert-only）不同，这三类实体会被更新与删除：
    - client_updated_at（客户端 epoch ms）承载 LWW 冲突裁决：迟到的旧写入按
      "新者胜"被跳过，晚于墓碑的新写入可复活该行（取消收藏后重新收藏）；
    - deleted 软删墓碑承载删除传播：下行拉取回传墓碑行，其他设备据此删本地。
    payload 存前端实体全量 JSON（约定含 updatedAt/createdAt 供拉取端比对版本）。
    """

    __tablename__ = "sync_entities"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, index=True, nullable=False)
    entity_type = Column(String(32), nullable=False)  # weak_plan / question_note / question_mark
    client_id = Column(String(128), nullable=False)   # 前端实体 id，幂等键
    payload = Column(JSON, default=dict)
    client_updated_at = Column(BigInteger, nullable=False)
    deleted = Column(Boolean, default=False, nullable=False)
    server_updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    __table_args__ = (
        UniqueConstraint("user_id", "entity_type", "client_id", name="uq_sync_entity_user_type_client"),
    )


class RateLimit(Base):
    """限流器 DB 存储（跨 worker 精确一致）。"""
    __tablename__ = "rate_limits"

    id = Column(Integer, primary_key=True, index=True)
    scope = Column(String(32), index=True, nullable=False)
    key = Column(String(128), nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow, index=True)


# 北京时间时区（UTC+8）
BEIJING_TZ = timezone(timedelta(hours=8))

# 各端点的额度消耗权重
ENDPOINT_COST = {
    "chat": 1,
    "explain": 1,
    "questions": 2,
    "search": 1,
    "batch-search": 1,
    "textbook": 1,
    "scoring": 1,  # 简答题评分
}

# 共享 RAG 限流/日额度窗口的端点（chat/explain 与纯检索/教材读取共用同一口径）
RAG_QUOTA_ENDPOINTS = ("chat", "explain", "questions", "search", "batch-search", "textbook")


def init_db():
    # SQLite WAL 模式：写读并发，避免多 worker 并发写偶发 "database is locked"
    with engine.connect() as conn:
        from sqlalchemy import text
        conn.execute(text("PRAGMA journal_mode=WAL;"))
        conn.execute(text("PRAGMA synchronous=NORMAL;"))
        conn.execute(text("PRAGMA busy_timeout=30000;"))
    Base.metadata.create_all(bind=engine)
    _migrate_user_columns()
    # 【M-5】启动时执行 user_id 字段类型统一与历史数据迁移（幂等）
    _migrate_user_id_columns()
    _migrate_refresh_token_hash()

    # 重建 practice_records 去重索引：(user_id, client_id) 部分唯一，仅 client_id 非空生效
    # 说明：SQLite create_all 对 UniqueConstraint 生成的是普通 UNIQUE（含 NULL，且不支持 WHERE），
    # 因此不用 ORM 复合约束，改由 DDL 显式建「部分唯一索引」以匹配"client_id 存在才去重"的业务语义。
    with engine.begin() as conn:
        conn.execute(text("DROP INDEX IF EXISTS ix_practice_records_client_id;"))
        conn.execute(text(
            "CREATE UNIQUE INDEX IF NOT EXISTS ix_uq_practice_user_client "
            "ON practice_records (user_id, client_id) "
            "WHERE client_id IS NOT NULL;"
        ))
        # llm_usage 窗口计数索引:配额原子扣减(try_consume_quota)的子查询走此索引
        conn.execute(text(
            "CREATE INDEX IF NOT EXISTS ix_llm_usage_user_endpoint_created "
            "ON llm_usage (user_id, endpoint, created_at);"
        ))
        # practice_records 下行拉取索引:GET /api/sync/practice 按 (user_id, id) 游标翻页
        # (WHERE user_id=? AND id>? ORDER BY id LIMIT n)，无此索引会退化为行扫描过滤
        conn.execute(text(
            "CREATE INDEX IF NOT EXISTS ix_practice_user_id_id "
            "ON practice_records (user_id, id);"
        ))
        # rate_limits 窗口计数索引:DBRateLimiter.count 按 (scope, key, created_at) 过滤，
        # 复合索引避免只命中单列索引后逐行过滤（限流是每请求热路径）
        conn.execute(text(
            "CREATE INDEX IF NOT EXISTS ix_rate_limits_scope_key_created "
            "ON rate_limits (scope, key, created_at);"
        ))
        # sync_entities 下行拉取索引:GET /api/sync/entities/{type} 按 (user_id, entity_type, id) 游标翻页，
        # 无此索引会退化为行扫描过滤
        conn.execute(text(
            "CREATE INDEX IF NOT EXISTS ix_sync_entities_user_type_id "
            "ON sync_entities (user_id, entity_type, id);"
        ))


_HEX64_RE = re.compile(r'^[0-9a-f]{64}$')


def _migrate_refresh_token_hash():
    """历史 refresh_tokens 中若存在明文，迁移为 sha256 摘要（幂等）。"""
    with engine.begin() as conn:
        rows = conn.execute(text("SELECT id, token FROM refresh_tokens")).mappings().all()
        for row in rows:
            val = row["token"]
            if val and not _HEX64_RE.match(val):
                digest = hashlib.sha256(val.encode("utf-8")).hexdigest()
                conn.execute(
                    text("UPDATE refresh_tokens SET token = :digest WHERE id = :id"),
                    {"digest": digest, "id": row["id"]},
                )


def _migrate_user_columns():
    """为已有 users 表添加缺失的列（无 alembic 时的简单迁移）。"""
    from sqlalchemy import inspect, text
    inspector = inspect(engine)
    columns = [c["name"] for c in inspector.get_columns("users")]
    with engine.connect() as conn:
        if "is_paid" not in columns:
            conn.execute(text("ALTER TABLE users ADD COLUMN is_paid BOOLEAN DEFAULT 0"))
        if "paid_until" not in columns:
            conn.execute(text("ALTER TABLE users ADD COLUMN paid_until DATETIME"))
        conn.commit()
    _migrate_practice_records_add_client_id()


def _migrate_practice_records_add_client_id():
    """为 practice_records 表添加 client_id 列（幂等）。

    列与索引分别检查，避免出现"列已存在但索引未创建"的不一致状态。
    使用 CREATE INDEX IF NOT EXISTS 保证索引创建幂等。
    """
    from sqlalchemy import inspect, text
    inspector = inspect(engine)
    columns = [c["name"] for c in inspector.get_columns("practice_records")]
    with engine.connect() as conn:
        if "client_id" not in columns:
            conn.execute(text("ALTER TABLE practice_records ADD COLUMN client_id VARCHAR"))
        # 索引创建幂等：使用 IF NOT EXISTS，多次执行也不会报错
        conn.execute(text("CREATE INDEX IF NOT EXISTS ix_practice_records_client_id ON practice_records (client_id)"))
        conn.commit()


def _column_type_name(table: str, column: str) -> str | None:
    """返回指定表指定列的声明类型名（大写），列不存在返回 None。"""
    from sqlalchemy import inspect
    inspector = inspect(engine)
    for c in inspector.get_columns(table):
        if c["name"] == column:
            t = c["type"]
            return type(t).__name__.upper()
    return None


def _migrate_user_id_columns():
    """【M-5】统一 practice_records / llm_usage 表的 user_id 字段为 Integer。

    迁移目标：
      1. practice_records.user_id: String -> Integer，历史用户名值通过 users 表映射为 users.id
      2. llm_usage.user_id: String -> Integer（存量值均为 str(int)，直接 CAST）
      3. 幂等：已为 INTEGER 或无数据时跳过

    兼容过渡策略：
      - SQLite 不支持 ALTER COLUMN TYPE，采用「新建表 → 迁移数据 → 删旧表 → 改名」标准流程
      - 全程在事务内执行，失败自动回滚
      - 孤立脏数据（无法映射到 users 的 username、或非数字字符串）直接删除，避免配额串号与数据错乱
      - 迁移期间写请求被 SQLite 写锁短暂阻塞（毫秒级），不影响线上可用性
      - 索引一并重建
    """
    import logging
    logger = logging.getLogger("daytrack.migrate")

    from sqlalchemy import text, inspect

    def _table_columns_ddl(table: str, user_id_int: bool) -> tuple[str, list[str]]:
        """生成 CREATE TABLE 语句片段和列名列表。"""
        inspector = inspect(engine)
        cols = inspector.get_columns(table)
        pk_def = inspector.get_pk_constraint(table) or {}
        pk_cols = set(pk_def.get("constrained_columns") or [])
        inds = inspector.get_indexes(table)

        col_defs: list[str] = []
        col_names: list[str] = []
        for c in cols:
            name = c["name"]
            col_names.append(name)
            if name == "user_id" and user_id_int:
                col_defs.append('"user_id" INTEGER NOT NULL')
                continue
            t = c["type"]
            tname = type(t).__name__.upper()
            type_str = {
                "INTEGER": "INTEGER", "SMALLINT": "INTEGER", "BIGINT": "INTEGER",
                "VARCHAR": "TEXT", "STRING": "TEXT", "TEXT": "TEXT",
                "BOOLEAN": "INTEGER",  # SQLite 用 INTEGER 存 bool
                "DATETIME": "DATETIME",
                "JSON": "JSON",
                "FLOAT": "REAL", "NUMERIC": "NUMERIC",
            }.get(tname, "TEXT")
            parts = [f'"{name}"', type_str]
            if name in pk_cols and len(pk_cols) == 1:
                parts.append("PRIMARY KEY")
            default = c.get("default")
            if default is not None:
                # 将 SQLAlchemy 的默认值转成字面量
                if hasattr(default, "arg"):
                    arg = default.arg
                    if callable(arg):
                        arg = None
                else:
                    arg = default
                if arg is not None:
                    parts.append(f"DEFAULT {arg}")
            nullable = c.get("nullable", True)
            if name not in pk_cols and not nullable and default is None:
                parts.append("NOT NULL")
            col_defs.append(" ".join(parts))

        pk_clause = ""
        if len(pk_cols) > 1:
            pk_cols_sql = ", ".join(f'"{c}"' for c in pk_cols)
            pk_clause = f", PRIMARY KEY ({pk_cols_sql})"

        idx_sqls: list[str] = []
        for idx in inds:
            if idx.get("primary"):
                continue
            unique = "UNIQUE " if idx.get("unique") else ""
            cols_sql = ", ".join(f'"{c}"' for c in idx.get("column_names", []))
            idx_sqls.append(
                f'CREATE {unique}INDEX "{idx["name"]}" ON "{table}" ({cols_sql});'
            )

        create_sql = f'CREATE TABLE "{table}_new" ({", ".join(col_defs)}{pk_clause});'
        return create_sql, col_names, idx_sqls  # type: ignore[return-value]

    def _migrate_table(table: str, value_resolver):
        """通用迁移：新建临时表 → Python 端清洗数据 → 批量插入 → 替换原表。

        value_resolver(old_value) -> int | None：输入旧 user_id 值，返回新 int id，None 表示删除该行。
        """
        inspector = inspect(engine)
        old_cols = [c["name"] for c in inspector.get_columns(table)]
        create_sql, new_cols, idx_sqls = _table_columns_ddl(table, user_id_int=True)

        with engine.begin() as conn:
            # 读旧数据（短事务外？不，SQLite 单写者，在同一事务内完成）
            rows = conn.execute(text(f'SELECT * FROM "{table}"')).mappings().all()
            logger.info("Loaded %d rows from %s for user_id migration", len(rows), table)

            conn.execute(text(f'DROP TABLE IF EXISTS "{table}_new"'))
            conn.execute(text(create_sql))

            placeholders = ", ".join(f":{c}" for c in new_cols)
            col_list_sql = ", ".join(f'"{c}"' for c in new_cols)
            insert_sql = f'INSERT INTO "{table}_new" ({col_list_sql}) VALUES ({placeholders})'

            migrated = 0
            skipped = 0
            batch: list[dict] = []
            for row in rows:
                d = dict(row)
                old_uid = d.get("user_id")
                new_uid = value_resolver(old_uid, conn)
                if new_uid is None:
                    skipped += 1
                    continue
                d["user_id"] = int(new_uid)
                # 过滤掉新表中不存在的列（理论上一致，防御性处理）
                d = {k: v for k, v in d.items() if k in new_cols}
                batch.append(d)
                migrated += 1
                if len(batch) >= 500:
                    conn.execute(text(insert_sql), batch)
                    batch = []
            if batch:
                conn.execute(text(insert_sql), batch)

            conn.execute(text(f'DROP TABLE "{table}"'))
            conn.execute(text(f'ALTER TABLE "{table}_new" RENAME TO "{table}"'))
            for idx_sql in idx_sqls:
                conn.execute(text(idx_sql))
            logger.info("Migrated %s: kept=%d, skipped(orphaned)=%d", table, migrated, skipped)

    def _resolve_practice(old_val, conn) -> int | None:
        # 已经是数字：验证用户存在
        if isinstance(old_val, int):
            exists = conn.execute(
                text("SELECT 1 FROM users WHERE id = :i"), {"i": old_val}
            ).scalar()
            return int(old_val) if exists else None
        s = str(old_val).strip() if old_val is not None else ""
        if s.isdigit():
            uid = int(s)
            exists = conn.execute(
                text("SELECT 1 FROM users WHERE id = :i"), {"i": uid}
            ).scalar()
            if exists:
                return uid
        # 尝试按 username 映射（历史数据）
        if s:
            uid = conn.execute(
                text("SELECT id FROM users WHERE username = :u LIMIT 1"), {"u": s}
            ).scalar()
            if uid is not None:
                return int(uid)
        return None

    def _resolve_llm(old_val, conn) -> int | None:
        if isinstance(old_val, int):
            return int(old_val)
        s = str(old_val).strip() if old_val is not None else ""
        if s.isdigit():
            return int(s)
        return None

    # ---- practice_records ----
    pr_type = _column_type_name("practice_records", "user_id")
    if pr_type is not None and pr_type != "INTEGER":
        logger.info("Migrating practice_records.user_id %s -> INTEGER", pr_type)
        _migrate_table("practice_records", _resolve_practice)

    # ---- llm_usage ----
    lu_type = _column_type_name("llm_usage", "user_id")
    if lu_type is not None and lu_type != "INTEGER":
        logger.info("Migrating llm_usage.user_id %s -> INTEGER", lu_type)
        _migrate_table("llm_usage", _resolve_llm)


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def _beijing_today_start_utc() -> datetime:
    """获取北京时间今天 0:00 对应的 UTC naive datetime（用于数据库查询比较）。

    数据库中 created_at 以 datetime.utcnow() 存储（naive UTC），因此需要把
    北京时间今天 0:00 转换为 UTC naive 后再做比较。
    """
    now_bj = datetime.now(BEIJING_TZ)
    today_start_bj = now_bj.replace(hour=0, minute=0, second=0, microsecond=0)
    return today_start_bj.astimezone(timezone.utc).replace(tzinfo=None)


def _beijing_tomorrow_start() -> datetime:
    """获取北京时间明天 0:00（带时区，用于 reset_at 字段）。"""
    now_bj = datetime.now(BEIJING_TZ)
    return (now_bj + timedelta(days=1)).replace(hour=0, minute=0, second=0, microsecond=0)


def get_usage_stats(db: Session, user_id: int) -> dict:
    """查询用户今日用量统计。

    返回 {"chat": int, "explain": int, "questions": int, "total": int}
    其中各端点为今日调用次数，total 为按额度权重计算的消耗总量（用于对比每日额度）。
    """
    today_start = _beijing_today_start_utc()
    rows = db.query(LLMUsage).filter(
        LLMUsage.user_id == user_id,
        LLMUsage.created_at >= today_start,
    ).all()
    counts = {ep: 0 for ep in RAG_QUOTA_ENDPOINTS}
    counts["scoring"] = 0
    for r in rows:
        if r.endpoint in counts:
            counts[r.endpoint] += 1
    total = sum(counts[ep] * ENDPOINT_COST.get(ep, 1) for ep in counts)
    return {**counts, "total": total}


def check_rate_limit(db: Session, user_id: int, endpoint: str, is_paid: bool) -> Tuple[bool, str, dict]:
    """检查 RAG 端点速率限制和每日额度（预扣模式：检查通过后立即记录用量）。

    返回 (allowed, error_message_or_None, usage_or_None)
    L1 速率限制: 免费5次/分钟, 付费20次/分钟（按调用次数计，所有 RAG 端点合计）
    L2 每日额度: 免费30次/天, 付费200次/天（按额度权重计，questions 消耗 2）
    """
    cost = ENDPOINT_COST.get(endpoint, 1)

    # L1: 速率限制（最近 60 秒内的调用次数，所有 RAG 端点合计）
    rate_limit = PAID_RATE_LIMIT_PER_MINUTE if is_paid else FREE_RATE_LIMIT_PER_MINUTE
    one_min_ago = datetime.utcnow() - timedelta(seconds=60)
    recent_count = db.query(func.count(LLMUsage.id)).filter(
        LLMUsage.user_id == user_id,
        LLMUsage.created_at >= one_min_ago,
        LLMUsage.endpoint.in_(RAG_QUOTA_ENDPOINTS),
    ).scalar() or 0
    if recent_count + 1 > rate_limit:
        oldest = (
            db.query(LLMUsage.created_at)
            .filter(
                LLMUsage.user_id == user_id,
                LLMUsage.created_at >= one_min_ago,
                LLMUsage.endpoint.in_(RAG_QUOTA_ENDPOINTS),
            )
            .order_by(LLMUsage.created_at.asc())
            .limit(1)
            .scalar()
        )
        reset_dt = (
            oldest.replace(tzinfo=timezone.utc) + timedelta(seconds=60)
            if oldest is not None
            else datetime.now(timezone.utc) + timedelta(seconds=60)
        )
        reset_at = reset_dt.isoformat()
        return False, "请求过于频繁，请稍后再试", {
            "used": recent_count,
            "limit": rate_limit,
            "window": "60s",
            "reset_at": reset_at,
        }

    # L2: 每日额度（北京时间今天 0:00 至今的额度消耗总量，RAG 端点加权）
    daily_limit = PAID_DAILY_LIMIT if is_paid else FREE_DAILY_LIMIT
    today_start = _beijing_today_start_utc()
    rows = db.query(LLMUsage).filter(
        LLMUsage.user_id == user_id,
        LLMUsage.created_at >= today_start,
        LLMUsage.endpoint.in_(RAG_QUOTA_ENDPOINTS),
    ).all()
    used = sum(ENDPOINT_COST.get(r.endpoint, 1) for r in rows)
    reset_at = _beijing_tomorrow_start().isoformat()
    if used + cost > daily_limit:
        return False, "今日 AI 调用次数已用尽", {
            "used": used,
            "limit": daily_limit,
            "reset_at": reset_at,
            # 支付未接入（ENABLE_PAYMENT=false）时不给升级引导：引导了也无法完成
            "upgrade_hint": "升级到 PRO 获取 200 次/天额度" if (not is_paid and ENABLE_PAYMENT) else None,
        }

    return True, "", {"used": used, "limit": daily_limit, "reset_at": reset_at}


def try_consume_quota(
    db: Session, user_id: int, endpoint: str, is_paid: bool
) -> Tuple[bool, str, dict, Optional[int]]:
    """RAG 端点配额的原子扣减：单条 INSERT...SELECT 同时完成窗口检查与用量记录。

    SQLite 写操作串行执行，语句内子查询的窗口计数与插入之间不存在可插入的并发
    窗口，消除旧实现"先 count 后 insert"两步之间的超发。
    返回 (allowed, msg, info, usage_id)；usage_id 供调用失败时退款(refund_usage)。
    """
    cost = ENDPOINT_COST.get(endpoint, 1)
    rate_limit = PAID_RATE_LIMIT_PER_MINUTE if is_paid else FREE_RATE_LIMIT_PER_MINUTE
    daily_limit = PAID_DAILY_LIMIT if is_paid else FREE_DAILY_LIMIT
    now = datetime.utcnow()
    one_min_ago = now - timedelta(seconds=60)
    today_start = _beijing_today_start_utc()
    reset_at = _beijing_tomorrow_start().isoformat()

    result = db.execute(
        text(
            """
            INSERT INTO llm_usage (user_id, endpoint, created_at)
            SELECT :user_id, :endpoint, :now
            WHERE
              (SELECT COUNT(*) FROM llm_usage
                WHERE user_id = :user_id
                  AND endpoint IN ('chat', 'explain', 'questions', 'search', 'batch-search', 'textbook')
                  AND created_at >= :one_min_ago) < :rate_limit
              AND COALESCE((SELECT SUM(CASE WHEN endpoint = 'questions' THEN 2 ELSE 1 END)
                              FROM llm_usage
                             WHERE user_id = :user_id
                               AND endpoint IN ('chat', 'explain', 'questions', 'search', 'batch-search', 'textbook')
                               AND created_at >= :today_start), 0) + :cost <= :daily_limit
            """
        ),
        {
            "user_id": user_id,
            "endpoint": endpoint,
            "now": now,
            "one_min_ago": one_min_ago,
            "today_start": today_start,
            "rate_limit": rate_limit,
            "cost": cost,
            "daily_limit": daily_limit,
        },
    )
    rowcount = result.rowcount
    usage_id = result.lastrowid
    db.commit()

    if rowcount == 1 and usage_id:
        return True, "", {"limit": daily_limit, "reset_at": reset_at}, int(usage_id)
    # 未插入(超限)：读取当前用量生成 429 明细。极小概率与退款竞争读到 allowed，
    # 此时按允许放行但没有 usage_id —— 退款路径会跳过，仅损失该次失败退款。
    allowed, msg, info = check_rate_limit(db, user_id, endpoint, is_paid)
    if allowed:
        return True, "", info, None
    return False, msg, info, None


def try_consume_scoring_quota(
    db: Session, user_id: int, is_paid: bool
) -> Tuple[bool, str, dict, Optional[int]]:
    """评分独立配额的原子扣减（窗口内只统计 scoring 端点，成本固定 1）。"""
    rate_limit = SCORING_RATE_LIMIT_PER_MINUTE
    daily_limit = SCORING_DAILY_LIMIT_PAID if is_paid else SCORING_DAILY_LIMIT_FREE
    now = datetime.utcnow()
    one_min_ago = now - timedelta(seconds=60)
    today_start = _beijing_today_start_utc()
    reset_at = _beijing_tomorrow_start().isoformat()

    result = db.execute(
        text(
            """
            INSERT INTO llm_usage (user_id, endpoint, created_at)
            SELECT :user_id, 'scoring', :now
            WHERE
              (SELECT COUNT(*) FROM llm_usage
                WHERE user_id = :user_id AND endpoint = 'scoring'
                  AND created_at >= :one_min_ago) < :rate_limit
              AND (SELECT COUNT(*) FROM llm_usage
                    WHERE user_id = :user_id AND endpoint = 'scoring'
                      AND created_at >= :today_start) + 1 <= :daily_limit
            """
        ),
        {
            "user_id": user_id,
            "now": now,
            "one_min_ago": one_min_ago,
            "today_start": today_start,
            "rate_limit": rate_limit,
            "daily_limit": daily_limit,
        },
    )
    rowcount = result.rowcount
    usage_id = result.lastrowid
    db.commit()

    if rowcount == 1 and usage_id:
        return True, "", {"limit": daily_limit, "reset_at": reset_at}, int(usage_id)
    allowed, msg, info = check_scoring_rate_limit(db, user_id, is_paid)
    if allowed:
        return True, "", info, None
    return False, msg, info, None


def check_scoring_rate_limit(db: Session, user_id: int, is_paid: bool) -> Tuple[bool, str, dict]:
    """检查评分端点独立限流（预扣模式：检查通过立即记录用量，返回 usage 用于回滚）。

    评分有独立配额：免费 3次/分钟、10次/天；付费 3次/分钟、50次/天。
    返回 (allowed, error_message_or_None, usage_or_None)
    """
    rate_limit = SCORING_RATE_LIMIT_PER_MINUTE
    daily_limit = SCORING_DAILY_LIMIT_PAID if is_paid else SCORING_DAILY_LIMIT_FREE

    # L1: 速率限制（最近 60 秒内评分调用次数）
    one_min_ago = datetime.utcnow() - timedelta(seconds=60)
    recent_count = db.query(func.count(LLMUsage.id)).filter(
        LLMUsage.user_id == user_id,
        LLMUsage.endpoint == "scoring",
        LLMUsage.created_at >= one_min_ago,
    ).scalar() or 0
    if recent_count + 1 > rate_limit:
        oldest = (
            db.query(LLMUsage.created_at)
            .filter(
                LLMUsage.user_id == user_id,
                LLMUsage.endpoint == "scoring",
                LLMUsage.created_at >= one_min_ago,
            )
            .order_by(LLMUsage.created_at.asc())
            .limit(1)
            .scalar()
        )
        reset_dt = (
            oldest.replace(tzinfo=timezone.utc) + timedelta(seconds=60)
            if oldest is not None
            else datetime.now(timezone.utc) + timedelta(seconds=60)
        )
        reset_at = reset_dt.isoformat()
        return False, "评分请求过于频繁，请稍后再试", {
            "used": recent_count,
            "limit": rate_limit,
            "window": "60s",
            "reset_at": reset_at,
        }

    # L2: 每日额度（北京时间今天 0:00 至今的评分数）
    today_start = _beijing_today_start_utc()
    daily_used = db.query(func.count(LLMUsage.id)).filter(
        LLMUsage.user_id == user_id,
        LLMUsage.endpoint == "scoring",
        LLMUsage.created_at >= today_start,
    ).scalar() or 0
    reset_at = _beijing_tomorrow_start().isoformat()
    if daily_used + 1 > daily_limit:
        return False, "今日评分次数已用尽", {
            "used": daily_used,
            "limit": daily_limit,
            "reset_at": reset_at,
            # 同 check_rate_limit：支付关闭时不出现无法完成的升级引导
            "upgrade_hint": "升级到 PRO 获取 50 次/天评分额度" if (not is_paid and ENABLE_PAYMENT) else None,
        }

    return True, "", {"used": daily_used, "limit": daily_limit, "reset_at": reset_at}


def record_usage(db: Session, user_id: int, endpoint: str) -> LLMUsage:
    """记录一次 LLM 调用，返回新建的用量记录（供失败时回滚）。"""
    usage = LLMUsage(user_id=user_id, endpoint=endpoint)
    db.add(usage)
    db.commit()
    db.refresh(usage)
    return usage


def refund_usage(db: Session, usage_id: int) -> None:
    """回滚一次预扣的用量记录（调用失败时调用）。"""
    try:
        usage = db.query(LLMUsage).filter(LLMUsage.id == usage_id).first()
        if usage:
            db.delete(usage)
            db.commit()
    except Exception:
        # 回滚失败不应影响错误响应流程，仅记录日志
        db.rollback()


class Feedback(Base):
    """用户 bug 反馈记录。"""
    __tablename__ = "feedbacks"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, nullable=False, index=True)  # 关联 users.id
    username = Column(String, nullable=False)  # 提交时快照
    content = Column(Text, nullable=False)  # 5~500 字，存储前已校验
    created_at = Column(DateTime, default=datetime.utcnow, index=True)


class ErrorReport(Base):
    """前端错误上报记录（window error / unhandledrejection / ErrorBoundary）。"""
    __tablename__ = "error_reports"

    id = Column(Integer, primary_key=True, index=True)
    # nullable：未登录用户也能上报（归因可选），登录则关联 users.id
    user_id = Column(Integer, nullable=True, index=True)
    kind = Column(String(32), nullable=False)  # 'window-error' | 'unhandledrejection' | 'errorboundary' | 'server-error'
    message = Column(String(500), nullable=False)
    stack = Column(Text)  # 上限 4000 字符，前端截断后入库
    page_url = Column(String(500))
    user_agent = Column(String(300))
    app_version = Column(String(40))  # 前端 __APP_VERSION__，用于版本归因
    created_at = Column(DateTime, default=datetime.utcnow, index=True)


class RefreshToken(Base):
    """Refresh Token 存储 - 支持token轮换和吊销。"""
    __tablename__ = "refresh_tokens"

    id = Column(Integer, primary_key=True, index=True)
    # 存储的是明文 refresh token 的 SHA-256 摘要（64 hex），客户端持有的是明文本身
    token = Column(String(128), unique=True, index=True, nullable=False)
    user_id = Column(Integer, index=True, nullable=False)
    expires_at = Column(DateTime, nullable=False, index=True)
    revoked = Column(Boolean, default=False)
    created_at = Column(DateTime, default=datetime.utcnow)


class AdminAuditLog(Base):
    """管理员操作审计日志。"""
    __tablename__ = "admin_audit_logs"

    id = Column(Integer, primary_key=True, index=True)
    admin_id = Column(Integer, index=True, nullable=False)
    admin_username = Column(String, nullable=False)
    action = Column(String, nullable=False)
    target_type = Column(String, nullable=False)
    target_id = Column(String, nullable=True)
    detail = Column(JSON, default=dict)
    ip_address = Column(String, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow, index=True)


def record_admin_audit(
    db: Session,
    admin_id: int,
    admin_username: str,
    action: str,
    target_type: str,
    target_id: str | None = None,
    detail: dict | None = None,
    ip_address: str | None = None,
) -> None:
    """将管理员操作审计日志加入当前事务（不执行 commit）。

    调用方必须在同一事务中执行业务操作后统一 commit，
    确保审计日志与业务操作原子提交——要么同时成功，要么同时回滚。
    若审计日志写入失败，整个事务（含业务操作）将回滚，保证合规可追溯性。
    """
    log = AdminAuditLog(
        admin_id=admin_id,
        admin_username=admin_username,
        action=action,
        target_type=target_type,
        target_id=target_id,
        detail=detail or {},
        ip_address=ip_address,
    )
    db.add(log)


def cleanup_expired_tokens(db: Session) -> int:
    """清理已过期或已吊销超过 30 天的 RefreshToken。返回清理数量。"""
    cutoff = datetime.utcnow() - timedelta(days=30)
    count = db.query(RefreshToken).filter(
        (RefreshToken.expires_at < datetime.utcnow()) |
        ((RefreshToken.revoked == True) & (RefreshToken.created_at < cutoff))
    ).delete(synchronize_session=False)
    db.commit()
    return count


def cleanup_old_llm_usage(db: Session, retention_days: int = 30) -> int:
    """清理超过保留期的 llm_usage 行。返回清理数量。

    该表仅被配额窗口（60s / 北京时间当日）与今日用量统计消费，
    30 天保留远超任何读取窗口；只增不删会在 4G SQLite 上缓慢膨胀。
    """
    cutoff = datetime.utcnow() - timedelta(days=retention_days)
    count = db.query(LLMUsage).filter(
        LLMUsage.created_at < cutoff
    ).delete(synchronize_session=False)
    db.commit()
    return count


def cleanup_old_error_reports(db: Session, retention_days: int = 90) -> int:
    """清理超过保留期的 error_reports 行（前端上报 + 服务端异常共用）。返回清理数量。

    90 天覆盖"用户反馈后回查"的窗口；管理台查询均带时间范围（最长 all），
    只增不删会随前端窗口报错/服务端异常在 4G SQLite 上膨胀。
    """
    cutoff = datetime.utcnow() - timedelta(days=retention_days)
    count = db.query(ErrorReport).filter(
        ErrorReport.created_at < cutoff
    ).delete(synchronize_session=False)
    db.commit()
    return count
