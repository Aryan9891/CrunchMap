"use client";

import React, { useRef } from "react";
import { addDays, eachDateInRange, parseISODate } from "@/lib/dates";
import { formatHours } from "@/lib/formula";
import type { DayWorkload } from "@/lib/types";

interface WallCalendarProps {
  activeMonth: string; // YYYY-MM
  onChangeMonth: (nextMonth: string) => void;
  workloadsByDate: Map<string, DayWorkload>;
  crunchLimitHours: number;
  selectedDate: string | null;
  onSelectDate: (date: string) => void;
  peakDate: string | null;
}

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function getMonthBounds(monthStr: string): {
  firstOfMonth: string;
  lastOfMonth: string;
  gridStart: string;
  gridEnd: string;
  label: string;
} {
  const [year, month] = monthStr.split("-").map(Number);
  const firstDate = new Date(Date.UTC(year, month - 1, 1));
  const lastDate = new Date(Date.UTC(year, month, 0));

  const firstOfMonth = `${monthStr}-01`;
  const lastOfMonth = `${monthStr}-${String(lastDate.getUTCDate()).padStart(2, "0")}`;

  // Convert Sunday=0..Saturday=6 to Monday=0..Sunday=6
  const startDow = (firstDate.getUTCDay() + 6) % 7;
  const endDow = (lastDate.getUTCDay() + 6) % 7;

  const gridStart = addDays(firstOfMonth, -startDow);
  const gridEnd = addDays(lastOfMonth, 6 - endDow);

  const label = firstDate.toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

  return { firstOfMonth, lastOfMonth, gridStart, gridEnd, label };
}

