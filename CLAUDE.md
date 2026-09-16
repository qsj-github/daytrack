# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

DayTrack (行迹录) is a full-stack web app for **考研智能刷题** (postgraduate exam smart practice), covering 408 计算机统考、考研数学二、考研英语二 with textbook questions from 王道 series. The frontend is a local-first React SPA (IndexedDB persistence); two FastAPI backends provide auth/sync/scoring and RAG-powered AI services.

## Repository Layout

```
DayTrack/
├── src/                  # Frontend (React + TypeScript + Vite)
│   ├── components/       # UI components (co-located __tests__)
│   ├── pages/            # Route-level pages
│   ├── store/            # Zustand stores
│   ├── services/         # Business logic + API clients (incl. rag/)
│   ├── data/             # Static question/knowledge data + MinerU pipeline
│   ├── lib/db.ts         # Dexie schema (20 versions)
│   ├── types/            # Shared TypeScript types
│   └── utils/            # Pure helpers (mathHtml, answerCheck, etc.)
├── backend_main/         # FastAPI: auth/admin/sync/scoring/feedback (port 3001)
├── backend_rag/          # FastAPI: RAG search/chat/explain/questions (port 8000, internal only)
├── data_pipeline/rag_embed/  # ChromaDB ingestion (chunker + uploader)
├── deploy/               # Nginx, systemd, logrotate configs
├── scripts/              # Python/Node utilities for exam PDF parsing & validation
└── public/data/exams/    # Exam JSON + images (img_q{n}_{idx}.jpg)
```

## Commands

### Frontend

```bash
npm run dev              # Vite dev server (HMR)
npm run build            # tsc && vite build (production)
npm run lint             # ESLint (ts,tsx) — max-warnings 0 enforced
npm test                 # vitest run (single run)
npm run test:watch       # vitest watch mode
npm run test:coverage    # v8 coverage report
npx vitest run src/path/to/file.test.ts   # Single test file
```

### Backend (Python 3.10+)

```bash
# Main backend (port 3001)
cd backend_main && python -m venv .venv && .venv/bin/pip install -r requirements.txt
.venv/bin/uvicorn main:app --reload --port 3001

# RAG backend (port 8000, internal only — accessed via main backend proxy)
cd backend_rag && python -m venv .venv && .venv/bin/pip install -r requirements.txt
.venv/bin/uvicorn main:app --reload --port 8000

# Backend tests (pytest)
cd backend_main && .venv/bin/pytest
cd backend_rag && .venv/bin/pytest
```

### Data Pipeline

```bash
# MinerU → DayTrack JSON (run from repo root)
npx tsx src/data/questions/ExamMineruImporter.ts [year]
npx tsx src/data/questions/extractAnswersFromMd.ts [year]

# RAG embedding upload to ChromaDB
cd data_pipeline/rag_embed && python main.py
```

## Architecture

### Three-Tier Topology

```
Browser ──HTTPS──> Nginx:80 ──> uvicorn:3001 (backend_main)
                                    │
                                    └──httpx──> uvicorn:8000 (backend_rag, internal only)
                                                          │
                                                          ├── ChromaDB (PersistentClient, ./data)
                                                          ├── OpenAI 兼容 LLM (默认豆包，智谱 GLM 可选) + 本地 embedding (bge-small-zh-v1.5)
                                                          └── Jina Reranker (top20 → top5)

Frontend dist ──> CDN (BytePlus Edge Pages / Tencent Cloud)
```

**Critical**: Frontend never talks to `backend_rag` directly — all RAG requests are proxied through `backend_main/routers/rag_proxy.py` to keep `RAG_API_KEY` off the client.

### Frontend Data Flow: State → DB → UI

- **Zustand stores** (`src/store/`) — in-memory runtime state (current timer, active session, UI state, scoring)

- **Dexie.js** (`src/lib/db.ts`) — IndexedDB wrapper, 20 schema versions, \~23 tables

- **React components** — subscribe to Zustand selectors, re-render on change

- **Offline cache layer** (`src/services/rag/ragCache.ts`) — RAG retrieval 5min TTL, LLM responses 30min TTL, 教材知识点 24h TTL

### Core Domain Modules

