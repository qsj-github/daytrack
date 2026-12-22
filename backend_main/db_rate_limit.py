from datetime import datetime, timedelta
import time
from sqlalchemy import func
import models
from rate_limit_headers import rate_limit_exception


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

    def _oldest_in_window(self, key: str):
        """返回窗口内最早一次命中时间（naive UTC），无记录时返回 None。"""
        db = models.SessionLocal()
        try:
            self._maybe_cleanup(db)
            cutoff = self._cutoff()
            row = (
                db.query(models.RateLimit.created_at)
                .filter(
                    models.RateLimit.scope == self.scope,
                    models.RateLimit.key == key,
                    models.RateLimit.created_at >= cutoff,
                )
                .order_by(models.RateLimit.created_at.asc())
                .first()
            )
            return row[0] if row else None
        finally:
            db.close()

    def _reset_at(self, oldest):
        if oldest is not None:
            return oldest + timedelta(seconds=self.window)
        return datetime.utcnow() + timedelta(seconds=self.window)

    def check_with_headers(self, key: str, detail: str) -> None:
        """检查并计数；超限抛出带 Retry-After / X-RateLimit-* 头的 429。"""
        count = self.count(key)
        if count < self.max_requests:
            self.record_hit(key)
            return
        reset_at = self._reset_at(self._oldest_in_window(key))
        raise rate_limit_exception(
            detail,
            self.max_requests,
            max(0, self.max_requests - count),
            reset_at,
        )

    def rate_limit_exception_for(self, key: str, detail: str, count: int | None = None):
        """为已超限的只读检查（如登录失败锁定）构造带限流响应头的 429 异常。"""
        if count is None:
            count = self.count(key)
        reset_at = self._reset_at(self._oldest_in_window(key))
        return rate_limit_exception(
            detail,
            self.max_requests,
            max(0, self.max_requests - count),
            reset_at,
        )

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