"use client";

import React, { useEffect, useState } from "react";
import { computeScheduleMetrics, formatHours } from "@/lib/formula";
import type { SolverResult } from "@/lib/solver";
import type { AssessmentItem, ScheduleSettings } from "@/lib/types";

interface FacultyPrintSheetProps {
  scheduleTitle: string;
  items: AssessmentItem[];
  settings: ScheduleSettings;
  solverResult: SolverResult | null;
}

export function FacultyPrintSheet({
  scheduleTitle,
  items,
  settings,
  solverResult,
}: FacultyPrintSheetProps) {
  const [printedDate, setPrintedDate] = useState("");
  useEffect(() => {
    setPrintedDate(new Date().toISOString().slice(0, 10));
  }, []);

  const currentMetrics = computeScheduleMetrics(items, settings);
  const before = solverResult ? solverResult.beforeMetrics : currentMetrics;
  const after = solverResult ? solverResult.afterMetrics : currentMetrics;
  const changes = solverResult ? solverResult.proposedChanges : [];

  const totalDaysShifted = changes.reduce(
    (sum, c) => sum + Math.abs(c.deltaDays),
    0
  );

  return (
    <div className="hidden print-only text-black bg-white p-2 text-xs leading-snug">
      <div className="border-b-2 border-black pb-2 mb-3 flex justify-between items-end">
        <div>
          <h1 className="text-lg font-bold uppercase tracking-wide">
            Deadline Adjustment Request — {scheduleTitle}
          </h1>
          <p className="text-[11px]">
            Prepared using CrunchMap | Formula: effort hours spread evenly over{" "}
            {settings.defaultPrepDays} prep days ending on due date (crunch limit:{" "}
            {settings.crunchLimitHours}h/day, max date changes:{" "}
            {settings.maxChanges === null ? "Unlimited" : settings.maxChanges})
          </p>
        </div>
        <div className="text-right font-mono text-[11px]">
          Date: {printedDate || "—"}
        </div>
      </div>

      {/* Before / After Summary */}
      <div className="mb-3">
        <h2 className="font-bold uppercase text-[11px] mb-1">
          1. Workload Impact Summary (Before vs. After Proposed Changes)
        </h2>
        <table className="w-full border-collapse border border-black font-mono text-[11px]">
          <thead>
            <tr className="bg-gray-100">
              <th className="border border-black px-2 py-1 text-left">Metric</th>
              <th className="border border-black px-2 py-1 text-right">Before</th>
              <th className="border border-black px-2 py-1 text-right">After</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className="border border-black px-2 py-1">Peak Daily Load</td>
              <td className="border border-black px-2 py-1 text-right">
                {formatHours(before.peakLoad)}h {before.peakDate ? `(${before.peakDate})` : ""}
              </td>
              <td className="border border-black px-2 py-1 text-right">
                {formatHours(after.peakLoad)}h {after.peakDate ? `(${after.peakDate})` : ""}
              </td>
            </tr>
            <tr>
              <td className="border border-black px-2 py-1">
                Crunch Days (&gt; {settings.crunchLimitHours}h/day)
              </td>
              <td className="border border-black px-2 py-1 text-right">
                {before.crunchDays}
              </td>
              <td className="border border-black px-2 py-1 text-right">
                {after.crunchDays}
              </td>
            </tr>
            <tr>
              <td className="border border-black px-2 py-1">
                Requested Date Changes / Total Days Shifted
              </td>
              <td className="border border-black px-2 py-1 text-right">—</td>
              <td className="border border-black px-2 py-1 text-right">
                {changes.length} moves / {totalDaysShifted} days
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* Proposed Date Changes */}
      <div className="mb-3">
        <h2 className="font-bold uppercase text-[11px] mb-1">
          2. Proposed Date Changes (Fixed Exams &amp; Holidays Unchanged)
        </h2>
        {changes.length === 0 ? (
          <p className="border border-black p-2">
            No date changes proposed. Current schedule is shown below.
          </p>
        ) : (
          <table className="w-full border-collapse border border-black text-[11px]">
            <thead>
              <tr className="bg-gray-100">
                <th className="border border-black px-2 py-1 text-left">Course</th>
                <th className="border border-black px-2 py-1 text-left">Assessment</th>
                <th className="border border-black px-2 py-1 text-left">Current Date</th>
                <th className="border border-black px-2 py-1 text-left">Proposed Date</th>
                <th className="border border-black px-2 py-1 text-right">Shift</th>
              </tr>
            </thead>
            <tbody>
              {changes.map((c) => (
                <tr key={c.itemId}>
                  <td className="border border-black px-2 py-1">{c.course}</td>
                  <td className="border border-black px-2 py-1">{c.title}</td>
                  <td className="border border-black px-2 py-1 font-mono">
                    {c.fromDate}
                  </td>
                  <td className="border border-black px-2 py-1 font-mono font-bold">
                    {c.toDate}
                  </td>
                  <td className="border border-black px-2 py-1 font-mono text-right">
                    {c.deltaDays > 0 ? `+${c.deltaDays}d` : `${c.deltaDays}d`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Full Schedule Context */}
      <div className="mb-4">
        <h2 className="font-bold uppercase text-[11px] mb-1">
          3. All Scheduled Assessments ({items.length})
        </h2>
        <table className="w-full border-collapse border border-black text-[10px]">
          <thead>
            <tr className="bg-gray-100">
              <th className="border border-black px-1.5 py-0.5 text-left">Course</th>
              <th className="border border-black px-1.5 py-0.5 text-left">Title</th>
              <th className="border border-black px-1.5 py-0.5 text-left">Date</th>
              <th className="border border-black px-1.5 py-0.5 text-right">Effort</th>
              <th className="border border-black px-1.5 py-0.5 text-left">Status</th>
            </tr>
          </thead>
          <tbody>
            {(solverResult ? solverResult.items : items)
              .slice()
              .sort((a, b) => a.date.localeCompare(b.date))
              .map((item) => (
                <tr key={item.id}>
                  <td className="border border-black px-1.5 py-0.5">{item.course}</td>
                  <td className="border border-black px-1.5 py-0.5">{item.title}</td>
                  <td className="border border-black px-1.5 py-0.5 font-mono">
                    {item.date}
                  </td>
                  <td className="border border-black px-1.5 py-0.5 font-mono text-right">
                    {item.effortHours}h
                  </td>
                  <td className="border border-black px-1.5 py-0.5">
                    {item.movable ? "Movable" : "Fixed"}
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>

      <div className="border-t border-black pt-2 flex justify-between text-[11px]">
        <span>Class Representative: ______________________</span>
        <span>Faculty Approval: ______________________</span>
      </div>
    </div>
  );
}
