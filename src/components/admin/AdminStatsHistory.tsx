import { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Search } from 'lucide-react';
import { AdminOverviewPayload, Language } from '../../shared/types';
import { CountryFlag } from '../CountryFlag';

interface AdminStatsHistoryProps {
  overview: AdminOverviewPayload;
  lang: Language;
}

export function AdminStatsHistory({ overview, lang }: AdminStatsHistoryProps) {
  const [expandedCountryId, setExpandedCountryId] = useState<string | null>(null);
  const [typeFilter, setTypeFilter] = useState<'all' | 'jury' | 'televoting'>('all');
  const [search, setSearch] = useState('');

  const filteredHistory = useMemo(() => {
    const q = search.trim().toLowerCase();
    return overview.history.filter((entry) => {
      if (typeFilter !== 'all' && entry.type !== typeFilter) return false;
      if (!q) return true;
      return (
        entry.voterUsername.toLowerCase().includes(q) ||
        entry.voterNickname.toLowerCase().includes(q) ||
        entry.fromSource.toLowerCase().includes(q) ||
        entry.toCountryNameEn.toLowerCase().includes(q) ||
        entry.toCountryNameUk.toLowerCase().includes(q)
      );
    });
  }, [overview.history, typeFilter, search]);

  return (
    <div className="space-y-8">
      {/* PER-COUNTRY STATISTICS */}
      <section className="sv-surface rounded-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-white/10">
          <h2 className="font-display text-xl font-bold text-white">
            {lang === 'uk' ? 'Статистика по країнах-учасницях' : 'Participant Voting Statistics'}
          </h2>
          <p className="text-xs text-[var(--sv-muted)] mt-0.5">
            {lang === 'uk'
              ? 'Натисніть на рядок країни, щоб переглянути детальний список голосів (доступно лише адміністратору).'
              : 'Expand any country to inspect individual voter records (visible only to administrators).'}
          </p>
        </div>

        <div className="overflow-x-auto sv-scroll">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-white/10 bg-black/25 text-xs text-[var(--sv-muted)]">
                <th className="py-3 px-4">Country / Artist</th>
                <th className="py-3 px-3 text-right">Total Votes</th>
                <th className="py-3 px-3 text-right">Jury Votes</th>
                <th className="py-3 px-3 text-right">Televotes</th>
                <th className="py-3 px-3 text-right">Avg / Vote</th>
                <th className="py-3 px-4 text-right">Total Pts</th>
                <th className="py-3 px-3 w-12"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/8">
              {overview.statistics.map((stat) => {
                const isOpen = expandedCountryId === stat.country.id;
                return (
                  <FragmentRow
                    key={stat.country.id}
                    stat={stat}
                    lang={lang}
                    isOpen={isOpen}
                    onToggle={() =>
                      setExpandedCountryId(isOpen ? null : stat.country.id)
                    }
                  />
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* FULL VOTING HISTORY */}
      <section className="sv-surface rounded-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-white/10 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-xl font-bold text-white">
              {lang === 'uk' ? 'Повна історія голосувань' : 'Detailed Voting History'}
            </h2>
            <p className="text-xs text-[var(--sv-muted)] mt-0.5">
              {filteredHistory.length} records
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-1 p-1 rounded-lg bg-black/30 border border-white/10">
              {(['all', 'jury', 'televoting'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setTypeFilter(mode)}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
                    typeFilter === mode
                      ? 'bg-[var(--sv-accent)] text-[#091811] font-semibold'
                      : 'text-[var(--sv-muted)] hover:text-white'
                  }`}
                >
                  {mode === 'all' ? 'All' : mode === 'jury' ? 'Jury' : 'Televote'}
                </button>
              ))}
            </div>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[var(--sv-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter voter or country..."
                className="sv-input rounded-lg pl-8 pr-3 py-1.5 text-xs w-52"
              />
            </div>
          </div>
        </div>

        <div className="overflow-x-auto sv-scroll max-h-[480px]">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="sticky top-0 bg-[#0b2017] border-b border-white/10 text-[var(--sv-muted)]">
              <tr>
                <th className="py-3 px-4">Type</th>
                <th className="py-3 px-4">Voter / Nickname</th>
                <th className="py-3 px-4">Source</th>
                <th className="py-3 px-4">Voted For</th>
                <th className="py-3 px-4 text-right">Points</th>
                <th className="py-3 px-4 text-right">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/8">
              {filteredHistory.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-[var(--sv-muted)]">
                    No matching vote records yet.
                  </td>
                </tr>
              ) : (
                filteredHistory.map((item) => (
                  <tr key={item.id} className="hover:bg-white/[0.03]">
                    <td className="py-2.5 px-4 font-medium text-white">
                      {item.type === 'jury' ? 'Jury' : 'Televoting'}
                    </td>
                    <td className="py-2.5 px-4">
                      <div className="text-white font-medium">{item.voterNickname}</div>
                      <div className="text-[var(--sv-muted)]">@{item.voterUsername}</div>
                    </td>
                    <td className="py-2.5 px-4 text-[var(--sv-muted)] font-tabular">
                      {item.fromSource}
                    </td>
                    <td className="py-2.5 px-4">
                      <span className="inline-flex items-center gap-2 text-white">
                        <CountryFlag code={item.toCountryCode} size="sm" />
                        {lang === 'uk' ? item.toCountryNameUk : item.toCountryNameEn}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-right font-tabular font-bold text-[var(--sv-accent)]">
                      +{item.points}
                    </td>
                    <td className="py-2.5 px-4 text-right font-tabular text-[var(--sv-muted)]">
                      {new Date(item.submittedAt).toLocaleString()}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function FragmentRow({
  stat,
  lang,
  isOpen,
  onToggle,
}: {
  stat: AdminOverviewPayload['statistics'][number];
  lang: Language;
  isOpen: boolean;
  onToggle: () => void;
}) {
  return (
    <>
      <tr onClick={onToggle} className="hover:bg-white/[0.04] cursor-pointer">
        <td className="py-3 px-4">
          <div className="flex items-center gap-3">
            <CountryFlag code={stat.country.code} size="md" />
            <div>
              <div className="font-semibold text-white">
                {lang === 'uk' ? stat.country.nameUk : stat.country.nameEn}
              </div>
              <div className="text-xs text-[var(--sv-muted)]">
                {stat.country.artist} (@{stat.country.nickname})
              </div>
            </div>
          </div>
        </td>
        <td className="py-3 px-3 text-right font-tabular text-white">{stat.totalVotesReceived}</td>
        <td className="py-3 px-3 text-right font-tabular text-[var(--sv-muted)]">{stat.juryVotesReceived}</td>
        <td className="py-3 px-3 text-right font-tabular text-[var(--sv-muted)]">{stat.teleVotesReceived}</td>
        <td className="py-3 px-3 text-right font-tabular text-white">{stat.averagePointsPerVote}</td>
        <td className="py-3 px-4 text-right font-tabular font-bold text-[var(--sv-accent)]">
          {stat.totalPoints}
        </td>
        <td className="py-3 px-3 text-right text-[var(--sv-muted)]">
          {isOpen ? <ChevronUp className="w-4 h-4 inline" /> : <ChevronDown className="w-4 h-4 inline" />}
        </td>
      </tr>
      {isOpen && (
        <tr className="bg-black/30">
          <td colSpan={7} className="px-6 py-4">
            {stat.voters.length === 0 ? (
              <div className="text-xs text-[var(--sv-muted)]">No votes received for this country yet.</div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
                {stat.voters.map((v, idx) => (
                  <div
                    key={idx}
                    className="rounded-lg bg-white/[0.04] border border-white/10 px-3 py-2 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-white font-medium truncate">
                        {v.voterNickname} · {v.type === 'jury' ? 'Jury' : 'Tele'}
                      </div>
                      <div className="text-[var(--sv-muted)] truncate">{v.source}</div>
                    </div>
                    <span className="font-tabular font-bold text-[var(--sv-accent)] shrink-0">
                      +{v.points}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </td>
        </tr>
      )}
    </>
  );
}
