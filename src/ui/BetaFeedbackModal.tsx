/**
 * CircuitLoft — Lightweight Beta Feedback & Bug Report Modal
 *
 * Collects technical diagnostics (active sub-track, view mode,
 * active lab ID, viewport size, cached WebGL renderer string without opening a 2nd
 * WebGL context, browser UA, and last 5 captured runtime errors) with 1-click Copy.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { Bug, Check, Copy, ExternalLink, X } from 'lucide-react';
import { bugs, version } from '../../package.json';
import type { QualityMode } from '../engine3d/StudioEngine';
import { useStudioStore } from '../store/useStudioStore';

export interface BetaFeedbackModalProps {
  open: boolean;
  onClose: () => void;
  qualityMode: QualityMode;
}

interface CapturedRuntimeError {
  ts: string;
  kind: 'error' | 'unhandledrejection';
  message: string;
}

const FEEDBACK_ISSUES_URL = import.meta.env.VITE_ISSUES_URL || `${bugs.url}/new`;

function getCapturedErrors(): CapturedRuntimeError[] {
  if (typeof window === 'undefined') return [];
  const raw = (window as unknown as { __voltcraftRuntimeErrors?: CapturedRuntimeError[] })
    .__voltcraftRuntimeErrors;
  return Array.isArray(raw) ? raw.slice(-5) : [];
}

function getCachedWebglRenderer(): string {
  if (typeof window === 'undefined') return 'Unknown';
  const cached = (window as unknown as { __voltcraftWebglRenderer?: string })
    .__voltcraftWebglRenderer;
  return typeof cached === 'string' && cached.trim() ? cached.trim() : 'WebGL2 (Active)';
}

export const BetaFeedbackModal: React.FC<BetaFeedbackModalProps> = ({
  open,
  onClose,
  qualityMode,
}) => {
  const lang = useStudioStore((s) => s.lang);
  const theme = useStudioStore((s) => s.theme);
  const appMode = useStudioStore((s) => s.appMode);
  const activeSubTrack = useStudioStore((s) => s.activeSubTrack);
  const activeLabId = useStudioStore((s) => s.activeLabId);
  const componentCount = useStudioStore((s) => s.components.length);
  const wireCount = useStudioStore((s) => s.wires.length);

  const [notes, setNotes] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) return;
    setCopied(false);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, onClose]);

  const diagnostics = useMemo(() => {
    if (!open) return null;
    const viewport =
      typeof window !== 'undefined'
        ? `${window.innerWidth}x${window.innerHeight} @${(window.devicePixelRatio || 1).toFixed(2)}x`
        : 'unknown';
    const ua = typeof navigator !== 'undefined' ? navigator.userAgent : 'unknown';
    return {
      appVersion: `CircuitLoft ${version}`,
      timestamp: new Date().toISOString(),
      viewMode: appMode,
      subTrack: activeSubTrack,
      activeLabId: activeLabId ?? 'none',
      benchSummary: `${componentCount} parts, ${wireCount} wires`,
      lang,
      theme,
      qualityMode,
      viewport,
      webglRenderer: getCachedWebglRenderer(),
      userAgent: ua,
      recentErrors: getCapturedErrors(),
    };
  }, [open, appMode, activeSubTrack, activeLabId, componentCount, wireCount, lang, theme, qualityMode]);

  if (!open || !diagnostics) return null;

  const isFa = lang === 'fa';

  const buildReportText = (): string => {
    const lines = [
      '=== CircuitLoft Beta Diagnostic Report ===',
      `Version:        ${diagnostics.appVersion}`,
      `Timestamp:      ${diagnostics.timestamp}`,
      `View / Track:   ${diagnostics.viewMode} / ${diagnostics.subTrack}`,
      `Active Lab:     ${diagnostics.activeLabId}`,
      `Bench:          ${diagnostics.benchSummary}`,
      `UI / Quality:   lang=${diagnostics.lang}, theme=${diagnostics.theme}, quality=${diagnostics.qualityMode}`,
      `Viewport:       ${diagnostics.viewport}`,
      `WebGL Renderer: ${diagnostics.webglRenderer}`,
      `User-Agent:     ${diagnostics.userAgent}`,
      '',
      `Recent Runtime Errors (${diagnostics.recentErrors.length}):`,
      ...(diagnostics.recentErrors.length === 0
        ? ['  (none captured)']
        : diagnostics.recentErrors.map((err, idx) => `  ${idx + 1}. [${err.ts}] (${err.kind}) ${err.message}`)),
    ];
    const trimmedNotes = notes.trim();
    if (trimmedNotes) {
      lines.push('', 'User Notes:', trimmedNotes);
    }
    return lines.join('\n');
  };

  const handleCopyReport = async () => {
    const text = buildReportText();
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div
      className="vc-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={isFa ? 'گزارش باگ و بازخورد نسخه آزمایشی' : 'Beta Feedback & Bug Report'}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      data-testid="beta-feedback-modal"
    >
      <div className="vc-beta-modal">
        <header className="vc-beta-modal-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span className="vc-beta-icon-pill" aria-hidden="true">
              <Bug size={15} />
            </span>
            <div>
              <h2 className="vc-beta-modal-title">
                {isFa ? 'گزارش باگ و بازخورد (Beta)' : 'Beta Feedback & Bug Report'}
              </h2>
              <p className="vc-beta-modal-sub">
                {isFa
                  ? 'پیش از فرستادن گزارش، یادداشت‌ها و جزئیات فنی را مرور کن.'
                  : 'Review the notes and technical details before posting a report.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            className="vc-btn vc-btn-icon"
            onClick={onClose}
            aria-label={isFa ? 'بستن' : 'Close'}
            data-testid="beta-feedback-close-btn"
          >
            <X size={15} />
          </button>
        </header>

        <div className="vc-beta-modal-body vc-scroll">
          <div className="vc-beta-field">
            <label htmlFor="beta-feedback-notes" className="vc-beta-label">
              {isFa ? 'توضیح کوتاه مشکل یا پیشنهاد (اختیاری)' : 'Describe the issue or suggestion (optional)'}
            </label>
            <textarea
              id="beta-feedback-notes"
              className="vc-beta-textarea"
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={
                isFa
                  ? 'مثلاً: هنگام باز کردن شماتیک ۲بعدی در آزمایش شماره ۹...'
                  : 'e.g. Steps to reproduce, expected vs. actual behavior...'
              }
              data-testid="beta-feedback-notes"
            />
          </div>

          <div className="vc-beta-diag-card">
            <div className="vc-beta-diag-head">
              <span>{isFa ? 'خلاصهٔ عیب‌یابی فنی' : 'Diagnostic Snapshot'}</span>
              <span className="vc-badge eng-ltr" style={{ fontSize: 10 }}>
                {diagnostics.recentErrors.length} {diagnostics.recentErrors.length === 1 ? 'error' : 'errors'}
              </span>
            </div>
            <div className="vc-beta-diag-grid eng-ltr" dir="ltr">
              <div>
                <span className="k">Track / Mode</span>
                <span className="v">{diagnostics.subTrack} · {diagnostics.viewMode}</span>
              </div>
              <div>
                <span className="k">Active Lab</span>
                <span className="v">{diagnostics.activeLabId}</span>
              </div>
              <div>
                <span className="k">Viewport</span>
                <span className="v">{diagnostics.viewport}</span>
              </div>
              <div>
                <span className="k">Quality</span>
                <span className="v">{diagnostics.qualityMode} ({diagnostics.theme})</span>
              </div>
              <div className="wide">
                <span className="k">WebGL Renderer</span>
                <span className="v">{diagnostics.webglRenderer}</span>
              </div>
              <div className="wide">
                <span className="k">Recent Runtime Errors (last 5)</span>
                <span className="v">
                  {diagnostics.recentErrors.length === 0
                    ? 'None captured'
                    : diagnostics.recentErrors.map((e) => `[${e.kind}] ${e.message}`).join(' | ')}
                </span>
              </div>
            </div>
          </div>
        </div>

        <footer className="vc-beta-modal-footer">
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <a
              href={FEEDBACK_ISSUES_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="vc-btn vc-btn-surface"
              style={{ height: 30, fontSize: 11.5, textDecoration: 'none' }}
              data-testid="beta-tracker-link"
            >
              <ExternalLink size={12} />
              <span>{isFa ? 'صفحه ثبت باگ' : 'Issue Tracker'}</span>
            </a>
          </div>

          <button
            type="button"
            className="vc-btn vc-btn-primary"
            style={{ height: 32, paddingInline: 14, fontSize: 12 }}
            onClick={() => void handleCopyReport()}
            data-testid="beta-copy-report-btn"
          >
            {copied ? <Check size={14} /> : <Copy size={14} />}
            <span>
              {copied
                ? isFa
                  ? 'گزارش کپی شد!'
                  : 'Copied!'
                : isFa
                  ? 'کپی گزارش عیب‌یابی'
                  : 'Copy Diagnostic Report'}
            </span>
          </button>
        </footer>
      </div>
    </div>
  );
};
