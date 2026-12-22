import { useEffect, useState } from 'react';
import { ArrowUpRight, Bookmark, ChevronLeft, ChevronRight, Clock, Pause, Play, Share2, ShieldCheck, Sparkles } from 'lucide-react';
import type { CompanyCategory, RankedJob } from '../types';
import { formatPostedAgo, formatRemainingTtl, getTtlClass } from '../utils/time';
import { CompanyAbstractMark, PlatformMark } from './AbstractLogo';

interface SpotlightCarouselProps {
  jobs: RankedJob[];
  now: number;
  savedIds: Set<string>;
  onInspect: (job: RankedJob) => void;
  onToggleSave: (job: RankedJob) => void;
  onShare: (job: RankedJob) => void;
}

const CYCLE_DURATION_MS = 30_000;
const TICK_MS = 250;

const CATEGORY_UI: Record<CompanyCategory, { label: string; cls: string }> = {
  product: { label: 'Product-Based', cls: 'cat-badge-product' },
  service: { label: 'Service-Based', cls: 'cat-badge-service' },
  startup: { label: 'Startup', cls: 'cat-badge-startup' },
};

export function SpotlightCarousel({
  jobs,
  now,
  savedIds,
  onInspect,
  onToggleSave,
  onShare,
}: SpotlightCarouselProps) {
  const spotlightPool = jobs.slice(0, 8);
  const [index, setIndex] = useState(0);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [isHovering, setIsHovering] = useState(false);

  const safeIndex = spotlightPool.length > 0 ? index % spotlightPool.length : 0;
  const activeJob = spotlightPool[safeIndex];

  useEffect(() => {
    setIndex(0);
    setElapsedMs(0);
  }, [spotlightPool.length]);

  useEffect(() => {
    if (spotlightPool.length <= 1 || isPaused || isHovering) return;

    const timer = window.setInterval(() => {
      setElapsedMs((prev) => {
        if (prev + TICK_MS >= CYCLE_DURATION_MS) {
          setIndex((i) => (i + 1) % spotlightPool.length);
          return 0;
        }
        return prev + TICK_MS;
      });
    }, TICK_MS);

    return () => window.clearInterval(timer);
  }, [spotlightPool.length, isPaused, isHovering]);

  if (!activeJob) return null;

  const progressPct = Math.min(100, (elapsedMs / CYCLE_DURATION_MS) * 100);
  const secondsLeft = Math.max(1, Math.ceil((CYCLE_DURATION_MS - elapsedMs) / 1000));
  const isSaved = savedIds.has(activeJob.id);
  const cat = CATEGORY_UI[activeJob.companyCategory];

  const handleStep = (delta: number) => {
    setIndex((prev) => (prev + delta + spotlightPool.length) % spotlightPool.length);
    setElapsedMs(0);
  };

  return (
    <section
      className="glass-3d-strong spotlight-card"
      onMouseEnter={() => setIsHovering(true)}
      onMouseLeave={() => setIsHovering(false)}
      onClick={() => onInspect(activeJob)}
      aria-label="Live platform spotlight"
    >
      <div className="spotlight-progress-track">
        <div className="spotlight-progress-fill" style={{ width: `${progressPct}%` }} />
      </div>

      <div className="spotlight-top">
        <div className="spotlight-kicker">
          <Sparkles size={14} color="#38bdf8" />
          <span>Spotlight</span>
          <span className="mono" style={{ color: 'var(--ink-muted)' }}>
            · {safeIndex + 1}/{spotlightPool.length} ·{' '}
            {isPaused || isHovering ? 'Paused' : `${secondsLeft}s`}
          </span>
        </div>

        <div className="spotlight-controls" onClick={(e) => e.stopPropagation()}>
          <button type="button" className="icon-btn" onClick={() => handleStep(-1)} aria-label="Previous spotlight job">
            <ChevronLeft size={15} />
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={() => setIsPaused((p) => !p)}
            aria-label={isPaused ? 'Resume spotlight' : 'Pause spotlight'}
          >
            {isPaused ? <Play size={13} /> : <Pause size={13} />}
          </button>
          <button type="button" className="icon-btn" onClick={() => handleStep(1)} aria-label="Next spotlight job">
            <ChevronRight size={15} />
          </button>
        </div>
      </div>

      <div className="spotlight-body">
        <CompanyAbstractMark company={activeJob.company} domain={activeJob.companyDomain} size={48} />

        <div style={{ minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap', marginBottom: 5 }}>
            <PlatformMark platform={activeJob.platform} />
            <span className={`meta-tag ${cat.cls}`} style={{ fontSize: '0.68rem' }}>
              {cat.label}
            </span>
            <span className={`ttl-pill ${getTtlClass(activeJob.expiresAt, now)}`}>
              <Clock size={11} />
              {formatRemainingTtl(activeJob.expiresAt, now)}
            </span>
            <span className="meta-tag" style={{ color: 'var(--emerald)', background: 'var(--emerald-soft)', fontSize: '0.69rem' }}>
              <ShieldCheck size={11} /> {activeJob.authenticity.score}% Verified
            </span>
            {typeof activeJob.matchScore === 'number' && (
              <span className="match-badge">{activeJob.matchScore}% Match</span>
            )}
          </div>

          <h2 style={{ margin: '0 0 4px', fontSize: '1.08rem', fontWeight: 700, letterSpacing: '-0.015em', color: 'var(--ink-primary)' }}>
            {activeJob.title}
          </h2>
          <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--ink-muted)' }}>
            <strong style={{ color: 'var(--ink-secondary)' }}>{activeJob.company}</strong> · {activeJob.rawLocation} · Posted{' '}
            {formatPostedAgo(activeJob.postedAt, now)}
            {activeJob.salary ? ` · ${activeJob.salary}` : ''}
          </p>
        </div>

        <div
          className="spotlight-cta-col"
          style={{ display: 'flex', gap: 7, alignItems: 'center' }}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            className="icon-btn"
            onClick={() => onToggleSave(activeJob)}
            aria-label={isSaved ? 'Remove from Saved' : 'Save job'}
            style={
              isSaved
                ? { background: 'var(--accent-soft)', borderColor: 'rgba(56, 189, 248, 0.45)', color: 'var(--accent)' }
                : undefined
            }
          >
            <Bookmark size={14} fill={isSaved ? 'currentColor' : 'none'} />
          </button>
          <button type="button" className="icon-btn" onClick={() => onShare(activeJob)} aria-label="Share job">
            <Share2 size={14} />
          </button>
          <a href={activeJob.applyUrl} target="_blank" rel="noopener noreferrer" className="btn-apply">
            Apply <ArrowUpRight size={14} />
          </a>
        </div>
      </div>
    </section>
  );
}
