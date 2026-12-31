import { addDays, diffDays, eachDateInRange } from "./dates";
import { computeScheduleMetrics, getPrepDaysForItem, roundHours } from "./formula";
import type {
  AssessmentItem,
  ProposedMove,
  ScheduleMetrics,
  ScheduleSettings,
} from "./types";

const EPSILON = 1e-9;
export const DEFAULT_FLEX_DAYS = 7;
export const DEFAULT_TIME_LIMIT_MS = 5000;

export interface CandidateScore {
  peakLoad: number;
  crunchDays: number;
  movesCount: number;
  totalDaysShifted: number;
  movedWeightSum: number;
}

interface SearchScore extends CandidateScore {
  peakDayCount: number;
}

export interface SolverProgress {
  phase: "greedy" | "local-search" | "cleanup";
  percent: number;
  elapsedMs: number;
}

export interface SolveOptions {
  timeLimitMs?: number;
  maxChanges?: number | null;
  onProgress?: (progress: SolverProgress) => void;
  shouldCancel?: () => boolean;
}

export interface LimitComparisonRow {
  limit: number | null;
  label: string;
  peakLoad: number;
  crunchDays: number;
  movesCount: number;
  totalDaysShifted: number;
}

export interface SolverResult {
  items: AssessmentItem[];
  beforeMetrics: ScheduleMetrics;
  afterMetrics: ScheduleMetrics;
  proposedChanges: ProposedMove[];
  score: CandidateScore;
  status: "improved" | "unchanged" | "no_movable_items";
  timedOut: boolean;
  cancelled: boolean;
  durationMs: number;
}

/**
 * Returns all valid candidate due dates for an item, respecting:
 * - fixed items (only original date)
 * - [minDate, maxDate] window (defaults to +/- DEFAULT_FLEX_DAYS if omitted)
 * - holidays (excluded for movable targets)
 */
export function getAllowedDatesForItem(
  item: AssessmentItem,
  settings: ScheduleSettings
): string[] {
  if (!item.movable) {
    return [item.date];
  }

  const holidaySet = new Set(settings.holidays);
  const start = item.minDate ?? addDays(item.date, -DEFAULT_FLEX_DAYS);
  const end = item.maxDate ?? addDays(item.date, DEFAULT_FLEX_DAYS);

  if (diffDays(start, end) < 0) {
    return [item.date];
  }

  const valid = eachDateInRange(start, end).filter((d) => !holidaySet.has(d));
  if (valid.length === 0) {
    return [item.date];
  }

  if (!valid.includes(item.date)) {
    return [item.date, ...valid];
  }
  return valid;
}

/**
 * Scores a candidate schedule relative to the original items.
 */
export function scoreCandidate(
  originalItems: AssessmentItem[],
  candidateItems: AssessmentItem[],
  settings: ScheduleSettings
): { metrics: ScheduleMetrics; score: CandidateScore } {
  const metrics = computeScheduleMetrics(candidateItems, settings);
  let movesCount = 0;
  let totalDaysShifted = 0;
  let movedWeightSum = 0;

  for (let i = 0; i < originalItems.length; i++) {
    const orig = originalItems[i];
    const curr = candidateItems[i];
    if (orig.date !== curr.date) {
      movesCount += 1;
      totalDaysShifted += Math.abs(diffDays(orig.date, curr.date));
      movedWeightSum += orig.weight;
    }
  }

  return {
    metrics,
    score: {
      peakLoad: metrics.peakLoad,
      crunchDays: metrics.crunchDays,
      movesCount,
      totalDaysShifted,
      movedWeightSum,
    },
  };
}

/**
 * Returns < 0 if score A is strictly better than score B, > 0 if worse, 0 if tied.
 * Objective order:
 * 1. Lowest peak load
 * 2. Fewest crunch days
 * 3. Fewest moves
 * 4. Fewest days shifted
 * 5. Lowest total weight of moved items (tie-breaker only)
 */
export function compareScores(a: CandidateScore, b: CandidateScore): number {
  if (Math.abs(a.peakLoad - b.peakLoad) > EPSILON) {
    return a.peakLoad - b.peakLoad;
  }
  if (a.crunchDays !== b.crunchDays) {
    return a.crunchDays - b.crunchDays;
  }
  if (a.movesCount !== b.movesCount) {
    return a.movesCount - b.movesCount;
  }
  if (a.totalDaysShifted !== b.totalDaysShifted) {
    return a.totalDaysShifted - b.totalDaysShifted;
  }
  return a.movedWeightSum - b.movedWeightSum;
}

