import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Calendar,
  MessageSquare,
  Palette,
  Search,
  Snowflake,
  Trophy,
} from 'lucide-react';
import heroChristmasImg from '../../assets/images/hero_christmas_stage_1797706144900.jpg';
import { useFirebase } from '../../lib/FirebaseContext';
import { computeFirestoreLeaderboard, formatTimestamp } from '../../lib/firestoreTypes';
import { CountryFlag } from '../CountryFlag';

export type NavTab = 'home' | 'contests' | 'chats' | 'voting' | 'results' | 'complaints' | 'admin';

interface OverviewViewProps {
  onNavigate: (tab: NavTab) => void;
  onSignIn: () => void;
  onOpenTheme: () => void;
}

const STATUS_LABEL: Record<string, string> = {
  upcoming: 'Скоро',
  registration: 'Реєстрація',
  active: 'Активний',
  finished: 'Завершено',
};

export function OverviewView({ onNavigate, onSignIn, onOpenTheme }: OverviewViewProps) {
  const {
    user,
    config,
    countries,
    contests,
    news,
    juryVotes,
    teleVotes,
    directoryUsers,
    activeTheme,
  } = useFirebase();
  const [search, setSearch] = useState('');
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  const { leaderboard, winner } = useMemo(
    () => computeFirestoreLeaderboard(countries, juryVotes, teleVotes, config.juryPoints),
    [countries, juryVotes, teleVotes, config.juryPoints]
  );

  const curatorsMap = useMemo(() => {
    const map = new Map<string, string>();
    directoryUsers.forEach((u) => map.set(u.uid, u.displayName));
    return map;
  }, [directoryUsers]);

  const filteredCountries = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return countries;
    return countries.filter(
      (c) =>
        c.nameUk.toLowerCase().includes(q) ||
        c.nameEn.toLowerCase().includes(q) ||
        c.artist.toLowerCase().includes(q) ||
        c.songTitle.toLowerCase().includes(q) ||
        c.code.toLowerCase().includes(q)
    );
  }, [countries, search]);

  const totalCurators = directoryUsers.filter((u) => u.role === 'curator').length;
  const submittedJuryIds = new Set(juryVotes.map((v) => v.fromCountryId));
  const isFestive = activeTheme.festiveMode;

  return (
    <div className="space-y-12 pb-16">
      {/* Hero Header — switches seamlessly between festive Christmas gala and crisp minimalist */}
      {isFestive ? (
        <section className="relative overflow-hidden rounded-2xl border border-[var(--border-strong)] bg-[#0A1713] text-[#F8F6F0]">
          {!heroImgFailed && (
            <img
              src={heroChristmasImg}
              alt="Святкова сцена STAR VISION"
              referrerPolicy="no-referrer"
              onError={() => setHeroImgFailed(true)}
              className="absolute inset-0 w-full h-full object-cover opacity-55"
            />
          )}
          <div
            className="absolute inset-0"
            style={{
              background:
                'linear-gradient(100deg, rgba(10, 23, 19, 0.92) 0%, rgba(10, 23, 19, 0.72) 55%, rgba(10, 23, 19, 0.85) 100%)',
            }}
            aria-hidden="true"
          />

          <div className="relative z-10 p-6 sm:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-end">
            <div className="lg:col-span-8 space-y-4">
              <div className="text-xs font-medium text-[#E2BD5D] flex flex-wrap items-center gap-x-2.5 gap-y-1">
                <span className="inline-flex items-center gap-1.5">
                  <Snowflake className="w-3.5 h-3.5" />
                  Різдвяне видання
                </span>
                <span>·</span>
                <span>
                  {config.hostCity}, {config.hostCountry}
                </span>
                <span>·</span>
                <span className="font-tabular">{config.contestYear}</span>
              </div>

              <h1 className="font-display text-3xl sm:text-5xl font-extrabold tracking-tight text-white leading-[1.08] text-balance">
                {config.mainTitle}
              </h1>

              <p className="text-sm sm:text-base text-white/80 max-w-2xl leading-relaxed">
                {config.slogan}
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                {user ? (
                  <button
                    type="button"
                    onClick={() => onNavigate('chats')}
                    className="min-btn-primary inline-flex items-center gap-2 rounded-lg px-5 py-2.5 text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <MessageSquare className="w-4 h-4" />
                    Відкрити чати
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onSignIn}
                    className="min-btn-primary inline-flex items-center gap-2 rounded-lg px-5 py-2.5 text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Приєднатися через Google
                    <ArrowRight className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onNavigate('results')}
                  className="inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium border border-white/25 bg-white/10 text-white hover:bg-white/20 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Результати
                </button>
                <button
                  type="button"
                  onClick={onOpenTheme}
                  className="inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2.5 text-sm font-medium text-[#E2BD5D] hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Palette className="w-4 h-4" />
                  Дизайн і кольори
                </button>
              </div>
            </div>

            <div className="lg:col-span-4">
              <div className="rounded-xl border border-white/15 bg-black/45 backdrop-blur-md p-5 space-y-3">
                <div className="flex items-center justify-between text-xs text-white/70">
                  <span>Поточний лідер</span>
                  <span>{config.resultsPublic ? 'Онлайн' : 'Приховано'}</span>
                </div>
                {config.resultsPublic && winner ? (
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <CountryFlag code={winner.country.code} size="md" />
                      <div className="min-w-0">
                        <div className="font-display text-base font-bold text-white truncate">
                          {winner.country.nameUk}
                        </div>
                        <div className="text-xs text-white/70 truncate">
                          {winner.country.artist}
                        </div>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-tabular text-2xl font-bold text-[#E2BD5D]">
                        {winner.totalPoints}
                      </div>
                      <div className="text-[11px] text-white/70">балів</div>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-white/75 leading-relaxed">
                    Очікуємо перших голосів від журі та глядачів.
                  </p>
                )}
                <div className="pt-3 border-t border-white/15 flex items-center justify-between text-xs text-white/80">
                  <span>Журі: {config.juryOpen ? 'відкрито' : 'закрито'}</span>
                  <span>Телеголосування: {config.teleOpen ? 'відкрито' : 'закрито'}</span>
                </div>
              </div>
            </div>
          </div>
        </section>
      ) : (
        <section className="pt-4 pb-8 border-b border-[var(--border)]">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-end">
            <div className="lg:col-span-8 space-y-4">
              <div className="text-xs font-medium text-[var(--ink-muted)] flex flex-wrap items-center gap-x-2.5 gap-y-1">
                <span>{config.headerNote || 'Міжнародний конкурс'}</span>
                <span>·</span>
                <span>
                  {config.hostCity}, {config.hostCountry}
                </span>
                <span>·</span>
                <span className="font-tabular">{config.contestYear}</span>
              </div>

              <h1 className="font-display text-3xl sm:text-5xl font-extrabold tracking-tight text-[var(--ink)] leading-[1.08] text-balance">
                {config.mainTitle}
              </h1>

              <p className="text-sm sm:text-base text-[var(--ink-secondary)] max-w-2xl leading-relaxed">
                {config.slogan}
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                {user ? (
                  <button
                    type="button"
                    onClick={() => onNavigate('chats')}
                    className="min-btn-primary inline-flex items-center gap-2 rounded-lg px-5 py-2.5 text-sm font-medium whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <MessageSquare className="w-4 h-4" />
                    Відкрити чати
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onSignIn}
                    className="min-btn-primary inline-flex items-center gap-2 rounded-lg px-5 py-2.5 text-sm font-medium whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Приєднатися через Google
                    <ArrowRight className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onNavigate('results')}
                  className="min-btn-secondary inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Результати
                </button>
                <button
                  type="button"
                  onClick={onOpenTheme}
                  className="inline-flex items-center gap-1.5 text-sm text-[var(--ink-muted)] hover:text-[var(--ink)] px-2 py-2 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Snowflake className="w-4 h-4" />
                  Різдвяний режим і колір
                </button>
              </div>
            </div>

            <div className="lg:col-span-4">
              <div className="min-card p-5 space-y-3">
                <div className="flex items-center justify-between text-xs text-[var(--ink-muted)]">
                  <span>Поточний лідер</span>
                  <span>{config.resultsPublic ? 'Онлайн' : 'Приховано'}</span>
                </div>
                {config.resultsPublic && winner ? (
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <CountryFlag code={winner.country.code} size="md" />
                      <div className="min-w-0">
                        <div className="font-display text-base font-bold text-[var(--ink)] truncate">
                          {winner.country.nameUk}
                        </div>
                        <div className="text-xs text-[var(--ink-muted)] truncate">
                          {winner.country.artist}
                        </div>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-tabular text-2xl font-bold text-[var(--ink)]">
                        {winner.totalPoints}
                      </div>
                      <div className="text-[11px] text-[var(--ink-muted)]">балів</div>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-[var(--ink-muted)] leading-relaxed">
                    Очікуємо перших голосів від журі та глядачів.
                  </p>
                )}
                <div className="pt-3 border-t border-[var(--border)] flex items-center justify-between text-xs text-[var(--ink-secondary)]">
                  <span>Журі: {config.juryOpen ? 'відкрито' : 'закрито'}</span>
                  <span>Телеголосування: {config.teleOpen ? 'відкрито' : 'закрито'}</span>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Hairline KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="min-card px-5 py-4">
          <div className="text-xs text-[var(--ink-muted)]">Країн-учасниць</div>
          <div className="mt-1 font-tabular text-2xl font-bold text-[var(--ink)]">
            {countries.length}
          </div>
        </div>
        <div className="min-card px-5 py-4">
          <div className="text-xs text-[var(--ink-muted)]">Бюлетенів журі</div>
          <div className="mt-1 font-tabular text-2xl font-bold text-[var(--ink)]">
            {juryVotes.length}
            <span className="text-sm font-normal text-[var(--ink-muted)]">
              {' '}
              / {countries.length}
            </span>
          </div>
        </div>
        <div className="min-card px-5 py-4">
          <div className="text-xs text-[var(--ink-muted)]">Нових конкурсів</div>
          <div className="mt-1 font-tabular text-2xl font-bold text-[var(--ink)]">
            {contests.length}
          </div>
        </div>
        <div className="min-card px-5 py-4">
          <div className="text-xs text-[var(--ink-muted)]">Кураторів у базі</div>
          <div className="mt-1 font-tabular text-2xl font-bold text-[var(--ink)]">
            {user ? totalCurators : '—'}
          </div>
        </div>
      </section>

      {/* Contests & News split preview */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-6 space-y-4">
          <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
            <h2 className="font-display text-lg font-bold text-[var(--ink)] flex items-center gap-2">
              <Trophy className="w-4 h-4 text-[var(--accent)]" />
              Нові конкурси
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('contests')}
              className="text-xs font-medium text-[var(--ink-secondary)] hover:text-[var(--ink)] cursor-pointer"
            >
              Усі →
            </button>
          </div>
          {contests.length === 0 ? (
            <div className="min-card p-6 text-sm text-[var(--ink-muted)]">
              Нових сезонів ще не додано. Адміністратор може створити їх у розділі «Конкурси та новини».
            </div>
          ) : (
            <div className="divide-y divide-[var(--border)] min-card overflow-hidden">
              {contests.slice(0, 4).map((item) => (
                <div key={item.id} className="p-4 flex items-start justify-between gap-4">
                  <div className="min-w-0 space-y-1">
                    <div className="text-sm font-semibold text-[var(--ink)] truncate">
                      {item.title}
                    </div>
                    <div className="text-xs text-[var(--ink-muted)] flex flex-wrap items-center gap-x-2">
                      <span>
                        {item.hostCity}, {item.hostCountry}
                      </span>
                      <span>·</span>
                      <span className="font-tabular">{item.year}</span>
                      {item.deadline && (
                        <>
                          <span>·</span>
                          <span className="inline-flex items-center gap-1 font-tabular">
                            <Calendar className="w-3 h-3" /> {item.deadline}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                  <span className="text-xs font-medium text-[var(--ink-secondary)] shrink-0">
                    {STATUS_LABEL[item.status] || item.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-6 space-y-4">
          <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
            <h2 className="font-display text-lg font-bold text-[var(--ink)]">
              Новини та оголошення
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('contests')}
              className="text-xs font-medium text-[var(--ink-secondary)] hover:text-[var(--ink)] cursor-pointer"
            >
              Читати →
            </button>
          </div>
          {news.length === 0 ? (
            <div className="min-card p-6 text-sm text-[var(--ink-muted)]">
              Поки що немає публікацій. Адміністратори та куратори можуть додавати новини конкурсу.
            </div>
          ) : (
            <div className="divide-y divide-[var(--border)] min-card overflow-hidden">
              {news.slice(0, 4).map((post) => (
                <div key={post.id} className="p-4 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-sm font-semibold text-[var(--ink)] truncate">
                      {post.pinned ? '📌 ' : ''}
                      {post.title}
                    </div>
                    <span className="text-[11px] font-tabular text-[var(--ink-muted)] shrink-0">
                      {formatTimestamp(post.createdAt)}
                    </span>
                  </div>
                  <p className="text-xs text-[var(--ink-secondary)] line-clamp-2 leading-relaxed">
                    {post.body}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Participants Table */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[var(--border)] pb-3">
          <div>
            <h2 className="font-display text-lg font-bold text-[var(--ink)]">
              Країни-учасниці
            </h2>
            <p className="text-xs text-[var(--ink-muted)]">
              Список учасників, пісень та закріплених кураторів.
            </p>
          </div>
          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-[var(--ink-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Пошук країни або артиста..."
              className="min-input w-full pl-9 pr-3 py-2 text-sm"
            />
          </div>
        </div>

        <div className="min-card overflow-hidden">
          {filteredCountries.length === 0 ? (
            <div className="p-10 text-center text-sm text-[var(--ink-muted)]">
              {countries.length === 0
                ? 'Список країн поки порожній. Адміністратор може додати країни у панелі керування.'
                : 'За вашим запитом нічого не знайдено.'}
            </div>
          ) : (
            <div className="overflow-x-auto min-scroll">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-[var(--border)] bg-[var(--surface-muted)] text-xs font-medium text-[var(--ink-muted)]">
                    <th className="py-2.5 px-4 w-12">№</th>
                    <th className="py-2.5 px-4">Країна</th>
                    <th className="py-2.5 px-4">Артист · Пісня</th>
                    <th className="py-2.5 px-4 hidden md:table-cell">Куратор</th>
                    <th className="py-2.5 px-4 text-right">Журі</th>
                    {config.resultsPublic && <th className="py-2.5 px-4 text-right">Бали</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {filteredCountries.map((c) => {
                    const row = leaderboard.find((r) => r.country.id === c.id);
                    const curatorName = c.curatorUid ? curatorsMap.get(c.curatorUid) : undefined;
                    const voted = submittedJuryIds.has(c.id);
                    return (
                      <tr key={c.id} className="hover:bg-[var(--surface-hover)] transition-colors">
                        <td className="py-2.5 px-4 font-tabular text-xs text-[var(--ink-muted)]">
                          {String(c.runningOrder).padStart(2, '0')}
                        </td>
                        <td className="py-2.5 px-4">
                          <div className="flex items-center gap-2.5 font-medium text-[var(--ink)]">
                            <CountryFlag code={c.code} size="sm" />
                            <span>{c.nameUk}</span>
                            <span className="text-xs font-normal text-[var(--ink-muted)] font-tabular">
                              {c.code}
                            </span>
                          </div>
                        </td>
                        <td className="py-2.5 px-4 text-[var(--ink-secondary)]">
                          <span className="font-medium text-[var(--ink)]">{c.artist}</span>
                          <span className="text-[var(--ink-muted)]"> · </span>
                          <span>«{c.songTitle}»</span>
                        </td>
                        <td className="py-2.5 px-4 hidden md:table-cell text-xs text-[var(--ink-muted)]">
                          {curatorName || '—'}
                        </td>
                        <td className="py-2.5 px-4 text-right text-xs">
                          <span
                            className={
                              voted
                                ? 'text-[var(--ok)] font-medium'
                                : 'text-[var(--ink-muted)]'
                            }
                          >
                            {voted ? 'Подано' : 'Очікується'}
                          </span>
                        </td>
                        {config.resultsPublic && (
                          <td className="py-2.5 px-4 text-right font-tabular font-semibold text-[var(--ink)]">
                            {row?.totalPoints ?? 0}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
