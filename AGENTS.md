# DayTrack Agent Guide

## Quick Commands

### Frontend

```bash
npm run dev          # Vite dev server
npm run build        # tsc && vite build (production)
npm run lint         # ESLint (ts,tsx) - max-warnings 0
npm run test         # Vitest single run
npm run test:watch   # Vitest watch mode
```

### Backend (Python 3.10+)

```bash
# Main backend (port 3001)
cd backend_main && .venv/bin/uvicorn main:app --reload --port 3001

# RAG backend (port 8000, internal only)
cd backend_rag && .venv/bin/uvicorn main:app --reload --port 8000

# Backend tests
cd backend_main && .venv/bin/pytest
cd backend_rag && .venv/bin/pytest
```

### Data Pipeline

```bash
# MinerU → DayTrack JSON
npx tsx src/data/questions/ExamMineruImporter.ts [year]
npx tsx src/data/questions/extractAnswersFromMd.ts [year]

# RAG embedding upload to ChromaDB
cd data_pipeline/rag_embed && python main.py
```

## Architecture

**Stack**: React 18 + TypeScript + Vite + Zustand + Dexie.js + Tailwind CSS (frontend) + FastAPI (two backends)

**Project**: Full-stack three-tier — frontend SPA (local-first IndexedDB) + `backend_main` (auth/sync/scoring) + `backend_rag` (RAG AI services, internal only).

**Three-Tier Topology**:

```
Browser ──HTTPS──> Nginx ──> uvicorn:3001 (backend_main)
                                │
                                └──httpx──> uvicorn:8000 (backend_rag, internal only)
                                                      │
                                                      ├── ChromaDB (PersistentClient)
                                                      ├── 智谱 GLM (embeddings + LLM)
                                                      └── Jina Reranker (top20 → top5)
```

**Critical**: Frontend never talks to `backend_rag` directly — all RAG requests are proxied through `backend_main/routers/rag_proxy.py` to keep `RAG_API_KEY` off the client.

**Frontend data flow**: `Zustand (State) → Dexie.js (IndexedDB) → React (UI)`

- Offline cache layer (`src/services/rag/ragCache.ts`): RAG 检索结果 5min TTL（独立 Dexie 库 `DayTrackRAGCache`）; AI 解析缓存在主库 `aiExplanations` 表，TTL 7 天

**Path alias**: `@/` maps to `./src/`

**Database**: IndexedDB via Dexie.js with 24 schema versions, \~25 tables (see `src/lib/db.ts`)

- Schema migrations are versioned - new tables/columns require new version

- v23: `practiceRecords.syncStatus` 同步 outbox 状态 + `weakPlans.id` 加入 `userId:` 前缀（多账号隔离）

- v24: `mockExamResults` 真题整卷模考成绩表（自评进度中间态可续评）

- Types defined in `src/types/index.ts`

**Testing**: Vitest + jsdom + fake-indexeddb

- Setup: `src/test/setup.ts` (imports jest-dom + fake-indexeddb)

- Tests co-located in `__tests__/` directories

- Coverage: V8 provider, excludes `src/test/` and `src/main.tsx`

- \~370 tests, 29 skipped

## Key Conventions

**Styling**: Tailwind with custom Notion-inspired design tokens

- Colors: `--color-*` CSS variables (light) + `.dark` class (dark mode)

- Use `cn()` utility from `src/utils/cn.ts` for conditional classes

- Custom font sizes: `hero`, `display-lg`, `h1`-`h5`, `body-md`, `caption`, `micro`

**Store pattern**: Zustand with `persist` middleware (see `useAuthStore.ts`)

- Persist key: `daytrack-auth`

- Partial state serialization for localStorage

**API layer**: `src/services/api.ts`

- Base URL: `VITE_API_URL` env var (defaults to `http://localhost:3001`)

- 会话凭证在 HttpOnly Cookie 中（`credentials: 'include'`）；`daytrack-auth` localStorage 只保留 `isAuthenticated` UI 态

- 请求失败抛出的 Error 携带 `status` 属性（practiceSync 等需要区分 401 与不可重试 4xx）

**Auth**: 基于 HttpOnly Cookie 的 JWT 会话（`backend_main/routers/auth.py` 签发 `daytrack_at`/`daytrack_rt`，本地不落盘）。`AuthGuard` wraps routes.

