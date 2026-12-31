import { describe, expect, it } from "vitest";
import {
  addDays,
  diffDays,
  eachDateInRange,
  isValidISODate,
  parseISODate,
} from "../dates";

describe("dates utilities", () => {
  it("validates real calendar dates and rejects impossible ones", () => {
    expect(isValidISODate("2027-01-19")).toBe(true);
    expect(isValidISODate("2024-02-29")).toBe(true); // leap year
    expect(isValidISODate("2027-02-29")).toBe(false); // non-leap year
    expect(isValidISODate("2027-04-31")).toBe(false);
    expect(isValidISODate("2027-13-01")).toBe(false);
    expect(isValidISODate("19-01-2027")).toBe(false);
  });

  it("throws on invalid ISO date in parseISODate", () => {
    expect(() => parseISODate("2027-02-30")).toThrow();
  });

  it("adds and diffs days cleanly across month and year boundaries", () => {
    expect(addDays("2027-01-30", 3)).toBe("2027-02-02");
    expect(addDays("2027-01-02", -3)).toBe("2026-12-30");
    expect(diffDays("2027-01-10", "2027-01-15")).toBe(5);
    expect(diffDays("2027-01-15", "2027-01-10")).toBe(-5);
  });

  it("lists inclusive date ranges and returns empty when inverted", () => {
    expect(eachDateInRange("2027-02-10", "2027-02-12")).toEqual([
      "2027-02-10",
      "2027-02-11",
      "2027-02-12",
    ]);
    expect(eachDateInRange("2027-02-12", "2027-02-10")).toEqual([]);
  });
});
