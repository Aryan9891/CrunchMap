"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { CSV_TEMPLATE, parseItemsCsv } from "@/lib/csv";
import { isValidISODate } from "@/lib/dates";
import {
  computeDailyWorkloads,
  computeScheduleMetrics,
  formatHours,
} from "@/lib/formula";
import { generateIcsCalendar } from "@/lib/ics";
import {
  SAMPLE_ITEMS,
  SAMPLE_LABEL,
  SAMPLE_SETTINGS,
} from "@/lib/sampleData";
import { decodeScheduleFromHash, encodeScheduleToHash } from "@/lib/share";
import {
  computeLimitComparison,
  solveSchedule,
  type LimitComparisonRow,
  type SolverProgress,
  type SolverResult,
} from "@/lib/solver";
import type { SolverWorkerResponse } from "@/lib/solver.worker";
import type {
  AssessmentItem,
  DayWorkload,
  ItemKind,
  ScheduleSettings,
} from "@/lib/types";
import { FacultyPrintSheet } from "./FacultyPrintSheet";
import { WallCalendar } from "./WallCalendar";

function getInitialMonth(items: AssessmentItem[]): string {
  if (items.length === 0) return "2027-02";
  const sorted = items.slice().sort((a, b) => a.date.localeCompare(b.date));
  return sorted[0].date.slice(0, 7);
}

