import { FormEvent, useState } from 'react';
import { Calendar, MapPin, Pin, Plus, Trash2 } from 'lucide-react';
import { useFirebase } from '../../lib/FirebaseContext';
import {
  deleteContestEdition,
  deleteNewsPost,
  saveContestEdition,
  saveNewsPost,
} from '../../lib/firestoreService';
import {
  ContestEdition,
  ContestStatus,
  formatTimestamp,
  NewsCategory,
  NewsPost,
} from '../../lib/firestoreTypes';
import { NotificationKind } from '../../shared/types';

interface ContestsNewsViewProps {
  notify: (kind: NotificationKind, title: string, message: string) => void;
}

const STATUS_MAP: Record<ContestStatus, string> = {
  upcoming: 'Скоро',
  registration: 'Реєстрація відкрита',
  active: 'Триває',
  finished: 'Завершено',
};

const CATEGORY_MAP: Record<NewsCategory, string> = {
  announcement: 'Оголошення',
  schedule: 'Розклад',
  rules: 'Правила',
  results: 'Результати',
};

export function ContestsNewsView({ notify }: ContestsNewsViewProps) {
  const { user, profile, isAdmin, isCurator, contests, news } = useFirebase();
  const [subTab, setSubTab] = useState<'contests' | 'news'>('contests');
  const [saving, setSaving] = useState(false);

  const [editingContestId, setEditingContestId] = useState<string | null>(null);
  const [showContestForm, setShowContestForm] = useState(false);
  const [contestForm, setContestForm] = useState({
    title: '',
    year: String(new Date().getFullYear()),
    hostCity: '',
    hostCountry: '',
    hostCountryCode: 'UA',
    description: '',
    status: 'upcoming' as ContestStatus,
    visibility: 'public' as 'public' | 'draft',
    startDate: '',
    deadline: '',
  });

  const [editingNewsId, setEditingNewsId] = useState<string | null>(null);
  const [showNewsForm, setShowNewsForm] = useState(false);
  const [newsForm, setNewsForm] = useState({
    title: '',
    body: '',
    category: 'announcement' as NewsCategory,
    pinned: false,
    published: true,
    contestId: '',
  });

  const resetContestForm = () => {
    setEditingContestId(null);
    setShowContestForm(false);
    setContestForm({
      title: '',
      year: String(new Date().getFullYear()),
      hostCity: '',
      hostCountry: '',
      hostCountryCode: 'UA',
      description: '',
      status: 'upcoming',
      visibility: 'public',
      startDate: '',
      deadline: '',
    });
  };

  const editContest = (c: ContestEdition) => {
    setEditingContestId(c.id);
    setShowContestForm(true);
    setContestForm({
      title: c.title,
      year: c.year,
      hostCity: c.hostCity,
      hostCountry: c.hostCountry,
      hostCountryCode: c.hostCountryCode,
      description: c.description,
      status: c.status,
      visibility: c.visibility,
      startDate: c.startDate,
      deadline: c.deadline,
    });
  };

  const handleSaveContest = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSaving(true);
    try {
      await saveContestEdition({
        id: editingContestId || undefined,
        ...contestForm,
        createdBy: user.uid,
      });
      notify('success', 'Збережено', editingContestId ? 'Конкурс оновлено.' : 'Новий конкурс створено.');
      resetContestForm();
    } catch (err) {
      notify('error', 'Помилка', err instanceof Error ? err.message : 'Не вдалося зберегти конкурс.');
    } finally {
      setSaving(false);
    }
  };

  const resetNewsForm = () => {
    setEditingNewsId(null);
    setShowNewsForm(false);
    setNewsForm({
      title: '',
      body: '',
      category: 'announcement',
      pinned: false,
      published: true,
      contestId: '',
    });
  };

  const editNews = (n: NewsPost) => {
    setEditingNewsId(n.id);
    setShowNewsForm(true);
    setNewsForm({
      title: n.title,
      body: n.body,
      category: n.category,
      pinned: n.pinned,
      published: n.published,
      contestId: n.contestId,
    });
  };

  const handleSaveNews = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSaving(true);
    try {
      await saveNewsPost({
        id: editingNewsId || undefined,
        ...newsForm,
        authorId: user.uid,
        authorName: profile?.displayName || user.displayName || 'Організатор',
      });
      notify('success', 'Збережено', editingNewsId ? 'Новину оновлено.' : 'Новину опубліковано.');
      resetNewsForm();
    } catch (err) {
      notify('error', 'Помилка', err instanceof Error ? err.message : 'Не вдалося зберегти новину.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 pb-16">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[var(--border)] pb-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[var(--ink)]">
            Конкурси та новини
          </h1>
          <p className="mt-1 text-sm text-[var(--ink-muted)]">
            Актуальні сезони, нові конкурси та офіційні оголошення для учасників.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="flex items-center border border-[var(--border)] bg-[var(--surface)] rounded-lg p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setSubTab('contests')}
              className={`px-3 py-1.5 rounded-md font-medium cursor-pointer transition-colors ${
                subTab === 'contests'
                  ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                  : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
              }`}
            >
              Нові конкурси ({contests.length})
            </button>
            <button
              type="button"
              onClick={() => setSubTab('news')}
              className={`px-3 py-1.5 rounded-md font-medium cursor-pointer transition-colors ${
                subTab === 'news'
                  ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                  : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
              }`}
            >
              Новини ({news.length})
            </button>
          </div>
        </div>
      </div>

      {subTab === 'contests' && (
        <div className="space-y-5">
          {isAdmin && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => {
                  if (showContestForm) resetContestForm();
                  else setShowContestForm(true);
                }}
                className="min-btn-primary inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-medium cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                {showContestForm ? 'Скасувати' : 'Створити новий конкурс'}
              </button>
            </div>
          )}

          {isAdmin && showContestForm && (
            <form onSubmit={handleSaveContest} className="min-card p-6 space-y-4">
              <h2 className="font-display text-base font-bold text-[var(--ink)]">
                {editingContestId ? 'Редагувати конкурс' : 'Новий конкурс'}
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                <input
                  type="text"
                  placeholder="Назва конкурсу"
                  value={contestForm.title}
                  onChange={(e) => setContestForm({ ...contestForm, title: e.target.value })}
                  className="min-input px-3 py-2 text-sm sm:col-span-2"
                  maxLength={120}
                  required
                />
                <input
                  type="text"
                  placeholder="Рік (напр. 2027)"
                  value={contestForm.year}
                  onChange={(e) => setContestForm({ ...contestForm, year: e.target.value })}
                  className="min-input px-3 py-2 text-sm font-tabular"
                  maxLength={12}
                  required
                />
                <input
                  type="text"
                  placeholder="Місто проведення"
                  value={contestForm.hostCity}
                  onChange={(e) => setContestForm({ ...contestForm, hostCity: e.target.value })}
                  className="min-input px-3 py-2 text-sm"
                  maxLength={80}
                  required
                />
                <input
                  type="text"
                  placeholder="Країна"
                  value={contestForm.hostCountry}
                  onChange={(e) => setContestForm({ ...contestForm, hostCountry: e.target.value })}
                  className="min-input px-3 py-2 text-sm"
                  maxLength={80}
                  required
                />
                <select
                  value={contestForm.status}
                  onChange={(e) =>
                    setContestForm({ ...contestForm, status: e.target.value as ContestStatus })
                  }
                  className="min-input px-3 py-2 text-sm"
                >
                  <option value="upcoming">Скоро</option>
                  <option value="registration">Реєстрація відкрита</option>
                  <option value="active">Триває</option>
                  <option value="finished">Завершено</option>
                </select>
                <input
                  type="date"
                  value={contestForm.startDate}
                  onChange={(e) => setContestForm({ ...contestForm, startDate: e.target.value })}
                  className="min-input px-3 py-2 text-sm font-tabular"
                />
                <input
                  type="date"
                  value={contestForm.deadline}
                  onChange={(e) => setContestForm({ ...contestForm, deadline: e.target.value })}
                  className="min-input px-3 py-2 text-sm font-tabular"
                />
                <select
                  value={contestForm.visibility}
                  onChange={(e) =>
                    setContestForm({
                      ...contestForm,
                      visibility: e.target.value as 'public' | 'draft',
                    })
                  }
                  className="min-input px-3 py-2 text-sm"
                >
                  <option value="public">Опублікований</option>
                  <option value="draft">Чернетка</option>
                </select>
                <textarea
                  rows={3}
                  placeholder="Опис конкурсу, умови участі, дати..."
                  value={contestForm.description}
                  onChange={(e) => setContestForm({ ...contestForm, description: e.target.value })}
                  className="min-input px-3 py-2 text-sm sm:col-span-2 lg:col-span-3"
                  maxLength={800}
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={resetContestForm}
                  className="min-btn-secondary rounded-lg px-4 py-2 text-xs font-medium cursor-pointer"
                >
                  Скасувати
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-btn-primary rounded-lg px-4 py-2 text-xs font-medium cursor-pointer"
                >
                  {saving ? 'Збереження...' : 'Зберегти конкурс'}
                </button>
              </div>
            </form>
          )}

          {contests.length === 0 ? (
            <div className="min-card p-10 text-center text-sm text-[var(--ink-muted)]">
              Нових конкурсів поки немає.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {contests.map((c) => (
                <article key={c.id} className="min-card p-5 flex flex-col justify-between gap-4">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2 text-xs text-[var(--ink-muted)]">
                      <span>{STATUS_MAP[c.status]}</span>
                      <span className="font-tabular">
                        {c.year}
                        {c.visibility === 'draft' ? ' · Чернетка' : ''}
                      </span>
                    </div>
                    <h3 className="font-display text-lg font-bold text-[var(--ink)]">{c.title}</h3>
                    <div className="text-xs text-[var(--ink-secondary)] flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5" /> {c.hostCity}, {c.hostCountry}
                      </span>
                      {(c.startDate || c.deadline) && (
                        <span className="inline-flex items-center gap-1 font-tabular">
                          <Calendar className="w-3.5 h-3.5" />
                          {c.startDate || '—'} → {c.deadline || '—'}
                        </span>
                      )}
                    </div>
                    {c.description && (
                      <p className="text-sm text-[var(--ink-secondary)] leading-relaxed pt-1">
                        {c.description}
                      </p>
                    )}
                  </div>

                  {isAdmin && (
                    <div className="pt-3 border-t border-[var(--border)] flex items-center justify-end gap-3 text-xs">
                      <button
                        type="button"
                        onClick={() => editContest(c)}
                        className="text-[var(--ink-secondary)] hover:text-[var(--ink)] font-medium cursor-pointer"
                      >
                        Редагувати
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteContestEdition(c.id);
                          notify('success', 'Видалено', `Конкурс «${c.title}» видалено.`);
                        }}
                        className="text-[var(--danger)] hover:underline font-medium cursor-pointer inline-flex items-center gap-1"
                      >
                        <Trash2 className="w-3 h-3" /> Видалити
                      </button>
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {subTab === 'news' && (
        <div className="space-y-5">
          {isCurator && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => {
                  if (showNewsForm) resetNewsForm();
                  else setShowNewsForm(true);
                }}
                className="min-btn-primary inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-medium cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                {showNewsForm ? 'Скасувати' : 'Опублікувати новину'}
              </button>
            </div>
          )}

          {isCurator && showNewsForm && (
            <form onSubmit={handleSaveNews} className="min-card p-6 space-y-4">
              <h2 className="font-display text-base font-bold text-[var(--ink)]">
                {editingNewsId ? 'Редагувати новину' : 'Нова публікація'}
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  type="text"
                  placeholder="Заголовок новини"
                  value={newsForm.title}
                  onChange={(e) => setNewsForm({ ...newsForm, title: e.target.value })}
                  className="min-input px-3 py-2 text-sm sm:col-span-2"
                  maxLength={140}
                  required
                />
                <select
                  value={newsForm.category}
                  onChange={(e) =>
                    setNewsForm({ ...newsForm, category: e.target.value as NewsCategory })
                  }
                  className="min-input px-3 py-2 text-sm"
                >
                  <option value="announcement">Оголошення</option>
                  <option value="schedule">Розклад</option>
                  <option value="rules">Правила</option>
                  <option value="results">Результати</option>
                </select>
                <textarea
                  rows={4}
                  placeholder="Текст новини або оголошення..."
                  value={newsForm.body}
                  onChange={(e) => setNewsForm({ ...newsForm, body: e.target.value })}
                  className="min-input px-3 py-2 text-sm sm:col-span-3"
                  maxLength={2400}
                  required
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-5 text-xs text-[var(--ink-secondary)]">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newsForm.pinned}
                      onChange={(e) => setNewsForm({ ...newsForm, pinned: e.target.checked })}
                      className="accent-[var(--accent)]"
                    />
                    Закріпити зверху
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newsForm.published}
                      onChange={(e) => setNewsForm({ ...newsForm, published: e.target.checked })}
                      className="accent-[var(--accent)]"
                    />
                    Опублікувати одразу
                  </label>
                </div>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-btn-primary rounded-lg px-4 py-2 text-xs font-medium cursor-pointer"
                >
                  {saving ? 'Публікація...' : 'Зберегти новину'}
                </button>
              </div>
            </form>
          )}

          {news.length === 0 ? (
            <div className="min-card p-10 text-center text-sm text-[var(--ink-muted)]">
              Новин конкурсу ще немає.
            </div>
          ) : (
            <div className="space-y-4">
              {news.map((post) => {
                const canModify = isAdmin || (isCurator && post.authorId === user?.uid);
                return (
                  <article key={post.id} className="min-card p-5 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--ink-muted)]">
                      <div className="flex items-center gap-2">
                        {post.pinned && <Pin className="w-3 h-3 text-[var(--accent)]" />}
                        <span>{CATEGORY_MAP[post.category]}</span>
                        <span>·</span>
                        <span>{post.authorName}</span>
                        {!post.published && (
                          <>
                            <span>·</span>
                            <span className="text-[var(--warn)]">Чернетка</span>
                          </>
                        )}
                      </div>
                      <span className="font-tabular">{formatTimestamp(post.createdAt)}</span>
                    </div>
                    <h3 className="font-display text-lg font-bold text-[var(--ink)]">
                      {post.title}
                    </h3>
                    <p className="text-sm text-[var(--ink-secondary)] whitespace-pre-line leading-relaxed">
                      {post.body}
                    </p>
                    {canModify && (
                      <div className="pt-3 border-t border-[var(--border)] flex justify-end gap-3 text-xs">
                        <button
                          type="button"
                          onClick={() => editNews(post)}
                          className="text-[var(--ink-secondary)] hover:text-[var(--ink)] font-medium cursor-pointer"
                        >
                          Редагувати
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await deleteNewsPost(post.id);
                            notify('success', 'Видалено', 'Новину видалено.');
                          }}
                          className="text-[var(--danger)] hover:underline font-medium cursor-pointer"
                        >
                          Видалити
                        </button>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
