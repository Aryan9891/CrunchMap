# CrunchMap Iteration Log

Tracks testing sessions, classmate feedback, and fixes.

## 2026-12-31 — Core & Solver Baseline
- Implemented UTC-safe ISO date helpers (`src/lib/dates.ts`), data model (`src/lib/types.ts`), and single workload formula (`src/lib/formula.ts`).
- Implemented greedy + local search solver (`src/lib/solver.ts`) with plateau tie-breaking (`peakDayCount`) and true-objective cleanup pass.
- Ran 40-case random benchmark against exhaustive search (`src/lib/__tests__/benchmark.test.ts`):
  - Exact optimal match: **38/40 (95%)**
  - Peak-load optimal match: **39/40 (98%)**
  - All 19 unit tests passing via `npm test`.
- Built wall-planner UI, CSV import, `.ics` export, URL-hash sharing, and 1-page printable faculty request.
- Fixed Next.js 16 prerender error in `FacultyPrintSheet.tsx` by moving `new Date()` into `useEffect`.

## 2026-12-31 — Speed Optimization & Honest Fresh-Seed Benchmark
- **Problem 1 (Solver Speed):** Recomputing all days and metrics on every trial plus unpruned pairwise search caused 20+ item schedules to stall.
  - **Before:** 10 items = `886.3 ms`, 20 items = `14,861.7 ms`, 30 items = `> 30,000 ms` (timed out/killed).
  - **Fix:** Switched to incremental `Float64Array` day-load updates (touching only the moved item's old/new prep days), pruned pair search to pairs where at least one item touches a peak/crunch day, and moved execution to a Web Worker (`src/lib/solver.worker.ts`) with progress, Cancel, and a 5s time limit.
  - **After:** 10 items = `5.8 ms`, 20 items = `16.9 ms`, 30 items = `74.0 ms`, 40 items = `76.5 ms`.
- **Problem 2 (Benchmark Honesty):** Earlier benchmark only tested 4-item cases on a single seed with hard pass thresholds.
  - **Fix:** Removed tuned pass thresholds and ran fresh-seed benchmarks (`src/lib/__tests__/benchmark.test.ts`):
    - 4-item (seed `777101`, 40 cases): Exact `38/40 (95%)`, Peak `39/40 (98%)`, Avg solver `0.84 ms` vs Exhaustive `0.64 ms`.
    - 6-item (seed `888202`, 25 cases): Exact `21/25 (84%)`, Peak `24/25 (96%)`, Avg solver `1.14 ms` vs Exhaustive `1.23 ms`.

## 2026-12-31 — Max Date Changes Setting & Tradeoff Comparison
- Added `maxChanges` (`number | null`, default `3`) to `ScheduleSettings`, persisted in shared URL hashes (`src/lib/share.ts`) and printed on the 1-page faculty request (`src/components/FacultyPrintSheet.tsx`).
- Enforced `movesCount <= maxChanges` in `solveSchedule` and `solveExhaustiveReference` (`src/lib/solver.ts`).
- Added `computeLimitComparison` (executed in the Web Worker) to show real solver runs at `1`, `3`, `5`, and `Unlimited` changes.
- Verified `25 / 25` tests passing (`npm test`, `992 ms` total), including `timing.test.ts` (`10` items: `8.9 ms`, `20` items: `11.1 ms`, `30` items: `15.2 ms`, `40` items: `28.7 ms` at default `maxChanges = 3`).

## 2026-12-31 — Automated Testing by an AI Agent (Live Browser QA)
- Tested `https://crunchmap-eta.vercel.app` end-to-end in a real browser using fictional data only (walkthroughs, 100-item stress test, empty/fixed/holiday/past-date/long-name/CSV-quoting/corrupted-hash edge cases, `360px` viewport, keyboard navigation, console/network check, and 3-day hand-verified formula math).
- **Bugs found & fixed (1 commit each):**
  1. `Escape` key did not close the `Import CSV` modal; added `Escape` handler and focus management (focus moves into modal on open and returns to `Import CSV` button on close).
  2. Form inputs lacked `id` / `name` attributes (23 DevTools issues); added `id`, `name`, and `<label htmlFor>` associations.
  3. Clicking `Reset to Template` in the CSV modal left the previous error banner visible; cleared `csvErrors` on reset.
  4. Non-terminating fractions (e.g., `4h / 3d`) displayed 4 decimal places (`13.3333h`); added `formatHours` for display-only rounding (<= 2 decimals) without changing internal formula/solver precision or crunch boundary detection.
- Verified `26 / 26` unit tests passing (`npm test`, `967 ms`) and clean production build (`npm run build`).

## Planned Classmate Testing (6–10 Jan)
- [ ] Share live Vercel link with classmates and record real feedback here.
- [ ] Log any confusing labels, 360px layout issues, or CSV edge cases.
- [ ] Ship fixes by 13 Jan.
