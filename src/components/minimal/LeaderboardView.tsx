import { useMemo, useState } from 'react';
import { Lock, Trophy } from 'lucide-react';
import { useFirebase } from '../../lib/FirebaseContext';
import { computeFirestoreLeaderboard } from '../../lib/firestoreTypes';
import { CountryFlag } from '../CountryFlag';

export function LeaderboardView() {
  const { config, countries, juryVotes, teleVotes, archives, isAdmin } = useFirebase();
  const [tab, setTab] = useState<'combined' | 'jury' | 'tele' | 'archive'>('combined');

  const { leaderboard, winner } = useMemo(
    () => computeFirestoreLeaderboard(countries, juryVotes, teleVotes, config.juryPoints),
    [countries, juryVotes, teleVotes, config.juryPoints]
  );

  const sortedRows = useMemo(() => {
    const copy = [...leaderboard];
    if (tab === 'jury') copy.sort((a, b) => b.juryPoints - a.juryPoints);
    if (tab === 'tele') copy.sort((a, b) => b.telePoints - a.telePoints);
    return copy.map((row, idx) => ({ ...row, displayRank: idx + 1 }));
  }, [leaderboard, tab]);

  const maxScore = Math.max(
    1,
    ...sortedRows.map((r) =>
      tab === 'jury' ? r.juryPoints : tab === 'tele' ? r.telePoints : r.totalPoints
    )
  );

  const visible = config.resultsPublic || isAdmin;

  return (
    <div className="space-y-6 pb-16">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[var(--border)] pb-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[var(--ink)]">
            Результати
          </h1>
          <p className="mt-1 text-sm text-[var(--ink-muted)]">
            Синхронізований підрахунок балів журі та телеголосування.
          </p>
        </div>
        <div className="flex flex-wrap items-center border border-[var(--border)] bg-[var(--surface)] rounded-lg p-0.5 text-xs shrink-0">
          {[
            { id: 'combined', label: 'Загальний' },
            { id: 'jury', label: 'Журі' },
            { id: 'tele', label: 'Глядачі' },
            { id: 'archive', label: 'Архів' },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id as typeof tab)}
              className={`px-3 py-1.5 rounded-md font-medium cursor-pointer ${
                tab === item.id
                  ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                  : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {!visible && tab !== 'archive' ? (
        <div className="min-card p-10 text-center space-y-2">
          <Lock className="w-6 h-6 text-[var(--ink-muted)] mx-auto" />
          <p className="text-sm text-[var(--ink-muted)]">
            Таблиця результатів тимчасово прихована адміністратором до моменту оголошення.
          </p>
        </div>
      ) : tab === 'archive' ? (
        archives.length === 0 ? (
          <div className="min-card p-10 text-center space-y-2">
            <Trophy className="w-6 h-6 text-[var(--ink-muted)] mx-auto" />
            <p className="text-sm text-[var(--ink-muted)]">
              Архів попередніх конкурсів поки порожній.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {archives.map((arch) => (
              <article key={arch.id} className="min-card p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] pb-3">
                  <div>
                    <div className="text-xs text-[var(--ink-muted)]">
                      {arch.hostCity}, {arch.hostCountry} · {arch.contestYear}
                    </div>
                    <h3 className="font-display text-base font-bold text-[var(--ink)]">
                      {arch.title}
                    </h3>
                  </div>
                  <div className="flex items-center gap-2.5 text-sm">
                    <CountryFlag code={arch.winnerCode} size="sm" />
                    <span className="font-semibold text-[var(--ink)]">{arch.winnerNameUk}</span>
                    <span className="font-tabular font-bold text-[var(--accent)]">
                      {arch.winnerTotalPoints}
                    </span>
                  </div>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                  {arch.standings.slice(0, 8).map((s) => (
                    <div
                      key={s.countryId}
                      className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[var(--surface-muted)] border border-[var(--border)]"
                    >
                      <span className="truncate text-[var(--ink-secondary)]">
                        <span className="font-tabular text-[var(--ink-muted)] mr-1.5">
                          #{s.rank}
                        </span>
                        {s.nameUk}
                      </span>
                      <span className="font-tabular font-semibold text-[var(--ink)]">
                        {s.totalPoints}
                      </span>
                    </div>
                  ))}
                </div>
              </article>
            ))}
          </div>
        )
      ) : (
        <div className="space-y-5">
          {winner && (
            <div className="min-card p-5 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <CountryFlag code={winner.country.code} size="lg" />
                <div>
                  <div className="text-xs text-[var(--ink-muted)]">Поточний лідер</div>
                  <div className="font-display text-xl font-bold text-[var(--ink)]">
                    {winner.country.nameUk}
                  </div>
                  <div className="text-xs text-[var(--ink-secondary)]">
                    {winner.country.artist} · «{winner.country.songTitle}»
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-6 font-tabular">
                <div className="text-right">
                  <div className="text-[11px] text-[var(--ink-muted)]">Журі</div>
                  <div className="text-base font-semibold text-[var(--ink-secondary)]">
                    {winner.juryPoints}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[11px] text-[var(--ink-muted)]">Глядачі</div>
                  <div className="text-base font-semibold text-[var(--ink-secondary)]">
                    {winner.telePoints}
                  </div>
                </div>
                <div className="text-right pl-4 border-l border-[var(--border)]">
                  <div className="text-[11px] text-[var(--ink-muted)]">Разом</div>
                  <div className="text-2xl font-bold text-[var(--accent)]">
                    {winner.totalPoints}
                  </div>
                </div>
              </div>
            </div>
          )}

          <div className="min-card overflow-hidden">
            <div className="overflow-x-auto min-scroll">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-[var(--border)] bg-[var(--surface-muted)] text-xs font-medium text-[var(--ink-muted)]">
                    <th className="py-2.5 px-4 w-14">Місце</th>
                    <th className="py-2.5 px-4">Країна</th>
                    <th className="py-2.5 px-4 hidden md:table-cell">Артист · Пісня</th>
                    <th className="py-2.5 px-4 text-right w-20">Журі</th>
                    <th className="py-2.5 px-4 text-right w-20">Глядачі</th>
                    <th className="py-2.5 px-4 text-right w-24">Разом</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {sortedRows.map((row) => {
                    const score =
                      tab === 'jury'
                        ? row.juryPoints
                        : tab === 'tele'
                          ? row.telePoints
                          : row.totalPoints;
                    const widthPct = Math.round((score / maxScore) * 100);
                    return (
                      <tr key={row.country.id} className="hover:bg-[var(--surface-hover)]">
                        <td className="py-3 px-4 font-tabular text-xs font-semibold text-[var(--ink-muted)]">
                          {String(row.displayRank).padStart(2, '0')}
                        </td>
                        <td className="py-3 px-4 min-w-[180px]">
                          <div className="flex items-center gap-2.5 font-medium text-[var(--ink)]">
                            <CountryFlag code={row.country.code} size="sm" />
                            <span>{row.country.nameUk}</span>
                          </div>
                          <div className="mt-1.5 h-1.5 rounded-full bg-[var(--surface-muted)] overflow-hidden">
                            <div
                              className="h-full bg-[var(--accent)] rounded-full transition-all duration-300"
                              style={{ width: `${widthPct}%` }}
                            />
                          </div>
                        </td>
                        <td className="py-3 px-4 hidden md:table-cell text-xs text-[var(--ink-secondary)]">
                          {row.country.artist} · «{row.country.songTitle}»
                        </td>
                        <td className="py-3 px-4 text-right font-tabular text-xs text-[var(--ink-secondary)]">
                          {row.juryPoints}
                        </td>
                        <td className="py-3 px-4 text-right font-tabular text-xs text-[var(--ink-secondary)]">
                          {row.telePoints}
                        </td>
                        <td className="py-3 px-4 text-right font-tabular font-bold text-[var(--ink)]">
                          {row.totalPoints}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