function compareSearchScores(a: SearchScore, b: SearchScore): number {
  if (Math.abs(a.peakLoad - b.peakLoad) > EPSILON) {
    return a.peakLoad - b.peakLoad;
  }
  if (a.peakDayCount !== b.peakDayCount) {
    return a.peakDayCount - b.peakDayCount;
  }
  if (a.crunchDays !== b.crunchDays) {
    return a.crunchDays - b.crunchDays;
  }
  if (a.movesCount !== b.movesCount) {
    return a.movesCount - b.movesCount;
  }
  if (a.totalDaysShifted !== b.totalDaysShifted) {
    return a.totalDaysShifted - b.totalDaysShifted;
  }
  return a.movedWeightSum - b.movedWeightSum;
}

/**
 * Compact numeric state for fast incremental updates.
 * Instead of recomputing all items on every trial, moving one item only
 * updates the `prepDays` slots it touches in `loads`.
 */
interface IncrementalState {
  epochDate: string;
  spanDays: number;
  loads: Float64Array;
  crunchLimit: number;
  origDay: Int32Array;
  currDay: Int32Array;
  prepDays: Int32Array;
  dailyHours: Float64Array;
  weights: Float64Array;
  movable: Uint8Array;
  allowedDays: number[][];
  movesCount: number;
  totalDaysShifted: number;
  movedWeightSum: number;
}

function createIncrementalState(
  items: AssessmentItem[],
  allowedByIndex: string[][],
  settings: ScheduleSettings
): IncrementalState {
  let minDate = items[0]?.date ?? "2027-01-01";
  let maxDate = items[0]?.date ?? "2027-01-01";

  for (let i = 0; i < items.length; i++) {
    const prep = getPrepDaysForItem(items[i], settings);
    for (const d of allowedByIndex[i]) {
      const start = addDays(d, -(prep - 1));
      if (diffDays(minDate, start) < 0) minDate = start;
      if (diffDays(maxDate, d) > 0) maxDate = d;
    }
  }

  const epochDate = minDate;
  const spanDays = Math.max(1, diffDays(epochDate, maxDate) + 1);
  const loads = new Float64Array(spanDays);

  const n = items.length;
  const origDay = new Int32Array(n);
  const currDay = new Int32Array(n);
  const prepDays = new Int32Array(n);
  const dailyHours = new Float64Array(n);
  const weights = new Float64Array(n);
  const movable = new Uint8Array(n);
  const allowedDays: number[][] = new Array(n);

  for (let i = 0; i < n; i++) {
    const item = items[i];
    const prep = getPrepDaysForItem(item, settings);
    const effort = Math.max(0, Number.isFinite(item.effortHours) ? item.effortHours : 0);
    const perDay = effort / prep;
    const dayIdx = diffDays(epochDate, item.date);

    origDay[i] = dayIdx;
    currDay[i] = dayIdx;
    prepDays[i] = prep;
    dailyHours[i] = perDay;
    weights[i] = item.weight;
    movable[i] = item.movable ? 1 : 0;
    allowedDays[i] = allowedByIndex[i].map((d) => diffDays(epochDate, d));

    for (let d = dayIdx - prep + 1; d <= dayIdx; d++) {
      loads[d] += perDay;
    }
  }

  return {
    epochDate,
    spanDays,
    loads,
    crunchLimit: settings.crunchLimitHours,
    origDay,
    currDay,
    prepDays,
    dailyHours,
    weights,
    movable,
    allowedDays,
    movesCount: 0,
    totalDaysShifted: 0,
    movedWeightSum: 0,
  };
}

/**
 * Moves item `idx` to `newDay` and updates ONLY the days its old and new prep
 * windows touch, plus O(1) move/shift/weight counters.
 */
function moveItemIncremental(state: IncrementalState, idx: number, newDay: number) {
  const oldDay = state.currDay[idx];
  if (oldDay === newDay) return;

  const prep = state.prepDays[idx];
  const perDay = state.dailyHours[idx];
  const loads = state.loads;

  for (let d = oldDay - prep + 1; d <= oldDay; d++) {
    loads[d] -= perDay;
  }
  for (let d = newDay - prep + 1; d <= newDay; d++) {
    loads[d] += perDay;
  }

  const orig = state.origDay[idx];
  const wasMoved = oldDay !== orig;
  const isMoved = newDay !== orig;

  if (wasMoved) {
    state.movesCount -= 1;
    state.totalDaysShifted -= Math.abs(oldDay - orig);
    state.movedWeightSum -= state.weights[idx];
  }
  if (isMoved) {
    state.movesCount += 1;
    state.totalDaysShifted += Math.abs(newDay - orig);
    state.movedWeightSum += state.weights[idx];
  }

  state.currDay[idx] = newDay;
}

