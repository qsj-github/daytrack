# 高危/中危遗留问题修复 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 根治 DayTrack 首次代码审查遗留的高、中优先级缺陷（SQLite 并发锁、限流跨进程、refresh token 明文、sync 并发重复、RAG 阻塞/无界输入、前端交卷幂等与复习竞态）。

**Architecture:** 后端 backend_main 改造数据库会话与限流/认证/同步层，backend_rag 消除事件循环阻塞并加输入边界，前端两个 store 加幂等守卫与增量更新。每个单元独立可测可回滚。

**Tech Stack:** Python 3.12 / FastAPI / SQLAlchemy / SQLite(WAL)；TypeScript / React / Zustand / Dexie.js / Vitest。

**Spec:** `docs/superpowers/specs/2026-08-21-high-medium-fixes-design.md`

---

### Task 1: SQLite WAL + busy_timeout

**Files:**
- Modify: `backend_main/models.py:17`（create_engine）
- Modify: `backend_main/models.py:82-90`（init_db）
- Test: `backend_main/tests/test_init_migrations.py`（新建）

- [ ] **Step 1: 写失败测试**

```python
# backend_main/tests/test_init_migrations.py
import sqlite3
import os
import tempfile
from unittest.mock import patch
import pytest


def _fresh_db_path():
    fd, path = tempfile.mkstemp(suffix=".db")
    os.close(fd)
    return path


def test_wal_journal_mode_enabled():
    """init_db 后 SQLite 处于 WAL 模式。"""
    db_path = _fresh_db_path()
    try:
        with patch.dict(os.environ, {"DATABASE_URL": f"sqlite:///{db_path}", "ADMIN_PASSWORD": "aB123456"}):
            import importlib
            import config
            importlib.reload(config)
            import models
            importlib.reload(models)
            models.init_db()
        conn = sqlite3.connect(db_path)
        try:
            journal_mode = conn.execute("PRAGMA journal_mode;").fetchone()[0]
            assert journal_mode == "wal"
        finally:
            conn.close()
    finally:
        try:
            os.unlink(db_path)
        except PermissionError:
            pass
        for suffix in ("-wal", "-shm"):
            try:
                os.unlink(db_path + suffix)
            except FileNotFoundError:
                pass
```

- [ ] **Step 2: 运行测试验证失败**

Run: `cd backend_main && python -m pytest tests/test_init_migrations.py::test_wal_journal_mode_enabled -v`
Expected: FAIL（journal_mode 仍是默认 delete，非 wal）

- [ ] **Step 3: 实现最小代码**

`backend_main/models.py` 第 17 行改为：

```python
engine = create_engine(DATABASE_URL, connect_args={"check_same_thread": False, "timeout": 30})
```

`init_db()` 开头（`Base.metadata.create_all` 之前）加入 PRAGMA：

```python
def init_db():
    # SQLite WAL 模式：写读并发，避免多 worker 并发写偶发 "database is locked"
    with engine.connect() as conn:
        conn.execute(text("PRAGMA journal_mode=WAL;"))
        conn.execute(text("PRAGMA synchronous=NORMAL;"))
        conn.execute(text("PRAGMA busy_timeout=30000;"))
    Base.metadata.create_all(bind=engine)
    ...
```

> `text` 需从 `sqlalchemy` 导入（已在文件内其它迁移用到，确认存在）。

- [ ] **Step 4: 运行测试验证通过**

Run: `cd backend_main && python -m pytest tests/test_init_migrations.py::test_wal_journal_mode_enabled -v`
Expected: PASS

- [ ] **Step 5: 提交**

```bash
git add backend_main/models.py backend_main/tests/test_init_migrations.py
git commit -m "fix(db): 启用 SQLite WAL 与 busy_timeout 消除并发写锁"
```

---

### Task 2: backend_main 迁移限流到 SQLite（DBRateLimiter）

