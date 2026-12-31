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

## Planned Classmate Testing (6–10 Jan)
- [ ] Share live Vercel link with classmates and record real feedback here.
- [ ] Log any confusing labels, 360px layout issues, or CSV edge cases.
- [ ] Ship fixes by 13 Jan.
