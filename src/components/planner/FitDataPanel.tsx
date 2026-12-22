import { useMemo, useState } from "react";
import { FitDataChart } from "../charts/FitDataChart";
import {
  fitBetaGoldenSection,
  parseCaseCsv,
  simulateDailyNewCases,
} from "../../engine/analysis";
import type { SimParams } from "../../engine/seir";

interface Props {
  params: SimParams;
  onUseBeta: (beta: number) => void;
}

export function FitDataPanel({ params, onUseBeta }: Props) {
  const defaultSample = useMemo(() => {
    const synth = simulateDailyNewCases(params, 0.3, 45, 1.0);
    const lines = ["day,new_cases"];
    for (let d = 10; d <= 38; d += 2) {
      lines.push(`${d},${synth[d].toFixed(1)}`);
    }
    return lines.join("\n");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [rawCsv, setRawCsv] = useState(defaultSample);
  const [reporting, setReporting] = useState(1.0);
  const points = useMemo(() => parseCaseCsv(rawCsv), [rawCsv]);
  const fit = useMemo(
    () =>
      points.length >= 3
        ? fitBetaGoldenSection(points, params, Math.max(0.05, reporting))
        : null,
    [points, params, reporting]
  );

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setRawCsv(String(reader.result || ""));
    reader.readAsText(file);
  };

  return (
    <div className="border-t border-rule-strong pt-8 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-ink-soft">
            Phase 6 · Fit to real case data (day,new_cases)
          </p>
          <h3 className="mt-1 font-serif text-2xl font-semibold text-ink">
            Estimate transmission rate (&beta;) by least squares
          </h3>
        </div>
        <button
          type="button"
          onClick={() => setRawCsv(defaultSample)}
          className="no-print text-xs font-mono underline underline-offset-4 text-ink-muted hover:text-ink"
        >
          Load synthetic example
        </button>
      </div>

      {points.length > 0 && points.length < 14 && (
        <div className="border-l-4 border-[#9B7A2F] bg-[#FBF4E1] px-4 py-2.5 text-xs text-ink">
          Warning: only <strong>{points.length}</strong> data points provided. Less than 14 days of data gives an unreliable estimate of &beta;.
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5 space-y-3 no-print">
          <textarea
            aria-label="CSV daily new cases input"
            value={rawCsv}
            onChange={(e) => setRawCsv(e.target.value)}
            rows={7}
            className="w-full font-mono text-xs p-3 border border-rule-strong bg-paper text-ink"
          />
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs font-mono">
            <label className="cursor-pointer underline underline-offset-4 text-ink">
              Upload CSV file
              <input type="file" accept=".csv,text/csv" onChange={handleFile} className="sr-only" />
            </label>
            <label className="flex items-center gap-2 text-ink-muted">
              Reporting %:
              <input
                type="number"
                min={10}
                max={100}
                step={5}
                value={Math.round(reporting * 100)}
                onChange={(e) => setReporting(Math.max(0.1, Math.min(1, Number(e.target.value) / 100)))}
                className="w-16 px-1.5 py-1 border border-rule-strong bg-paper text-ink text-right"
              />
            </label>
          </div>
          <p className="text-[11px] text-ink-soft">
            Default values above are a <strong>synthetic example</strong> generated from β = 0.30 (noise-free check).
          </p>
        </div>

        <div className="lg:col-span-7 space-y-4">
          {fit ? (
            <>
              <FitDataChart points={points} fit={fit} />
              <div className="flex flex-wrap items-center justify-between gap-4 border-t border-rule pt-4">
                <div className="flex flex-wrap gap-6 font-mono text-xs">
                  <span>Fitted &beta;: <strong className="text-ink">{fit.fittedBeta.toFixed(4)}</strong></span>
                  <span>Implied R₀: <strong className="text-ink">{fit.impliedR0.toFixed(2)}</strong></span>
                  <span>RMSE: <strong className="text-ink">{fit.rmse.toFixed(2)}</strong></span>
                </div>
                <button
                  type="button"
                  onClick={() => onUseBeta(Number(fit.fittedBeta.toFixed(2)))}
                  className="no-print px-3.5 py-1.5 bg-ink text-paper text-xs font-mono uppercase tracking-wider hover:bg-signal transition-colors"
                >
                  Use fitted β
                </button>
              </div>
            </>
          ) : (
            <p className="text-sm text-ink-muted">Provide at least 3 valid `day,new_cases` rows to fit β.</p>
          )}
        </div>
      </div>
    </div>
  );
}
