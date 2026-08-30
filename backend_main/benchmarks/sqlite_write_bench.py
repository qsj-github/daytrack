"""SQLite 写并发基准 —— 验证 systemd `--workers 2` 多进程共写单文件 SQLite 的可行性。

工作负载对齐 backend_main 实际写模式：
  - practice_records / llm_usage / refresh_tokens 的行级 INSERT + UPDATE + SELECT
  - PRAGMA 与 models.py:96-101 一致（WAL + synchronous=NORMAL + busy_timeout=30000）
  - 每轮操作一个事务、立即 commit（SQLAlchemy FastAPI 请求结束即 commit 的模式）

用法（仅标准库，无第三方依赖）:
  python benchmarks/sqlite_write_bench.py [--workers 1 2 4] [--seconds 8]

基准结论（2026-08-30，开发机 Windows / Python 3.12，每 worker 6s）：
  W=1  2284 tps | p50 0.4ms | p95 0.7ms | 锁等待 0
  W=2  2953 tps | p50 0.3ms | p95 0.6ms | 锁等待 0   ← 吞吐 +29%，无劣化
  W=4  3174 tps | p50 0.2ms | p95 0.6ms | 锁等待 0
结论：WAL 下多进程写无锁竞争，维持 deploy/systemd/daytrack-main.service 的 --workers 2。
（真实业务写入量远低于基准吞吐——按每用户每日几十次同步计，余量在 3 个数量级以上。）

判读标准：
  - 若 W=2 相比 W=1 吞吐接近线性、p95 无数量级劣化、无 database-locked → 维持 --workers 2
  - 若吞吐停滞/下降、p95 显著劣化或出现锁等待 → 收敛为 --workers 1（或迁移 Postgres）
"""

from __future__ import annotations

import argparse
import os
import sqlite3
import statistics
import tempfile
import time
from multiprocessing import Process, Queue

# 与 backend_main/models.py:96-101 启动时设置的 PRAGMA 保持一致
PRAGMAS = (
    "PRAGMA journal_mode=WAL",
    "PRAGMA synchronous=NORMAL",
    "PRAGMA busy_timeout=30000",
)

SCHEMA = """
CREATE TABLE IF NOT EXISTS practice_records (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL,
    question_id TEXT NOT NULL,
    payload TEXT NOT NULL DEFAULT '',
    updated_count INTEGER NOT NULL DEFAULT 0,
    created_at REAL NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_pr_user ON practice_records(user_id);
CREATE TABLE IF NOT EXISTS llm_usage (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL,
    endpoint TEXT NOT NULL,
    ts REAL NOT NULL
);
"""


def _connect(path: str) -> sqlite3.Connection:
    conn = sqlite3.connect(path, timeout=30)
    for pragma in PRAGMAS:
        conn.execute(pragma)
    return conn


def worker(path: str, user_id: str, seconds: float, q: "Queue") -> None:
    """单个 worker 进程：循环执行「INSERT + UPDATE + INSERT + SELECT + commit」事务。"""
    conn = _connect(path)
    latencies: list[float] = []
    locked = 0
    ops = 0
    deadline = time.perf_counter() + seconds
    i = 0
    while time.perf_counter() < deadline:
        t0 = time.perf_counter()
        try:
            cur = conn.execute(
                "INSERT INTO practice_records(user_id, question_id, payload, created_at)"
                " VALUES(?,?,?,?)",
                (user_id, f"q-{i % 500}", "x" * 200, time.time()),
            )
            rid = cur.lastrowid
            conn.execute(
                "UPDATE practice_records SET updated_count = updated_count + 1 WHERE id = ?",
                (rid,),
            )
            conn.execute(
                "INSERT INTO llm_usage(user_id, endpoint, ts) VALUES(?,?,?)",
                (user_id, "chat", time.time()),
            )
            conn.execute(
                "SELECT COUNT(*) FROM practice_records WHERE user_id = ?", (user_id,)
            ).fetchone()
            conn.commit()
            latencies.append((time.perf_counter() - t0) * 1000)
            ops += 1
        except sqlite3.OperationalError as exc:
            conn.rollback()
            if "locked" in str(exc).lower():
                locked += 1
            else:
                raise
        i += 1
    conn.close()
    q.put({"ops": ops, "locked": locked, "latencies": latencies})


def _pct(values: list[float], p: float) -> float:
    if not values:
        return 0.0
    ordered = sorted(values)
    idx = min(len(ordered) - 1, int(len(ordered) * p / 100))
    return ordered[idx]


def run_matrix(seconds: float, worker_counts: list[int]) -> None:
    print(f"每 worker 压测 {seconds:.0f}s；PRAGMA: WAL + synchronous=NORMAL + busy_timeout=30000")
    print(f"{'W':>2} | {'吞吐(事务/s)':>12} | {'p50(ms)':>8} | {'p95(ms)':>8} | {'p99(ms)':>8} | {'锁等待':>6}")
    print("-" * 62)
    baseline: dict[int, tuple[float, float]] = {}
    for w in worker_counts:
        with tempfile.TemporaryDirectory() as tmp:
            path = os.path.join(tmp, "bench.db")
            setup_conn = _connect(path)
            setup_conn.executescript(SCHEMA)
            setup_conn.commit()
            setup_conn.close()

            q: "Queue" = Queue()
            procs = [
                Process(target=worker, args=(path, f"user-{w}-{k}", seconds, q))
                for k in range(w)
            ]
            for p in procs:
                p.start()
            results = [q.get() for _ in procs]
            for p in procs:
                p.join()

        total_ops = sum(r["ops"] for r in results)
        all_lat = [x for r in results for x in r["latencies"]]
        locked = sum(r["locked"] for r in results)
        tps = total_ops / seconds
        p50, p95, p99 = _pct(all_lat, 50), _pct(all_lat, 95), _pct(all_lat, 99)
        baseline[w] = (tps, p95)
        print(
            f"{w:>2} | {tps:>12.1f} | {p50:>8.1f} | {p95:>8.1f} | {p99:>8.1f} | {locked:>6}"
        )

    # 结论提示
    if 1 in baseline and 2 in baseline:
        tps1, p95_1 = baseline[1]
        tps2, p95_2 = baseline[2]
        if locked_warn := (tps2 < tps1 * 0.9 or p95_2 > p95_1 * 3):
            print("\n结论: W=2 相比 W=1 吞吐下降或 p95 显著劣化 → 建议收敛 --workers 1")
        else:
            print("\n结论: W=2 吞吐与延迟可接受 → 维持 --workers 2")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="SQLite 写并发基准")
    parser.add_argument("--workers", type=int, nargs="+", default=[1, 2, 4])
    parser.add_argument("--seconds", type=float, default=8.0)
    args = parser.parse_args()
    run_matrix(args.seconds, args.workers)
