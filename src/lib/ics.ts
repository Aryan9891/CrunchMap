import { addDays } from "./dates";
import type { AssessmentItem } from "./types";

function escapeIcsText(text: string): string {
  return text
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");
}

function toIcsDate(isoDate: string): string {
  return isoDate.replace(/-/g, "");
}

/**
 * Generates an RFC 5545 .ics calendar string for all deadlines and exams
 * as all-day events on their due/exam date.
 */
export function generateIcsCalendar(
  items: AssessmentItem[],
  calendarName = "CrunchMap Schedule"
): string {
  const nowStamp =
    new Date().toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";

  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//CrunchMap//Class Workload Planner//EN",
    "CALSCALE:GREGORIAN",
    `X-WR-CALNAME:${escapeIcsText(calendarName)}`,
  ];

  for (const item of items) {
    const start = toIcsDate(item.date);
    const end = toIcsDate(addDays(item.date, 1));
    const prefix = item.kind === "exam" ? "[Exam]" : "[Due]";
    const summary = `${prefix} ${item.course}: ${item.title}`;
    const desc = `Effort: ${item.effortHours}h | Weight: ${item.weight} | ${
      item.movable ? "Movable" : "Fixed"
    }`;

    lines.push("BEGIN:VEVENT");
    lines.push(`UID:${item.id}@crunchmap.local`);
    lines.push(`DTSTAMP:${nowStamp}`);
    lines.push(`DTSTART;VALUE=DATE:${start}`);
    lines.push(`DTEND;VALUE=DATE:${end}`);
    lines.push(`SUMMARY:${escapeIcsText(summary)}`);
    lines.push(`DESCRIPTION:${escapeIcsText(desc)}`);
    lines.push("END:VEVENT");
  }

  lines.push("END:VCALENDAR");
  return lines.join("\r\n");
}
