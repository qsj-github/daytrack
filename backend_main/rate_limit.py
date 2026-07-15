"""
内存限流器公共工具模块。

设计原则：
1. 【性能】过期 key 清理采用固定时间间隔节流（默认 60 秒一次），避免每次请求全量遍历
2. 【并发安全】清理由列表拷贝遍历后删除，避免字典迭代过程中修改导致 RuntimeError；
   使用单线程 asyncio 事件循环 + 简单锁保证 prune 与 check 互斥
3. 【可复用】统一 RateLimiter 类，auth.py 和 sync.py 各实例化一个，消除重复代码
4. 【自动回收】启动后台 asyncio 定时任务，无请求时也能定期清理过期 key
"""

from __future__ import annotations

import asyncio
import time
import threading
from collections import defaultdict
from typing import Callable, Optional


class RateLimiter:
    """固定窗口内存限流器。

    - check(key): 成功时记录时间戳并放行；超出限额时抛出由 ``raise_exc`` 构造的异常
    - prune(): 清理窗口外无活跃时间戳的 key
    - prune 调用由内部节流控制（min_prune_interval 秒最多一次），避免频繁遍历
    """

    # 类级注册表：所有实例自动注册，供后台任务统一 prune
    _registry: list["RateLimiter"] = []

    def __init__(
        self,
        window_seconds: float,
        max_requests: int,
        min_prune_interval: float = 60.0,
        name: str = "",
    ) -> None:
        self.window = float(window_seconds)
        self.max_requests = int(max_requests)
        self.min_prune_interval = float(min_prune_interval)
        self.name = name
        self._limits: dict[str, list[float]] = defaultdict(list)
        self._last_prune_ts: float = 0.0
        # 【并发安全】使用可重入锁保护 _limits 的读写，避免后台任务与请求线程/协程
        # 在迭代字典时并发修改触发 RuntimeError。FastAPI 同步端点运行在线程池内，
        # 与后台 asyncio 任务可能存在并发访问。
        self._lock = threading.RLock()
        RateLimiter._registry.append(self)

    def _should_prune(self, now: float) -> bool:
        """判断是否到达清理节流间隔。"""
        return (now - self._last_prune_ts) >= self.min_prune_interval

    def prune(self) -> None:
        """清理窗口内无活跃时间戳的 key。

        【并发安全】先拷贝 key 列表再删除，避免 "dictionary changed size during iteration"。
        """
        now = time.time()
        with self._lock:
            # 双检锁：在锁内再次校验节流时间，避免多个线程同时进入 prune
            if not self._should_prune(now):
                return
            self._last_prune_ts = now
            # 【M-1】将 keys 转为静态列表再遍历，禁止直接在 dict 迭代器上删除
            expired_keys = [
                key for key, timestamps in list(self._limits.items())
                if not any(now - t < self.window for t in timestamps)
            ]
            for key in expired_keys:
                del self._limits[key]

    def check(self, key: str, raise_exc: Optional[Callable[[], Exception]] = None) -> None:
        """检查 key 是否在限流窗口内，超限则抛出异常。

        :param raise_exc: 可选的异常构造函数，默认抛出 ValueError。
        """
        now = time.time()
        # 到达节流间隔才执行全量 prune
        if self._should_prune(now):
            self.prune()
        with self._lock:
            # 过滤当前 key 的过期时间戳（单 key 操作，O(k) k 为该 key 的时间戳数，通常很小）
            self._limits[key] = [t for t in self._limits[key] if now - t < self.window]
            if len(self._limits[key]) >= self.max_requests:
                if raise_exc is not None:
                    raise raise_exc()
                raise ValueError(f"Rate limit exceeded for key: {key}")
            self._limits[key].append(now)

    def count(self, key: str) -> int:
        """返回 key 在当前窗口内的请求数（含已过期但尚未 prune 的条目会被先过滤）。"""
        now = time.time()
        with self._lock:
            self._limits[key] = [t for t in self._limits[key] if now - t < self.window]
            return len(self._limits[key])

    def record_hit(self, key: str) -> None:
        """直接记录一次命中（不做限额检查，用于登录失败等需要手动记录的场景）。"""
        with self._lock:
            self._limits[key].append(time.time())

    def reset(self, key: Optional[str] = None) -> None:
        """重置指定 key 或全部 key（主要用于测试）。"""
        with self._lock:
            if key is None:
                self._limits.clear()
            else:
                self._limits.pop(key, None)

    @classmethod
    def prune_all(cls) -> int:
        """对所有已注册的限流器执行一次清理。返回被清理的 limiter 数量。"""
        count = 0
        for limiter in cls._registry:
            try:
                limiter.prune()
                count += 1
            except Exception:
                # 后台清理不应因单个 limiter 异常导致整个任务崩溃
                pass
        return count


async def _background_prune_loop(interval_seconds: float = 60.0) -> None:
    """后台定时清理循环：每 interval_seconds 秒对所有注册的限流器执行 prune。

    通过 lifespan 启动，在应用关闭时自动取消。
    """
    while True:
        try:
            await asyncio.sleep(interval_seconds)
            RateLimiter.prune_all()
        except asyncio.CancelledError:
            raise
        except Exception:
            # 防御性捕获：后台任务不应因任何异常终止
            await asyncio.sleep(interval_seconds)


_background_task: Optional[asyncio.Task] = None


def start_background_prune() -> None:
    """启动后台定时清理任务（在 FastAPI lifespan 中调用，幂等）。"""
    global _background_task
    try:
        loop = asyncio.get_running_loop()
    except RuntimeError:
        # 无运行中事件循环（如测试环境直接导入），跳过
        return
    if _background_task is None or _background_task.done():
        _background_task = loop.create_task(_background_prune_loop())


def stop_background_prune() -> None:
    """停止后台定时清理任务（在 FastAPI lifespan yield 之后调用）。"""
    global _background_task
    if _background_task is not None and not _background_task.done():
        _background_task.cancel()
    _background_task = None
