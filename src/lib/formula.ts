import { addDays, diffDays, eachDateInRange } from "./dates";
import type {
  AssessmentItem,
  DayContribution,
  DayWorkload,
  ScheduleMetrics,
  ScheduleSettings,
} from "./types";

const EPSILON = 1e-9;

export const DEFAULT_SETTINGS: ScheduleSettings = {
  defaultPrepDays: 3,
  crunchLimitHours: 6,
  holidays: [],
  maxChanges: 3,
};

/**
 * Rounds hours to 4 decimal places to avoid IEEE-754 noise (e.g., 6.000000000000001).
 */
export function roundHours(hours: number): number {
  return Math.round(hours * 10_000) / 10_000;
}

/**
 * Formats hours for UI display (at most 2 decimal places) without affecting
 * internal formula or solver precision.
 */
export function formatHours(hours: number): string {
  const rounded = Math.round(hours * 100) / 100;
  return String(Object.is(rounded, -0) ? 0 : rounded);
}

/**
 * Returns the effective integer prep days (>= 1) for an item.
 */
export function getPrepDaysForItem(
  item: AssessmentItem,
  settings: ScheduleSettings
): number {
  const raw = item.prepDays ?? settings.defaultPrepDays;
  return Math.max(1, Math.floor(Number.isFinite(raw) ? raw : 1));
}

/**
 * Returns the prep window [startDate, endDate] and daily effort hours for one item.
 * Formula: effortHours is spread evenly across `prepDays` ending on `item.date`.
 * Weight is NEVER multiplied into workload (it is only used for tie-breaking).
 */
export function getItemPrepWindow(
  item: AssessmentItem,
  settings: ScheduleSettings
): {
  startDate: string;
  endDate: string;
  prepDays: number;
  dailyHours: number;
} {
  const prepDays = getPrepDaysForItem(item, settings);
  const effort = Math.max(0, Number.isFinite(item.effortHours) ? item.effortHours : 0);
  const endDate = item.date;
  const startDate = addDays(endDate, -(prepDays - 1));
  const dailyHours = effort / prepDays;

  return {
    startDate,
    endDate,
    prepDays,
    dailyHours,
  };
}

/**
 * Computes daily workload for every day in [rangeStart, rangeEnd], or across
 * the full span of active prep windows and holidays when bounds are omitted.
 */
export function computeDailyWorkloads(
  items: AssessmentItem[],
  settings: ScheduleSettings,
  rangeStart?: string,
  rangeEnd?: string
): DayWorkload[] {
  const holidaySet = new Set(settings.holidays);
  const contributionsByDate = new Map<string, DayContribution[]>();
  const dueByDate = new Map<string, AssessmentItem[]>();

  let minDate = rangeStart ?? null;
  let maxDate = rangeEnd ?? null;

  const trackDate = (d: string) => {
    if (!minDate || diffDays(minDate, d) < 0) minDate = d;
    if (!maxDate || diffDays(maxDate, d) > 0) maxDate = d;
  };

  for (const h of settings.holidays) {
    if (!rangeStart && !rangeEnd) {
      trackDate(h);
    }
  }

  for (const item of items) {
    const window = getItemPrepWindow(item, settings);
    if (!rangeStart && !rangeEnd) {
      trackDate(window.startDate);
      trackDate(window.endDate);
    }

    const dueList = dueByDate.get(item.date) ?? [];
    dueList.push(item);
    dueByDate.set(item.date, dueList);

    const activeDates = eachDateInRange(window.startDate, window.endDate);
    for (const date of activeDates) {
      const list = contributionsByDate.get(date) ?? [];
      list.push({
        itemId: item.id,
        title: item.title,
        course: item.course,
        hours: window.dailyHours,
        dueDate: item.date,
        prepDays: window.prepDays,
      });
      contributionsByDate.set(date, list);
    }
  }

  if (!minDate || !maxDate) {
    return [];
  }

  const dates = eachDateInRange(minDate, maxDate);
  const crunchLimit = settings.crunchLimitHours;

  return dates.map((date) => {
    const contributions = contributionsByDate.get(date) ?? [];
    const dueItems = dueByDate.get(date) ?? [];
    const rawTotal = contributions.reduce((sum, c) => sum + c.hours, 0);
    const totalHours = roundHours(rawTotal);
    const isCrunch = totalHours > crunchLimit + EPSILON;

    return {
      date,
      totalHours,
      isCrunch,
      isHoliday: holidaySet.has(date),
      contributions,
      dueItems,
    };
  });
}

/**
 * Computes summary metrics for a schedule:
 * - peakLoad: highest daily hours across all days
 * - peakDate: earliest date achieving peakLoad (or null if empty)
 * - crunchDays: count of days strictly above crunchLimitHours
 * - totalHours: sum of all daily hours
 */
export function computeScheduleMetrics(
  items: AssessmentItem[],
  settings: ScheduleSettings
): ScheduleMetrics {
  const days = computeDailyWorkloads(items, settings);
  if (days.length === 0) {
    return {
      peakLoad: 0,
      peakDate: null,
      crunchDays: 0,
      totalHours: 0,
    };
  }

  let peakLoad = -1;
  let peakDate: string | null = null;
  let crunchDays = 0;
  let totalHours = 0;

  for (const day of days) {
    totalHours += day.totalHours;
    if (day.isCrunch) {
      crunchDays += 1;
    }
    if (day.totalHours > peakLoad + EPSILON) {
      peakLoad = day.totalHours;
      peakDate = day.date;
    }
  }

  return {
    peakLoad: roundHours(Math.max(0, peakLoad)),
    peakDate,
    crunchDays,
    totalHours: roundHours(totalHours),
  };
}
