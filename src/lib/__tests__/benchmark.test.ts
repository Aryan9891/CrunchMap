import { describe, expect, it } from "vitest";
import { addDays } from "../dates";
import { DEFAULT_SETTINGS } from "../formula";
import { compareScores, solveExhaustiveReference, solveSchedule } from "../solver";
import type { AssessmentItem, ScheduleSettings } from "../types";

/**
 * Deterministic pseudo-random generator (Mulberry32) so benchmark results
 * are 100% reproducible across runs.
 */
function makeRng(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function generateRandomCase(
  rng: () => number,
  caseIndex: number
): { items: AssessmentItem[]; settings: ScheduleSettings } {
  const baseDate = "2027-03-01";
  const numItems = 4; // 3 movable + 1 fixed -> fast exhaustive reference (<= 5^3 = 125 states)
  const items: AssessmentItem[] = [];

  for (let i = 0; i < numItems; i++) {
    const offset = Math.floor(rng() * 5); // days 0..4
    const due = addDays(baseDate, offset);
    const movable = i > 0; // item 0 is fixed, items 1..3 are movable
    const effortChoices = [3, 4.5, 6, 7.5, 9];
    const effortHours = effortChoices[Math.floor(rng() * effortChoices.length)];
    const weight = 1 + Math.floor(rng() * 5);

    items.push({
      id: `c${caseIndex}-i${i}`,
      title: `Task ${i}`,
      course: `CS30${i + 1}`,
      date: due,
      effortHours,
      weight,
      movable,
      minDate: movable ? addDays(due, -2) : undefined,
      maxDate: movable ? addDays(due, 2) : undefined,
      kind: movable ? "deadline" : "exam",
    });
  }

  const holidayOffset = Math.floor(rng() * 6);
  const settings: ScheduleSettings = {
    ...DEFAULT_SETTINGS,
    holidays: [addDays(baseDate, holidayOffset)],
  };

  return { items, settings };
}

describe("solver vs exhaustive search benchmark", () => {
  it("matches exhaustive optimal on >= 90% of 40 small random cases", () => {
    const rng = makeRng(20260119);
    const numCases = 40;

    let exactOptimalCount = 0;
    let peakOptimalCount = 0;
    let totalSolverMs = 0;
    let totalExhaustiveMs = 0;

    for (let c = 0; c < numCases; c++) {
      const { items, settings } = generateRandomCase(rng, c);
      const solverRes = solveSchedule(items, settings);
      const exhaustiveRes = solveExhaustiveReference(items, settings);

      totalSolverMs += solverRes.durationMs;
      totalExhaustiveMs += exhaustiveRes.durationMs;

      if (Math.abs(solverRes.score.peakLoad - exhaustiveRes.score.peakLoad) < 1e-9) {
        peakOptimalCount += 1;
      }
      if (compareScores(solverRes.score, exhaustiveRes.score) === 0) {
        exactOptimalCount += 1;
      }
    }

    const exactPct = Math.round((exactOptimalCount / numCases) * 100);
    const peakPct = Math.round((peakOptimalCount / numCases) * 100);
    const avgSolverMs = (totalSolverMs / numCases).toFixed(2);
    const avgExhaustiveMs = (totalExhaustiveMs / numCases).toFixed(2);

    console.info(
      `[Benchmark ${numCases} random cases] Exact match: ${exactOptimalCount}/${numCases} (${exactPct}%), Peak match: ${peakOptimalCount}/${numCases} (${peakPct}%), Avg solver: ${avgSolverMs} ms, Avg exhaustive: ${avgExhaustiveMs} ms`
    );

    expect(peakOptimalCount / numCases).toBeGreaterThanOrEqual(0.95);
    expect(exactOptimalCount / numCases).toBeGreaterThanOrEqual(0.9);
  });
});
