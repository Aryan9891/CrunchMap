# CrunchMap

A wall-planner workload visualizer and deadline-balancing solver for college class representatives. Spot deadline crunch weeks, inspect the exact daily hours formula, and propose the fewest, smallest date shifts to discuss with faculty.

> **No AI model inside the app.** All calculations and schedule proposals run deterministically in TypeScript in your browser, with zero accounts and zero server storage.

## Features
- **Wall-Planner Calendar:** High-contrast paper-and-ink grid (works down to `360px` and by keyboard arrow keys + Enter).
- **Visible Workload Formula:** Effort hours are spread evenly over each item's prep days (default `3`, editable) ending on its due date. Daily load is the sum of active hours; a crunch day is strictly above the editable limit (default `6h`). Weight is used only to break ties.
- **Proposed Changes Solver:** Custom greedy + local search solver in readable TypeScript (`src/lib/solver.ts`) that respects fixed dates, holidays, and allowed `[minDate, maxDate]` windows. A person always decides whether to preview, apply, or discard.
- **Import & Sample:** Includes a clearly labeled **fictional** B.Tech CSE Sem 6 demo schedule plus CSV import.
- **Exports & Sharing:** One-page printable faculty request (`@media print`), `.ics` calendar export, and URL-hash link sharing (`#data=...`, stored in the link itself—anyone with the link can read it).

## Solver Benchmark (vs. Exhaustive Search)
Measured on 40 deterministic random 4-item schedules in `src/lib/__tests__/benchmark.test.ts`:
- **Exact objective match:** `38 / 40 (95%)`
- **Lowest peak-load match:** `39 / 40 (98%)`
- **Tests:** `19 / 19` passing (`npm test`)

## Local Development
```bash
npm install
npm test
npm run dev
```

## Credits & Disclosure
- **Libraries:** Next.js, React, Tailwind CSS, TypeScript, Vitest, and `lz-string` (URL-safe schedule compression).
- **AI Tooling:** AI coding tools (Antigravity / Gemini) were used to assist with scaffolding, TypeScript implementation, and test writing.
