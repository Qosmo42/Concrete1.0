import {
  DerivedTeamMetrics,
  DivisionId,
  MatchResult,
  MonteCarloSummary,
  PoissonPrediction,
  RadarAxisPoint,
  ScoreProbability,
  SimulationConfig,
  Team,
} from '../types/football';

export function getTeamPoints(team: Team): number {
  return team.wins * 3 + team.draws;
}

export function getTeamGoalDiff(team: Team): number {
  return team.goalsFor - team.goalsAgainst;
}

export function sortDivisionStandings(teams: Team[], division: DivisionId): Team[] {
  return teams
    .filter((t) => t.division === division)
    .sort((a, b) => {
      const ptsDiff = getTeamPoints(b) - getTeamPoints(a);
      if (ptsDiff !== 0) return ptsDiff;
      const winsDiff = b.wins - a.wins;
      if (winsDiff !== 0) return winsDiff;
      const gdDiff = getTeamGoalDiff(b) - getTeamGoalDiff(a);
      if (gdDiff !== 0) return gdDiff;
      return b.goalsFor - a.goalsFor;
    });
}

export function getDivisionAverages(teams: Team[], division: DivisionId) {
  const divTeams = teams.filter((t) => t.division === division);
  const totalPlayed = divTeams.reduce((acc, t) => acc + t.played, 0) || 1;
  const totalGoals = divTeams.reduce((acc, t) => acc + t.goalsFor, 0);
  const totalHomePlayed = divTeams.reduce((acc, t) => acc + t.home.played, 0) || 1;
  const totalHomeGoals = divTeams.reduce((acc, t) => acc + t.home.goalsFor, 0);
  const totalAwayPlayed = divTeams.reduce((acc, t) => acc + t.away.played, 0) || 1;
  const totalAwayGoals = divTeams.reduce((acc, t) => acc + t.away.goalsFor, 0);

  return {
    avgGoalsPerTeamPerGame: totalGoals / totalPlayed,
    avgHomeGoalsPerGame: totalHomeGoals / totalHomePlayed,
    avgAwayGoalsPerGame: totalAwayGoals / totalAwayPlayed,
  };
}

export function formScore(form: MatchResult[]): number {
  return form.reduce((sum, r) => sum + (r === 'V' ? 3 : r === 'N' ? 1 : 0), 0);
}

export function computeDerivedMetrics(
  team: Team,
  allTeams: Team[],
  tierGapPercent = 28
): DerivedTeamMetrics {
  const standings = sortDivisionStandings(allTeams, team.division);
  const rank = Math.max(1, standings.findIndex((t) => t.id === team.id) + 1);
  const played = Math.max(1, team.played);
  const homePlayed = Math.max(1, team.home.played);
  const awayPlayed = Math.max(1, team.away.played);

  const points = getTeamPoints(team);
  const goalDiff = getTeamGoalDiff(team);
  const ppg = points / played;
  const winRate = (team.wins / played) * 100;
  const drawRate = (team.draws / played) * 100;
  const lossRate = (team.losses / played) * 100;
  const goalsForPerGame = team.goalsFor / played;
  const goalsAgainstPerGame = team.goalsAgainst / played;
  const goalDiffPerGame = goalDiff / played;
  const cleanSheetRate = (team.cleanSheets / played) * 100;
  const scoringRate = ((played - team.failedToScore) / played) * 100;

  const homePoints = team.home.wins * 3 + team.home.draws;
  const awayPoints = team.away.wins * 3 + team.away.draws;
  const homePpg = homePoints / homePlayed;
  const awayPpg = awayPoints / awayPlayed;
  const homeGoalsForPerGame = team.home.goalsFor / homePlayed;
  const awayGoalsForPerGame = team.away.goalsFor / awayPlayed;

  const fPts = formScore(team.form);
  const fMax = Math.max(1, team.form.length * 3);
  const formRate = (fPts / fMax) * 100;

  // Deterministic composite index (0 - 100 scale within division)
  const rawPowerIndex = clamp(
    25 + ppg * 19 + clamp(goalDiffPerGame, -2.5, 2.5) * 6.5 + (formRate / 100) * 8,
    10,
    98
  );

  // Cross-division normalized power index (P2-B sits 2 tiers above P4-D)
  const tierFactor = team.division === 'P2-B' ? 1 : 1 / (1 + tierGapPercent / 100);
  const adjustedPowerIndex = clamp(rawPowerIndex * tierFactor + (team.division === 'P2-B' ? 8 : 0), 10, 99);

  return {
    points,
    goalDiff,
    rank,
    totalInDivision: standings.length,
    ppg,
    winRate,
    drawRate,
    lossRate,
    goalsForPerGame,
    goalsAgainstPerGame,
    goalDiffPerGame,
    cleanSheetRate,
    scoringRate,
    homePpg,
    awayPpg,
    homeGoalsForPerGame,
    awayGoalsForPerGame,
    formPoints: fPts,
    formMaxPoints: fMax,
    formRate,
    rawPowerIndex,
    adjustedPowerIndex,
  };
}

