import { describe, expect, it } from "vitest";
import { CSV_TEMPLATE, parseItemsCsv } from "../csv";
import { generateIcsCalendar } from "../ics";
import { SAMPLE_ITEMS, SAMPLE_SETTINGS } from "../sampleData";
import { decodeScheduleFromHash, encodeScheduleToHash } from "../share";

describe("CSV, ICS, and URL-hash sharing", () => {
  it("parses the CSV template cleanly and reports bad rows", () => {
    const ok = parseItemsCsv(CSV_TEMPLATE);
    expect(ok.errors).toEqual([]);
    expect(ok.items).toHaveLength(2);
    expect(ok.items[1].movable).toBe(false);
    expect(ok.items[1].kind).toBe("exam");

    const bad = parseItemsCsv(
      "title,course,date,effortHours\nBad Date,CS101,2027-02-30,4\nGood,CS102,2027-02-15,5"
    );
    expect(bad.items).toHaveLength(1);
    expect(bad.errors).toHaveLength(1);
  });

  it("generates a valid RFC 5545 .ics calendar", () => {
    const ics = generateIcsCalendar(SAMPLE_ITEMS.slice(0, 2));
    expect(ics).toContain("BEGIN:VCALENDAR");
    expect(ics).toContain("END:VCALENDAR");
    expect(ics).toContain("DTSTART;VALUE=DATE:20270212");
    expect(ics).toContain("SUMMARY:[Due] CS301 Operating Systems: OS Process Scheduler Lab");
  });

  it("round-trips schedule state through URL hash compression including maxChanges", () => {
    const payload = {
      v: 1 as const,
      title: "Demo Class",
      items: SAMPLE_ITEMS,
      settings: { ...SAMPLE_SETTINGS, maxChanges: 5 },
    };
    const encoded = encodeScheduleToHash(payload);
    const decoded = decodeScheduleFromHash(`#data=${encoded}`);

    expect(decoded).not.toBeNull();
    expect(decoded!.title).toBe("Demo Class");
    expect(decoded!.items).toHaveLength(SAMPLE_ITEMS.length);
    expect(decoded!.settings.crunchLimitHours).toBe(SAMPLE_SETTINGS.crunchLimitHours);
    expect(decoded!.settings.maxChanges).toBe(5);

    const unlimitedPayload = {
      ...payload,
      settings: { ...SAMPLE_SETTINGS, maxChanges: null },
    };
    const decodedUnlimited = decodeScheduleFromHash(
      `#data=${encodeScheduleToHash(unlimitedPayload)}`
    );
    expect(decodedUnlimited!.settings.maxChanges).toBeNull();
    expect(decodeScheduleFromHash("#data=corrupted-not-valid")).toBeNull();
  });
});