export function CrunchMapApp() {
  const [scheduleTitle, setScheduleTitle] = useState<string>(SAMPLE_LABEL);
  const [isFictionalSample, setIsFictionalSample] = useState<boolean>(true);
  const [items, setItems] = useState<AssessmentItem[]>(SAMPLE_ITEMS);
  const [settings, setSettings] = useState<ScheduleSettings>(SAMPLE_SETTINGS);

  const [activeMonth, setActiveMonth] = useState<string>(() =>
    getInitialMonth(SAMPLE_ITEMS)
  );
  const [selectedDate, setSelectedDate] = useState<string | null>("2027-02-16");

  // Solver state
  const [solverResult, setSolverResult] = useState<SolverResult | null>(null);
  const [limitComparison, setLimitComparison] = useState<LimitComparisonRow[] | null>(
    null
  );
  const [previewProposed, setPreviewProposed] = useState<boolean>(false);
  const [isSolving, setIsSolving] = useState<boolean>(false);
  const [solverProgress, setSolverProgress] = useState<SolverProgress | null>(null);
  const [solverCancelled, setSolverCancelled] = useState<boolean>(false);
  const workerRef = useRef<Worker | null>(null);

  // Sharing & modals
  const [shareNotice, setShareNotice] = useState<string | null>(null);
  const [showCsvModal, setShowCsvModal] = useState<boolean>(false);
  const [csvText, setCsvText] = useState<string>(CSV_TEMPLATE);
  const [csvErrors, setCsvErrors] = useState<string[]>([]);
  const importBtnRef = useRef<HTMLButtonElement | null>(null);
  const csvCloseBtnRef = useRef<HTMLButtonElement | null>(null);
  const wasCsvOpenRef = useRef<boolean>(false);

  // Holiday input
  const [holidayInput, setHolidayInput] = useState<string>("");

  // Add-item form state
  const [formTitle, setFormTitle] = useState("");
  const [formCourse, setFormCourse] = useState("");
  const [formDate, setFormDate] = useState("2027-02-18");
  const [formEffort, setFormEffort] = useState("6");
  const [formWeight, setFormWeight] = useState("3");
  const [formMovable, setFormMovable] = useState(true);
  const [formKind, setFormKind] = useState<ItemKind>("deadline");
  const [formPrepDays, setFormPrepDays] = useState("");
  const [formMinDate, setFormMinDate] = useState("");
  const [formMaxDate, setFormMaxDate] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  // Load shared schedule from URL hash on mount
  useEffect(() => {
    if (typeof window === "undefined") return;
    const hash = window.location.hash;
    if (!hash) return;
    const decoded = decodeScheduleFromHash(hash);
    if (decoded) {
      setScheduleTitle(decoded.title);
      setIsFictionalSample(false);
      setItems(decoded.items);
      setSettings(decoded.settings);
      setActiveMonth(getInitialMonth(decoded.items));
      setSelectedDate(decoded.items[0]?.date ?? null);
      setSolverResult(null);
      setPreviewProposed(false);
    }
  }, []);

  const displayedItems =
    previewProposed && solverResult ? solverResult.items : items;

  const metrics = useMemo(
    () => computeScheduleMetrics(displayedItems, settings),
    [displayedItems, settings]
  );

  const workloadsByDate = useMemo(() => {
    const map = new Map<string, DayWorkload>();
    // Cover the active month + padding days so grid cells always have accurate data
    const [y, m] = activeMonth.split("-").map(Number);
    const start = new Date(Date.UTC(y, m - 2, 20)).toISOString().slice(0, 10);
    const end = new Date(Date.UTC(y, m + 1, 10)).toISOString().slice(0, 10);
    const days = computeDailyWorkloads(displayedItems, settings, start, end);
    for (const d of days) {
      map.set(d.date, d);
    }
    return map;
  }, [displayedItems, settings, activeMonth]);

  const selectedDayData = selectedDate
    ? workloadsByDate.get(selectedDate) ?? null
    : null;

  const invalidateSolver = () => {
    if (workerRef.current) {
      workerRef.current.terminate();
      workerRef.current = null;
    }
    setIsSolving(false);
    setSolverProgress(null);
    setSolverCancelled(false);
    setSolverResult(null);
    setLimitComparison(null);
    setPreviewProposed(false);
  };

  useEffect(() => {
    return () => {
      workerRef.current?.terminate();
    };
  }, []);

  useEffect(() => {
    if (showCsvModal) {
      wasCsvOpenRef.current = true;
      requestAnimationFrame(() => {
        csvCloseBtnRef.current?.focus();
      });
      const onKeyDown = (e: KeyboardEvent) => {
        if (e.key === "Escape") {
          setShowCsvModal(false);
        }
      };
      window.addEventListener("keydown", onKeyDown);
      return () => window.removeEventListener("keydown", onKeyDown);
    } else if (wasCsvOpenRef.current) {
      wasCsvOpenRef.current = false;
      requestAnimationFrame(() => {
        importBtnRef.current?.focus();
      });
    }
  }, [showCsvModal]);

  const handleProposeChanges = () => {
    if (workerRef.current) {
      workerRef.current.terminate();
      workerRef.current = null;
    }
    setSolverCancelled(false);
    setSolverResult(null);
    setLimitComparison(null);
    setPreviewProposed(false);

    if (typeof Worker === "undefined") {
      const result = solveSchedule(items, settings, { timeLimitMs: 5000 });
      setSolverResult(result);
      setLimitComparison(computeLimitComparison(items, settings, 1000));
      setPreviewProposed(result.proposedChanges.length > 0);
      return;
    }

    setIsSolving(true);
    setSolverProgress({ phase: "greedy", percent: 5, elapsedMs: 0 });

    const worker = new Worker(
      new URL("../lib/solver.worker.ts", import.meta.url)
    );
    workerRef.current = worker;

    worker.onmessage = (event: MessageEvent<SolverWorkerResponse>) => {
      const msg = event.data;
      if (msg.type === "progress") {
        setSolverProgress(msg.progress);
      } else if (msg.type === "result") {
        setIsSolving(false);
        setSolverProgress(null);
        setSolverResult(msg.result);
        setLimitComparison(msg.limitComparison);
        setPreviewProposed(msg.result.proposedChanges.length > 0);
        worker.terminate();
        workerRef.current = null;
      }
    };

    worker.onerror = () => {
      worker.terminate();
      workerRef.current = null;
      setIsSolving(false);
      setSolverProgress(null);
      const fallback = solveSchedule(items, settings, { timeLimitMs: 5000 });
      setSolverResult(fallback);
      setLimitComparison(computeLimitComparison(items, settings, 1000));
      setPreviewProposed(fallback.proposedChanges.length > 0);
    };

    worker.postMessage({
      type: "solve",
      items,
      settings,
      timeLimitMs: 5000,
    });
  };

  const handleCancelSolver = () => {
    if (workerRef.current) {
      workerRef.current.terminate();
      workerRef.current = null;
    }
    setIsSolving(false);
    setSolverProgress(null);
    setSolverCancelled(true);
  };

  const handleApplyProposed = () => {
    if (!solverResult) return;
    setItems(solverResult.items);
    setSolverResult(null);
    setPreviewProposed(false);
  };

  const handleDiscardProposed = () => {
    setSolverResult(null);
    setPreviewProposed(false);
  };

  const handleLoadSample = () => {
    setScheduleTitle(SAMPLE_LABEL);
    setIsFictionalSample(true);
    setItems(SAMPLE_ITEMS);
    setSettings(SAMPLE_SETTINGS);
    setActiveMonth(getInitialMonth(SAMPLE_ITEMS));
    setSelectedDate("2027-02-16");
    invalidateSolver();
    setShareNotice(null);
    if (typeof window !== "undefined" && window.location.hash) {
      window.history.replaceState(null, "", window.location.pathname);
    }
  };

  const handleClearAll = () => {
    setScheduleTitle("My Class Schedule");
    setIsFictionalSample(false);
    setItems([]);
    invalidateSolver();
    setShareNotice(null);
  };

  const handleShareLink = async () => {
    const encoded = encodeScheduleToHash({
      v: 1,
      title: scheduleTitle,
      items,
      settings,
    });
    const url = `${window.location.origin}${window.location.pathname}#data=${encoded}`;
    window.history.replaceState(null, "", `#data=${encoded}`);
    try {
      await navigator.clipboard.writeText(url);
      setShareNotice(
        "Link copied to clipboard. Anyone with this link can read the schedule (stored in the URL itself, with no server storage)."
      );
    } catch {
      setShareNotice(
        "URL updated in your address bar. Anyone with this link can read the schedule (stored in the URL itself, with no server storage)."
      );
    }
  };

  const handleExportIcs = () => {
    const ics = generateIcsCalendar(displayedItems, scheduleTitle);
    const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "crunchmap-schedule.ics";
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleAddHoliday = (e: React.FormEvent) => {
    e.preventDefault();
    const d = holidayInput.trim();
    if (!isValidISODate(d)) return;
    if (!settings.holidays.includes(d)) {
      setSettings((prev) => ({
        ...prev,
        holidays: [...prev.holidays, d].sort(),
      }));
      invalidateSolver();
    }
    setHolidayInput("");
  };

  const handleRemoveHoliday = (d: string) => {
    setSettings((prev) => ({
      ...prev,
      holidays: prev.holidays.filter((h) => h !== d),
    }));
    invalidateSolver();
  };

  const handleAddItem = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!formTitle.trim()) {
      setFormError("Title is required.");
      return;
    }
    if (!isValidISODate(formDate)) {
      setFormError("Date must be YYYY-MM-DD.");
      return;
    }
    const effort = Number(formEffort);
    if (!Number.isFinite(effort) || effort < 0) {
      setFormError("Effort hours must be 0 or more.");
      return;
    }
    const weight = Number(formWeight);
    if (!Number.isFinite(weight) || weight <= 0) {
      setFormError("Weight must be greater than 0.");
      return;
    }
    if (formMinDate && !isValidISODate(formMinDate)) {
      setFormError("Min date must be YYYY-MM-DD.");
      return;
    }
    if (formMaxDate && !isValidISODate(formMaxDate)) {
      setFormError("Max date must be YYYY-MM-DD.");
      return;
    }

    const prepNum = formPrepDays ? Math.max(1, Math.floor(Number(formPrepDays))) : undefined;

    const newItem: AssessmentItem = {
      id: `item-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: formTitle.trim(),
      course: formCourse.trim() || "General",
      date: formDate,
      effortHours: effort,
      weight,
      movable: formMovable,
      kind: formKind,
      prepDays: prepNum,
      minDate: formMinDate || undefined,
      maxDate: formMaxDate || undefined,
    };

    setItems((prev) => [...prev, newItem]);
    setActiveMonth(formDate.slice(0, 7));
    setSelectedDate(formDate);
    setIsFictionalSample(false);
    invalidateSolver();

    setFormTitle("");
    setFormPrepDays("");
    setFormMinDate("");
    setFormMaxDate("");
  };

  const handleToggleMovable = (id: string) => {
    setItems((prev) =>
      prev.map((item) =>
        item.id === id ? { ...item, movable: !item.movable } : item
      )
    );
    invalidateSolver();
  };

  const handleDeleteItem = (id: string) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
    invalidateSolver();
  };

  const handleImportCsv = () => {
    const parsed = parseItemsCsv(csvText);
    setCsvErrors(parsed.errors);
    if (parsed.items.length > 0) {
      setItems(parsed.items);
      setIsFictionalSample(false);
      setScheduleTitle("Imported Class Schedule");
      setActiveMonth(getInitialMonth(parsed.items));
      setSelectedDate(parsed.items[0].date);
      invalidateSolver();
      if (parsed.errors.length === 0) {
        setShowCsvModal(false);
      }
    }
  };

  const handleCsvFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setCsvText(reader.result);
      }
    };
    reader.readAsText(file);
  };

  return (
    <>
      <div className="no-print min-h-screen flex flex-col">
        {/* Top Wall-Planner Header */}
        <header className="border-b-2 border-[#171717] bg-[#FFFDF9]">
          <div className="max-w-7xl mx-auto px-3 sm:px-6 py-3 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-mono text-xl font-bold tracking-tight uppercase">
                  CRUNCHMAP
                </h1>
                {isFictionalSample && (
                  <span className="font-mono text-[11px] uppercase px-1.5 py-0.5 border border-[#171717] bg-[#FEF3C7] text-[#78350F]">
                    Fictional Sample
                  </span>
                )}
              </div>
              <label htmlFor="schedule-title" className="sr-only">
                Schedule title
              </label>
              <input
                id="schedule-title"
                name="scheduleTitle"
                type="text"
                aria-label="Schedule title"
                value={scheduleTitle}
                onChange={(e) => setScheduleTitle(e.target.value)}
                className="mt-1 w-full max-w-md text-sm font-medium bg-transparent border-b border-transparent hover:border-[#D4CFC4] focus:border-[#171717] focus:outline-none py-0.5"
              />
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleLoadSample}
                className="font-mono text-xs px-2.5 py-1.5 border border-[#171717] bg-white hover:bg-[#EFECE4]"
              >
                Load Fictional Sample
              </button>
              <button
                ref={importBtnRef}
                type="button"
                onClick={() => {
                  setCsvErrors([]);
                  setShowCsvModal(true);
                }}
                className="font-mono text-xs px-2.5 py-1.5 border border-[#171717] bg-white hover:bg-[#EFECE4]"
              >
                Import CSV
              </button>
              <button
                type="button"
                onClick={handleShareLink}
                className="font-mono text-xs px-2.5 py-1.5 border border-[#171717] bg-white hover:bg-[#EFECE4]"
              >
                Share Link
              </button>
              <button
                type="button"
                onClick={handleExportIcs}
                className="font-mono text-xs px-2.5 py-1.5 border border-[#171717] bg-white hover:bg-[#EFECE4]"
              >
                Export .ics
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="font-mono text-xs px-2.5 py-1.5 border border-[#171717] bg-[#171717] text-white hover:bg-[#333333]"
              >
                Print 1-Page Faculty Request
              </button>
            </div>
          </div>

          {shareNotice && (
            <div className="border-t border-[#171717] bg-[#FEF3C7] text-[#78350F] px-3 sm:px-6 py-2 text-xs font-mono flex items-center justify-between gap-2">
              <span>{shareNotice}</span>
              <button
                type="button"
                onClick={() => setShareNotice(null)}
                className="underline font-bold shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}
        </header>

        <main className="max-w-7xl w-full mx-auto px-3 sm:px-6 py-4 space-y-4 flex-1">
          {/* Visible Formula & Controls Bar */}
          <section
            aria-label="Workload Formula and Settings"
            className="border-2 border-[#171717] bg-[#FFFDF9] p-3"
          >
            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
              <div>
                <div className="font-mono text-[11px] uppercase tracking-wider font-bold text-[#525252]">
                  Visible Workload Formula
                </div>
                <p className="text-sm mt-0.5 font-mono">
                  Daily Load = sum of (effortHours / prepDays) across each item&apos;s{" "}
                  <strong>{settings.defaultPrepDays}-day</strong> window ending on its due date.
                  Crunch Day = Daily Load &gt;{" "}
                  <strong>{settings.crunchLimitHours}h</strong>. Weight breaks ties only.
                </p>
              </div>

              <div className="flex flex-wrap items-end gap-3 shrink-0">
                <label htmlFor="default-prep-days" className="block">
                  <span className="block font-mono text-[11px] uppercase text-[#525252]">
                    Default Prep Days
                  </span>
                  <input
                    id="default-prep-days"
                    name="defaultPrepDays"
                    type="number"
                    min={1}
                    max={14}
                    value={settings.defaultPrepDays}
                    onChange={(e) => {
                      const val = Math.max(1, Math.floor(Number(e.target.value) || 1));
                      setSettings((prev) => ({ ...prev, defaultPrepDays: val }));
                      invalidateSolver();
                    }}
                    className="mt-0.5 w-24 font-mono text-sm px-2 py-1 border border-[#171717] bg-white"
                  />
                </label>

                <label htmlFor="crunch-limit-hours" className="block">
                  <span className="block font-mono text-[11px] uppercase text-[#525252]">
                    Crunch Limit (h)
                  </span>
                  <input
                    id="crunch-limit-hours"
                    name="crunchLimitHours"
                    type="number"
                    min={1}
                    max={24}
                    step={0.5}
                    value={settings.crunchLimitHours}
                    onChange={(e) => {
                      const val = Math.max(0.5, Number(e.target.value) || 1);
                      setSettings((prev) => ({ ...prev, crunchLimitHours: val }));
                      invalidateSolver();
                    }}
                    className="mt-0.5 w-24 font-mono text-sm px-2 py-1 border border-[#171717] bg-white"
                  />
                </label>

                <label htmlFor="max-date-changes" className="block">
                  <span className="block font-mono text-[11px] uppercase text-[#525252]">
                    Max Date Changes
                  </span>
                  <select
                    id="max-date-changes"
                    name="maxDateChanges"
                    aria-label="Max Date Changes"
                    value={settings.maxChanges === null ? "unlimited" : String(settings.maxChanges)}
                    onChange={(e) => {
                      const raw = e.target.value;
                      const next = raw === "unlimited" ? null : Math.max(0, Number(raw));
                      setSettings((prev) => ({ ...prev, maxChanges: next }));
                      invalidateSolver();
                    }}
                    className="mt-0.5 w-28 font-mono text-sm px-2 py-1 border border-[#171717] bg-white"
                  >
                    <option value="1">1 change</option>
                    <option value="2">2 changes</option>
                    <option value="3">3 changes</option>
                    <option value="5">5 changes</option>
                    <option value="unlimited">Unlimited</option>
                  </select>
                </label>
              </div>
            </div>

            {/* Holidays strip */}
            <div className="mt-3 pt-2.5 border-t border-[#D4CFC4] flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs font-bold uppercase">Holidays:</span>
              {settings.holidays.length === 0 ? (
                <span className="font-mono text-xs text-[#737373]">None</span>
              ) : (
                settings.holidays.map((h) => (
                  <span
                    key={h}
                    className="inline-flex items-center gap-1 font-mono text-xs px-2 py-0.5 border border-[#171717] bg-[#F2EFE7]"
                  >
                    {h}
                    <button
                      type="button"
                      onClick={() => handleRemoveHoliday(h)}
                      aria-label={`Remove holiday ${h}`}
                      className="text-[#B91C1C] font-bold hover:underline ml-1"
                    >
                      x
                    </button>
                  </span>
                ))
              )}
              <form onSubmit={handleAddHoliday} className="inline-flex items-center gap-1">
                <label htmlFor="holiday-date" className="sr-only">
                  Add holiday date
                </label>
                <input
                  id="holiday-date"
                  name="holidayDate"
                  type="date"
                  aria-label="Add holiday date"
                  value={holidayInput}
                  onChange={(e) => setHolidayInput(e.target.value)}
                  className="font-mono text-xs px-1.5 py-0.5 border border-[#171717] bg-white"
                />
                <button
                  type="submit"
                  className="font-mono text-xs px-2 py-0.5 border border-[#171717] bg-white hover:bg-[#EFECE4]"
                >
                  + Holiday
                </button>
              </form>
            </div>
          </section>

          {/* Metrics Strip */}
          <section
            aria-label="Schedule Metrics"
            className="grid grid-cols-2 sm:grid-cols-4 gap-2"
          >
            <div className="border-2 border-[#171717] bg-[#FFFDF9] p-2.5">
              <div className="font-mono text-[11px] uppercase text-[#525252]">
                Peak Daily Load
              </div>
              <div
                className={[
                  "font-mono text-xl font-bold tabular-nums mt-0.5",
                  metrics.peakLoad > settings.crunchLimitHours
                    ? "text-[#B91C1C]"
                    : "text-[#15803D]",
                ].join(" ")}
              >
                {formatHours(metrics.peakLoad)}h
              </div>
              <div className="font-mono text-[11px] text-[#525252]">
                {metrics.peakDate ?? "—"}
              </div>
            </div>

            <div className="border-2 border-[#171717] bg-[#FFFDF9] p-2.5">
              <div className="font-mono text-[11px] uppercase text-[#525252]">
                Crunch Days
              </div>
              <div
                className={[
                  "font-mono text-xl font-bold tabular-nums mt-0.5",
                  metrics.crunchDays > 0 ? "text-[#B91C1C]" : "text-[#15803D]",
                ].join(" ")}
              >
                {metrics.crunchDays}
              </div>
              <div className="font-mono text-[11px] text-[#525252]">
                Above {settings.crunchLimitHours}h/day
              </div>
            </div>

            <div className="border-2 border-[#171717] bg-[#FFFDF9] p-2.5">
              <div className="font-mono text-[11px] uppercase text-[#525252]">
                Assessments
              </div>
              <div className="font-mono text-xl font-bold tabular-nums mt-0.5">
                {items.length}
              </div>
              <div className="font-mono text-[11px] text-[#525252]">
                {items.filter((i) => i.movable).length} movable /{" "}
                {items.filter((i) => !i.movable).length} fixed
              </div>
            </div>

            <div className="border-2 border-[#171717] bg-[#FFFDF9] p-2.5 flex flex-col justify-between">
              <div className="font-mono text-[11px] uppercase text-[#525252]">
                Solver (5s max)
              </div>
              {isSolving ? (
                <div className="mt-1 space-y-1.5">
                  <div className="font-mono text-[11px] text-[#171717]">
                    Searching ({solverProgress?.phase ?? "greedy"}):{" "}
                    {solverProgress?.percent ?? 0}%
                  </div>
                  <button
                    type="button"
                    onClick={handleCancelSolver}
                    className="w-full font-mono text-xs font-bold uppercase px-2.5 py-1.5 border-2 border-[#B91C1C] bg-[#FEF2F2] text-[#B91C1C] hover:bg-[#FEE2E2]"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={handleProposeChanges}
                  disabled={items.length === 0}
                  className="mt-1 w-full font-mono text-xs font-bold uppercase px-2.5 py-2 border-2 border-[#171717] bg-[#171717] text-white hover:bg-[#333333] disabled:opacity-40"
                >
                  Propose Changes
                </button>
              )}
            </div>
          </section>

          {solverCancelled && !isSolving && !solverResult && (
            <div className="border-2 border-[#171717] bg-[#FEF3C7] text-[#78350F] px-3 py-2 font-mono text-xs flex items-center justify-between">
              <span>Solver cancelled. Original schedule kept.</span>
              <button
                type="button"
                onClick={() => setSolverCancelled(false)}
                className="underline font-bold"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Proposed Changes Panel (when solver has run) */}
          {solverResult && (
            <section
              aria-label="Proposed Changes"
              className="border-2 border-[#171717] bg-[#FFFDF9] p-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D4CFC4] pb-2">
                <div>
                  <h2 className="font-mono text-sm font-bold uppercase">
                    {solverResult.timedOut
                      ? "Best Plan Found So Far (5s limit reached — a person decides)"
                      : "Proposed Changes (A person decides: apply or discard)"}
                  </h2>
                  <p className="font-mono text-xs text-[#525252] mt-0.5">
                    Peak: {formatHours(solverResult.beforeMetrics.peakLoad)}h -&gt;{" "}
                    <strong>{formatHours(solverResult.afterMetrics.peakLoad)}h</strong> | Crunch Days:{" "}
                    {solverResult.beforeMetrics.crunchDays} -&gt;{" "}
                    <strong>{solverResult.afterMetrics.crunchDays}</strong> |{" "}
                    {solverResult.proposedChanges.length} moves (
                    {solverResult.durationMs} ms)
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  {solverResult.proposedChanges.length > 0 && (
                    <>
                      <button
                        type="button"
                        onClick={() => setPreviewProposed((p) => !p)}
                        className="font-mono text-xs px-2.5 py-1 border border-[#171717] bg-white hover:bg-[#EFECE4]"
                      >
                        {previewProposed ? "Show Original" : "Preview Proposed"}
                      </button>
                      <button
                        type="button"
                        onClick={handleApplyProposed}
                        className="font-mono text-xs px-2.5 py-1 border border-[#15803D] bg-[#15803D] text-white hover:bg-[#166534]"
                      >
                        Apply Proposed Changes
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={handleDiscardProposed}
                    className="font-mono text-xs px-2.5 py-1 border border-[#171717] bg-white hover:bg-[#EFECE4]"
                  >
                    Discard
                  </button>
                </div>
              </div>

              {solverResult.proposedChanges.length === 0 ? (
                <p className="font-mono text-xs mt-2 text-[#525252]">
                  {solverResult.status === "no_movable_items"
                    ? "No movable items exist in this schedule."
                    : "No valid date move reduces peak load or crunch days under the current windows and holidays."}
                </p>
              ) : (
                <ul className="mt-2 space-y-1.5 font-mono text-xs">
                  {solverResult.proposedChanges.map((m) => (
                    <li
                      key={m.itemId}
                      className="flex flex-wrap items-center justify-between gap-2 border border-[#D4CFC4] bg-[#F7F5F0] px-2.5 py-1.5"
                    >
                      <span>
                        <strong>{m.course}</strong> — {m.title}
                      </span>
                      <span>
                        {m.fromDate} -&gt; <strong>{m.toDate}</strong> (
                        {m.deltaDays > 0 ? `+${m.deltaDays}d` : `${m.deltaDays}d`})
                      </span>
                    </li>
                  ))}
                </ul>
              )}

              {limitComparison && limitComparison.length > 0 && (
                <div className="mt-3 pt-2.5 border-t border-[#D4CFC4]">
                  <div className="font-mono text-[11px] uppercase text-[#525252] mb-1.5">
                    Tradeoff Comparison (real solver runs at 1, 3, 5, and unlimited changes)
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {limitComparison.map((row) => {
                      const isCurrent = row.limit === settings.maxChanges;
                      return (
                        <div
                          key={row.label}
                          className={[
                            "border p-2 font-mono text-xs",
                            isCurrent
                              ? "border-2 border-[#171717] bg-[#F2EFE7]"
                              : "border-[#D4CFC4] bg-white",
                          ].join(" ")}
                        >
                          <div className="font-bold uppercase">
                            {row.label} {isCurrent ? "(Active)" : ""}
                          </div>
                          <div className="mt-1">
                            Peak: <strong>{formatHours(row.peakLoad)}h</strong>
                          </div>
                          <div>
                            Crunch: <strong>{row.crunchDays}d</strong>
                          </div>
                          <div className="text-[11px] text-[#525252]">
                            {row.movesCount} moves / {row.totalDaysShifted}d shifted
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </section>
          )}

          {/* Main Grid: Wall Calendar + Day Breakdown */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
            <div className="lg:col-span-2">
              <WallCalendar
                activeMonth={activeMonth}
                onChangeMonth={setActiveMonth}
                workloadsByDate={workloadsByDate}
                crunchLimitHours={settings.crunchLimitHours}
                selectedDate={selectedDate}
                onSelectDate={setSelectedDate}
                peakDate={metrics.peakDate}
              />
            </div>

            {/* Day Formula Breakdown */}
            <aside
              aria-label="Selected Day Breakdown"
              className="border-2 border-[#171717] bg-[#FFFDF9] p-3"
            >
              <h2 className="font-mono text-sm font-bold uppercase border-b border-[#171717] pb-2">
                Day Breakdown: {selectedDate ?? "None"}
              </h2>

              {!selectedDayData ? (
                <p className="font-mono text-xs text-[#525252] mt-3">
                  Select any day on the wall planner to inspect its formula math.
                </p>
              ) : (
                <div className="mt-3 space-y-3">
                  <div className="flex items-center justify-between font-mono text-sm">
                    <span>Total Load:</span>
                    <span
                      className={[
                        "font-bold tabular-nums",
                        selectedDayData.isCrunch
                          ? "text-[#B91C1C]"
                          : "text-[#171717]",
                      ].join(" ")}
                    >
                      {formatHours(selectedDayData.totalHours)}h / {settings.crunchLimitHours}h limit
                    </span>
                  </div>

                  {selectedDayData.isHoliday && (
                    <div className="font-mono text-xs px-2 py-1 border border-[#737373] bg-[#F2EFE7]">
                      Marked as Holiday (movable deadlines cannot land here).
                    </div>
                  )}

                  {selectedDayData.contributions.length === 0 ? (
                    <p className="font-mono text-xs text-[#525252]">
                      No active prep windows on this date.
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      <div className="font-mono text-[11px] uppercase text-[#525252]">
                        Active Prep Contributions
                      </div>
                      {selectedDayData.contributions.map((c) => (
                        <div
                          key={c.itemId}
                          className="border border-[#D4CFC4] bg-[#F7F5F0] p-2 font-mono text-xs"
                        >
                          <div className="font-bold">
                            {c.course}: {c.title}
                          </div>
                          <div className="text-[#525252] mt-0.5">
                            Due {c.dueDate} ({c.prepDays}d prep) -&gt;{" "}
                            <strong>{formatHours(c.hours)}h</strong> today
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </aside>
          </div>

          {/* Add Item + Manage Items */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
            <section
              aria-label="Add Assessment"
              className="border-2 border-[#171717] bg-[#FFFDF9] p-3"
            >
              <h2 className="font-mono text-sm font-bold uppercase border-b border-[#171717] pb-2">
                Add Deadline or Exam
              </h2>
              <form onSubmit={handleAddItem} className="mt-3 space-y-2.5 text-xs">
                <div>
                  <label htmlFor="item-title" className="block font-mono uppercase text-[11px]">
                    Title *
                    <input
                      id="item-title"
                      name="itemTitle"
                      type="text"
                      value={formTitle}
                      onChange={(e) => setFormTitle(e.target.value)}
                      placeholder="e.g. Compiler Lab 3"
                      className="mt-0.5 w-full px-2 py-1.5 border border-[#171717] bg-white font-sans"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <label htmlFor="item-course" className="block font-mono uppercase text-[11px]">
                    Course
                    <input
                      id="item-course"
                      name="itemCourse"
                      type="text"
                      value={formCourse}
                      onChange={(e) => setFormCourse(e.target.value)}
                      placeholder="e.g. CS306"
                      className="mt-0.5 w-full px-2 py-1.5 border border-[#171717] bg-white font-sans"
                    />
                  </label>

                  <label htmlFor="item-date" className="block font-mono uppercase text-[11px]">
                    Due / Exam Date *
                    <input
                      id="item-date"
                      name="itemDate"
                      type="date"
                      value={formDate}
                      onChange={(e) => setFormDate(e.target.value)}
                      className="mt-0.5 w-full px-2 py-1.5 border border-[#171717] bg-white font-mono"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <label htmlFor="item-effort" className="block font-mono uppercase text-[11px]">
                    Effort (h) *
                    <input
                      id="item-effort"
                      name="itemEffort"
                      type="number"
                      min={0}
                      step={0.5}
                      value={formEffort}
                      onChange={(e) => setFormEffort(e.target.value)}
                      className="mt-0.5 w-full px-2 py-1.5 border border-[#171717] bg-white font-mono"
                    />
                  </label>

                  <label htmlFor="item-weight" className="block font-mono uppercase text-[11px]">
                    Weight (tie)
                    <input
                      id="item-weight"
                      name="itemWeight"
                      type="number"
                      min={1}
                      max={100}
                      value={formWeight}
                      onChange={(e) => setFormWeight(e.target.value)}
                      className="mt-0.5 w-full px-2 py-1.5 border border-[#171717] bg-white font-mono"
                    />
                  </label>

                  <label htmlFor="item-kind" className="block font-mono uppercase text-[11px]">
                    Kind
                    <select
                      id="item-kind"
                      name="itemKind"
                      value={formKind}
                      onChange={(e) => setFormKind(e.target.value as ItemKind)}
                      className="mt-0.5 w-full px-2 py-1.5 border border-[#171717] bg-white font-mono"
                    >
                      <option value="deadline">Deadline</option>
                      <option value="exam">Exam</option>
                    </select>
                  </label>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <label htmlFor="item-prep-days" className="block font-mono uppercase text-[11px]">
                    Prep Days
                    <input
                      id="item-prep-days"
                      name="itemPrepDays"
                      type="number"
                      min={1}
                      max={14}
                      placeholder={String(settings.defaultPrepDays)}
                      value={formPrepDays}
                      onChange={(e) => setFormPrepDays(e.target.value)}
                      className="mt-0.5 w-full px-2 py-1.5 border border-[#171717] bg-white font-mono"
                    />
                  </label>

                  <label htmlFor="item-min-date" className="block font-mono uppercase text-[11px]">
                    Min Date
                    <input
                      id="item-min-date"
                      name="itemMinDate"
                      type="date"
                      value={formMinDate}
                      onChange={(e) => setFormMinDate(e.target.value)}
                      className="mt-0.5 w-full px-1.5 py-1.5 border border-[#171717] bg-white font-mono"
                    />
                  </label>

                  <label htmlFor="item-max-date" className="block font-mono uppercase text-[11px]">
                    Max Date
                    <input
                      id="item-max-date"
                      name="itemMaxDate"
                      type="date"
                      value={formMaxDate}
                      onChange={(e) => setFormMaxDate(e.target.value)}
                      className="mt-0.5 w-full px-1.5 py-1.5 border border-[#171717] bg-white font-mono"
                    />
                  </label>
                </div>

                <label htmlFor="item-movable" className="flex items-center gap-2 font-mono text-xs pt-1">
                  <input
                    id="item-movable"
                    name="itemMovable"
                    type="checkbox"
                    checked={formMovable}
                    onChange={(e) => setFormMovable(e.target.checked)}
                    className="w-4 h-4 accent-[#171717]"
                  />
                  Movable (uncheck for fixed exams/deadlines)
                </label>

                {formError && (
                  <p className="font-mono text-xs text-[#B91C1C]">{formError}</p>
                )}

                <button
                  type="submit"
                  className="w-full font-mono text-xs font-bold uppercase px-3 py-2 border-2 border-[#171717] bg-[#171717] text-white hover:bg-[#333333]"
                >
                  Add to Schedule
                </button>
              </form>
            </section>

            {/* Items Table */}
            <section
              aria-label="Scheduled Items"
              className="lg:col-span-2 border-2 border-[#171717] bg-[#FFFDF9] p-3"
            >
              <div className="flex items-center justify-between border-b border-[#171717] pb-2">
                <h2 className="font-mono text-sm font-bold uppercase">
                  Assessments ({displayedItems.length})
                </h2>
                <button
                  type="button"
                  onClick={handleClearAll}
                  className="font-mono text-xs px-2 py-0.5 border border-[#B91C1C] text-[#B91C1C] hover:bg-[#FEF2F2]"
                >
                  Clear All
                </button>
              </div>

              {displayedItems.length === 0 ? (
                <p className="font-mono text-xs text-[#525252] mt-3">
                  No assessments yet. Add one on the left, import CSV, or load the fictional sample.
                </p>
              ) : (
                <div className="mt-2 overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-[#171717] font-mono uppercase text-[11px]">
                        <th className="py-1.5 pr-2">Course / Title</th>
                        <th className="py-1.5 px-2">Date</th>
                        <th className="py-1.5 px-2 text-right">Effort</th>
                        <th className="py-1.5 px-2 text-right">Wt</th>
                        <th className="py-1.5 px-2">Status</th>
                        <th className="py-1.5 pl-2 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {displayedItems
                        .slice()
                        .sort((a, b) => a.date.localeCompare(b.date))
                        .map((item) => (
                          <tr
                            key={item.id}
                            className="border-b border-[#D4CFC4] last:border-b-0"
                          >
                            <td className="py-1.5 pr-2">
                              <div className="font-bold">{item.title}</div>
                              <div className="text-[11px] text-[#525252]">
                                {item.course} ({item.kind})
                              </div>
                            </td>
                            <td className="py-1.5 px-2 font-mono whitespace-nowrap">
                              {item.date}
                            </td>
                            <td className="py-1.5 px-2 font-mono text-right whitespace-nowrap">
                              {item.effortHours}h
                            </td>
                            <td className="py-1.5 px-2 font-mono text-right">
                              {item.weight}
                            </td>
                            <td className="py-1.5 px-2">
                              <button
                                type="button"
                                onClick={() => handleToggleMovable(item.id)}
                                className={[
                                  "font-mono text-[11px] px-1.5 py-0.5 border",
                                  item.movable
                                    ? "border-[#171717] bg-white"
                                    : "border-[#92400E] bg-[#FEF3C7] text-[#78350F]",
                                ].join(" ")}
                              >
                                {item.movable ? "Movable" : "Fixed"}
                              </button>
                            </td>
                            <td className="py-1.5 pl-2 text-right">
                              <button
                                type="button"
                                onClick={() => handleDeleteItem(item.id)}
                                className="font-mono text-[11px] text-[#B91C1C] hover:underline"
                              >
                                Delete
                              </button>
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        </main>

        {/* CSV Import Modal */}
        {showCsvModal && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Import CSV"
            className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-3"
          >
            <div className="w-full max-w-2xl border-2 border-[#171717] bg-[#FFFDF9] p-4 space-y-3">
              <div className="flex items-center justify-between border-b border-[#171717] pb-2">
                <h2 className="font-mono text-sm font-bold uppercase">
                  Import Schedule from CSV
                </h2>
                <button
                  ref={csvCloseBtnRef}
                  type="button"
                  onClick={() => setShowCsvModal(false)}
                  className="font-mono text-xs px-2 py-0.5 border border-[#171717]"
                >
                  Close
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
                <label htmlFor="csv-file" className="sr-only">
                  Upload CSV file
                </label>
                <input
                  id="csv-file"
                  name="csvFile"
                  type="file"
                  accept=".csv,text/csv"
                  onChange={handleCsvFileUpload}
                />
                <button
                  type="button"
                  onClick={() => {
                    setCsvText(CSV_TEMPLATE);
                    setCsvErrors([]);
                  }}
                  className="px-2 py-1 border border-[#171717] bg-white hover:bg-[#EFECE4]"
                >
                  Reset to Template
                </button>
              </div>

              <label htmlFor="csv-text" className="sr-only">
                CSV content
              </label>
              <textarea
                id="csv-text"
                name="csvText"
                rows={7}
                value={csvText}
                onChange={(e) => setCsvText(e.target.value)}
                aria-label="CSV content"
                className="w-full font-mono text-xs p-2 border border-[#171717] bg-white"
              />

              {csvErrors.length > 0 && (
                <ul className="font-mono text-xs text-[#B91C1C] space-y-0.5">
                  {csvErrors.map((err, idx) => (
                    <li key={idx}>{err}</li>
                  ))}
                </ul>
              )}

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowCsvModal(false)}
                  className="font-mono text-xs px-3 py-1.5 border border-[#171717] bg-white"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleImportCsv}
                  className="font-mono text-xs font-bold px-3 py-1.5 border border-[#171717] bg-[#171717] text-white"
                >
                  Import Rows
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Print-Only 1-Page Faculty Request */}
      <FacultyPrintSheet
        scheduleTitle={scheduleTitle}
        items={items}
        settings={settings}
        solverResult={solverResult}
      />
    </>
  );
}
