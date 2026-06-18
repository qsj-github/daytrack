# DayTrack Agent Guide

## Quick Commands

```bash
npm run dev          # Vite dev server
npm run build        # tsc && vite build (production)
npm run lint         # ESLint (ts,tsx) - max-warnings 0
npm run test         # Vitest single run
npm run test:watch   # Vitest watch mode
```

## Architecture

**Stack**: React 18 + TypeScript + Vite + Zustand + Dexie.js + Tailwind CSS

**Data flow**: `Zustand (State) → Dexie.js (IndexedDB) → React (UI)`

**Path alias**: `@/` maps to `./src/`

**Database**: IndexedDB via Dexie.js with 17 schema versions (see `src/lib/db.ts`)
- Schema migrations are versioned - new tables/columns require new version
- Types defined in `src/types/index.ts`

**Testing**: Vitest + jsdom + fake-indexeddb
- Setup: `src/test/setup.ts` (imports jest-dom + fake-indexeddb)
- Tests co-located in `__tests__/` directories
- Coverage: V8 provider, excludes `src/test/` and `src/main.tsx`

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
- Auth token from localStorage `daytrack-auth`

**Auth**: Local IndexedDB + optional backend sync
- Default admin: `admin` / `admin123` (seeded on first run)
- Password: SHA-256 hash via Web Crypto API

## Testing Notes

- Run `npm run lint` before commits (max-warnings 0 enforced)
- Tests use `fake-indexeddb` for DB operations
- Store tests: clear state with `useXxxStore.setState({...})` + `localStorage.clear()`
- Utils tests: pure functions, no mocks needed

## Build & Deploy

- **Web**: `npm run build` → `dist/`
- **Electron**: `npm run electron:build` (requires `tsc -p tsconfig.electron.json`)
- **PWA**: Configured via `vite-plugin-pwa` (auto-update, offline support)
- **Static serve**: `npx serve -s dist -l 3000` (see `DayTrack.bat`)

## LaTeX Math Rendering Rules

**Tool**: `src/utils/mathHtml.ts` — import `renderMathHtml()` for all math rendering.

### Data Layer (`src/data/questions/index.ts`)

- `$...$` inline math: **DO NOT** extract into `{type:'math'}` blocks. Keep in text blocks.
- `$$...$$` block math: Extract into `{type:'math'}` blocks for `BlockRenderer`.

### Rendering Layer (`src/utils/mathHtml.ts`)

Pipeline order (strict):
1. Extract `$$...$$` and `$...$` into placeholders
2. Protect whitelist HTML tags (`<pre>`, `<code>`, `<img>`, `<table>`, centered `<div>`)
3. Strip other HTML tags
4. HTML-escape `&`, `<`, `>`, `"`
5. Restore whitelist tags
6. Render KaTeX from placeholders
7. Convert newlines to `<br/>`

**NEVER** escape before extracting formulas — causes `&gt;`/`&amp;` corruption.

### Component Layer

- `BlockRenderer` in `PracticeCard.tsx`: `{type:'math'}` → `<BlockMath>` (centered div)
- Text blocks: `renderMathHtml()` → inline `$...$` as `<span class="katex">`, block `$$...$$` as centered div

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

**Tools**: `scripts/` directory contains Python/Node utilities for exam PDF parsing.

### Pipeline

```
PDF → MinerU (online) → JSON
  → scripts/mineru_parser.py → *_exam.json (DayTrack format)
  → scripts/postprocess_exam.cjs → *_exam_fixed.json (auto-fixed)
  → Manual review (_needsReview items)
  → Register in subjectsConfig.ts
```

### Step 1: MinerU PDF Extraction

Use MinerU online tool (https://mineru.net):
1. Upload PDF, select: **Text + Formula + Table**
2. Download JSON to `src/data/questions/`
3. Naming: `YYYY年考试名称.json`

### Step 2: Convert to DayTrack Format

```bash
python scripts/mineru_parser.py <input.json> [output.json] [--year YEAR] [--name NAME]
```

Handles: text/title/list/table/image/interline_equation blocks, option extraction, answer table parsing.

### Step 3: Auto Post-Processing

```bash
node scripts/postprocess_exam.cjs <input.json> [output.json]
```

Auto-fixes:
- LaTeX: numbers outside `$...$` → moved inside
- LaTeX: `{{N}}` → `{N}`
- Table cells: `\n` → `<br>`
- Question type: auto-detect choice vs essay
- ID format: 3-digit zero-padding

### Step 4: OCR Validation & Fix

```bash
python scripts/validate_exam_ocr.py <exam_json_path>
python scripts/fix_exam_ocr.py <exam_json_path> [--dry-run]
```

Detects and fixes common OCR errors (character substitution, spelling, text merging).

### Step 5: Manual Review

Check `_needsReview` flagged items:
- Missing options for choice questions
- Missing answers for essay questions
- Short/incomplete answers

### Step 6: Register in Frontend

Edit `src/data/questions/subjectsConfig.ts`, add to `EXAM_SUBJECTS` array.

### Common Issues

| Issue | Fix |
|-------|-----|
| LaTeX formula display error | Ensure `$...$` wraps all math content |
| Table layout broken | Use `<br>` not `\n` in `<td>` |
| Choice detected as essay | Check `options` array has ≥2 items |
| ID format inconsistent | Script auto-pads to 3 digits |

## Gotchas

- ESLint: `@typescript-eslint/no-unused-vars` enforced (prefix unused args with `_`)
- `pdfjs-dist` excluded from Vite optimizeDeps
- Build target: ES2022
- No CI/CD configured yet
- `cloudfunctions/` directory exists but is empty
- `scripts/` contains Python/Node utilities for exam PDF parsing (not part of main build)