export function buildRadarData(
  teamA: Team,
  metricsA: DerivedTeamMetrics,
  teamB: Team,
  metricsB: DerivedTeamMetrics,
  adjustedMode: boolean,
  tierGapPercent = 28
): RadarAxisPoint[] {
  const factor = (div: DivisionId) => {
    if (!adjustedMode || teamA.division === teamB.division) return 1;
    return div === 'P2-B' ? 1 : 1 / (1 + tierGapPercent / 100);
  };

  const fA = factor(teamA.division);
  const fB = factor(teamB.division);

  // Attack score: 0..4.5 goals/game mapped to 0..100
  const atkA = clamp((metricsA.goalsForPerGame * fA / 4.2) * 100, 8, 100);
  const atkB = clamp((metricsB.goalsForPerGame * fB / 4.2) * 100, 8, 100);

  // Defense score: lower goals against is better (0.6 -> 100, 4.2 -> 10)
  const defScale = (ga: number, divFactor: number) => {
    const effectiveGA = ga / divFactor;
    return clamp(((4.4 - effectiveGA) / 3.6) * 100, 8, 100);
  };
  const defA = defScale(metricsA.goalsAgainstPerGame, fA);
  const defB = defScale(metricsB.goalsAgainstPerGame, fB);

  // Efficiency (PPG 0..3)
  const effA = clamp(((metricsA.ppg * fA) / 3) * 100, 6, 100);
  const effB = clamp(((metricsB.ppg * fB) / 3) * 100, 6, 100);

  // Recent form (5 matches)
  const frmA = clamp(metricsA.formRate * (adjustedMode && teamA.division !== teamB.division ? (fA * 0.4 + 0.6) : 1), 8, 100);
  const frmB = clamp(metricsB.formRate * (adjustedMode && teamA.division !== teamB.division ? (fB * 0.4 + 0.6) : 1), 8, 100);

  // Home solidity (Home PPG 0..3)
  const domA = clamp(((metricsA.homePpg * fA) / 3) * 100, 6, 100);
  const domB = clamp(((metricsB.homePpg * fB) / 3) * 100, 6, 100);

  // Away travel strength (Away PPG 0..3)
  const extA = clamp(((metricsA.awayPpg * fA) / 3) * 100, 6, 100);
  const extB = clamp(((metricsB.awayPpg * fB) / 3) * 100, 6, 100);

  return [
    {
      key: 'attack',
      label: 'Attaque',
      teamAScore: Math.round(atkA),
      teamBScore: Math.round(atkB),
      teamADisplay: `${metricsA.goalsForPerGame.toFixed(2)} b/m`,
      teamBDisplay: `${metricsB.goalsForPerGame.toFixed(2)} b/m`,
    },
    {
      key: 'defense',
      label: 'Défense',
      teamAScore: Math.round(defA),
      teamBScore: Math.round(defB),
      teamADisplay: `${metricsA.goalsAgainstPerGame.toFixed(2)} enc/m`,
      teamBDisplay: `${metricsB.goalsAgainstPerGame.toFixed(2)} enc/m`,
    },
    {
      key: 'efficiency',
      label: 'Rendement',
      teamAScore: Math.round(effA),
      teamBScore: Math.round(effB),
      teamADisplay: `${metricsA.ppg.toFixed(2)} ppm`,
      teamBDisplay: `${metricsB.ppg.toFixed(2)} ppm`,
    },
    {
      key: 'form',
      label: 'Forme (5J)',
      teamAScore: Math.round(frmA),
      teamBScore: Math.round(frmB),
      teamADisplay: `${metricsA.formPoints}/${metricsA.formMaxPoints} pts`,
      teamBDisplay: `${metricsB.formPoints}/${metricsB.formMaxPoints} pts`,
    },
    {
      key: 'home',
      label: 'Domicile',
      teamAScore: Math.round(domA),
      teamBScore: Math.round(domB),
      teamADisplay: `${metricsA.homePpg.toFixed(2)} ppm`,
      teamBDisplay: `${metricsB.homePpg.toFixed(2)} ppm`,
    },
    {
      key: 'away',
      label: 'Extérieur',
      teamAScore: Math.round(extA),
      teamBScore: Math.round(extB),
      teamADisplay: `${metricsA.awayPpg.toFixed(2)} ppm`,
      teamBDisplay: `${metricsB.awayPpg.toFixed(2)} ppm`,
    },
  ];
}

