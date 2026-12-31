import {
  compressToEncodedURIComponent,
  decompressFromEncodedURIComponent,
} from "lz-string";
import { isValidISODate } from "./dates";
import type { AssessmentItem, ScheduleSettings } from "./types";

export interface SharedPayload {
  v: 1;
  title: string;
  items: AssessmentItem[];
  settings: ScheduleSettings;
}

/**
 * Encodes the entire schedule into a URL-safe compressed string.
 * Note: Anyone with the resulting link can read the schedule data directly.
 */
export function encodeScheduleToHash(payload: SharedPayload): string {
  const json = JSON.stringify(payload);
  return compressToEncodedURIComponent(json);
}

/**
 * Decodes and validates a schedule from a URL hash string.
 * Returns null if the hash is missing, corrupted, or invalid.
 */
export function decodeScheduleFromHash(hashValue: string): SharedPayload | null {
  try {
    const clean = hashValue.replace(/^#?(data=)?/, "").trim();
    if (!clean) return null;

    const json = decompressFromEncodedURIComponent(clean);
    if (!json) return null;

    const parsed = JSON.parse(json) as Partial<SharedPayload>;
    if (
      parsed.v !== 1 ||
      !Array.isArray(parsed.items) ||
      !parsed.settings ||
      typeof parsed.settings.defaultPrepDays !== "number" ||
      typeof parsed.settings.crunchLimitHours !== "number" ||
      !Array.isArray(parsed.settings.holidays)
    ) {
      return null;
    }

    const validItems = parsed.items.filter(
      (item) =>
        item &&
        typeof item.id === "string" &&
        typeof item.title === "string" &&
        typeof item.course === "string" &&
        typeof item.date === "string" &&
        isValidISODate(item.date) &&
        typeof item.effortHours === "number" &&
        Number.isFinite(item.effortHours)
    );

    const rawMax = parsed.settings.maxChanges;
    const maxChanges =
      rawMax === null
        ? null
        : typeof rawMax === "number" && Number.isFinite(rawMax) && rawMax >= 0
          ? Math.floor(rawMax)
          : 3;

    return {
      v: 1,
      title: typeof parsed.title === "string" ? parsed.title : "Shared Schedule",
      items: validItems,
      settings: {
        defaultPrepDays: Math.max(1, Math.floor(parsed.settings.defaultPrepDays)),
        crunchLimitHours: Math.max(0.5, parsed.settings.crunchLimitHours),
        holidays: parsed.settings.holidays.filter((h) => isValidISODate(h)),
        maxChanges,
      },
    };
  } catch {
    return null;
  }
}
