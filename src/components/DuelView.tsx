import React, { useState } from 'react';
import { Bookmark, Trash2, ArrowRight, LayoutPanelTop } from 'lucide-react';
import {
  DerivedTeamMetrics,
  MatchResult,
  RecentMatch,
  SavedComparison,
  Team,
} from '../types/football';
import {
  buildRadarData,
  generateScoutingInsights,
} from '../utils/analytics';
import { ClubCrest } from './ClubCrest';
import { RadarComparison } from './RadarComparison';

interface DuelViewProps {
  teamA: Team;
  teamB: Team;
  metricsA: DerivedTeamMetrics;
  metricsB: DerivedTeamMetrics;
  adjustedMode: boolean;
  onToggleAdjustedMode: (adjusted: boolean) => void;
  savedComparisons: SavedComparison[];
  allTeams: Team[];
  onSaveComparison: (note: string) => void;
  onLoadComparison: (saved: SavedComparison) => void;
  onDeleteComparison: (id: string) => void;
  onOpenInfographic: () => void;
  onOpenSimulator: () => void;
}

interface ComparisonMetricRow {
  label: string;
  unit: string;
  valA: number;
  valB: number;
  displayA: string;
  displayB: string;
  lowerIsBetter?: boolean;
  maxScale: number;
}

const FormSequence: React.FC<{
  form: MatchResult[];
  recentMatches?: RecentMatch[];
}> = ({ form, recentMatches }) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const activeMatch =
    hoveredIdx !== null && recentMatches && recentMatches[hoveredIdx]
      ? recentMatches[hoveredIdx]
      : null;

  return (
    <div className="flex flex-col items-end gap-1">
      <div
        className="inline-flex items-center gap-1"
        aria-label={`Forme récente : ${form.join(', ')}`}
      >
        {form.map((res, idx) => {
          const match = recentMatches?.[idx];
          const style =
            res === 'V'
              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
              : res === 'N'
              ? 'bg-amber-50 text-amber-800 border-amber-200'
              : 'bg-red-50 text-red-800 border-red-200';
          const tooltip = match
            ? `${match.date} · ${match.venue}. vs ${match.opponent} (${match.score})`
            : res === 'V'
            ? 'Victoire'
            : res === 'N'
            ? 'Match nul'
            : 'Défaite';

          return (
            <button
              key={idx}
              type="button"
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              onFocus={() => setHoveredIdx(idx)}
              onBlur={() => setHoveredIdx(null)}
              onClick={() => setHoveredIdx((prev) => (prev === idx ? null : idx))}
              className={`w-6 h-6 inline-flex items-center justify-center text-[11px] font-mono font-semibold border rounded cursor-default transition-transform ${style} ${
                hoveredIdx === idx && match ? 'ring-2 ring-slate-900/20' : ''
              }`}
              title={tooltip}
            >
              {res}
            </button>
          );
        })}
      </div>
      {activeMatch ? (
        <span className="text-[11px] text-slate-600 font-mono tabular-nums">
          {activeMatch.date} · {activeMatch.venue}. vs {activeMatch.opponent} ({activeMatch.score})
        </span>
      ) : recentMatches && recentMatches.length > 0 ? (
        <span className="text-[11px] text-slate-400">
          Survolez un match pour voir le score
        </span>
      ) : null}
    </div>
  );
};

