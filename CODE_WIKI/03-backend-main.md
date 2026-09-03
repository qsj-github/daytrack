# 03 · 后端 main（FastAPI + SQLite）

> 目录：`backend_main/`，服务端口 **3001**。职责：认证、用户管理、练习同步、RAG 代理、AI 评分、反馈收集与审计。

## 1. 启动与生命周期

入口：[main.py](../backend_main/main.py)

- `lifespan` 启动时执行 `init_db()`，校验 `ADMIN_PASSWORD`（≥8 字符，否则 exit），无 admin 则种子创建；启动后台任务 `_periodic_token_cleanup()` 每小时清理过期/吊销 refresh token。
- 中间件：
  - `csrf_origin_guard` — 跨站写请求校验 `Origin` 是否在 `ALLOWED_ORIGINS`。
  - 全局异常处理 — 生产环境不泄露堆栈，返回通用 500。
- CORS：生产必须显式配置 `CORS_ORIGINS`；未配置则禁止跨域。生产禁用 `/docs`、`/redoc`、`/openapi.json`。
- 公开端点：`GET /health`、`GET /api/config`（功能开关，无需认证）。

## 2. 配置（`config.py`）

| 配置项 | 说明 |
| --- | --- |
| `DATABASE_URL` | SQLite 连接串，默认 `sqlite:///./daytrack.db` |
| `SECRET_KEY` | JWT 签名密钥；生产必填，否则启动失败 |
| `ALGORITHM` / `ACCESS_TOKEN_EXPIRE_MINUTES` / `REFRESH_TOKEN_EXPIRE_DAYS` | HS256，access 24h，refresh 7d |
| `COOKIE_SAMESITE` / `COOKIE_SECURE` | 生产 None+Secure，开发 Lax |
| `FREE/PAID_RATE_LIMIT_PER_MINUTE`、`FREE/PAID_DAILY_LIMIT` | RAG 配额（免费/付费） |
| `LLM_*` | 评分 LLM 配置（智谱 GLM） |
| `SCORING_*` | 评分独立限流 |
| `ENABLE_PAYMENT/AI/DATA_EXPORT/ACCOUNT_DELETION` | 功能开关 |

## 3. 数据模型（`models.py`）

主模型（表）：

| 模型 / 表 | 关键字段 | 说明 |
| --- | --- | --- |
| `User` / `users` | id, username(unique), password_hash, is_admin, is_active, is_paid, paid_until | 用户 |
| `KnowledgeNode` / `knowledge_nodes` | subject, node_id(unique), label, parent_id, level, chapter | 知识节点 |
| `PracticeRecord` / `practice_records` | user_id, question_id, is_correct, data(JSON), client_id | 练习记录；`(user_id, client_id)` 部分唯一索引幂等去重 |
| `LLMUsage` / `llm_usage` | user_id, endpoint(chat/explain/questions/scoring), created_at | 配额计数 |
| `RateLimit` / `rate_limits` | scope, key, created_at | DB 限流计数 |
| `Feedback` / `feedbacks` | user_id, username, content | Bug 反馈 |
| `ErrorReport` / `error_reports` | user_id(nullable), kind, message, stack, page_url, user_agent, app_version | 前端错误上报 |
| `RefreshToken` / `refresh_tokens` | token(sha256), user_id, expires_at, revoked | Refresh token（仅存摘要） |
| `AdminAuditLog` / `admin_audit_logs` | admin_id, action, target_type, detail(JSON), ip_address | 管理员审计 |

关键函数：
- `init_db()` — WAL 模式 + `create_all` + 各幂等迁移。
- `_migrate_user_id_columns()` — 将 `practice_records`/`llm_usage.user_id` 由 String 统一为 Integer（建新表→清洗→删旧→改名），并做历史 username→id 映射。
- `_migrate_refresh_token_hash()` — 明文 refresh token → sha256。
- `try_consume_quota()` — RAG 配额**原子扣减**（单条 `INSERT...SELECT`，杜绝并发超发）。
- `try_consume_scoring_quota()` — 评分独立配额原子扣减。
- `check_rate_limit()` / `check_scoring_rate_limit()` — 检查限流与日额度。
- `refund_usage(usage_id)` — 调用失败回滚预扣配额（SSE 断开时使用）。
- `cleanup_expired_tokens()` — 清理过期/吊销>30 天 token。
- `record_admin_audit()` — 管理员审计日志（与业务同事务提交）。

## 4. 鉴权（`auth.py` + `routers/auth.py`）

- `hash_password` / `verify_password` — 密码哈希与校验。
- JWT 创建/解析；refresh token 仅存 sha256。
- Cookie 会话读取、当前用户归因、管理员校验。
- 路由 `/api/auth/*`：`register`、`login`、`refresh`、`logout`、`me`。
  - 登录集成**登录失败锁定**（DB 限流：5 次 → 10 分钟）。
  - Cookie 签发/清除（HttpOnly）。

## 5. 限流（`rate_limit.py` + `db_rate_limit.py`）

- **内存限流器** `rate_limit.py`：固定窗口、过期 key 清理、并发锁；用于轻量场景。
- **DB 限流器** `db_rate_limit.py`：基于 `RateLimit` 表，`check()` 语义为「超限抛异常、放行即计数」，跨 worker 一致；用于认证 IP、登录失败锁定、同步限流等。

## 6. 路由模块（`routers/`）

| Router | 端点（示例） | 职责 |
| --- | --- | --- |
| `auth.py` | `/api/auth/*` | 注册/登录/刷新/登出/当前用户 |
| `admin.py` | `/api/admin/*` | 用户管理、知识节点增删改（记录审计） |
| `sync.py` | `/api/sync/practice` | 练习记录上行同步（幂等去重、限流） |
| `rag_proxy.py` | `/api/rag/*` | 代理到 RAG 后端，**强制 `verify_api_key`**，按 user 配额 |
| `scoring.py` | `/api/score/essay` | AI 简答/翻译/写作评分（独立限流、失败退款） |
| `feedback.py` | `/api/feedback` | Bug/反馈收集 |
| `payment.py` | `/api/payment/*` | 付费（受 `ENABLE_PAYMENT` 开关控制） |
| `user.py` | `/api/user/*` | 用户数据、导出、账号删除（受开关控制） |
| `errors.py` | `/api/errors` | 前端错误上报落库 |
| `__init__.py` | — | 路由聚合 |

## 7. 评分服务（`services/llm_scorer.py`）

- `llm_scorer.py`：构造阅卷 prompt → 调 LLM（智谱 GLM）→ 解析 JSON → 子分数校验与 clamp。
- 由 `routers/scoring.py` 调用，走独立配额 `try_consume_scoring_quota`。

## 8. 测试（`tests/`）

覆盖：登录锁定、Cookie 会话、错误上报 API、反馈 API、数据迁移、LLM 评分、同步去重与校验、RAG 代理配额、SSE 退款（断连回滚配额）、文本教材代理等。
运行：`cd backend_main && .venv/bin/pytest`。