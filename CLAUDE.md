# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

DayTrack (行迹录) is a desktop-grade web app for **考研408智能刷题** (postgraduate exam 408 smart practice). It's a React SPA with Electron packaging, using local-first storage via IndexedDB.

## Commands

```bash
# Development
npm run dev              # Vite dev server (HMR)
npm run electron:dev     # Electron desktop dev

# Build
npm run build            # TypeScript check + Vite build
npm run electron:build   # Full Electron build (outputs to release/)

# Testing
npm test                 # Run all tests once (vitest run)
npm run test:watch       # Watch mode
npm run test:coverage    # Coverage report

# Lint
npm run lint             # ESLint (max-warnings 0)

# Single test file
npx vitest run src/path/to/file.test.ts
```

## Architecture

### Data Flow: State → DB → UI

- **Zustand stores** (`src/store/`) — in-memory runtime state (current timer, active practice session, UI state)
- **Dexie.js** (`src/lib/db.ts`) — IndexedDB wrapper, all persistent data lives here (~20 tables)
- **React components** — subscribe to Zustand selectors, re-render on change

### Core Domain Modules

| Module | Store | Key Service | Description |
|--------|-------|-------------|-------------|
| Practice | `usePracticeStore` | `sm2Service` | Question drill engine with SM-2 spaced repetition |
| Wrong Notes | `useWrongNoteStore` | `errorGeneService` | 错题基因诊断 — AI-powered error root-cause analysis |
| Knowledge Graph | `useStudyProgressStore` | `knowledgeGraphService` | Chapter/topic mastery tracking with @antv/g6 visualization |
| Mock Exam | — | `mockExamService` | Timed exam simulation with real 408 exam papers |
| AI | — | `ai.ts`, `aiExplanationService` | LLM integration for explanations, hints, question generation |
| Tasks | `useTaskStore` | — | Kanban task board with tag system |
| Materials | `useMaterialStore` | — | Study material management (articles, PDFs) |

### Question Data Pipeline

Questions come from two sources loaded into `src/data/questions/`:
- **Textbook questions**: JSON files per subject (王道系列), parsed via `cleanText()` + `extractOptions()` + `parseRawContentBlocks()`
- **Exam papers**: Year-specific JSON files (2009-2025), with image mapping, OCR cleanup, and enrichment pipeline

Key functions in `src/data/questions/index.ts`:
- `getTextbookQuestions(subject, chapter)` — chapter-filtered questions
- `getExamQuestionsById(examId)` — full exam paper
- `cleanText()` — strips OCR artifacts, preserves `<img>` tags
- `parseRawContentBlocks()` — splits mixed text/image content into structured blocks

### Knowledge Tree Structure

Four subjects under `src/data/knowledge/`:
- `data-structures` (数据结构)
- `computer-organization` (计算机组成原理)
- `computer-network` (计算机网络)
- `operating-system` (操作系统)

Each exports a `KnowledgeNode[]` tree. The `knowledgeMappingService` auto-maps questions to knowledge points by keyword matching.

### AI Services Pattern

AI calls go through `src/services/ai.ts` (`callAI` + `extractJsonFromResponse`). Domain-specific services wrap this:
- `errorGeneService` — analyzes wrong answers → error gene tags (concept-forgotten, misreading, etc.)
- `aiExplanationService` — generates per-question explanations
- `aiHintService` — progressive hints without spoiling answer
- `aiQuestionGenService` — generates new questions from knowledge entries

### Error Gene System

错误基因分类 (error gene taxonomy) defined in `src/constants/errorGene.ts`:
- `concept-forgotten`, `concept-misunderstood`, `application-failure`, `confusion`, `misreading`, `careless`, `calculation`

Each wrong answer gets AI-analyzed → tagged with genes → drives targeted weak-spot practice in `BreakthroughPage`.

### Spaced Repetition (SM-2)

`src/services/sm2Service.ts` implements the SM-2 algorithm:
- Quality ratings 0-5
- EF factor adjustment
- Interval calculation: [1, 6, then interval × EF]

Integrated into practice flow via `useWrongNoteStore` — wrong answers schedule reviews.

## Tech Stack

- **UI**: React 18 + TypeScript + Tailwind CSS 3
- **State**: Zustand 4 (stores in `src/store/`)
- **DB**: Dexie 4 (IndexedDB, schema in `src/lib/db.ts`)
- **Routing**: React Router 7
- **Charts**: Recharts
- **Graph**: @antv/g6 (knowledge graph visualization)
- **Editor**: BlockNote (rich text for notes/docs)
- **Math**: KaTeX (LaTeX rendering in questions)
- **Diagrams**: Mermaid
- **PDF**: pdfjs-dist
- **Desktop**: Electron 33
- **PWA**: vite-plugin-pwa with Workbox
- **Testing**: Vitest + Testing Library + jsdom + fake-indexeddb
- **Build**: Vite 5, target ES2022

## Path Aliases

`@/*` maps to `./src/*` (configured in tsconfig.json and vite.config.ts).

## Testing Conventions

- Test files: `__tests__/` directories or `*.test.ts(x)` next to source
- Setup: `src/test/setup.ts` (imports `@testing-library/jest-dom` + `fake-indexeddb/auto`)
- DOM tests use `jsdom` environment
- DB-dependent tests use `fake-indexeddb` — no real IndexedDB needed
- Coverage: v8 provider, excludes `src/test/` and `src/main.tsx`

## Key Patterns

- **Local-first**: All data persists in IndexedDB. No backend required for core functionality. Optional API (`VITE_API_URL`) for auth/remote features.
- **Auth**: Zustand-persisted to `localStorage` key `daytrack-auth`. `AuthGuard` component wraps routes.
- **Dark mode**: CSS variables (`--color-surface`, `--color-ink`, etc.) toggled via `useThemeStore`.
- **Offline**: PWA with service worker. `OfflineBanner` component detects network status.
- **Content blocks**: Questions use `ContentBlock[]` type — text, image, code, table blocks parsed from raw HTML/OCR.
