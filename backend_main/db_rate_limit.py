from datetime import datetime, timedelta
import time
from sqlalchemy import func
import models


class DBRateLimiter:
    """DB 限流器 — 基于 SQLite 计数，跨进程精确一致。

    与 rate_limit.py 的 RateLimiter 接口与语义对齐：
    - check(key)：超限抛异常；放行时记录一次命中（IP/请求级限流依赖此计数，
      若只读不写则 count 恒为 0，限流完全失效）
    - count(key)：只读计数（登录失败锁定用，写入由 record_hit 单独完成）
    - record_hit / reset：手动记录与清零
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
        """检查并计数（与原内存 RateLimiter.check 语义一致）。

        超限抛 raise_exc；放行时记录一次命中。
        注意：登录失败锁定不能走本方法（会为成功登录也计数），
        应直接用 count() + record_hit() 组合。
        """
        if self.count(key) >= self.max_requests:
            if raise_exc is not None:
                raise raise_exc()
            raise ValueError(f"Rate limit exceeded for key: {key}")
        self.record_hit(key)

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