import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Radio,
  RefreshCw,
  X,
} from 'lucide-react';
import type { SourceStatus } from '../types';
import { getClientFallbackEngineStats, isStaticHostResponse } from '../utils/clientBrowserEngine';

interface CustomEngineStatsResponse {
  sources?: SourceStatus[];
}

interface SourcesModalProps {
  isOpen: boolean;
  sources: SourceStatus[];
  onClose: () => void;
}

type ModalTab = 'overview' | 'openapi';

interface OpenApiV1Engines {
  openSourceLicense: string;
  totalActiveJobs: number;
  countsByPlatform: Record<string, number>;
}

export function SourcesModal({ isOpen, sources, onClose }: SourcesModalProps) {
  const [activeTab, setActiveTab] = useState<ModalTab>('overview');
  const [engineStats, setEngineStats] = useState<CustomEngineStatsResponse | null>(null);
  const [openApiStats, setOpenApiStats] = useState<OpenApiV1Engines | null>(null);
  const [loadingStats, setLoadingStats] = useState(false);
  const [statsError, setStatsError] = useState<string | null>(null);

  const loadEngineStats = useCallback(async () => {
    setLoadingStats(true);
    setStatsError(null);
    try {
      const res = await fetch('/api/engines/custom', { cache: 'no-store' });
      if (isStaticHostResponse(res)) {
        setEngineStats(getClientFallbackEngineStats());
        return;
      }
      if (!res.ok) {
        setStatsError(`Unable to load engine status (HTTP ${res.status}).`);
        return;
      }
      const data = (await res.json()) as CustomEngineStatsResponse;
      setEngineStats(data);
      fetch('/api/v1/engines', { cache: 'no-store' })
        .then((r) => (r.ok && !isStaticHostResponse(r) ? r.json() : null))
        .then((d: OpenApiV1Engines | null) => {
          if (d) setOpenApiStats(d);
        })
        .catch(() => {});
    } catch {
      setEngineStats(getClientFallbackEngineStats());
    } finally {
      setLoadingStats(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen) {
      void loadEngineStats();
    }
  }, [isOpen, loadEngineStats]);

  if (!isOpen) return null;

  return (
    <div className="backdrop-overlay" onClick={onClose}>
      <div
        className="glass-3d-strong modal-card"
        style={{ width: 'min(680px, 100%)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Radio size={20} color="#34d399" />
            <div>
              <h2 style={{ margin: 0, fontSize: '1.08rem', fontWeight: 800 }}>
                Pulse36 Autopilot Engine
              </h2>
              <p style={{ margin: 0, fontSize: '0.75rem', color: 'var(--ink-muted)' }}>
                100% automatic 4-hour sweeps across open portals &amp; career pages · Auto-expires at 36h
              </p>
            </div>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close engine modal">
            <X size={16} />
          </button>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
          <button
            type="button"
            className={`strip-pill ${activeTab === 'overview' ? 'active' : ''}`}
            onClick={() => setActiveTab('overview')}
          >
            Autopilot Status
          </button>
          <button
            type="button"
            className={`strip-pill ${activeTab === 'openapi' ? 'active' : ''}`}
            onClick={() => setActiveTab('openapi')}
          >
            Open-Source API v1
          </button>
        </div>

        {activeTab === 'overview' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div
              style={{
                padding: '9px 12px',
                borderRadius: 12,
                border: '1px solid rgba(52, 211, 153, 0.28)',
                background: 'rgba(16, 185, 129, 0.08)',
                fontSize: '0.76rem',
                color: '#6ee7b7',
                fontWeight: 600,
              }}
            >
              Autopilot Running: Server crawls every 4 hours automatically with zero setup required, removes expired (&gt;36h) posts every 60s, and updates open tabs automatically.
            </div>

            {(() => {
              const displaySources = sources.length > 0 ? sources : engineStats?.sources || [];
              if (loadingStats && displaySources.length === 0) {
                return (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '14px 12px', fontSize: '0.82rem', color: 'var(--ink-secondary)' }}>
                    <RefreshCw size={14} className="spin" color="#38bdf8" />
                    Loading autopilot engine status…
                  </div>
                );
              }
              if (statsError && displaySources.length === 0) {
                return (
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, padding: '12px', borderRadius: 12, border: '1px solid rgba(251, 113, 133, 0.35)', background: 'rgba(251, 113, 133, 0.08)', fontSize: '0.8rem', color: '#fda4af' }}>
                    <span>{statsError}</span>
                    <button type="button" className="btn-ghost" onClick={() => void loadEngineStats()}>
                      <RefreshCw size={12} /> Retry
                    </button>
                  </div>
                );
              }
              return (
                <div style={{ display: 'grid', gap: 8 }}>
                  {displaySources.map((s) => (
                    <div
                      key={s.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 10,
                        padding: '9px 12px',
                        borderRadius: 12,
                        border: '1px solid rgba(148,163,184,0.16)',
                        background: 'rgba(255,255,255,0.03)',
                      }}
                    >
                      <div>
                        <div style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--ink-primary)' }}>{s.name}</div>
                        <div style={{ fontSize: '0.73rem', color: 'var(--ink-muted)' }}>{s.note}</div>
                      </div>
                      <span className="ttl-pill ttl-safe" style={{ flexShrink: 0 }}>
                        <CheckCircle2 size={11} /> Auto · Live
                      </span>
                    </div>
                  ))}
                </div>
              );
            })()}
          </div>
        )}

        {activeTab === 'openapi' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div
              style={{
                padding: '10px 12px',
                borderRadius: 12,
                border: '1px solid rgba(56, 189, 248, 0.28)',
                background: 'rgba(56, 189, 248, 0.06)',
                fontSize: '0.76rem',
                color: '#bae6fd',
                lineHeight: 1.45,
              }}
            >
              <strong>MIT Open-Source Jobs API (`/api/v1`)</strong> — Self-hosted REST + OpenAPI 3.1 endpoints combining LinkedIn India, Shine.com, 227+ ATS career portals, open RSS/JSON feeds, and automatic Google Jobs bridge results.
            </div>

            {openApiStats && (
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {Object.entries(openApiStats.countsByPlatform).map(([plat, cnt]) => (
                  <span key={plat} className="ttl-pill ttl-safe">
                    {plat}: {cnt}
                  </span>
                ))}
              </div>
            )}

            <div style={{ display: 'grid', gap: 8 }}>
              {[
                { label: 'All <36h Verified Jobs', path: '/api/v1/jobs?city=All%20India&limit=50' },
                { label: 'LinkedIn India Feed', path: '/api/v1/jobs/platform/linkedin' },
                { label: 'Naukri Feed', path: '/api/v1/jobs/platform/naukri' },
                { label: 'Glassdoor Feed', path: '/api/v1/jobs/platform/glassdoor' },
                { label: 'Direct ATS Career Portals', path: '/api/v1/jobs/platform/direct-ats' },
                { label: 'Live Engine Metrics', path: '/api/v1/engines' },
                { label: 'OpenAPI 3.1 Specification', path: '/api/v1/openapi.json' },
              ].map((ep) => (
                <a
                  key={ep.path}
                  href={ep.path}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    padding: '8px 12px',
                    borderRadius: 10,
                    border: '1px solid rgba(148,163,184,0.16)',
                    background: 'rgba(255,255,255,0.03)',
                    color: 'var(--ink-primary)',
                    textDecoration: 'none',
                    fontSize: '0.78rem',
                  }}
                >
                  <span style={{ fontWeight: 700 }}>{ep.label}</span>
                  <code className="mono" style={{ fontSize: '0.72rem', color: '#38bdf8' }}>
                    GET {ep.path}
                  </code>
                </a>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
