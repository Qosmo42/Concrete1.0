import { ArrowRight, CheckCircle2, Circle } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AppPage,
  DatasetSample,
  GestureClassConfig,
  PatientRequest,
  TrainedModelResult,
} from '../types/caregesture';
import { ALGORITHM_LABELS } from '../data/defaults';
import { formatTimeAgo } from '../utils/storage';

interface OverviewPageProps {
  dataset: DatasetSample[];
  activeModel: TrainedModelResult | null;
  requests: PatientRequest[];
  gestures: GestureClassConfig[];
  onNavigate: (page: AppPage) => void;
}

const HERO_IMAGE = '/src/assets/images/caregesture_hero_banner_1797683327366.jpg';

export function OverviewPage({
  dataset,
  activeModel,
  requests,
  gestures,
  onNavigate,
}: OverviewPageProps) {
  const pendingRequests = requests.filter((r) => r.status === 'pending').length;
  const acknowledgedRequests = requests.filter((r) => r.status === 'acknowledged').length;
  const participants = new Set(dataset.map((s) => s.participantId)).size;
  const classesCovered = new Set(dataset.map((s) => s.label)).size;
  const hasSynthetic = dataset.some((s) => s.origin === 'demo_synthetic');

  const requestDistribution = gestures
    .filter((g) => !g.isNeutral)
    .map((g) => ({
      name: g.label,
      count: requests.filter((r) => r.gestureId === g.id).length,
    }));

  const steps = [
    {
      index: '01',
      title: 'Collect & Audit Landmark Dataset',
      detail:
        dataset.length > 0
          ? `${dataset.length} samples · ${participants} participant(s) · ${classesCovered}/6 classes${hasSynthetic ? ' (contains synthetic smoke-test data)' : ''}.`
          : 'Capture 21-landmark samples with participant/session metadata or import a CSV.',
      done: dataset.length >= 10 && classesCovered >= 2,
      actionLabel: dataset.length > 0 ? 'Manage Dataset' : 'Collect Samples',
      page: 'dataset' as AppPage,
    },
    {
      index: '02',
      title: 'Compare Feature Sets & Classifiers',
      detail: activeModel
        ? `Active: ${ALGORITHM_LABELS[activeModel.algorithm]} (${activeModel.featureSet}, ${activeModel.featureDim}-D) · Macro F1 ${(activeModel.metrics.macroF1 * 100).toFixed(1)}%`
        : 'Compare FS-A/B/C across Dummy Baseline, KNN, RBF SVM, and Random Forest.',
      done: Boolean(activeModel),
      actionLabel: activeModel ? 'Retrain Models' : 'Train Models',
      page: 'training' as AppPage,
    },
    {
      index: '03',
      title: 'Inspect Evaluation & Reliability',
      detail: activeModel
        ? `False-alert rate ${(activeModel.metrics.falseAlertRate * 100).toFixed(1)}% · Missed-request rate ${(activeModel.metrics.missedRequestRate * 100).toFixed(1)}% · Latency ${activeModel.metrics.predictionLatencyMs} ms.`
        : 'Review confusion matrices, GroupKFold CV, live trials, and accessibility checklist.',
      done: Boolean(activeModel),
      actionLabel: 'View Evaluation',
      page: 'evaluation' as AppPage,
    },
    {
      index: '04',
      title: 'Run Live Gesture Recognition',
      detail:
        'Real-time detection with wrist-to-MCP(9) normalization, left-hand mirroring, ~1.0s stability window, pending dedupe, and release rule.',
      done: requests.some((r) => r.source === 'gesture'),
      actionLabel: 'Start Detection',
      page: 'live' as AppPage,
    },
  ];

  return (
    <div className="space-y-8">
      {/* Hero Banner Split */}
      <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch">
        <div className="lg:col-span-7 p-6 sm:p-8 lg:p-10 flex flex-col justify-between gap-6">
          <div>
            <p className="text-[12.5px] font-medium text-[#0D7A75] mb-3">
              DevNest.code AI/ML Internship Prototype · Local Pipeline
            </p>
            <h2
              className="text-2xl sm:text-3xl lg:text-[34px] font-semibold tracking-tight text-slate-900 leading-tight max-w-xl"
              style={{ textWrap: 'balance' }}
            >
              Reliable hand gesture communication built for patients and caregivers
            </h2>
            <p className="mt-4 text-[15px] leading-relaxed text-slate-600 max-w-xl">
              CareGesture normalizes 21 3D hand landmarks using wrist-to-MCP(9) scaling, compares FS-A/B/C feature sets across a Dummy baseline, KNN, RBF SVM, and Random Forest with GroupKFold validation, and routes verified requests through stability, cooldown, and release gates.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate(activeModel ? 'live' : 'dataset')}
              className="px-5 py-2.5 rounded-lg bg-[#0D7A75] hover:bg-[#0A625E] text-white text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer"
            >
              {activeModel ? 'Open Live Detection' : 'Start with Dataset'}
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('caregiver')}
              className="px-5 py-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-sm font-medium transition-colors whitespace-nowrap cursor-pointer"
            >
              Caregiver Requests
            </button>
          </div>
        </div>

        <div className="lg:col-span-5 relative min-h-[220px] lg:min-h-full bg-slate-100">
          <img
            src={HERO_IMAGE}
            alt="Calm modern healthcare workspace showing assistive communication interface contours"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
        </div>
      </section>

      {/* Core Metric Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-5 bg-white border border-slate-200 rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="p-5">
          <div className="text-[12px] text-slate-500">Total Requests</div>
          <div className="mt-1 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {requests.length}
          </div>
          <div className="mt-1 text-[11.5px] text-slate-400">Gesture &amp; manual</div>
        </div>
        <div className="p-5">
          <div className="text-[12px] text-slate-500">Pending</div>
          <div className="mt-1 text-2xl font-semibold text-amber-800 font-mono tabular-nums">
            {pendingRequests}
          </div>
          <div className="mt-1 text-[11.5px] text-slate-400">Awaiting action</div>
        </div>
        <div className="p-5">
          <div className="text-[12px] text-slate-500">Acknowledged</div>
          <div className="mt-1 text-2xl font-semibold text-[#0D7A75] font-mono tabular-nums">
            {acknowledgedRequests}
          </div>
          <div className="mt-1 text-[11.5px] text-slate-400">Completed</div>
        </div>
        <div className="p-5">
          <div className="text-[12px] text-slate-500">Model Status</div>
          <div className="mt-1 text-[17px] font-semibold text-slate-900 truncate">
            {activeModel
              ? activeModel.algorithm === 'random_forest'
                ? 'Random Forest'
                : activeModel.algorithm === 'dummy_baseline'
                  ? 'Dummy Baseline'
                  : activeModel.algorithm.toUpperCase()
              : 'Pending Data'}
          </div>
          <div className="mt-1 text-[11.5px] text-slate-400 tabular-nums">
            {activeModel
              ? `${activeModel.featureSet} · F1 ${(activeModel.metrics.macroF1 * 100).toFixed(1)}%`
              : `${dataset.length} samples`}
          </div>
        </div>
        <div className="p-5">
          <div className="text-[12px] text-slate-500">Camera Status</div>
          <div className="mt-1 text-[17px] font-semibold text-slate-900">
            On-Demand
          </div>
          <div className="mt-1 text-[11.5px] text-slate-400">
            Frames kept in memory only
          </div>
        </div>
      </section>

      {/* Request Distribution + Recent Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
          <div className="mb-4">
            <h3 className="text-[15.5px] font-semibold text-slate-900">
              Request Distribution
            </h3>
            <p className="text-[12.5px] text-slate-500 mt-0.5">
              Breakdown of recorded patient requests across actionable classes.
            </p>
          </div>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={requestDistribution} margin={{ top: 8, right: 12, left: -12, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#475569' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#475569' }} />
                <Tooltip
                  contentStyle={{
                    borderRadius: '8px',
                    border: '1px solid #E2E8F0',
                    fontSize: '12.5px',
                  }}
                />
                <Bar dataKey="count" fill="#0D7A75" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
            <h3 className="text-[15.5px] font-semibold text-slate-900">
              Recent Activity
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('history')}
              className="text-[12.5px] font-medium text-[#0D7A75] hover:underline cursor-pointer"
            >
              History →
            </button>
          </div>
          {requests.length === 0 ? (
            <div className="p-6 text-[13px] text-slate-500">
              No requests logged yet. Trigger a gesture or use manual fallback on Caregiver Dashboard.
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {requests.slice(0, 5).map((r) => (
                <li key={r.id} className="px-5 py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-[13.5px] font-medium text-slate-900 truncate">
                      {r.label}
                    </div>
                    <div className="text-[12px] text-slate-500">
                      {r.source === 'gesture' ? 'Gesture' : 'Manual'} ·{' '}
                      {r.status === 'pending' ? 'Pending' : 'Acknowledged'}
                    </div>
                  </div>
                  <span className="text-[11.5px] font-mono tabular-nums text-slate-400 shrink-0">
                    {formatTimeAgo(r.timestamp)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Pipeline Readiness Checklist */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100">
          <h3 className="text-[15.5px] font-semibold text-slate-900">
            Report Implementation Checklist
          </h3>
          <p className="text-[12.5px] text-slate-500 mt-0.5">
            Every metric and prediction is produced strictly from real data or explicitly flagged pipeline smoke-test data.
          </p>
        </div>
        <ul className="divide-y divide-slate-100">
          {steps.map((step) => (
            <li
              key={step.index}
              className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="flex items-start gap-3.5 min-w-0">
                {step.done ? (
                  <CheckCircle2 className="w-5 h-5 text-[#0D7A75] shrink-0 mt-0.5" />
                ) : (
                  <Circle className="w-5 h-5 text-slate-300 shrink-0 mt-0.5" />
                )}
                <div className="min-w-0">
                  <div className="text-[14px] font-semibold text-slate-900">
                    {step.index}. {step.title}
                  </div>
                  <p className="text-[13px] text-slate-500 mt-0.5">{step.detail}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigate(step.page)}
                className="text-[13px] font-medium text-[#0D7A75] hover:text-[#0A625E] whitespace-nowrap shrink-0 cursor-pointer"
              >
                {step.actionLabel} →
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
