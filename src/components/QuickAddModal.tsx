import React, { useState } from 'react';
import { useLifeOS } from '../context/LifeOSContext';
import { CURRENCY_META } from '../data/initialData';
import { CategoryDomain, PriorityLevel } from '../types';

interface QuickAddModalProps {
  open: boolean;
  onClose: () => void;
}

type QuickTab = 'task' | 'event' | 'expense' | 'habit';

export function QuickAddModal({ open, onClose }: QuickAddModalProps) {
  const { state, addTask, addEvent, addTransaction, addHabit } = useLifeOS();
  const [tab, setTab] = useState<QuickTab>('task');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<CategoryDomain>('Professional');
  const [priority, setPriority] = useState<PriorityLevel>('High');
  const [amount, setAmount] = useState('');
  const [txCategory, setTxCategory] = useState('Food & Dining');
  const [account, setAccount] = useState(state.accounts[0]?.name || 'Primary Account');
  const [eventStart, setEventStart] = useState('15:00');
  const [eventEnd, setEventEnd] = useState('16:00');
  const [location, setLocation] = useState('Google Meet');
  const [habitFreq, setHabitFreq] = useState<'Daily' | 'Weekdays' | 'Weekly'>('Daily');
  const [habitTarget, setHabitTarget] = useState('20 mins');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  if (!open) return null;

  const currencySymbol = CURRENCY_META[state.settings.currency]?.symbol || '₹';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || saving) return;

    const now = new Date();
    const todayIso = now.toISOString().slice(0, 10);
    const dayLabel = now.toLocaleDateString('en-US', { weekday: 'short' });
    const dayNum = now.getDate();

    setSaving(true);
    setFormError('');
    let res: { error?: string } = {};

    if (tab === 'task') {
      res = await addTask({
        title: title.trim(),
        description: 'Quick-added from LifeOS Command Center.',
        category,
        priority,
        status: 'To do',
        project: category === 'Professional' ? 'General' : 'Personal',
        dueLabel: 'Today, 6:00 PM',
        dueDateTime: `${todayIso}T18:00`,
        estimatedDuration: '45m',
        subtasks: [],
        comments: [],
        isTodayPriority: priority === 'Urgent' || priority === 'High',
      });
    } else if (tab === 'event') {
      res = await addEvent({
        title: title.trim(),
        date: todayIso,
        dayLabel,
        dayNum,
        startTime: eventStart,
        endTime: eventEnd,
        durationLabel: '1h',
        category,
        location: location.trim() || 'Virtual',
        description: 'Added via Quick Add',
        reminder: '10 minutes before',
        recurrence: 'Does not repeat',
        attendeesCount: 2,
      });
    } else if (tab === 'expense') {
      const parsed = Math.abs(Number(amount)) || 0;
      if (parsed <= 0) {
        setSaving(false);
        setFormError('Please enter an amount greater than 0.');
        return;
      }
      res = await addTransaction({
        title: title.trim(),
        subtitle: 'Quick Expense Log',
        category: txCategory,
        account: account || 'Default Account',
        date: todayIso,
        time: now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        type: 'Expense',
        amount: parsed,
        paymentMethod: 'UPI / GPay',
      });
    } else if (tab === 'habit') {
      res = await addHabit({
        title: title.trim(),
        category: category === 'Professional' ? 'Professional' : 'Health',
        frequency: habitFreq,
        targetLabel: habitTarget.trim() || '15 mins',
        streakDays: 1,
        completedToday: false,
        recentDots: [true, true, false],
      });
    }

    setSaving(false);
    if (res.error) {
      setFormError(res.error);
      return;
    }

    setTitle('');
    setAmount('');
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-inverse-surface/40 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-surface-container-lowest w-full max-w-lg rounded-2xl p-6 sm:p-8 shadow-2xl border border-outline-variant/20">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h2 className="font-display text-xl font-semibold text-on-surface">Quick Add</h2>
            <p className="text-xs text-outline mt-0.5">Capture tasks, calendar events, expenses, or habits instantly.</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full hover:bg-surface-container text-on-surface-variant"
            aria-label="Close modal"
          >
            <span className="material-symbols-outlined">close</span>
          </button>
        </div>

        <div className="grid grid-cols-4 gap-1 bg-surface-container-low p-1 rounded-xl mb-6">
          {(
            [
              { id: 'task', label: 'Task', icon: 'task_alt' },
              { id: 'event', label: 'Event', icon: 'calendar_month' },
              { id: 'expense', label: 'Expense', icon: 'payments' },
              { id: 'habit', label: 'Habit', icon: 'track_changes' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`py-2 px-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                tab === item.id
                  ? 'bg-primary text-on-primary shadow-sm'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              <span className="material-symbols-outlined text-base">{item.icon}</span>
              <span>{item.label}</span>
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-on-surface-variant mb-1.5">
              {tab === 'expense' ? 'Merchant / Description' : 'Title'}
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={
                tab === 'task'
                  ? 'e.g., Audit API rate limits'
                  : tab === 'event'
                  ? 'e.g., Design Crit Sync'
                  : tab === 'expense'
                  ? 'e.g., Coffee shop'
                  : 'e.g., Evening Walk (30m)'
              }
              className="w-full bg-surface-container-low px-4 py-3 rounded-xl text-sm text-on-surface outline-none focus:ring-2 focus:ring-primary"
            />
          </div>

          {tab === 'task' && (
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-on-surface-variant mb-1.5">
                  Category
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as CategoryDomain)}
                  className="w-full bg-surface-container-low px-4 py-3 rounded-xl text-sm text-on-surface outline-none"
                >
                  <option value="Professional">Professional</option>
                  <option value="Personal">Personal</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-on-surface-variant mb-1.5">
                  Priority
                </label>
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as PriorityLevel)}
                  className="w-full bg-surface-container-low px-4 py-3 rounded-xl text-sm text-on-surface outline-none"
                >
                  <option value="Urgent">Urgent</option>
                  <option value="High">High</option>
                  <option value="Medium">Medium</option>
                  <option value="Low">Low</option>
                </select>
              </div>
            </div>
          )}

          {tab === 'event' && (
            <>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-on-surface-variant mb-1.5">
                    Start Time
                  </label>
                  <input
                    type="time"
                    value={eventStart}
                    onChange={(e) => setEventStart(e.target.value)}
                    className="w-full bg-surface-container-low px-4 py-3 rounded-xl text-sm text-on-surface outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-on-surface-variant mb-1.5">
                    End Time
                  </label>
                  <input
                    type="time"
                    value={eventEnd}
                    onChange={(e) => setEventEnd(e.target.value)}
                    className="w-full bg-surface-container-low px-4 py-3 rounded-xl text-sm text-on-surface outline-none"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-on-surface-variant mb-1.5">
                    Domain
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as CategoryDomain)}
                    className="w-full bg-surface-container-low px-4 py-3 rounded-xl text-sm text-on-surface outline-none"
                  >
                    <option value="Professional">Professional</option>
                    <option value="Personal">Personal</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-on-surface-variant mb-1.5">
                    Location / Link
                  </label>
                  <input
                    type="text"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    className="w-full bg-surface-container-low px-4 py-3 rounded-xl text-sm text-on-surface outline-none"
                  />
                </div>
              </div>
            </>
          )}

          {tab === 'expense' && (
            <>
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-on-surface-variant mb-1.5">
                  Amount ({currencySymbol})
                </label>
                <input
                  type="number"
                  required
                  min="1"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="1250"
                  className="w-full bg-surface-container-low px-4 py-3 rounded-xl text-lg font-semibold font-financial-tabular text-on-surface outline-none focus:ring-2 focus:ring-primary"
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-on-surface-variant mb-1.5">
                    Category
                  </label>
                  <select
                    value={txCategory}
                    onChange={(e) => setTxCategory(e.target.value)}
                    className="w-full bg-surface-container-low px-4 py-3 rounded-xl text-sm text-on-surface outline-none"
                  >
                    <option>Food &amp; Dining</option>
                    <option>Transportation</option>
                    <option>Shopping</option>
                    <option>Utilities &amp; Bills</option>
                    <option>Tech &amp; Gadgets</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-on-surface-variant mb-1.5">
                    Account
                  </label>
                  <select
                    value={account}
                    onChange={(e) => setAccount(e.target.value)}
                    className="w-full bg-surface-container-low px-4 py-3 rounded-xl text-sm text-on-surface outline-none"
                  >
                    {state.accounts.length > 0 ? (
                      state.accounts.map((acc) => (
                        <option key={acc.id} value={acc.name}>
                          {acc.name}
                        </option>
                      ))
                    ) : (
                      <option value="Primary Account">Primary Account</option>
                    )}
                  </select>
                </div>
              </div>
            </>
          )}

          {tab === 'habit' && (
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-on-surface-variant mb-1.5">
                  Frequency
                </label>
                <select
                  value={habitFreq}
                  onChange={(e) => setHabitFreq(e.target.value as 'Daily' | 'Weekdays' | 'Weekly')}
                  className="w-full bg-surface-container-low px-4 py-3 rounded-xl text-sm text-on-surface outline-none"
                >
                  <option value="Daily">Daily</option>
                  <option value="Weekdays">Weekdays</option>
                  <option value="Weekly">Weekly</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-on-surface-variant mb-1.5">
                  Target Metric
                </label>
                <input
                  type="text"
                  value={habitTarget}
                  onChange={(e) => setHabitTarget(e.target.value)}
                  placeholder="e.g., 20 mins"
                  className="w-full bg-surface-container-low px-4 py-3 rounded-xl text-sm text-on-surface outline-none"
                />
              </div>
            </div>
          )}

          {formError && (
            <div className="px-4 py-2.5 rounded-xl bg-error-container text-on-error-container text-xs font-medium">
              {formError}
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-surface-container">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl text-sm font-medium text-on-surface-variant hover:bg-surface-container"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-6 py-2.5 rounded-xl bg-primary text-on-primary text-sm font-semibold hover:opacity-95 shadow-[0_4px_20px_-2px_rgba(79,70,229,0.2)] cursor-pointer disabled:opacity-60"
            >
              {saving ? 'Saving...' : 'Save to LifeOS'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