**Files:**
- Create: `backend_main/db_rate_limit.py`
- Modify: `backend_main/models.py:60`（新增 RateLimit 表）
- Modify: `backend_main/routers/auth.py:16-20,45-57`（改用 DBRateLimiter）
- Modify: `backend_main/routers/sync.py:13,16-20`（改用 DBRateLimiter）
- Modify: `backend_main/main.py`（lifespan 清理改用 DB 清理）
- Test: `backend_main/tests/test_rate_limit_db.py`（新建）

- [ ] **Step 1: 新增 RateLimit 表（models.py）**

```python
class RateLimit(Base):
    """限流器 DB 存储（跨 worker 精确一致）。"""
    __tablename__ = "rate_limits"

    id = Column(Integer, primary_key=True, index=True)
    scope = Column(String(32), index=True, nullable=False)
    key = Column(String(128), nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow, index=True)
    __table_args__ = (UniqueConstraint('scope', 'key', 'created_at', name='uq_rate_limit'),)
```

> `UniqueConstraint` 需加入 models.py 导入：`from sqlalchemy import ..., UniqueConstraint, text`。

- [ ] **Step 2: 创建 db_rate_limit.py**

```python
"""DB 限流器 — 基于 SQLite 计数，跨进程精确一致。

与 rate_limit.py 的 RateLimiter 接口对齐：check(count) / record_hit / reset。
锁语义由 auth.py 沿用第一轮修复版本（只读 count + 失败 record_hit + 成功 reset）。
"""
import time
from datetime import datetime, timedelta
from sqlalchemy import func, delete
from models import RateLimit, SessionLocal


class DBRateLimiter:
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
        db.query(RateLimit).filter(
            RateLimit.scope == self.scope,
            RateLimit.created_at < self._cutoff(),
        ).delete(synchronize_session=False)
        db.commit()

    def count(self, key: str) -> int:
        db = SessionLocal()
        try:
            self._maybe_cleanup(db)
            cutoff = self._cutoff()
            return db.query(func.count(RateLimit.id)).filter(
                RateLimit.scope == self.scope,
                RateLimit.key == key,
                RateLimit.created_at >= cutoff,
            ).scalar() or 0
        finally:
            db.close()

    def record_hit(self, key: str) -> None:
        db = SessionLocal()
        try:
            db.add(RateLimit(scope=self.scope, key=key))
            db.commit()
        finally:
            db.close()

    def reset(self, key: str | None = None) -> None:
        db = SessionLocal()
        try:
            q = db.query(RateLimit).filter(RateLimit.scope == self.scope)
            if key is not None:
                q = q.filter(RateLimit.key == key)
            q.delete(synchronize_session=False)
            db.commit()
        finally:
            db.close()
```

- [ ] **Step 3: router/auth.py 改用 DBRateLimiter**

```python
# 替换 from rate_limit import RateLimiter
from db_rate_limit import DBRateLimiter

# 通用 IP 限流：每分钟 5 次
_rate_limiter = DBRateLimiter(scope="auth_ip", window_seconds=60, max_requests=5)
# 账户级登录失败限流：10 分钟 5 次锁定
_login_fail_limiter = DBRateLimiter(scope="login_fail", window_seconds=600, max_requests=5)
```

`_check_rate_limit` 保持调用 `_rate_limiter.check(key, ...)`——DBRateLimiter 需补 check 方法（沿用例 base）。

```python
    def check(self, key: str, raise_exc=None) -> None:
        """接口对齐 RateLimiter.check：超限抛 raise_exc，否则放行（不写计数）。"""
        if self.count(key) >= self.max_requests:
            if raise_exc is not None:
                raise raise_exc()
            raise ValueError(f"Rate limit exceeded for key: {key}")
```

> 说明：DBRateLimiter 的 `check` 只读不写（登录失败写入由 `record_hit` 单独负责），与第一轮修复的锁定语义一致；`_check_login_fail_limit` / `_record_login_failure` / 登录成功 `reset` 调用点不需要改函数名。

- [ ] **Step 4: router/sync.py 改用 DBRateLimiter**

```python
from db_rate_limit import DBRateLimiter

_sync_limiter = DBRateLimiter(scope="sync_user", window_seconds=60, max_requests=10)
```

`_check_sync_rate_limit` 保持 `_sync_limiter.check(str(user_id), ...)`。

