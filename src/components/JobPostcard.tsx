import { ArrowUpRight, Bookmark, Check, Clock, MapPin, Share2, ShieldCheck } from 'lucide-react';
import type { CompanyCategory, RankedJob } from '../types';
import { formatPostedAgo, formatRemainingTtl, getTtlClass } from '../utils/time';
import { CompanyAbstractMark, PlatformMark } from './AbstractLogo';

interface JobPostcardProps {
  job: RankedJob;
  now: number;
  index: number;
  deptLabel: string;
  isSaved: boolean;
  onInspect: (job: RankedJob) => void;
  onMarkApplied: (jobId: string) => void;
  onToggleSave: (job: RankedJob) => void;
  onShare: (job: RankedJob) => void;
}

const CATEGORY_UI: Record<CompanyCategory, { label: string; cls: string }> = {
  product: { label: 'Product-Based', cls: 'cat-badge-product' },
  service: { label: 'Service-Based', cls: 'cat-badge-service' },
  startup: { label: 'Startup', cls: 'cat-badge-startup' },
};

export function JobPostcard({
  job,
  now,
  index,
  deptLabel,
  isSaved,
  onInspect,
  onMarkApplied,
  onToggleSave,
  onShare,
}: JobPostcardProps) {
  const matchedSet = new Set((job.matchedSkills || []).map((s) => s.toLowerCase()));
  const expired = now >= job.expiresAt;
  const cat = CATEGORY_UI[job.companyCategory];

  return (
    <article
      className="glass-3d postcard"
      style={{ animationDelay: `${Math.min(index, 12) * 35}ms` }}
      onClick={() => onInspect(job)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onInspect(job);
        }
      }}
      tabIndex={0}
      role="button"
      aria-label={`Read job description for ${job.title} at ${job.company}`}
    >
      <div className="postcard-head">
        <div className="postcard-identity">
          <CompanyAbstractMark company={job.company} domain={job.companyDomain} size={42} />
          <div style={{ minWidth: 0 }}>
            <div className="postcard-company-row">
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{job.company}</span>
              <PlatformMark platform={job.platform} />
            </div>
            <h3 className="postcard-title" style={{ marginTop: 4 }}>
              {job.title}
            </h3>
          </div>
        </div>

        <div className="postcard-stamp">
          <span className={`ttl-pill ${getTtlClass(job.expiresAt, now)}`}>
            <Clock size={10} />
            {formatRemainingTtl(job.expiresAt, now)}
          </span>
        </div>
      </div>

      <div className="postcard-meta">
        <span className={`meta-tag ${cat.cls}`}>{cat.label}</span>
        <span className="meta-tag">
          <MapPin size={11} />
          {job.city}
        </span>
        <span className="meta-tag">{deptLabel}</span>
        {job.salary && <span className="meta-tag">{job.salary}</span>}
        <span style={{ color: 'var(--ink-muted)' }}>{formatPostedAgo(job.postedAt, now)}</span>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
        <span
          className="meta-tag"
          style={{
            background: 'var(--emerald-soft)',
            borderColor: 'rgba(52, 211, 153, 0.22)',
            color: 'var(--emerald)',
            fontSize: '0.7rem',
            fontWeight: 600,
          }}
        >
          <ShieldCheck size={11} />
          Direct Job Post · {job.authenticity.score}%
        </span>

        {typeof job.matchScore === 'number' && (
          <span className="match-badge">{job.matchScore}% JD Match</span>
        )}
      </div>

      <p className="postcard-desc">{job.jdSummary?.overview || job.description}</p>

      {job.skills.length > 0 && (
        <div className="skills-row">
          {job.skills.slice(0, 4).map((skill) => (
            <span
              key={skill}
              className={`skill-chip ${matchedSet.has(skill.toLowerCase()) ? 'matched' : ''}`}
            >
              {skill}
            </span>
          ))}
        </div>
      )}

      <div className="postcard-footer" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          <button
            type="button"
            className="icon-btn"
            onClick={() => onToggleSave(job)}
            title={isSaved ? 'Remove from Saved' : 'Save job'}
            aria-label={isSaved ? 'Remove from Saved' : 'Save job'}
            style={
              isSaved
                ? { background: 'var(--accent-soft)', borderColor: 'rgba(56, 189, 248, 0.45)', color: 'var(--accent)' }
                : undefined
            }
          >
            <Bookmark size={14} fill={isSaved ? 'currentColor' : 'none'} />
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={() => onShare(job)}
            title="Share job in a message"
            aria-label="Share job in a message"
          >
            <Share2 size={14} />
          </button>
          <button
            type="button"
            className="btn-ghost"
            onClick={() => onMarkApplied(job.id)}
            title="Mark applied or hide"
          >
            <Check size={13} /> Done
          </button>
        </div>

        {expired ? (
          <span className="ttl-pill ttl-urgent">Expired (&gt;36h)</span>
        ) : (
          <a href={job.applyUrl} target="_blank" rel="noopener noreferrer" className="btn-apply">
            Apply <ArrowUpRight size={14} />
          </a>
        )}
      </div>
    </article>
  );
}
