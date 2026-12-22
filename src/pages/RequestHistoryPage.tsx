import { useState } from 'react';
import { Download, Search, Trash2 } from 'lucide-react';
import {
  GestureClassConfig,
  GestureClassId,
  PatientRequest,
  RequestSource,
  RequestStatus,
} from '../types/caregesture';
import { exportRequestsToCSV, triggerDownload } from '../utils/storage';

interface RequestHistoryPageProps {
  requests: PatientRequest[];
  gestures: GestureClassConfig[];
  onAcknowledge: (requestId: string) => void;
  onClearHistory: () => void;
}

export function RequestHistoryPage({
  requests,
  gestures,
  onAcknowledge,
  onClearHistory,
}: RequestHistoryPageProps) {
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | RequestStatus>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | GestureClassId>('all');
  const [sourceFilter, setSourceFilter] = useState<'all' | RequestSource>('all');
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest');
  const [confirmClear, setConfirmClear] = useState(false);

  const filtered = requests
    .filter((r) => {
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (typeFilter !== 'all' && r.gestureId !== typeFilter) return false;
      if (sourceFilter !== 'all' && r.source !== sourceFilter) return false;
      if (query.trim()) {
        const q = query.toLowerCase();
        return (
          r.label.toLowerCase().includes(q) ||
          r.message.toLowerCase().includes(q) ||
          r.id.toLowerCase().includes(q)
        );
      }
      return true;
    })
    .sort((a, b) => {
      const diff = new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime();
      return sortOrder === 'newest' ? diff : -diff;
    });

  const handleExport = () => {
    if (requests.length === 0) return;
    triggerDownload(
      exportRequestsToCSV(filtered),
      `caregesture_requests_${new Date().toISOString().slice(0, 10)}.csv`,
      'text/csv'
    );
  };

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[200px] max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by label, message, or ID..."
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 text-[13px]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | RequestStatus)}
            className="px-3 py-2 rounded-lg border border-slate-200 text-[12.5px] bg-white"
          >
            <option value="all">All Status</option>
            <option value="pending">Pending</option>
            <option value="acknowledged">Acknowledged</option>
          </select>
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as 'all' | GestureClassId)}
            className="px-3 py-2 rounded-lg border border-slate-200 text-[12.5px] bg-white"
          >
            <option value="all">All Types</option>
            {gestures
              .filter((g) => !g.isNeutral)
              .map((g) => (
                <option key={g.id} value={g.id}>
                  {g.label}
                </option>
              ))}
          </select>
          <select
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value as 'all' | RequestSource)}
            className="px-3 py-2 rounded-lg border border-slate-200 text-[12.5px] bg-white"
          >
            <option value="all">All Sources</option>
            <option value="gesture">Gesture</option>
            <option value="manual">Manual</option>
          </select>
          <select
            value={sortOrder}
            onChange={(e) => setSortOrder(e.target.value as 'newest' | 'oldest')}
            className="px-3 py-2 rounded-lg border border-slate-200 text-[12.5px] bg-white"
          >
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
          </select>
          <button
            type="button"
            onClick={handleExport}
            disabled={filtered.length === 0}
            className="px-3.5 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-[12.5px] font-medium text-slate-700 inline-flex items-center gap-1.5 disabled:opacity-45 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            Export CSV
          </button>
          {requests.length > 0 && !confirmClear && (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="px-3 py-2 rounded-lg border border-slate-200 hover:bg-red-50 hover:text-red-700 hover:border-red-200 text-[12.5px] text-slate-500 inline-flex items-center gap-1 cursor-pointer"
              aria-label="Clear request history"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
          {confirmClear && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  onClearHistory();
                  setConfirmClear(false);
                }}
                className="px-3 py-2 rounded-lg bg-red-700 text-white text-[12.5px] font-medium cursor-pointer"
              >
                Confirm Clear
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="px-3 py-2 rounded-lg border border-slate-200 text-[12.5px] cursor-pointer"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Persistent History Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-[14px] font-medium text-slate-700">
              No request records found
            </p>
            <p className="text-[13px] text-slate-500 mt-1">
              Every confident gesture detection and manual request is stored persistently here.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50/70 border-b border-slate-100 text-[12px] font-medium text-slate-500">
                  <th className="py-3 px-5">Request</th>
                  <th className="py-3 px-4">Source</th>
                  <th className="py-3 px-4">Timestamp</th>
                  <th className="py-3 px-4 text-right">Confidence</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Acknowledged At</th>
                  <th className="py-3 px-5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-[13px]">
                {filtered.map((req) => (
                  <tr key={req.id} className="hover:bg-slate-50/60">
                    <td className="py-3 px-5">
                      <div className="font-semibold text-slate-900">{req.label}</div>
                      <div className="text-[12px] text-slate-500 line-clamp-1">
                        {req.message}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                      {req.source === 'gesture' ? 'Gesture' : 'Manual'}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                      {new Date(req.timestamp).toLocaleString()}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                      {req.confidence !== null
                        ? `${(req.confidence * 100).toFixed(1)}%`
                        : '—'}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span
                        className={`font-medium ${
                          req.status === 'pending'
                            ? 'text-amber-800'
                            : 'text-[#0D7A75]'
                        }`}
                      >
                        {req.status === 'pending' ? 'Pending' : 'Acknowledged'}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                      {req.acknowledgedAt
                        ? new Date(req.acknowledgedAt).toLocaleString()
                        : '—'}
                    </td>
                    <td className="py-3 px-5 text-right whitespace-nowrap">
                      {req.status === 'pending' ? (
                        <button
                          type="button"
                          onClick={() => onAcknowledge(req.id)}
                          className="text-[12.5px] font-medium text-[#0D7A75] hover:underline cursor-pointer"
                        >
                          Acknowledge
                        </button>
                      ) : (
                        <span className="text-[12px] text-slate-400">Done</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
