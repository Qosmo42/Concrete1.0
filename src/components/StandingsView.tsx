import React, { useMemo, useState } from 'react';
import { ArrowUpDown, Search } from 'lucide-react';
import { DIVISIONS } from '../data/westVlaanderenData';
import { DivisionId, Team } from '../types/football';
import {
  computeDerivedMetrics,
  getTeamGoalDiff,
  getTeamPoints,
} from '../utils/analytics';
import { ClubCrest } from './ClubCrest';

interface StandingsViewProps {
  teams: Team[];
  teamAId: string;
  teamBId: string;
  onAssignTeamA: (id: string) => void;
  onAssignTeamB: (id: string) => void;
}

type SortKey = 'rank' | 'name' | 'played' | 'wins' | 'goalsFor' | 'goalsAgainst' | 'diff' | 'points' | 'ppg';

export const StandingsView: React.FC<StandingsViewProps> = ({
  teams,
  teamAId,
  teamBId,
  onAssignTeamA,
  onAssignTeamB,
}) => {
  const [division, setDivision] = useState<DivisionId>('P2-B');
  const [query, setQuery] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('rank');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  const divisionRows = useMemo(() => {
    const filtered = teams.filter(
      (t) =>
        t.division === division &&
        (query.trim() === '' ||
          t.name.toLowerCase().includes(query.toLowerCase()) ||
          t.municipality.toLowerCase().includes(query.toLowerCase()))
    );

    const enriched = filtered.map((team) => ({
      team,
      metrics: computeDerivedMetrics(team, teams),
      points: getTeamPoints(team),
      diff: getTeamGoalDiff(team),
    }));

    enriched.sort((a, b) => {
      let cmp = 0;
      switch (sortKey) {
        case 'rank':
          cmp = a.metrics.rank - b.metrics.rank;
          break;
        case 'name':
          cmp = a.team.name.localeCompare(b.team.name);
          break;
        case 'played':
          cmp = a.team.played - b.team.played;
          break;
        case 'wins':
          cmp = a.team.wins - b.team.wins;
          break;
        case 'goalsFor':
          cmp = a.team.goalsFor - b.team.goalsFor;
          break;
        case 'goalsAgainst':
          cmp = a.team.goalsAgainst - b.team.goalsAgainst;
          break;
        case 'diff':
          cmp = a.diff - b.diff;
          break;
        case 'points':
          cmp = a.points - b.points;
          break;
        case 'ppg':
          cmp = a.metrics.ppg - b.metrics.ppg;
          break;
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });

    return enriched;
  }, [teams, division, query, sortKey, sortDir]);

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'rank' || key === 'name' || key === 'goalsAgainst' ? 'asc' : 'desc');
    }
  };

  const meta = DIVISIONS[division];

  return (
    <div className="space-y-6">
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        {/* Toolbar */}
        <div className="p-5 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              {meta.label}
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              Saison {meta.season} · {meta.note}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div
              className="flex items-center gap-1 p-1 bg-slate-100 rounded-md"
              role="group"
              aria-label="Choisir la série West-Vlaanderen"
            >
              {(['P2-B', 'P4-D'] as DivisionId[]).map((div) => (
                <button
                  key={div}
                  type="button"
                  onClick={() => setDivision(div)}
                  className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    division === div
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {div === 'P2-B' ? '2e Provinciale B' : '4e Provinciale D'}
                </button>
              ))}
            </div>

            <div className="relative">
              <Search
                className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Rechercher un club..."
                className="h-9 pl-8 pr-3 w-52 text-xs bg-slate-50 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-slate-900/20 focus:border-slate-900"
              />
            </div>
          </div>
        </div>

        {/* Standings Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <SortableTh label="#" sortKey="rank" activeKey={sortKey} onSort={handleSort} align="left" />
                <SortableTh label="Club" sortKey="name" activeKey={sortKey} onSort={handleSort} align="left" />
                <SortableTh label="J" sortKey="played" activeKey={sortKey} onSort={handleSort} align="right" />
                <SortableTh label="V" sortKey="wins" activeKey={sortKey} onSort={handleSort} align="right" />
                <th className="py-2.5 px-3 text-right">N</th>
                <th className="py-2.5 px-3 text-right">D</th>
                <SortableTh label="BP" sortKey="goalsFor" activeKey={sortKey} onSort={handleSort} align="right" />
                <SortableTh label="BC" sortKey="goalsAgainst" activeKey={sortKey} onSort={handleSort} align="right" />
                <SortableTh label="Diff" sortKey="diff" activeKey={sortKey} onSort={handleSort} align="right" />
                <SortableTh label="Pts" sortKey="points" activeKey={sortKey} onSort={handleSort} align="right" />
                <SortableTh label="PPM" sortKey="ppg" activeKey={sortKey} onSort={handleSort} align="right" />
                <th className="py-2.5 px-3">Forme</th>
                <th className="py-2.5 px-4 text-right">Comparer</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {divisionRows.length === 0 ? (
                <tr>
                  <td colSpan={13} className="py-10 text-center text-slate-500">
                    Aucun club trouvé pour « {query} » dans cette série.
                  </td>
                </tr>
              ) : (
                divisionRows.map(({ team, metrics, points, diff }) => {
                  const isA = team.id === teamAId;
                  const isB = team.id === teamBId;
                  return (
                    <tr
                      key={team.id}
                      className={`hover:bg-slate-50 transition-colors ${
                        isA || isB ? 'bg-slate-50/80' : ''
                      }`}
                    >
                      <td className="py-2.5 px-4 font-mono tabular-nums font-semibold text-slate-700">
                        {metrics.rank}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="flex items-center gap-2.5 min-w-[180px]">
                          <ClubCrest team={team} size="sm" />
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-900 truncate">
                              {team.name}
                            </div>
                            <div className="text-[11px] text-slate-500 truncate">
                              {team.municipality}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                        {team.played}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                        {team.wins}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-500">
                        {team.draws}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-500">
                        {team.losses}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                        {team.goalsFor}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                        {team.goalsAgainst}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right font-mono tabular-nums font-medium ${
                          diff > 0
                            ? 'text-emerald-700'
                            : diff < 0
                            ? 'text-red-700'
                            : 'text-slate-600'
                        }`}
                      >
                        {diff > 0 ? `+${diff}` : diff}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-slate-900">
                        {points}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600">
                        {metrics.ppg.toFixed(2)}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="inline-flex items-center gap-0.5 font-mono text-[10px] font-semibold">
                          {team.form.map((r, i) => (
                            <span
                              key={i}
                              className={`w-4 h-4 inline-flex items-center justify-center rounded-xs ${
                                r === 'V'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : r === 'N'
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-red-100 text-red-800'
                              }`}
                            >
                              {r}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onAssignTeamA(team.id)}
                            className={`px-2.5 py-1 text-[11px] font-semibold rounded border transition-colors cursor-pointer whitespace-nowrap ${
                              isA
                                ? 'bg-teal-700 text-white border-teal-700'
                                : 'bg-white text-slate-700 border-slate-300 hover:border-teal-700 hover:text-teal-800'
                            }`}
                          >
                            {isA ? 'Actif A' : 'Éq. A'}
                          </button>
                          <button
                            type="button"
                            onClick={() => onAssignTeamB(team.id)}
                            className={`px-2.5 py-1 text-[11px] font-semibold rounded border transition-colors cursor-pointer whitespace-nowrap ${
                              isB
                                ? 'bg-blue-700 text-white border-blue-700'
                                : 'bg-white text-slate-700 border-slate-300 hover:border-blue-700 hover:text-blue-800'
                            }`}
                          >
                            {isB ? 'Actif B' : 'Éq. B'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Quiet Footer Legend */}
        <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
          <span>
            J : Joués · V : Victoires · N : Nuls · D : Défaites · BP : Buts pour · BC : Buts contre · PPM : Points par match
          </span>
          <span>Source de référence : Voetbal Vlaanderen West-Vlaanderen (2025–2026)</span>
        </div>
      </section>
    </div>
  );
};

interface SortableThProps {
  label: string;
  sortKey: SortKey;
  activeKey: SortKey;
  onSort: (key: SortKey) => void;
  align: 'left' | 'right';
}

const SortableTh: React.FC<SortableThProps> = ({
  label,
  sortKey,
  activeKey,
  onSort,
  align,
}) => (
  <th className={`py-2.5 px-3 ${align === 'right' ? 'text-right' : 'text-left'}`}>
    <button
      type="button"
      onClick={() => onSort(sortKey)}
      className={`inline-flex items-center gap-1 font-semibold hover:text-slate-900 cursor-pointer whitespace-nowrap ${
        activeKey === sortKey ? 'text-slate-900' : 'text-slate-600'
      }`}
    >
      <span>{label}</span>
      <ArrowUpDown className="w-3 h-3 opacity-60" aria-hidden="true" />
    </button>
  </th>
);
