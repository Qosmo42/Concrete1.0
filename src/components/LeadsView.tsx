import React, { useState } from 'react';
import {
  Check,
  Edit3,
  Globe,
  MapPin,
  MessageCircle,
  Phone,
  Plus,
  Search,
} from 'lucide-react';
import {
  LEAD_PRIORITIES,
  LEAD_STATUSES,
  PRIORITY_COLORS,
  STATUS_COLORS,
  buildGoogleMapsDirectionsUrl,
  buildTelUrl,
  buildWhatsAppUrl,
  type AppSettings,
  type Lead,
  type LeadStatus,
} from '../types';

interface LeadsViewProps {
  leads: Lead[];
  settings: AppSettings;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  statusFilter: string;
  onStatusFilterChange: (s: string) => void;
  priorityFilter: string;
  onPriorityFilterChange: (p: string) => void;
  onAddLead: () => void;
  onEditLead: (lead: Lead) => void;
  onSelectLead: (lead: Lead) => void;
  onQuickStatusChange: (lead: Lead, status: LeadStatus) => Promise<void>;
  onCallLead: (lead: Lead) => void;
  onWhatsAppLead: (lead: Lead) => void;
  onMarkShopVisit?: (lead: Lead) => void;
}

export const LeadsView: React.FC<LeadsViewProps> = ({
  leads,
  settings,
  searchQuery,
  onSearchChange,
  statusFilter,
  onStatusFilterChange,
  priorityFilter,
  onPriorityFilterChange,
  onAddLead,
  onEditLead,
  onSelectLead,
  onQuickStatusChange,
  onCallLead,
  onWhatsAppLead,
  onMarkShopVisit,
}) => {
  const [pendingStatuses, setPendingStatuses] = useState<
    Record<string, LeadStatus>
  >({});
  const [savingId, setSavingId] = useState<string | null>(null);

  const handleSaveStatus = async (lead: Lead) => {
    const next = pendingStatuses[lead.id];
    if (!next || next === lead.status) return;
    setSavingId(lead.id);
    try {
      await onQuickStatusChange(lead, next);
      setPendingStatuses((prev) => {
        const copy = { ...prev };
        delete copy[lead.id];
        return copy;
      });
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Search & Filter Toolbar */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search leads by name, business, phone, city, or service..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-4 text-sm outline-none focus:border-blue-500 focus:bg-white"
            />
          </div>

          <div className="flex items-center gap-2">
            <select
              value={priorityFilter}
              onChange={(e) => onPriorityFilterChange(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-semibold text-slate-700 outline-none focus:border-blue-500"
            >
              <option value="All">All Priorities</option>
              {LEAD_PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {p} Priority
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={onAddLead}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0B2545] px-4 py-2.5 text-xs font-bold text-white shadow-xs hover:bg-[#133866]"
            >
              <Plus className="h-4 w-4" />
              Add Lead
            </button>
          </div>
        </div>

        {/* Status Filter Pills */}
        <div className="flex gap-1.5 overflow-x-auto pb-1">
          {['All', ...LEAD_STATUSES].map((st) => {
            const active = statusFilter === st;
            return (
              <button
                key={st}
                type="button"
                onClick={() => onStatusFilterChange(st)}
                className={`shrink-0 rounded-full border px-3 py-1 text-xs font-semibold transition ${
                  active
                    ? 'border-[#0B2545] bg-[#0B2545] text-white'
                    : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                }`}
              >
                {st}
              </button>
            );
          })}
        </div>
      </div>

      {/* Leads List */}
      {leads.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <p className="text-sm font-semibold text-slate-700">
            No leads match your current filter.
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Add a new lead or clear your search/status filters.
          </p>
          <button
            type="button"
            onClick={onAddLead}
            className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
          >
            <Plus className="h-4 w-4" />
            Add New Lead
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {leads.map((lead) => (
            <div
              key={lead.id}
              className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 shadow-xs transition hover:border-blue-300"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onSelectLead(lead)}
                    className="text-left"
                  >
                    <h3 className="font-bold text-slate-900 hover:text-blue-700">
                      <span className="mr-1.5 inline-block rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-bold text-slate-600">
                        #{lead.id}
                      </span>
                      {lead.name}
                    </h3>
                    <p className="text-xs font-medium text-slate-500">
                      {lead.phone} • {lead.serviceInterest}
                    </p>
                  </button>

                  <div className="flex items-center gap-1.5">
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                        PRIORITY_COLORS[lead.priority]
                      }`}
                    >
                      {lead.priority}
                    </span>
                    <button
                      type="button"
                      onClick={() => onEditLead(lead)}
                      title="Modify Lead"
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-600">
                  {(() => {
                    const draftStatus = pendingStatuses[lead.id] ?? lead.status;
                    const hasChanged = draftStatus !== lead.status;
                    return (
                      <div className="inline-flex items-center gap-1.5">
                        <select
                          value={draftStatus}
                          onChange={(e) =>
                            setPendingStatuses((prev) => ({
                              ...prev,
                              [lead.id]: e.target.value as LeadStatus,
                            }))
                          }
                          className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold outline-none ${
                            STATUS_COLORS[draftStatus].bg
                          } ${STATUS_COLORS[draftStatus].text}`}
                        >
                          {LEAD_STATUSES.map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))}
                        </select>
                        {hasChanged && (
                          <button
                            type="button"
                            disabled={savingId === lead.id}
                            onClick={() => handleSaveStatus(lead)}
                            className="inline-flex items-center gap-1 rounded-full bg-[#0B2545] px-2.5 py-0.5 text-[11px] font-bold text-white hover:bg-[#133866] disabled:opacity-50"
                          >
                            <Check className="h-3 w-3" />
                            {savingId === lead.id ? 'Saving...' : 'Save'}
                          </button>
                        )}
                      </div>
                    );
                  })()}

                  {(lead.city || lead.address) && (
                    <span className="inline-flex items-center gap-1 text-slate-500">
                      <MapPin className="h-3.5 w-3.5 text-blue-500" />
                      {lead.city || lead.address}
                    </span>
                  )}
                </div>
              </div>

              {/* Action Footer: Call, WhatsApp, Shop Map, Website, Details */}
              <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                <a
                  href={buildTelUrl(lead.phone)}
                  onClick={() => onCallLead(lead)}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                >
                  <Phone className="h-3.5 w-3.5" />
                  Call
                </a>
                <a
                  href={buildWhatsAppUrl(
                    lead,
                    settings.whatsappTemplate,
                    settings.defaultCountryCode
                  )}
                  target="_blank"
                  rel="noreferrer"
                  onClick={() => onWhatsAppLead(lead)}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  <MessageCircle className="h-3.5 w-3.5" />
                  WhatsApp
                </a>
                {(lead.googleMapsUrl || (lead.lat !== null && lead.lng !== null)) && (
                  <a
                    href={
                      lead.googleMapsUrl ||
                      buildGoogleMapsDirectionsUrl(lead.lat as number, lead.lng as number)
                    }
                    target="_blank"
                    rel="noreferrer"
                    title="Open Shop Location on Google Maps"
                    className="inline-flex items-center justify-center gap-1 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-100"
                  >
                    <MapPin className="h-3.5 w-3.5" />
                    Shop Map
                  </a>
                )}
                {lead.preparedWebsiteUrl && (
                  <a
                    href={lead.preparedWebsiteUrl}
                    target="_blank"
                    rel="noreferrer"
                    title="Open Prepared Website"
                    className="inline-flex items-center justify-center gap-1 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                  >
                    <Globe className="h-3.5 w-3.5" />
                    Website
                  </a>
                )}
                {onMarkShopVisit && (
                  <button
                    type="button"
                    onClick={() => onMarkShopVisit(lead)}
                    title="Mark On-Location Shop Visit Attendance"
                    className="inline-flex items-center justify-center rounded-xl border border-teal-200 bg-teal-50 px-3 py-2 text-xs font-semibold text-teal-800 hover:bg-teal-100"
                  >
                    Mark Visit
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onSelectLead(lead)}
                  className="inline-flex items-center justify-center rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                >
                  Details
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
