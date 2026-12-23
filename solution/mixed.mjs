// Run the archived Mixed reference code as a comparator. No CSV in this process.
import {runMixedEstimatorFromText as mixed,applyCompanellaToMixedResult} from '../sources/osumania_map_analyser/ManiaMapAnalyser by Leo_Black/js/estimator/mixedEstimator.js';
import {classifyCompanellaDifficulty} from '../sources/osumania_map_analyser/ManiaMapAnalyser by Leo_Black/js/estimator/companellaEstimator.js';
import {calculateInterludeStar} from '../sources/osumania_map_analyser/ManiaMapAnalyser by Leo_Black/js/interlude/index.js';
import {analyzeEtternaFromText} from '../sources/osumania_map_analyser/ManiaMapAnalyser by Leo_Black/js/ett/index.js';
import {runSunnyEstimatorFromText as sunny} from '../sources/osumania_map_analyser/ManiaMapAnalyser by Leo_Black/js/estimator/sunnyEstimator.js';
import {OsuFileParser} from '../sources/osumania_map_analyser/ManiaMapAnalyser by Leo_Black/js/parser/osuFileParser.js';

export async function companella(text, sunnyStar) {
  const calc = await analyzeEtternaFromText(text,{musicRate:1,scoreGoal:0.93,etternaVersion:'0.74.0'});
  const interludeStar = await calculateInterludeStar(text,1);
  return classifyCompanellaDifficulty({msdValues:calc.values,interludeStar,sunnyStar});
}
export async function analyze(text) {
  const parsed = new OsuFileParser(text);
  parsed.process();
  const s = sunny(text,{speedRate:1},parsed);
  const result = mixed(text,{speedRate:1,precomputedSunnyResult:s},parsed);
  const c = result.mixedCompanellaPlan ? await companella(text,s.star) : null;
  const m = c ? applyCompanellaToMixedResult(result,c) : result;
  if (!Number.isFinite(m.numericDifficulty)) throw Error('No numeric Mixed result');
  return {dan:m.numericDifficulty,source:result.actualEstimatorAlgorithm,comp:c?.numericDifficulty??null};
}
