import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS } from "../formula";
import { SAMPLE_ITEMS, SAMPLE_SETTINGS } from "../sampleData";
import {
  computeLimitComparison,
  solveExhaustiveReference,
  solveSchedule,
} from "../solver";
import type { AssessmentItem, ScheduleSettings } from "../types";

function makeItem(overrides: Partial<AssessmentItem> = {}): AssessmentItem {
  return {
    id: "item-1",
    title: "Assignment",
    course: "CS301",
    date: "2027-02-15",
    effortHours: 6,
    weight: 3,
    movable: true,
    minDate: "2027-02-10",
    maxDate: "2027-02-20",
    kind: "deadline",
    ...overrides,
  };
}

describe("solver", () => {
  it("returns no_movable_items when all items are fixed", () => {
    const items = [
      makeItem({ id: "a", movable: false, effortHours: 12 }),
      makeItem({ id: "b", movable: false, effortHours: 12 }),
    ];
    const result = solveSchedule(items, DEFAULT_SETTINGS);
    expect(result.status).toBe("no_movable_items");
    expect(result.proposedChanges).toEqual([]);
    expect(result.afterMetrics.peakLoad).toBe(result.beforeMetrics.peakLoad);
  });

  it("handles impossible windows where no valid move can reduce crunch", () => {
    // Two movable items with 1-day allowed window (same day) and all neighbors are holidays
    const settings: ScheduleSettings = {
      defaultPrepDays: 3,
      crunchLimitHours: 6,
      holidays: ["2027-02-14", "2027-02-16"],
      maxChanges: 3,
    };
    const items = [
      makeItem({
        id: "a",
        date: "2027-02-15",
        effortHours: 12,
        minDate: "2027-02-14",
        maxDate: "2027-02-16",
      }),
      makeItem({
        id: "b",
        date: "2027-02-15",
        effortHours: 12,
        minDate: "2027-02-14",
        maxDate: "2027-02-16",
      }),
    ];
    const result = solveSchedule(items, settings);
    expect(result.status).toBe("unchanged");
    expect(result.proposedChanges).toEqual([]);
  });

  it("respects fixed dates, holidays, and allowed [minDate, maxDate] windows", () => {
    const settings: ScheduleSettings = {
      defaultPrepDays: 3,
      crunchLimitHours: 6,
      holidays: ["2027-02-17", "2027-02-18"],
      maxChanges: 3,
    };
    const items = [
      makeItem({
        id: "fixed-exam",
        date: "2027-02-15",
        effortHours: 12,
        movable: false,
        kind: "exam",
      }),
      makeItem({
        id: "movable-lab",
        date: "2027-02-15",
        effortHours: 9,
        movable: true,
        minDate: "2027-02-15",
        maxDate: "2027-02-20",
      }),
    ];

    const result = solveSchedule(items, settings);
    const fixedAfter = result.items.find((i) => i.id === "fixed-exam")!;
    const labAfter = result.items.find((i) => i.id === "movable-lab")!;

    expect(fixedAfter.date).toBe("2027-02-15");
    expect(settings.holidays).not.toContain(labAfter.date);
    expect(labAfter.date >= "2027-02-15" && labAfter.date <= "2027-02-20").toBe(true);
    expect(result.afterMetrics.peakLoad).toBeLessThan(result.beforeMetrics.peakLoad);
  });

  it("uses weight ONLY to break ties (prefers moving lighter-weight item)", () => {
    const items = [
      makeItem({
        id: "heavy",
        date: "2027-02-15",
        effortHours: 12,
        weight: 5,
        minDate: "2027-02-15",
        maxDate: "2027-02-19",
      }),
      makeItem({
        id: "light",
        date: "2027-02-15",
        effortHours: 12,
        weight: 1,
        minDate: "2027-02-15",
        maxDate: "2027-02-19",
      }),
    ];

    const result = solveSchedule(items, DEFAULT_SETTINGS);
    expect(result.proposedChanges).toHaveLength(1);
    expect(result.proposedChanges[0].itemId).toBe("light");
  });

  it("reduces peak load and crunch days on the fictional sample semester", () => {
    const result = solveSchedule(SAMPLE_ITEMS, SAMPLE_SETTINGS);
    expect(result.status).toBe("improved");
    expect(result.afterMetrics.peakLoad).toBeLessThan(result.beforeMetrics.peakLoad);
    expect(result.afterMetrics.crunchDays).toBeLessThanOrEqual(
      result.beforeMetrics.crunchDays
    );

    // Verify all proposed moves respect constraints
    for (const move of result.proposedChanges) {
      const orig = SAMPLE_ITEMS.find((i) => i.id === move.itemId)!;
      expect(orig.movable).toBe(true);
      expect(SAMPLE_SETTINGS.holidays).not.toContain(move.toDate);
      if (orig.minDate) expect(move.toDate >= orig.minDate).toBe(true);
      if (orig.maxDate) expect(move.toDate <= orig.maxDate).toBe(true);
    }
  });

  it("matches exhaustive reference on a tricky 2-item plateau case", () => {
    const items = [
      makeItem({
        id: "a",
        date: "2027-02-15",
        effortHours: 9,
        weight: 2,
        minDate: "2027-02-13",
        maxDate: "2027-02-18",
      }),
      makeItem({
        id: "b",
        date: "2027-02-15",
        effortHours: 9,
        weight: 4,
        minDate: "2027-02-13",
        maxDate: "2027-02-18",
      }),
      makeItem({
        id: "fixed",
        date: "2027-02-16",
        effortHours: 9,
        weight: 5,
        movable: false,
      }),
    ];

    const greedyLocal = solveSchedule(items, DEFAULT_SETTINGS);
    const exhaustive = solveExhaustiveReference(items, DEFAULT_SETTINGS);

    expect(greedyLocal.afterMetrics.peakLoad).toBe(exhaustive.afterMetrics.peakLoad);
    expect(greedyLocal.afterMetrics.crunchDays).toBe(
      exhaustive.afterMetrics.crunchDays
    );
  });

  it("enforces maxChanges cap (0, 1, 3, unlimited) and computes real comparison rows", () => {
    const items = [
      makeItem({ id: "m1", date: "2027-02-15", effortHours: 6 }),
      makeItem({ id: "m2", date: "2027-02-15", effortHours: 6 }),
      makeItem({ id: "m3", date: "2027-02-15", effortHours: 6 }),
      makeItem({ id: "m4", date: "2027-02-15", effortHours: 6 }),
    ];

    const res0 = solveSchedule(items, { ...DEFAULT_SETTINGS, maxChanges: 0 });
    expect(res0.proposedChanges).toHaveLength(0);

    const res1 = solveSchedule(items, { ...DEFAULT_SETTINGS, maxChanges: 1 });
    expect(res1.proposedChanges.length).toBeLessThanOrEqual(1);

    const exh1 = solveExhaustiveReference(
      items,
      { ...DEFAULT_SETTINGS, maxChanges: 1 },
      250_000,
      1
    );
    expect(res1.afterMetrics.peakLoad).toBe(exh1.afterMetrics.peakLoad);

    const comparison = computeLimitComparison(items, DEFAULT_SETTINGS);
    expect(comparison.map((r) => r.limit)).toEqual([1, 3, 5, null]);
    expect(comparison[0].movesCount).toBeLessThanOrEqual(1);
    expect(comparison[1].movesCount).toBeLessThanOrEqual(3);
    expect(comparison[3].peakLoad).toBeLessThanOrEqual(comparison[0].peakLoad);
  });
});
