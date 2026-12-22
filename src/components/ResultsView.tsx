import { useMemo, useState } from 'react';
import { Crown, Lock, Trophy } from 'lucide-react';
import { TROPHY_IMAGE } from '../shared/defaults';
import { Language, PublicStatePayload } from '../shared/types';
import { getTranslations } from '../lib/i18n';
import { CountryFlag } from './CountryFlag';

interface ResultsViewProps {
  state: PublicStatePayload;
  lang: Language;
}

type ResultsTab = 'combined' | 'jury' | 'tele' | 'matrix' | 'history';

export function ResultsView({ state, lang }: ResultsViewProps) {
  const t = getTranslations(lang);
  const [tab, setTab] = useState<ResultsTab>('combined');
  const { settings, leaderboard, winner, matrix, countries, archives } = state;

  const sortedRows = useMemo(() => {
    const copy = [...leaderboard];
    if (tab === 'jury') {
      copy.sort((a, b) => b.juryPoints - a.juryPoints || a.country.runningOrder - b.country.runningOrder);
    } else if (tab === 'tele') {
      copy.sort((a, b) => b.telePoints - a.telePoints || a.country.runningOrder - b.country.runningOrder);
    }
    return copy.map((row, idx) => ({ ...row, displayRank: idx + 1 }));
  }, [leaderboard, tab]);

  const maxScore = useMemo(() => {
    if (sortedRows.length === 0) return 1;
    if (tab === 'jury') return Math.max(1, ...sortedRows.map((r) => r.juryPoints));
    if (tab === 'tele') return Math.max(1, ...sortedRows.map((r) => r.telePoints));
    return Math.max(1, ...sortedRows.map((r) => r.totalPoints));
  }, [sortedRows, tab]);

  const matrixLookup = useMemo(() => {
    const map = new Map<string, number>();
    for (const cell of matrix) {
      map.set(`${cell.fromCountryId}__${cell.toCountryId}`, cell.points);
    }
    return map;
  }, [matrix]);

  const maxJuryPointValue = settings.juryPoints.length > 0 ? Math.max(...settings.juryPoints) : 25;

  const tabs: Array<{ id: ResultsTab; label: string }> = [
    { id: 'combined', label: t.results.tabCombined },
    { id: 'jury', label: t.results.tabJury },
    { id: 'tele', label: t.results.tabTele },
    { id: 'matrix', label: t.results.tabMatrix },
    { id: 'history', label: t.results.tabHistory },
  ];

  return (
    <div className="space-y-8 pb-20">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[var(--sv-border)] pb-5">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
            {t.results.title}
          </h1>
          <p className="mt-1 text-sm text-[var(--sv-muted)]">{t.results.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-black/30 border border-[var(--sv-border)]">
          {tabs.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`px-3.5 py-2 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                tab === item.id
                  ? 'bg-[var(--sv-accent)] text-[#091811] font-semibold'
                  : 'text-[var(--sv-muted)] hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {!settings.resultsPublic && tab !== 'history' && (
        <div className="sv-surface rounded-2xl p-10 text-center space-y-3">
          <Lock className="w-8 h-8 text-[var(--sv-accent)] mx-auto" />
          <p className="text-sm text-[var(--sv-muted)] max-w-md mx-auto">
            {t.results.hiddenNotice}
          </p>
        </div>
      )}

      {/* WINNER BANNER */}
      {settings.resultsPublic && tab !== 'history' && tab !== 'matrix' && winner && (
        <div className="relative overflow-hidden rounded-2xl border border-[var(--sv-accent)]/50 sv-glow">
          <div className="absolute inset-0">
            <img
              src={TROPHY_IMAGE}
              alt="Trophy backdrop"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover opacity-30"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-[#3a0b15]/95 via-[#0e2e20]/88 to-[#071c14]/92" />
          </div>
          <div className="relative z-10 p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 rounded-xl bg-[var(--sv-accent)]/20 border border-[var(--sv-accent)]/50 flex items-center justify-center shrink-0">
                <Crown className="w-6 h-6 text-[var(--sv-accent)]" />
              </div>
              <div className="space-y-1">
                <div className="text-xs font-semibold tracking-wider text-[var(--sv-accent)]">
                  {t.results.winnerBadge}
                </div>
                <div className="flex items-center gap-3">
                  <CountryFlag code={winner.country.code} size="lg" />
                  <h2 className="font-display text-2xl sm:text-3xl font-bold text-white">
                    {lang === 'uk' ? winner.country.nameUk : winner.country.nameEn}
                  </h2>
                </div>
                <div className="text-sm text-[var(--sv-muted)]">
                  {winner.country.artist} · “{winner.country.songTitle}”
                </div>
              </div>
            </div>

            <div className="flex items-center gap-6 shrink-0">
              <div className="text-right">
                <div className="text-xs text-[var(--sv-muted)]">{t.results.juryPts}</div>
                <div className="font-tabular text-xl font-semibold text-white">{winner.juryPoints}</div>
              </div>
              <div className="text-right">
                <div className="text-xs text-[var(--sv-muted)]">{t.results.telePts}</div>
                <div className="font-tabular text-xl font-semibold text-white">{winner.telePoints}</div>
              </div>
              <div className="text-right pl-4 border-l border-white/15">
                <div className="text-xs text-[var(--sv-accent)]">{t.results.totalPts}</div>
                <div className="font-tabular text-4xl font-bold text-[var(--sv-accent)]">
                  {winner.totalPoints}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* LEADERBOARD TABLE */}
      {settings.resultsPublic && (tab === 'combined' || tab === 'jury' || tab === 'tele') && (
        <div className="sv-surface rounded-2xl overflow-hidden">
          <div className="overflow-x-auto sv-scroll">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/10 text-xs text-[var(--sv-muted)] bg-black/20">
                  <th className="py-3.5 px-4 w-16">{t.results.rank}</th>
                  <th className="py-3.5 px-4">{t.results.country}</th>
                  <th className="py-3.5 px-4 hidden md:table-cell">{t.results.artistSong}</th>
                  <th className="py-3.5 px-4 text-right w-24">{t.results.juryPts}</th>
                  <th className="py-3.5 px-4 text-right w-24">{t.results.telePts}</th>
                  <th className="py-3.5 px-4 text-right w-28">{t.results.totalPts}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/8">
                {sortedRows.map((row) => {
                  const score =
                    tab === 'jury'
                      ? row.juryPoints
                      : tab === 'tele'
                        ? row.telePoints
                        : row.totalPoints;
                  const widthPct = Math.round((score / maxScore) * 100);
                  const isFirst = row.displayRank === 1 && score > 0;

                  return (
                    <tr
                      key={row.country.id}
                      className={`transition-colors hover:bg-white/[0.04] ${
                        isFirst ? 'bg-[#3c0f18]/45' : ''
                      }`}
                    >
                      <td className="py-3.5 px-4 font-tabular font-bold text-sm">
                        <span className={isFirst ? 'text-[var(--sv-accent)]' : 'text-[var(--sv-muted)]'}>
                          {String(row.displayRank).padStart(2, '0')}
                        </span>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="space-y-1.5 min-w-[180px]">
                          <div className="flex items-center gap-3">
                            <CountryFlag code={row.country.code} size="md" />
                            <span className="font-semibold text-white text-sm">
                              {lang === 'uk' ? row.country.nameUk : row.country.nameEn}
                            </span>
                          </div>
                          <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                            <div
                              className="h-full rounded-full transition-all duration-500"
                              style={{
                                width: `${widthPct}%`,
                                background:
                                  tab === 'tele'
                                    ? 'linear-gradient(90deg, #9e1b2c, #e2bd5d)'
                                    : tab === 'jury'
                                      ? 'linear-gradient(90deg, #1b6a48, #e2bd5d)'
                                      : 'linear-gradient(90deg, #1b6a48, #9e1b2c, #e2bd5d)',
                              }}
                            />
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 hidden md:table-cell text-sm text-[var(--sv-muted)]">
                        <span className="text-white/90">{row.country.artist}</span> · “{row.country.songTitle}”
                      </td>
                      <td className="py-3.5 px-4 text-right font-tabular text-sm text-white/90">
                        {row.juryPoints}
                      </td>
                      <td className="py-3.5 px-4 text-right font-tabular text-sm text-white/90">
                        {row.telePoints}
                      </td>
                      <td className="py-3.5 px-4 text-right font-tabular text-base font-bold text-[var(--sv-accent)]">
                        {row.totalPoints}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* JURY VOTING MATRIX */}
      {settings.resultsPublic && tab === 'matrix' && (
        <div className="sv-surface rounded-2xl overflow-hidden">
          <div className="px-6 py-4 border-b border-white/10">
            <h2 className="font-display text-xl font-bold text-white">{t.results.matrixTitle}</h2>
            <p className="text-xs text-[var(--sv-muted)] mt-0.5">{t.results.matrixSub}</p>
          </div>
          <div className="overflow-x-auto sv-scroll">
            <table className="w-full text-center border-collapse text-xs">
              <thead>
                <tr className="border-b border-white/10 bg-black/25 text-[var(--sv-muted)]">
                  <th className="py-3 px-4 text-left sticky left-0 bg-[#0b2118] z-10 min-w-[160px]">
                    {t.results.country}
                  </th>
                  <th className="py-3 px-3 text-[var(--sv-accent)]">{t.results.juryPts}</th>
                  {countries.map((from) => (
                    <th key={from.id} className="py-3 px-2 font-tabular min-w-[44px]" title={from.nameEn}>
                      {from.code}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-white/8">
                {leaderboard.map((row) => (
                  <tr key={row.country.id} className="hover:bg-white/[0.03]">
                    <td className="py-2.5 px-4 text-left sticky left-0 bg-[#0c231a] z-10">
                      <div className="flex items-center gap-2">
                        <CountryFlag code={row.country.code} size="sm" />
                        <span className="font-medium text-white truncate max-w-[120px]">
                          {lang === 'uk' ? row.country.nameUk : row.country.nameEn}
                        </span>
                      </div>
                    </td>
                    <td className="py-2.5 px-3 font-tabular font-bold text-[var(--sv-accent)]">
                      {row.juryPoints}
                    </td>
                    {countries.map((from) => {
                      if (from.id === row.country.id) {
                        return (
                          <td key={from.id} className="py-2.5 px-2 bg-black/30 text-white/20">
                            —
                          </td>
                        );
                      }
                      const pts = matrixLookup.get(`${from.id}__${row.country.id}`);
                      const isTop = pts === maxJuryPointValue;
                      return (
                        <td
                          key={from.id}
                          className={`py-2.5 px-2 font-tabular ${
                            isTop
                              ? 'bg-[var(--sv-accent)] text-[#091811] font-bold'
                              : pts
                                ? 'text-white font-semibold'
                                : 'text-white/25'
                          }`}
                        >
                          {pts ?? '·'}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ARCHIVED CONTEST HISTORY */}
      {tab === 'history' && (
        <div className="space-y-5">
          {archives.length === 0 ? (
            <div className="sv-surface rounded-2xl p-10 text-center space-y-2">
              <Trophy className="w-8 h-8 text-[var(--sv-accent)]/70 mx-auto" />
              <p className="text-sm text-[var(--sv-muted)]">{t.results.noArchives}</p>
            </div>
          ) : (
            archives.map((arch) => (
              <article key={arch.id} className="sv-surface-festive rounded-2xl p-6 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/10 pb-4">
                  <div>
                    <div className="text-xs text-[var(--sv-accent)]">
                      {arch.hostCity}, {arch.hostCountry} · {arch.contestYear} ·{' '}
                      {arch.juryBallotsCount + arch.teleBallotsCount} {t.results.archiveBallots}
                    </div>
                    <h3 className="font-display text-xl font-bold text-white mt-0.5">
                      {arch.title}
                    </h3>
                  </div>
                  <div className="flex items-center gap-3">
                    <CountryFlag code={arch.winnerCode} size="md" />
                    <div className="text-right">
                      <div className="text-sm font-bold text-white">
                        {lang === 'uk' ? arch.winnerNameUk : arch.winnerNameEn}
                      </div>
                      <div className="text-xs text-[var(--sv-accent)] font-tabular">
                        {arch.winnerTotalPoints} {t.common.points} · {arch.winnerArtist}
                      </div>
                    </div>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
                  {arch.standings.slice(0, 8).map((s) => (
                    <div
                      key={s.countryId}
                      className="rounded-lg bg-black/25 border border-white/8 px-3 py-2 flex items-center justify-between gap-2"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-tabular text-[var(--sv-muted)]">#{s.rank}</span>
                        <CountryFlag code={s.code} size="sm" />
                        <span className="text-white truncate">
                          {lang === 'uk' ? s.nameUk : s.nameEn}
                        </span>
                      </div>
                      <span className="font-tabular font-semibold text-[var(--sv-accent)] shrink-0">
                        {s.totalPoints}
                      </span>
                    </div>
                  ))}
                </div>
              </article>
            ))
          )}
        </div>
      )}
    </div>
  );
}