function factorial(n: number): number {
  let result = 1;
  for (let i = 2; i <= n; i++) result *= i;
  return result;
}

function poissonPmf(lambda: number, k: number): number {
  return (Math.pow(lambda, k) * Math.exp(-lambda)) / factorial(k);
}

export function computePoissonPrediction(
  teamA: Team,
  teamB: Team,
  allTeams: Team[],
  config: SimulationConfig
): PoissonPrediction {
  const avgA = getDivisionAverages(allTeams, teamA.division);
  const avgB = getDivisionAverages(allTeams, teamB.division);

  const metricsA = computeDerivedMetrics(teamA, allTeams, config.tierGapPercent);
  const metricsB = computeDerivedMetrics(teamB, allTeams, config.tierGapPercent);

  // Relative attack & defense strength within each club's own division
  const attStrengthA = metricsA.goalsForPerGame / Math.max(0.5, avgA.avgGoalsPerTeamPerGame);
  const defWeaknessA = metricsA.goalsAgainstPerGame / Math.max(0.5, avgA.avgGoalsPerTeamPerGame);

  const attStrengthB = metricsB.goalsForPerGame / Math.max(0.5, avgB.avgGoalsPerTeamPerGame);
  const defWeaknessB = metricsB.goalsAgainstPerGame / Math.max(0.5, avgB.avgGoalsPerTeamPerGame);

  // Baseline match goal tempo (average of the two divisions involved)
  const baseGoalRate = (avgA.avgGoalsPerTeamPerGame + avgB.avgGoalsPerTeamPerGame) / 2;

  let lambdaA = baseGoalRate * attStrengthA * defWeaknessB;
  let lambdaB = baseGoalRate * attStrengthB * defWeaknessA;

  // Venue effect (Belgian provincial home advantage is empirically ~+12% / -10%)
  if (config.venue === 'homeA') {
    const homeBoostA = clamp(metricsA.homePpg / Math.max(0.6, metricsA.ppg), 0.9, 1.25);
    const awayDropB = clamp(metricsB.awayPpg / Math.max(0.6, metricsB.ppg), 0.75, 1.1);
    lambdaA *= 1.1 * (0.5 + 0.5 * homeBoostA);
    lambdaB *= 0.92 * (0.5 + 0.5 * awayDropB);
  } else if (config.venue === 'homeB') {
    const homeBoostB = clamp(metricsB.homePpg / Math.max(0.6, metricsB.ppg), 0.9, 1.25);
    const awayDropA = clamp(metricsA.awayPpg / Math.max(0.6, metricsA.ppg), 0.75, 1.1);
    lambdaB *= 1.1 * (0.5 + 0.5 * homeBoostB);
    lambdaA *= 0.92 * (0.5 + 0.5 * awayDropA);
  }

  // Recent form modifier
  const formWeight = config.formWeightPercent / 100;
  const formModA = 1 + ((metricsA.formRate - 50) / 100) * formWeight;
  const formModB = 1 + ((metricsB.formRate - 50) / 100) * formWeight;
  lambdaA *= formModA;
  lambdaB *= formModB;

  // Cross-division calibration between 2e Provinciale B and 4e Provinciale D
  let tierAdjustmentNote = 'Même division — aucun coefficient inter-séries appliqué.';
  if (teamA.division !== teamB.division) {
    const gapMultiplier = 1 + config.tierGapPercent / 100;
    const sqrtGap = Math.sqrt(gapMultiplier);
    if (teamA.division === 'P2-B') {
      lambdaA *= sqrtGap;
      lambdaB /= sqrtGap;
      tierAdjustmentNote = `Écart P2-B / P4-D actif (+${config.tierGapPercent}%) en faveur de ${teamA.shortName} (2 échelons supérieurs).`;
    } else {
      lambdaB *= sqrtGap;
      lambdaA /= sqrtGap;
      tierAdjustmentNote = `Écart P2-B / P4-D actif (+${config.tierGapPercent}%) en faveur de ${teamB.shortName} (2 échelons supérieurs).`;
    }
  }

  lambdaA = clamp(lambdaA, 0.25, 5.2);
  lambdaB = clamp(lambdaB, 0.25, 5.2);

  // Compute exact 0..8 grid for accurate 1-N-2 totals, expose 0..5 matrix for display
  const maxCalc = 9;
  const displayMax = 6;
  const matrix: number[][] = Array.from({ length: displayMax }, () => Array(displayMax).fill(0));
  const scores: ScoreProbability[] = [];

  let winProbA = 0;
  let drawProb = 0;
  let winProbB = 0;
  let over25Prob = 0;
  let bttsProb = 0;

  for (let a = 0; a < maxCalc; a++) {
    const pA = poissonPmf(lambdaA, a);
    for (let b = 0; b < maxCalc; b++) {
      const pB = poissonPmf(lambdaB, b);
      const p = pA * pB;
      if (a > b) winProbA += p;
      else if (a === b) drawProb += p;
      else winProbB += p;

      if (a + b >= 3) over25Prob += p;
      if (a >= 1 && b >= 1) bttsProb += p;

      if (a < displayMax && b < displayMax) {
        matrix[a][b] = p * 100;
        scores.push({ goalsA: a, goalsB: b, probability: p * 100 });
      }
    }
  }

  const totalP = winProbA + drawProb + winProbB || 1;
  scores.sort((x, y) => y.probability - x.probability);

  return {
    expectedGoalsA: lambdaA,
    expectedGoalsB: lambdaB,
    winProbA: (winProbA / totalP) * 100,
    drawProb: (drawProb / totalP) * 100,
    winProbB: (winProbB / totalP) * 100,
    over25Prob: over25Prob * 100,
    bttsProb: bttsProb * 100,
    matrix,
    topScores: scores.slice(0, 5),
    tierAdjustmentNote,
  };
}

