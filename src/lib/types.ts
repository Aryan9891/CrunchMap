export type ItemKind = "deadline" | "exam";

export interface AssessmentItem {
  id: string;
  title: string;
  course: string;
  /** Due date or exam date in YYYY-MM-DD format. */
  date: string;
  /** Estimated effort in hours. Spread evenly across prep days. */
  effortHours: number;
  /** Relative importance (e.g. 1-5 or % weight). Used ONLY to break ties. */
  weight: number;
  /** Whether the solver is allowed to propose moving this date. */
  movable: boolean;
  /** Optional per-item prep days override; defaults to settings.defaultPrepDays. */
  prepDays?: number;
  /** Optional earliest allowed date (YYYY-MM-DD) when movable. */
  minDate?: string;
  /** Optional latest allowed date (YYYY-MM-DD) when movable. */
  maxDate?: string;
  kind: ItemKind;
}

export interface ScheduleSettings {
  /** Default number of prep days ending on the due date (default: 3). */
  defaultPrepDays: number;
  /** Daily hour threshold; strictly above this is a crunch day (default: 6). */
  crunchLimitHours: number;
  /** Blocked dates (YYYY-MM-DD) that movable items cannot land on. */
  holidays: string[];
  /** Maximum number of items the solver may move (default: 3; null = unlimited). */
  maxChanges: number | null;
}

export interface DayContribution {
  itemId: string;
  title: string;
  course: string;
  hours: number;
  dueDate: string;
  prepDays: number;
}

export interface DayWorkload {
  date: string;
  totalHours: number;
  isCrunch: boolean;
  isHoliday: boolean;
  contributions: DayContribution[];
  dueItems: AssessmentItem[];
}

export interface ScheduleMetrics {
  peakLoad: number;
  peakDate: string | null;
  crunchDays: number;
  totalHours: number;
}

export interface ProposedMove {
  itemId: string;
  title: string;
  course: string;
  fromDate: string;
  toDate: string;
  deltaDays: number;
}
