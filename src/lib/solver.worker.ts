/// <reference lib="webworker" />

import { solveSchedule, type SolverProgress, type SolverResult } from "./solver";
import type { AssessmentItem, ScheduleSettings } from "./types";

export type SolverWorkerRequest = {
  type: "solve";
  items: AssessmentItem[];
  settings: ScheduleSettings;
  timeLimitMs?: number;
};

export type SolverWorkerResponse =
  | { type: "progress"; progress: SolverProgress }
  | { type: "result"; result: SolverResult };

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

  const done: SolverWorkerResponse = { type: "result", result };
  self.postMessage(done);
};