function samplePoisson(lambda: number): number {
  const L = Math.exp(-lambda);
  let k = 0;
  let p = 1;
  do {
    k++;
    p *= Math.random();
  } while (p > L && k < 15);
  return k - 1;
}

export function runMonteCarloSimulation(
  lambdaA: number,
  lambdaB: number,
  iterations = 1000
): MonteCarloSummary {
  let winsA = 0;
  let draws = 0;
  let winsB = 0;
  let totalGoalsA = 0;
  let totalGoalsB = 0;
  const freq = new Map<string, number>();

  for (let i = 0; i < iterations; i++) {
    const gA = samplePoisson(lambdaA);
    const gB = samplePoisson(lambdaB);
    totalGoalsA += gA;
    totalGoalsB += gB;
    if (gA > gB) winsA++;
    else if (gA === gB) draws++;
    else winsB++;

    const key = `${gA}-${gB}`;
    freq.set(key, (freq.get(key) || 0) + 1);
  }

  let bestKey = '1-1';
  let bestCount = 0;
  freq.forEach((count, key) => {
    if (count > bestCount) {
      bestCount = count;
      bestKey = key;
    }
  });

  const [bA, bB] = bestKey.split('-').map(Number);

  return {
    iterations,
    winsA,
    draws,
    winsB,
    avgGoalsA: totalGoalsA / iterations,
    avgGoalsB: totalGoalsB / iterations,
    mostFrequentScore: { goalsA: bA, goalsB: bB, count: bestCount },
  };
}

