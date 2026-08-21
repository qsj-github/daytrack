# DayTrack 高危/中危遗留问题修复设计

- 日期：2026-08-21
- 范围：backend_main（限流/认证/同步/SQLite 锁）+ backend_rag（事件循环阻塞/无界输入）+ 前端（交卷幂等/复习竞态）
- 目标：根治首次审查后遗留的高、中优先级缺陷，最小侵入、可测试、可回滚。

## 决策记录（已与用户确认）

| 决策点 | 结论 |
|--------|------|
| 限流存储 | 登录锁定 / IP 限流迁移到 SQLite（与 llm_usage 同模式），跨 worker 精确一致 |
| client_id 唯一约束 | `init_db` 内联重建索引：drop 旧 client_id 索引 → 建唯一复合索引 `(user_id, client_id)` |
| refresh token 存储 | 盲存 SHA-256 摘要；启动时一次性迁移已存明文 |
| SQLite 并发写 | 启用 WAL 模式 + busy_timeout=30 |
| 修复组织 | 集中一次性方案，包含后端不阻塞事件循环 / 后端无界输入校验 / 前端交卷幂等 / 前端复习竞态 四项中优 |
| 已排除 | workers 计数翻倍规避（不采用 workers=1 方案，直接迁 SQLite）|

---

## 第 1 单元：SQLite WAL 与事务配置（高）

### 目标
消除多 worker / 多线程并发写 SQLite 时的偶发 `database is locked` 500，并缩短刷新 token 等短写路径的锁冲突窗口。

### 变更
- `models.py:17`：`create_engine(DATABASE_URL, connect_args={"check_same_thread": False, "timeout": 30})`
- `init_db()`：首次建立连接时执行幂等 PRAGMA：
  ```sql
  PRAGMA journal_mode=WAL;      -- 写读并发，单写者串行化写
  PRAGMA synchronous=NORMAL;
  PRAGMA busy_timeout=30000;    -- 与 timeout=30 对齐
  ```
- PRAGMA 在 `init_db()` 内通过一次 `engine.connect()` 执行并 close，保证后续请求复用已配置的连接。

### 影响与回滚
- WAL 是 SQLite 原生特性，对已有 DB 文件无损。回滚仅需撤销这两行。备份脚本按时复制 `-wal`/`-shm` 文件的说明补充到 deploy 文档（如有）。

---

## 第 2 单元：登录锁定 / IP 限流迁移到 SQLite（高）

### 目标
`--workers 2` 下内存限流器按进程独立计数导致阈值翻倍、锁定不可复现；迁移到 SQLite 后计数全局一致、可清理。

### 变更
- **新增表 `rate_limits`**：
  ```
  id        INTEGER  PK AUTOINCREMENT
  scope     VARCHAR(32)   NOT NULL   -- 'login_ip' | 'login_fail' | 'auth_ip' | 'sync_user'
  key       VARCHAR(128)  NOT NULL   -- scope 内标识（IP 或 username 或 user_id）
  created_at DATETIME    NOT NULL index
  UNIQUE(scope, key) index
  ```
- **新增 `DBRateLimiter`（models.py 或独立 rate_limit 子模块）**，接口对齐现有 `RateLimiter`：
  - `count(scope, key)`：SELECT COUNT(*) WHERE scope,key AND created_at > now-window
  - `record_hit(scope, key)`：INSERT 一行
  - `reset(scope, key=None)`：DELETE 指定或全部
  - 惰性清理：每次 `record_hit`/`count` 有节流地清理该 scope 过期行（`_last_cleanup` 节流 60s）
- **auth.py 变更**：
  - `_login_fail_limiter`、`_rate_limiter` 改为 `DBRateLimiter`
  - `_check_rate_limit`、`_check_login_fail_limit`、`_record_login_failure`、登录成功 `reset` 改用新接口
