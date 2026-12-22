import {
  runMonteCarlo,
  searchInterventions,
  type MCRanges,
} from "./analysis";
import type { SimParams } from "./seir";

type WorkerReq =
  | { type: "mc"; requestId: number; params: SimParams; ranges: MCRanges; runs: number; seed: number }
  | { type: "search"; requestId: number; params: SimParams };

self.onmessage = (event: MessageEvent<WorkerReq>) => {
  const msg = event.data;
  if (msg.type === "mc") {
    const result = runMonteCarlo(msg.params, msg.ranges, msg.runs, msg.seed);
    self.postMessage({ type: "mc", requestId: msg.requestId, result });
  } else if (msg.type === "search") {
    const result = searchInterventions(msg.params);
    self.postMessage({ type: "search", requestId: msg.requestId, result });
  }
};
