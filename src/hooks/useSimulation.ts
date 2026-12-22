import { useEffect, useRef, useState } from "react";
import { simulateEuler, type SimParams, type SimResult } from "../engine/seir";

interface SimulationOutput {
  sim: SimResult;
  baseline: SimResult;
  computing: boolean;
}

/**
 * Runs the SEIR + H Forward Euler model inside a Web Worker so slider drags
 * never block the main UI thread. Initializes synchronously on first paint.
 */
export function useSimulation(params: SimParams): SimulationOutput {
  const [output, setOutput] = useState<SimulationOutput>(() => ({
    sim: simulateEuler(params, true),
    baseline: simulateEuler(params, false),
    computing: false,
  }));

  const workerRef = useRef<Worker | null>(null);
  const reqIdRef = useRef(0);
  const firstRunRef = useRef(true);

  useEffect(() => {
    try {
      const worker = new Worker(
        new URL("../engine/seir.worker.ts", import.meta.url),
        { type: "module" }
      );
      worker.onmessage = (event) => {
        const { requestId, sim, baseline } = event.data;
        if (requestId === reqIdRef.current) {
          setOutput({ sim, baseline, computing: false });
        }
      };
      workerRef.current = worker;
      return () => {
        worker.terminate();
        workerRef.current = null;
      };
    } catch {
      workerRef.current = null;
      return undefined;
    }
  }, []);

  useEffect(() => {
    if (firstRunRef.current) {
      firstRunRef.current = false;
      return;
    }

    const requestId = ++reqIdRef.current;
    if (workerRef.current) {
      setOutput((prev) => ({ ...prev, computing: true }));
      workerRef.current.postMessage({ requestId, params });
    } else {
      setOutput({
        sim: simulateEuler(params, true),
        baseline: simulateEuler(params, false),
        computing: false,
      });
    }
  }, [params]);

  return output;
}