- **sync.py 变更**：`_sync_limiter` 改用 `DBRateLimiter(scope='sync_user', key=str(user_id))`
- **后台清理**：`lifespan` 中后台任务改为清理 `rate_limits` 表并保留原有 `RateLimiter.prune_all`（若其它仍用内存限流）。

### 与现有 bug 兼容
本次不改变锁定语义（5 次真实失败 / 成功清零 / IP 5/min）——第 2 单元只解决"存储位置"，语义沿用第一轮已修复的版本。

---

## 第 3 单元：sync 并发重复根治（高）

### 目标
`(user_id, client_id)` 无唯一约束，先查后插并发导致重复记录。

### 变更
- **models.py**：`PracticeRecord.__table_args__ = (UniqueConstraint('user_id', 'client_id', name='uq_practice_user_client'),)`
- **init_db 内联重建**（开工前）：
  ```sql
  DROP INDEX IF EXISTS ix_practice_records_client_id;   -- 旧单列索引
  -- 建复合唯一索引（保留外键/查询路径），create_all 不会自动建复合唯一索引，需显式：
  CREATE UNIQUE INDEX IF NOT EXISTS ix_uq_practice_user_client
      ON practice_records (user_id, client_id)
      WHERE client_id IS NOT NULL;                       -- 部分唯一：仅对非空 client_id 生效
  ```
  > 说明：`client_id` 可空。用部分唯一索引可允许多条 NULL（NULL 在唯一索引中互不冲突），与"client_id 存在才去重"的业务一致。
- **sync.py**：INSERT 复用，捕获 `IntegrityError` 计入 `skipped`，回滚后继续下一条。

### 迁移注意
- init_db 在 `Base.metadata.create_all` 后执行。对已有库：`DROP INDEX IF EXISTS` 清旧列索引再建部分唯一索引。
- 幂等：`IF NOT EXISTS` 保证重复启动安全。

---

## 第 4 单元：refresh token 盲存 SHA-256（高）

### 目标
DB 泄漏时无法直接劫持会话。

### 变更
- **auth.py**：
  - `create_refresh_token`：`token = secrets.token_urlsafe(48)`，`digest = sha256(token).hexdigest()`；DB 存 `token_hash=digest`，返回明文 token 给客户端。
  - `verify_refresh_token(db, token)`：`token_hash = sha256(token)`，按 `token_hash` 查找。
  - `revoke_refresh_token(db, token)`：同上换算 hash 后查找吊销。
- **models.py**：
  - 保留列名 `token`，但存储内容改为 SHA-256 摘要（最小侵入，避免 ALTER 迁移）。
  - 更新 `token` 列注释与语义说明：现存的是 `sha256(明文token)` 十六进制摘要。
- **一次性迁移**：init_db 内对表中已存在的不以 64-hex 开头的明文值，逐行 `update token_hash = sha256(token)`；迁移本身幂等。

### 权衡
- 无法在 DB 明文反查/审计原始 token——本次不接受该权衡的替代（保留明文）未选用。
- 不改变客户端接口（客户端仍收到明文 token，用于 header）。

---

## 第 5 单元：backend_rag 不阻塞事件循环（中）

### 目标
5 处 async 端点内同步调用 ChromaDB 阻塞事件循环，拖慢所有并发请求与健康检查。

### 变更
- `chroma_service.search / add_documents / delete_collection / create_collection / get_by_metadata` 为同步 → 在 main.py 端点内用 `asyncio.to_thread` 包裹：
  - `rag_add_documents`（add_documents）
  - `/collections/{name}` create/delete
  - `rag_search/batch_search`（search / search_all）
  - `textbook/by-node`（get_by_metadata）
  - 其余同步读（list_collections）同样 `to_thread`
- 复用已有的 `_retrieve_context` 中 `asyncio.to_thread` 先例。

### 影响
- 单根 Chroma 连接在 to_thread 中并发使用的线程安全由 chromadb PersistentClient 处理；当前已在 `_retrieve_context` 使用同样模式，无新增风险。

