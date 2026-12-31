import { addDays, diffDays, eachDateInRange } from "./dates";
import { computeDailyWorkloads, computeScheduleMetrics, roundHours } from "./formula";
import type {
  AssessmentItem,
  ProposedMove,
  ScheduleMetrics,
  ScheduleSettings,
} from "./types";

const EPSILON = 1e-9;
export const DEFAULT_FLEX_DAYS = 7;

export interface CandidateScore {
  peakLoad: number;
  crunchDays: number;
  movesCount: number;
  totalDaysShifted: number;
  movedWeightSum: number;
}

interface SearchScore extends CandidateScore {
  /** Number of days tied at peakLoad (helps greedy escape multi-peak plateaus). */
  peakDayCount: number;
}

export interface SolverResult {
  items: AssessmentItem[];
  beforeMetrics: ScheduleMetrics;
  afterMetrics: ScheduleMetrics;
  proposedChanges: ProposedMove[];
  score: CandidateScore;
  status: "improved" | "unchanged" | "no_movable_items";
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

  // Ensure original date is included if it's inside the window and not a holiday,
  // or as a fallback so keeping the current schedule is always an option.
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

function scoreForSearch(
  originalItems: AssessmentItem[],
  candidateItems: AssessmentItem[],
  settings: ScheduleSettings
): SearchScore {
  const days = computeDailyWorkloads(candidateItems, settings);
  const { score } = scoreCandidate(originalItems, candidateItems, settings);
  let peakDayCount = 0;
  for (const day of days) {
    if (Math.abs(day.totalHours - score.peakLoad) <= EPSILON) {
      peakDayCount += 1;
    }
  }
  return { ...score, peakDayCount };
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
 * Greedy pass: repeatedly picks the single-item date change that produces
 * the best improvement (using peakDayCount to break multi-peak plateaus).
 */
function runGreedyPass(
  originalItems: AssessmentItem[],
  startItems: AssessmentItem[],
  allowedByIndex: string[][],
  settings: ScheduleSettings,
  usePeakTieBreak = true
): AssessmentItem[] {
  let current = startItems.map((item) => ({ ...item }));
  let currentSearchScore = scoreForSearch(originalItems, current, settings);
  let currentTrueScore = scoreCandidate(originalItems, current, settings).score;

  const maxSteps = Math.max(10, originalItems.length * 6);

  for (let step = 0; step < maxSteps; step++) {
    let bestNext: AssessmentItem[] | null = null;
    let bestSearchScore = currentSearchScore;
    let bestTrueScore = currentTrueScore;

    for (let i = 0; i < current.length; i++) {
      if (!current[i].movable) continue;

      for (const candidateDate of allowedByIndex[i]) {
        if (candidateDate === current[i].date) continue;

        const trial = current.map((item, idx) =>
          idx === i ? { ...item, date: candidateDate } : item
        );

        if (usePeakTieBreak) {
          const trialScore = scoreForSearch(originalItems, trial, settings);
          if (compareSearchScores(trialScore, bestSearchScore) < 0) {
            bestSearchScore = trialScore;
            bestNext = trial;
          }
        } else {
          const { score } = scoreCandidate(originalItems, trial, settings);
          if (compareScores(score, bestTrueScore) < 0) {
            bestTrueScore = score;
            bestNext = trial;
          }
        }
      }
    }

    if (!bestNext) break;
    current = bestNext;
    currentSearchScore = bestSearchScore;
    currentTrueScore = bestTrueScore;
  }

  return current;
}

/**
 * Local search pass: tries pairwise (2-item) date moves to escape plateaus
 * where moving a single item alone doesn't lower the peak load.
 */
function runLocalSearchPass(
  originalItems: AssessmentItem[],
  startItems: AssessmentItem[],
  allowedByIndex: string[][],
  settings: ScheduleSettings,
  usePeakTieBreak = true
): AssessmentItem[] {
  let current = startItems.map((item) => ({ ...item }));
  let currentSearchScore = scoreForSearch(originalItems, current, settings);
  let currentTrueScore = scoreCandidate(originalItems, current, settings).score;

  const movableIndices = current
    .map((item, idx) => (item.movable && allowedByIndex[idx].length > 1 ? idx : -1))
    .filter((idx) => idx !== -1);

  if (movableIndices.length < 2) {
    return current;
  }

  let improved = true;
  let guard = 0;

  while (improved && guard < 15) {
    improved = false;
    guard += 1;
    let bestPairTrial: AssessmentItem[] | null = null;
    let bestPairSearchScore = currentSearchScore;
    let bestPairTrueScore = currentTrueScore;

    for (let a = 0; a < movableIndices.length; a++) {
      for (let b = a + 1; b < movableIndices.length; b++) {
        const idxA = movableIndices[a];
        const idxB = movableIndices[b];

        for (const dateA of allowedByIndex[idxA]) {
          for (const dateB of allowedByIndex[idxB]) {
            if (dateA === current[idxA].date && dateB === current[idxB].date) {
              continue;
            }

            const trial = current.map((item, idx) => {
              if (idx === idxA) return { ...item, date: dateA };
              if (idx === idxB) return { ...item, date: dateB };
              return item;
            });

            if (usePeakTieBreak) {
              const trialScore = scoreForSearch(originalItems, trial, settings);
              if (compareSearchScores(trialScore, bestPairSearchScore) < 0) {
                bestPairTrial = trial;
                bestPairSearchScore = trialScore;
              }
            } else {
              const { score } = scoreCandidate(originalItems, trial, settings);
              if (compareScores(score, bestPairTrueScore) < 0) {
                bestPairTrial = trial;
                bestPairTrueScore = score;
              }
            }
          }
        }
      }
    }

    if (bestPairTrial) {
      current = runGreedyPass(
        originalItems,
        bestPairTrial,
        allowedByIndex,
        settings,
        usePeakTieBreak
      );
      currentSearchScore = scoreForSearch(originalItems, current, settings);
      currentTrueScore = scoreCandidate(originalItems, current, settings).score;
      improved = true;
    }
  }

  return current;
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
 * Main solver: greedy + local search.
 * Proposes the fewest, smallest date changes that reduce peak load and crunch days.
 */
export function solveSchedule(
  items: AssessmentItem[],
  settings: ScheduleSettings
): SolverResult {
  const t0 = performance.now();
  const originalItems = items.map((item) => ({ ...item }));
  const beforeMetrics = computeScheduleMetrics(originalItems, settings);
  const initialScore = scoreCandidate(originalItems, originalItems, settings).score;

  const hasMovable = originalItems.some((item) => item.movable);
  if (!hasMovable) {
    return {
      items: originalItems,
      beforeMetrics,
      afterMetrics: beforeMetrics,
      proposedChanges: [],
      score: initialScore,
      status: "no_movable_items",
      durationMs: roundHours(performance.now() - t0),
    };
  }

  const allowedByIndex = originalItems.map((item) =>
    getAllowedDatesForItem(item, settings)
  );

  const afterGreedy = runGreedyPass(
    originalItems,
    originalItems,
    allowedByIndex,
    settings
  );
  const afterLocal = runLocalSearchPass(
    originalItems,
    afterGreedy,
    allowedByIndex,
    settings,
    true
  );
  const afterPruneGreedy = runGreedyPass(
    originalItems,
    afterLocal,
    allowedByIndex,
    settings,
    false
  );
  const pruned = runLocalSearchPass(
    originalItems,
    afterPruneGreedy,
    allowedByIndex,
    settings,
    false
  );

  const { metrics: afterMetrics, score } = scoreCandidate(
    originalItems,
    pruned,
    settings
  );
  const proposedChanges = buildProposedMoves(originalItems, pruned);

  return {
    items: pruned,
    beforeMetrics,
    afterMetrics,
    proposedChanges,
    score,
    status: proposedChanges.length > 0 ? "improved" : "unchanged",
    durationMs: roundHours(performance.now() - t0),
  };
}

/**
 * Exhaustive reference solver used ONLY in benchmarks and tests on small cases.
 */
export function solveExhaustiveReference(
  items: AssessmentItem[],
  settings: ScheduleSettings,
  maxStates = 50_000
): SolverResult {
  const t0 = performance.now();
  const originalItems = items.map((item) => ({ ...item }));
  const beforeMetrics = computeScheduleMetrics(originalItems, settings);
  const allowedByIndex = originalItems.map((item) =>
    getAllowedDatesForItem(item, settings)
  );

  let bestItems = originalItems;
  let bestScore = scoreCandidate(originalItems, originalItems, settings).score;
  let statesVisited = 0;

  const working = originalItems.map((item) => ({ ...item }));

  function dfs(idx: number) {
    if (statesVisited >= maxStates) return;
    if (idx === working.length) {
      statesVisited += 1;
      const { score } = scoreCandidate(originalItems, working, settings);
      if (compareScores(score, bestScore) < 0) {
        bestScore = score;
        bestItems = working.map((item) => ({ ...item }));
      }
      return;
    }

    for (const date of allowedByIndex[idx]) {
      working[idx] = { ...working[idx], date };
      dfs(idx + 1);
      if (statesVisited >= maxStates) return;
    }
    working[idx] = { ...originalItems[idx] };
  }

  dfs(0);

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
    durationMs: roundHours(performance.now() - t0),
  };
}