export function generateScoutingInsights(
  teamA: Team,
  metricsA: DerivedTeamMetrics,
  teamB: Team,
  metricsB: DerivedTeamMetrics,
  adjustedMode: boolean
): { title: string; detail: string }[] {
  const insights: { title: string; detail: string }[] = [];

  // 1. Cross-division context
  if (teamA.division !== teamB.division) {
    const higher = teamA.division === 'P2-B' ? teamA : teamB;
    const lower = teamA.division === 'P4-D' ? teamA : teamB;
    const lowerMetrics = teamA.division === 'P4-D' ? metricsA : metricsB;
    insights.push({
      title: 'Contexte inter-divisions (P2-B vs P4-D)',
      detail: `${higher.name} évolue deux échelons au-dessus de ${lower.name}. En statistiques brutes, ${lower.shortName} affiche ${lowerMetrics.goalsForPerGame.toFixed(2)} buts/match en P4-D, un volume offensif plus élevé qu'il convient de pondérer ${adjustedMode ? '(pondération activée)' : '(activez le mode pondéré pour ajuster le rythme P2)'}.`,
    });
  } else {
    const leader = metricsA.points >= metricsB.points ? teamA : teamB;
    const diffPts = Math.abs(metricsA.points - metricsB.points);
    insights.push({
      title: `Confrontation directe en ${teamA.division}`,
      detail:
        diffPts === 0
          ? `${teamA.name} et ${teamB.name} comptent exactement le même total de points (${metricsA.points} pts) dans la série ${teamA.division}.`
          : `${leader.name} devance son adversaire de ${diffPts} point${diffPts > 1 ? 's' : ''} au classement de ${teamA.division}.`,
    });
  }

  // 2. Offensive comparison
  const offDiff = metricsA.goalsForPerGame - metricsB.goalsForPerGame;
  if (Math.abs(offDiff) >= 0.25) {
    const stronger = offDiff > 0 ? teamA : teamB;
    const strongM = offDiff > 0 ? metricsA : metricsB;
    const weakerM = offDiff > 0 ? metricsB : metricsA;
    insights.push({
      title: 'Volume offensif',
      detail: `${stronger.shortName} marque en moyenne ${strongM.goalsForPerGame.toFixed(2)} buts/match contre ${weakerM.goalsForPerGame.toFixed(2)} pour son adversaire (écart de +${Math.abs(offDiff).toFixed(2)} b/m).`,
    });
  } else {
    insights.push({
      title: 'Équilibre offensif',
      detail: `Les deux attaques présentent une production proche : ${metricsA.goalsForPerGame.toFixed(2)} b/m pour ${teamA.shortName} et ${metricsB.goalsForPerGame.toFixed(2)} b/m pour ${teamB.shortName}.`,
    });
  }

  // 3. Defensive solidity
  const defDiff = metricsA.goalsAgainstPerGame - metricsB.goalsAgainstPerGame;
  const betterDef = defDiff <= 0 ? teamA : teamB;
  const betterDefM = defDiff <= 0 ? metricsA : metricsB;
  const otherDefM = defDiff <= 0 ? metricsB : metricsA;
  insights.push({
    title: 'Solidité défensive',
    detail: `${betterDef.shortName} concède moins de buts (${betterDefM.goalsAgainstPerGame.toFixed(2)} enc/m et ${betterDefM.cleanSheetRate.toFixed(0)}% de clean sheets) face à ${otherDefM.goalsAgainstPerGame.toFixed(2)} enc/m pour son opposant.`,
  });

  // 4. Home vs Away differential
  const homeGapA = metricsA.homePpg - metricsA.awayPpg;
  const homeGapB = metricsB.homePpg - metricsB.awayPpg;
  const mostHomeDependent = homeGapA >= homeGapB ? teamA : teamB;
  const mostGap = Math.max(homeGapA, homeGapB);
  insights.push({
    title: 'Facteur terrain (Domicile / Extérieur)',
    detail:
      mostGap >= 0.45
        ? `${mostHomeDependent.shortName} dépend davantage de son terrain (+${mostGap.toFixed(2)} ppm de différence entre domicile et déplacement), un paramètre décisif selon le lieu de la rencontre.`
        : `Les deux formations conservent un rendement relativement stable à l'extérieur comme à domicile.`,
  });

  return insights;
}