- 本地离线登录（IndexedDB 密码哈希/admin 种子）已下线，统一走后端在线鉴权

- Backend requires `ADMIN_PASSWORD` env (≥8 chars) or app exits

- Login lockout: 5 failed attempts per username → 10-min lock

- SameSite: 生产默认 None+Secure（前端 CDN 跨站），开发默认 Lax；`/api/auth/refresh` 与 `/logout` 的 body 可选（Cookie 会话不带 body）

**同步 outbox（练习记录上行同步）**: `src/services/sync/practiceSync.ts`

- 本地记录 `syncStatus='pending'` → 按 100 条/批、6.5s 间隔上报（服务端限流 10 次/60s）→ 成功置 `synced`

- 失败语义：429 限流 / 401/403 / 网络错 / 5xx 均为瞬态——保持 `pending` 并中止本轮，绝不标 `failed`

- 其余 4xx（422/413/400，请求体不可重试）触发批次毒丸二分隔离：对半上报定位非法单条置 `failed`、其余置 `synced`；每批最多 12 次探测请求（与服务端限流共用窗口），预算耗尽的剩余留 `pending` 由下轮收敛

- 线格式转换在 `src/services/sync/syncPayload.ts`：`client_id` 必须是本地记录 id（服务端 `(user_id, client_id)` 部分唯一索引幂等去重）

- 触发点：App 启动 / `online` 事件 / 60s 定时器（`useNetworkStatus`）；Profile 页展示 pending/failed 计数

- 未登录（`userId='main'`）的记录不冲刷，登录后在 LoginPage 提示合并（`src/services/localDataMerge.ts`）

**错因诊断重试队列**: `aiOfflineQueue`（localStorage 队列）新增 `errorGeneDiagnosis` 类型

- `processWrongAnswer` 失败时入队（按 recordId 去重）；`useNetworkStatus.defaultQueueHandler` 消费并重跑诊断

- `ragExplainDiagnose` 自带 45s 超时；错题本管理页对缺失错因标签的选择型题显示手动重试入口

**ID 生成**: 一律使用 `safeId()`（`src/utils/uuid.ts`），禁止直接调用 `crypto.randomUUID()`（非安全上下文会抛 TypeError）

**weakPlans id 规则**: `${userId}:${subject}-${knowledgePoint}-${errorCategory}`（replace 空格 + lowercase）；`createWeaknessPlan` 与 `processCorrectAnswer` 必须保持一致

## Backend Modules

### backend\_main (FastAPI + SQLite, port 3001)

Routers under `backend_main/routers/`:

- `auth.py` — JWT login/register, login rate-limit

- `admin.py` — admin user management

- `sync.py` — practice session sync

- `rag_proxy.py` — proxies `/api/rag/*` to RAG backend, enforces per-user LLM quota

- `scoring.py` — `/api/score/essay` for AI 简答题评分 (independent rate limit)

- `feedback.py` — user bug/feedback collection

Models: SQLAlchemy + SQLite (`backend_main/models.py`). LLM usage tracked in `llm_usage` table (user\_id, endpoint, timestamp) for quota enforcement.

### backend\_rag (FastAPI + ChromaDB + GLM, port 8000, internal only)

Endpoints under `backend_rag/main.py` (all require `verify_api_key`):

- `/api/rag/search`, `/api/rag/batch-search` — vector retrieval (topK 1-100)

- `/api/rag/documents` — ChromaDB document upload

- `/api/rag/chat` — knowledge Q\&A (SSE streaming supported)

- `/api/rag/explain` — question解析 (mode: `explain` | `diagnose`, SSE streaming)

**RAG retrieval flow**: query → 智谱 glm-4-flash 查询改写 → embedding（默认本地 bge-small-zh-v1.5，512 维，`EMBEDDING_BACKEND=local`；可选 zhipu embedding-2 2048 维）→ ChromaDB top20 across `knowledge`/`textbook`/`questions` collections → Jina Reranker top5 → LLM generation. Fallbacks: rewrite fail → original query; rerank fail → vector score order; LLM fail → return retrieval-only results.