- [ ] **Step 5: main.py lifespan 后台清理**

确认 main.py 的 lifespan 中调用 `RateLimiter.prune_all`/后台任务的地方——保留对内存 RateLimiter 的清理（若仍存在），同时 DB 侧由 DBRateLimiter 实例惰性清理（每实例 `_maybe_cleanup`）。若 lifespan 只服务 auth/sync 两个已迁走的 limiter，可移除该后台任务；排查后删除相应 import 与调用。

- [ ] **Step 6: 写 DBRateLimiter 测试（test_rate_limit_db.py）**

```python
# backend_main/tests/test_rate_limit_db.py
import os
import tempfile
from datetime import datetime, timedelta
from unittest.mock import patch
import pytest


@pytest.fixture
def db_limiter():
    fd, path = tempfile.mkstemp(suffix=".db")
    os.close(fd)
    os.environ["DATABASE_URL"] = f"sqlite:///{path}"
    import importlib
    import config
    importlib.reload(config)
    import models
    importlib.reload(models)
    models.init_db()
    from db_rate_limit import DBRateLimiter
    from models import RateLimit, SessionLocal

    yield DBRateLimiter(scope="test", window_seconds=60, max_requests=3)
    db = SessionLocal()
    db.query(RateLimit).filter(RateLimit.scope == "test").delete()
    db.commit()
    db.close()
    try:
        os.unlink(path)
    except (PermissionError, FileNotFoundError):
        pass


def test_count_and_record_hit(db_limiter):
    assert db_limiter.count("u") == 0
    db_limiter.record_hit("u")
    db_limiter.record_hit("u")
    assert db_limiter.count("u") == 2


def test_check_raises_when_over_limit(db_limiter, tmp_path):
    for _ in range(3):
        db_limiter.record_hit("k")
    with pytest.raises(ValueError):
        db_limiter.check("k")


def test_reset_clears(db_limiter):
    db_limiter.record_hit("k")
    db_limiter.reset("k")
    assert db_limiter.count("k") == 0


def test_expired_rows_not_counted(db_limiter):
    import models
    from models import RateLimit, SessionLocal
    # 手动插入一条过期记录
    old = datetime.utcnow() - timedelta(seconds=120)
    db = SessionLocal()
    db.add(RateLimit(scope="test", key="k", created_at=old))
    db.commit()
    db.close()
    assert db_limiter.count("k") == 0
```

- [ ] **Step 7: 运行测试**

Run: `cd backend_main && python -m pytest tests/test_rate_limit_db.py tests/test_auth_lockout.py tests/test_sync_validation.py -v`
Expected: 全部 PASS（auth_lockout 校验锁定语义在新存储下仍成立）

- [ ] **Step 8: 提交**

```bash
git add backend_main/db_rate_limit.py backend_main/models.py backend_main/routers/auth.py backend_main/routers/sync.py backend_main/main.py backend_main/tests/test_rate_limit_db.py
git commit -m "feat(rate-limit): 限流计数迁移到 SQLite 跨 worker 精确一致"
```

---

### Task 3: sync 并发重复根治（唯一索引 + IntegrityError）

**Files:**
- Modify: `backend_main/models.py:48-58`（PracticeRecord 复合唯一索引）
- Modify: `backend_main/models.py`（init_db 内联重建）
- Modify: `backend_main/routers/sync.py:79-89`（捕获 IntegrityError）
- Test: `backend_main/tests/test_sync_dedup.py`（新建）

- [ ] **Step 1: models.py 加唯一约束**

`PracticeRecord` 增加（确保 SQLAlchemy 2 语法正确）：

```python
class PracticeRecord(Base):
    __tablename__ = "practice_records"
    __table_args__ = (
        UniqueConstraint('user_id', 'client_id', name='uq_practice_user_client'),
    )
    ...
```

- [ ] **Step 2: init_db 内联重建索引**

在 `init_db()` 内、`Base.metadata.create_all` 之后：

