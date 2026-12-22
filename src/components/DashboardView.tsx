import React, { useState } from 'react';
import {
  CheckCircle2,
  Flame,
  Globe,
  Headphones,
  MapPin,
  MessageCircle,
  Phone,
  Plus,
  TrendingUp,
  Users,
  Clock,
} from 'lucide-react';
import { resolveAssetUrl } from '../api';
import {
  LEAD_STATUSES,
  STATUS_COLORS,
  buildTelUrl,
  normalizePhoneForWhatsApp,
  type AppSettings,
  type DashboardStats,
} from '../types';

interface DashboardViewProps {
  stats: DashboardStats | null;
  settings: AppSettings;
  onAddLead: () => void;
  onOpenMap: () => void;
  onOpenLeads: (statusFilter?: string) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  stats,
  settings,
  onAddLead,
  onOpenMap,
  onOpenLeads,
}) => {
  const [waTargetPhone, setWaTargetPhone] = useState(
    settings.helplineNumber || '+91 9477436206'
  );
  const s = stats || {
    totalLeads: 0,
    hotLeads: 0,
    wonLeads: 0,
    mappedCount: 0,
    preparedWebsitesCount: 0,
    followUpsDue: 0,
    totalPipelineValue: 0,
    wonValue: 0,
    conversionRate: 0,
    byStatus: {},
    byPriority: {},
    recentActivities: [],
  };

  return (
    <div className="space-y-6">
      {/* Hero Banner */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#0B2545] via-[#133866] to-[#1E88E5] p-6 text-white shadow-lg">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <div className="h-14 w-14 shrink-0 overflow-hidden rounded-2xl bg-white p-1 shadow-md">
              <img
                src={resolveAssetUrl(settings.logoUrl || '/logo.jpg')}
                alt={settings.agencyName}
                onError={(e) => {
                  e.currentTarget.src = '/logo.jpg';
                }}
                className="h-full w-full object-contain"
              />
            </div>
            <div>
              <h1 className="text-xl font-extrabold tracking-tight sm:text-2xl">
                {settings.agencyName}
              </h1>
              <p className="text-xs text-sky-100 sm:text-sm">
                Lead Tracking, Google Maps & Instant Call/WhatsApp Command Center
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={onOpenMap}
              className="inline-flex items-center gap-2 rounded-xl bg-white/15 px-4 py-2.5 text-xs font-semibold text-white backdrop-blur-xs hover:bg-white/25"
            >
              <MapPin className="h-4 w-4" />
              View All on Map ({s.mappedCount})
            </button>
            <button
              type="button"
              onClick={onAddLead}
              className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-xs font-bold text-[#0B2545] shadow-sm hover:bg-sky-50"
            >
              <Plus className="h-4 w-4" />
              Add New Lead
            </button>
          </div>
        </div>
      </div>

      {/* KPI Grid */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <button
          type="button"
          onClick={() => onOpenLeads('All')}
          className="rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-xs transition hover:border-blue-300"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Total Leads</span>
            <Users className="h-4 w-4 text-blue-600" />
          </div>
          <p className="mt-2 text-2xl font-extrabold text-slate-900">
            {s.totalLeads}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            {s.mappedCount} pinned on map
          </p>
        </button>

        <button
          type="button"
          onClick={() => onOpenLeads('All')}
          className="rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-xs transition hover:border-indigo-300"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">
              Prepared Websites
            </span>
            <Globe className="h-4 w-4 text-indigo-600" />
          </div>
          <p className="mt-2 text-2xl font-extrabold text-slate-900">
            {s.preparedWebsitesCount ?? 0}
          </p>
          <p className="mt-1 text-[11px] font-medium text-indigo-700">
            Ready client websites
          </p>
        </button>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Hot Leads</span>
            <Flame className="h-4 w-4 text-rose-500" />
          </div>
          <p className="mt-2 text-2xl font-extrabold text-slate-900">
            {s.hotLeads}
          </p>
          <p className="mt-1 text-[11px] text-rose-600 font-medium">
            High-intent prospects
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">
              Converted Leads
            </span>
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          </div>
          <p className="mt-2 text-2xl font-extrabold text-slate-900">
            {s.wonLeads}
          </p>
          <p className="mt-1 text-[11px] text-emerald-700 font-medium">
            {s.conversionRate}% conversion rate
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">
              Follow-ups Due
            </span>
            <Clock className="h-4 w-4 text-amber-500" />
          </div>
          <p className="mt-2 text-2xl font-extrabold text-slate-900">
            {s.followUpsDue}
          </p>
          <p className="mt-1 text-[11px] text-amber-700 font-medium">
            Due today or overdue
          </p>
        </div>
      </div>

      {/* Helpline Support & Share App Link */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-50 text-[#1E88E5]">
            <Headphones className="h-5 w-5" />
          </div>
          <div>
            <p className="text-xs font-bold text-slate-900">
              Big Boss Digital Marketing Helpline
            </p>
            <p className="text-xs text-slate-500">
              {settings.helplineNumber || '+91 9477436206'}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="tel"
            value={waTargetPhone}
            onChange={(e) => setWaTargetPhone(e.target.value)}
            placeholder="WhatsApp number"
            className="w-36 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold outline-none focus:border-emerald-500"
          />
          <a
            href={buildTelUrl(settings.helplineNumber || '+91 9477436206')}
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-blue-700"
          >
            <Phone className="h-3.5 w-3.5" />
            Call Helpline
          </a>
          <a
            href={`https://wa.me/${normalizePhoneForWhatsApp(
              waTargetPhone || settings.helplineNumber || '+91 9477436206',
              settings.defaultCountryCode
            )}?text=${encodeURIComponent(
              `Big Boss Digital Marketing Live App Links:\nDesktop: http://localhost:4050\nMobile Wi-Fi: http://192.168.31.156:4050`
            )}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-700"
          >
            <MessageCircle className="h-3.5 w-3.5" />
            send whats app massage
          </a>
        </div>
      </div>

      {/* Pipeline Breakdown + Recent Activity */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <TrendingUp className="h-4 w-4 text-blue-600" />
              Lead Pipeline Stages
            </h2>
            <span className="text-xs text-slate-400">Tap stage to filter</span>
          </div>

          <div className="space-y-3">
            {LEAD_STATUSES.map((st) => {
              const count = s.byStatus[st] || 0;
              const pct =
                s.totalLeads > 0 ? Math.round((count / s.totalLeads) * 100) : 0;
              return (
                <button
                  key={st}
                  type="button"
                  onClick={() => onOpenLeads(st)}
                  className="block w-full text-left group"
                >
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-700 group-hover:text-blue-600">
                      {st}
                    </span>
                    <span className="font-bold text-slate-900">
                      {count} ({pct}%)
                    </span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className={`h-full rounded-full transition-all ${STATUS_COLORS[st].dot}`}
                      style={{ width: `${Math.max(pct, count > 0 ? 6 : 0)}%` }}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <h2 className="mb-4 text-sm font-bold text-slate-900">
            Recent Lead Activity
          </h2>
          <div className="space-y-3">
            {s.recentActivities.length === 0 ? (
              <p className="text-xs text-slate-400">No recent activity yet.</p>
            ) : (
              s.recentActivities.slice(0, 6).map((act) => (
                <div
                  key={act.id}
                  className="flex items-start justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50/60 px-3.5 py-2.5"
                >
                  <div>
                    <p className="text-xs font-bold text-slate-800">
                      {act.leadName}{' '}
                      {act.leadCompany && (
                        <span className="font-normal text-slate-500">
                          • {act.leadCompany}
                        </span>
                      )}
                    </p>
                    <p className="text-xs text-slate-600">{act.summary}</p>
                  </div>
                  <span className="shrink-0 text-[10px] text-slate-400">
                    {new Date(act.createdAt).toLocaleDateString()}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