- **本地 embedding（默认）**: `backend_rag/local_embedding.py` 用 fastembed（ONNX，无 torch）加载 `BAAI/bge-small-zh-v1.5`，首次自动下载（国内设 `HF_ENDPOINT=https://hf-mirror.com`）；初始化失败自动回退智谱在线。换 backend 后维度变化必须重灌库（`data_pipeline/rag_embed/main.py`）
- **供应商级错误 503**: ZHIPU 余额/密钥/限流拒绝类错误（`LLMProviderError`/`is_provider_error`）由 chat/explain/search/batch-search 统一映射 503 友好提示，非笼统 500
- **前端解析降本（L0）**: `getExplanation` 优先返回题库自带 `explanation`（实测真题覆盖率 99%+），缺失才走缓存/LLM——AI 解析类调用成本趋零

## Core Domain Modules

| Module          | Store                   | Key Service                       | Description                                                                                            |
| --------------- | ----------------------- | --------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Practice        | `usePracticeStore`      | `sm2Service`                      | Question drill with SM-2 spaced repetition                                                             |
| Wrong Notes     | `useWrongNoteStore`     | `errorGeneService`                | 错题基因诊断 — AI error root-cause analysis；管理页卡片删除走 `deleteRecord` 事务并支持 6s 内 toast 撤销（`undoDelete`，快照栈深 5） |
| Knowledge Graph | `useStudyProgressStore` | `knowledgeGraphService`           | Chapter/topic mastery with @antv/g6                                                                    |
| Mock Exam       | —                       | `mockExamService`                 | 智能组卷（客观题）+ 408 真题整卷仿真（2009-2025，150 分制，大题自评对答案）；成绩存 `mockExamResults` 表 |
| AI Scoring      | `useScoringStore`       | `api.scoreEssay`                  | 简答题/翻译/写作 AI 评分 via `/api/score/essay`                                                                 |
| RAG QA          | —                       | `ragService` (`/api/rag/chat`)    | Knowledge Q\&A with SSE streaming                                                                      |
| RAG Explain     | —                       | `ragService` (`/api/rag/explain`) | Question-specific 辅导 with RAG context                                                                  |
| Tasks           | `useTaskStore`          | —                                 | Kanban task board with tag system                                                                      |
| Check-in        | `useCheckinStore`       | —                                 | Daily streak tracking                                                                                  |

**AI Services Pattern**: AI calls go through `src/services/ai.ts` (`callAI` + `extractJsonFromResponse`) or `src/services/rag/ragService.ts` (RAG-enhanced). Query Rewriting and Reranking toggleable via env vars (`ENABLE_QUERY_REWRITING`, `ENABLE_RERANKING`).

## Testing Notes

- Run `npm run lint` before commits (max-warnings 0 enforced)

- Tests use `fake-indexeddb` for DB operations

- Store tests: clear state with `useXxxStore.setState({...})` + `localStorage.clear()`

- Utils tests: pure functions, no mocks needed

- E2E: `npm run test:e2e`（Playwright, `e2e/` 目录）——起 Vite dev server, 后端 API 全部由 `page.route` mock（`e2e/utils.ts` `mockBackend`）,不依赖真实 uvicorn;种子数据经原生 IndexedDB API 写入 `DayTrackDB`,写入后 reload 触发挂载期冲刷;vitest 与 ESLint 已排除/放宽 `e2e/**`

## Build & Deploy

- **Web**: `npm run build` → `dist/` → CDN (BytePlus Edge Pages or Tencent Cloud)

- **PWA**: Configured via `vite-plugin-pwa` (auto-update, offline support)

  - 预缓存实测（2026-08 重估）：145 条 / \~17.1 MiB = 真题 chunk 38 个 8.4 MiB + vendor 7 个 4.2 MiB + mermaid 周边依赖 1.4 MiB + main 1.0 MiB + 路由懒加载/共享 chunk \~2.0 MiB；图片（792 张题图 14.1MB，.jpg 不匹配 glob）/PDF/原始 JSON 贡献为 0，题图走 CacheFirst 运行时缓存。决策：维持全量预缓存（hash 增量更新，HomePage 挂载即全量加载真题依赖秒开+离线）

- **Static serve**: `npx serve -s dist -l 3000` (see `DayTrack.bat`)

- **Systemd services**: `daytrack-main.service`, `daytrack-rag.service` (configs in `deploy/systemd/`)

- **Nginx**: `deploy/nginx/daytrack.conf` reverse proxy

- **Logrotate**: `deploy/logrotate.d/daytrack`

- **Server constraint**: 4G RAM → SQLite over Redis, embedded ChromaDB over server mode

- **Backup**: cron daily SQLite backup

