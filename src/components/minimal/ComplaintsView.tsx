import { FormEvent, useState } from 'react';
import { Send, ShieldAlert } from 'lucide-react';
import { useFirebase } from '../../lib/FirebaseContext';
import { submitComplaint } from '../../lib/firestoreService';
import { ComplaintCategory, ComplaintStatus, formatTimestamp } from '../../lib/firestoreTypes';
import { NotificationKind } from '../../shared/types';

interface ComplaintsViewProps {
  onSignIn: () => void;
  onOpenAdminComplaints: () => void;
  notify: (kind: NotificationKind, title: string, message: string) => void;
}

const CATEGORY_LABELS: Record<ComplaintCategory, string> = {
  rules: 'Порушення правил',
  technical: 'Технічна проблема',
  organization: 'Організація конкурсу',
  participant: 'Учасник або куратор',
  other: 'Інше',
};

const STATUS_LABELS: Record<ComplaintStatus, { label: string; color: string }> = {
  new: { label: 'Надіслано', color: 'text-[var(--warn)]' },
  in_review: { label: 'На розгляді', color: 'text-[var(--accent)]' },
  resolved: { label: 'Вирішено', color: 'text-[var(--ok)]' },
  rejected: { label: 'Відхилено', color: 'text-[var(--danger)]' },
};

export function ComplaintsView({
  onSignIn,
  onOpenAdminComplaints,
  notify,
}: ComplaintsViewProps) {
  const { user, profile, isAdmin, countries, complaints } = useFirebase();
  const [category, setCategory] = useState<ComplaintCategory>('rules');
  const [subject, setSubject] = useState('');
  const [countryCode, setCountryCode] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const myComplaints = isAdmin
    ? complaints.filter((c) => c.authorId === user?.uid)
    : complaints;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (!subject.trim() || !message.trim()) {
      notify('validation', 'Заповніть поля', 'Вкажіть тему та детальний опис скарги.');
      return;
    }
    setSubmitting(true);
    try {
      await submitComplaint({
        authorId: user.uid,
        authorName: profile?.displayName || user.displayName || 'Учасник',
        category,
        subject: subject.trim(),
        message: message.trim(),
        countryCode,
      });
      setSubject('');
      setMessage('');
      setCountryCode('');
      notify(
        'success',
        'Скаргу надіслано',
        'Звернення миттєво передано адміністратору конкурсу.'
      );
    } catch (err) {
      notify(
        'error',
        'Не вдалося надіслати',
        err instanceof Error ? err.message : 'Спробуйте ще раз.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (!user) {
    return (
      <div className="max-w-lg mx-auto py-12 text-center space-y-4">
        <div className="min-card p-8 space-y-4">
          <ShieldAlert className="w-8 h-8 text-[var(--accent)] mx-auto" />
          <h1 className="font-display text-2xl font-bold text-[var(--ink)]">
            Скарги та звернення
          </h1>
          <p className="text-sm text-[var(--ink-muted)] leading-relaxed">
            Увійдіть через Google, щоб надіслати приватну скаргу безпосередньо адміністратору та відстежувати відповідь.
          </p>
          <button
            type="button"
            onClick={onSignIn}
            className="min-btn-primary rounded-lg px-5 py-2.5 text-sm font-medium cursor-pointer"
          >
            Увійти через Google
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto space-y-8 pb-16">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[var(--border)] pb-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[var(--ink)]">
            Скарги адміністратору
          </h1>
          <p className="mt-1 text-sm text-[var(--ink-muted)]">
            Усі звернення конфіденційні — їх бачите лише ви та адміністратор конкурсу.
          </p>
        </div>
        {isAdmin && (
          <button
            type="button"
            onClick={onOpenAdminComplaints}
            className="min-btn-secondary rounded-lg px-4 py-2 text-xs font-medium cursor-pointer whitespace-nowrap shrink-0"
          >
            Вхідні скарги ({complaints.length}) →
          </button>
        )}
      </div>

      <form onSubmit={handleSubmit} className="min-card p-6 space-y-4">
        <h2 className="font-display text-base font-bold text-[var(--ink)]">
          Нове звернення
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div className="space-y-1">
            <label className="text-xs font-medium text-[var(--ink-secondary)]">Категорія</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as ComplaintCategory)}
              className="min-input w-full px-3 py-2 text-sm"
            >
              {Object.entries(CATEGORY_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-[var(--ink-secondary)]">
              Країна (необов’язково)
            </label>
            <select
              value={countryCode}
              onChange={(e) => setCountryCode(e.target.value)}
              className="min-input w-full px-3 py-2 text-sm"
            >
              <option value="">Не вказано</option>
              {countries.map((c) => (
                <option key={c.id} value={c.code}>
                  {c.code} — {c.nameUk}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="space-y-1">
          <label className="text-xs font-medium text-[var(--ink-secondary)]">Тема</label>
          <input
            type="text"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="Коротко опишіть проблему..."
            className="min-input w-full px-3 py-2 text-sm"
            maxLength={120}
            required
          />
        </div>

        <div className="space-y-1">
          <label className="text-xs font-medium text-[var(--ink-secondary)]">Опис ситуації</label>
          <textarea
            rows={4}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Детально опишіть, що сталося, коли та хто причетний..."
            className="min-input w-full px-3 py-2 text-sm"
            maxLength={2000}
            required
          />
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={submitting}
            className="min-btn-primary inline-flex items-center gap-2 rounded-lg px-5 py-2.5 text-sm font-medium cursor-pointer"
          >
            <Send className="w-4 h-4" />
            {submitting ? 'Надсилання...' : 'Надіслати скаргу'}
          </button>
        </div>
      </form>

      <section className="space-y-3">
        <h2 className="font-display text-base font-bold text-[var(--ink)]">
          Мої звернення ({myComplaints.length})
        </h2>

        {myComplaints.length === 0 ? (
          <div className="min-card p-8 text-center text-sm text-[var(--ink-muted)]">
            Ви ще не надсилали жодної скарги.
          </div>
        ) : (
          <div className="space-y-3">
            {myComplaints.map((c) => {
              const st = STATUS_LABELS[c.status];
              return (
                <article key={c.id} className="min-card p-5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--ink-muted)]">
                    <div className="flex items-center gap-2">
                      <span className={`font-medium ${st.color}`}>{st.label}</span>
                      <span>·</span>
                      <span>{CATEGORY_LABELS[c.category]}</span>
                      {c.countryCode && (
                        <>
                          <span>·</span>
                          <span className="font-tabular">{c.countryCode}</span>
                        </>
                      )}
                    </div>
                    <span className="font-tabular">{formatTimestamp(c.createdAt)}</span>
                  </div>
                  <h3 className="text-sm font-semibold text-[var(--ink)]">{c.subject}</h3>
                  <p className="text-sm text-[var(--ink-secondary)] whitespace-pre-line">
                    {c.message}
                  </p>
                  {c.adminReply && (
                    <div className="mt-2 pt-3 border-t border-[var(--border)] space-y-1">
                      <div className="text-xs font-semibold text-[var(--ink)]">
                        Відповідь адміністратора
                      </div>
                      <p className="text-sm text-[var(--ink-secondary)] whitespace-pre-line">
                        {c.adminReply}
                      </p>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