---

## 第 6 单元：backend_rag 无界输入校验（中）

### 目标
`/embeddings`、`/api/rag/documents` 无条数 / 长度上限，无界内存分配 + 大量计费调用。

### 变更
- `RAGEmbedRequest.texts`：max_items = 256，每条 text ≤ 2000 字符（对齐代理层查询上限）。
- `RAGDocumentUploadRequest.documents`：max_items = 512；`_normalize_upload_doc` 校验单文档 text/metadata 长度（如 text ≤ 8000 字符，metadata 递归 json ≤ 8KB）。
- 超限返回 422（Pydantic validator）。

---

## 第 7 单元：前端交卷幂等守卫（中）

### 目标
计时器到期 + 手动交卷并发 → 重复 PracticeRecord。

### 变更
- `usePracticeStore`：新增状态 `isSubmitting: boolean`。
  - `forceSubmit` 开头：`if (get().isSubmitting) return; set({ isSubmitting: true })`，`finally` 复位 `false`。
  - 移除"基于入口快照 results 判断重复"的脆弱逻辑：改为在向 db 写入前，用 `db.practiceRecords` 检查该 questionId + userId + answeredAt 是否已存在（幂等）。
- `MockExamPage.handleSubmitExam`：同样加 `isSubmitting` 守卫（可复用 store 或页面级 ref），并发时第二个调用直接返回。

### 测试
- 并发触发两次 `forceSubmit` 只写入一条记录。

---

## 第 8 单元：前端复习竞态（中）

### 目标
`processWrongAnswer`（AI 诊断回填）与 `markAsReviewed` 全量覆盖 sm2 字段互相覆盖，后写者覆盖复习进度。

### 变更
- `useWrongNoteStore`：
  - `processWrongAnswer`：改为增量更新——只写本次诊断补充 / 需要的字段（errorGene/category/weakPlans 等），不覆盖 `sm2Repetitions`/`nextReviewAt` 等复习进度字段。
  - `markAsReviewed`：保留其负责的复习字段写入。
  - 两写合并用 `db.practiceRecords.update(id, {...})` 的局部更新语义（Dexie update 只改给定字段），避免拉取旧完整对象再整体 put。
- 若两者同时改同一字段（如 nextReviewAt），以时间戳较新者为准；在 `processWrongAnswer` 写回前先 `get` 当前值，仅当 AI 诊断结果不携带该字段时不写。

### 测试
- 模拟"答错 → 立即 markAsReviewed → AI 诊断落地"顺序，验证诊断回填不覆盖复习进度字段。

---

## 测试策略汇总
- backend_main：pytest 新增 `test_rate_limit_db.py`（DBRateLimiter 语义）、`test_sync_dedup.py`（IntegrityError→skipped）、`test_refresh_hash.py`（盲存摘要 + verify/revoke）、`test_init_migrations.py`（PRAGMA WAL + 部分唯一索引 + SHA 迁移幂等）。
- backend_rag：新增 `test_input_limits.py`（texts/documents 上限）、`test_to_thread_endpoints.py`（mock 同步服务断言 to_thread 被调用）。
- 前端：`usePracticeStore.finishPractice.test` 增并发幂等；`useWrongNoteStore.test` 增竞态用例。

## 回归与回滚
- 每单元独立可回滚：WAL 删 PRAGMA、DBRateLimiter 切回内存、唯一索引 drop、摘要改回明文、to_thread 去掉包裹、校验上限放宽、幂等守卫移除。
- 回滚成本均为"撤销少量代码行"，无数据迁移依赖。

## 交付顺序（实现 plan 用）
1. SQLite WAL（低风险先落地）
2. backend_rag：to_thread 包装 + 输入校验（隔离）
3. backend_main：DBRateLimiter 替换 → 唯一索引 + sync 去重 → refresh hash 迁移
4. 前端：交卷幂等 → 复习竞态
5. 全量回归 + lint + 浏览器冒烟