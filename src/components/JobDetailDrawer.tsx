import { useEffect, useState } from 'react';
import { ArrowUpRight, Bookmark, Check, ChevronDown, ChevronUp, Clock, MapPin, Share2, ShieldCheck, X } from 'lucide-react';
import type { CompanyCategory, RankedJob } from '../types';
import { formatPostedAgo, formatRemainingTtl, getTtlClass } from '../utils/time';
import { CompanyAbstractMark, PlatformMark } from './AbstractLogo';

interface JobDetailDrawerProps {
  job: RankedJob | null;
  now: number;
  deptLabel: string;
  isSaved: boolean;
  onClose: () => void;
  onMarkApplied: (jobId: string) => void;
  onToggleSave: (job: RankedJob) => void;
  onShare: (job: RankedJob) => void;
}

const CATEGORY_UI: Record<CompanyCategory, { label: string; cls: string }> = {
  product: { label: 'Product-Based', cls: 'cat-badge-product' },
  service: { label: 'Service-Based', cls: 'cat-badge-service' },
  startup: { label: 'Startup', cls: 'cat-badge-startup' },
};

export function JobDetailDrawer({
  job,
  now,
  deptLabel,
  isSaved,
  onClose,
  onMarkApplied,
  onToggleSave,
  onShare,
}: JobDetailDrawerProps) {
  const [showFullJd, setShowFullJd] = useState(false);

  useEffect(() => {
    setShowFullJd(false);
  }, [job?.id]);

  if (!job) return null;
  const expired = now >= job.expiresAt;
  const matchedSet = new Set((job.matchedSkills || []).map((s) => s.toLowerCase()));
  const cat = CATEGORY_UI[job.companyCategory];
  const summary = job.jdSummary;

  return (
    <div className="drawer-overlay" onClick={onClose}>
      <aside className="drawer-panel" onClick={(e) => e.stopPropagation()} aria-label="Job description details">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <PlatformMark platform={job.platform} />
            <span className={`ttl-pill ${getTtlClass(job.expiresAt, now)}`}>
              <Clock size={11} />
              {formatRemainingTtl(job.expiresAt, now)}
            </span>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close job description">
            <X size={16} />
          </button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <CompanyAbstractMark company={job.company} domain={job.companyDomain} size={48} />
          <div>
            <h2 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 700, letterSpacing: '-0.02em', color: 'var(--ink-primary)' }}>
              {job.title}
            </h2>
            <p style={{ margin: '3px 0 0', fontSize: '0.86rem', color: 'var(--ink-muted)' }}>
              <strong style={{ color: 'var(--ink-secondary)' }}>{job.company}</strong> · Posted{' '}
              {formatPostedAgo(job.postedAt, now)}
            </p>
          </div>
        </div>

        <div className="postcard-meta">
          <span className={`meta-tag ${cat.cls}`}>{cat.label}</span>
          <span className="meta-tag">
            <MapPin size={12} /> {job.rawLocation}
          </span>
          <span className="meta-tag">{deptLabel}</span>
          {job.salary && <span className="meta-tag">{job.salary}</span>}
          {job.experienceLevel && <span className="meta-tag">{job.experienceLevel}</span>}
        </div>

        <div className="glass-3d" style={{ borderRadius: 14, padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.81rem', fontWeight: 700, color: 'var(--emerald)' }}>
              <ShieldCheck size={15} /> Authenticity &amp; Link Scan ({job.authenticity.score}/100)
            </span>
            <span style={{ fontSize: '0.72rem', color: 'var(--ink-muted)' }}>Direct Job Apply Page</span>
          </div>
          <div className="skills-row">
            {job.authenticity.badges.map((badge) => (
              <span
                key={badge}
                className="skill-chip"
                style={{ background: 'var(--emerald-soft)', borderColor: 'rgba(52,211,153,0.22)', color: 'var(--emerald)' }}
              >
                {badge}
              </span>
            ))}
          </div>
        </div>

        {typeof job.matchScore === 'number' && (
          <div className="glass-3d" style={{ borderRadius: 14, padding: '12px 14px', borderColor: 'rgba(129, 140, 248, 0.35)' }}>
            <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#a5b4fc', marginBottom: 4 }}>
              {job.matchScore}% Resume Alignment
              {job.matchedTitleReason ? ` · ${job.matchedTitleReason}` : ''}
            </div>
            {(job.matchedSkills?.length || 0) > 0 && (
              <div className="skills-row" style={{ marginTop: 6 }}>
                {job.matchedSkills!.map((s) => (
                  <span key={s} className="skill-chip matched">
                    {s}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Structured JD Summary */}
        {summary && (
          <div className="glass-3d" style={{ borderRadius: 14, padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div>
              <h3 style={{ margin: '0 0 6px', fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--accent)' }}>
                Role Summary
              </h3>
              <p style={{ margin: 0, fontSize: '0.88rem', lineHeight: 1.55, color: 'var(--ink-primary)' }}>
                {summary.overview}
              </p>
            </div>

            {summary.responsibilities.length > 0 && (
              <div>
                <h3 style={{ margin: '0 0 6px', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--ink-muted)' }}>
                  Key Responsibilities
                </h3>
                <ul style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 5, fontSize: '0.84rem', lineHeight: 1.5, color: 'var(--ink-secondary)' }}>
                  {summary.responsibilities.map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                </ul>
              </div>
            )}

            {summary.requirements.length > 0 && (
              <div>
                <h3 style={{ margin: '0 0 6px', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--ink-muted)' }}>
                  Requirements
                </h3>
                <ul style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 5, fontSize: '0.84rem', lineHeight: 1.5, color: 'var(--ink-secondary)' }}>
                  {summary.requirements.map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {job.skills.length > 0 && (
          <div>
            <h3 style={{ margin: '0 0 8px', fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--ink-muted)' }}>
              Detected Skills
            </h3>
            <div className="skills-row">
              {job.skills.map((skill) => (
                <span key={skill} className={`skill-chip ${matchedSet.has(skill.toLowerCase()) ? 'matched' : ''}`}>
                  {skill}
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Collapsible Full JD */}
        <div>
          <button
            type="button"
            className="btn-ghost"
            onClick={() => setShowFullJd((v) => !v)}
            style={{ width: '100%', justifyContent: 'space-between', padding: '8px 12px' }}
          >
            <span>Full Job Description</span>
            {showFullJd ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          </button>

          {showFullJd && (
            <div
              style={{
                marginTop: 10,
                padding: '12px 14px',
                borderRadius: 12,
                background: 'rgba(6, 9, 19, 0.55)',
                border: '1px solid rgba(148, 163, 184, 0.12)',
                fontSize: '0.84rem',
                lineHeight: 1.62,
                color: 'var(--ink-secondary)',
                whiteSpace: 'pre-line',
              }}
            >
              {job.description}
            </div>
          )}
        </div>

        <div
          style={{
            marginTop: 'auto',
            paddingTop: 14,
            borderTop: '1px solid rgba(148,163,184,0.14)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 8,
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              className="btn-ghost"
              onClick={() => onToggleSave(job)}
              style={
                isSaved
                  ? { background: 'var(--accent-soft)', borderColor: 'rgba(56, 189, 248, 0.4)', color: 'var(--accent)' }
                  : undefined
              }
            >
              <Bookmark size={14} fill={isSaved ? 'currentColor' : 'none'} />
              {isSaved ? 'Saved' : 'Save'}
            </button>
            <button type="button" className="btn-ghost" onClick={() => onShare(job)}>
              <Share2 size={14} /> Share
            </button>
            <button
              type="button"
              className="btn-ghost"
              onClick={() => {
                onMarkApplied(job.id);
                onClose();
              }}
            >
              <Check size={14} /> Done
            </button>
          </div>

          {expired ? (
            <button type="button" disabled className="btn-apply" style={{ opacity: 0.55, cursor: 'not-allowed', background: '#e11d48' }}>
              Link Expired (&gt;36h)
            </button>
          ) : (
            <a href={job.applyUrl} target="_blank" rel="noopener noreferrer" className="btn-apply">
              Apply Direct <ArrowUpRight size={15} />
            </a>
          )}
        </div>
      </aside>
    </div>
  );
}