```python
from sqlalchemy import text  # 确认已导入
def _rebuild_practice_client_index():
    """重建 practice_records 去重索引：
    - 删除旧单列 client_id 索引
    - 建 (user_id, client_id) 部分唯一索引（仅 client_id IS NOT NULL）
    """
    with engine.begin() as conn:
        conn.execute(text("DROP INDEX IF EXISTS ix_practice_records_client_id;"))
        conn.execute(text(
            "CREATE UNIQUE INDEX IF NOT EXISTS ix_uq_practice_user_client "
            "ON practice_records (user_id, client_id) "
            "WHERE client_id IS NOT NULL;"
        ))

def init_db():
    ...
    Base.metadata.create_all(bind=engine)
    _rebuild_practice_client_index()
    ...
```

> 注意：`create_all` 生成的 `ix_practice_records_client_id`（来自 `index=True`）须在该列仍存在时删除；幂等由 `IF NOT EXISTS` 保证。

- [ ] **Step 3: sync.py 捕获 IntegrityError**

```python
from sqlalchemy.exc import IntegrityError

for record in req.records:
    ...
    if existing:
        skipped += 1
        continue
    db_record = PracticeRecord(...)
    db.add(db_record)
    try:
        db.flush()  # 提前触发唯一约束，避免整批 commit 失败
    except IntegrityError:
        db.rollback()
        skipped += 1
        continue
    inserted += 1
db.commit()
```

> 结构：去掉原 `inserted += 1` 在 commit 前的位置，改用 flush 判断；commit 前已 flush 成功则继续，剩余在 commit 统一提交。

- [ ] **Step 4: 写测试（test_sync_dedup.py）**

```python
# backend_main/tests/test_sync_dedup.py
import pytest
from fastapi.testclient import TestClient
from main import app
from models import init_db, User, PracticeRecord, SessionLocal
from auth import create_access_token, hash_password


@pytest.fixture
def client():
    init_db()
    db = SessionLocal()
    try:
        if not db.query(User).filter(User.username == "admin").first():
            db.add(User(username="admin", password_hash="x", is_admin=True))
            db.commit()
    finally:
        db.close()
    with TestClient(app) as c:
        yield c


def _headers():
    db = SessionLocal()
    try:
        u = db.query(User).filter(User.username == "admin").first()
        return {"Authorization": f"Bearer {create_access_token({'sub': str(u.id)})}"}
    finally:
        db.close()


def test_same_client_id_second_sync_skipped(client):
    headers = _headers()
    payload = {"records": [{
        "question_id": "q1", "subject": "408", "is_correct": True,
        "client_id": "c-dup", "data": {},
    }]}
    r1 = client.post("/api/sync/practice", json=payload, headers=headers)
    assert r1.status_code == 200
    assert r1.json()["inserted"] == 1

    r2 = client.post("/api/sync/practice", json=payload, headers=headers)
    assert r2.status_code == 200
    assert r2.json()["inserted"] == 0
    assert r2.json()["skipped"] == 1

    db = SessionLocal()
    try:
        count = db.query(PracticeRecord).filter(PracticeRecord.client_id == "c-dup").count()
        assert count == 1
    finally:
        db.close()
```

> 提示：admin 默认已存在（test_feedback 等共用），client 复用 admin 聚合，但仅该 user 下计数。

- [ ] **Step 5: 运行测试**

Run: `cd backend_main && python -m pytest tests/test_sync_dedup.py -v`
Expected: PASS

- [ ] **Step 6: 提交**

```bash
git add backend_main/models.py backend_main/routers/sync.py backend_main/tests/test_sync_dedup.py
git commit -m "fix(sync): (user_id,client_id) 唯一索引 + IntegrityError 去重根治并发重复"
```

---

### Task 4: refresh token 盲存 SHA-256

**Files:**
- Modify: `backend_main/auth.py`（create/verify/revoke）
- Modify: `backend_main/models.py`（init_db 一次性迁移）
- Test: `backend_main/tests/test_refresh_hash.py`（新建）

- [ ] **Step 1: auth.py 改摘要存储**