function readStateScore(state: IncrementalState): SearchScore {
  const loads = state.loads;
  const limit = state.crunchLimit;
  let peakLoad = 0;
  let crunchDays = 0;

  for (let d = 0; d < loads.length; d++) {
    const val = Math.round(loads[d] * 10_000) / 10_000;
    if (val > peakLoad + EPSILON) {
      peakLoad = val;
    }
    if (val > limit + EPSILON) {
      crunchDays += 1;
    }
  }

  let peakDayCount = 0;
  for (let d = 0; d < loads.length; d++) {
    const val = Math.round(loads[d] * 10_000) / 10_000;
    if (Math.abs(val - peakLoad) <= EPSILON) {
      peakDayCount += 1;
    }
  }

  return {
    peakLoad,
    peakDayCount,
    crunchDays,
    movesCount: state.movesCount,
    totalDaysShifted: state.totalDaysShifted,
    movedWeightSum: state.movedWeightSum,
  };
}

function itemTouchesPeakOrCrunch(
  state: IncrementalState,
  idx: number,
  peakLoad: number
): boolean {
  const day = state.currDay[idx];
  const prep = state.prepDays[idx];
  const limit = state.crunchLimit;

  for (let d = day - prep + 1; d <= day; d++) {
    const val = Math.round(state.loads[d] * 10_000) / 10_000;
    if (val > limit + EPSILON || Math.abs(val - peakLoad) <= EPSILON) {
      return true;
    }
  }
  return false;
}

/**
 * Greedy pass using incremental day-load updates.
 */
function runGreedyIncremental(
  state: IncrementalState,
  usePeakTieBreak: boolean,
  maxChanges: number | null,
  isStopped: () => boolean
): boolean {
  let currentScore = readStateScore(state);
  const maxSteps = Math.max(10, state.currDay.length * 4);
  let anyChanged = false;

  for (let step = 0; step < maxSteps; step++) {
    if (isStopped()) break;

    let bestItem = -1;
    let bestDay = -1;
    let bestScore = currentScore;

    for (let i = 0; i < state.currDay.length; i++) {
      if (!state.movable[i]) continue;
      const savedDay = state.currDay[i];

      for (const candidateDay of state.allowedDays[i]) {
        if (candidateDay === savedDay) continue;

        moveItemIncremental(state, i, candidateDay);
        if (maxChanges !== null && state.movesCount > maxChanges) {
          continue;
        }
        const trialScore = readStateScore(state);
        const better = usePeakTieBreak
          ? compareSearchScores(trialScore, bestScore) < 0
          : compareScores(trialScore, bestScore) < 0;

        if (better) {
          bestScore = trialScore;
          bestItem = i;
          bestDay = candidateDay;
        }
      }

      moveItemIncremental(state, i, savedDay);
    }

    if (bestItem === -1) break;
    moveItemIncremental(state, bestItem, bestDay);
    currentScore = bestScore;
    anyChanged = true;
  }

  return anyChanged;
}

/**
 * Pairwise local search pass: only considers pairs where at least one item
 * contributes to a peak or crunch day.
 */