export const DuelView: React.FC<DuelViewProps> = ({
  teamA,
  teamB,
  metricsA,
  metricsB,
  adjustedMode,
  onToggleAdjustedMode,
  savedComparisons,
  allTeams,
  onSaveComparison,
  onLoadComparison,
  onDeleteComparison,
  onOpenInfographic,
  onOpenSimulator,
}) => {
  const [note, setNote] = useState('');

  const isCrossDivision = teamA.division !== teamB.division;
  const radarData = buildRadarData(teamA, metricsA, teamB, metricsB, adjustedMode);
  const insights = generateScoutingInsights(teamA, metricsA, teamB, metricsB, adjustedMode);

  const metricRows: ComparisonMetricRow[] = [
    {
      label: 'Points par match',
      unit: 'ppm',
      valA: metricsA.ppg,
      valB: metricsB.ppg,
      displayA: metricsA.ppg.toFixed(2),
      displayB: metricsB.ppg.toFixed(2),
      maxScale: 3,
    },
    {
      label: 'Pourcentage de victoires',
      unit: '%',
      valA: metricsA.winRate,
      valB: metricsB.winRate,
      displayA: `${metricsA.winRate.toFixed(0)}%`,
      displayB: `${metricsB.winRate.toFixed(0)}%`,
      maxScale: 100,
    },
    {
      label: 'Buts marqués / match',
      unit: 'b/m',
      valA: metricsA.goalsForPerGame,
      valB: metricsB.goalsForPerGame,
      displayA: metricsA.goalsForPerGame.toFixed(2),
      displayB: metricsB.goalsForPerGame.toFixed(2),
      maxScale: Math.max(4.5, metricsA.goalsForPerGame, metricsB.goalsForPerGame),
    },
    {
      label: 'Buts encaissés / match',
      unit: 'enc/m',
      valA: metricsA.goalsAgainstPerGame,
      valB: metricsB.goalsAgainstPerGame,
      displayA: metricsA.goalsAgainstPerGame.toFixed(2),
      displayB: metricsB.goalsAgainstPerGame.toFixed(2),
      lowerIsBetter: true,
      maxScale: Math.max(4.5, metricsA.goalsAgainstPerGame, metricsB.goalsAgainstPerGame),
    },
    {
      label: 'Clean sheets',
      unit: '%',
      valA: metricsA.cleanSheetRate,
      valB: metricsB.cleanSheetRate,
      displayA: `${metricsA.cleanSheetRate.toFixed(0)}%`,
      displayB: `${metricsB.cleanSheetRate.toFixed(0)}%`,
      maxScale: 70,
    },
    {
      label: 'Rendement domicile',
      unit: 'ppm',
      valA: metricsA.homePpg,
      valB: metricsB.homePpg,
      displayA: metricsA.homePpg.toFixed(2),
      displayB: metricsB.homePpg.toFixed(2),
      maxScale: 3,
    },
    {
      label: 'Rendement extérieur',
      unit: 'ppm',
      valA: metricsA.awayPpg,
      valB: metricsB.awayPpg,
      displayA: metricsA.awayPpg.toFixed(2),
      displayB: metricsB.awayPpg.toFixed(2),
      maxScale: 3,
    },
    {
      label: 'Forme (5 derniers matchs)',
      unit: 'pts',
      valA: metricsA.formPoints,
      valB: metricsB.formPoints,
      displayA: `${metricsA.formPoints}/15`,
      displayB: `${metricsB.formPoints}/15`,
      maxScale: 15,
    },
  ];

  const handleSaveSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveComparison(note.trim());
    setNote('');
  };

  return (
    <div className="space-y-6">
      {/* Head-to-Head Hero Strip */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 lg:p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-100">
          <div>
            <h1 className="text-2xl lg:text-3xl font-bold tracking-tight text-slate-900 leading-tight [text-wrap:balance]">
              {teamA.name} contre {teamB.name}
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              {isCrossDivision
                ? `Comparaison inter-séries · ${teamA.division} vs ${teamB.division} · Saison 2025–2026`
                : `Confrontation de série · ${teamA.division} West-Vlaanderen · Saison 2025–2026`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 no-print">
            {isCrossDivision && (
              <div
                className="flex items-center gap-1 p-1 bg-slate-100 rounded-md"
                role="group"
                aria-label="Mode de comparaison inter-divisions"
              >
                <button
                  type="button"
                  onClick={() => onToggleAdjustedMode(false)}
                  className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    !adjustedMode
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Stats brutes
                </button>
                <button
                  type="button"
                  onClick={() => onToggleAdjustedMode(true)}
                  className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    adjustedMode
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Pondéré P2 ↔ P4
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={onOpenInfographic}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 bg-white hover:bg-slate-50 border border-slate-300 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LayoutPanelTop className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Infographie</span>
            </button>
            <button
              type="button"
              onClick={onOpenSimulator}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Simuler le match</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Two Clubs Identity Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-slate-100 pt-5">
          {/* Team A Summary */}
          <div className="pb-5 md:pb-0 md:pr-6 flex flex-col justify-between gap-4">
            <div className="flex items-start gap-4">
              <ClubCrest team={teamA} size="lg" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-mono font-semibold text-teal-700">
                    ÉQUIPE A
                  </span>
                  <span className="text-slate-300" aria-hidden="true">·</span>
                  <span className="text-xs font-medium text-slate-600">
                    {teamA.division}
                  </span>
                  <span className="text-slate-300" aria-hidden="true">·</span>
                  <span className="text-xs text-slate-500 truncate">
                    {teamA.municipality}
                  </span>
                </div>
                <h2 className="text-xl font-bold text-slate-900 mt-0.5 truncate">
                  {teamA.name}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
                  {metricsA.rank}
                  {metricsA.rank === 1 ? 're' : 'e'} place / {metricsA.totalInDivision} ·{' '}
                  {metricsA.points} pts en {teamA.played} J ({teamA.wins}V {teamA.draws}N{' '}
                  {teamA.losses}D) · Diff {metricsA.goalDiff > 0 ? `+${metricsA.goalDiff}` : metricsA.goalDiff}
                </p>
              </div>
            </div>
            <div className="flex items-start justify-between gap-2 pt-1">
              <span className="text-xs text-slate-500 pt-1">5 derniers matchs</span>
              <FormSequence form={teamA.form} recentMatches={teamA.recentMatches} />
            </div>
          </div>

          {/* Team B Summary */}
          <div className="pt-5 md:pt-0 md:pl-6 flex flex-col justify-between gap-4">
            <div className="flex items-start gap-4">
              <ClubCrest team={teamB} size="lg" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-mono font-semibold text-blue-700">
                    ÉQUIPE B
                  </span>
                  <span className="text-slate-300" aria-hidden="true">·</span>
                  <span className="text-xs font-medium text-slate-600">
                    {teamB.division}
                  </span>
                  <span className="text-slate-300" aria-hidden="true">·</span>
                  <span className="text-xs text-slate-500 truncate">
                    {teamB.municipality}
                  </span>
                </div>
                <h2 className="text-xl font-bold text-slate-900 mt-0.5 truncate">
                  {teamB.name}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
                  {metricsB.rank}
                  {metricsB.rank === 1 ? 're' : 'e'} place / {metricsB.totalInDivision} ·{' '}
                  {metricsB.points} pts en {teamB.played} J ({teamB.wins}V {teamB.draws}N{' '}
                  {teamB.losses}D) · Diff {metricsB.goalDiff > 0 ? `+${metricsB.goalDiff}` : metricsB.goalDiff}
                </p>
              </div>
            </div>
            <div className="flex items-start justify-between gap-2 pt-1">
              <span className="text-xs text-slate-500 pt-1">5 derniers matchs</span>
              <FormSequence form={teamB.form} recentMatches={teamB.recentMatches} />
            </div>
          </div>
        </div>
      </section>

      {/* 4-Column KPI Summary Strip */}
      <section
        aria-label="Indicateurs clés comparés"
        className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4"
      >
        <KpiCard
          label="Points par match"
          valA={metricsA.ppg.toFixed(2)}
          valB={metricsB.ppg.toFixed(2)}
          nameA={teamA.shortName}
          nameB={teamB.shortName}
          edge={
            Math.abs(metricsA.ppg - metricsB.ppg) < 0.02
              ? 'Égalité'
              : metricsA.ppg > metricsB.ppg
              ? `+${(metricsA.ppg - metricsB.ppg).toFixed(2)} pour ${teamA.shortName}`
              : `+${(metricsB.ppg - metricsA.ppg).toFixed(2)} pour ${teamB.shortName}`
          }
        />
        <KpiCard
          label="Buts marqués / match"
          valA={metricsA.goalsForPerGame.toFixed(2)}
          valB={metricsB.goalsForPerGame.toFixed(2)}
          nameA={teamA.shortName}
          nameB={teamB.shortName}
          edge={
            Math.abs(metricsA.goalsForPerGame - metricsB.goalsForPerGame) < 0.02
              ? 'Égalité'
              : metricsA.goalsForPerGame > metricsB.goalsForPerGame
              ? `Avantage ${teamA.shortName}`
              : `Avantage ${teamB.shortName}`
          }
        />
        <KpiCard
          label="Buts encaissés / match"
          valA={metricsA.goalsAgainstPerGame.toFixed(2)}
          valB={metricsB.goalsAgainstPerGame.toFixed(2)}
          nameA={teamA.shortName}
          nameB={teamB.shortName}
          edge={
            Math.abs(metricsA.goalsAgainstPerGame - metricsB.goalsAgainstPerGame) < 0.02
              ? 'Égalité'
              : metricsA.goalsAgainstPerGame < metricsB.goalsAgainstPerGame
              ? `Défense + solide : ${teamA.shortName}`
              : `Défense + solide : ${teamB.shortName}`
          }
        />
        <KpiCard
          label={adjustedMode && isCrossDivision ? 'Indice ajusté P2 ↔ P4' : 'Indice de rendement'}
          valA={(adjustedMode && isCrossDivision ? metricsA.adjustedPowerIndex : metricsA.rawPowerIndex).toFixed(1)}
          valB={(adjustedMode && isCrossDivision ? metricsB.adjustedPowerIndex : metricsB.rawPowerIndex).toFixed(1)}
          nameA={teamA.shortName}
          nameB={teamB.shortName}
          edge={
            (() => {
              const a = adjustedMode && isCrossDivision ? metricsA.adjustedPowerIndex : metricsA.rawPowerIndex;
              const b = adjustedMode && isCrossDivision ? metricsB.adjustedPowerIndex : metricsB.rawPowerIndex;
              if (Math.abs(a - b) < 0.5) return 'Profils équivalents';
              return a > b ? `Avantage ${teamA.shortName}` : `Avantage ${teamB.shortName}`;
            })()
          }
        />
      </section>

      {/* Main 2-Column Visual Analysis */}
      <section className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-stretch">
        <RadarComparison
          data={radarData}
          teamA={teamA}
          teamB={teamB}
          adjustedMode={adjustedMode}
        />

        {/* Mirrored Indicator-by-Indicator Comparison */}
        <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between">
          <div className="flex items-baseline justify-between gap-2 pb-4 border-b border-slate-100">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Comparaison indicateur par indicateur
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Valeurs observées sur la saison en cours (meilleur indicateur souligné)
              </p>
            </div>
            <span className="text-xs font-mono text-slate-400 tabular-nums">
              {teamA.played} J vs {teamB.played} J
            </span>
          </div>

          <div className="divide-y divide-slate-100 mt-2">
            {metricRows.map((row) => {
              const pctA = Math.min(100, Math.max(4, (row.valA / row.maxScale) * 100));
              const pctB = Math.min(100, Math.max(4, (row.valB / row.maxScale) * 100));
              const aWins = row.lowerIsBetter ? row.valA < row.valB : row.valA > row.valB;
              const bWins = row.lowerIsBetter ? row.valB < row.valA : row.valB > row.valA;
              const tied = Math.abs(row.valA - row.valB) < 0.01;

              return (
                <div key={row.label} className="py-2.5">
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span
                      className={`font-mono tabular-nums ${
                        !tied && aWins ? 'font-bold text-teal-800' : 'text-slate-600'
                      }`}
                    >
                      {row.displayA}
                    </span>
                    <span className="text-slate-700 font-medium text-center px-2">
                      {row.label}
                    </span>
                    <span
                      className={`font-mono tabular-nums ${
                        !tied && bWins ? 'font-bold text-blue-800' : 'text-slate-600'
                      }`}
                    >
                      {row.displayB}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 items-center">
                    <div className="h-2 bg-slate-100 rounded-l overflow-hidden flex justify-end">
                      <div
                        className={`h-full rounded-l transition-transform duration-200 origin-right ${
                          !tied && aWins ? 'bg-teal-700' : 'bg-teal-700/45'
                        }`}
                        style={{ width: `${pctA}%` }}
                      />
                    </div>
                    <div className="h-2 bg-slate-100 rounded-r overflow-hidden flex justify-start">
                      <div
                        className={`h-full rounded-r transition-transform duration-200 origin-left ${
                          !tied && bWins ? 'bg-blue-700' : 'bg-blue-700/45'
                        }`}
                        style={{ width: `${pctB}%` }}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Home vs Away Split Table + Factual Scouting Synthesis */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-7 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100">
            <h3 className="text-base font-semibold text-slate-900">
              Répartition Domicile et Extérieur
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Détail des bilans sur terrain propre et en déplacement
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-2.5 px-4">Équipe / Contexte</th>
                  <th className="py-2.5 px-3 text-right">J</th>
                  <th className="py-2.5 px-3 text-right">V-N-D</th>
                  <th className="py-2.5 px-3 text-right">BP-BC</th>
                  <th className="py-2.5 px-3 text-right">Diff</th>
                  <th className="py-2.5 px-4 text-right">PPM</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono tabular-nums text-xs">
                {[
                  {
                    team: teamA,
                    tag: 'A',
                    tagColor: 'text-teal-700',
                    context: 'Domicile',
                    split: teamA.home,
                  },
                  {
                    team: teamA,
                    tag: 'A',
                    tagColor: 'text-teal-700',
                    context: 'Extérieur',
                    split: teamA.away,
                  },
                  {
                    team: teamB,
                    tag: 'B',
                    tagColor: 'text-blue-700',
                    context: 'Domicile',
                    split: teamB.home,
                  },
                  {
                    team: teamB,
                    tag: 'B',
                    tagColor: 'text-blue-700',
                    context: 'Extérieur',
                    split: teamB.away,
                  },
                ].map((item, idx) => {
                  const pts = item.split.wins * 3 + item.split.draws;
                  const diff = item.split.goalsFor - item.split.goalsAgainst;
                  const ppm = pts / Math.max(1, item.split.played);
                  return (
                    <tr
                      key={`${item.team.id}-${item.context}-${idx}`}
                      className="hover:bg-slate-50/70 transition-colors"
                    >
                      <td className="py-3 px-4 font-sans">
                        <span className={`font-mono font-semibold mr-2 ${item.tagColor}`}>
                          {item.tag}
                        </span>
                        <span className="font-medium text-slate-900">
                          {item.team.shortName}
                        </span>
                        <span className="text-slate-400 mx-1.5">·</span>
                        <span className="text-slate-600">{item.context}</span>
                      </td>
                      <td className="py-3 px-3 text-right text-slate-700">
                        {item.split.played}
                      </td>
                      <td className="py-3 px-3 text-right text-slate-700">
                        {item.split.wins}-{item.split.draws}-{item.split.losses}
                      </td>
                      <td className="py-3 px-3 text-right text-slate-700">
                        {item.split.goalsFor}-{item.split.goalsAgainst}
                      </td>
                      <td
                        className={`py-3 px-3 text-right font-medium ${
                          diff > 0
                            ? 'text-emerald-700'
                            : diff < 0
                            ? 'text-red-700'
                            : 'text-slate-600'
                        }`}
                      >
                        {diff > 0 ? `+${diff}` : diff}
                      </td>
                      <td className="py-3 px-4 text-right font-semibold text-slate-900">
                        {ppm.toFixed(2)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Deterministic Scouting Takeaways */}
        <div className="xl:col-span-5 bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              Points clés de la confrontation
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Synthèse factuelle calculée à partir des écarts statistiques
            </p>
            <div className="divide-y divide-slate-100 mt-3">
              {insights.map((item) => (
                <div key={item.title} className="py-3 first:pt-2 last:pb-0">
                  <h4 className="text-xs font-semibold text-slate-900">{item.title}</h4>
                  <p className="text-xs text-slate-600 leading-relaxed mt-1">
                    {item.detail}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Saved Comparisons Panel */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 no-print">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              Analyses enregistrées
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Conservez vos duels favoris localement avec une note de préparation de match
            </p>
          </div>
          <form onSubmit={handleSaveSubmit} className="flex items-center gap-2 w-full lg:w-auto">
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Note tactique optionnelle (ex : Coupe de Flandre)"
              className="flex-1 lg:w-72 h-9 px-3 text-xs bg-slate-50 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-slate-900/20 focus:border-slate-900"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-medium text-slate-900 bg-white hover:bg-slate-50 border border-slate-300 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Bookmark className="w-3.5 h-3.5 text-slate-600" aria-hidden="true" />
              <span>Enregistrer ce duel</span>
            </button>
          </form>
        </div>

        {savedComparisons.length === 0 ? (
          <p className="text-xs text-slate-500 pt-4">
            Aucune analyse enregistrée pour le moment. Cliquez sur « Enregistrer ce duel » pour conserver cette confrontation.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 mt-1">
            {savedComparisons.map((item) => {
              const tA = allTeams.find((t) => t.id === item.teamAId);
              const tB = allTeams.find((t) => t.id === item.teamBId);
              if (!tA || !tB) return null;
              return (
                <div
                  key={item.id}
                  className="py-3 flex flex-wrap items-center justify-between gap-3"
                >
                  <button
                    type="button"
                    onClick={() => onLoadComparison(item)}
                    className="text-left group cursor-pointer min-w-0 flex-1"
                  >
                    <div className="text-sm font-medium text-slate-900 group-hover:text-teal-800 transition-colors">
                      {tA.name} ({tA.division}) vs {tB.name} ({tB.division})
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {item.note ? `${item.note} · ` : ''}
                      {item.adjustedMode ? 'Mode pondéré P2/P4' : 'Stats brutes'} · Enregistré le{' '}
                      {item.createdAt}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteComparison(item.id)}
                    aria-label="Supprimer cette analyse enregistrée"
                    className="p-2 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};

interface KpiCardProps {
  label: string;
  valA: string;
  valB: string;
  nameA: string;
  nameB: string;
  edge: string;
}

const KpiCard: React.FC<KpiCardProps> = ({ label, valA, valB, nameA, nameB, edge }) => (
  <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col justify-between">
    <div className="text-xs font-medium text-slate-500">{label}</div>
    <div className="flex items-baseline justify-between gap-3 mt-3">
      <div className="min-w-0">
        <div className="text-2xl font-mono font-semibold tabular-nums text-teal-800">
          {valA}
        </div>
        <div className="text-[11px] text-slate-500 truncate mt-0.5">A · {nameA}</div>
      </div>
      <div className="text-xs text-slate-300 font-mono">vs</div>
      <div className="text-right min-w-0">
        <div className="text-2xl font-mono font-semibold tabular-nums text-blue-800">
          {valB}
        </div>
        <div className="text-[11px] text-slate-500 truncate mt-0.5">B · {nameB}</div>
      </div>
    </div>
    <div className="text-[11px] text-slate-600 pt-2.5 mt-3 border-t border-slate-100 truncate">
      {edge}
    </div>
  </div>
);
