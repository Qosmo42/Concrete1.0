import { useMemo, useState } from 'react';
import { Edit3, ExternalLink, Mic, Plus, Search, Trash2, X } from 'lucide-react';
import type { QiratManqabatEntry, RecitationCategory } from '../types';
import { createId, formatDateDisplay, isSafeUrl, RECITATION_CATEGORIES } from '../store';
import { MediaImage } from './MediaImage';

const QIRAT_IMAGE = '/src/assets/images/qirat_architecture_1797778467194.jpg';

interface QiratPageProps {
  entries: QiratManqabatEntry[];
  onSaveEntry: (entry: QiratManqabatEntry) => void;
  onDeleteEntry: (id: string) => void;
}

export function QiratPage({ entries, onSaveEntry, onDeleteEntry }: QiratPageProps) {
  const [catFilter, setCatFilter] = useState<'All' | RecitationCategory>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<QiratManqabatEntry | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [urlError, setUrlError] = useState('');

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<RecitationCategory>('Qirat');
  const [reciter, setReciter] = useState('');
  const [eventName, setEventName] = useState('');
  const [date, setDate] = useState('');
  const [mentor, setMentor] = useState('');
  const [mediaUrl, setMediaUrl] = useState('');
  const [notes, setNotes] = useState('');

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return entries.filter((e) => {
      if (catFilter !== 'All' && e.category !== catFilter) return false;
      if (!q) return true;
      return (
        e.title.toLowerCase().includes(q) ||
        e.reciter.toLowerCase().includes(q) ||
        e.eventName.toLowerCase().includes(q) ||
        e.mentor.toLowerCase().includes(q)
      );
    });
  }, [entries, catFilter, searchQuery]);

  const openCreate = () => {
    setEditing(null);
    setTitle('');
    setCategory('Qirat');
    setReciter('');
    setEventName('');
    setDate('');
    setMentor('');
    setMediaUrl('');
    setNotes('');
    setUrlError('');
    setModalOpen(true);
  };

  const openEdit = (entry: QiratManqabatEntry) => {
    setEditing(entry);
    setTitle(entry.title);
    setCategory(entry.category);
    setReciter(entry.reciter);
    setEventName(entry.eventName);
    setDate(entry.date);
    setMentor(entry.mentor);
    setMediaUrl(entry.mediaUrl);
    setNotes(entry.notes);
    setUrlError('');
    setModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedTitle = title.trim();
    if (!trimmedTitle) return;
    if (!isSafeUrl(mediaUrl)) {
      setUrlError('Please enter a valid http:// or https:// link, or leave it blank.');
      return;
    }
    setUrlError('');
    onSaveEntry({
      id: editing ? editing.id : createId(),
      title: trimmedTitle,
      category,
      reciter: reciter.trim(),
      eventName: eventName.trim(),
      date,
      mentor: mentor.trim(),
      mediaUrl: mediaUrl.trim(),
      notes: notes.trim(),
      createdAt: editing ? editing.createdAt : new Date().toISOString(),
    });
    setModalOpen(false);
  };

  return (
    <div className="max-w-7xl mx-auto px-5 sm:px-8 py-10 sm:py-12 space-y-10">
      {/* Page Banner */}
      <section className="relative overflow-hidden rounded-lg border border-[#F5F1E8]/15 bg-[#0C3F2B]">
        <div className="absolute inset-0">
          <MediaImage
            src={QIRAT_IMAGE}
            alt="Bottle green glazed Islamic tilework alcove illuminated by an antique brass lantern"
            className="w-full h-full object-cover opacity-40"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-r from-[#073121] via-[#073121]/85 to-[#073121]/50"
          />
        </div>
        <div className="relative z-10 px-6 sm:px-10 py-10 sm:py-12 flex flex-col sm:flex-row sm:items-end justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <p className="text-xs font-medium tracking-wider text-[#D5B16C]">
              Fatmiyah Girl Scout (Open) Group (Regd.)
            </p>
            <h1 className="font-display text-4xl sm:text-5xl font-semibold text-[#F5F1E8]">
              Qirat &amp; Manqabat
            </h1>
            <p className="text-sm sm:text-base text-[#D6DFD8] leading-relaxed">
              Archive Qirat, Manqabat, Naat, and Hamd performances, schedules, mentors, and recording
              links.
            </p>
          </div>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-[#073121] bg-[#D5B16C] hover:bg-[#E2C280] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add Entry</span>
          </button>
        </div>
      </section>

      {/* Filter & Search Toolbar */}
      <section className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div
          role="tablist"
          aria-label="Filter by recitation category"
          className="flex flex-wrap items-center gap-1 p-1 rounded-md bg-[#041E14] border border-[#F5F1E8]/10 w-fit"
        >
          {(['All', ...RECITATION_CATEGORIES] as const).map((cat) => {
            const active = catFilter === cat;
            return (
              <button
                key={cat}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setCatFilter(cat)}
                className={`px-3.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[#0C3F2B] text-[#D5B16C]'
                    : 'text-[#D6DFD8] hover:text-[#F5F1E8]'
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>

        <div className="relative w-full md:w-72">
          <Search
            className="w-4 h-4 text-[#98B0A1] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search title, reciter, or event"
            aria-label="Search Qirat and Manqabat entries"
            className="w-full pl-10 pr-4 py-2 text-sm rounded-md bg-[#041E14] border border-[#F5F1E8]/15 text-[#F5F1E8] placeholder-[#98B0A1]/80 focus:border-[#D5B16C]"
          />
        </div>
      </section>

      {/* Archive List */}
      {entries.length === 0 ? (
        <section className="bg-[#0C3F2B] border border-[#F5F1E8]/15 rounded-lg px-6 py-16 text-center space-y-4">
          <Mic className="w-9 h-9 mx-auto text-[#D5B16C]/70 stroke-[1.25]" aria-hidden="true" />
          <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#F5F1E8]">
            No Qirat or Manqabat entries yet
          </h2>
          <p className="text-sm text-[#D6DFD8] max-w-md mx-auto">
            Add real recitation titles, reciters, gathering dates, and optional audio or video
            links.
          </p>
          <div className="pt-2">
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-[#073121] bg-[#D5B16C] hover:bg-[#E2C280] rounded-md transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add First Entry</span>
            </button>
          </div>
        </section>
      ) : filtered.length === 0 ? (
        <section className="bg-[#0C3F2B] border border-[#F5F1E8]/15 rounded-lg px-6 py-12 text-center space-y-2">
          <p className="text-base font-medium text-[#F5F1E8]">No entries match your filter</p>
          <button
            type="button"
            onClick={() => {
              setCatFilter('All');
              setSearchQuery('');
            }}
            className="text-xs font-medium text-[#D5B16C] hover:underline cursor-pointer"
          >
            Reset filters
          </button>
        </section>
      ) : (
        <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {filtered.map((entry) => (
            <article
              key={entry.id}
              className="bg-[#0C3F2B] border border-[#F5F1E8]/15 rounded-lg p-6 flex flex-col justify-between space-y-5"
            >
              <div className="space-y-2.5">
                <div className="text-xs font-medium text-[#D5B16C]">
                  <span>{entry.category}</span>
                  {entry.date ? (
                    <>
                      <span aria-hidden="true" className="mx-2 text-[#F5F1E8]/30">
                        ·
                      </span>
                      <span className="font-mono-tabular text-[#D6DFD8]">
                        {formatDateDisplay(entry.date)}
                      </span>
                    </>
                  ) : null}
                </div>

                <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#F5F1E8] leading-snug">
                  {entry.title}
                </h2>

                <dl className="text-sm text-[#D6DFD8] space-y-1">
                  {entry.reciter ? (
                    <div>
                      <dt className="inline text-[#98B0A1]">Reciter: </dt>
                      <dd className="inline">{entry.reciter}</dd>
                    </div>
                  ) : null}
                  {entry.eventName ? (
                    <div>
                      <dt className="inline text-[#98B0A1]">Program / Event: </dt>
                      <dd className="inline">{entry.eventName}</dd>
                    </div>
                  ) : null}
                  {entry.mentor ? (
                    <div>
                      <dt className="inline text-[#98B0A1]">Mentor: </dt>
                      <dd className="inline">{entry.mentor}</dd>
                    </div>
                  ) : null}
                </dl>

                {entry.notes ? (
                  <p className="text-sm text-[#D6DFD8]/90 leading-relaxed whitespace-pre-line pt-1">
                    {entry.notes}
                  </p>
                ) : null}
              </div>

              <div className="pt-4 border-t border-[#F5F1E8]/10 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  {entry.mediaUrl && isSafeUrl(entry.mediaUrl) ? (
                    <a
                      href={entry.mediaUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#D5B16C] hover:text-[#E2C280] transition-colors"
                    >
                      <span>Open Recording</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  ) : (
                    <span className="text-xs text-[#98B0A1]">No link attached</span>
                  )}

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openEdit(entry)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#D6DFD8] hover:text-[#F5F1E8] border border-[#F5F1E8]/20 hover:bg-[#135138] rounded-md transition-colors cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setDeletingId((cur) => (cur === entry.id ? null : entry.id))
                      }
                      aria-label={`Delete ${entry.title}`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#F5C2C2] border border-[#A83232]/50 hover:bg-[#A83232]/20 rounded-md transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete</span>
                    </button>
                  </div>
                </div>

                {deletingId === entry.id ? (
                  <div className="pt-2 flex items-center gap-3 text-xs">
                    <span className="text-[#F5C2C2]">Remove this entry?</span>
                    <button
                      type="button"
                      onClick={() => {
                        onDeleteEntry(entry.id);
                        setDeletingId(null);
                      }}
                      className="px-3 py-1 rounded bg-[#A83232] text-[#F5F1E8] hover:bg-[#8E2929] font-semibold cursor-pointer"
                    >
                      Confirm Delete
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeletingId(null)}
                      className="px-3 py-1 rounded border border-[#F5F1E8]/20 text-[#D6DFD8] cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                ) : null}
              </div>
            </article>
          ))}
        </section>
      )}

      {/* Add/Edit Entry Modal */}
      {modalOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="qirat-modal-title"
        >
          <div
            className="absolute inset-0 bg-[#041E14]/80 backdrop-blur-[2px]"
            onClick={() => setModalOpen(false)}
          />
          <form
            onSubmit={handleSubmit}
            className="relative z-10 w-full max-w-xl bg-[#0C3F2B] border border-[#F5F1E8]/20 rounded-lg overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-[#F5F1E8]/15 flex items-center justify-between">
              <h2
                id="qirat-modal-title"
                className="font-display text-2xl font-semibold text-[#F5F1E8]"
              >
                {editing ? 'Edit Entry' : 'Add Qirat / Manqabat Entry'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close modal"
                className="p-1.5 text-[#D6DFD8] hover:text-[#F5F1E8] rounded-md cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4 max-h-[72vh] overflow-y-auto">
              <div>
                <label className="block text-xs font-medium text-[#D6DFD8] mb-1.5">
                  Title / Surah / Kalam <span className="text-[#D46A6A]">*</span>
                </label>
                <input
                  type="text"
                  required
                  maxLength={160}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Enter recitation title"
                  className="w-full px-3.5 py-2.5 text-sm rounded-md bg-[#073121] border border-[#F5F1E8]/20 text-[#F5F1E8] placeholder-[#98B0A1]/70 focus:border-[#D5B16C]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#D6DFD8] mb-1.5">
                    Category
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as RecitationCategory)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-md bg-[#073121] border border-[#F5F1E8]/20 text-[#F5F1E8] focus:border-[#D5B16C]"
                  >
                    {RECITATION_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat} className="bg-[#073121] text-[#F5F1E8]">
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#D6DFD8] mb-1.5">Date</label>
                  <input
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-md bg-[#073121] border border-[#F5F1E8]/20 text-[#F5F1E8] font-mono-tabular focus:border-[#D5B16C]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#D6DFD8] mb-1.5">
                    Reciter / Group
                  </label>
                  <input
                    type="text"
                    maxLength={140}
                    value={reciter}
                    onChange={(e) => setReciter(e.target.value)}
                    placeholder="Name of reciter or patrol"
                    className="w-full px-3.5 py-2.5 text-sm rounded-md bg-[#073121] border border-[#F5F1E8]/20 text-[#F5F1E8] placeholder-[#98B0A1]/70 focus:border-[#D5B16C]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#D6DFD8] mb-1.5">
                    Mentor / Guide
                  </label>
                  <input
                    type="text"
                    maxLength={120}
                    value={mentor}
                    onChange={(e) => setMentor(e.target.value)}
                    placeholder="Guide name"
                    className="w-full px-3.5 py-2.5 text-sm rounded-md bg-[#073121] border border-[#F5F1E8]/20 text-[#F5F1E8] placeholder-[#98B0A1]/70 focus:border-[#D5B16C]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#D6DFD8] mb-1.5">
                  Program / Event Name
                </label>
                <input
                  type="text"
                  maxLength={160}
                  value={eventName}
                  onChange={(e) => setEventName(e.target.value)}
                  placeholder="Optional gathering or competition name"
                  className="w-full px-3.5 py-2.5 text-sm rounded-md bg-[#073121] border border-[#F5F1E8]/20 text-[#F5F1E8] placeholder-[#98B0A1]/70 focus:border-[#D5B16C]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#D6DFD8] mb-1.5">
                  Recording Link (optional)
                </label>
                <input
                  type="url"
                  maxLength={500}
                  value={mediaUrl}
                  onChange={(e) => {
                    setMediaUrl(e.target.value);
                    setUrlError('');
                  }}
                  placeholder="https://..."
                  className="w-full px-3.5 py-2.5 text-sm rounded-md bg-[#073121] border border-[#F5F1E8]/20 text-[#F5F1E8] placeholder-[#98B0A1]/70 focus:border-[#D5B16C]"
                />
                {urlError ? <p className="mt-1 text-xs text-[#F5C2C2]">{urlError}</p> : null}
              </div>

              <div>
                <label className="block text-xs font-medium text-[#D6DFD8] mb-1.5">Notes</label>
                <textarea
                  rows={3}
                  maxLength={800}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional verses, poet attribution, or remarks"
                  className="w-full px-3.5 py-2.5 text-sm rounded-md bg-[#073121] border border-[#F5F1E8]/20 text-[#F5F1E8] placeholder-[#98B0A1]/70 focus:border-[#D5B16C]"
                />
              </div>
            </div>

            <div className="px-6 py-4 border-t border-[#F5F1E8]/15 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 text-xs font-medium text-[#D6DFD8] hover:text-[#F5F1E8] border border-[#F5F1E8]/20 rounded-md cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 text-xs font-semibold text-[#073121] bg-[#D5B16C] hover:bg-[#E2C280] rounded-md cursor-pointer"
              >
                {editing ? 'Update Entry' : 'Save Entry'}
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
}
