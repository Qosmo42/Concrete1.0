import { useEffect, useRef, useState } from "react";
import { MonteCarloBandChart, PeakHistogramChart } from "../charts/MonteCarloCharts";
import {
  DEFAULT_MC_RANGES,
  runMonteCarlo,
  type MCRanges,
  type MCResult,
} from "../../engine/analysis";
import type { SimParams } from "../../engine/seir";

interface Props {
  params: SimParams;
}

export function UncertaintyPanel({ params }: Props) {
  const [ranges, setRanges] = useState<MCRanges>(DEFAULT_MC_RANGES);
  const [seed, setSeed] = useState(202604);
  const [result, setResult] = useState<MCResult | null>(null);
  const [running, setRunning] = useState(false);
  const workerRef = useRef<Worker | null>(null);
  const reqRef = useRef(0);

  useEffect(() => {
    try {
      const w = new Worker(
        new URL("../../engine/analysis.worker.ts", import.meta.url),
        { type: "module" }
      );
      w.onmessage = (e) => {
        if (e.data.type === "mc" && e.data.requestId === reqRef.current) {
          setResult(e.data.result);
          setRunning(false);
        }
      };
      workerRef.current = w;
      return () => {
        w.terminate();
        workerRef.current = null;
      };
    } catch {
      return undefined;
    }
  }, []);

  const triggerRun = (nextSeed = seed) => {
    const id = ++reqRef.current;
    setRunning(true);
    if (workerRef.current) {
      workerRef.current.postMessage({
        type: "mc",
        requestId: id,
        params,
        ranges,
        runs: 300,
        seed: nextSeed,
      });
    } else {
      setResult(runMonteCarlo(params, ranges, 300, nextSeed));
      setRunning(false);
    }
  };

  useEffect(() => {
    triggerRun(seed);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.N, params.beds, params.intDay, params.intEff]);

  const setNum = (key: keyof MCRanges, val: number) => {
    setRanges((prev) => ({ ...prev, [key]: val }));
  };

  return (
    <div className="border-t border-rule-strong pt-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-ink-soft">
            Phase 3 · Uncertainty band (illustrative parameter ranges)
          </p>
          <h3 className="mt-1 font-serif text-2xl font-semibold text-ink">
            {result
              ? `90% of runs need between ${Math.round(result.peakP10)} and ${Math.round(result.peakP90)} beds; ${result.pctExceedLimit.toFixed(0)}% exceed the limit.`
              : "Running 300 Monte Carlo simulations…"}
          </h3>
        </div>
        <button
          type="button"
          onClick={() => {
            const s = seed + 1;
            setSeed(s);
            triggerRun(s);
          }}
          disabled={running}
          className="no-print px-4 py-2 bg-ink text-paper text-xs font-mono uppercase tracking-wider hover:bg-signal transition-colors disabled:opacity-50 shrink-0"
        >
          {running ? "Running…" : "Re-run 300"}
        </button>
      </div>

      {/* Editable illustrative ranges */}
      <div className="no-print grid grid-cols-2 sm:grid-cols-5 gap-3 bg-paper-warm border border-rule p-4 text-xs font-mono">
        {([
          ["β", "betaMin", "betaMax", 0.01],
          ["Incub (d)", "incMin", "incMax", 0.1],
          ["Infect (d)", "infMin", "infMax", 0.5],
          ["Bed %", "hospMin", "hospMax", 0.5],
          ["Stay (d)", "losMin", "losMax", 0.5],
        ] as Array<[string, keyof MCRanges, keyof MCRanges, number]>).map(
          ([lbl, kMin, kMax, step]) => (
            <div key={lbl} className="space-y-1">
              <span className="text-[10.5px] uppercase text-ink-soft block">{lbl}</span>
              <div className="flex items-center gap-1">
                <input
                  type="number"
                  step={step}
                  aria-label={`${lbl} min`}
                  value={ranges[kMin]}
                  onChange={(e) => setNum(kMin, Number(e.target.value) || 0)}
                  className="w-full px-1.5 py-1 border border-rule-strong bg-paper text-ink"
                />
                <span>–</span>
                <input
                  type="number"
                  step={step}
                  aria-label={`${lbl} max`}
                  value={ranges[kMax]}
                  onChange={(e) => setNum(kMax, Number(e.target.value) || 0)}
                  className="w-full px-1.5 py-1 border border-rule-strong bg-paper text-ink"
                />
              </div>
            </div>
          )
        )}
      </div>

      {result && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-7">
            <MonteCarloBandChart mc={result} bedLimit={params.beds} />
          </div>
          <div className="lg:col-span-5">
            <p className="font-mono text-[11px] uppercase tracking-wider text-ink-soft mb-2">
              Distribution of peak beds (seed {result.seed})
            </p>
            <PeakHistogramChart mc={result} bedLimit={params.beds} />
          </div>
        </div>
      )}
    </div>
  );
}