export function exportComparisonCsv(
  teamA: Team,
  metricsA: DerivedTeamMetrics,
  teamB: Team,
  metricsB: DerivedTeamMetrics
): string {
  const rows = [
    ['Indicateur', `${teamA.name} (${teamA.division})`, `${teamB.name} (${teamB.division})`],
    ['Division', teamA.division, teamB.division],
    ['Classement', `${metricsA.rank}e / ${metricsA.totalInDivision}`, `${metricsB.rank}e / ${metricsB.totalInDivision}`],
    ['Matchs joués', String(teamA.played), String(teamB.played)],
    ['Points', String(metricsA.points), String(metricsB.points)],
    ['Points / match', metricsA.ppg.toFixed(2), metricsB.ppg.toFixed(2)],
    ['Victoires - Nuls - Défaites', `${teamA.wins}-${teamA.draws}-${teamA.losses}`, `${teamB.wins}-${teamB.draws}-${teamB.losses}`],
    ['Buts marqués (total)', String(teamA.goalsFor), String(teamB.goalsFor)],
    ['Buts marqués / match', metricsA.goalsForPerGame.toFixed(2), metricsB.goalsForPerGame.toFixed(2)],
    ['Buts encaissés (total)', String(teamA.goalsAgainst), String(teamB.goalsAgainst)],
    ['Buts encaissés / match', metricsA.goalsAgainstPerGame.toFixed(2), metricsB.goalsAgainstPerGame.toFixed(2)],
    ['Différence de buts', `${metricsA.goalDiff > 0 ? '+' : ''}${metricsA.goalDiff}`, `${metricsB.goalDiff > 0 ? '+' : ''}${metricsB.goalDiff}`],
    ['Clean sheets (%)', `${metricsA.cleanSheetRate.toFixed(1)}%`, `${metricsB.cleanSheetRate.toFixed(1)}%`],
    ['PPM Domicile', metricsA.homePpg.toFixed(2), metricsB.homePpg.toFixed(2)],
    ['PPM Extérieur', metricsA.awayPpg.toFixed(2), metricsB.awayPpg.toFixed(2)],
    ['Forme 5 derniers matchs', teamA.form.join('-'), teamB.form.join('-')],
    ['Indice ajusté (P2/P4)', metricsA.adjustedPowerIndex.toFixed(1), metricsB.adjustedPowerIndex.toFixed(1)],
  ];
  return rows.map((r) => r.map((cell) => `"${cell.replace(/"/g, '""')}"`).join(';')).join('\n');
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}