| Module          | Store                   | Key Service                       | Description                                                          |
| --------------- | ----------------------- | --------------------------------- | -------------------------------------------------------------------- |
| Practice        | `usePracticeStore`      | `sm2Service`                      | Question drill with SM-2 spaced repetition                           |
| Wrong Notes     | `useWrongNoteStore`     | `errorGeneService`                | 错题基因诊断 — AI error root-cause analysis                                |
| Knowledge Graph | `useStudyProgressStore` | `knowledgeGraphService`           | Chapter/topic mastery with @antv/g6                                  |
| Mock Exam       | —                       | `mockExamService`                 | 智能组卷（客观题）+ 408 真题整卷仿真（2009-2025，150 分制，大题自评）；成绩存 `mockExamResults` 表 |
| AI Scoring      | `useScoringStore`       | `api.scoreEssay`                  | 简答题/翻译/写作 AI 评分 via `/api/score/essay`                               |
| RAG QA          | —                       | `ragService` (`/api/rag/chat`)    | Knowledge Q\&A with SSE streaming                                    |
| RAG Explain     | —                       | `ragService` (`/api/rag/explain`) | Question-specific 辅导 with RAG context                                |
| Tasks           | `useTaskStore`          | —                                 | Kanban task board with tag system                                    |
| Materials       | `useMaterialStore`      | —                                 | Study material management (articles, PDFs)                           |
| Check-in        | `useCheckinStore`       | —                                 | Daily streak tracking                                                |

### Backend\_main (FastAPI + SQLite)

Routers under `backend_main/routers/`:

- `auth.py` — JWT login/register, login rate-limit (5 fails → 10-min lock)

- `admin.py` — admin user management

- `sync.py` — practice session sync

- `rag_proxy.py` — proxies `/api/rag/*` to RAG backend, enforces per-user LLM quota

- `scoring.py` — `/api/score/essay` for AI 简答题评分 (independent rate limit)

- `feedback.py` — user bug/feedback collection

Models: SQLAlchemy + SQLite (`backend_main/models.py`). LLM usage tracked in `llm_usage` table (user\_id, endpoint, timestamp) for quota enforcement.

### Backend\_rag (FastAPI + ChromaDB + OpenAI 兼容 LLM)

Endpoints under `backend_rag/main.py` (all require `verify_api_key`):

- `/api/rag/search`, `/api/rag/batch-search` — vector retrieval (topK 1-100)

- `/api/rag/documents` — ChromaDB document upload

- `/api/rag/chat` — knowledge Q\&A (SSE streaming supported)

- `/api/rag/explain` — question解析 (mode: `explain` | `diagnose`, SSE streaming)

**RAG retrieval flow**: query → LLM 查询改写 (OpenAI 兼容客户端) → embedding (默认本地 bge-small-zh-v1.5，可选在线 embedding-2) → ChromaDB top20 across `knowledge`/`textbook`/`questions` collections → Jina Reranker top5 → LLM generation. Fallbacks: rewrite fail → original query; rerank fail → vector score order; LLM fail → return retrieval-only results.

### Question Data Pipeline

Questions come from two sources loaded into `src/data/questions/`:

- **Textbook questions**: 4 王道 subjects (2026), parsed via `cleanText()` + `extractOptions()` + `parseRawContentBlocks()`

- **Exam papers**: 34 papers across 3 categories — 408统考 (2009-2025), 数学二 (2015-2020), 英语二 (2014-2024), with image mapping and MinerU OCR cleanup

Key functions in `src/data/questions/index.ts`:

- `getTextbookQuestions(subject, chapter)` — chapter-filtered questions

- `getExamQuestionsById(examId)` — full exam paper

- `cleanText()` — strips OCR artifacts, preserves `<img>` tags

- `parseRawContentBlocks()` — splits mixed text/image content into structured blocks

Exam registration: edit `src/data/questions/subjectsConfig.ts` `EXAM_SUBJECTS` array.

### Knowledge Tree Structure

Four subjects under `src/data/knowledge/`:

- `data-structures` (数据结构)

- `computer-organization` (计算机组成原理)

- `computer-network` (计算机网络)

- `operating-system` (操作系统)

Each exports a `KnowledgeNode[]` tree. The `knowledgeMappingService` auto-maps questions to knowledge points by keyword matching.

### AI Services Pattern

AI calls go through `src/services/ai.ts` (`callAI` + `extractJsonFromResponse`) or `src/services/rag/ragService.ts` (RAG-enhanced). Domain services wrap these:

- `errorGeneService` — analyzes wrong answers → error gene tags

- `aiExplanationService` / `aiExplanationWithRAG` — per-question explanations (RAG-enhanced path uses `/api/rag/explain`)