## LaTeX Math Rendering Rules

**Tool**: `src/utils/mathHtml.ts` — import `renderMathHtml()` for all math rendering.

### Data Layer (`src/data/questions/index.ts`)

- `$...$` inline math: **DO NOT** extract into `{type:'math'}` blocks. Keep in text blocks.

- `$$...$$` block math: Extract into `{type:'math'}` blocks for `BlockRenderer`.

### Rendering Layer (`src/utils/mathHtml.ts`)

Pipeline order (strict, 2026-08 重排：公式提取先于 table/details 保护，使表格内公式可渲染):

1. Protect `\$` escapes; strip HTML comments; normalize `<img>`/`<br>`/literal `\n`; convert code fences to `<pre><code>` (code content HTML-escaped first)
2. Protect `<pre>`/`<code>`/`<img>` FIRST (code content must not be math-extracted)
3. Extract `$$...$$` and `$...$` into placeholders — inline `$...$` never crosses a blank line (unpaired `$` cannot swallow following paragraphs)
4. Protect `<table>`, centered `<div>`, `<details>` (their inner formulas are already placeholders)
5. Bare-LaTeX auto-wrap (placeholders protected), restore `\$` outside formulas
6. Strip non-whitelist tags; HTML-escape `&`, `<`, `>`, `"`; restore inline format tags (`strong/b/em/i/u/sub/sup/ul/ol/li`) post-escape
7. Restore preserved tags (reverse order); render KaTeX from placeholders; `\n` → `<br/>` (skipped inside `<pre>`)

**NEVER** escape before extracting formulas — causes `&gt;`/`&amp;` corruption.
**NEVER** restore placeholders with plain `String.replace(replacement)` — `$$`/`$&` in the replacement string expand; use function form or `split/join`.

### Component Layer

- `BlockRenderer` in `PracticeCard.tsx`: `{type:'math'}` → direct `katex.renderToString` (same options as `renderMathHtml`: `throwOnError:false, strict:'ignore'`), centered div; `{type:'table'}` cells go through `renderMathHtml`

- Text blocks: `renderMathHtml()` → inline `$...$` as `<span class="katex">`, block `$$...$$` as centered div

- Option labels parsed via `parseOptionLabel()` (`src/utils/optionText.ts`) — supports `A. / A、 / A． / A)` prefixes; do not hardcode `substring(2)`

- `katex.min.css` is imported globally in `main.tsx` (wrong-note pages render KaTeX HTML without importing PracticeCard)

**CRITICAL**: Restoring whitelist placeholders (`%%PRESERVED_*%%`) MUST use reverse order (last→first), otherwise nested placeholders inside restored HTML won't match.

## Image Rendering Rules

### Data Layer

- Questions with images: set BOTH `<img src="...">` in question text AND `relatedImages` array in JSON

- Image files: `public/data/exams/{examId}/imgs/img_q{n}_{idx}.jpg`

- `relatedImages` paths: full absolute paths like `/data/exams/exam-408-2022/imgs/img_q7_1.jpg`

- `imageDir`: set to `/data/exams/{examId}/imgs` for questions with images

### Rendering Layer

- `<img>` tags in question text: preserved by `renderMathHtml()` whitelist mechanism (not stripped by HTML escaping)

- `relatedImages` array: rendered separately in `PracticeCard.tsx` as `<img src={src} alt="题目配图">`

- Two rendering paths coexist: question text `<img>` + `relatedImages` backup

## Exam Data Processing Workflow

**Tools**: CLI scripts in `src/data/questions/` — `ExamMineruImporter.ts` and `extractAnswersFromMd.ts`.

### Pipeline

```
PDF → MinerU (online) → content_list.json + full.md
  → ExamMineruImporter.ts (npx tsx) → *_exam.json (DayTrack format)
  → extractAnswersFromMd.ts (npx tsx) → *_exam.json (answer field enriched)
  → mineruPatternLibrary.ts (anomaly detection & auto-fix)
  → Manual review
  → Register in subjectsConfig.ts
```

### Step 1: MinerU PDF Extraction