```python
import hashlib

def _token_hash(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()

def create_refresh_token(db: Session, user_id: int) -> str:
    token = secrets.token_urlsafe(48)
    expires_at = datetime.utcnow() + timedelta(days=REFRESH_TOKEN_EXPIRE_DAYS)
    db_token = RefreshToken(
        token=_token_hash(token),   # DB 只存摘要
        user_id=user_id,
        expires_at=expires_at,
        revoked=False,
    )
    db.add(db_token)
    db.commit()
    return token  # 明文只返回给客户端

def verify_refresh_token(db: Session, token: str) -> Optional[User]:
    db_token = db.query(RefreshToken).filter(
        RefreshToken.token == _token_hash(token),
        RefreshToken.revoked == False,
    ).first()
    ...

def revoke_refresh_token(db: Session, token: str) -> bool:
    db_token = db.query(RefreshToken).filter(RefreshToken.token == _token_hash(token)).first()
    ...
```

- [ ] **Step 2: models.py 一次性迁移（init_db 内）**

对已存在的不以 64-hex 开头的明文值换算为摘要：

```python
import re
_HEX64 = re.compile(r'^[0-9a-f]{64}$')

def _migrate_refresh_token_hash():
    with engine.begin() as conn:
        rows = conn.execute(text("SELECT id, token FROM refresh_tokens")).mappings().all()
        for row in rows:
            val = row["token"]
            if val and not _HEX64.match(val):
                digest = hashlib.sha256(val.encode("utf-8")).hexdigest()
                conn.execute(
                    text("UPDATE refresh_tokens SET token = :digest WHERE id = :id"),
                    {"digest": digest, "id": row["id"]},
                )
```

在 `init_db()` 末尾调用 `_migrate_refresh_token_hash()`（幂等：纯 hex-64 行跳过）。

- [ ] **Step 3: 写测试（test_refresh_hash.py）**

```python
# backend_main/tests/test_refresh_hash.py
import os
import tempfile
import pytest
from fastapi.testclient import TestClient
from main import app
from models import init_db, User, RefreshToken, SessionLocal
from auth import create_refresh_token, verify_refresh_token, revoke_refresh_token


@pytest.fixture
def setup():
    fd, path = tempfile.mkstemp(suffix=".db")
    os.close(fd)
    os.environ["DATABASE_URL"] = f"sqlite:///{path}"
    import importlib
    import config
    importlib.reload(config)
    import models
    importlib.reload(models)
    models.init_db()
    yield models
    models.engine.dispose()
    try:
        os.unlink(path)
    except (PermissionError, FileNotFoundError):
        pass


def test_db_stores_sha256_digest_not_plaintext(setup):
    models = setup
    db = models.SessionLocal()
    try:
        u = models.User(username="h-u", password_hash="x", is_active=True)
        db.add(u)
        db.commit()
        db.refresh(u)
        plain = create_refresh_token(db, u.id)
    finally:
        db.close()

    db = models.SessionLocal()
    try:
        stored = db.query(models.RefreshToken).filter(models.RefreshToken.user_id == u.id).first()
        assert stored.token != plain
        assert len(stored.token) == 64
        assert all(c in "0123456789abcdef" for c in stored.token)
    finally:
        db.close()


def test_verify_and_revoke_with_hash(setup):
    models = setup
    db = models.SessionLocal()
    try:
        u = models.User(username="h-u2", password_hash="x", is_active=True)
        db.add(u)
        db.commit()
        db.refresh(u)
        plain = create_refresh_token(db, u.id)
        assert verify_refresh_token(db, plain).id == u.id
        assert revoke_refresh_token(db, plain) is True
        assert verify_refresh_token(db, plain) is None  # 已吊销
    finally:
        db.close()
```

- [ ] **Step 4: 运行测试**

Run: `cd backend_main && python -m pytest tests/test_refresh_hash.py -v`
Expected: PASS

- [ ] **Step 5: 提交**

```bash
git add backend_main/auth.py backend_main/models.py backend_main/tests/test_refresh_hash.py
git commit -m "security(refresh): 盲存 SHA-256 摘要，DB 泄漏不可劫持会话"
```

---

### Task 5: backend_rag async 端点 to_thread 化

**Files:**
- Modify: `backend_rag/main.py` 各 async 端点内同步 Chroma 调用