function runLocalSearchIncremental(
  state: IncrementalState,
  usePeakTieBreak: boolean,
  maxChanges: number | null,
  isStopped: () => boolean
): void {
  const movableIndices: number[] = [];
  for (let i = 0; i < state.currDay.length; i++) {
    if (state.movable[i] && state.allowedDays[i].length > 1) {
      movableIndices.push(i);
    }
  }
  if (movableIndices.length < 2) return;

  let currentScore = readStateScore(state);
  let guard = 0;

  while (guard < 12) {
    if (isStopped()) break;
    guard += 1;

    const hotSet = new Set<number>();
    for (const idx of movableIndices) {
      if (itemTouchesPeakOrCrunch(state, idx, currentScore.peakLoad)) {
        hotSet.add(idx);
      }
    }

    let bestA = -1;
    let bestB = -1;
    let bestDayA = -1;
    let bestDayB = -1;
    let bestScore = currentScore;

    for (let a = 0; a < movableIndices.length; a++) {
      if (isStopped()) break;
      const idxA = movableIndices[a];
      const hotA = hotSet.has(idxA);

      for (let b = a + 1; b < movableIndices.length; b++) {
        if (isStopped()) break;
        const idxB = movableIndices[b];
        if (!hotA && !hotSet.has(idxB)) continue;

        const savedA = state.currDay[idxA];
        const savedB = state.currDay[idxB];

        for (const dateA of state.allowedDays[idxA]) {
          moveItemIncremental(state, idxA, dateA);
          for (const dateB of state.allowedDays[idxB]) {
            if (dateA === savedA && dateB === savedB) continue;

            moveItemIncremental(state, idxB, dateB);
            if (maxChanges !== null && state.movesCount > maxChanges) {
              continue;
            }
            const trialScore = readStateScore(state);
            const better = usePeakTieBreak
              ? compareSearchScores(trialScore, bestScore) < 0
              : compareScores(trialScore, bestScore) < 0;

            if (better) {
              bestScore = trialScore;
              bestA = idxA;
              bestB = idxB;
              bestDayA = dateA;
              bestDayB = dateB;
            }
          }
        }

        moveItemIncremental(state, idxA, savedA);
        moveItemIncremental(state, idxB, savedB);
      }
    }

    if (bestA === -1) break;
    moveItemIncremental(state, bestA, bestDayA);
    moveItemIncremental(state, bestB, bestDayB);
    runGreedyIncremental(state, usePeakTieBreak, maxChanges, isStopped);
    currentScore = readStateScore(state);
  }
}

/**
 * Extracts the list of proposed date changes between original and solved items.
 */
export function buildProposedMoves(
  originalItems: AssessmentItem[],
  solvedItems: AssessmentItem[]
): ProposedMove[] {
  const moves: ProposedMove[] = [];
  for (let i = 0; i < originalItems.length; i++) {
    const orig = originalItems[i];
    const next = solvedItems[i];
    if (orig.date !== next.date) {
      moves.push({
        itemId: orig.id,
        title: orig.title,
        course: orig.course,
        fromDate: orig.date,
        toDate: next.date,
        deltaDays: diffDays(orig.date, next.date),
      });
    }
  }
  return moves;
}

/**
 * Main solver: incremental greedy + pruned local search with a 5s default time limit.
 */
export function solveSchedule(
  items: AssessmentItem[],
  settings: ScheduleSettings,
  options: SolveOptions = {}
): SolverResult {
  const t0 = performance.now();
  const timeLimitMs = options.timeLimitMs ?? DEFAULT_TIME_LIMIT_MS;
  const maxChanges =
    options.maxChanges !== undefined ? options.maxChanges : settings.maxChanges;
  const originalItems = items.map((item) => ({ ...item }));
  const beforeMetrics = computeScheduleMetrics(originalItems, settings);
  const initialScore = scoreCandidate(originalItems, originalItems, settings).score;

  const hasMovable = originalItems.some((item) => item.movable);
  if (!hasMovable || (maxChanges !== null && maxChanges <= 0)) {
    return {
      items: originalItems,
      beforeMetrics,
      afterMetrics: beforeMetrics,
      proposedChanges: [],
      score: initialScore,
      status: hasMovable ? "unchanged" : "no_movable_items",
      timedOut: false,
      cancelled: false,
      durationMs: roundHours(performance.now() - t0),
    };
  }

  let timedOut = false;
  let cancelled = false;
  const isStopped = () => {
    if (cancelled || timedOut) return true;
    if (options.shouldCancel?.()) {
      cancelled = true;
      return true;
    }
    if (performance.now() - t0 >= timeLimitMs) {
      timedOut = true;
      return true;
    }
    return false;
  };

  const allowedByIndex = originalItems.map((item) =>
    getAllowedDatesForItem(item, settings)
  );
  const state = createIncrementalState(originalItems, allowedByIndex, settings);

  options.onProgress?.({ phase: "greedy", percent: 15, elapsedMs: 0 });
  runGreedyIncremental(state, true, maxChanges, isStopped);

  if (!isStopped()) {
    options.onProgress?.({
      phase: "local-search",
      percent: 45,
      elapsedMs: Math.round(performance.now() - t0),
    });
    runLocalSearchIncremental(state, true, maxChanges, isStopped);
  }

  if (!isStopped()) {
    options.onProgress?.({
      phase: "cleanup",
      percent: 80,
      elapsedMs: Math.round(performance.now() - t0),
    });
    runGreedyIncremental(state, false, maxChanges, isStopped);
    if (!isStopped()) {
      runLocalSearchIncremental(state, false, maxChanges, isStopped);
    }
  }

  options.onProgress?.({
    phase: "cleanup",
    percent: 100,
    elapsedMs: Math.round(performance.now() - t0),
  });

  const solvedItems = originalItems.map((item, idx) => ({
    ...item,
    date: addDays(state.epochDate, state.currDay[idx]),
  }));

  const { metrics: afterMetrics, score } = scoreCandidate(
    originalItems,
    solvedItems,
    settings
  );
  const proposedChanges = buildProposedMoves(originalItems, solvedItems);

  return {
    items: solvedItems,
    beforeMetrics,
    afterMetrics,
    proposedChanges,
    score,
    status: proposedChanges.length > 0 ? "improved" : "unchanged",
    timedOut,
    cancelled,
    durationMs: roundHours(performance.now() - t0),
  };
}

