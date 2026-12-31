import { isValidISODate } from "./dates";
import type { AssessmentItem, ItemKind } from "./types";

export interface CsvParseResult {
  items: AssessmentItem[];
  errors: string[];
}

export const CSV_TEMPLATE = [
  "title,course,date,effortHours,weight,movable,kind,prepDays,minDate,maxDate",
  "OS Process Lab,CS301,2027-02-12,6,3,true,deadline,3,2027-02-09,2027-02-18",
  "DBMS Mid-Sem,CS302,2027-02-16,9,5,false,exam,3,,",
].join("\n");

function splitCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      cells.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

function parseBool(raw: string | undefined, fallback: boolean): boolean {
  if (!raw) return fallback;
  const v = raw.trim().toLowerCase();
  if (["true", "1", "yes", "y", "movable"].includes(v)) return true;
  if (["false", "0", "no", "n", "fixed"].includes(v)) return false;
  return fallback;
}

function parseKind(raw: string | undefined): ItemKind {
  if (!raw) return "deadline";
  return raw.trim().toLowerCase() === "exam" ? "exam" : "deadline";
}

/**
 * Parses CSV text into AssessmentItems.
 * Required columns: title, course, date, effortHours.
 * Optional columns: weight, movable, kind, prepDays, minDate, maxDate.
 */
export function parseItemsCsv(csvText: string): CsvParseResult {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length === 0) {
    return { items: [], errors: ["CSV is empty."] };
  }

  const headers = splitCsvLine(lines[0]).map((h) => h.toLowerCase());
  const col = (name: string) => headers.indexOf(name.toLowerCase());

  const titleIdx = col("title");
  const courseIdx = col("course");
  const dateIdx = col("date");
  const effortIdx = col("effortHours") !== -1 ? col("effortHours") : col("effort");

  if (titleIdx === -1 || courseIdx === -1 || dateIdx === -1 || effortIdx === -1) {
    return {
      items: [],
      errors: [
        "Missing required header(s). Expected: title, course, date, effortHours.",
      ],
    };
  }

  const weightIdx = col("weight");
  const movableIdx = col("movable");
  const kindIdx = col("kind");
  const prepIdx = col("prepDays");
  const minIdx = col("minDate");
  const maxIdx = col("maxDate");

  const items: AssessmentItem[] = [];
  const errors: string[] = [];

  for (let row = 1; row < lines.length; row++) {
    const cells = splitCsvLine(lines[row]);
    const rowNum = row + 1;

    const title = cells[titleIdx] ?? "";
    const course = cells[courseIdx] ?? "";
    const date = cells[dateIdx] ?? "";
    const effort = Number(cells[effortIdx]);

    if (!title) {
      errors.push(`Row ${rowNum}: missing title.`);
      continue;
    }
    if (!isValidISODate(date)) {
      errors.push(`Row ${rowNum}: invalid date "${date}" (use YYYY-MM-DD).`);
      continue;
    }
    if (!Number.isFinite(effort) || effort < 0) {
      errors.push(`Row ${rowNum}: invalid effortHours "${cells[effortIdx]}".`);
      continue;
    }

    const rawWeight = weightIdx !== -1 ? Number(cells[weightIdx]) : 3;
    const weight = Number.isFinite(rawWeight) && rawWeight > 0 ? rawWeight : 3;
    const movable = movableIdx !== -1 ? parseBool(cells[movableIdx], true) : true;
    const kind = kindIdx !== -1 ? parseKind(cells[kindIdx]) : "deadline";

    const rawPrep = prepIdx !== -1 && cells[prepIdx] ? Number(cells[prepIdx]) : undefined;
    const prepDays =
      rawPrep !== undefined && Number.isFinite(rawPrep) && rawPrep >= 1
        ? Math.floor(rawPrep)
        : undefined;

    const minDate = minIdx !== -1 && cells[minIdx] ? cells[minIdx] : undefined;
    const maxDate = maxIdx !== -1 && cells[maxIdx] ? cells[maxIdx] : undefined;

    if (minDate && !isValidISODate(minDate)) {
      errors.push(`Row ${rowNum}: invalid minDate "${minDate}".`);
      continue;
    }
    if (maxDate && !isValidISODate(maxDate)) {
      errors.push(`Row ${rowNum}: invalid maxDate "${maxDate}".`);
      continue;
    }

    items.push({
      id: `csv-${row}-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 20)}`,
      title,
      course: course || "General",
      date,
      effortHours: effort,
      weight,
      movable,
      kind,
      prepDays,
      minDate,
      maxDate,
    });
  }

  return { items, errors };
}