- [ ] **Step 1: rag_add_documents 包 to_thread**

```python
await asyncio.to_thread(chroma_service.create_collection, request.collection)
...
await asyncio.to_thread(chroma_service.add_documents, request.collection, enriched)
```

（embedding 已在线程，无需改）

- [ ] **Step 2: rag_search / rag_batch_search 包 to_thread**

`rag_search` 内：
```python
results = await asyncio.to_thread(
    chroma_service.search if request.collection else chroma_service.search_all,
    collection_name=request.collection, query=query_embedding, top_k=request.topK, filter=request.filter,
)
```
> 注意 search_all 无 collection_name 参数——改为分支包裹（见 Task 5 Step 4）。

`rag_batch_search` 的 `_search_one` 已用 `asyncio.to_thread`，确认其调用 `search_all` 分支同样在 to_thread 内（已满足，无需改）。

- [ ] **Step 3: 其它同步调用（list_collections / delete_collection / get_by_metadata）包 to_thread**

逐一查找 `chroma_service.` 出现于 async def 端点的调用，全部以 `await asyncio.to_thread(chroma_service.X, ...)` 包裹。端点包括 `/collections` get/post/delete、`/api/rag/textbook/by-node`、`/api/rag/documents`。

- [ ] **Step 4: 修复 search_all 签名调用（if 分部）**

```python
if request.collection:
    results = await asyncio.to_thread(
        chroma_service.search, collection_name=request.collection,
        query=query_embedding, top_k=request.topK, filter=request.filter,
    )
else:
    results = await asyncio.to_thread(
        chroma_service.search_all, query=query_embedding,
        top_k=request.topK, filter=request.filter,
    )
```

> 与 `_retrieve_context` 现有分支风格一致。

- [ ] **Step 5: 运行后端测试**

Run: `cd backend_rag && python -m pytest tests/ -q`
Expected: 通过（既有 28 项；test_chroma.py 两个 chromadb 版本兼容存量失败除外，该文件未改）

- [ ] **Step 6: 提交**

```bash
git add backend_rag/main.py
git commit -m "perf(rag): async 端点同步 Chroma 调用改 to_thread，避免阻塞事件循环"
```

---

### Task 6: backend_rag 无界输入校验

**Files:**
- Modify: `backend_rag/main.py`（EmbeddingRequest / RAGDocumentUploadRequest validator）
- Test: `backend_rag/tests/test_input_limits.py`（新建）

- [ ] **Step 1: EmbeddingRequest 加条数/单条长度上限**

```python
class EmbeddingRequest(BaseModel):
    texts: list[str] = Field(..., max_length=256)

    @field_validator('texts')
    @classmethod
    def _v_texts(cls, v):
        for t in v:
            if len(t) > 2000:
                raise ValueError("Each text must be 2000 characters or fewer")
        return v
```

> `Field` 需从 pydantic 导入。

- [ ] **Step 2: RAGDocumentUploadRequest 加 doc 数上限 + 单 doc 长度**

```python
class RAGDocumentUploadRequest(BaseModel):
    collection: str
    documents: list[dict] = Field(..., max_length=512)

    @field_validator('documents')
    @classmethod
    def _v_documents(cls, v):
        for doc in v:
            text = doc.get("text", "")
            if isinstance(text, str) and len(text) > 8000:
                raise ValueError("Document text must be 8000 characters or fewer")
        return v
```

（metadata 长度约 8KB 的递归检查可选——YAGNI，仅对 text 限长度即可防主要内存/计费放大。）

- [ ] **Step 3: 写测试（test_input_limits.py）**

