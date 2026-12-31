import { describe, expect, it } from "vitest";
import {
  computeDailyWorkloads,
  computeScheduleMetrics,
  DEFAULT_SETTINGS,
  formatHours,
  getItemPrepWindow,
} from "../formula";
import type { AssessmentItem, ScheduleSettings } from "../types";

function makeItem(overrides: Partial<AssessmentItem> = {}): AssessmentItem {
  return {
    id: "item-1",
    title: "Test Item",
    course: "CS301",
    date: "2027-02-10",
    effortHours: 6,
    weight: 3,
    movable: true,
    kind: "deadline",
    ...overrides,
  };
}

describe("workload formula", () => {
  it("spreads effort hours evenly over default 3 prep days ending on due date", () => {
    const item = makeItem({ date: "2027-02-10", effortHours: 6 });
    const win = getItemPrepWindow(item, DEFAULT_SETTINGS);

    expect(win.startDate).toBe("2027-02-08");
    expect(win.endDate).toBe("2027-02-10");
    expect(win.prepDays).toBe(3);
    expect(win.dailyHours).toBe(2);

    const days = computeDailyWorkloads([item], DEFAULT_SETTINGS);
    expect(days.map((d) => [d.date, d.totalHours])).toEqual([
      ["2027-02-08", 2],
      ["2027-02-09", 2],
      ["2027-02-10", 2],
    ]);
  });

  it("supports custom per-item prepDays and editable defaultPrepDays", () => {
    const item = makeItem({ date: "2027-02-10", effortHours: 5, prepDays: 1 });
    const customSettings: ScheduleSettings = {
      defaultPrepDays: 4,
      crunchLimitHours: 6,
      holidays: [],
      maxChanges: 3,
    };
    const days = computeDailyWorkloads([item], customSettings);
    expect(days).toHaveLength(1);
    expect(days[0].date).toBe("2027-02-10");
    expect(days[0].totalHours).toBe(5);
  });

  it("does NOT multiply workload by weight", () => {
    const lowWeight = makeItem({ id: "a", weight: 1, effortHours: 6 });
    const highWeight = makeItem({ id: "b", weight: 100, effortHours: 6 });

    const mLow = computeScheduleMetrics([lowWeight], DEFAULT_SETTINGS);
    const mHigh = computeScheduleMetrics([highWeight], DEFAULT_SETTINGS);

    expect(mLow.peakLoad).toBe(2);
    expect(mHigh.peakLoad).toBe(2);
    expect(mLow.totalHours).toBe(6);
    expect(mHigh.totalHours).toBe(6);
  });

  it("flags crunch only when daily load is strictly above crunchLimitHours", () => {
    // 3 items of 6h/3d = 2h/day each -> 6.0h total (NOT crunch at limit 6)
    const exactLimit = [
      makeItem({ id: "a", effortHours: 6 }),
      makeItem({ id: "b", effortHours: 6 }),
      makeItem({ id: "c", effortHours: 6 }),
    ];
    const metricsExact = computeScheduleMetrics(exactLimit, DEFAULT_SETTINGS);
    expect(metricsExact.peakLoad).toBe(6);
    expect(metricsExact.crunchDays).toBe(0);

    // Floating point 1/3 + 1/3 + 1/3 = 1h + 5h = 6.0h -> still NOT crunch
    const fpExact = [
      makeItem({ id: "a", effortHours: 1, prepDays: 3 }),
      makeItem({ id: "b", effortHours: 1, prepDays: 3 }),
      makeItem({ id: "c", effortHours: 1, prepDays: 3 }),
      makeItem({ id: "d", effortHours: 15, prepDays: 3 }),
    ];
    const metricsFp = computeScheduleMetrics(fpExact, DEFAULT_SETTINGS);
    expect(metricsFp.peakLoad).toBe(6);
    expect(metricsFp.crunchDays).toBe(0);

    // 6.1h > 6h -> crunch
    const overLimit = [
      makeItem({ id: "a", effortHours: 6 }),
      makeItem({ id: "b", effortHours: 6 }),
      makeItem({ id: "c", effortHours: 6.3 }),
    ];
    const metricsOver = computeScheduleMetrics(overLimit, DEFAULT_SETTINGS);
    expect(metricsOver.peakLoad).toBe(6.1);
    expect(metricsOver.crunchDays).toBe(3);
  });

  it("handles empty schedules and marks holidays without adding hours", () => {
    expect(computeDailyWorkloads([], DEFAULT_SETTINGS)).toEqual([]);
    expect(computeScheduleMetrics([], DEFAULT_SETTINGS)).toEqual({
      peakLoad: 0,
      peakDate: null,
      crunchDays: 0,
      totalHours: 0,
    });

    const item = makeItem({ date: "2027-02-10", effortHours: 6 });
    const settings: ScheduleSettings = {
      defaultPrepDays: 3,
      crunchLimitHours: 6,
      holidays: ["2027-02-09"],
      maxChanges: 3,
    };
    const days = computeDailyWorkloads([item], settings);
    expect(days.find((d) => d.date === "2027-02-09")?.isHoliday).toBe(true);
    expect(days.find((d) => d.date === "2027-02-09")?.totalHours).toBe(2);
  });

  it("formats display hours to at most 2 decimals without altering crunch near 6h", () => {
    expect(formatHours(13.3333)).toBe("13.33");
    expect(formatHours(1.5)).toBe("1.5");
    expect(formatHours(6)).toBe("6");
    expect(formatHours(6.004)).toBe("6");

    // 18.01h / 3d = 6.0033...h/day -> strictly > 6h, so crunch flag stays true
    const nearLimitItem = makeItem({ date: "2027-02-10", effortHours: 18.01, prepDays: 3 });
    const days = computeDailyWorkloads([nearLimitItem], DEFAULT_SETTINGS);
    expect(days[0].isCrunch).toBe(true);
    expect(formatHours(days[0].totalHours)).toBe("6");
  });
});
