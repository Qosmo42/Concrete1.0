import { useCallback, useEffect, useRef, useState } from 'react';
import {
  FileText,
  UploadCloud,
  CheckCircle2,
  FolderKanban,
  Trash2,
  ArrowRight,
  BookOpen,
  Loader2,
  Users,
  Search,
  ThumbsUp,
  Plus,
  X,
  Check,
  AlertCircle,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { PEC_BRANCHES } from '../data/pecStudyData';
import {
  fetchCommunityNotes,
  publishCommunityNote,
  upvoteCommunityNote,
  importCommunityNote,
} from '../api/client';

const COMMUNITY_YEARS = ['All', '1st Year', '2nd Year', '3rd Year', '4th Year'];
const COMMUNITY_BRANCHES = ['All', ...PEC_BRANCHES];
const COMMUNITY_TYPES = ['All', 'Notes', 'PYQ', 'Formula Sheet'];
const IMPORTED_IDS_KEY = 'pec_saarthi_imported_comm_ids';
const UPVOTED_IDS_KEY = 'pec_saarthi_upvoted_comm_ids';

function loadStoredIdSet(key) {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveStoredIdSet(key, list) {
  try {
    window.localStorage.setItem(key, JSON.stringify(list));
  } catch {
    // Ignore storage error
  }
}

function formatBytes(bytes) {
  if (!bytes || bytes <= 0) return '0.8 MB';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function estimatePages(bytes) {
  if (!bytes || bytes <= 0) return 10;
  return Math.max(4, Math.min(120, Math.round(bytes / 95000)));
}

function ToggleSwitch({ checked, onChange, label }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onChange}
      className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border transition-colors ${
        checked
          ? 'border-[var(--success)]/40 bg-[var(--success)]'
          : 'border-[var(--border-strong)] bg-[var(--bg-elevated)]'
      }`}
    >
      <span
        className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-sm transition-transform ${
          checked ? 'translate-x-[18px]' : 'translate-x-[2px]'
        }`}
      />
    </button>
  );
}

