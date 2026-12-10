# AGENTS.md

## Project

КАИСТ (kaist.pro) — offline-first React 19 + Vite 8 PWA showing KNITU-KAI university schedules. No backend code in this repo; the app only reads a remote HTTP API and deploys static files to Yandex Object Storage.

## Commands

```bash
npm install
npm run dev          # Vite dev server
npm run lint         # oxlint (not ESLint)
npm run typecheck    # tsc --noEmit
npm run test         # vitest run
npm run build        # tsc -b && vite build
```

- Single test file: `npx vitest run src/utils/__tests__/date.test.ts`
- Single test by name: `npx vitest run -t "test name"`
- Before finishing, run `npm run lint`, `npm run typecheck`, `npm run test`.
- CI (`.github/workflows/yc-deploy.yml`) runs only `npm ci && npm run build` on `main`, then uploads `dist` to S3. Tests/lint do not run in CI.

## Architecture

- Boot flow is in `src/main.tsx`: `initLogger()` → URL reset handling → SW update gate → render. Routing is `HashRouter` with `/`, `/schedule`, `/exams`, `/students`, `/teachers`, and `/tasks`. During a group’s exam session, `/` shows exams and `/schedule` shows the timetable.
- University datasets are read-only HTTP: `src/api/data.ts` fetches `/data/schedule`, `/data/exams`, `/data/students` (gzip), `src/api/hash.ts` fetches `/api/hash` for cache invalidation. `API_BASE` is hardcoded in `src/config.ts` to production, so `npm run dev` reads live data.
- Offline flow (`src/hooks/useBootstrap.ts`): read the versioned IndexedDB snapshots first (fall back to legacy keys). Entry requires all three datasets; a complete cache opens the app without waiting for the network. Missing datasets download immediately; hashes only guide refresh of existing datasets. A refresh writes the next-launch snapshot without replacing data in the current view. An empty or invalid response must not overwrite a valid snapshot.
- Zustand persistence is split: `groups`, `selectedGroup`, `theme`, `hiddenLessons`, and `lessonTasks` go to localStorage (persist `version: 12`); schedule/exams/students caches go to IndexedDB via localforage in `src/hooks/useStore.ts`. Any persisted-shape change needs a version bump + `migrate` branch + update `resetAll`/`src/utils/resetApp.ts`.
- Preserve the distinction between a request cancelled by navigation and a request that hit its own timeout. The API client passes an `AbortSignal` to each fetch; bootstrap classifies timeout and transport failures separately. The default request timeout is 15s (`REQUEST_TIMEOUT_MS`); initial and background dataset downloads use independent 60s network deadlines (`DATA_DOWNLOAD_TIMEOUT_MS`). There is no global loader deadline.
- PWA updates (`src/utils/swUpdate.ts`) reload when a new Service Worker replaces a controller. Startup waits at most 2.5 seconds for the initial check; a worker that remains waiting can trigger one guarded fallback per build and tab. A different saved build version alone does not trigger a reload. Do not simplify this without device testing.
- `APP_VERSION` comes from `__BUILD_TIME__` generated in `vite.config.ts` at build time. Never edit it manually; SW is disabled in dev.
- `base: './'` + `HashRouter` are required for static S3 hosting. Do not switch to `BrowserRouter`.
- Ads are AdFox: placements in `src/config.ts`, widget in `src/components/AdBanner.tsx`; loader in `index.html` is production-only unless `?with-ads` (legacy `?ads=1` also works). Ads are not part of the dataset cache. Preserve AdFox placement IDs and keep the existing single home slot shared by the timetable and exam-session home screens.

## Conventions

- UI text, docs, and comments are Russian; identifiers are English. Commit messages are conventional English (`feat(...)`, `fix(...)`, `test(...)`, `docs(...)`).
- Tests live beside code in `src/**/__tests__/*.test.{ts,tsx}`. Vitest uses jsdom + Testing Library; `vitest.setup.ts` mocks `matchMedia`/`ResizeObserver`, and `virtual:pwa-register` is aliased to `src/__mocks__/pwaRegister.ts`.
- Vitest defines the `@ -> src` alias, but TS/Vite do not; use relative imports in app code.
- Styling is plain CSS in `src/styles/*.css`, imported per component; there are no CSS modules.
- `tsconfig` is strict with `noUnusedLocals`/`noUnusedParameters`; `npm run build` runs `tsc -b`, so unused symbols fail the build.
- `dump.md` is an untracked, generated full-repo dump; ignore it as a source file.