/**
 * Runs the real solver at 1, 3, 5, and unlimited changes so the user can
 * compare how much peak load and crunch days improve at each limit.
 */
export function computeLimitComparison(
  items: AssessmentItem[],
  settings: ScheduleSettings,
  timeLimitPerRunMs = 1000
): LimitComparisonRow[] {
  const limits: Array<{ limit: number | null; label: string }> = [
    { limit: 1, label: "1 change" },
    { limit: 3, label: "3 changes" },
    { limit: 5, label: "5 changes" },
    { limit: null, label: "Unlimited" },
  ];

  return limits.map(({ limit, label }) => {
    const res = solveSchedule(items, settings, {
      maxChanges: limit,
      timeLimitMs: timeLimitPerRunMs,
    });
    return {
      limit,
      label,
      peakLoad: res.afterMetrics.peakLoad,
      crunchDays: res.afterMetrics.crunchDays,
      movesCount: res.score.movesCount,
      totalDaysShifted: res.score.totalDaysShifted,
    };
  });
}

/**
 * Exhaustive reference solver used ONLY in benchmarks and tests on small cases.
 */
export function solveExhaustiveReference(
  items: AssessmentItem[],
  settings: ScheduleSettings,
  maxStates = 250_000,
  maxChanges: number | null = settings.maxChanges
): SolverResult {
  const t0 = performance.now();
  const originalItems = items.map((item) => ({ ...item }));
  const beforeMetrics = computeScheduleMetrics(originalItems, settings);
  const allowedByIndex = originalItems.map((item) =>
    getAllowedDatesForItem(item, settings)
  );
  const state = createIncrementalState(originalItems, allowedByIndex, settings);

  let bestDays = Int32Array.from(state.currDay);
  let bestScore: CandidateScore = readStateScore(state);
  let statesVisited = 0;

  function dfs(idx: number) {
    if (statesVisited >= maxStates) return;
    if (maxChanges !== null && state.movesCount > maxChanges) return;
    if (idx === state.currDay.length) {
      statesVisited += 1;
      const trialScore = readStateScore(state);
      if (compareScores(trialScore, bestScore) < 0) {
        bestScore = trialScore;
        bestDays = Int32Array.from(state.currDay);
      }
      return;
    }

    const saved = state.currDay[idx];
    for (const day of state.allowedDays[idx]) {
      moveItemIncremental(state, idx, day);
      dfs(idx + 1);
      if (statesVisited >= maxStates) break;
    }
    moveItemIncremental(state, idx, saved);
  }

  dfs(0);

  const bestItems = originalItems.map((item, idx) => ({
    ...item,
    date: addDays(state.epochDate, bestDays[idx]),
  }));

  const { metrics: afterMetrics } = scoreCandidate(
    originalItems,
    bestItems,
    settings
  );
  const proposedChanges = buildProposedMoves(originalItems, bestItems);

  return {
    items: bestItems,
    beforeMetrics,
    afterMetrics,
    proposedChanges,
    score: bestScore,
    status: proposedChanges.length > 0 ? "improved" : "unchanged",
    timedOut: false,
    cancelled: false,
    durationMs: roundHours(performance.now() - t0),
  };
}
