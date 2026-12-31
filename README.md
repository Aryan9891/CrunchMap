# CrunchMap

A wall-planner workload visualizer and deadline-balancing solver for college class representatives. Spot deadline crunch weeks, inspect the exact daily hours formula, and propose the fewest, smallest date shifts to discuss with faculty.

> **No AI model inside the app.** All calculations and schedule proposals run deterministically in TypeScript in a browser Web Worker, with zero accounts and zero server storage.

## Features
- **Wall-Planner Calendar:** High-contrast paper-and-ink grid (works down to `360px` and by keyboard arrow keys + Enter).
- **Visible Workload Formula:** Effort hours are spread evenly over each item's prep days (default `3`, editable) ending on its due date. Daily load is the sum of active hours; a crunch day is strictly above the editable limit (default `6h`). Weight is used only to break ties.
- **Proposed Changes Solver:** Custom incremental greedy + pruned local search solver in readable TypeScript (`src/lib/solver.ts`), running in a Web Worker (`src/lib/solver.worker.ts`) with progress updates, a Cancel button, and a 5-second time limit that returns the best plan found so far. A person always decides whether to preview, apply, or discard.
- **Import & Sample:** Includes a clearly labeled **fictional** B.Tech CSE Sem 6 demo schedule plus CSV import.
- **Exports & Sharing:** One-page printable faculty request (`@media print`), `.ics` calendar export, and URL-hash link sharing (`#data=...`, stored in the link itself—anyone with the link can read it).

## Solver Benchmark & Scaling

### Fresh-Seed Accuracy (vs. Exhaustive Reference)
Measured in `src/lib/__tests__/benchmark.test.ts` on fresh seeds that the solver was never tuned on:
- **4-item cases (seed `777101`, 40 cases):** Exact match `38/40 (95%)`, Peak match `39/40 (98%)` — Avg solver `0.84 ms`, Avg exhaustive `0.64 ms`.
- **6-item cases (seed `888202`, 25 cases):** Exact match `21/25 (84%)`, Peak match `24/25 (96%)` — Avg solver `1.14 ms`, Avg exhaustive `1.23 ms`.

The exhaustive reference is faster on tiny cases (like 4 items), and the heuristic is for larger schedules where exhaustive search is infeasible ($O(k^n)$ combinations).

### Limits
With a limit of 3 changes, on 60 random 6-item cases the solver matched exhaustive search exactly in 45 and matched the peak load in 52. It can miss a better plan.

### Larger-Schedule Timing (`src/lib/__tests__/timing.test.ts`)
- **10 items:** `5.8 ms`
- **20 items:** `16.9 ms`
- **30 items:** `74.0 ms` (target: `< 3000 ms`)
- **40 items:** `76.5 ms`

All `24 / 24` unit tests pass (`npm test`).

## Local Development
```bash
npm install
npm test
npm run dev
```

## Credits & Disclosure
- **Libraries:** Next.js, React, Tailwind CSS, TypeScript, Vitest, and `lz-string` (URL-safe schedule compression).
- **AI Tooling:** AI coding tools (Antigravity / Gemini) were used to assist with scaffolding, TypeScript implementation, and test writing.
