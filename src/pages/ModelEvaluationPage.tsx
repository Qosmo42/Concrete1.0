import { useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertTriangle, CheckSquare, Download, Square, Trash2 } from 'lucide-react';
import {
  AppPage,
  GestureClassConfig,
  LiveTrialRecord,
  ModelAlgorithm,
  TrainingRunArtifact,
} from '../types/caregesture';
import { exportEvaluationToCSV, triggerDownload } from '../utils/storage';

interface ModelEvaluationPageProps {
  trainingRun: TrainingRunArtifact | null;
  activeAlgorithm: ModelAlgorithm | null;
  gestures: GestureClassConfig[];
  trials: LiveTrialRecord[];
  onClearTrials: () => void;
  onNavigate: (page: AppPage) => void;
}

const RELIABILITY_SCENARIOS = [
  'New unseen participant (participant-grouped test)',
  'Limited hand motion / gentle pose variation',
  'No-hand input (must show No Hand Detected, reset buffer)',
  'Poor lighting condition warning',
  'Different camera angles (front, left, right, elevated)',
  'Different hand distances (wrist-to-MCP9 scale invariance)',
  'Left and right hands (consistent x-axis mirroring)',
  'Camera unavailable fallback to manual buttons',
  'Camera permission denied message',
  'Missing model warning banner',
  'Corrupt / invalid CSV validation error',
  'Release rule & pending duplicate suppression',
  'Speech output failure isolation (never blocks request)',
];

