import React from 'react';
import { STATUS_LABELS, type SignerStatus, type SignuDocStatus } from '../../services/signudoc';

const DOC_STYLES: Record<SignuDocStatus, string> = {
  draft: 'bg-slate-100 text-slate-600',
  sent: 'bg-sky-100 text-sky-700',
  in_progress: 'bg-amber-100 text-amber-700',
  completed: 'bg-emerald-100 text-emerald-700',
  declined: 'bg-rose-100 text-rose-700',
  cancelled: 'bg-slate-200 text-slate-600',
  expired: 'bg-orange-100 text-orange-700',
};
const SIGNER_STYLES: Record<SignerStatus, string> = {
  pending: 'bg-slate-100 text-slate-500',
  notified: 'bg-sky-100 text-sky-700',
  viewed: 'bg-amber-100 text-amber-700',
  signed: 'bg-emerald-100 text-emerald-700',
  declined: 'bg-rose-100 text-rose-700',
};

export const DocStatusBadge: React.FC<{ status: SignuDocStatus }> = ({ status }) => (
  <span className={`inline-block px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wide ${DOC_STYLES[status]}`}>{STATUS_LABELS[status]}</span>
);
export const SignerStatusBadge: React.FC<{ status: SignerStatus }> = ({ status }) => (
  <span className={`inline-block px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wide ${SIGNER_STYLES[status]}`}>{status}</span>
);
