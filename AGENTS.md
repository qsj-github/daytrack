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

## Gotchas

- ESLint: `@typescript-eslint/no-unused-vars` enforced (prefix unused args with `_`)
- `pdfjs-dist` excluded from Vite optimizeDeps
- Build target: ES2022
- No CI/CD configured yet
- `cloudfunctions/` directory exists but is empty
- `scripts/` contains Python utilities for exam PDF parsing (not part of main build)
