import { useMemo, useState } from 'react';
import { BookOpen, Edit3, Plus, Search, Trash2, X } from 'lucide-react';
import type { ClassLevel, DiniyiatClass } from '../types';
import { CLASS_LEVELS, createId, formatTimeDisplay } from '../store';
import { MediaImage } from './MediaImage';

const DINIYIAT_IMAGE = '/src/assets/images/diniyiat_books_1797778467310.jpg';

interface DiniyiatPageProps {
  classes: DiniyiatClass[];
  onSaveClass: (item: DiniyiatClass) => void;
  onDeleteClass: (id: string) => void;
}

export function DiniyiatPage({ classes, onSaveClass, onDeleteClass }: DiniyiatPageProps) {
  const [levelFilter, setLevelFilter] = useState<'All' | ClassLevel>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<DiniyiatClass | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [level, setLevel] = useState<ClassLevel>('Open');
  const [days, setDays] = useState('');
  const [startTime, setStartTime] = useState('');
  const [endTime, setEndTime] = useState('');
  const [instructor, setInstructor] = useState('');
  const [venue, setVenue] = useState('');
  const [notes, setNotes] = useState('');

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return classes.filter((c) => {
      if (levelFilter !== 'All' && c.level !== levelFilter) return false;
      if (!q) return true;
      return (
        c.title.toLowerCase().includes(q) ||
        c.instructor.toLowerCase().includes(q) ||
        c.days.toLowerCase().includes(q) ||
        c.venue.toLowerCase().includes(q)
      );
    });
  }, [classes, levelFilter, searchQuery]);

  const openCreate = () => {
    setEditing(null);
    setTitle('');
    setLevel('Open');
    setDays('');
    setStartTime('');
    setEndTime('');
    setInstructor('');
    setVenue('');
    setNotes('');
    setModalOpen(true);
  };

  const openEdit = (item: DiniyiatClass) => {
    setEditing(item);
    setTitle(item.title);
    setLevel(item.level);
    setDays(item.days);
    setStartTime(item.startTime);
    setEndTime(item.endTime);
    setInstructor(item.instructor);
    setVenue(item.venue);
    setNotes(item.notes);
    setModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedTitle = title.trim();
    if (!trimmedTitle) return;
    onSaveClass({
      id: editing ? editing.id : createId(),
      title: trimmedTitle,
      level,
      days: days.trim(),
      startTime,
      endTime,
      instructor: instructor.trim(),
      venue: venue.trim(),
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
            src={DINIYIAT_IMAGE}
            alt="Classic study books and open notebook on wooden desk"
            className="w-full h-full object-cover opacity-35"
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
              Diniyiat Classes
            </h1>
            <p className="text-sm sm:text-base text-[#D6DFD8] leading-relaxed">
              Manage schedules, levels, instructors, rooms, and syllabus notes for Diniyiat
              education.
            </p>
          </div>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-[#073121] bg-[#D5B16C] hover:bg-[#E2C280] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add Class</span>
          </button>
        </div>
      </section>

      {/* Filter & Search Toolbar */}
      <section className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div
          role="tablist"
          aria-label="Filter by class level"
          className="flex flex-wrap items-center gap-1 p-1 rounded-md bg-[#041E14] border border-[#F5F1E8]/10 w-fit"
        >
          {(['All', ...CLASS_LEVELS] as const).map((lvl) => {
            const active = levelFilter === lvl;
            return (
              <button
                key={lvl}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setLevelFilter(lvl)}
                className={`px-3.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[#0C3F2B] text-[#D5B16C]'
                    : 'text-[#D6DFD8] hover:text-[#F5F1E8]'
                }`}
              >
                {lvl}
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
            placeholder="Search class, teacher, or day"
            aria-label="Search classes"
            className="w-full pl-10 pr-4 py-2 text-sm rounded-md bg-[#041E14] border border-[#F5F1E8]/15 text-[#F5F1E8] placeholder-[#98B0A1]/80 focus:border-[#D5B16C]"
          />
        </div>
      </section>

      {/* Class Directory */}
      {classes.length === 0 ? (
        <section className="bg-[#0C3F2B] border border-[#F5F1E8]/15 rounded-lg px-6 py-16 text-center space-y-4">
          <BookOpen className="w-9 h-9 mx-auto text-[#D5B16C]/70 stroke-[1.25]" aria-hidden="true" />
          <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#F5F1E8]">
            No Diniyiat classes added yet
          </h2>
          <p className="text-sm text-[#D6DFD8] max-w-md mx-auto">
            Add your real class schedule including level, days, timings, instructor, and venue.
          </p>
          <div className="pt-2">
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-[#073121] bg-[#D5B16C] hover:bg-[#E2C280] rounded-md transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add First Class</span>
            </button>
          </div>
        </section>
      ) : filtered.length === 0 ? (
        <section className="bg-[#0C3F2B] border border-[#F5F1E8]/15 rounded-lg px-6 py-12 text-center space-y-2">
          <p className="text-base font-medium text-[#F5F1E8]">No classes match your filter</p>
          <button
            type="button"
            onClick={() => {
              setLevelFilter('All');
              setSearchQuery('');
            }}
            className="text-xs font-medium text-[#D5B16C] hover:underline cursor-pointer"
          >
            Reset filters
          </button>
        </section>
      ) : (
        <section className="bg-[#0C3F2B] border border-[#F5F1E8]/15 rounded-lg divide-y divide-[#F5F1E8]/12">
          {filtered.map((item) => {
            const timeRange =
              item.startTime && item.endTime
                ? `${formatTimeDisplay(item.startTime)} – ${formatTimeDisplay(item.endTime)}`
                : item.startTime
                  ? formatTimeDisplay(item.startTime)
                  : '';
            return (
              <article key={item.id} className="p-6 sm:p-7 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="space-y-1.5">
                    <div className="text-xs text-[#D5B16C] font-medium">
                      <span>{item.level} Group</span>
                      {item.days ? (
                        <>
                          <span aria-hidden="true" className="mx-2 text-[#F5F1E8]/30">
                            ·
                          </span>
                          <span className="text-[#D6DFD8]">{item.days}</span>
                        </>
                      ) : null}
                      {timeRange ? (
                        <>
                          <span aria-hidden="true" className="mx-2 text-[#F5F1E8]/30">
                            ·
                          </span>
                          <span className="font-mono-tabular text-[#D6DFD8]">{timeRange}</span>
                        </>
                      ) : null}
                    </div>
                    <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#F5F1E8]">
                      {item.title}
                    </h2>
                    <div className="text-sm text-[#98B0A1]">
                      {item.instructor ? <span>Instructor: {item.instructor}</span> : null}
                      {item.instructor && item.venue ? (
                        <span aria-hidden="true" className="mx-2 text-[#F5F1E8]/30">
                          ·
                        </span>
                      ) : null}
                      {item.venue ? <span>Venue: {item.venue}</span> : null}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEdit(item)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#D6DFD8] hover:text-[#F5F1E8] border border-[#F5F1E8]/20 hover:bg-[#135138] rounded-md transition-colors cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setDeletingId((cur) => (cur === item.id ? null : item.id))
                      }
                      aria-label={`Delete ${item.title}`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#F5C2C2] border border-[#A83232]/50 hover:bg-[#A83232]/20 rounded-md transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete</span>
                    </button>
                  </div>
                </div>

                {item.notes ? (
                  <p className="text-sm text-[#D6DFD8] leading-relaxed max-w-3xl whitespace-pre-line">
                    {item.notes}
                  </p>
                ) : null}

                {deletingId === item.id ? (
                  <div className="pt-2 flex items-center gap-3 text-xs border-t border-[#F5F1E8]/10">
                    <span className="text-[#F5C2C2]">Remove this class permanently?</span>
                    <button
                      type="button"
                      onClick={() => {
                        onDeleteClass(item.id);
                        setDeletingId(null);
                      }}
                      className="px-3 py-1.5 rounded bg-[#A83232] text-[#F5F1E8] hover:bg-[#8E2929] font-semibold cursor-pointer"
                    >
                      Confirm Delete
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeletingId(null)}
                      className="px-3 py-1.5 rounded border border-[#F5F1E8]/20 text-[#D6DFD8] cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                ) : null}
              </article>
            );
          })}
        </section>
      )}

      {/* Add/Edit Class Modal */}
      {modalOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="class-modal-title"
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
                id="class-modal-title"
                className="font-display text-2xl font-semibold text-[#F5F1E8]"
              >
                {editing ? 'Edit Diniyiat Class' : 'Add Diniyiat Class'}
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
                  Class Title <span className="text-[#D46A6A]">*</span>
                </label>
                <input
                  type="text"
                  required
                  maxLength={140}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Enter class or subject name"
                  className="w-full px-3.5 py-2.5 text-sm rounded-md bg-[#073121] border border-[#F5F1E8]/20 text-[#F5F1E8] placeholder-[#98B0A1]/70 focus:border-[#D5B16C]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#D6DFD8] mb-1.5">
                    Level / Group
                  </label>
                  <select
                    value={level}
                    onChange={(e) => setLevel(e.target.value as ClassLevel)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-md bg-[#073121] border border-[#F5F1E8]/20 text-[#F5F1E8] focus:border-[#D5B16C]"
                  >
                    {CLASS_LEVELS.map((lvl) => (
                      <option key={lvl} value={lvl} className="bg-[#073121] text-[#F5F1E8]">
                        {lvl}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#D6DFD8] mb-1.5">Days</label>
                  <input
                    type="text"
                    maxLength={120}
                    value={days}
                    onChange={(e) => setDays(e.target.value)}
                    placeholder="e.g. Saturday & Sunday"
                    className="w-full px-3.5 py-2.5 text-sm rounded-md bg-[#073121] border border-[#F5F1E8]/20 text-[#F5F1E8] placeholder-[#98B0A1]/70 focus:border-[#D5B16C]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#D6DFD8] mb-1.5">
                    Start Time
                  </label>
                  <input
                    type="time"
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-md bg-[#073121] border border-[#F5F1E8]/20 text-[#F5F1E8] font-mono-tabular focus:border-[#D5B16C]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#D6DFD8] mb-1.5">
                    End Time
                  </label>
                  <input
                    type="time"
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-md bg-[#073121] border border-[#F5F1E8]/20 text-[#F5F1E8] font-mono-tabular focus:border-[#D5B16C]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#D6DFD8] mb-1.5">
                    Instructor / Teacher
                  </label>
                  <input
                    type="text"
                    maxLength={120}
                    value={instructor}
                    onChange={(e) => setInstructor(e.target.value)}
                    placeholder="Instructor name"
                    className="w-full px-3.5 py-2.5 text-sm rounded-md bg-[#073121] border border-[#F5F1E8]/20 text-[#F5F1E8] placeholder-[#98B0A1]/70 focus:border-[#D5B16C]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#D6DFD8] mb-1.5">
                    Venue / Room
                  </label>
                  <input
                    type="text"
                    maxLength={160}
                    value={venue}
                    onChange={(e) => setVenue(e.target.value)}
                    placeholder="Room or center"
                    className="w-full px-3.5 py-2.5 text-sm rounded-md bg-[#073121] border border-[#F5F1E8]/20 text-[#F5F1E8] placeholder-[#98B0A1]/70 focus:border-[#D5B16C]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#D6DFD8] mb-1.5">
                  Curriculum &amp; Notes
                </label>
                <textarea
                  rows={3}
                  maxLength={800}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Syllabus topics, books required, or age group notes"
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
                {editing ? 'Update Class' : 'Save Class'}
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
}
