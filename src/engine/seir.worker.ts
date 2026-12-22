import { simulateEuler, type SimParams, type SimResult } from "./seir";

interface WorkerRequest {
  requestId: number;
  params: SimParams;
}

interface WorkerResponse {
  requestId: number;
  sim: SimResult;
  baseline: SimResult;
}

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const { requestId, params } = event.data;
  const sim = simulateEuler(params, true);
  const baseline = simulateEuler(params, false);
  const response: WorkerResponse = { requestId, sim, baseline };
  self.postMessage(response);
};
