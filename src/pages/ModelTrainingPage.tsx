import { useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Play,
  Upload,
} from 'lucide-react';
import {
  AppPage,
  DatasetSample,
  FeatureSetId,
  ModelAlgorithm,
  SplitStrategy,
  TrainingConfig,
  TrainingRunArtifact,
} from '../types/caregesture';
import { DEFAULT_TRAINING_CONFIG, FEATURE_SET_INFO } from '../data/defaults';
import { trainAndCompareModels } from '../ml/algorithms';
import { triggerDownload } from '../utils/storage';

interface ModelTrainingPageProps {
  dataset: DatasetSample[];
  trainingRun: TrainingRunArtifact | null;
  activeAlgorithm: ModelAlgorithm | null;
  onCompleteTraining: (run: TrainingRunArtifact, activeAlgo: ModelAlgorithm) => void;
  onSelectActiveAlgorithm: (algo: ModelAlgorithm) => void;
  onNavigate: (page: AppPage) => void;
}

export function ModelTrainingPage({
  dataset,
  trainingRun,
  activeAlgorithm,
  onCompleteTraining,
  onSelectActiveAlgorithm,
  onNavigate,
}: ModelTrainingPageProps) {
  const [config, setConfig] = useState<TrainingConfig>(
    trainingRun?.config ?? DEFAULT_TRAINING_CONFIG
  );
  const [isTraining, setIsTraining] = useState(false);
  const [progressLog, setProgressLog] = useState<string[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const distinctParticipants = new Set(dataset.map((s) => s.participantId)).size;
  const distinctSessions = new Set(dataset.map((s) => `${s.participantId}/${s.sessionId}`)).size;
  const distinctClasses = new Set(dataset.map((s) => s.label)).size;
  const containsSynthetic = dataset.some((s) => s.origin === 'demo_synthetic');
  const canTrain = dataset.length >= 10 && distinctClasses >= 2;

  const handleTrain = () => {
    setErrorMsg(null);
    setIsTraining(true);
    setProgressLog(['Initializing leakage-free training pipeline (FS-A, FS-B, FS-C)...']);

    window.setTimeout(() => {
      try {
        const logs: string[] = [];
        const { results, bestAlgorithm, featureSetComparison } = trainAndCompareModels(
          dataset,
          config,
          (msg) => logs.push(msg)
        );
        setProgressLog(logs);

        const artifact: TrainingRunArtifact = {
          id: `run_${Date.now()}`,
          createdAt: new Date().toISOString(),
          datasetSize: dataset.length,
          containsSyntheticData: containsSynthetic,
          config,
          results,
          bestAlgorithm,
          featureSetComparison,
        };
        onCompleteTraining(artifact, bestAlgorithm);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Training failed.');
      } finally {
        setIsTraining(false);
      }
    }, 60);
  };

  const handleExportModel = () => {
    if (!trainingRun) return;
    triggerDownload(
      JSON.stringify(trainingRun, null, 2),
      `caregesture_models_${trainingRun.id}.json`,
      'application/json'
    );
  };

  const handleImportModel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text()) as TrainingRunArtifact;
      if (!parsed.results?.length) throw new Error('Invalid CareGesture model artifact JSON.');
      onCompleteTraining(parsed, parsed.bestAlgorithm ?? parsed.results[0].algorithm);
      setProgressLog([`Imported model artifact from ${file.name}.`]);
      setErrorMsg(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to import model JSON.');
    }
    e.target.value = '';
  };

  return (
    <div className="space-y-6">
      {/* Dataset Summary Strip */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="text-[13.5px] text-slate-600 tabular-nums">
          <span className="font-semibold text-slate-900">Dataset:</span> {dataset.length} samples ·{' '}
          {distinctClasses} classes · {distinctParticipants} participant(s) · {distinctSessions} session(s)
          {containsSynthetic && (
            <span className="ml-2 text-amber-800 font-medium">(includes synthetic smoke-test rows)</span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <input ref={fileRef} type="file" accept=".json" onChange={handleImportModel} className="hidden" />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="px-3.5 py-2 rounded-lg border border-slate-200 text-[13px] font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Upload className="w-4 h-4" />
            Import Model
          </button>
          <button
            type="button"
            onClick={handleExportModel}
            disabled={!trainingRun}
            className="px-3.5 py-2 rounded-lg border border-slate-200 text-[13px] font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 disabled:opacity-45 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            Export Model
          </button>
        </div>
      </section>

      {!canTrain && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
            <p className="text-[13.5px] text-amber-900">
              Model evaluation is pending real data. Collect at least 10 samples across 2 or more classes first.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('dataset')}
            className="px-4 py-2 rounded-lg bg-amber-900 text-white text-[13px] font-medium whitespace-nowrap cursor-pointer"
          >
            Open Dataset Collection
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-[13.5px] text-red-900">
          {errorMsg}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Hyperparameters + Feature Set Selection */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div>
            <h2 className="text-[16px] font-semibold text-slate-900">
              Feature Set &amp; Pipeline Config
            </h2>
            <p className="text-[12.5px] text-slate-500 mt-0.5">
              Compares FS-A, FS-B, and FS-C on identical grouped splits. StandardScaler fits inside each training fold only.
            </p>
          </div>

          <div className="space-y-4">
            <div>
              <label className="block text-[12.5px] font-medium text-slate-700 mb-1.5">
                Primary Feature Set for Saved Model
              </label>
              <div className="space-y-2">
                {(['FS-A', 'FS-B', 'FS-C'] as FeatureSetId[]).map((fs) => (
                  <button
                    key={fs}
                    type="button"
                    onClick={() => setConfig({ ...config, featureSet: fs })}
                    className={`w-full px-3.5 py-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
                      config.featureSet === fs
                        ? 'border-[#0D7A75] bg-[#EEF6F6]'
                        : 'border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <div className="text-[13px] font-semibold text-slate-900">
                      {FEATURE_SET_INFO[fs].name} · {FEATURE_SET_INFO[fs].dims}-D
                    </div>
                    <div className="text-[11.5px] text-slate-500 mt-0.5">
                      {FEATURE_SET_INFO[fs].description}
                    </div>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-[12.5px] font-medium text-slate-700 mb-1">
                Validation Split Strategy
              </label>
              <select
                value={config.splitStrategy}
                onChange={(e) => setConfig({ ...config, splitStrategy: e.target.value as SplitStrategy })}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-[13px] bg-white"
              >
                <option value="participant">Participant Group Split (recommended)</option>
                <option value="session">Session Group Split</option>
                <option value="stratified">Stratified Random (fallback)</option>
              </select>
            </div>

            <label className="flex items-center justify-between text-[13px] cursor-pointer">
              <span className="font-medium text-slate-700">Run GroupKFold Cross-Validation</span>
              <input
                type="checkbox"
                checked={config.useGroupKFold}
                onChange={(e) => setConfig({ ...config, useGroupKFold: e.target.checked })}
                className="w-4 h-4 accent-[#0D7A75]"
              />
            </label>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[12px] font-medium text-slate-700 mb-1">KNN (k)</label>
                <input
                  type="number"
                  min={1}
                  max={15}
                  value={config.knnK}
                  onChange={(e) => setConfig({ ...config, knnK: Math.max(1, Number(e.target.value) || 5) })}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-[13px] font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium text-slate-700 mb-1">Random Seed</label>
                <input
                  type="number"
                  value={config.randomSeed}
                  onChange={(e) => setConfig({ ...config, randomSeed: Number(e.target.value) || 42 })}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-[13px] font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium text-slate-700 mb-1">RBF SVM (C)</label>
                <input
                  type="number"
                  min={0.1}
                  max={10}
                  step={0.1}
                  value={config.svmC}
                  onChange={(e) => setConfig({ ...config, svmC: Math.max(0.1, Number(e.target.value) || 1.5) })}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-[13px] font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium text-slate-700 mb-1">RBF Gamma</label>
                <input
                  type="number"
                  min={0.005}
                  max={0.5}
                  step={0.005}
                  value={config.svmGamma}
                  onChange={(e) => setConfig({ ...config, svmGamma: Math.max(0.005, Number(e.target.value) || 0.04) })}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-[13px] font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium text-slate-700 mb-1">RF Trees</label>
                <input
                  type="number"
                  min={10}
                  max={100}
                  step={5}
                  value={config.rfTrees}
                  onChange={(e) => setConfig({ ...config, rfTrees: Math.max(10, Number(e.target.value) || 40) })}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-[13px] font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium text-slate-700 mb-1">RF Max Depth</label>
                <input
                  type="number"
                  min={3}
                  max={16}
                  value={config.rfMaxDepth}
                  onChange={(e) => setConfig({ ...config, rfMaxDepth: Math.max(3, Number(e.target.value) || 8) })}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-[13px] font-mono tabular-nums"
                />
              </div>
            </div>
          </div>

          <button
            type="button"
            disabled={!canTrain || isTraining}
            onClick={handleTrain}
            className="w-full py-2.5 px-4 rounded-lg bg-[#0D7A75] hover:bg-[#0A625E] text-white text-sm font-medium inline-flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
          >
            <Play className="w-4 h-4" />
            {isTraining ? 'Running GroupKFold & Comparing...' : 'Train & Compare All Models'}
          </button>

          {progressLog.length > 0 && (
            <div className="pt-3 border-t border-slate-100 space-y-1">
              {progressLog.map((line, i) => (
                <div key={i} className="text-[11.5px] font-mono text-slate-600">{line}</div>
              ))}
            </div>
          )}
        </section>

        {/* Results Column */}
        <div className="lg:col-span-7 space-y-6">
          {/* Classifier Comparison Table */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h2 className="text-[16px] font-semibold text-slate-900">
                  Classifier Comparison ({trainingRun?.config.featureSet ?? config.featureSet})
                </h2>
                <p className="text-[12.5px] text-slate-500 mt-0.5">
                  Primary selection metric: Macro F1 vs Dummy Majority Baseline.
                </p>
              </div>
              {trainingRun && (
                <button
                  type="button"
                  onClick={() => onNavigate('evaluation')}
                  className="text-[13px] font-medium text-[#0D7A75] hover:underline whitespace-nowrap cursor-pointer"
                >
                  Full Evaluation →
                </button>
              )}
            </div>

            {!trainingRun ? (
              <div className="p-10 text-center text-[13.5px] text-slate-500">
                Train models to compare Dummy Baseline, KNN, RBF SVM, and Random Forest.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-100 text-[12px] font-medium text-slate-500 bg-slate-50/70">
                      <th className="py-3 px-5">Model</th>
                      <th className="py-3 px-3 text-right">Macro F1</th>
                      <th className="py-3 px-3 text-right">CV F1</th>
                      <th className="py-3 px-3 text-right">Latency</th>
                      <th className="py-3 px-3 text-right">Size</th>
                      <th className="py-3 px-5 text-right">Active</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-[13px]">
                    {trainingRun.results.map((r) => {
                      const isBest = r.algorithm === trainingRun.bestAlgorithm;
                      const isActive = r.algorithm === activeAlgorithm;
                      return (
                        <tr key={r.algorithm} className="hover:bg-slate-50/60">
                          <td className="py-3 px-5">
                            <div className="font-semibold text-slate-900">{r.name}</div>
                            <div className="text-[11.5px] text-slate-500">
                              {r.algorithm === 'dummy_baseline'
                                ? 'Baseline reference'
                                : isBest
                                  ? 'Best Macro F1'
                                  : 'Candidate'}
                            </div>
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold">
                            {(r.metrics.macroF1 * 100).toFixed(1)}%
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-600">
                            {r.metrics.cvMeanMacroF1 !== null
                              ? `${(r.metrics.cvMeanMacroF1 * 100).toFixed(1)}±${((r.metrics.cvStdMacroF1 ?? 0) * 100).toFixed(1)}%`
                              : '—'}
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-600">
                            {r.metrics.predictionLatencyMs.toFixed(2)} ms
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-500">
                            {r.metrics.modelSizeKb.toFixed(1)} KB
                          </td>
                          <td className="py-3 px-5 text-right">
                            {isActive ? (
                              <span className="inline-flex items-center gap-1 text-[12px] font-medium text-[#0D7A75]">
                                <CheckCircle2 className="w-4 h-4" />
                                Active
                              </span>
                            ) : r.algorithm !== 'dummy_baseline' ? (
                              <button
                                type="button"
                                onClick={() => onSelectActiveAlgorithm(r.algorithm)}
                                className="text-[12px] font-medium text-slate-600 hover:text-[#0D7A75] cursor-pointer"
                              >
                                Select
                              </button>
                            ) : (
                              <span className="text-[11.5px] text-slate-400">Ref</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {trainingRun.results[0]?.metrics.splitWarning && (
                  <div className="p-4 bg-amber-50 border-t border-amber-200 text-[12.5px] text-amber-900 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                    <span>{trainingRun.results[0].metrics.splitWarning}</span>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* FS-A vs FS-B vs FS-C Comparison */}
          {trainingRun?.featureSetComparison?.length ? (
            <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-100">
                <h3 className="text-[15px] font-semibold text-slate-900">
                  Feature-Set Comparison (FS-A vs FS-B vs FS-C)
                </h3>
                <p className="text-[12.5px] text-slate-500 mt-0.5">
                  Evaluated on the identical {trainingRun.results[0]?.metrics.splitUsed} split.
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50/70 border-b border-slate-100 text-[12px] font-medium text-slate-500">
                      <th className="py-2.5 px-5">Feature Set</th>
                      <th className="py-2.5 px-3 text-right">Dims</th>
                      <th className="py-2.5 px-3">Top Model</th>
                      <th className="py-2.5 px-3 text-right">Macro F1</th>
                      <th className="py-2.5 px-3 text-right">False Alert</th>
                      <th className="py-2.5 px-5 text-right">Missed</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-[13px]">
                    {trainingRun.featureSetComparison.map((row) => (
                      <tr key={row.featureSet}>
                        <td className="py-2.5 px-5 font-semibold text-slate-900">{row.featureSet}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600">{row.featureDim}</td>
                        <td className="py-2.5 px-3 text-slate-700">
                          {row.bestAlgorithm === 'random_forest' ? 'Random Forest' : row.bestAlgorithm.toUpperCase()}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-[#0D7A75]">
                          {(row.macroF1 * 100).toFixed(1)}%
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          {(row.falseAlertRate * 100).toFixed(1)}%
                        </td>
                        <td className="py-2.5 px-5 text-right font-mono tabular-nums">
                          {(row.missedRequestRate * 100).toFixed(1)}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ) : null}
        </div>
      </div>
    </div>
  );
}
