import React, { useEffect, useState } from 'react';
import {
  Calendar,
  Check,
  Edit3,
  ExternalLink,
  Globe,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '../api';
import {
  LEAD_STATUSES,
  PRIORITY_COLORS,
  STATUS_COLORS,
  buildGoogleMapsDirectionsUrl,
  buildTelUrl,
  buildWhatsAppUrl,
  type Activity,
  type AppSettings,
  type Lead,
  type LeadStatus,
} from '../types';

interface LeadDetailDrawerProps {
  lead: Lead | null;
  settings: AppSettings;
  onClose: () => void;
  onEdit: (lead: Lead) => void;
  onDelete: (lead: Lead) => Promise<void>;
  onStatusChange: (lead: Lead, status: LeadStatus) => Promise<void>;
  onActivityLogged: () => Promise<void>;
}

export const LeadDetailDrawer: React.FC<LeadDetailDrawerProps> = ({
  lead,
  settings,
  onClose,
  onEdit,
  onDelete,
  onStatusChange,
  onActivityLogged,
}) => {
  const [activities, setActivities] = useState<Activity[]>([]);
  const [noteText, setNoteText] = useState('');
  const [noteType, setNoteType] = useState<'note' | 'call' | 'meeting'>('note');
  const [submitting, setSubmitting] = useState(false);
  const [pendingStatus, setPendingStatus] = useState<LeadStatus>('New');
  const [savingStatus, setSavingStatus] = useState(false);

  useEffect(() => {
    if (!lead) return;
    setPendingStatus(lead.status);
    api
      .getLead(lead.id)
      .then((res) => setActivities(res.activities))
      .catch(() => setActivities([]));
  }, [lead]);

  if (!lead) return null;

  const logAndRefresh = async (
    type: Activity['type'],
    summary: string,
    details = ''
  ) => {
    await api.logActivity(lead.id, { type, summary, details });
    const res = await api.getLead(lead.id);
    setActivities(res.activities);
    await onActivityLogged();
  };

  const handleAddActivity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteText.trim()) return;
    setSubmitting(true);
    try {
      await logAndRefresh(noteType, noteText.trim());
      setNoteText('');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (
      window.confirm(
        `Delete lead "${lead.name}" (${lead.company || lead.phone})?`
      )
    ) {
      await onDelete(lead);
      onClose();
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/45 backdrop-blur-xs">
      <div className="flex h-full w-full max-w-lg flex-col bg-white shadow-2xl">
        {/* Top Bar */}
        <div className="flex items-start justify-between border-b border-slate-100 bg-[#0B2545] px-5 py-4 text-white">
          <div>
            <div className="flex items-center gap-2">
              <span className="rounded-md bg-white/15 px-2 py-0.5 font-mono text-xs font-bold text-sky-200">
                #{lead.id}
              </span>
              <h2 className="text-lg font-bold">{lead.name}</h2>
              <span
                className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                  PRIORITY_COLORS[lead.priority]
                }`}
              >
                {lead.priority}
              </span>
            </div>
            <p className="text-xs text-sky-200">
              {lead.company || 'Individual Client'} • {lead.serviceInterest}
            </p>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onEdit(lead)}
              title="Modify Lead"
              className="rounded-xl p-2 text-sky-200 hover:bg-white/10 hover:text-white"
            >
              <Edit3 className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={handleDelete}
              title="Delete Lead"
              className="rounded-xl p-2 text-rose-300 hover:bg-white/10 hover:text-rose-200"
            >
              <Trash2 className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl p-2 text-slate-300 hover:bg-white/10 hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Primary Action Buttons: Call, WhatsApp, Directions */}
          <div className="grid grid-cols-3 gap-2.5">
            <a
              href={buildTelUrl(lead.phone)}
              onClick={() =>
                logAndRefresh('call', `Called ${lead.phone}`, 'Initiated phone call')
              }
              className="flex flex-col items-center justify-center gap-1 rounded-2xl bg-blue-600 px-3 py-3 text-xs font-semibold text-white shadow-sm hover:bg-blue-700"
            >
              <Phone className="h-5 w-5" />
              Call Now
            </a>
            <a
              href={buildWhatsAppUrl(
                lead,
                settings.whatsappTemplate,
                settings.defaultCountryCode
              )}
              target="_blank"
              rel="noreferrer"
              onClick={() =>
                logAndRefresh(
                  'whatsapp',
                  `Sent WhatsApp to ${lead.whatsapp || lead.phone}`,
                  'Opened WhatsApp chat with template'
                )
              }
              className="flex flex-col items-center justify-center gap-1 rounded-2xl bg-emerald-600 px-3 py-3 text-xs font-semibold text-white shadow-sm hover:bg-emerald-700"
            >
              <MessageCircle className="h-5 w-5" />
              WhatsApp
            </a>
            {lead.googleMapsUrl || (lead.lat !== null && lead.lng !== null) ? (
              <a
                href={
                  lead.googleMapsUrl ||
                  buildGoogleMapsDirectionsUrl(lead.lat as number, lead.lng as number)
                }
                target="_blank"
                rel="noreferrer"
                className="flex flex-col items-center justify-center gap-1 rounded-2xl border border-amber-200 bg-amber-50 px-3 py-3 text-xs font-semibold text-amber-800 hover:bg-amber-100"
              >
                <ExternalLink className="h-5 w-5 text-amber-600" />
                Shop Map
              </a>
            ) : (
              <button
                type="button"
                onClick={() => onEdit(lead)}
                className="flex flex-col items-center justify-center gap-1 rounded-2xl border border-dashed border-slate-300 bg-slate-50 px-3 py-3 text-xs font-semibold text-slate-500 hover:bg-slate-100"
              >
                <MapPin className="h-5 w-5" />
                Set Map Pin
              </button>
            )}
          </div>

          {lead.preparedWebsiteUrl && (
            <a
              href={lead.preparedWebsiteUrl}
              target="_blank"
              rel="noreferrer"
              className="flex items-center justify-between rounded-2xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-xs font-bold text-indigo-800 hover:bg-indigo-100"
            >
              <span className="flex items-center gap-2">
                <Globe className="h-4 w-4 text-indigo-600" />
                Open Prepared Website
              </span>
              <span className="truncate max-w-[200px] font-mono text-[11px] font-normal text-indigo-600">
                {lead.preparedWebsiteUrl}
              </span>
            </a>
          )}

          {/* Pipeline Status Stepper */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Pipeline Stage
              </h3>
              {pendingStatus !== lead.status && (
                <button
                  type="button"
                  disabled={savingStatus}
                  onClick={async () => {
                    setSavingStatus(true);
                    try {
                      await onStatusChange(lead, pendingStatus);
                    } finally {
                      setSavingStatus(false);
                    }
                  }}
                  className="inline-flex items-center gap-1 rounded-full bg-[#0B2545] px-3 py-1 text-xs font-bold text-white hover:bg-[#133866] disabled:opacity-50"
                >
                  <Check className="h-3.5 w-3.5" />
                  {savingStatus ? 'Saving...' : 'Save Status'}
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {LEAD_STATUSES.map((st) => {
                const active = pendingStatus === st;
                return (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setPendingStatus(st)}
                    className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
                      active
                        ? `${STATUS_COLORS[st].bg} ${STATUS_COLORS[st].text} ring-2 ring-blue-500/30`
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {st}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Contact & Deal Info */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-2.5 text-sm">
            <div className="flex items-center gap-2 text-xs text-slate-700">
              <Phone className="h-4 w-4 text-slate-400" />
              <span>{lead.phone}</span>
              {lead.whatsapp && lead.whatsapp !== lead.phone && (
                <span className="text-emerald-700">(WA: {lead.whatsapp})</span>
              )}
            </div>
            {lead.email && (
              <div className="flex items-center gap-2 text-xs text-slate-700">
                <Mail className="h-4 w-4 text-slate-400" />
                <span>{lead.email}</span>
              </div>
            )}
            {(lead.address || lead.city) && (
              <div className="flex items-center gap-2 text-xs text-slate-700">
                <MapPin className="h-4 w-4 text-slate-400" />
                <span>
                  {[lead.address, lead.city].filter(Boolean).join(', ')}
                </span>
              </div>
            )}
            {lead.nextFollowUp && (
              <div className="flex items-center gap-2 text-xs text-amber-700 font-medium">
                <Calendar className="h-4 w-4" />
                <span>Next Follow-up: {lead.nextFollowUp}</span>
              </div>
            )}
            {lead.notes && (
              <p className="border-t border-slate-200 pt-2 text-xs text-slate-600">
                {lead.notes}
              </p>
            )}
          </div>

          {/* Log Activity Form */}
          <form onSubmit={handleAddActivity} className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Log Interaction
              </h3>
              <div className="flex gap-1">
                {(['note', 'call', 'meeting'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setNoteType(t)}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold capitalize ${
                      noteType === t
                        ? 'bg-[#0B2545] text-white'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={noteText}
                onChange={(e) => setNoteText(e.target.value)}
                placeholder={`Add a ${noteType} summary...`}
                className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-500"
              />
              <button
                type="submit"
                disabled={submitting || !noteText.trim()}
                className="inline-flex items-center gap-1 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                <Plus className="h-4 w-4" />
                Log
              </button>
            </div>
          </form>

          {/* Activity Timeline */}
          <div>
            <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-500">
              Activity Timeline
            </h3>
            <div className="space-y-2.5">
              {activities.length === 0 ? (
                <p className="text-xs text-slate-400">No activities recorded yet.</p>
              ) : (
                activities.map((act) => (
                  <div
                    key={act.id}
                    className="rounded-xl border border-slate-100 bg-slate-50/70 px-3.5 py-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-800">
                        {act.summary}
                      </span>
                      <span className="rounded-md bg-white px-1.5 py-0.5 text-[10px] font-medium uppercase text-slate-500 border border-slate-200">
                        {act.type.replace('_', ' ')}
                      </span>
                    </div>
                    {act.details && (
                      <p className="mt-0.5 text-xs text-slate-500">{act.details}</p>
                    )}
                    <p className="mt-1 text-[10px] text-slate-400">
                      {new Date(act.createdAt).toLocaleString()}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
