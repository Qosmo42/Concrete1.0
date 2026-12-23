import React, { useMemo, useState } from 'react';
import { Play, RotateCcw } from 'lucide-react';
import {
  MonteCarloSummary,
  SimulationConfig,
  Team,
  VenueMode,
} from '../types/football';
import {
  computePoissonPrediction,
  runMonteCarloSimulation,
} from '../utils/analytics';
import { ClubCrest } from './ClubCrest';

interface SimulatorViewProps {
  teamA: Team;
  teamB: Team;
  allTeams: Team[];
  config: SimulationConfig;
  onChangeConfig: (next: SimulationConfig) => void;
}

export const SimulatorView: React.FC<SimulatorViewProps> = ({
  teamA,
  teamB,
  allTeams,
  config,
  onChangeConfig,
}) => {
  const [mcResult, setMcResult] = useState<MonteCarloSummary | null>(null);
  const [hoveredCell, setHoveredCell] = useState<{ a: number; b: number } | null>(null);

  const prediction = useMemo(
    () => computePoissonPrediction(teamA, teamB, allTeams, config),
    [teamA, teamB, allTeams, config]
  );

  const isCrossDivision = teamA.division !== teamB.division;

  const maxCellProb = useMemo(() => {
    let max = 0.01;
    for (const row of prediction.matrix) {
      for (const v of row) {
        if (v > max) max = v;
      }
    }
    return max;
  }, [prediction.matrix]);

  const handleRunMonteCarlo = () => {
    const res = runMonteCarloSimulation(
      prediction.expectedGoalsA,
      prediction.expectedGoalsB,
      1000
    );
    setMcResult(res);
  };

  const handleResetParams = () => {
    onChangeConfig({
      venue: 'homeA',
      tierGapPercent: 28,
      formWeightPercent: 15,
    });
    setMcResult(null);
  };

  return (
    <div className="space-y-6">
      {/* Configuration Header */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 lg:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-slate-100">
          <div>
            <h1 className="text-2xl lg:text-3xl font-bold tracking-tight text-slate-900">
              Simulateur de rencontre (Modèle de Poisson)
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              {prediction.tierAdjustmentNote}
            </p>
          </div>
          <button
            type="button"
            onClick={handleResetParams}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Paramètres par défaut</span>
          </button>
        </div>

        {/* Interactive Parameters Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 pt-5">
          {/* Venue */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-2">
              Lieu de la rencontre
            </label>
            <div
              className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-md"
              role="group"
              aria-label="Choisir le terrain"
            >
              {(
                [
                  { id: 'homeA', label: `Chez ${teamA.code}` },
                  { id: 'neutral', label: 'Neutre' },
                  { id: 'homeB', label: `Chez ${teamB.code}` },
                ] as { id: VenueMode; label: string }[]
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    onChangeConfig({ ...config, venue: opt.id });
                    setMcResult(null);
                  }}
                  className={`py-2 px-2 text-xs font-medium rounded transition-colors whitespace-nowrap truncate cursor-pointer ${
                    config.venue === opt.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <p className="text-[11px] text-slate-500 mt-1.5">
              Intègre le différentiel domicile / extérieur propre à chaque club.
            </p>
          </div>

          {/* Cross-Division Gap Slider */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <label
                htmlFor="tier-gap-slider"
                className="text-xs font-semibold text-slate-700"
              >
                Écart de niveau P2-B ↔ P4-D
              </label>
              <span className="text-xs font-mono font-semibold tabular-nums text-slate-900">
                {isCrossDivision ? `+${config.tierGapPercent}%` : 'Inactif (même série)'}
              </span>
            </div>
            <input
              id="tier-gap-slider"
              type="range"
              min={0}
              max={50}
              step={2}
              disabled={!isCrossDivision}
              value={config.tierGapPercent}
              onChange={(e) => {
                onChangeConfig({ ...config, tierGapPercent: Number(e.target.value) });
                setMcResult(null);
              }}
              className="w-full accent-slate-900 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            />
            <div className="flex justify-between text-[11px] text-slate-400 font-mono mt-1">
              <span>0% (brut)</span>
              <span>28% (std)</span>
              <span>50% (fort)</span>
            </div>
          </div>

          {/* Form Weight Slider */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <label
                htmlFor="form-weight-slider"
                className="text-xs font-semibold text-slate-700"
              >
                Poids de la forme (5 derniers matchs)
              </label>
              <span className="text-xs font-mono font-semibold tabular-nums text-slate-900">
                {config.formWeightPercent}%
              </span>
            </div>
            <input
              id="form-weight-slider"
              type="range"
              min={0}
              max={30}
              step={5}
              value={config.formWeightPercent}
              onChange={(e) => {
                onChangeConfig({ ...config, formWeightPercent: Number(e.target.value) });
                setMcResult(null);
              }}
              className="w-full accent-slate-900 cursor-pointer"
            />
            <div className="flex justify-between text-[11px] text-slate-400 font-mono mt-1">
              <span>0%</span>
              <span>15%</span>
              <span>30%</span>
            </div>
          </div>
        </div>
      </section>

      {/* 1 - N - 2 Probability Distribution Bar & Core Metrics */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 lg:p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
          <div className="flex items-center gap-3">
            <ClubCrest team={teamA} size="sm" />
            <div>
              <div className="text-sm font-semibold text-slate-900">{teamA.name}</div>
              <div className="text-xs text-slate-500 font-mono tabular-nums">
                {teamA.division} · Buts attendus : {prediction.expectedGoalsA.toFixed(2)}
              </div>
            </div>
          </div>

          <div className="text-center">
            <div className="text-xs font-medium text-slate-500">Issue estimée (1 · N · 2)</div>
            <div className="text-sm font-mono font-semibold tabular-nums text-slate-900 mt-0.5">
              {prediction.expectedGoalsA.toFixed(2)} — {prediction.expectedGoalsB.toFixed(2)} xG
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="text-right">
              <div className="text-sm font-semibold text-slate-900">{teamB.name}</div>
              <div className="text-xs text-slate-500 font-mono tabular-nums">
                {teamB.division} · Buts attendus : {prediction.expectedGoalsB.toFixed(2)}
              </div>
            </div>
            <ClubCrest team={teamB} size="sm" />
          </div>
        </div>

        {/* Stacked Bar */}
        <div
          className="w-full h-10 rounded-md overflow-hidden flex font-mono text-xs font-semibold tabular-nums"
          role="img"
          aria-label={`Probabilités : Victoire ${teamA.shortName} ${prediction.winProbA.toFixed(1)}%, Match nul ${prediction.drawProb.toFixed(1)}%, Victoire ${teamB.shortName} ${prediction.winProbB.toFixed(1)}%`}
        >
          <div
            style={{ width: `${prediction.winProbA}%` }}
            className="bg-teal-700 text-white flex items-center justify-center px-2 transition-all duration-200"
          >
            {prediction.winProbA >= 12 ? `${prediction.winProbA.toFixed(1)}%` : ''}
          </div>
          <div
            style={{ width: `${prediction.drawProb}%` }}
            className="bg-slate-200 text-slate-800 flex items-center justify-center px-2 transition-all duration-200"
          >
            {prediction.drawProb >= 10 ? `${prediction.drawProb.toFixed(1)}%` : ''}
          </div>
          <div
            style={{ width: `${prediction.winProbB}%` }}
            className="bg-blue-700 text-white flex items-center justify-center px-2 transition-all duration-200"
          >
            {prediction.winProbB >= 12 ? `${prediction.winProbB.toFixed(1)}%` : ''}
          </div>
        </div>

        {/* Explicit Labels Below Bar */}
        <div className="grid grid-cols-3 gap-4 mt-4 pt-4 border-t border-slate-100 text-xs">
          <div>
            <div className="text-slate-500">Victoire {teamA.shortName} (1)</div>
            <div className="text-xl font-mono font-semibold tabular-nums text-teal-800 mt-0.5">
              {prediction.winProbA.toFixed(1)}%
            </div>
          </div>
          <div className="text-center">
            <div className="text-slate-500">Match nul (N)</div>
            <div className="text-xl font-mono font-semibold tabular-nums text-slate-700 mt-0.5">
              {prediction.drawProb.toFixed(1)}%
            </div>
          </div>
          <div className="text-right">
            <div className="text-slate-500">Victoire {teamB.shortName} (2)</div>
            <div className="text-xl font-mono font-semibold tabular-nums text-blue-800 mt-0.5">
              {prediction.winProbB.toFixed(1)}%
            </div>
          </div>
        </div>

        {/* Secondary Probability Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-5 pt-4 border-t border-slate-100">
          <div>
            <div className="text-xs text-slate-500">Plus de 2,5 buts</div>
            <div className="text-base font-mono font-semibold tabular-nums text-slate-900 mt-0.5">
              {prediction.over25Prob.toFixed(1)}%
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Les deux marquent</div>
            <div className="text-base font-mono font-semibold tabular-nums text-slate-900 mt-0.5">
              {prediction.bttsProb.toFixed(1)}%
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Total buts attendus</div>
            <div className="text-base font-mono font-semibold tabular-nums text-slate-900 mt-0.5">
              {(prediction.expectedGoalsA + prediction.expectedGoalsB).toFixed(2)}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Score exact favori</div>
            <div className="text-base font-mono font-semibold tabular-nums text-slate-900 mt-0.5">
              {prediction.topScores[0].goalsA}–{prediction.topScores[0].goalsB}{' '}
              <span className="text-xs font-normal text-slate-500">
                ({prediction.topScores[0].probability.toFixed(1)}%)
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Scoreline Probability Matrix + Top Scores & Monte Carlo */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* 6x6 Scoreline Heatmap */}
        <div className="xl:col-span-7 bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2 pb-4 border-b border-slate-100">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Matrice des scores probables (0 à 5 buts)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Lignes : buts de {teamA.shortName} (A) · Colonnes : buts de {teamB.shortName} (B)
              </p>
            </div>
            {hoveredCell && (
              <span className="text-xs font-mono tabular-nums text-slate-700">
                Score {hoveredCell.a}–{hoveredCell.b} :{' '}
                {prediction.matrix[hoveredCell.a][hoveredCell.b].toFixed(2)}%
              </span>
            )}
          </div>

          <div className="overflow-x-auto mt-4">
            <table className="w-full border-collapse text-center font-mono tabular-nums text-xs">
              <thead>
                <tr>
                  <th className="p-2 text-left text-[11px] font-sans font-medium text-slate-500">
                    A \ B
                  </th>
                  {[0, 1, 2, 3, 4, 5].map((b) => (
                    <th key={b} className="p-2 font-semibold text-blue-800">
                      {b}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {prediction.matrix.map((row, goalsA) => (
                  <tr key={goalsA}>
                    <th className="p-2 text-left font-semibold text-teal-800">
                      {goalsA}
                    </th>
                    {row.map((prob, goalsB) => {
                      const intensity = prob / maxCellProb;
                      const isWinA = goalsA > goalsB;
                      const isWinB = goalsB > goalsA;
                      const bgColor = isWinA
                        ? `rgba(15, 118, 110, ${0.06 + intensity * 0.42})`
                        : isWinB
                        ? `rgba(29, 78, 216, ${0.06 + intensity * 0.42})`
                        : `rgba(71, 85, 105, ${0.06 + intensity * 0.34})`;
                      const textDark = intensity < 0.65;
                      return (
                        <td
                          key={goalsB}
                          onMouseEnter={() => setHoveredCell({ a: goalsA, b: goalsB })}
                          onMouseLeave={() => setHoveredCell(null)}
                          style={{ backgroundColor: bgColor }}
                          className={`p-2.5 border border-white rounded-xs transition-transform ${
                            textDark ? 'text-slate-900' : 'text-white font-semibold'
                          }`}
                        >
                          {prob.toFixed(1)}%
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Right Column: Top 5 Scores + Monte Carlo Runner */}
        <div className="xl:col-span-5 space-y-6">
          {/* Top 5 Exact Scores */}
          <div className="bg-white border border-slate-200 rounded-lg p-5">
            <h3 className="text-base font-semibold text-slate-900">
              Top 5 scores exacts les plus probables
            </h3>
            <div className="divide-y divide-slate-100 mt-3">
              {prediction.topScores.map((s, idx) => {
                const outcomeLabel =
                  s.goalsA > s.goalsB
                    ? `Victoire ${teamA.shortName}`
                    : s.goalsB > s.goalsA
                    ? `Victoire ${teamB.shortName}`
                    : 'Match nul';
                return (
                  <div
                    key={`${s.goalsA}-${s.goalsB}`}
                    className="py-2.5 flex items-center justify-between text-xs"
                  >
                    <div className="flex items-center gap-3">
                      <span className="font-mono text-slate-400 w-4">{idx + 1}.</span>
                      <span className="font-mono font-bold text-sm text-slate-900 tabular-nums">
                        {s.goalsA} – {s.goalsB}
                      </span>
                      <span className="text-slate-600">{outcomeLabel}</span>
                    </div>
                    <span className="font-mono font-semibold text-slate-900 tabular-nums">
                      {s.probability.toFixed(1)}%
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Monte Carlo Simulation Box */}
          <div className="bg-white border border-slate-200 rounded-lg p-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Tirage Monte Carlo
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Exécutez 1 000 matchs simulés pour observer la variance
                </p>
              </div>
              <button
                type="button"
                onClick={handleRunMonteCarlo}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Lancer 1 000 matchs</span>
              </button>
            </div>

            {mcResult ? (
              <div className="mt-4 pt-4 border-t border-slate-100 space-y-3 text-xs">
                <div className="grid grid-cols-3 gap-2 font-mono tabular-nums">
                  <div className="p-2.5 bg-slate-50 rounded border border-slate-100">
                    <div className="text-slate-500 font-sans text-[11px] truncate">
                      {teamA.shortName}
                    </div>
                    <div className="text-base font-semibold text-teal-800 mt-0.5">
                      {mcResult.winsA}
                    </div>
                  </div>
                  <div className="p-2.5 bg-slate-50 rounded border border-slate-100">
                    <div className="text-slate-500 font-sans text-[11px]">Nuls</div>
                    <div className="text-base font-semibold text-slate-700 mt-0.5">
                      {mcResult.draws}
                    </div>
                  </div>
                  <div className="p-2.5 bg-slate-50 rounded border border-slate-100">
                    <div className="text-slate-500 font-sans text-[11px] truncate">
                      {teamB.shortName}
                    </div>
                    <div className="text-base font-semibold text-blue-800 mt-0.5">
                      {mcResult.winsB}
                    </div>
                  </div>
                </div>
                <div className="flex items-center justify-between text-slate-600 font-mono tabular-nums">
                  <span>
                    Moyenne : {mcResult.avgGoalsA.toFixed(2)} – {mcResult.avgGoalsB.toFixed(2)}
                  </span>
                  <span>
                    Score le + tiré : {mcResult.mostFrequentScore.goalsA}–
                    {mcResult.mostFrequentScore.goalsB} ({mcResult.mostFrequentScore.count}×)
                  </span>
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-500 mt-4 pt-3 border-t border-slate-100">
                Cliquez sur « Lancer 1 000 matchs » pour générer un échantillon stochastique basé sur les xG actuels.
              </p>
            )}
          </div>
        </div>
      </section>
    </div>
  );
};
