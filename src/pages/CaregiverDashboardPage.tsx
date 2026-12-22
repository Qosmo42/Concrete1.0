import { useState } from 'react';
import { Check, Clock } from 'lucide-react';
import {
  GestureClassConfig,
  GestureClassId,
  PatientRequest,
  RequestSource,
  RequestStatus,
} from '../types/caregesture';
import { ManualRequestButtons } from '../components/ManualRequestButtons';
import { formatTimeAgo } from '../utils/storage';

interface CaregiverDashboardPageProps {
  requests: PatientRequest[];
  gestures: GestureClassConfig[];
  onAcknowledge: (requestId: string) => void;
  onCreateManual: (gestureId: GestureClassId) => void;
}

export function CaregiverDashboardPage({
  requests,
  gestures,
  onAcknowledge,
  onCreateManual,
}: CaregiverDashboardPageProps) {
  const [statusFilter, setStatusFilter] = useState<'all' | RequestStatus>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | GestureClassId>('all');
  const [sourceFilter, setSourceFilter] = useState<'all' | RequestSource>('all');

  const pendingCount = requests.filter((r) => r.status === 'pending').length;
  const acknowledgedCount = requests.filter((r) => r.status === 'acknowledged').length;
  const mostRecent = requests[0] ?? null;

  const filtered = requests.filter((r) => {
    if (statusFilter !== 'all' && r.status !== statusFilter) return false;
    if (typeFilter !== 'all' && r.gestureId !== typeFilter) return false;
    if (sourceFilter !== 'all' && r.source !== sourceFilter) return false;
    return true;
  });

  const actionableGestures = gestures.filter((g) => !g.isNeutral);

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-3 bg-white border border-slate-200 rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
        <div className="p-5 sm:p-6">
          <div className="text-[12.5px] text-slate-500">Total Requests</div>
          <div className="mt-1.5 text-3xl font-semibold font-mono tabular-nums text-slate-900">
            {requests.length}
          </div>
          <div className="mt-1 text-[12px] text-slate-400">
            Stored locally across restarts
          </div>
        </div>
        <div className="p-5 sm:p-6">
          <div className="text-[12.5px] text-slate-500">Pending Requests</div>
          <div className="mt-1.5 text-3xl font-semibold font-mono tabular-nums text-amber-800">
            {pendingCount}
          </div>
          <div className="mt-1 text-[12px] text-slate-400">
            {pendingCount > 0 ? 'Needs caregiver acknowledgement' : 'All requests handled'}
          </div>
        </div>
        <div className="p-5 sm:p-6">
          <div className="text-[12.5px] text-slate-500">Acknowledged</div>
          <div className="mt-1.5 text-3xl font-semibold font-mono tabular-nums text-[#0D7A75]">
            {acknowledgedCount}
          </div>
          <div className="mt-1 text-[12px] text-slate-400">
            Completed with timestamp
          </div>
        </div>
      </section>

      {/* Most Recent Patient Request Spotlight */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        {mostRecent ? (
          <>
            <div className="space-y-1">
              <div className="text-[12px] font-medium text-slate-500">
                Most Recent Patient Request ·{' '}
                {mostRecent.source === 'gesture' ? 'Gesture Detection' : 'Manual Input'} ·{' '}
                {formatTimeAgo(mostRecent.timestamp)}
              </div>
              <div className="text-2xl font-semibold text-slate-900">
                {mostRecent.label}
              </div>
              <p className="text-[14px] text-slate-600">
                {mostRecent.message}
              </p>
              <div className="text-[12.5px] text-slate-500 font-mono tabular-nums">
                {new Date(mostRecent.timestamp).toLocaleString()}
                {mostRecent.confidence !== null
                  ? ` · ${(mostRecent.confidence * 100).toFixed(0)}% confidence`
                  : ''}
                {' · '}
                {mostRecent.status === 'pending' ? 'Pending' : 'Acknowledged'}
              </div>
            </div>
            {mostRecent.status === 'pending' ? (
              <button
                type="button"
                onClick={() => onAcknowledge(mostRecent.id)}
                className="px-5 py-2.5 rounded-lg bg-[#0D7A75] hover:bg-[#0A625E] text-white text-sm font-medium inline-flex items-center gap-2 whitespace-nowrap shrink-0 self-start sm:self-center cursor-pointer"
              >
                <Check className="w-4 h-4" />
                Acknowledge Request
              </button>
            ) : (
              <span className="text-[13px] font-medium text-[#0D7A75] inline-flex items-center gap-1.5 shrink-0">
                <Check className="w-4 h-4" />
                Acknowledged
              </span>
            )}
          </>
        ) : (
          <div>
            <div className="text-[12px] font-medium text-slate-500">
              Most Recent Patient Request
            </div>
            <div className="text-[16px] font-semibold text-slate-800 mt-1">
              No requests received yet
            </div>
            <p className="text-[13px] text-slate-500 mt-0.5">
              Trigger a gesture from Live Detection or tap a manual request button below to see how requests appear here.
            </p>
          </div>
        )}
      </section>

      {/* Manual Request Panel */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
        <div className="mb-4">
          <h3 className="text-[15.5px] font-semibold text-slate-900">
            Manual Request Panel
          </h3>
          <p className="text-[13px] text-slate-500 mt-0.5">
            Fallback communication buttons routed into the same caregiver queue.
          </p>
        </div>
        <ManualRequestButtons gestures={gestures} onTrigger={onCreateManual} />
      </section>

      {/* Active Request Queue with Filters */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-[15.5px] font-semibold text-slate-900">
            Patient Requests ({filtered.length})
          </h3>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | RequestStatus)}
              className="px-3 py-1.5 rounded-lg border border-slate-200 text-[12.5px] bg-white text-slate-700"
              aria-label="Filter by status"
            >
              <option value="all">All Statuses</option>
              <option value="pending">Pending</option>
              <option value="acknowledged">Acknowledged</option>
            </select>
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as 'all' | GestureClassId)}
              className="px-3 py-1.5 rounded-lg border border-slate-200 text-[12.5px] bg-white text-slate-700"
              aria-label="Filter by request type"
            >
              <option value="all">All Categories</option>
              {actionableGestures.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.label}
                </option>
              ))}
            </select>
            <select
              value={sourceFilter}
              onChange={(e) => setSourceFilter(e.target.value as 'all' | RequestSource)}
              className="px-3 py-1.5 rounded-lg border border-slate-200 text-[12.5px] bg-white text-slate-700"
              aria-label="Filter by source"
            >
              <option value="all">All Sources</option>
              <option value="gesture">Gesture</option>
              <option value="manual">Manual</option>
            </select>
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="p-10 text-center text-[13.5px] text-slate-500">
            No requests match the current filters.
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {filtered.map((req) => (
              <li
                key={req.id}
                className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/50 transition-colors"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-[14px]">
                    <span className="font-semibold text-slate-900">{req.label}</span>
                    <span className="text-slate-300" aria-hidden="true">·</span>
                    <span
                      className={`text-[12.5px] font-medium ${
                        req.status === 'pending' ? 'text-amber-800' : 'text-[#0D7A75]'
                      }`}
                    >
                      {req.status === 'pending' ? 'Pending' : 'Acknowledged'}
                    </span>
                    <span className="text-slate-300" aria-hidden="true">·</span>
                    <span className="text-[12.5px] text-slate-500">
                      {req.source === 'gesture' ? 'Gesture' : 'Manual'}
                    </span>
                  </div>
                  <p className="text-[13px] text-slate-600 mt-0.5">{req.message}</p>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-[12px] text-slate-400 font-mono tabular-nums">
                    <Clock className="w-3.5 h-3.5" />
                    <span>{new Date(req.timestamp).toLocaleString()}</span>
                    {req.confidence !== null && (
                      <span>· {(req.confidence * 100).toFixed(0)}% conf</span>
                    )}
                    {req.acknowledgedAt && (
                      <span>
                        · Ack {new Date(req.acknowledgedAt).toLocaleTimeString()}
                      </span>
                    )}
                  </div>
                </div>

                {req.status === 'pending' ? (
                  <button
                    type="button"
                    onClick={() => onAcknowledge(req.id)}
                    className="px-4 py-2 rounded-lg border border-[#0D7A75] text-[#0D7A75] hover:bg-[#0D7A75] hover:text-white text-[13px] font-medium whitespace-nowrap transition-colors self-start sm:self-center cursor-pointer"
                  >
                    Acknowledge
                  </button>
                ) : (
                  <span className="text-[12.5px] text-slate-400 shrink-0">
                    Completed
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
