import { describe, expect, it } from "vitest";
import { addDays } from "../dates";
import { DEFAULT_SETTINGS } from "../formula";
import { solveSchedule } from "../solver";
import type { AssessmentItem, ScheduleSettings } from "../types";

function makeRng(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function generateClusteredSchedule(
  numItems: number,
  seed: number
): { items: AssessmentItem[]; settings: ScheduleSettings } {
  const rng = makeRng(seed);
  const baseDate = "2027-03-01";
  const spanDays = Math.max(10, Math.ceil(numItems * 0.8));
  const items: AssessmentItem[] = [];

  for (let i = 0; i < numItems; i++) {
    const offset = Math.floor(rng() * spanDays);
    const due = addDays(baseDate, offset);
    const movable = i % 4 !== 0; // 75% movable, 25% fixed
    const effortChoices = [3, 4.5, 6, 7.5, 9];
    const effortHours = effortChoices[Math.floor(rng() * effortChoices.length)];
    const weight = 1 + Math.floor(rng() * 5);

    items.push({
      id: `t-${numItems}-${i}`,
      title: `Task ${i}`,
      course: `CS${300 + (i % 6)}`,
      date: due,
      effortHours,
      weight,
      movable,
      minDate: movable ? addDays(due, -4) : undefined,
      maxDate: movable ? addDays(due, 4) : undefined,
      kind: movable ? "deadline" : "exam",
    });
  }

  const settings: ScheduleSettings = {
    ...DEFAULT_SETTINGS,
    holidays: [addDays(baseDate, 3), addDays(baseDate, 9)],
  };
  return { items, settings };
}

describe("solver scaling / timing", () => {
  it.each([10, 20, 30, 40])(
    "solves %i items within 5s time budget (30 items < 3s)",
    (count) => {
      const { items, settings } = generateClusteredSchedule(count, 9000 + count);
      const res = solveSchedule(items, settings, { timeLimitMs: 5000 });
      console.info(
        `[Timing ${count} items] ${res.durationMs.toFixed(1)} ms | status=${res.status} | timedOut=${res.timedOut} | peak ${res.beforeMetrics.peakLoad}h -> ${res.afterMetrics.peakLoad}h`
      );
      if (count <= 30) {
        expect(res.durationMs).toBeLessThan(3000);
      }
      expect(res.durationMs).toBeLessThan(5500);
    }
  );
});