- `aiHintService` — progressive hints without spoiling answer

- `aiQuestionGenService` — generates new questions from knowledge entries

- `useScoringStore` → `api.scoreEssay` — 简答题 AI 评分

### Error Gene System

错误基因分类 (error gene taxonomy) defined in `src/constants/errorGene.ts`:
`concept-forgotten`, `concept-misunderstood`, `application-failure`, `confusion`, `misreading`, `careless`, `calculation`

Each wrong answer gets AI-analyzed → tagged with genes → drives targeted weak-spot practice in `BreakthroughPage`.

### Spaced Repetition (SM-2)

`src/services/sm2Service.ts` implements the SM-2 algorithm:

- Quality ratings 0-5

- EF factor adjustment

- Interval calculation: \[1, 6, then interval × EF]

Integrated into practice flow via `useWrongNoteStore` — wrong answers schedule reviews. Flashcard review queues deduplicated in `FlashcardPage`.

## Tech Stack

### Frontend

- **UI**: React 18 + TypeScript + Tailwind CSS 3 (Notion-inspired design tokens)

- **State**: Zustand 4 (stores in `src/store/`, `persist` middleware for auth)

- **DB**: Dexie 4 (IndexedDB, 20 schema versions in `src/lib/db.ts`)

- **Routing**: React Router 7

- **Charts**: Recharts

- **Graph**: @antv/g6 (knowledge graph visualization)

- **Editor**: BlockNote (rich text for notes/docs)

- **Math**: KaTeX (LaTeX rendering in questions)

- **Diagrams**: Mermaid

- **PDF**: pdfjs-dist (excluded from Vite optimizeDeps)

- **PWA**: vite-plugin-pwa with Workbox (auto-update, offline support)

- **Testing**: Vitest + Testing Library + jsdom + fake-indexeddb

- **Build**: Vite 5, target ES2022

### Backend

- **Framework**: FastAPI + Uvicorn

- **DB**: SQLite + SQLAlchemy (main), ChromaDB PersistentClient (RAG)

- **Auth**: JWT (PyJWT) + bcrypt

- **LLM**: OpenAI 兼容客户端（默认火山方舟 doubao-seed-1-6-lite-251015，智谱 GLM 可选；chat/explain/query rewrite）；embedding 默认本地 bge-small-zh-v1.5，可选在线 embedding-2

- **Reranker**: Jina Reranker API

- **HTTP**: httpx (main → RAG proxy)

- **Testing**: pytest

## Path Aliases

`@/*` maps to `./src/*` (configured in `tsconfig.json` and `vite.config.ts`).

## Testing Conventions

### Frontend

- Test files: `__tests__/` directories or `*.test.ts(x)` next to source

- Setup: `src/test/setup.ts` (imports `@testing-library/jest-dom` + `fake-indexeddb/auto`)

- DOM tests use `jsdom` environment

- DB-dependent tests use `fake-indexeddb` — no real IndexedDB needed

- Store tests: clear state with `useXxxStore.setState({...})` + `localStorage.clear()`

- Coverage: v8 provider, excludes `src/test/` and `src/main.tsx`

- Run `npm run lint` before commits (max-warnings 0 enforced)

- Current coverage: \~370 tests, 29 skipped

### Backend

- pytest with `conftest.py` fixtures

- Main: `test_feedback_api.py`, `test_llm_scorer.py`, `test_scoring_api.py`, `test_migration.py`, `test_security.py`

- RAG: `test_chroma.py`, `test_embedding.py`, `test_explain_endpoint.py`, `test_llm_prompts.py`

## Key Patterns

- **Local-first**: Core functionality persists in IndexedDB. Backend optional but required for AI/scoring/sync.

- **Auth**: JWT-based, Zustand-persisted to `localStorage` key `daytrack-auth`. `AuthGuard` wraps routes. Local fallback: `admin` / `admin123` (SHA-256 via Web Crypto). Backend requires `ADMIN_PASSWORD` env (≥8 chars) or app exits.

- **Dark mode**: CSS variables (`--color-surface`, `--color-ink`, etc.) toggled via `useThemeStore`.

- **Offline**: PWA with service worker. `OfflineBanner` detects network status.

- **Content blocks**: Questions use `ContentBlock[]` type — text, image, code, table, math blocks parsed from raw HTML/OCR.

