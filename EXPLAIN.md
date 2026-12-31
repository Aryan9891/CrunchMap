# How CrunchMap Works (Plain-English Walkthrough)

This guide explains the workload formula and the solver in plain English so you can explain any part of the code to judges.

---

## 1. The Workload Formula (`src/lib/formula.ts`)

**Core idea:** Students don't do all the work for an exam or lab on the single day it is due. They prepare over several days leading up to it.

1. **Prep window:** Each item has `effortHours` (for example, `6` hours) and `prepDays` (default `3`, editable). Its prep window is the `prepDays` consecutive calendar days **ending on the due date**.
   - Example: An assignment due on `2027-02-10` with `6` effort hours and `3` prep days spreads `6 / 3 = 2` hours onto `Feb 8`, `Feb 9`, and `Feb 10`.
2. **Daily load:** For any calendar day, `Daily Load` is simply the sum of those daily hours from all items whose prep window covers that day.
   - **Weight is NOT multiplied into daily load.** A 2-hour lab with weight `1` and a 2-hour exam with weight `5` still take the same 2 hours of your day.
3. **Crunch day:** A day is flagged as a **crunch day** when `Daily Load > crunchLimitHours` (default `6` hours, editable). Exact equality (`6.0h` when limit is `6h`) is *not* a crunch day.
   - Why `roundHours` and `EPSILON = 1e-9`? In JavaScript, `1/3 + 1/3 + 1/3` or `2 + 2 + 2` with decimals can evaluate to `6.000000000000001`. Rounding to 4 decimal places and checking `> limit + 1e-9` prevents false crunch flags.

---

## 2. The Solver (`src/lib/solver.ts`)

**Goal:** Propose the fewest, smallest date changes that reduce the worst crunch day, while obeying every rule. A human class rep/faculty member always decides whether to apply or discard the proposed changes.

### Hard Constraints (`getAllowedDatesForItem`)
- **Fixed items** (`movable: false`, such as mid-sem exams): only their original date is allowed.
- **Allowed window** (`[minDate, maxDate]`): a movable item can only move inside its allowed window (if omitted, defaults to `±7` days around its current date).
- **Holidays**: movable items cannot land on any date listed in `settings.holidays`.

### Objective Order (`compareScores`)
When comparing two candidate schedules, the solver always prefers:
1. **Lowest peak daily load** (bring down the worst day first)
2. **Fewest crunch days** (days strictly above the limit)
3. **Fewest moves** (number of items whose date changed)
4. **Fewest total days shifted** (sum of `|newDate - oldDate|`)
5. **Lowest total weight of moved items** (tie-breaker only: if moving either a weight-1 lab or a weight-4 project gives the exact same improvement, prefer moving the lighter-weight lab)

### Algorithm: Greedy + Local Search
1. **Greedy pass (`runGreedyPass`):** Repeatedly tests moving one movable item at a time to another allowed date and picks the single move that improves the score the most, until no single move helps.
   - *Why `peakDayCount`?* Sometimes two days are tied at the peak (say `9h` on Feb 16 and `9h` on Feb 18). Moving one item off Feb 16 drops Feb 16 to `6h`, but the overall peak is still `9h` (because of Feb 18). Counting how many days are tied at the peak lets the greedy pass see that reducing Feb 16 is progress, so it doesn't get stuck on flat plateaus.
2. **Local search pass (`runLocalSearchPass`):** Tries moving **pairs of items together** (2-item moves) to escape situations where moving one item alone just shifts the crunch onto another item, and runs greedy again after any improvement.
3. **Cleanup / Prune pass:** Runs greedy + local search one final time using the **true objective without `peakDayCount`**, which pulls any unnecessarily shifted items back toward their original dates so we end up with the fewest, smallest moves.

### Exhaustive Reference (`solveExhaustiveReference`)
In `src/lib/__tests__/benchmark.test.ts`, we compare our greedy + local search solver against a brute-force depth-first search (`solveExhaustiveReference`) on 40 small random 4-item schedules.
- On those 40 random cases, greedy + local search matched the exhaustive **exact best score 38/40 times (95%)** and matched the **lowest peak load 39/40 times (98%)**.
- Exhaustive search is only used in tests because for a full semester (10–20 movable items), brute-force combinations explode exponentially, while greedy + local search stays fast.