function shiftMonth(monthStr: string, delta: number): string {
  const [year, month] = monthStr.split("-").map(Number);
  const d = new Date(Date.UTC(year, month - 1 + delta, 1));
  const y = String(d.getUTCFullYear()).padStart(4, "0");
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

export function WallCalendar({
  activeMonth,
  onChangeMonth,
  workloadsByDate,
  crunchLimitHours,
  selectedDate,
  onSelectDate,
  peakDate,
}: WallCalendarProps) {
  const buttonRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const { firstOfMonth, lastOfMonth, gridStart, gridEnd, label } =
    getMonthBounds(activeMonth);
  const gridDates = eachDateInRange(gridStart, gridEnd);
  const monthDates = eachDateInRange(firstOfMonth, lastOfMonth);

  const focusDate = (targetDate: string) => {
    const targetMonth = targetDate.slice(0, 7);
    if (targetMonth !== activeMonth) {
      onChangeMonth(targetMonth);
    }
    onSelectDate(targetDate);
    requestAnimationFrame(() => {
      buttonRefs.current.get(targetDate)?.focus();
    });
  };

  const handleKeyDown = (
    e: React.KeyboardEvent<HTMLButtonElement>,
    date: string
  ) => {
    let delta = 0;
    if (e.key === "ArrowRight") delta = 1;
    else if (e.key === "ArrowLeft") delta = -1;
    else if (e.key === "ArrowDown") delta = 7;
    else if (e.key === "ArrowUp") delta = -7;
    else return;

    e.preventDefault();
    focusDate(addDays(date, delta));
  };

  const renderDayCell = (date: string, compactMobile: boolean) => {
    const inMonth = date.startsWith(activeMonth);
    const dayData = workloadsByDate.get(date);
    const totalHours = dayData?.totalHours ?? 0;
    const isCrunch = dayData?.isCrunch ?? false;
    const isHoliday = dayData?.isHoliday ?? false;
    const dueItems = dayData?.dueItems ?? [];
    const isSelected = selectedDate === date;
    const barPct = Math.min(100, Math.round((totalHours / Math.max(crunchLimitHours * 1.5, 1)) * 100));

    const parsed = parseISODate(date);
    const dayNum = parsed.getUTCDate();
    const weekdayShort = parsed.toLocaleDateString("en-US", {
      weekday: "short",
      timeZone: "UTC",
    });

    return (
      <button
        key={`${compactMobile ? "m" : "d"}-${date}`}
        ref={(el) => {
          if (!compactMobile) {
            if (el) buttonRefs.current.set(date, el);
            else buttonRefs.current.delete(date);
          }
        }}
        type="button"
        onClick={() => onSelectDate(date)}
        onKeyDown={(e) => handleKeyDown(e, date)}
        aria-label={`${date}, ${formatHours(totalHours)} hours${isCrunch ? ", crunch day" : ""}${
          isHoliday ? ", holiday" : ""
        }`}
        aria-pressed={isSelected}
        className={[
          "text-left border border-[#D4CFC4] p-2 transition-colors flex flex-col justify-between",
          compactMobile ? "min-h-[72px]" : "min-h-[108px]",
          !inMonth && !compactMobile ? "bg-[#EFECE4] text-[#737373]" : "bg-[#FFFDF9]",
          isCrunch ? "bg-[#FEF2F2] border-[#B91C1C]" : "",
          isHoliday && !isCrunch ? "bg-[#F3F1EA]" : "",
          isSelected ? "ring-2 ring-[#171717] ring-inset" : "hover:bg-[#F4F0E6]",
        ]
          .filter(Boolean)
          .join(" ")}
      >
        <div className="w-full">
          <div className="flex items-center justify-between gap-1">
            <span className="font-mono text-xs font-bold">
              {compactMobile ? `${weekdayShort} ${dayNum}` : dayNum}
            </span>
            <span
              className={[
                "font-mono text-xs tabular-nums font-semibold",
                isCrunch ? "text-[#B91C1C]" : "text-[#171717]",
              ].join(" ")}
            >
              {totalHours > 0 ? `${formatHours(totalHours)}h` : "0h"}
            </span>
          </div>

          <div className="w-full h-1.5 bg-[#E6E1D6] mt-1.5">
            <div
              className={isCrunch ? "h-full bg-[#B91C1C]" : "h-full bg-[#171717]"}
              style={{ width: `${barPct}%` }}
            />
          </div>

          {(isCrunch || isHoliday) && (
            <div className="flex flex-wrap gap-1 mt-1.5">
              {isCrunch && (
                <span className="font-mono text-[10px] uppercase tracking-wider px-1 py-0.5 bg-[#B91C1C] text-white font-semibold">
                  CRUNCH
                </span>
              )}
              {isHoliday && (
                <span className="font-mono text-[10px] uppercase tracking-wider px-1 py-0.5 border border-[#737373] text-[#525252]">
                  HOLIDAY
                </span>
              )}
            </div>
          )}
        </div>

        {dueItems.length > 0 && (
          <div className="mt-2 space-y-1 w-full">
            {dueItems.map((item) => (
              <div
                key={item.id}
                className={[
                  "text-[11px] leading-tight px-1.5 py-0.5 border truncate font-medium",
                  item.movable
                    ? "border-[#171717] bg-white text-[#171717]"
                    : "border-[#92400E] bg-[#FEF3C7] text-[#78350F]",
                ].join(" ")}
                title={`${item.course}: ${item.title} (${item.effortHours}h, ${
                  item.movable ? "Movable" : "Fixed"
                })`}
              >
                <span className="font-mono text-[10px] mr-1">
                  {item.kind === "exam" ? "[EXAM]" : "[DUE]"}
                </span>
                {item.title}
              </div>
            ))}
          </div>
        )}
      </button>
    );
  };

  return (
    <section
      aria-label="Wall Planner Calendar"
      className="border-2 border-[#171717] bg-[#FFFDF9]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 border-b-2 border-[#171717] bg-[#F2EFE7]">
        <div className="flex items-center gap-2">
          <h2 className="font-mono text-sm sm:text-base font-bold uppercase tracking-wide">
            {label}
          </h2>
          {peakDate && (
            <button
              type="button"
              onClick={() => focusDate(peakDate)}
              className="font-mono text-xs px-2 py-0.5 border border-[#B91C1C] text-[#B91C1C] bg-[#FEF2F2] hover:bg-[#FEE2E2]"
            >
              Jump to Peak ({peakDate})
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onChangeMonth(shiftMonth(activeMonth, -1))}
            className="font-mono text-xs px-2.5 py-1 border border-[#171717] bg-white hover:bg-[#EFECE4]"
          >
            Prev
          </button>
          <button
            type="button"
            onClick={() => onChangeMonth(shiftMonth(activeMonth, 1))}
            className="font-mono text-xs px-2.5 py-1 border border-[#171717] bg-white hover:bg-[#EFECE4]"
          >
            Next
          </button>
        </div>
      </div>

      {/* Desktop / Tablet 7-column wall grid */}
      <div className="hidden sm:block">
        <div className="grid grid-cols-7 border-b border-[#171717] bg-[#EFECE4]">
          {WEEKDAYS.map((day) => (
            <div
              key={day}
              className="font-mono text-xs font-bold uppercase tracking-wider px-2 py-1.5 border-r last:border-r-0 border-[#D4CFC4]"
            >
              {day}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7">
          {gridDates.map((date) => renderDayCell(date, false))}
        </div>
      </div>

      {/* Mobile 360px compact wall strip */}
      <div className="sm:hidden grid grid-cols-2">
        {monthDates.map((date) => renderDayCell(date, true))}
      </div>

      <div className="px-3 py-2 border-t border-[#D4CFC4] bg-[#F2EFE7] flex flex-wrap gap-3 text-[11px] font-mono text-[#525252]">
        <span>Use arrow keys + Enter on desktop grid to inspect a day.</span>
        <span>[EXAM] / Amber = Fixed date</span>
        <span>[DUE] / White = Movable</span>
      </div>
    </section>
  );
}
