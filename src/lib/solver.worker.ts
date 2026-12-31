/// <reference lib="webworker" />

import {
  computeLimitComparison,
  solveSchedule,
  type LimitComparisonRow,
  type SolverProgress,
  type SolverResult,
} from "./solver";
import type { AssessmentItem, ScheduleSettings } from "./types";

export type SolverWorkerRequest = {
  type: "solve";
  items: AssessmentItem[];
  settings: ScheduleSettings;
  timeLimitMs?: number;
};

export type SolverWorkerResponse =
  | { type: "progress"; progress: SolverProgress }
  | {
      type: "result";
      result: SolverResult;
      limitComparison: LimitComparisonRow[];
    };

self.onmessage = (event: MessageEvent<SolverWorkerRequest>) => {
  const msg = event.data;
  if (msg.type !== "solve") return;

  const result = solveSchedule(msg.items, msg.settings, {
    timeLimitMs: msg.timeLimitMs ?? 5000,
    onProgress: (progress) => {
      const response: SolverWorkerResponse = { type: "progress", progress };
      self.postMessage(response);
    },
  });

  const limitComparison = computeLimitComparison(msg.items, msg.settings, 1000);

  const done: SolverWorkerResponse = {
    type: "result",
    result,
    limitComparison,
  };
  self.postMessage(done);
};