function CommunityHubTab({ profile, subjects, openStudyTopic }) {
  const [notes, setNotes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [search, setSearch] = useState('');
  const [yearFilter, setYearFilter] = useState('All');
  const [branchFilter, setBranchFilter] = useState('All');
  const [typeFilter, setTypeFilter] = useState('All');

  const [importedIds, setImportedIds] = useState(() => loadStoredIdSet(IMPORTED_IDS_KEY));
  const [upvotedIds, setUpvotedIds] = useState(() => loadStoredIdSet(UPVOTED_IDS_KEY));
  const [importingId, setImportingId] = useState(null);
  const [feedback, setFeedback] = useState('');

  const [shareOpen, setShareOpen] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [shareError, setShareError] = useState('');
  const [shareFile, setShareFile] = useState(null);
  const [shareForm, setShareForm] = useState({
    title: '',
    subjectCode: subjects[0]?.code || 'PH-101',
    year: profile.year || '1st Year',
    branch: PEC_BRANCHES.includes(profile.branch) ? profile.branch : 'CSE',
    docType: 'Notes',
    uploaderName: profile.name || '',
    description: '',
    fullText: '',
  });
  const shareFileInputRef = useRef(null);
  const feedbackTimerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
    };
  }, []);

  const showFeedback = useCallback((msg) => {
    setFeedback(msg);
    if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
    feedbackTimerRef.current = setTimeout(() => setFeedback(''), 3000);
  }, []);

  const loadNotes = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await fetchCommunityNotes({
        year: yearFilter,
        branch: branchFilter,
        docType: typeFilter,
        q: search,
      });
      setNotes(Array.isArray(data) ? data : []);
    } catch {
      setError('Unable to reach Campus Community Hub. Make sure the FastAPI backend is running.');
      setNotes([]);
    } finally {
      setLoading(false);
    }
  }, [yearFilter, branchFilter, typeFilter, search]);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadNotes();
    }, search ? 200 : 0);
    return () => clearTimeout(timer);
  }, [loadNotes, search]);

  async function handleUpvote(note) {
    if (upvotedIds.includes(note.id)) return;
    // Optimistic increment
    const nextUpvoted = [...upvotedIds, note.id];
    setUpvotedIds(nextUpvoted);
    saveStoredIdSet(UPVOTED_IDS_KEY, nextUpvoted);
    setNotes((prev) =>
      prev.map((n) => (n.id === note.id ? { ...n, upvotes: Number(n.upvotes || 0) + 1 } : n))
    );

    try {
      const res = await upvoteCommunityNote(note.id);
      if (res && typeof res.upvotes === 'number') {
        setNotes((prev) =>
          prev.map((n) => (n.id === note.id ? { ...n, upvotes: res.upvotes } : n))
        );
      }
    } catch {
      // Rollback on failure
      const rolled = upvotedIds.filter((id) => id !== note.id);
      setUpvotedIds(rolled);
      saveStoredIdSet(UPVOTED_IDS_KEY, rolled);
      setNotes((prev) =>
        prev.map((n) =>
          n.id === note.id ? { ...n, upvotes: Math.max(0, Number(n.upvotes || 1) - 1) } : n
        )
      );
      showFeedback('Could not upvote right now — backend offline.');
    }
  }

  async function handleImport(note) {
    if (importingId) return;
    setImportingId(note.id);
    try {
      const res = await importCommunityNote(note.id);
      if (res?.imported) {
        const nextIds = importedIds.includes(note.id) ? importedIds : [...importedIds, note.id];
        setImportedIds(nextIds);
        saveStoredIdSet(IMPORTED_IDS_KEY, nextIds);
        showFeedback(
          res.alreadyImported
            ? `"${note.title}" is already active in your AI Study Room (${note.subjectCode}).`
            : `Synced "${note.title}" into AI Study Room RAG (${note.subjectCode})!`
        );
      }
    } catch (err) {
      showFeedback(err?.message || 'Failed to import note into AI RAG.');
    } finally {
      setImportingId(null);
    }
  }

  async function handlePublish(e) {
    e.preventDefault();
    setShareError('');
    if (!shareForm.title.trim()) {
      setShareError('Please enter a title for your notes or PYQ set.');
      return;
    }
    if (!shareFile && !shareForm.fullText.trim()) {
      setShareError('Upload a .pdf / .txt / .md file or paste study notes below.');
      return;
    }

    setPublishing(true);
    try {
      const created = await publishCommunityNote({
        title: shareForm.title.trim(),
        subjectCode: shareForm.subjectCode.trim().toUpperCase() || 'PH-101',
        year: shareForm.year,
        branch: shareForm.branch,
        docType: shareForm.docType,
        uploaderName: shareForm.uploaderName.trim() || profile.name || 'PEC Student',
        description: shareForm.description.trim(),
        fullText: shareForm.fullText.trim(),
        file: shareFile,
      });
      setNotes((prev) => [created, ...prev]);
      setShareOpen(false);
      setShareFile(null);
      setShareForm((f) => ({ ...f, title: '', description: '', fullText: '' }));
      if (shareFileInputRef.current) shareFileInputRef.current.value = '';
      showFeedback(`Published "${created.title}" to the Campus Community Hub!`);
    } catch (err) {
      setShareError(err?.message || 'Could not publish note. Check that backend is running.');
    } finally {
      setPublishing(false);
    }
  }

  const docTypeBadgeStyle = (type) => {
    if (type === 'Formula Sheet') {
      return 'border-[var(--warning)]/35 bg-[var(--warning)]/12 text-[var(--warning)]';
    }
    if (type === 'PYQ') {
      return 'border-[var(--accent)]/35 bg-[var(--accent-soft)] text-[var(--accent)]';
    }
    return 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]';
  };

  return (
    <div className="space-y-6">
      {/* Header + Share Action */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="font-serif text-[21px] font-medium text-[var(--text-primary)]">
            Shared Senior Notes &amp; PYQs
          </h2>
          <p className="text-[13px] text-[var(--text-secondary)]">
            Browse across all 4 years and 8 PEC branches. Click{' '}
            <strong className="font-medium text-[var(--text-primary)]">Use in AI Room</strong> to
            index any note directly into your RAG context.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setShareError('');
            setShareOpen((o) => !o);
          }}
          className="inline-flex shrink-0 items-center justify-center gap-1.5 self-start rounded-xl bg-[var(--accent)] px-4 py-2 text-[13px] font-medium text-white transition-colors hover:bg-[var(--accent-hover)] sm:self-auto"
        >
          {shareOpen ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
          {shareOpen ? 'Close Form' : 'Share Notes / PYQ'}
        </button>
      </div>

      {feedback && (
        <div className="flex items-center gap-2 rounded-xl border border-[var(--success)]/35 bg-[var(--success)]/10 px-4 py-2.5 text-[12.5px] font-medium text-[var(--success)]">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {/* Inline Share Form */}
      {shareOpen && (
        <form
          onSubmit={handlePublish}
          className="animate-fade-up space-y-4 rounded-2xl border border-[var(--accent)]/35 bg-[var(--bg-card)] p-5 sm:p-6"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-serif text-[19px] font-medium text-[var(--text-primary)]">
              Publish to Campus Community Hub
            </h3>
            <span className="font-mono text-[11px] text-[var(--text-muted)]">
              PDF, TXT, MD or pasted notes
            </span>
          </div>

          {shareError && (
            <div className="flex items-center gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2 text-[12.5px] text-red-600 dark:text-red-400">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{shareError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-[11.5px] font-medium text-[var(--text-secondary)]">
                Title
              </label>
              <input
                type="text"
                value={shareForm.title}
                onChange={(e) => setShareForm((f) => ({ ...f, title: e.target.value }))}
                placeholder="e.g., ECN-3001 Signals & Systems Midterm Digest"
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 py-2 text-[13px] text-[var(--text-primary)] placeholder-[var(--text-muted)] outline-none focus:border-[var(--accent)]"
              />
            </div>

            <div>
              <label className="mb-1 block text-[11.5px] font-medium text-[var(--text-secondary)]">
                Subject Code
              </label>
              <input
                type="text"
                value={shareForm.subjectCode}
                onChange={(e) =>
                  setShareForm((f) => ({ ...f, subjectCode: e.target.value.toUpperCase() }))
                }
                placeholder="PH-101"
                maxLength={24}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 py-2 font-mono text-[13px] uppercase text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
              />
            </div>

            <div>
              <label className="mb-1 block text-[11.5px] font-medium text-[var(--text-secondary)]">
                Type
              </label>
              <select
                value={shareForm.docType}
                onChange={(e) => setShareForm((f) => ({ ...f, docType: e.target.value }))}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-[13px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
              >
                <option value="Notes">Notes</option>
                <option value="PYQ">PYQ</option>
                <option value="Formula Sheet">Formula Sheet</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[11.5px] font-medium text-[var(--text-secondary)]">
                Year
              </label>
              <select
                value={shareForm.year}
                onChange={(e) => setShareForm((f) => ({ ...f, year: e.target.value }))}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-[13px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
              >
                {COMMUNITY_YEARS.filter((y) => y !== 'All').map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[11.5px] font-medium text-[var(--text-secondary)]">
                Branch
              </label>
              <select
                value={shareForm.branch}
                onChange={(e) => setShareForm((f) => ({ ...f, branch: e.target.value }))}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-[13px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
              >
                {PEC_BRANCHES.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-[11.5px] font-medium text-[var(--text-secondary)]">
                Your Name
              </label>
              <input
                type="text"
                value={shareForm.uploaderName}
                onChange={(e) => setShareForm((f) => ({ ...f, uploaderName: e.target.value }))}
                placeholder="e.g., Arjun (23103012)"
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 py-2 text-[13px] text-[var(--text-primary)] placeholder-[var(--text-muted)] outline-none focus:border-[var(--accent)]"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-[11.5px] font-medium text-[var(--text-secondary)]">
              Short Description <span className="text-[var(--text-muted)]">(optional)</span>
            </label>
            <input
              type="text"
              value={shareForm.description}
              onChange={(e) => setShareForm((f) => ({ ...f, description: e.target.value }))}
              placeholder="1-line summary of topics, exam year, or why this helps"
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 py-2 text-[13px] text-[var(--text-primary)] placeholder-[var(--text-muted)] outline-none focus:border-[var(--accent)]"
            />
          </div>

          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
            <div>
              <label className="mb-1 block text-[11.5px] font-medium text-[var(--text-secondary)]">
                Upload PDF / TXT / MD File
              </label>
              <input
                ref={shareFileInputRef}
                type="file"
                accept=".pdf,.txt,.md"
                onChange={(e) => setShareFile(e.target.files?.[0] || null)}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => shareFileInputRef.current?.click()}
                className="flex h-[108px] w-full flex-col items-center justify-center rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-elevated)]/60 px-4 text-center transition-colors hover:border-[var(--accent)]/60"
              >
                <UploadCloud className="mb-1.5 h-5 w-5 text-[var(--accent)]" />
                <span className="max-w-full truncate font-mono text-[12px] text-[var(--text-primary)]">
                  {shareFile ? shareFile.name : 'Click to choose .pdf, .txt, or .md'}
                </span>
                {shareFile && (
                  <span className="mt-0.5 text-[11px] text-[var(--success)]">
                    {formatBytes(shareFile.size)} selected
                  </span>
                )}
              </button>
            </div>

            <div>
              <label className="mb-1 block text-[11.5px] font-medium text-[var(--text-secondary)]">
                Or Paste Markdown / Text Notes
              </label>
              <textarea
                rows={4}
                value={shareForm.fullText}
                onChange={(e) => setShareForm((f) => ({ ...f, fullText: e.target.value }))}
                placeholder="Paste key formulas, derivations, or PYQ solutions..."
                className="h-[108px] w-full resize-none rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-[12.5px] text-[var(--text-primary)] placeholder-[var(--text-muted)] outline-none focus:border-[var(--accent)]"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-[var(--border-subtle)] pt-3.5">
            <button
              type="button"
              onClick={() => setShareOpen(false)}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-2 text-[12.5px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={publishing}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-5 py-2 text-[13px] font-medium text-white transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-60"
            >
              {publishing && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {publishing ? 'Publishing...' : 'Publish to Hub'}
            </button>
          </div>
        </form>
      )}

      {/* Filter Bar */}
      <div className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
          <div className="relative md:col-span-6">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search notes, course codes, or seniors..."
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] py-2 pl-10 pr-4 text-[13px] text-[var(--text-primary)] placeholder-[var(--text-muted)] outline-none focus:border-[var(--accent)]"
            />
          </div>

          <select
            value={yearFilter}
            onChange={(e) => setYearFilter(e.target.value)}
            aria-label="Filter community notes by year"
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-[12.5px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)] md:col-span-2"
          >
            {COMMUNITY_YEARS.map((y) => (
              <option key={y} value={y}>
                {y === 'All' ? 'All Years' : y}
              </option>
            ))}
          </select>

          <select
            value={branchFilter}
            onChange={(e) => setBranchFilter(e.target.value)}
            aria-label="Filter community notes by branch"
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-[12.5px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)] md:col-span-2"
          >
            {COMMUNITY_BRANCHES.map((b) => (
              <option key={b} value={b}>
                {b === 'All' ? 'All Branches' : b}
              </option>
            ))}
          </select>

          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            aria-label="Filter community notes by type"
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-[12.5px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)] md:col-span-2"
          >
            {COMMUNITY_TYPES.map((t) => (
              <option key={t} value={t}>
                {t === 'All' ? 'All Types' : t}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Notes Grid */}
      {loading ? (
        <div className="flex items-center justify-center gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] py-12 text-[13px] text-[var(--text-muted)]">
          <Loader2 className="h-4 w-4 animate-spin text-[var(--accent)]" />
          Loading Campus Community Hub...
        </div>
      ) : error ? (
        <div className="rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-card)] p-8 text-center">
          <AlertCircle className="mx-auto h-6 w-6 text-[var(--warning)]" />
          <p className="mt-2 text-[13.5px] text-[var(--text-secondary)]">{error}</p>
        </div>
      ) : notes.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-card)] p-10 text-center">
          <p className="font-serif text-[18px] font-medium text-[var(--text-primary)]">
            No community notes match those filters
          </p>
          <p className="mt-1 text-[13px] text-[var(--text-muted)]">
            Relax the filters or be the first to share notes for this course!
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {notes.map((note) => {
            const isImported = importedIds.includes(note.id);
            const hasUpvoted = upvotedIds.includes(note.id);
            const isImporting = importingId === note.id;

            return (
              <article
                key={note.id}
                className="flex flex-col justify-between rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-5 transition-colors hover:border-[var(--border-strong)]"
              >
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--text-primary)]">
                        {note.subjectCode}
                      </span>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[10.5px] font-medium ${docTypeBadgeStyle(
                          note.docType
                        )}`}
                      >
                        {note.docType}
                      </span>
                    </div>

                    <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-sidebar)] px-2.5 py-0.5 text-[10.5px] font-medium text-[var(--text-secondary)]">
                      {note.year} • {note.branch}
                    </span>
                  </div>

                  <h3 className="mt-3 font-serif text-[18px] font-medium leading-snug text-[var(--text-primary)]">
                    {note.title}
                  </h3>
                  <p className="mt-1 text-[11.5px] text-[var(--text-muted)]">
                    Shared by <span className="text-[var(--text-secondary)]">{note.uploaderName}</span>
                  </p>
                  <p className="mt-2.5 line-clamp-3 text-[12.5px] leading-relaxed text-[var(--text-secondary)]">
                    {note.description || note.contentPreview}
                  </p>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-3.5">
                  <button
                    type="button"
                    disabled={hasUpvoted}
                    onClick={() => handleUpvote(note)}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 font-mono text-[12px] font-medium transition-colors ${
                      hasUpvoted
                        ? 'border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--accent)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:border-[var(--accent)]/40 hover:text-[var(--accent)]'
                    }`}
                  >
                    <ThumbsUp className="h-3.5 w-3.5" />
                    {note.upvotes}
                  </button>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={isImporting}
                      onClick={() => handleImport(note)}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-medium transition-colors ${
                        isImported
                          ? 'border border-[var(--success)]/35 bg-[var(--success)]/12 text-[var(--success)]'
                          : 'bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)] disabled:opacity-60'
                      }`}
                    >
                      {isImporting ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          Syncing...
                        </>
                      ) : isImported ? (
                        <>
                          <Check className="h-3.5 w-3.5 stroke-[2.5]" />
                          Synced to AI RAG
                        </>
                      ) : (
                        'Use in AI Room'
                      )}
                    </button>

                    {isImported && (
                      <button
                        type="button"
                        onClick={() => openStudyTopic(note.subjectCode, note.title)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-[11.5px] font-medium text-[var(--text-primary)] hover:border-[var(--accent)]/40 hover:text-[var(--accent)]"
                      >
                        Study <ArrowRight className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function SourcesVault() {
  const {
    profile,
    subjects,
    personalFiles,
    togglePecPack,
    addPersonalFile,
    togglePersonalFile,
    removePersonalFile,
    openStudyTopic,
  } = useApp();

  const [activeTab, setActiveTab] = useState('vault'); // 'vault' | 'community'
  const [uploadSubject, setUploadSubject] = useState(subjects[0]?.code || 'PH-101');
  const [dragging, setDragging] = useState(false);
  const [indexingName, setIndexingName] = useState('');
  const fileInputRef = useRef(null);
  const timerRef = useRef(null);

  useEffect(() => {
    if (subjects.length > 0 && !subjects.some((s) => s.code === uploadSubject)) {
      setUploadSubject(subjects[0].code);
    }
  }, [subjects, uploadSubject]);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  function processFiles(fileList) {
    const files = Array.from(fileList || []);
    if (files.length === 0) return;

    const first = files[0];
    setIndexingName(
      files.length === 1 ? first.name : `${files.length} files (${first.name}...)`
    );

    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      files.forEach((f, idx) => {
        addPersonalFile(
          {
            id: `file-${Date.now()}-${idx}`,
            name: f.name,
            pages: estimatePages(f.size),
            subjectCode: uploadSubject,
            size: formatBytes(f.size),
          },
          f
        );
      });
      setIndexingName('');
      if (fileInputRef.current) fileInputRef.current.value = '';
    }, 600);
  }

  function handleDrop(e) {
    e.preventDefault();
    setDragging(false);
    processFiles(e.dataTransfer?.files);
  }

  function handleDragOver(e) {
    e.preventDefault();
    if (!dragging) setDragging(true);
  }

  function handleDragLeave(e) {
    e.preventDefault();
    setDragging(false);
  }

  return (
    <div className="space-y-7 pb-4">
      {/* Page Title + 2-Tab Editorial Switcher */}
      <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
        <div>
          <h1 className="font-serif text-[28px] font-semibold leading-tight tracking-tight text-[var(--text-primary)] sm:text-[32px]">
            Sources &amp; My Files Vault
          </h1>
          <p className="mt-1 text-[13.5px] text-[var(--text-secondary)]">
            Toggle official PEC packs, upload your own notes, or import peer-shared notes from the
            Campus Community Hub.
          </p>
        </div>

        <div className="inline-flex shrink-0 self-start rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-1 md:self-auto">
          <button
            type="button"
            onClick={() => setActiveTab('vault')}
            className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 py-1.5 text-[12.5px] font-medium transition-colors ${
              activeTab === 'vault'
                ? 'bg-[var(--accent)] text-white'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <FolderKanban className="h-3.5 w-3.5" />
            My Vault &amp; PEC Packs
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('community')}
            className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 py-1.5 text-[12.5px] font-medium transition-colors ${
              activeTab === 'community'
                ? 'bg-[var(--accent)] text-white'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Users className="h-3.5 w-3.5" />
            Campus Community Hub
          </button>
        </div>
      </div>

      {activeTab === 'community' ? (
        <CommunityHubTab
          profile={profile}
          subjects={subjects}
          openStudyTopic={openStudyTopic}
        />
      ) : (
        <div className="space-y-8">

      {/* Section 1: PEC Official Pre-Loaded Vault */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <FolderKanban className="h-4 w-4 text-[var(--warning)]" />
            <h2 className="font-serif text-[20px] font-medium text-[var(--text-primary)]">
              PEC Official Pre-Loaded Vault ({profile.year} • {profile.branch})
            </h2>
          </div>
          <span className="inline-flex items-center rounded-full border border-[var(--warning)]/30 bg-[var(--warning)]/10 px-3 py-1 text-[11px] font-medium text-[var(--warning)]">
            ✓ Verified PEC Syllabus
          </span>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
          {subjects.map((sub) => (
            <div
              key={sub.code}
              className={`flex flex-col justify-between rounded-2xl border p-4 transition-colors ${
                sub.pecPackActive
                  ? 'border-[var(--border-subtle)] bg-[var(--bg-card)] hover:border-[var(--border-strong)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] opacity-65'
              }`}
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]">
                    <BookOpen className="h-4 w-4 text-[var(--accent)]" />
                  </span>
                  <ToggleSwitch
                    checked={sub.pecPackActive}
                    onChange={() => togglePecPack(sub.code)}
                    label={`Toggle ${sub.code} official pack`}
                  />
                </div>

                <h3 className="mt-3 font-mono text-[13px] font-medium text-[var(--text-primary)]">
                  {sub.code} Pack
                </h3>
                <p className="mt-0.5 line-clamp-1 text-[12.5px] text-[var(--text-secondary)]">
                  {sub.name}
                </p>
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-[var(--border-subtle)] pt-3 text-[11.5px]">
                <span className="font-mono text-[var(--text-muted)]">
                  {sub.pdfCount} PDFs + {sub.pyqYears}y PYQs
                </span>
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      sub.pecPackActive ? 'bg-[var(--success)]' : 'bg-[var(--text-muted)]'
                    }`}
                  />
                  <span
                    className={
                      sub.pecPackActive
                        ? 'text-[var(--success)]'
                        : 'text-[var(--text-muted)]'
                    }
                  >
                    {sub.pecPackActive ? 'On' : 'Off'}
                  </span>
                </span>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Section 2: Your Personal Uploads */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <FileText className="h-4 w-4 text-[var(--accent)]" />
            <h2 className="font-serif text-[20px] font-medium text-[var(--text-primary)]">
              Your Personal Uploads ({personalFiles.length})
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[12px] text-[var(--text-secondary)]">
              Assign uploaded file to:
            </span>
            <select
              value={uploadSubject}
              onChange={(e) => setUploadSubject(e.target.value)}
              aria-label="Assign uploaded file subject"
              className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-1.5 font-mono text-[12px] font-medium text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
            >
              {subjects.map((s) => (
                <option key={s.code} value={s.code}>
                  {s.code}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Drag-and-Drop + Click-to-Browse Upload Zone */}
        <div
          onDrop={handleDrop}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onClick={() => fileInputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              fileInputRef.current?.click();
            }
          }}
          className={`flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-9 text-center transition-colors ${
            dragging
              ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
              : 'border-[var(--border-strong)] bg-[var(--bg-card)] hover:border-[var(--accent)]/60 hover:bg-[var(--bg-elevated)]'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.txt,.md,.pptx"
            multiple
            className="hidden"
            onChange={(e) => processFiles(e.target.files)}
          />

          {indexingName ? (
            <div className="space-y-2">
              <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--accent-soft)]">
                <Loader2 className="h-5 w-5 animate-spin text-[var(--accent)]" />
              </div>
              <p className="font-serif text-[16px] font-medium text-[var(--accent)]">
                Indexing into PEC-SAARTHI...
              </p>
              <p className="font-mono text-[12px] text-[var(--text-muted)]">{indexingName}</p>
            </div>
          ) : (
            <>
              <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]">
                <UploadCloud className="h-5 w-5 text-[var(--accent)]" />
              </div>
              <p className="font-serif text-[17px] font-medium text-[var(--text-primary)]">
                Drop your own PDFs, handwritten notes, or slides here to teach PEC-SAARTHI
              </p>
              <p className="mt-1 text-[12px] text-[var(--text-muted)]">
                Supports <span className="font-mono">.pdf, .txt, .md, .pptx</span> • Auto-tagged to{' '}
                <span className="font-mono font-medium text-[var(--accent)]">{uploadSubject}</span>
              </p>
            </>
          )}
        </div>

        {/* Uploaded Files List */}
        {personalFiles.length === 0 ? (
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-6 text-center text-[13px] text-[var(--text-muted)]">
            No personal files uploaded yet. Drop a PDF above to add your notes to the AI vault.
          </div>
        ) : (
          <div className="divide-y divide-[var(--border-subtle)] overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)]">
            {personalFiles.map((file) => (
              <div
                key={file.id}
                className="flex flex-col gap-3 px-5 py-3.5 transition-colors hover:bg-[var(--bg-elevated)]/60 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)]">
                    <FileText className="h-4 w-4 text-[var(--accent)]" />
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p
                        className={`truncate font-mono text-[13px] font-medium ${
                          file.active
                            ? 'text-[var(--text-primary)]'
                            : 'text-[var(--text-muted)]'
                        }`}
                      >
                        {file.name}
                      </p>
                      <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-0.5 font-mono text-[10.5px] font-medium text-[var(--text-secondary)]">
                        {file.subjectCode}
                      </span>
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11.5px] text-[var(--text-muted)]">
                      <span className="inline-flex items-center gap-1 font-medium text-[var(--success)]">
                        <CheckCircle2 className="h-3 w-3" />
                        Indexed
                      </span>
                      <span>•</span>
                      <span className="font-mono">{file.pages} pages</span>
                      <span>•</span>
                      <span className="font-mono">{file.size}</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-3">
                  <ToggleSwitch
                    checked={file.active}
                    onChange={() => togglePersonalFile(file.id)}
                    label={`Toggle ${file.name} active state`}
                  />

                  <button
                    type="button"
                    onClick={() => openStudyTopic(file.subjectCode, file.name)}
                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-[12px] font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--accent)]/40 hover:text-[var(--accent)]"
                  >
                    Study <ArrowRight className="h-3 w-3" />
                  </button>

                  <button
                    type="button"
                    onClick={() => removePersonalFile(file.id)}
                    title={`Delete ${file.name}`}
                    aria-label={`Delete ${file.name}`}
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-transparent text-[var(--text-muted)] transition-colors hover:border-red-500/30 hover:bg-red-500/10 hover:text-red-600 dark:hover:text-red-400"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
        </div>
      )}
    </div>
  );
}