export function ModelEvaluationPage({
  trainingRun,
  activeAlgorithm,
  gestures,
  trials,
  onClearTrials,
  onNavigate,
}: ModelEvaluationPageProps) {
  const [selectedAlgo, setSelectedAlgo] = useState<ModelAlgorithm | null>(
    activeAlgorithm ?? trainingRun?.bestAlgorithm ?? null
  );
  const [checkedScenarios, setCheckedScenarios] = useState<Set<string>>(new Set());

  const toggleScenario = (name: string) => {
    setCheckedScenarios((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };

  if (!trainingRun || trainingRun.results.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-4">
        <h2 className="text-[18px] font-semibold text-slate-900">
          Model Evaluation Pending
        </h2>
        <p className="text-[14px] text-slate-500 max-w-md mx-auto">
          Insufficient real data or no completed training run yet. Collect consented landmark samples and train KNN, RBF SVM, and Random Forest to inspect real evaluation metrics.
        </p>
        <div className="flex items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => onNavigate('training')}
            className="px-5 py-2.5 rounded-lg bg-[#0D7A75] text-white text-sm font-medium cursor-pointer"
          >
            Go to Model Training
          </button>
          <button
            type="button"
            onClick={() => onNavigate('dataset')}
            className="px-5 py-2.5 rounded-lg border border-slate-200 text-slate-700 text-sm font-medium cursor-pointer"
          >
            Collect Dataset
          </button>
        </div>
      </div>
    );
  }

  const currentAlgo =
    selectedAlgo && trainingRun.results.some((r) => r.algorithm === selectedAlgo)
      ? selectedAlgo
      : trainingRun.bestAlgorithm;

  const model = trainingRun.results.find((r) => r.algorithm === currentAlgo) ?? trainingRun.results[0];
  const m = model.metrics;
  const labelFor = (id: string) => gestures.find((g) => g.id === id)?.label ?? id;

  const comparisonData = trainingRun.results.map((r) => ({
    model:
      r.algorithm === 'random_forest'
        ? 'Random Forest'
        : r.algorithm === 'dummy_baseline'
          ? 'Dummy'
          : r.algorithm.toUpperCase(),
    Accuracy: Number((r.metrics.accuracy * 100).toFixed(1)),
    Precision: Number((r.metrics.macroPrecision * 100).toFixed(1)),
    Recall: Number((r.metrics.macroRecall * 100).toFixed(1)),
    'Macro F1': Number((r.metrics.macroF1 * 100).toFixed(1)),
  }));

  const maxCell = Math.max(1, ...m.confusionMatrix.flatMap((row) => row));

  // Live Request-Level Trial Metrics
  const correctTrials = trials.filter((t) => t.outcome === 'correct').length;
  const missedTrials = trials.filter((t) => t.outcome === 'missed').length;
  const falseAlertTrials = trials.filter((t) => t.outcome === 'false_alert').length;
  const wrongTrials = trials.filter((t) => t.outcome === 'wrong_request').length;
  const duplicateTrials = trials.filter((t) => t.outcome === 'duplicate').length;
  const latencySamples = trials.filter((t) => t.latencyMs !== null).map((t) => t.latencyMs as number);
  const avgTrialLatencyMs = latencySamples.length
    ? Math.round(latencySamples.reduce((a, b) => a + b, 0) / latencySamples.length)
    : null;

  return (
    <div className="space-y-6">
      {trainingRun.containsSyntheticData && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-start gap-3 text-[13px] text-amber-900">
          <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
          <span>
            This evaluation was computed on <strong>synthetic smoke-test data</strong> for pipeline verification. Do not present these figures as real participant evaluation metrics.
          </span>
        </div>
      )}

      {/* Header Controls + Downloadable Reports */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg overflow-x-auto">
          {trainingRun.results.map((r) => {
            const active = r.algorithm === model.algorithm;
            const shortName =
              r.algorithm === 'random_forest'
                ? 'Random Forest'
                : r.algorithm === 'dummy_baseline'
                  ? 'Dummy Baseline'
                  : r.algorithm.toUpperCase();
            return (
              <button
                key={r.algorithm}
                type="button"
                onClick={() => setSelectedAlgo(r.algorithm)}
                className={`px-3 py-1.5 rounded-md text-[12.5px] font-medium whitespace-nowrap cursor-pointer ${
                  active ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {shortName}
                {r.algorithm === trainingRun.bestAlgorithm ? ' (Best)' : ''}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() =>
              triggerDownload(
                exportEvaluationToCSV(trainingRun),
                `caregesture_evaluation_${trainingRun.id}.csv`,
                'text/csv'
              )
            }
            className="px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[12.5px] font-medium text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() =>
              triggerDownload(
                JSON.stringify(
                  {
                    trainingRunId: trainingRun.id,
                    containsSyntheticData: trainingRun.containsSyntheticData,
                    config: trainingRun.config,
                    featureSetComparison: trainingRun.featureSetComparison,
                    metrics: trainingRun.results.map((r) => ({
                      algorithm: r.algorithm,
                      featureSet: r.featureSet,
                      metrics: r.metrics,
                    })),
                    liveTrials: trials,
                  },
                  null,
                  2
                ),
                `caregesture_evaluation_${trainingRun.id}.json`,
                'application/json'
              )
            }
            className="px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[12.5px] font-medium text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            Export JSON
          </button>
        </div>
      </div>

      {/* Frame-Level Evaluation Strip */}
      <section className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-8 bg-white border border-slate-200 rounded-xl divide-y md:divide-y-0 md:divide-x divide-slate-200">
        <div className="p-4">
          <div className="text-[11.5px] text-slate-500">Accuracy</div>
          <div className="mt-1 text-xl font-semibold font-mono tabular-nums">{(m.accuracy * 100).toFixed(1)}%</div>
        </div>
        <div className="p-4">
          <div className="text-[11.5px] text-slate-500">Macro F1</div>
          <div className="mt-1 text-xl font-semibold font-mono tabular-nums text-[#0D7A75]">{(m.macroF1 * 100).toFixed(1)}%</div>
        </div>
        <div className="p-4">
          <div className="text-[11.5px] text-slate-500">False Alert Rate</div>
          <div className="mt-1 text-xl font-semibold font-mono tabular-nums text-amber-800">{(m.falseAlertRate * 100).toFixed(1)}%</div>
        </div>
        <div className="p-4">
          <div className="text-[11.5px] text-slate-500">Missed Rate</div>
          <div className="mt-1 text-xl font-semibold font-mono tabular-nums text-red-700">{(m.missedRequestRate * 100).toFixed(1)}%</div>
        </div>
        <div className="p-4">
          <div className="text-[11.5px] text-slate-500">Wrong Requests</div>
          <div className="mt-1 text-xl font-semibold font-mono tabular-nums">{m.wrongRequests}</div>
        </div>
        <div className="p-4">
          <div className="text-[11.5px] text-slate-500">Rejected</div>
          <div className="mt-1 text-xl font-semibold font-mono tabular-nums">{m.rejectedCount}</div>
        </div>
        <div className="p-4">
          <div className="text-[11.5px] text-slate-500">Latency</div>
          <div className="mt-1 text-xl font-semibold font-mono tabular-nums">{m.predictionLatencyMs.toFixed(2)}ms</div>
        </div>
        <div className="p-4">
          <div className="text-[11.5px] text-slate-500">Model Size</div>
          <div className="mt-1 text-xl font-semibold font-mono tabular-nums">{m.modelSizeKb.toFixed(1)}KB</div>
        </div>
      </section>

      {/* Chart + Confusion Matrix */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
          <h3 className="text-[15.5px] font-semibold text-slate-900">
            Frame-Level Model Comparison (%)
          </h3>
          <p className="text-[12.5px] text-slate-500 mt-0.5 mb-4">
            Split: {m.splitUsed} · Test samples: {m.totalTestSamples} · Feature set: {model.featureSet} ({model.featureDim}-D)
          </p>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={comparisonData} margin={{ top: 8, right: 8, left: -10, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="model" tick={{ fontSize: 12, fill: '#475569' }} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 12, fill: '#475569' }} />
                <Tooltip contentStyle={{ borderRadius: '8px', border: '1px solid #E2E8F0', fontSize: '12.5px' }} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="Accuracy" fill="#1D6FA5" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Precision" fill="#3B82A6" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Recall" fill="#5FA39F" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Macro F1" fill="#0D7A75" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
          <h3 className="text-[15.5px] font-semibold text-slate-900">
            Confusion Matrix — {model.name}
          </h3>
          <p className="text-[12.5px] text-slate-500 mt-0.5 mb-4">
            Rows = true labels, columns = predicted labels.
          </p>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-center">
              <thead>
                <tr>
                  <th className="p-2 text-[11px] font-medium text-slate-400 text-left">True \ Pred</th>
                  {m.classOrder.map((cls) => (
                    <th key={cls} className="p-2 text-[11.5px] font-medium text-slate-600">
                      {labelFor(cls).slice(0, 7)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {m.confusionMatrix.map((row, rIdx) => (
                  <tr key={m.classOrder[rIdx]}>
                    <td className="p-2 text-[12px] font-medium text-slate-700 text-left whitespace-nowrap">
                      {labelFor(m.classOrder[rIdx])}
                    </td>
                    {row.map((val, cIdx) => {
                      const isDiag = rIdx === cIdx;
                      const intensity = val / maxCell;
                      const bg =
                        val === 0
                          ? '#F8FAFC'
                          : isDiag
                            ? `rgba(13, 122, 117, ${0.18 + intensity * 0.72})`
                            : `rgba(185, 28, 28, ${0.12 + intensity * 0.58})`;
                      return (
                        <td
                          key={cIdx}
                          className="p-2 border border-white font-mono tabular-nums text-[13px] font-semibold"
                          style={{ backgroundColor: bg, color: intensity > 0.55 && val > 0 ? '#FFFFFF' : '#0F172A' }}
                        >
                          {val}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Request-Level Live Testing Metrics (separated from Frame-Level) */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-[15.5px] font-semibold text-slate-900">
              Request-Level Live Testing ({trials.length} trials)
            </h3>
            <p className="text-[12.5px] text-slate-500 mt-0.5">
              Measured separately from frame-level accuracy using the Trial Logger inside Live Detection.
            </p>
          </div>
          {trials.length > 0 && (
            <button
              type="button"
              onClick={onClearTrials}
              className="px-3 py-1.5 rounded-lg border border-slate-200 text-[12px] text-slate-600 hover:text-red-700 inline-flex items-center gap-1 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear Trials
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 text-[13px]">
          <div>
            <div className="text-[12px] text-slate-500">Correct</div>
            <div className="text-xl font-mono tabular-nums font-semibold text-[#0D7A75]">{correctTrials}</div>
          </div>
          <div>
            <div className="text-[12px] text-slate-500">Missed</div>
            <div className="text-xl font-mono tabular-nums font-semibold text-red-700">{missedTrials}</div>
          </div>
          <div>
            <div className="text-[12px] text-slate-500">False Alerts</div>
            <div className="text-xl font-mono tabular-nums font-semibold text-amber-800">{falseAlertTrials}</div>
          </div>
          <div>
            <div className="text-[12px] text-slate-500">Wrong Requests</div>
            <div className="text-xl font-mono tabular-nums font-semibold">{wrongTrials}</div>
          </div>
          <div>
            <div className="text-[12px] text-slate-500">Duplicates</div>
            <div className="text-xl font-mono tabular-nums font-semibold">{duplicateTrials}</div>
          </div>
          <div>
            <div className="text-[12px] text-slate-500">Avg Latency</div>
            <div className="text-xl font-mono tabular-nums font-semibold">
              {avgTrialLatencyMs !== null ? `${avgTrialLatencyMs} ms` : '—'}
            </div>
          </div>
        </div>
      </section>

      {/* Accessibility & Reliability Test Matrix (Phase 9) */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
        <div className="mb-4">
          <h3 className="text-[15.5px] font-semibold text-slate-900">
            Accessibility &amp; Reliability Testing Checklist ({checkedScenarios.size}/{RELIABILITY_SCENARIOS.length})
          </h3>
          <p className="text-[12.5px] text-slate-500 mt-0.5">
            Track manual verification across report scenarios before your internship demo. Not a claim of clinical validation.
          </p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
          {RELIABILITY_SCENARIOS.map((item) => {
            const checked = checkedScenarios.has(item);
            return (
              <button
                key={item}
                type="button"
                onClick={() => toggleScenario(item)}
                className={`flex items-start gap-2.5 p-2.5 rounded-lg border text-left text-[13px] transition-colors cursor-pointer ${
                  checked ? 'border-[#0D7A75]/30 bg-[#EEF6F6] text-[#0A4F4C]' : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                {checked ? (
                  <CheckSquare className="w-4 h-4 text-[#0D7A75] shrink-0 mt-0.5" />
                ) : (
                  <Square className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                )}
                <span>{item}</span>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
