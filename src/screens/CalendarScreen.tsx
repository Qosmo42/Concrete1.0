import React, { useMemo, useState } from 'react';
import { useLifeOS } from '../context/LifeOSContext';
import { CalendarEvent, CategoryDomain } from '../types';

const TIME_SLOTS = [
  { label: '08:00 AM', startHour: 8, endHour: 10 },
  { label: '10:00 AM', startHour: 10, endHour: 12 },
  { label: '12:00 PM', startHour: 12, endHour: 14 },
  { label: '02:00 PM', startHour: 14, endHour: 16 },
  { label: '04:00 PM', startHour: 16, endHour: 19 },
];

const SHORT_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function CalendarScreen() {
  const { state, addEvent, updateEvent, deleteEvent, resolveScheduleConflicts } = useLifeOS();
  const todayIso = toIsoDate(new Date());
  const todayNum = new Date().getDate();

  const [viewMode, setViewMode] = useState<'Day' | 'Week' | 'Month'>('Week');
  const [catFilter, setCatFilter] = useState<'All' | CategoryDomain>('All');
  const [search, setSearch] = useState('');
  const [selectedDayNum, setSelectedDayNum] = useState<number>(todayNum);
  const [selectedEventId, setSelectedEventId] = useState<string>('');
  const [weekOffset, setWeekOffset] = useState<number>(0);

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<CategoryDomain>('Professional');
  const [date, setDate] = useState(todayIso);
  const [startTime, setStartTime] = useState('10:00');
  const [endTime, setEndTime] = useState('11:30');
  const [location, setLocation] = useState('');
  const [description, setDescription] = useState('');
  const [reminder, setReminder] = useState('10 minutes before');
  const [recurrence, setRecurrence] = useState('Does not repeat');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const weekDays = useMemo(() => {
    const now = new Date();
    const dayOfWeek = now.getDay(); // 0=Sun..6=Sat
    const mondayOffset = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() + mondayOffset + weekOffset * 7);
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i);
      return {
        label: SHORT_DAYS[d.getDay()],
        month: SHORT_MONTHS[d.getMonth()],
        monthIndex: d.getMonth(),
        year: d.getFullYear(),
        num: d.getDate(),
        date: toIsoDate(d),
      };
    });
  }, [weekOffset]);

  const monthCalendar = useMemo(() => {
    const anchor = weekDays[3] || weekDays[0];
    const year = anchor.year;
    const monthIdx = anchor.monthIndex;
    const firstOfMonth = new Date(year, monthIdx, 1);
    const daysInMonth = new Date(year, monthIdx + 1, 0).getDate();
    const leadingBlanks = (firstOfMonth.getDay() + 6) % 7; // Mon=0..Sun=6
    const cells: ({ num: number; date: string; label: string } | null)[] = [];
    for (let i = 0; i < leadingBlanks; i += 1) {
      cells.push(null);
    }
    for (let day = 1; day <= daysInMonth; day += 1) {
      const d = new Date(year, monthIdx, day);
      cells.push({
        num: day,
        date: toIsoDate(d),
        label: SHORT_DAYS[d.getDay()],
      });
    }
    return {
      monthLabel: SHORT_MONTHS[monthIdx],
      year,
      cells,
    };
  }, [weekDays]);

  const filteredEvents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.events.filter((ev) => {
      if (catFilter !== 'All' && ev.category !== catFilter) return false;
      if (q && !ev.title.toLowerCase().includes(q) && !ev.location.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [state.events, catFilter, search]);

  const selectedEvent = useMemo(
    () => filteredEvents.find((e) => e.id === selectedEventId) || filteredEvents[0] || state.events[0],
    [filteredEvents, selectedEventId, state.events]
  );

  const selectedDayInfo = weekDays.find((d) => d.num === selectedDayNum) || weekDays[0];
  const dayEvents = useMemo(
    () => filteredEvents.filter((e) => e.date === selectedDayInfo.date || e.dayNum === selectedDayNum),
    [filteredEvents, selectedDayInfo.date, selectedDayNum]
  );

  const conflictCount = useMemo(
    () => state.events.filter((e) => e.hasConflict).length,
    [state.events]
  );

  const openCreateModal = (defaultDate = todayIso, defaultStart = '10:00') => {
    setEditingId(null);
    setTitle('');
    setCategory('Professional');
    setDate(defaultDate);
    setStartTime(defaultStart);
    setEndTime('11:30');
    setLocation('Conference Room A / Zoom');
    setDescription('');
    setReminder('10 minutes before');
    setRecurrence('Does not repeat');
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (ev: CalendarEvent) => {
    setEditingId(ev.id);
    setTitle(ev.title);
    setCategory(ev.category);
    setDate(ev.date);
    setStartTime(ev.startTime);
    setEndTime(ev.endTime);
    setLocation(ev.location);
    setDescription(ev.description);
    setReminder(ev.reminder);
    setRecurrence(ev.recurrence);
    setFormError(null);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setFormError('Please enter an event title.');
      return;
    }
    setSaving(true);
    setFormError(null);

    const parsed = new Date(`${date}T12:00:00`);
    const dayObj = weekDays.find((d) => d.date === date) || {
      label: Number.isNaN(parsed.getTime()) ? 'Mon' : SHORT_DAYS[parsed.getDay()],
      num: Number.isNaN(parsed.getTime()) ? todayNum : parsed.getDate(),
    };

    const res = editingId
      ? await updateEvent(editingId, {
          title: title.trim(),
          category,
          date,
          dayLabel: dayObj.label,
          dayNum: dayObj.num,
          startTime,
          endTime,
          location: location.trim() || 'Virtual',
          description: description.trim(),
          reminder,
          recurrence,
        })
      : await addEvent({
          title: title.trim(),
          date,
          dayLabel: dayObj.label,
          dayNum: dayObj.num,
          startTime,
          endTime,
          durationLabel: '1h',
          category,
          location: location.trim() || 'Virtual',
          description: description.trim(),
          reminder,
          recurrence,
          attendeesCount: 1,
        });

    setSaving(false);
    if (res.error) {
      setFormError(res.error);
      return;
    }
    setSelectedDayNum(dayObj.num);
    setModalOpen(false);
  };

  const firstDay = weekDays[0];
  const lastDay = weekDays[6];
  const rangeLabel = `${firstDay.month} ${firstDay.num} - ${
    firstDay.month !== lastDay.month ? `${lastDay.month} ` : ''
  }${lastDay.num}, ${lastDay.year}`;

  return (
    <div className="flex flex-col w-full">
      {/* Top Controls & View Switcher Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 mb-8">
        <div className="flex items-center gap-3">
          <div className="flex items-center bg-surface-container-low rounded-xl p-1 shadow-sm">
            <button
              type="button"
              onClick={() => setWeekOffset((v) => v - 1)}
              className="p-2 rounded-lg hover:bg-surface-container-high text-on-surface-variant transition-colors cursor-pointer"
              title="Previous Period"
            >
              <span className="material-symbols-outlined text-xl">chevron_left</span>
            </button>
            <span className="px-4 font-display text-base sm:text-xl font-semibold text-on-surface tabular-nums">
              {rangeLabel}
            </span>
            <button
              type="button"
              onClick={() => setWeekOffset((v) => v + 1)}
              className="p-2 rounded-lg hover:bg-surface-container-high text-on-surface-variant transition-colors cursor-pointer"
              title="Next Period"
            >
              <span className="material-symbols-outlined text-xl">chevron_right</span>
            </button>
          </div>
          <button
            type="button"
            onClick={() => {
              setWeekOffset(0);
              setSelectedDayNum(todayNum);
            }}
            className="px-4 py-2 rounded-xl bg-surface-container-low text-on-surface text-xs font-medium hover:bg-surface-container-high transition-colors shadow-sm cursor-pointer"
          >
            Today
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Category Filter */}
          <div className="flex items-center bg-surface-container-low p-1 rounded-xl shadow-sm">
            {(['All', 'Personal', 'Professional'] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCatFilter(cat)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-all cursor-pointer ${
                  catFilter === cat
                    ? 'bg-primary text-on-primary shadow-sm'
                    : 'text-on-surface-variant hover:text-on-surface'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          {/* View Switcher */}
          <div className="flex items-center bg-surface-container-low p-1 rounded-xl shadow-sm">
            {(['Day', 'Week', 'Month'] as const).map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setViewMode(v)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-all cursor-pointer ${
                  viewMode === v
                    ? 'bg-surface-container-lowest text-on-surface shadow-sm'
                    : 'text-on-surface-variant hover:text-on-surface'
                }`}
              >
                {v}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => openCreateModal()}
            className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary text-on-primary text-sm font-semibold hover:opacity-95 transition-all shadow-[0_4px_20px_-2px_rgba(79,70,229,0.2)] cursor-pointer"
          >
            <span className="material-symbols-outlined text-xl">add</span>
            <span>Create Event</span>
          </button>
        </div>
      </div>

      {/* Search, Quick Tip & Legend */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div className="flex items-center gap-3 bg-surface-container-low px-4 py-2 rounded-xl w-full max-w-sm shadow-sm">
          <span className="material-symbols-outlined text-outline text-lg">search</span>
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search events, locations, attendees..."
            className="bg-transparent border-none outline-none w-full text-sm text-on-surface placeholder:text-outline"
          />
        </div>
        <div className="flex flex-wrap items-center gap-4 text-xs text-outline">
          <span className="hidden md:inline text-on-surface-variant">
            Tip: Click any empty slot to schedule, or select an event to edit
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-secondary" /> Personal
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-primary-container" /> Professional
          </span>
          <span className="flex items-center gap-1.5">
            <span className="material-symbols-outlined text-sm text-error">warning</span> Conflict ({conflictCount})
          </span>
        </div>
      </div>

      {/* Main Grid + Side Panel */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Left 8 Cols: Calendar Grid */}
        <div className="xl:col-span-8 bg-surface-container-lowest rounded-2xl shadow-[0_4px_20px_-2px_rgba(79,70,229,0.06)] p-6 flex flex-col">
          {viewMode === 'Week' && (
            <>
              <div className="grid grid-cols-8 gap-2 pb-4 mb-4">
                <div className="text-[11px] text-outline uppercase tracking-wider text-center py-2 font-medium">
                  Time
                </div>
                {weekDays.map((d) => {
                  const isSelected = d.num === selectedDayNum;
                  return (
                    <button
                      key={d.date}
                      type="button"
                      onClick={() => setSelectedDayNum(d.num)}
                      className={`text-center py-2 rounded-xl transition-all cursor-pointer ${
                        isSelected
                          ? 'bg-primary-container text-on-primary-container shadow-sm'
                          : 'bg-surface-container-low hover:bg-surface-container'
                      }`}
                    >
                      <div className={`text-[11px] uppercase ${isSelected ? 'opacity-85' : 'text-outline'}`}>
                        {d.label}
                      </div>
                      <div className="font-display text-base font-semibold tabular-nums">{d.num}</div>
                    </button>
                  );
                })}
              </div>

              <div className="flex-1 overflow-y-auto max-h-[620px] space-y-2.5">
                {TIME_SLOTS.map((slot) => (
                  <div key={slot.label} className="grid grid-cols-8 gap-2 min-h-[72px] items-start">
                    <div className="text-[11px] text-outline text-right pr-2 pt-1 tabular-nums">{slot.label}</div>
                    <div className="col-span-7 grid grid-cols-7 gap-2 h-full">
                      {weekDays.map((day) => {
                        const cellEvents = filteredEvents.filter((ev) => {
                          const hour = parseInt(ev.startTime.split(':')[0], 10);
                          return (
                            (ev.date === day.date || ev.dayNum === day.num) &&
                            hour >= slot.startHour &&
                            hour < slot.endHour
                          );
                        });
                        if (cellEvents.length === 0) {
                          return (
                            <button
                              key={`${slot.label}-${day.date}`}
                              type="button"
                              onClick={() =>
                                openCreateModal(
                                  day.date,
                                  `${String(slot.startHour).padStart(2, '0')}:00`
                                )
                              }
                              title={`Create event on ${day.label} ${day.num} at ${slot.label}`}
                              className="group h-full min-h-[64px] rounded-lg border border-dashed border-transparent hover:border-primary/30 hover:bg-surface-container-low transition-colors cursor-pointer flex items-center justify-center"
                            >
                              <span className="opacity-0 group-hover:opacity-100 text-[11px] font-medium text-primary transition-opacity">
                                + Add
                              </span>
                            </button>
                          );
                        }
                        return (
                          <div key={`${slot.label}-${day.date}`} className="flex flex-col gap-1.5">
                            {cellEvents.map((ev) => {
                              const isPro = ev.category === 'Professional';
                              const isCurrent = selectedEvent?.id === ev.id;
                              return (
                                <button
                                  key={ev.id}
                                  type="button"
                                  onClick={() => {
                                    setSelectedEventId(ev.id);
                                    setSelectedDayNum(ev.dayNum);
                                  }}
                                  className={`text-left p-2 rounded-xl border transition-all cursor-pointer shadow-sm ${
                                    isPro
                                      ? 'bg-primary-container/15 hover:bg-primary-container/25 border-primary/25'
                                      : 'bg-secondary/15 hover:bg-secondary/25 border-secondary/25'
                                  } ${isCurrent ? 'ring-2 ring-primary/40' : ''}`}
                                >
                                  <div className="flex items-center justify-between gap-1">
                                    <span
                                      className={`text-[11px] font-semibold truncate ${
                                        isPro ? 'text-primary' : 'text-secondary'
                                      }`}
                                    >
                                      {ev.title}
                                    </span>
                                    {ev.hasConflict ? (
                                      <span
                                        className="material-symbols-outlined text-xs text-error shrink-0"
                                        title="Scheduling Conflict"
                                      >
                                        warning
                                      </span>
                                    ) : ev.recurrence !== 'Does not repeat' ? (
                                      <span className="material-symbols-outlined text-xs text-primary shrink-0">
                                        repeat
                                      </span>
                                    ) : null}
                                  </div>
                                  <p className="text-[11px] text-on-surface-variant tabular-nums mt-0.5">
                                    {ev.startTime} - {ev.endTime}
                                  </p>
                                </button>
                              );
                            })}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}

          {viewMode === 'Day' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between border-b border-surface-container pb-4">
                <div>
                  <h3 className="font-display text-xl font-semibold text-on-surface">
                    {selectedDayInfo.label}, {selectedDayInfo.month} {selectedDayInfo.num}, {selectedDayInfo.year}
                  </h3>
                  <p className="text-xs text-outline">{dayEvents.length} scheduled blocks</p>
                </div>
                <div className="flex gap-1">
                  {weekDays.map((d) => (
                    <button
                      key={d.date}
                      type="button"
                      onClick={() => setSelectedDayNum(d.num)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-medium cursor-pointer ${
                        d.num === selectedDayNum
                          ? 'bg-primary text-on-primary'
                          : 'bg-surface-container-low text-on-surface-variant'
                      }`}
                    >
                      {d.label} {d.num}
                    </button>
                  ))}
                </div>
              </div>
              <div className="space-y-3">
                {dayEvents.length === 0 ? (
                  <div className="p-8 text-center text-sm text-outline bg-surface-container-low rounded-xl">
                    No events scheduled for this day. Click &ldquo;Create Event&rdquo; to schedule a block.
                  </div>
                ) : (
                  dayEvents.map((ev) => (
                    <div
                      key={ev.id}
                      onClick={() => setSelectedEventId(ev.id)}
                      className="p-4 rounded-xl bg-surface-container-low border border-outline-variant/20 flex items-center justify-between cursor-pointer hover:bg-surface-container"
                    >
                      <div className="flex items-center gap-3">
                        <span
                          className={`w-2 h-8 rounded-full shrink-0 ${
                            ev.category === 'Professional' ? 'bg-primary' : 'bg-secondary'
                          }`}
                        />
                        <div>
                          <div className="font-semibold text-sm text-on-surface">{ev.title}</div>
                          <div className="text-xs text-on-surface-variant mt-1">
                            {ev.startTime} - {ev.endTime} · {ev.location}
                          </div>
                        </div>
                      </div>
                      <span
                        className={`text-xs font-semibold ${
                          ev.category === 'Professional' ? 'text-primary' : 'text-secondary'
                        }`}
                      >
                        {ev.category}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {viewMode === 'Month' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-lg font-semibold text-on-surface">
                  {monthCalendar.monthLabel} {monthCalendar.year}
                </h3>
                <span className="text-xs text-outline">Click any date to view or schedule events</span>
              </div>
              <div className="grid grid-cols-7 gap-2 text-center text-xs font-semibold text-outline pb-2">
                {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
                  <div key={d}>{d}</div>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-2">
                {monthCalendar.cells.map((cell, idx) => {
                  if (!cell) {
                    return <div key={`blank-${idx}`} className="min-h-[78px] rounded-xl bg-surface-container-low/40" />;
                  }
                  const evs = filteredEvents.filter((e) => e.date === cell.date || e.dayNum === cell.num);
                  const active = cell.num === selectedDayNum;
                  const isToday = cell.date === todayIso;
                  return (
                    <button
                      key={cell.date}
                      type="button"
                      onClick={() => {
                        setSelectedDayNum(cell.num);
                        if (evs[0]) setSelectedEventId(evs[0].id);
                      }}
                      className={`min-h-[78px] p-2 rounded-xl text-left flex flex-col justify-between transition-all cursor-pointer ${
                        active
                          ? 'bg-primary-container text-on-primary-container shadow-sm'
                          : isToday
                          ? 'bg-primary/10 ring-1 ring-primary/40 text-on-surface'
                          : 'bg-surface-container-low hover:bg-surface-container text-on-surface'
                      }`}
                    >
                      <span className="text-xs font-semibold tabular-nums">{cell.num}</span>
                      <div className="space-y-1">
                        {evs.slice(0, 2).map((ev) => (
                          <div
                            key={ev.id}
                            className={`text-[10px] px-1.5 py-0.5 rounded truncate ${
                              active ? 'bg-white/20 text-white' : 'bg-surface-container-lowest text-primary'
                            }`}
                          >
                            {ev.title}
                          </div>
                        ))}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Right 4 Cols: Selected-Day Details */}
        <div className="xl:col-span-4 bg-surface-container-lowest rounded-2xl shadow-[0_4px_20px_-2px_rgba(79,70,229,0.06)] p-6 flex flex-col justify-between gap-6">
          <div>
            <div className="flex items-center justify-between pb-4 mb-4 border-b border-surface-container">
              <div>
                <span className="text-[11px] text-outline uppercase tracking-wider font-medium">Selected Day</span>
                <h3 className="font-display text-xl font-semibold text-on-surface">
                  {selectedDayInfo.label}, {selectedDayInfo.month} {selectedDayInfo.num}
                </h3>
              </div>
              <span className="px-2.5 py-1 bg-primary-fixed text-on-primary-fixed rounded-lg text-xs font-semibold tabular-nums">
                {dayEvents.length} Events
              </span>
            </div>

            {selectedEvent && (
              <div className="bg-surface-container-low rounded-xl p-4 mb-5 shadow-sm">
                <div className="flex items-center justify-between mb-2">
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                      selectedEvent.category === 'Personal'
                        ? 'bg-secondary-container text-on-secondary-container'
                        : 'bg-primary-container text-on-primary-container'
                    }`}
                  >
                    {selectedEvent.category}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEditModal(selectedEvent)}
                      className="p-1.5 rounded hover:bg-surface-container-high text-on-surface-variant cursor-pointer"
                      title="Edit Event"
                    >
                      <span className="material-symbols-outlined text-base">edit</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteEvent(selectedEvent.id)}
                      className="p-1.5 rounded hover:bg-error-container/40 text-error cursor-pointer"
                      title="Delete Event"
                    >
                      <span className="material-symbols-outlined text-base">delete</span>
                    </button>
                  </div>
                </div>
                <h4 className="font-display text-lg font-semibold text-on-surface mb-2">{selectedEvent.title}</h4>
                <div className="flex items-center gap-2 text-xs text-on-surface-variant mb-1.5 tabular-nums">
                  <span className="material-symbols-outlined text-sm text-outline">schedule</span>
                  <span>
                    {selectedEvent.startTime} - {selectedEvent.endTime} ({selectedEvent.durationLabel})
                  </span>
                </div>
                <div className="flex items-center gap-2 text-xs text-on-surface-variant mb-3">
                  <span className="material-symbols-outlined text-sm text-outline">location_on</span>
                  <span>{selectedEvent.location}</span>
                </div>

                <div className="border-t border-surface-container-highest pt-3 mt-3">
                  <p className="text-[11px] text-outline uppercase mb-2">
                    Attendees ({selectedEvent.attendeesCount || 1})
                  </p>
                  <div className="flex items-center gap-2 mb-3">
                    <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-primary-container text-on-primary-container text-[11px] font-semibold">
                      {selectedEvent.attendeesCount || 1}
                    </span>
                    <span className="text-xs text-on-surface-variant">
                      {(selectedEvent.attendeesCount || 1) === 1
                        ? 'Just you'
                        : `${selectedEvent.attendeesCount} invited`}
                    </span>
                  </div>
                  <p className="text-[11px] text-outline uppercase mb-1.5">Reminders</p>
                  <div className="flex items-center gap-2 text-xs text-on-surface-variant bg-surface-container-lowest p-2 rounded-lg">
                    <span className="material-symbols-outlined text-sm text-primary">notifications_active</span>
                    <span>{selectedEvent.reminder} (Notification)</span>
                  </div>
                </div>
              </div>
            )}

            <div className="space-y-2">
              <p className="text-[11px] text-outline uppercase tracking-wider mb-1">
                Events on {selectedDayInfo.month} {selectedDayNum}
              </p>
              {dayEvents.length === 0 ? (
                <div className="p-4 rounded-xl bg-surface-container-low text-center">
                  <p className="text-xs text-outline mb-2">No events scheduled for this date.</p>
                  <button
                    type="button"
                    onClick={() => openCreateModal(selectedDayInfo.date, '10:00')}
                    className="text-xs font-semibold text-primary hover:underline cursor-pointer"
                  >
                    + Schedule Event for This Day
                  </button>
                </div>
              ) : (
                dayEvents.map((ev) => (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() => setSelectedEventId(ev.id)}
                    className="w-full flex items-center justify-between p-3 rounded-xl bg-surface-container-low hover:bg-surface-container-high transition-all cursor-pointer text-left"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                          ev.category === 'Professional' ? 'bg-primary-container' : 'bg-secondary'
                        }`}
                      />
                      <div className="min-w-0">
                        <p className="font-medium text-sm text-on-surface truncate">{ev.title}</p>
                        <p className="text-xs text-on-surface-variant tabular-nums">{ev.startTime}</p>
                      </div>
                    </div>
                    {ev.hasConflict ? (
                      <span className="material-symbols-outlined text-sm text-error">warning</span>
                    ) : (
                      <span className="material-symbols-outlined text-sm text-outline">chevron_right</span>
                    )}
                  </button>
                ))
              )}
            </div>
          </div>

          {/* Schedule Conflict Checker */}
          <div className="bg-surface-container-low rounded-xl p-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="p-2 bg-primary-container/20 rounded-xl text-primary shrink-0">
                <span className="material-symbols-outlined text-xl">event_available</span>
              </div>
              <div className="min-w-0">
                <p className="font-display text-sm font-semibold text-on-surface">Schedule Conflict Checker</p>
                <p className="text-xs text-on-surface-variant">
                  {conflictCount > 0
                    ? `${conflictCount} overlapping time block(s) flagged`
                    : 'All scheduled events are conflict-free'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={resolveScheduleConflicts}
              disabled={conflictCount === 0}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-opacity cursor-pointer shrink-0 ${
                conflictCount > 0
                  ? 'bg-primary text-on-primary hover:opacity-90'
                  : 'bg-surface-container-high text-outline cursor-default'
              }`}
            >
              {conflictCount > 0 ? 'Resolve' : 'Clear'}
            </button>
          </div>
        </div>
      </div>

      {/* Create / Edit Event Modal */}
      {modalOpen && (
        <div className="fixed inset-0 bg-inverse-surface/40 backdrop-blur-md z-50 flex items-center justify-center p-4">
          <div className="bg-surface-container-lowest rounded-2xl shadow-2xl w-full max-w-lg p-6 sm:p-8 border border-outline-variant/20">
            <div className="flex items-center justify-between mb-6">
              <h3 className="font-display text-xl font-semibold text-on-surface">
                {editingId ? 'Edit Calendar Event' : 'Create New Event'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-2 rounded-full hover:bg-surface-container-high text-on-surface-variant"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-4">
              {formError && (
                <div className="px-4 py-3 rounded-xl bg-error-container text-on-error-container text-xs font-medium flex items-center gap-2">
                  <span className="material-symbols-outlined text-base">error</span>
                  <span>{formError}</span>
                </div>
              )}
              <div>
                <label className="block text-xs font-medium text-outline uppercase mb-1">Event Title</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., Q4 Strategic Alignment"
                  className="w-full bg-surface-container-low px-4 py-2.5 rounded-xl outline-none text-on-surface text-sm focus:ring-2 focus:ring-primary"
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-outline uppercase mb-1">Category</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as CategoryDomain)}
                    className="w-full bg-surface-container-low px-4 py-2.5 rounded-xl outline-none text-on-surface text-sm"
                  >
                    <option value="Professional">Professional</option>
                    <option value="Personal">Personal</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-outline uppercase mb-1">Date</label>
                  <input
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full bg-surface-container-low px-4 py-2.5 rounded-xl outline-none text-on-surface text-sm"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-outline uppercase mb-1">Start Time</label>
                  <input
                    type="time"
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    className="w-full bg-surface-container-low px-4 py-2.5 rounded-xl outline-none text-on-surface text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-outline uppercase mb-1">End Time</label>
                  <input
                    type="time"
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    className="w-full bg-surface-container-low px-4 py-2.5 rounded-xl outline-none text-on-surface text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-outline uppercase mb-1">Location / Link</label>
                <input
                  type="text"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="Conference Room A or Zoom URL"
                  className="w-full bg-surface-container-low px-4 py-2.5 rounded-xl outline-none text-on-surface text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-outline uppercase mb-1">Description</label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Add meeting agenda or notes..."
                  className="w-full bg-surface-container-low px-4 py-2.5 rounded-xl outline-none text-on-surface text-sm resize-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-outline uppercase mb-1">Reminder</label>
                  <select
                    value={reminder}
                    onChange={(e) => setReminder(e.target.value)}
                    className="w-full bg-surface-container-low px-4 py-2.5 rounded-xl outline-none text-on-surface text-sm"
                  >
                    <option>10 minutes before</option>
                    <option>30 minutes before</option>
                    <option>1 hour before</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-outline uppercase mb-1">Recurrence</label>
                  <select
                    value={recurrence}
                    onChange={(e) => setRecurrence(e.target.value)}
                    className="w-full bg-surface-container-low px-4 py-2.5 rounded-xl outline-none text-on-surface text-sm"
                  >
                    <option>Does not repeat</option>
                    <option>Weekly</option>
                    <option>Monthly</option>
                  </select>
                </div>
              </div>
              <div className="flex items-center justify-end gap-3 pt-4">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setModalOpen(false)}
                  className="px-5 py-2.5 rounded-xl text-on-surface-variant text-sm font-medium hover:bg-surface-container-low cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-6 py-2.5 rounded-xl bg-primary text-on-primary text-sm font-semibold hover:opacity-95 shadow-[0_4px_20px_-2px_rgba(79,70,229,0.2)] cursor-pointer disabled:opacity-60 flex items-center gap-2"
                >
                  {saving && (
                    <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  )}
                  <span>{saving ? 'Saving...' : 'Save Event'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
