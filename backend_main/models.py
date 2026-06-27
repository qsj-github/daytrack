from typing import Tuple
from sqlalchemy import create_engine, Column, Integer, String, Boolean, DateTime, Text, JSON, func
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.orm import sessionmaker, Session
from datetime import datetime, timedelta, timezone
from config import (
    DATABASE_URL,
    FREE_RATE_LIMIT_PER_MINUTE,
    PAID_RATE_LIMIT_PER_MINUTE,
    FREE_DAILY_LIMIT,
    PAID_DAILY_LIMIT,
)

engine = create_engine(DATABASE_URL, connect_args={"check_same_thread": False})
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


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
    user_id = Column(String, index=True, nullable=False)
    question_id = Column(String, nullable=False)
    subject = Column(String, nullable=False)
    is_correct = Column(Boolean, nullable=False)
    answered_at = Column(DateTime, default=datetime.utcnow)
    data = Column(JSON, default=dict)


class LLMUsage(Base):
    __tablename__ = "llm_usage"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(String, index=True, nullable=False)  # 关联 users.id
    endpoint = Column(String, nullable=False)  # "chat" / "explain" / "questions"
    created_at = Column(DateTime, default=datetime.utcnow, index=True)


# 北京时间时区（UTC+8）
BEIJING_TZ = timezone(timedelta(hours=8))

# 各端点的额度消耗权重
ENDPOINT_COST = {
    "chat": 1,
    "explain": 1,
    "questions": 2,
    "scoring": 1,  # 简答题评分
}


def init_db():
    Base.metadata.create_all(bind=engine)
    _migrate_user_columns()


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


def get_usage_stats(db: Session, user_id: str) -> dict:
    """查询用户今日用量统计。

    返回 {"chat": int, "explain": int, "questions": int, "total": int}
    其中各端点为今日调用次数，total 为按额度权重计算的消耗总量（用于对比每日额度）。
    """
    today_start = _beijing_today_start_utc()
    rows = db.query(LLMUsage).filter(
        LLMUsage.user_id == user_id,
        LLMUsage.created_at >= today_start,
    ).all()
    counts = {"chat": 0, "explain": 0, "questions": 0}
    for r in rows:
        if r.endpoint in counts:
            counts[r.endpoint] += 1
    total = sum(counts[ep] * ENDPOINT_COST.get(ep, 1) for ep in counts)
    return {**counts, "total": total}


def check_rate_limit(db: Session, user_id: str, endpoint: str, is_paid: bool) -> Tuple[bool, str, dict]:
    """检查速率限制和每日额度。

    返回 (allowed, error_message, usage_info)
    L1 速率限制: 免费5次/分钟, 付费20次/分钟（按调用次数计）
    L2 每日额度: 免费30次/天, 付费200次/天（按额度权重计，questions 消耗 2）
    """
    cost = ENDPOINT_COST.get(endpoint, 1)

    # L1: 速率限制（最近 60 秒内的调用次数）
    rate_limit = PAID_RATE_LIMIT_PER_MINUTE if is_paid else FREE_RATE_LIMIT_PER_MINUTE
    one_min_ago = datetime.utcnow() - timedelta(seconds=60)
    recent_count = db.query(func.count(LLMUsage.id)).filter(
        LLMUsage.user_id == user_id,
        LLMUsage.created_at >= one_min_ago,
    ).scalar() or 0
    if recent_count + 1 > rate_limit:
        reset_at = (datetime.now(timezone.utc) + timedelta(seconds=60)).isoformat()
        return False, "请求过于频繁，请稍后再试", {
            "used": recent_count,
            "limit": rate_limit,
            "window": "60s",
            "reset_at": reset_at,
        }

    # L2: 每日额度（北京时间今天 0:00 至今的额度消耗总量）
    daily_limit = PAID_DAILY_LIMIT if is_paid else FREE_DAILY_LIMIT
    today_start = _beijing_today_start_utc()
    rows = db.query(LLMUsage).filter(
        LLMUsage.user_id == user_id,
        LLMUsage.created_at >= today_start,
    ).all()
    used = sum(ENDPOINT_COST.get(r.endpoint, 1) for r in rows)
    reset_at = _beijing_tomorrow_start().isoformat()
    if used + cost > daily_limit:
        return False, "今日 AI 调用次数已用尽", {
            "used": used,
            "limit": daily_limit,
            "reset_at": reset_at,
            "upgrade_hint": "升级到 PRO 获取 200 次/天额度" if not is_paid else None,
        }

    return True, "", {"used": used, "limit": daily_limit, "reset_at": reset_at}


def record_usage(db: Session, user_id: str, endpoint: str) -> None:
    """记录一次 LLM 调用。"""
    db.add(LLMUsage(user_id=user_id, endpoint=endpoint))
    db.commit()


class Feedback(Base):
    """用户 bug 反馈记录。"""
    __tablename__ = "feedbacks"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, nullable=False, index=True)  # 关联 users.id
    username = Column(String, nullable=False)  # 提交时快照
    content = Column(Text, nullable=False)  # 30~500 字，存储前已 HTML 转义
    created_at = Column(DateTime, default=datetime.utcnow, index=True)