Use MinerU online tool (<https://mineru.net>):

1. Upload PDF, select: **Text + Formula + Table**
2. Download output to `src/data/questions/{年份}.pdf-{uuid}/`
3. Key files: `{uuid}_content_list.json` (structure) + `full.md` (text/answers)

### Step 2: Convert to DayTrack Format

```bash
npx tsx src/data/questions/ExamMineruImporter.ts [year]
```

Reads `{uuid}_content_list.json` (v1 only, excludes `_v2.json`/`_clean.json`).
Handles: text/title/list/table/image/interline\_equation blocks, option extraction.
Outputs: `*_exam.json`.

### Step 3: Enrich Answers from full.md

```bash
npx tsx src/data/questions/extractAnswersFromMd.ts [year]
```

Reads `full.md`, extracts answer letters (A/B/C/D) via regex patterns, writes back to `*_exam.json` `answer` field.

### Step 4: Anomaly Detection & Auto-Fix

Use `mineruPatternLibrary.ts` (exports `detectAnomalies()`, `applyAutoFixes()`).
Covers: missing options, hash-named images (P61), LaTeX errors, etc.

### Step 5: Manual Review

Check flagged items:

- Missing options for choice questions

- Missing answers for essay questions

- Short/incomplete answers

### Step 6: Register in Frontend

Edit `src/data/questions/subjectsConfig.ts`, add to `EXAM_SUBJECTS` array.

### Common Issues

| Issue                       | Fix                                   |
| --------------------------- | ------------------------------------- |
| LaTeX formula display error | Ensure `$...$` wraps all math content |
| Table layout broken         | Use `<br>` not `\n` in `<td>`         |
| Choice detected as essay    | Check `options` array has ≥2 items    |
| ID format inconsistent      | Script auto-pads to 3 digits          |

## Security & Quota Constraints

- **RAG API Key**: Never hardcoded in frontend; only `backend_main` holds it and proxies to `backend_rag`. Comparison uses `hmac.compare_digest`.

- **HTTPS**: Frontend `VITE_API_URL` must be HTTPS in production (throws otherwise).

- **LLM Quota**: Free users 5/min, 30/day; paid users 20/min, 200/day. `/api/rag/chat` & `/explain` cost 1, cache hits or RAG failures cost 0. Returns 429 with `reset_at` + upgrade hint when exceeded.

- **Scoring Quota**: Independent from RAG — 3/min, 10/day (free), 50/day (paid).

- **Login Lockout**: 5 failed attempts per username → 10-min lock.

- **Prompt Isolation**: RAG context and user input MUST be separated by XML tags (`<retrieved_context>`, `<user_question>`).

- **Rate Limit Storage**: SQLite `llm_usage` table (not Redis) due to 4G server memory constraint.

- **Input Validation**: `topK` 1-100, query ≤2000 chars, history ≤20 messages (only `user`/`assistant` roles), question payload ≤8000 chars.

- **Data Pipeline URLs**: Must validate HTTPS scheme (except localhost).

- **Env Files**: `.env` and `.env.*` (excluding `.env.example`) gitignored.

## Gotchas

- ESLint: `@typescript-eslint/no-unused-vars` enforced (prefix unused args with `_`)

- `pdfjs-dist` excluded from Vite optimizeDeps

- Build target: ES2022

- CI: GitHub Actions (`.github/workflows/ci.yml`) — push 到 master / 所有 PR 触发；前端四道门禁（lint / tsc / test / build）+ 双后端 pytest（backend\_main 阻塞，backend\_rag 非阻塞）

- `cloudfunctions/` directory: removed (was empty)

- `scripts/` contains Python/Node utilities for exam PDF parsing (not part of main build)

- Dexie migrations: new tables/columns require new schema version in `src/lib/db.ts`

- Mock exam 智能组卷 only includes objective questions — subjective filtered by `isChoiceLike` in `mockExamService.ts`; 真题整卷模式（`generateRealExamPaper`）含大题，交卷后走自评对答案流（`SelfGradingPanel`），大题分值/科目以 `src/data/questions/examPaperMeta.ts` 元数据为准（含 2014/2016/2019 等科目换位年份例外，勿按 41-42ds/43-44co/45-46os/47cn 恒定假设）

- `MockExamPage` results stage does NOT reuse `PracticeCard` — essay/short-answer scoring requires the AI scoring button path

- Subject IDs: Use unified helpers in `src/services/subjectConstants.ts` (`toSubjectName`, `toSubjectId`, `isExam408`, `isExam408Id`) — avoid mixing ID/name

- 考频统计: Reuse `getExamFrequencyMap` — do not reimplement

<br />