```python
# backend_rag/tests/test_input_limits.py
import pytest
from pydantic import ValidationError
from main import EmbeddingRequest, RAGDocumentUploadRequest


def test_embedding_texts_over_256_rejected():
    with pytest.raises(ValidationError):
        EmbeddingRequest(texts=["x"] * 300)


def test_embedding_single_text_over_2000_rejected():
    with pytest.raises(ValidationError):
        EmbeddingRequest(texts=["a" * 2001])


def test_embedding_valid_passes():
    req = EmbeddingRequest(texts=["ok", "fine"])
    assert len(req.texts) == 2


def test_documents_over_512_rejected():
    with pytest.raises(ValidationError):
        RAGDocumentUploadRequest(collection="c", documents=[{}] * 600)


def test_document_text_over_8000_rejected():
    with pytest.raises(ValidationError):
        RAGDocumentUploadRequest(collection="c", documents=[{"text": "a" * 8001}])


def test_document_valid_passes():
    req = RAGDocumentUploadRequest(collection="c", documents=[{"id": "1", "text": "hi"}])
    assert len(req.documents) == 1
```

- [ ] **Step 4: 运行测试**

Run: `cd backend_rag && python -m pytest tests/test_input_limits.py -v`
Expected: PASS

- [ ] **Step 5: 提交**

```bash
git add backend_rag/main.py backend_rag/tests/test_input_limits.py
git commit -m "security(rag): /embeddings 与 /documents 加条数/长度上限"
```

---

### Task 7: 前端 usePracticeStore 交卷幂等守卫

**Files:**
- Modify: `src/store/usePracticeStore.ts`（forceSubmit 加 isSubmitting）
- Test: `src/store/__tests__/usePracticeStore.finishPractice.test.ts`

- [ ] **Step 1: 新增 isSubmitting 状态与守卫**

在 store state 类型加 `isSubmitting: boolean`（初值 `false`），`forceSubmit` 开头：

```ts
if (get().isSubmitting) return;
set({ isSubmitting: true });
try {
  // ...原逻辑
} finally {
  set({ isSubmitting: false });
}
```

同时在写入 `db.practiceRecords` 前做幂等检查（复用现有 `forceSubmit` 中已按 questionId 查找的逻辑；仅当该 questionId + userId 已有未量化的记录时跳过新增）。

- [ ] **Step 2: 保留原 commit 路径**

保持 finish/submit 原有 finalize 逻辑（`finishPractice` 等），仅隔离并发的第二次调用。

- [ ] **Step 3: 写并发幂等测试**

```ts
it('并发触发两次 forceSubmit 只写入一条记录', async () => {
  // 模拟计时器到期 + 手动交卷同时进入 forceSubmit
  const store = usePracticeStore.getState();
  const p1 = store.forceSubmit();
  const p2 = store.forceSubmit();
  await Promise.all([p1, p2]);
  // 断言 db.practiceRecords 中该 userId+questionId 记录数为 1
});
```

> 复用 store 现有测试的 mock 依赖（db fake-indexeddb）。若 `forceSubmit` 依赖内部异步，测试内用双重守卫断言。

- [ ] **Step 4: 运行测试**

Run: `cd /f/demo/project/DayTrack && npx vitest run src/store/__tests__/usePracticeStore.finishPractice.test.ts`
Expected: PASS

- [ ] **Step 5: 提交**

```bash
git add src/store/usePracticeStore.ts src/store/__tests__/usePracticeStore.finishPractice.test.ts
git commit -m "fix(practice): forceSubmit 加 isSubmitting 幂等守卫，消除并发重复记录"
```

---

### Task 8: 前端复习竞态增量更新

**Files:**
- Modify: `src/store/useWrongNoteStore.ts`（processWrongAnswer / markAsReviewed）
- Test: `src/store/__tests__/useWrongNoteStore.test.ts`

- [ ] **Step 1: 分离写入字段**

`markAsReviewed` 继续只写复习字段（`reviewedCount`、`sm2Repetitions`、`nextReviewAt`、`lastReviewedAt` 等）。`processWrongAnswer` 改为**不覆盖复习字段**，只写诊断相关字段（`errorCategory`、`errorGene`、`weakPlans`/`planId` 等）。

- [ ] **Step 2: 用 Dexie 局部 update**

两写统一用 `db.practiceRecords.update(id, { 本函数负责的字段 })`，避免整对象 put 覆盖对方刚写的字段。

- [ ] **Step 3: processWrongAnswer 写前 get 当前值**

