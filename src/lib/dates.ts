const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MS_PER_DAY = 86_400_000;

/**
 * Checks whether a string is a valid calendar date in YYYY-MM-DD format.
 */
export function isValidISODate(dateStr: string): boolean {
  const match = ISO_DATE_RE.exec(dateStr.trim());
  if (!match) return false;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utc = new Date(Date.UTC(year, month - 1, day));

  return (
    utc.getUTCFullYear() === year &&
    utc.getUTCMonth() === month - 1 &&
    utc.getUTCDate() === day
  );
}

/**
 * Parses a YYYY-MM-DD string as UTC midnight. Throws if invalid.
 */
export function parseISODate(dateStr: string): Date {
  if (!isValidISODate(dateStr)) {
    throw new Error(`Invalid ISO date: "${dateStr}"`);
  }
  const [year, month, day] = dateStr.trim().split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

/**
 * Formats a UTC Date object as YYYY-MM-DD.
 */
export function formatISODate(date: Date): string {
  const y = String(date.getUTCFullYear()).padStart(4, "0");
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Adds a signed integer number of days to a YYYY-MM-DD date string.
 */
export function addDays(dateStr: string, deltaDays: number): string {
  const base = parseISODate(dateStr);
  const shifted = new Date(base.getTime() + Math.trunc(deltaDays) * MS_PER_DAY);
  return formatISODate(shifted);
}

/**
 * Returns the signed integer day difference (toStr - fromStr).
 */
export function diffDays(fromStr: string, toStr: string): number {
  const from = parseISODate(fromStr);
  const to = parseISODate(toStr);
  return Math.round((to.getTime() - from.getTime()) / MS_PER_DAY);
}

/**
 * Returns all YYYY-MM-DD dates from startStr through endStr (inclusive).
 */
export function eachDateInRange(startStr: string, endStr: string): string[] {
  const totalDays = diffDays(startStr, endStr);
  if (totalDays < 0) return [];
  const dates: string[] = [];
  for (let i = 0; i <= totalDays; i++) {
    dates.push(addDays(startStr, i));
  }
  return dates;
}
