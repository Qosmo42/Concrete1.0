import { useRef, useState } from 'react';
import { FileText, Sparkles, Upload, X } from 'lucide-react';
import type { ResumeProfile } from '../types';
import { isStaticHostResponse, parseClientFallbackResumeText } from '../utils/clientBrowserEngine';

interface ResumeModalProps {
  isOpen: boolean;
  onClose: () => void;
  onParsed: (profile: ResumeProfile) => void;
}

const SAMPLE_RESUME_TEXT = `Aarav Sharma — Senior Full Stack Engineer (4+ years experience)
Core Stack: TypeScript, React, Next.js, Node.js, PostgreSQL, REST APIs, Docker, AWS, Tailwind CSS, CI/CD.
Experience: Architected scalable analytics web portals and payment dashboards for high-throughput B2B SaaS products in Pune.`;

export function ResumeModal({ isOpen, onClose, onParsed }: ResumeModalProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [pastedText, setPastedText] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const uploadFile = async (file: File) => {
    setLoading(true);
    setError(null);
    try {
      const form = new FormData();
      form.append('file', file);
      const res = await fetch('/api/resume/parse', { method: 'POST', body: form });
      if (isStaticHostResponse(res)) {
        if (file.name.toLowerCase().endsWith('.txt') || file.type.startsWith('text/')) {
          const text = await file.text();
          const profile = parseClientFallbackResumeText(text, file.name);
          if (!profile) throw new Error('Could not extract enough resume text from TXT file.');
          onParsed(profile);
          onClose();
          return;
        }
        throw new Error('PDF/DOCX upload requires a running Pulse36 backend (Vercel or Node). On static hosts, paste your resume text below or upload a .txt file.');
      }
      const data = (await res.json()) as { profile?: ResumeProfile; error?: string };
      if (!res.ok || !data.profile) {
        throw new Error(data.error || 'Could not parse resume file');
      }
      onParsed(data.profile);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setLoading(false);
    }
  };

  const submitPastedText = async (textToParse: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/resume/parse', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: textToParse }),
      });
      if (isStaticHostResponse(res)) {
        const profile = parseClientFallbackResumeText(textToParse, 'Pasted Resume');
        if (!profile) throw new Error('Paste at least 25 characters of resume text.');
        onParsed(profile);
        onClose();
        return;
      }
      const data = (await res.json()) as { profile?: ResumeProfile; error?: string };
      if (!res.ok || !data.profile) {
        throw new Error(data.error || 'Could not analyze resume text');
      }
      onParsed(data.profile);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Analysis failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="backdrop-overlay" onClick={onClose}>
      <div
        className="glass-3d-strong modal-card"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Upload resume to match fresh 36h jobs"
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 700 }}>
              Match Jobs With Your Resume
            </h2>
            <p style={{ margin: '3px 0 0', fontSize: '0.8rem', color: 'var(--ink-muted)' }}>
              Zero sign-in needed. Analyzed in memory to filter matching &lt;36h job postcards.
            </p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close modal">
            <X size={16} />
          </button>
        </div>

        <div
          className={`dropzone ${dragging ? 'dragging' : ''}`}
          onClick={() => inputRef.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            const file = e.dataTransfer.files?.[0];
            if (file) void uploadFile(file);
          }}
        >
          <input
            ref={inputRef}
            type="file"
            accept=".pdf,.docx,.txt,.md"
            style={{ display: 'none' }}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void uploadFile(file);
            }}
          />
          <Upload size={22} color="#38bdf8" style={{ marginBottom: 6 }} />
          <div style={{ fontSize: '0.88rem', fontWeight: 600 }}>
            {loading ? 'Extracting skills & role titles…' : 'Drop PDF, DOCX, or TXT resume here'}
          </div>
          <div style={{ fontSize: '0.76rem', color: 'var(--ink-muted)', marginTop: 3 }}>
            Or click to browse (max 5 MB · never stored on server)
          </div>
        </div>

        <div style={{ margin: '14px 0 8px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--ink-secondary)', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <FileText size={13} /> Or paste resume summary / skills
          </span>
          <button
            type="button"
            className="btn-ghost"
            style={{ padding: '4px 9px', fontSize: '0.72rem' }}
            onClick={() => setPastedText(SAMPLE_RESUME_TEXT)}
          >
            <Sparkles size={12} /> Fill sample
          </button>
        </div>

        <textarea
          rows={4}
          value={pastedText}
          onChange={(e) => setPastedText(e.target.value)}
          placeholder="Paste your job titles, experience, and core skills..."
          style={{
            width: '100%',
            borderRadius: 12,
            border: '1px solid rgba(148,163,184,0.2)',
            padding: '10px 12px',
            fontSize: '0.83rem',
            background: 'rgba(6, 9, 19, 0.72)',
            color: 'var(--ink-primary)',
            resize: 'vertical',
            outline: 'none',
          }}
        />

        {error && (
          <p style={{ color: '#fb7185', fontSize: '0.8rem', margin: '8px 0 0', fontWeight: 600 }}>
            {error}
          </p>
        )}

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 14 }}>
          <button type="button" className="btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="btn-apply"
            disabled={loading || pastedText.trim().length < 25}
            onClick={() => void submitPastedText(pastedText)}
            style={{ opacity: loading || pastedText.trim().length < 25 ? 0.55 : 1 }}
          >
            Match Fresh Postcards
          </button>
        </div>
      </div>
    </div>
  );
}
