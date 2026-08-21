from datetime import datetime, timedelta
import time
from sqlalchemy import func
import models


class DBRateLimiter:
    """DB 限流器 — 基于 SQLite 计数，跨进程精确一致。

    与 rate_limit.py 的 RateLimiter 接口对齐：check / count / record_hit / reset。
    check 只读不写（放行也不计数），登录失败由 record_hit 单独记录，
    成功登录由 reset 清零 —— 沿用现有锁定语义。
    """

    def __init__(self, scope: str, window_seconds: float, max_requests: int,
                 min_cleanup_interval: float = 60.0):
        self.scope = scope
        self.window = window_seconds
        self.max_requests = max_requests
        self.min_cleanup_interval = min_cleanup_interval
        self._last_cleanup: float = 0.0

    def _cutoff(self) -> datetime:
        return datetime.utcnow() - timedelta(seconds=self.window)

    def _maybe_cleanup(self, db) -> None:
        now = time.time()
        if now - self._last_cleanup < self.min_cleanup_interval:
            return
        self._last_cleanup = now
        db.query(models.RateLimit).filter(
            models.RateLimit.scope == self.scope,
            models.RateLimit.created_at < self._cutoff(),
        ).delete(synchronize_session=False)
        db.commit()

    def count(self, key: str) -> int:
        db = models.SessionLocal()
        try:
            self._maybe_cleanup(db)
            cutoff = self._cutoff()
            return db.query(func.count(models.RateLimit.id)).filter(
                models.RateLimit.scope == self.scope,
                models.RateLimit.key == key,
                models.RateLimit.created_at >= cutoff,
            ).scalar() or 0
        finally:
            db.close()

    def check(self, key: str, raise_exc=None) -> None:
        """接口对齐 RateLimiter.check：超限抛 raise_exc，否则放行（不写计数）。"""
        if self.count(key) >= self.max_requests:
            if raise_exc is not None:
                raise raise_exc()
            raise ValueError(f"Rate limit exceeded for key: {key}")

    def record_hit(self, key: str) -> None:
        db = models.SessionLocal()
        try:
            db.add(models.RateLimit(scope=self.scope, key=key))
            db.commit()
        finally:
            db.close()

    def reset(self, key=None) -> None:
        db = models.SessionLocal()
        try:
            q = db.query(models.RateLimit).filter(models.RateLimit.scope == self.scope)
            if key is not None:
                q = q.filter(models.RateLimit.key == key)
            q.delete(synchronize_session=False)
            db.commit()
        finally:
            db.close()