- **Subject IDs**: Use unified helpers in `src/services/subjectConstants.ts` (`toSubjectName`, `toSubjectId`, `isExam408`, `isExam408Id`) — avoid mixing ID/name.

- **考频统计**: Reuse `getExamFrequencyMap` — do not reimplement.

## LaTeX Math Rendering Rules

**Tool**: `src/utils/mathHtml.ts` — import `renderMathHtml()` for all math rendering.

### Data Layer (`src/data/questions/index.ts`)

- `$...$` inline math: **DO NOT** extract into `{type:'math'}` blocks. Keep in text blocks.

- `$$...$$` block math: Extract into `{type:'math'}` blocks for `BlockRenderer`.

### Rendering Layer Pipeline (strict order)

1. Extract `$$...$$` and `$...$` into placeholders
2. Protect whitelist HTML tags (`<pre>`, `<code>`, `<img>`, `<table>`, centered `<div>`)
3. Strip other HTML tags
4. HTML-escape `&`, `<`, `>`, `"`
5. Restore whitelist tags (reverse order — last→first — or nested placeholders break)
6. Render KaTeX from placeholders
7. Convert newlines to `<br/>`

**NEVER** escape before extracting formulas — causes `&gt;`/`&amp;` corruption.

## Image Rendering Rules

### Data Layer

- Questions with images: set BOTH `<img src="...">` in question text AND `relatedImages` array in JSON

- Image files: `public/data/exams/{examId}/imgs/img_q{n}_{idx}.jpg`

- `relatedImages` paths: full absolute paths like `/data/exams/exam-408-2022/imgs/img_q7_1.jpg`

- `imageDir`: set to `/data/exams/{examId}/imgs` for questions with images

### Rendering Layer

- `<img>` tags in question text: preserved by `renderMathHtml()` whitelist mechanism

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

### Steps

1. **MinerU PDF Extraction**: Upload PDF to <https://mineru.net> (Text + Formula + Table), download to `src/data/questions/{年份}.pdf-{uuid}/`
2. **Convert**: `npx tsx src/data/questions/ExamMineruImporter.ts [year]` — reads `{uuid}_content_list.json` (v1 only, excludes `_v2.json`/`_clean.json`)
3. **Enrich Answers**: `npx tsx src/data/questions/extractAnswersFromMd.ts [year]` — extracts A/B/C/D from `full.md`
4. **Anomaly Detection**: Use `mineruPatternLibrary.ts` (`detectAnomalies()`, `applyAutoFixes()`)
5. **Manual Review**: Missing options/answers, short answers
6. **Register**: Edit `src/data/questions/subjectsConfig.ts` `EXAM_SUBJECTS` array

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

## Deployment

See `deploy/README.md` for full guide. Summary:

- **Systemd services**: `daytrack-main.service`, `daytrack-rag.service`

- **Nginx**: `deploy/nginx/daytrack.conf` reverse proxy

- **Logrotate**: `deploy/logrotate.d/daytrack`

- **Frontend**: `npm run build` → `dist/` → CDN (BytePlus Edge Pages or Tencent Cloud)

- **Server constraint**: 4G RAM → SQLite over Redis, embedded ChromaDB over server mode

- **Backup**: cron daily SQLite backup

## Gotchas

- ESLint: `@typescript-eslint/no-unused-vars` enforced (prefix unused args with `_`)

- `pdfjs-dist` excluded from Vite optimizeDeps

- Build target: ES2022

- CI: GitHub Actions (`.github/workflows/ci.yml`) — 前端 lint/tsc/test/build 四道门禁 + 双后端 pytest（backend_main 阻塞，backend_rag 非阻塞）

- `cloudfunctions/` directory: removed (was empty)

- `scripts/` contains Python/Node utilities for exam PDF parsing (not part of main build)

- Dexie migrations: new tables/columns require new schema version in `src/lib/db.ts`

- Mock exam 智能组卷 only includes objective questions — subjective filtered by `isChoiceLike` in `mockExamService.ts`; 真题整卷模式（`generateRealExamPaper`）含大题，交卷后走自评对答案流（`SelfGradingPanel`），大题分值/科目以 `src/data/questions/examPaperMeta.ts` 元数据为准（含 2014/2016/2019 等科目换位年份例外，勿按 41-42ds/43-44co/45-46os/47cn 恒定假设）

- `MockExamPage` results stage does NOT reuse `PracticeCard` — essay/short-answer scoring requires the AI scoring button path

<br />