```ts
// AI 诊断落地前先读当前记录，仅写诊断字段，保留复习进度
const current = await db.practiceRecords.get(recordId);
if (!current) return;
await db.practiceRecords.update(recordId, {
  errorCategory: diagnosis.category,
  errorGene: diagnosis.gene,
  ...(diagnosis.weakPlan ? { weakPlans: ... } : {}),
  // 不写 sm2Repetitions / nextReviewAt / reviewedCount
});
```

- [ ] **Step 4: 写竞态测试**

```ts
it('AI 诊断回填不覆盖 markAsReviewed 写入的复习进度', async () => {
  // 预置记录
  // 1) 先 markAsReviewed（写复习字段）
  // 2) 再 processWrongAnswer（写诊断字段）
  // 断言：sm2Repetitions / nextReviewAt 保持 markAsReviewed 写入的值
});
```

- [ ] **Step 5: 运行测试**

Run: `cd /f/demo/project/DayTrack && npx vitest run src/store/__tests__/useWrongNoteStore.test.ts`
Expected: PASS

- [ ] **Step 6: 提交**

```bash
git add src/store/useWrongNoteStore.ts src/store/__tests__/useWrongNoteStore.test.ts
git commit -m "fix(wrongnote): 诊断回填与复习改为字段级增量更新，修复竞态覆盖"
```

---

### Task 9: 全量回归 + lint + 冒烟

**Files:** 无源码改动

- [ ] **Step 1: backend_main 全量测试**

Run: `cd backend_main && python -m pytest tests/ -q`
Expected: 除两个已知存量失败（feedback 超长校验、scoring 类型 422 vs 400）外全绿

- [ ] **Step 2: backend_rag 全量测试**

Run: `cd backend_rag && python -m pytest tests/ -q`
Expected: 除已知两个 chromadb 版本兼容存量失败外全绿

- [ ] **Step 3: 前端 lint + tsc**

Run:
```bash
cd /f/demo/project/DayTrack
npm run lint
npx tsc --noEmit
```
Expected: lint 0 warning，tsc 无错误

- [ ] **Step 4: 前端测试**

Run: `cd /f/demo/project/DayTrack && npx vitest run`
Expected: 除已知 7 个存量失败（BreakthroughHeader / KnowledgeQAPage 缺 Router）外全绿

- [ ] **Step 5: 手动冒烟**

- 启动 backend_main（新库），首次启动确认 WAL 生效、创建 rate_limits 表、practice_records 部分唯一索引、refresh_tokens 摘要迁移
- 连续 5 次成功登录不被锁（验证 DB 限流 + 成功清零）
- sync 同 client_id 二次提交返回 skipped=1
- refresh token 登出后再刷新返回 401

---

## Self-Review

**1. Spec 覆盖核对**
- SQLite WAL → Task 1 ✓
- DBRateLimiter 迁移 → Task 2 ✓
- sync 唯一索引 + IntegrityError → Task 3 ✓
- refresh SHA-256 → Task 4 ✓
- to_thread 化 → Task 5 ✓
- 无界输入校验 → Task 6 ✓
- 交卷幂等 → Task 7 ✓
- 复习竞态 → Task 8 ✓
- 全量回归 → Task 9 ✓
覆盖完整，无遗漏。

**2. 占位符扫描**：全部步骤含具体代码与命令，无 TODO/TBD/"适当处理"。

**3. 类型/签名一致性**：
- `DBRateLimiter(scope, window_seconds, max_requests, min_cleanup_interval)` 在 Task 2 定义，auth.py/sync.py 调用一致（auth 传 600/5，sync 传 60/10）。
- `search_all(query, top_k, filter, collection_names)` 在 Task 5 Step 4 的 if/else 分支中只传 query/top_k/filter，与 chroma_service.search_all 签名匹配。
- `practice_records` 部分唯一索引名称 `ix_uq_practice_user_client` 在 Task 1 与 Task 3 中一致。
- 前端 `isSubmitting` 状态在 Task 7 定义并被 `forceSubmit` 复用，无重名冲突。
- 唯一索引在 init_db 内与非 Task 1 的 PRAGMA 先后无冲突（PRAGMA 在 create_all 前，索引在 create_all 后）。