# 06 · 数据库设计

> DayTrack 采用「浏览器 IndexedDB（前端本地）+ 主后端 SQLite」双层数据存储。RAG 向量数据在 ChromaDB。

## 1. 前端 IndexedDB（Dexie）`src/lib/db.ts`

### 1.1 概览
- 数据库名 `DayTrackDB`，版本管理（**24 个 schema 版本**）。
- 25 张业务表 + 独立 RAG 缓存库 `DayTrackRAGCache`（见下文）。

### 1.2 业务表与主键索引
| 表 | 主键索引 | 典型查询索引 |
| --- | --- | --- |
| `users` | `id` | username, role |
| `tasks` | `id` | status, priority, *tags, *linkedQuestionIds, *linkedWeaknessPlanIds, *linkedMaterialIds |
| `tags` | `++id` | name, color |
| `pages` | `id` | type, parentId, taskId, date, *tags |
| `docPageContents` | `id` | — |
| `materials` | `id` | type, status, difficulty, *tags, *linkedQuestionIds |
| `learningPaths` | `id` | createdAt |
| `settings` | `id` | — |
| `knowledgeEntries` | `id` | subject, chapter |
| `practiceRecords` | `id` | questionId, userId, subject, isCorrect, answeredAt, nextReviewAt, reviewedCount, syncStatus |
| `knowledgeProgress` | `id` | subjectId, nodeId, userId |
| `errorGenes` | `id` | recordId, category, knowledgePoint |
| `weakPlans` | `id` | userId, subject, knowledgePoint, errorCategory, phase, nextReviewAt, *linkedTaskIds |
| `practiceSessions` | `id` | userId, subject, startedAt, syncStatus |
| `aiExplanations` | `id` | questionId, createdAt |
| `subjectProgress` | `id` | userId, subject |
| `questionNotes` | `id` | questionId, userId |
| `featureLinks` | `id` | [sourceType+sourceId] |
| `questionMarks` | `id` | questionId, userId, type, subject |
| `checkins` | `id` | userId, date |
| `pdfAnnotations` | `++id` | userId, materialId |
| `qaHistory` | `id` | — |
| `essayScores` | `id` | — |
| `chapterProgress` | `id` | — |
| `textbookCache` | `nodeId` | — |
| `mockExamResults` | `id` | — |

### 1.3 schema 演进要点
- 新增表/列须递增版本号并写 `upgrade`。
- v17：为 `practiceSessions` 填充 `syncStatus`/`updated_at` 默认值。
- v18：删除废弃表 `xpRecords/userProfile/embeddingCache/ragMessages/ragDailyQuota`。
- v23：`practiceRecords.syncStatus` + `weakPlans.id` 加 `userId:` 前缀（多账号隔离）。
- v24：`mockExamResults` 真题整卷模考成绩表（自评中间态可续评）。

### 1.4 RAG 缓存库 `DayTrackRAGCache`
- 独立 Dexie 库，RAG 检索结果 **5 分钟 TTL** 缓存（`ragCache.ts`）。
- LLM 解析/回答缓存在主库 `aiExplanations` 表，TTL **7 天**。

## 2. 主后端 SQLite（SQLAlchemy）`backend_main/models.py`

数据库 URL：`sqlite:///./daytrack.db`，启用 **WAL 模式**（`PRAGMA journal_mode=WAL`、`busy_timeout=30000`）提升并发写。

核心表（详见 [03-backend-main](03-backend-main.md) §3）：`users`、`knowledge_nodes`、`practice_records`、`llm_usage`、`rate_limits`、`feedbacks`、`error_reports`、`refresh_tokens`、`admin_audit_logs`。

### 关键索引与约束
- `practice_records (user_id, client_id)` **部分唯一索引**（`WHERE client_id IS NOT NULL`）—— 幂等去重。
- `llm_usage (user_id, endpoint, created_at)` —— 配额窗口计数子查询索引。
- `refresh_tokens.token` unique + sha256 摘要存储。

### 启动迁移（幂等）
| 函数 | 作用 |
| --- | --- |
| `_migrate_user_columns()` | 为 users 补 `is_paid`/`paid_until` 列 |
| `_migrate_practice_records_add_client_id()` | 为 practice_records 补 `client_id` 列 + 索引 |
| `_migrate_user_id_columns()` | **practice_records/llm_usage.user_id String→Integer**（建新表→清洗→删旧→改名），历史 username 映射为 id，孤立脏数据删除 |
| `_migrate_refresh_token_hash()` | refresh token 明文 → sha256 |

## 3. ChromaDB 向量库（RAG）

- 类型：嵌入式 `PersistentClient`（本地文件，无 server 进程）。
- collection：`knowledge`、`textbook`、`questions`。
- 数据来源：`data_pipeline/rag_embed` 上传。
- metadata 只接受 str/int/float/bool。

## 4. 时区与统计约定

- `created_at` 以 `datetime.utcnow()` 存 naive UTC。
- 限流/配额「今日」按**北京时间**（UTC+8）归日（`_beijing_today_start_utc`）。
- `ENDPOINT_COST`：chat/explain/scoring = 1，questions = 2。