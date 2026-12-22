import type { ReactNode } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Clock, Info, X } from 'lucide-react';
import { humanizeLabel } from '../lib/api';

export function PageHeading({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between pb-4 mb-5 border-b border-[#E2E6EA]">
      <div className="min-w-0">
        <h1 className="text-[22px] font-semibold tracking-tight text-[#202C39] leading-snug">{title}</h1>
        {subtitle && <p className="mt-1 text-[13px] text-[#64748B] max-w-3xl leading-relaxed">{subtitle}</p>}
      </div>
      {action && <div className="flex flex-wrap items-center gap-2 shrink-0">{action}</div>}
    </div>
  );
}

export function MetricTile({
  label,
  value,
  hint,
  tone = 'default',
}: {
  label: string;
  value: string | number;
  hint?: string;
  tone?: 'default' | 'blue' | 'success' | 'warning' | 'danger';
}) {
  const valueColor =
    tone === 'blue'
      ? 'text-[#2865A6]'
      : tone === 'success'
        ? 'text-[#49836C]'
        : tone === 'warning'
          ? 'text-[#BD8B3F]'
          : tone === 'danger'
            ? 'text-[#B94D4D]'
            : 'text-[#202C39]';

  return (
    <div className="bg-white border border-[#E2E6EA] rounded-md px-4 py-3.5">
      <div className="text-[12px] font-medium text-[#64748B]">{label}</div>
      <div className={`mt-1.5 font-mono text-[22px] font-semibold tabular-nums leading-tight ${valueColor}`}>
        {value}
      </div>
      {hint && <div className="mt-1 text-[11px] text-[#64748B]">{hint}</div>}
    </div>
  );
}

export function StatusText({ value }: { value: string }) {
  const normalized = value.toLowerCase();
  let color = 'text-[#64748B]';
  let Icon = Info;

  if (
    [
      'verified',
      'approved',
      'approved_for_export',
      'completed',
      'success',
      'active',
      'current',
      'observed',
      'investigator_confirmed',
    ].includes(normalized)
  ) {
    color = 'text-[#49836C]';
    Icon = CheckCircle2;
  } else if (
    [
      'critical',
      'high',
      'mismatch',
      'denied',
      'error',
      'elevated',
      'rejected',
      'conflict',
      'alert',
      'quarantined',
      'failed',
    ].includes(normalized)
  ) {
    color = 'text-[#B94D4D]';
    Icon = AlertCircle;
  } else if (
    [
      'pending',
      'pending_review',
      'needs_verification',
      'warning',
      'suspicious',
      'triage',
      'awaiting_approval',
      'duplicate_suspected',
      'repeated_beneficiary',
      'unusual_pattern',
      'medium',
    ].includes(normalized)
  ) {
    color = 'text-[#996D27]';
    Icon = AlertTriangle;
  } else if (['under_investigation', 'in_progress', 'report_draft', 'draft', 'in_review', 'open', 'running'].includes(normalized)) {
    color = 'text-[#2865A6]';
    Icon = Clock;
  }

  return (
    <span className={`inline-flex items-center gap-1.5 text-[12px] font-medium whitespace-nowrap ${color}`}>
      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{humanizeLabel(value)}</span>
    </span>
  );
}

export function FilterTabs<T extends string>({
  items,
  active,
  onChange,
  variant = 'underline',
}: {
  items: Array<{ key: T; label: string }>;
  active: T;
  onChange: (key: T) => void;
  variant?: 'underline' | 'segmented';
}) {
  if (variant === 'segmented') {
    return (
      <div className="inline-flex items-center gap-0.5 p-0.5 bg-[#EAECEF] border border-[#E2E6EA] rounded-md overflow-x-auto max-w-full">
        {items.map((item) => {
          const isActive = item.key === active;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => onChange(item.key)}
              className={`px-3 py-1.5 text-[12px] font-medium rounded-[4px] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isActive ? 'bg-white text-[#202C39] shadow-[0_1px_2px_rgba(23,43,67,0.06)]' : 'text-[#64748B] hover:text-[#202C39]'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div className="border-b border-[#E2E6EA] overflow-x-auto">
      <div className="flex items-center gap-1 -mb-px min-w-max">
        {items.map((item) => {
          const isActive = item.key === active;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => onChange(item.key)}
              className={`px-3.5 py-2.5 text-[13px] font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isActive
                  ? 'border-[#2865A6] text-[#2865A6]'
                  : 'border-transparent text-[#64748B] hover:text-[#202C39] hover:border-[#CBD5E1]'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function ErrorBanner({ message, onDismiss }: { message: string; onDismiss?: () => void }) {
  return (
    <div className="flex items-start justify-between gap-3 bg-[#FDF4F4] border border-[#EBCACA] rounded-md px-4 py-3 text-[13px] text-[#7D2E2E] mb-4" role="alert">
      <div className="flex items-start gap-2.5">
        <AlertCircle className="w-4 h-4 text-[#B94D4D] shrink-0 mt-0.5" />
        <span>{message}</span>
      </div>
      {onDismiss && (
        <button type="button" onClick={onDismiss} className="text-[#9E5252] hover:text-[#7D2E2E] cursor-pointer" aria-label="Dismiss error">
          <X className="w-4 h-4" />
        </button>
      )}
    </div>
  );
}

export function NoticeBanner({ title, message }: { title?: string; message: string }) {
  return (
    <div className="flex items-start gap-2.5 bg-[#F0F5FA] border border-[#D4E2F0] rounded-md px-4 py-2.5 text-[12px] text-[#35506D] mb-4">
      <Info className="w-4 h-4 text-[#2865A6] shrink-0 mt-0.5" />
      <p className="leading-relaxed">
        {title && <strong className="font-semibold text-[#172B43] mr-1.5">{title}:</strong>}
        {message}
      </p>
    </div>
  );
}

export function SuccessBanner({ message, onDismiss }: { message: string; onDismiss?: () => void }) {
  return (
    <div className="flex items-start justify-between gap-3 bg-[#F1F7F4] border border-[#C6DDD3] rounded-md px-4 py-2.5 text-[12px] text-[#2F5C4A] mb-4">
      <div className="flex items-center gap-2">
        <CheckCircle2 className="w-4 h-4 text-[#49836C] shrink-0" />
        <span>{message}</span>
      </div>
      {onDismiss && (
        <button type="button" onClick={onDismiss} className="text-[#49836C] hover:text-[#2F5C4A] cursor-pointer" aria-label="Dismiss message">
          <X className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="border border-dashed border-[#CBD5E1] rounded-md px-6 py-10 text-center bg-white">
      <h3 className="text-[14px] font-semibold text-[#202C39]">{title}</h3>
      <p className="mt-1 text-[13px] text-[#64748B] max-w-md mx-auto">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function LoadingRows({ count = 4 }: { count?: number }) {
  return (
    <div className="space-y-2 animate-pulse" aria-label="Loading">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="h-11 bg-[#EAECEF] border border-[#E2E6EA] rounded-md" />
      ))}
    </div>
  );
}

export function PrimaryButton({
  children,
  onClick,
  type = 'button',
  disabled = false,
  className = '',
}: {
  children: ReactNode;
  onClick?: () => void;
  type?: 'button' | 'submit';
  disabled?: boolean;
  className?: string;
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-[12px] font-medium rounded-md bg-[#2865A6] text-white hover:bg-[#1F538C] transition-colors disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer ${className}`}
    >
      {children}
    </button>
  );
}

export function SecondaryButton({
  children,
  onClick,
  type = 'button',
  disabled = false,
  className = '',
}: {
  children: ReactNode;
  onClick?: () => void;
  type?: 'button' | 'submit';
  disabled?: boolean;
  className?: string;
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 text-[12px] font-medium rounded-md bg-white text-[#202C39] border border-[#D4DBE2] hover:bg-[#F5F6F7] transition-colors disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer ${className}`}
    >
      {children}
    </button>
  );
}

export function ToastNotice({
  message,
  tone = 'success',
  onClose,
}: {
  message: string;
  tone?: 'success' | 'error';
  onClose: () => void;
}) {
  const styles =
    tone === 'error'
      ? 'bg-[#FDF4F4] border-[#EBCACA] text-[#7D2E2E]'
      : 'bg-[#172B43] border-[#233D59] text-white';

  return (
    <div
      role="status"
      className={`fixed bottom-5 right-5 z-50 flex items-center gap-3 px-4 py-3 rounded-md border text-[13px] shadow-md max-w-sm no-print ${styles}`}
    >
      {tone === 'error' ? (
        <AlertCircle className="w-4 h-4 text-[#B94D4D] shrink-0" />
      ) : (
        <CheckCircle2 className="w-4 h-4 text-[#6FB599] shrink-0" />
      )}
      <span className="leading-snug">{message}</span>
      <button type="button" onClick={onClose} className="opacity-70 hover:opacity-100 cursor-pointer ml-1" aria-label="Close notification">
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}
