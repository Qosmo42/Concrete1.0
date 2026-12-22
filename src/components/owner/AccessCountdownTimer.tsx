import React, { useEffect, useState } from 'react';
import { Clock, Infinity as InfinityIcon, AlertTriangle } from 'lucide-react';
import type { SubscriptionRecord } from '../../types/models';
import { formatDateTime } from '../../lib/formatters';

export interface RemainingTimeParts {
  expired: boolean;
  unlimited: boolean;
  totalMs: number;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  urgency: 'normal' | 'soon' | 'expired' | 'unlimited';
}

export function computeRemainingTime(
  subscription: SubscriptionRecord | null | undefined,
  nowMs: number = Date.now()
): RemainingTimeParts {
  if (!subscription) {
    return {
      expired: false,
      unlimited: true,
      totalMs: Infinity,
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
      urgency: 'unlimited',
    };
  }

  if (subscription.isUnlimited) {
    return {
      expired: false,
      unlimited: true,
      totalMs: Infinity,
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
      urgency: 'unlimited',
    };
  }

  const expiryMs = new Date(subscription.expiryDate).getTime();
  if (subscription.status === 'expired' || !Number.isFinite(expiryMs) || expiryMs <= nowMs) {
    return {
      expired: true,
      unlimited: false,
      totalMs: 0,
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
      urgency: 'expired',
    };
  }

  const totalMs = Math.max(0, expiryMs - nowMs);
  const totalSeconds = Math.floor(totalMs / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const urgency = totalMs <= 72 * 3600 * 1000 ? 'soon' : 'normal';

  return {
    expired: false,
    unlimited: false,
    totalMs,
    days,
    hours,
    minutes,
    seconds,
    urgency,
  };
}

export function useAccessCountdown(
  subscription: SubscriptionRecord | null | undefined
): RemainingTimeParts {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const needsTick = Boolean(
    subscription &&
      !subscription.isUnlimited &&
      subscription.status !== 'expired' &&
      Number.isFinite(new Date(subscription.expiryDate).getTime())
  );

  useEffect(() => {
    if (!needsTick) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(id);
  }, [needsTick]);

  return computeRemainingTime(subscription, nowMs);
}

const pad2 = (n: number) => String(n).padStart(2, '0');

export function formatCountdownCompact(parts: RemainingTimeParts): string {
  if (parts.unlimited) return 'Unlimited';
  if (parts.expired) return '00d 00h 00m 00s';
  if (parts.days > 0) {
    return `${parts.days}d ${pad2(parts.hours)}h ${pad2(parts.minutes)}m ${pad2(parts.seconds)}s`;
  }
  return `${pad2(parts.hours)}h ${pad2(parts.minutes)}m ${pad2(parts.seconds)}s`;
}

interface AccessCountdownTimerProps {
  subscription: SubscriptionRecord | null | undefined;
  variant: 'header' | 'sidebar' | 'banner';
}

export const AccessCountdownTimer: React.FC<AccessCountdownTimerProps> = ({
  subscription,
  variant,
}) => {
  const parts = useAccessCountdown(subscription);

  if (!subscription) return null;

  const palette =
    parts.urgency === 'expired'
      ? {
          bg: 'bg-[#FFF5F5]',
          border: 'border-[#E7B8B2]',
          text: 'text-[#9B3426]',
          sub: 'text-[#B54C3E]',
        }
      : parts.urgency === 'soon'
      ? {
          bg: 'bg-[#FFF9F2]',
          border: 'border-[#EAD4BA]',
          text: 'text-[#B45309]',
          sub: 'text-[#92400E]',
        }
      : {
          bg: 'bg-[#F3F9F5]',
          border: 'border-[#CFE4D7]',
          text: 'text-[#23593D]',
          sub: 'text-[#2E6F4E]',
        };

  if (variant === 'header') {
    return (
      <div
        className={`hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-semibold whitespace-nowrap ${palette.bg} ${palette.border} ${palette.text}`}
        title={
          parts.unlimited
            ? 'Unlimited access'
            : `Valid until ${formatDateTime(subscription.expiryDate)}`
        }
      >
        {parts.unlimited ? (
          <InfinityIcon className="w-3.5 h-3.5 shrink-0" />
        ) : parts.expired ? (
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
        ) : (
          <Clock className="w-3.5 h-3.5 shrink-0" />
        )}
        <span className="font-mono tabular-nums">{formatCountdownCompact(parts)}</span>
      </div>
    );
  }

  if (variant === 'sidebar') {
    return (
      <div className={`rounded-xl border px-3 py-2.5 ${palette.bg} ${palette.border}`}>
        <div className={`flex items-center gap-1.5 text-[11px] font-semibold ${palette.sub}`}>
          {parts.unlimited ? (
            <InfinityIcon className="w-3.5 h-3.5 shrink-0" />
          ) : (
            <Clock className="w-3.5 h-3.5 shrink-0" />
          )}
          <span className="truncate">
            {parts.expired ? 'Access Expired' : 'Remaining Access'}
          </span>
        </div>
        <p className={`font-mono text-xs font-bold mt-1 tabular-nums ${palette.text}`}>
          {formatCountdownCompact(parts)}
        </p>
        {!parts.unlimited && (
          <p className={`text-[10px] mt-0.5 truncate ${palette.sub}`}>
            Until {formatDateTime(subscription.expiryDate)}
          </p>
        )}
      </div>
    );
  }

  return (
    <div
      className={`rounded-2xl border px-4 py-3.5 flex flex-wrap items-center justify-between gap-3 ${palette.bg} ${palette.border}`}
    >
      <div className="flex items-center gap-3 min-w-0">
        <span
          className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 bg-white border ${palette.border} ${palette.text}`}
        >
          {parts.unlimited ? (
            <InfinityIcon className="w-4 h-4" />
          ) : parts.expired ? (
            <AlertTriangle className="w-4 h-4" />
          ) : (
            <Clock className="w-4 h-4" />
          )}
        </span>
        <div className="min-w-0">
          <p className={`text-xs font-semibold ${palette.text}`}>
            {parts.unlimited
              ? 'Unlimited Cafe Access'
              : parts.expired
              ? 'Access Duration Expired'
              : `Active Access${subscription.durationLabel ? ` · ${subscription.durationLabel}` : ''}`}
          </p>
          <p className={`text-[11px] mt-0.5 ${palette.sub}`}>
            {parts.unlimited
              ? 'Your cafe has no expiry date set by Admin.'
              : parts.expired
              ? 'Please contact Admin to renew your duration.'
              : `Valid until ${formatDateTime(subscription.expiryDate)}`}
          </p>
        </div>
      </div>

      {!parts.unlimited && (
        <div className="flex items-center gap-1.5 shrink-0">
          {[
            { label: 'D', value: String(parts.days).padStart(2, '0') },
            { label: 'H', value: pad2(parts.hours) },
            { label: 'M', value: pad2(parts.minutes) },
            { label: 'S', value: pad2(parts.seconds) },
          ].map((seg) => (
            <div
              key={seg.label}
              className={`min-w-[46px] px-2 py-1.5 rounded-lg bg-white border text-center ${palette.border}`}
            >
              <p className={`font-mono text-sm font-bold leading-none tabular-nums ${palette.text}`}>
                {seg.value}
              </p>
              <p className={`text-[9px] font-semibold mt-0.5 ${palette.sub}`}>{seg.label}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
