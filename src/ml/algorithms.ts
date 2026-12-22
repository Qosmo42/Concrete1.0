import {
  DatasetQualityReport,
  DatasetSample,
  DecisionTreeNode,
  DummyModelData,
  EvaluationMetrics,
  FeatureSetComparisonRow,
  FeatureSetId,
  GestureClassId,
  GroupFoldSummary,
  KNNModelData,
  ModelAlgorithm,
  PerClassMetrics,
  PredictionOutput,
  RandomForestModelData,
  ScalerParams,
  SerializedModelData,
  SplitStrategy,
  SVMModelData,
  TrainedModelResult,
  TrainingConfig,
} from '../types/caregesture';
import { ALGORITHM_LABELS, GESTURE_CLASS_ORDER } from '../data/defaults';
import { buildFeatureVector, getFeatureDimension } from './landmarks';

function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffleWithRng<T>(items: T[], rng: () => number): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// ============================================================
// Dataset Quality Audit
// ============================================================
export function analyzeDatasetQuality(samples: DatasetSample[]): DatasetQualityReport {
  let missingOrInvalidValues = 0;
  let degenerateScaleSamples = 0;
  let lowLightFlaggedSamples = 0;
  let syntheticSamples = 0;
  const seenHashes = new Set<string>();
  let duplicateVectors = 0;

  const participantSet = new Set<string>();
  const sessionSet = new Set<string>();
  const classCounts = new Map<GestureClassId, number>();

  for (const s of samples) {
    participantSet.add(s.participantId.trim() || 'P01');
    sessionSet.add(`${s.participantId.trim() || 'P01'}/${s.sessionId.trim() || 'S01'}`);
    classCounts.set(s.label, (classCounts.get(s.label) ?? 0) + 1);

    if (s.origin === 'demo_synthetic') syntheticSamples += 1;
    if (s.qualityFlags?.includes('degenerate_scale')) degenerateScaleSamples += 1;
    if (s.qualityFlags?.includes('low_light') || s.lightingCondition === 'dim') {
      lowLightFlaggedSamples += 1;
    }

    if (
      !s.features ||
      s.features.length !== 63 ||
      s.features.some((v) => !Number.isFinite(v))
    ) {
      missingOrInvalidValues += 1;
    } else {
      const hash = s.features.map((v) => v.toFixed(4)).join('|');
      if (seenHashes.has(hash)) duplicateVectors += 1;
      else seenHashes.add(hash);
    }
  }

  const counts = Array.from(classCounts.values());
  const minClassCount = counts.length ? Math.min(...counts) : 0;
  const maxClassCount = counts.length ? Math.max(...counts) : 0;
  const imbalanceRatio = minClassCount > 0 ? Number((maxClassCount / minClassCount).toFixed(2)) : 0;

  const warnings: string[] = [];
  if (samples.length === 0) {
    warnings.push('No dataset samples collected yet. Model evaluation is pending real data.');
  } else {
    if (syntheticSamples > 0) {
      warnings.push(
        `${syntheticSamples} sample(s) are synthetic pipeline smoke-test data. Do not report synthetic metrics as real-world performance.`
      );
    }
    if (missingOrInvalidValues > 0) {
      warnings.push(`${missingOrInvalidValues} sample(s) contain missing or invalid landmark values.`);
    }
    if (degenerateScaleSamples > 0) {
      warnings.push(`${degenerateScaleSamples} sample(s) were flagged with degenerate wrist-to-MCP(9) scale.`);
    }
    if (duplicateVectors > 0) {
      warnings.push(`${duplicateVectors} exact duplicate feature vector(s) detected.`);
    }
    if (participantSet.size < 2) {
      warnings.push(
        'Fewer than 2 participants found. Participant-grouped validation requires at least 2 distinct participants.'
      );
    }
    if (classCounts.size < 6) {
      warnings.push(`Only ${classCounts.size} of 6 gesture classes present.`);
    }
    if (imbalanceRatio >= 2.5) {
      warnings.push(`Class imbalance detected (${imbalanceRatio}:1 max-to-min ratio).`);
    }
  }

  return {
    totalSamples: samples.length,
    missingOrInvalidValues,
    duplicateVectors,
    degenerateScaleSamples,
    lowLightFlaggedSamples,
    syntheticSamples,
    distinctParticipants: participantSet.size,
    distinctSessions: sessionSet.size,
    classesPresent: classCounts.size,
    minClassCount,
    maxClassCount,
    imbalanceRatio,
    readyForGroupSplit: participantSet.size >= 2,
    readyForSessionSplit: sessionSet.size >= 2,
    warnings,
  };
}

// ============================================================
// StandardScaler (fit strictly inside training fold)
// ============================================================
export function fitStandardScaler(X: number[][]): ScalerParams {
  const n = X.length;
  const d = X[0]?.length ?? 0;
  const mean = new Array(d).fill(0);
  const std = new Array(d).fill(1);
  if (n === 0 || d === 0) return { mean, std };

  for (let i = 0; i < n; i++) {
    for (let j = 0; j < d; j++) mean[j] += X[i][j];
  }
  for (let j = 0; j < d; j++) mean[j] /= n;

  for (let i = 0; i < n; i++) {
    for (let j = 0; j < d; j++) {
      const diff = X[i][j] - mean[j];
      std[j] += diff * diff;
    }
  }
  for (let j = 0; j < d; j++) {
    const s = Math.sqrt(std[j] / n);
    std[j] = s > 1e-6 ? s : 1;
  }
  return { mean, std };
}

export function transformWithScaler(X: number[][], scaler: ScalerParams): number[][] {
  return X.map((row) => row.map((val, j) => (val - scaler.mean[j]) / scaler.std[j]));
}

export function transformSingleVector(row: number[], scaler: ScalerParams): number[] {
  return row.map((val, j) => (val - scaler.mean[j]) / scaler.std[j]);
}

// ============================================================
// Leakage-Free Splitting + GroupKFold
// ============================================================
export interface SplitResult {
  trainSamples: DatasetSample[];
  testSamples: DatasetSample[];
  splitUsed: SplitStrategy;
  warning: string | null;
  trainGroups: string[];
  testGroups: string[];
}

function getGroupKey(s: DatasetSample, strategy: SplitStrategy): string {
  return strategy === 'participant'
    ? s.participantId.trim() || 'P01'
    : `${s.participantId.trim() || 'P01'}/${s.sessionId.trim() || 'S01'}`;
}

export function splitDataset(
  samples: DatasetSample[],
  strategy: SplitStrategy,
  testRatio: number,
  seed: number
): SplitResult {
  const rng = createRng(seed);

  if (strategy === 'participant' || strategy === 'session') {
    const groups = Array.from(new Set(samples.map((s) => getGroupKey(s, strategy))));
    if (groups.length >= 2) {
      const shuffled = shuffleWithRng(groups, rng);
      const testGroupCount = Math.max(
        1,
        Math.min(groups.length - 1, Math.round(groups.length * testRatio))
      );
      const testGroupSet = new Set(shuffled.slice(0, testGroupCount));
      const trainSamples = samples.filter((s) => !testGroupSet.has(getGroupKey(s, strategy)));
      const testSamples = samples.filter((s) => testGroupSet.has(getGroupKey(s, strategy)));

      if (trainSamples.length > 0 && testSamples.length > 0) {
        return {
          trainSamples,
          testSamples,
          splitUsed: strategy,
          warning: null,
          trainGroups: shuffled.slice(testGroupCount),
          testGroups: shuffled.slice(0, testGroupCount),
        };
      }
    }

    // If participant split failed, try session-grouped before stratified fallback
    if (strategy === 'participant') {
      const sessionGroups = Array.from(new Set(samples.map((s) => getGroupKey(s, 'session'))));
      if (sessionGroups.length >= 2) {
        const res = splitDataset(samples, 'session', testRatio, seed);
        return {
          ...res,
          warning:
            'Insufficient distinct participants for participant-grouped split. Using session-grouped split instead — document this limitation in evaluation.',
        };
      }
    }

    const fallback = stratifiedSplit(samples, testRatio, rng);
    return {
      ...fallback,
      splitUsed: 'stratified',
      warning: `Only ${groups.length} distinct ${strategy} found. Using stratified split as fallback; collect samples from multiple participants or sessions to prevent frame leakage.`,
    };
  }

  return {
    ...stratifiedSplit(samples, testRatio, rng),
    splitUsed: 'stratified',
    warning: 'Stratified random split may leak consecutive frames from the same session.',
  };
}

function stratifiedSplit(
  samples: DatasetSample[],
  testRatio: number,
  rng: () => number
) {
  const byClass = new Map<GestureClassId, DatasetSample[]>();
  for (const s of samples) {
    const arr = byClass.get(s.label) ?? [];
    arr.push(s);
    byClass.set(s.label, arr);
  }
  const trainSamples: DatasetSample[] = [];
  const testSamples: DatasetSample[] = [];
  for (const [, bucket] of byClass) {
    const shuffled = shuffleWithRng(bucket, rng);
    if (shuffled.length === 1) {
      trainSamples.push(shuffled[0]);
      continue;
    }
    const testCount = Math.max(1, Math.min(shuffled.length - 1, Math.round(shuffled.length * testRatio)));
    testSamples.push(...shuffled.slice(0, testCount));
    trainSamples.push(...shuffled.slice(testCount));
  }
  return {
    trainSamples,
    testSamples,
    trainGroups: ['stratified-train'],
    testGroups: ['stratified-test'],
  };
}

function makeGroupKFolds(
  samples: DatasetSample[],
  strategy: SplitStrategy,
  requestedK: number
): Array<{ train: DatasetSample[]; test: DatasetSample[]; testGroups: string[] }> {
  const keyFn = (s: DatasetSample) => getGroupKey(s, strategy === 'stratified' ? 'session' : strategy);
  const groups = Array.from(new Set(samples.map(keyFn)));
  if (groups.length < 2) return [];

  const k = Math.max(2, Math.min(requestedK, groups.length));
  const buckets: string[][] = Array.from({ length: k }, () => []);
  groups.forEach((g, idx) => buckets[idx % k].push(g));

  return buckets.map((testGroupList) => {
    const testSet = new Set(testGroupList);
    return {
      train: samples.filter((s) => !testSet.has(keyFn(s))),
      test: samples.filter((s) => testSet.has(keyFn(s))),
      testGroups: testGroupList,
    };
  });
}

// ============================================================
// 0. Dummy Majority-Class Baseline Classifier
// ============================================================
function trainDummyBaseline(y: number[], numClasses: number): DummyModelData {
  const counts = new Array(numClasses).fill(0);
  for (const label of y) counts[label] += 1;
  const total = y.length || 1;
  let majorityClassIndex = 0;
  let maxCount = -1;
  for (let c = 0; c < numClasses; c++) {
    if (counts[c] > maxCount) {
      maxCount = counts[c];
      majorityClassIndex = c;
    }
  }
  return {
    algorithm: 'dummy_baseline',
    majorityClassIndex,
    classDistribution: counts.map((cnt) => cnt / total),
  };
}

function predictDummyProbs(model: DummyModelData): number[] {
  return [...model.classDistribution];
}

// ============================================================
// 1. K-Nearest Neighbours (KNN)
// ============================================================
function trainKNN(X: number[][], y: number[], k: number): KNNModelData {
  return { algorithm: 'knn', k: Math.max(1, Math.min(k, X.length)), XTrain: X, yTrain: y };
}

function predictKNNProbs(model: KNNModelData, x: number[], numClasses: number): number[] {
  const distances = model.XTrain.map((row, i) => {
    let sumSq = 0;
    for (let j = 0; j < x.length; j++) {
      const diff = x[j] - row[j];
      sumSq += diff * diff;
    }
    return { d: Math.sqrt(sumSq), label: model.yTrain[i] };
  });
  distances.sort((a, b) => a.d - b.d);

  const probs = new Array(numClasses).fill(0);
  const effK = Math.min(model.k, distances.length);
  let totalWeight = 0;
  for (let i = 0; i < effK; i++) {
    const w = 1 / (distances[i].d + 1e-4);
    probs[distances[i].label] += w;
    totalWeight += w;
  }
  if (totalWeight > 0) {
    for (let c = 0; c < numClasses; c++) probs[c] /= totalWeight;
  }
  return probs;
}

// ============================================================
// 2. Support Vector Machine with RBF Kernel (One-vs-Rest Dual Coordinate Ascent)
// ============================================================
function rbfKernel(a: number[], b: number[], gamma: number): number {
  let sumSq = 0;
  for (let j = 0; j < a.length; j++) {
    const d = a[j] - b[j];
    sumSq += d * d;
  }
  return Math.exp(-gamma * sumSq);
}

function softmax(logits: number[]): number[] {
  const maxL = Math.max(...logits);
  const exps = logits.map((v) => Math.exp(v - maxL));
  const sum = exps.reduce((a, b) => a + b, 0);
  return sum > 0 ? exps.map((v) => v / sum) : logits.map(() => 1 / logits.length);
}

function trainRBFSVM(
  X: number[][],
  y: number[],
  numClasses: number,
  c: number,
  gamma: number,
  seed: number
): SVMModelData {
  const n = X.length;
  const rng = createRng(seed + 313);

  // Precompute symmetric RBF Gram matrix K(x_i, x_j)
  const K: number[][] = Array.from({ length: n }, () => new Array(n).fill(0));
  for (let i = 0; i < n; i++) {
    K[i][i] = 1;
    for (let j = i + 1; j < n; j++) {
      const val = rbfKernel(X[i], X[j], gamma);
      K[i][j] = val;
      K[j][i] = val;
    }
  }

  const alphas: number[][] = Array.from({ length: numClasses }, () => new Array(n).fill(0));
  const biases: number[] = new Array(numClasses).fill(0);
  const maxPasses = 40;
  const indices = Array.from({ length: n }, (_, i) => i);

  // Simplified SMO-style dual updates per class
  for (let cls = 0; cls < numClasses; cls++) {
    const alpha = alphas[cls];
    const yBin = y.map((label) => (label === cls ? 1 : -1));
    const f = new Array(n).fill(0);
    let b = 0;

    for (let pass = 0; pass < maxPasses; pass++) {
      const order = shuffleWithRng(indices, rng);
      let changed = 0;

      for (const i of order) {
        const Ei = f[i] + b - yBin[i];
        const violates =
          (yBin[i] * Ei < -1e-2 && alpha[i] < c) ||
          (yBin[i] * Ei > 1e-2 && alpha[i] > 0);
        if (!violates) continue;

        const j = Math.floor(rng() * n);
        if (j === i) continue;

        const Ej = f[j] + b - yBin[j];
        const oldAi = alpha[i];
        const oldAj = alpha[j];

        let L = 0;
        let H = c;
        if (yBin[i] !== yBin[j]) {
          L = Math.max(0, oldAj - oldAi);
          H = Math.min(c, c + oldAj - oldAi);
        } else {
          L = Math.max(0, oldAi + oldAj - c);
          H = Math.min(c, oldAi + oldAj);
        }
        if (Math.abs(H - L) < 1e-5) continue;

        const eta = 2 * K[i][j] - K[i][i] - K[j][j];
        if (eta >= -1e-6) continue;

        let newAj = oldAj - (yBin[j] * (Ei - Ej)) / eta;
        newAj = Math.max(L, Math.min(H, newAj));
        if (Math.abs(newAj - oldAj) < 1e-5) continue;

        const newAi = oldAi + yBin[i] * yBin[j] * (oldAj - newAj);
        const dAi = yBin[i] * (newAi - oldAi);
        const dAj = yBin[j] * (newAj - oldAj);

        const b1 = b - Ei - dAi * K[i][i] - dAj * K[i][j];
        const b2 = b - Ej - dAi * K[i][j] - dAj * K[j][j];
        b = newAi > 0 && newAi < c ? b1 : newAj > 0 && newAj < c ? b2 : (b1 + b2) * 0.5;

        alpha[i] = newAi;
        alpha[j] = newAj;

        for (let m = 0; m < n; m++) {
          f[m] += dAi * K[i][m] + dAj * K[j][m];
        }
        changed += 1;
      }
      if (changed === 0 && pass > 8) break;
    }

    biases[cls] = b;
  }

  return {
    algorithm: 'svm',
    c,
    gamma,
    supportVectors: X,
    supportLabels: y,
    alphas,
    biases,
  };
}

function predictRBFSVMProbs(model: SVMModelData, x: number[]): number[] {
  const n = model.supportVectors.length;
  const kVals = new Array(n);
  for (let i = 0; i < n; i++) {
    kVals[i] = rbfKernel(model.supportVectors[i], x, model.gamma);
  }

  const scores = model.alphas.map((alpha, cls) => {
    let sum = model.biases[cls];
    for (let i = 0; i < n; i++) {
      const a = alpha[i];
      if (a > 1e-6) {
        const yi = model.supportLabels[i] === cls ? 1 : -1;
        sum += a * yi * kVals[i];
      }
    }
    return sum * 2.2;
  });

  return softmax(scores);
}

// ============================================================
// 3. Random Forest (Bagged CART Trees with Gini Impurity)
// ============================================================
function giniImpurity(counts: number[], total: number): number {
  if (total === 0) return 0;
  let sumSq = 0;
  for (let i = 0; i < counts.length; i++) {
    const p = counts[i] / total;
    sumSq += p * p;
  }
  return 1 - sumSq;
}

function buildTree(
  X: number[][],
  y: number[],
  indices: number[],
  numClasses: number,
  depth: number,
  maxDepth: number,
  maxFeatures: number,
  rng: () => number
): DecisionTreeNode {
  const counts = new Array(numClasses).fill(0);
  for (const idx of indices) counts[y[idx]] += 1;
  const total = indices.length;
  const probs = counts.map((cnt) => (total > 0 ? cnt / total : 0));

  const parentGini = giniImpurity(counts, total);
  if (depth >= maxDepth || total <= 3 || parentGini < 1e-6) {
    return { isLeaf: true, classProbs: probs };
  }

  const d = X[0].length;
  const candidates = shuffleWithRng(
    Array.from({ length: d }, (_, i) => i),
    rng
  ).slice(0, maxFeatures);

  let bestGain = 0;
  let bestFeature = -1;
  let bestThreshold = 0;

  for (const f of candidates) {
    const vals = indices.map((idx) => X[idx][f]).sort((a, b) => a - b);
    if (vals[vals.length - 1] - vals[0] < 1e-6) continue;

    const steps = Math.min(6, vals.length - 1);
    for (let s = 1; s <= steps; s++) {
      const threshold = vals[Math.floor((s / (steps + 1)) * vals.length)];
      const leftCounts = new Array(numClasses).fill(0);
      const rightCounts = new Array(numClasses).fill(0);
      let leftLen = 0;
      let rightLen = 0;

      for (const idx of indices) {
        if (X[idx][f] <= threshold) {
          leftCounts[y[idx]] += 1;
          leftLen += 1;
        } else {
          rightCounts[y[idx]] += 1;
          rightLen += 1;
        }
      }
      if (leftLen === 0 || rightLen === 0) continue;

      const weightedGini =
        (leftLen / total) * giniImpurity(leftCounts, leftLen) +
        (rightLen / total) * giniImpurity(rightCounts, rightLen);
      const gain = parentGini - weightedGini;
      if (gain > bestGain) {
        bestGain = gain;
        bestFeature = f;
        bestThreshold = threshold;
      }
    }
  }

  if (bestFeature === -1 || bestGain < 1e-5) {
    return { isLeaf: true, classProbs: probs };
  }

  const left: number[] = [];
  const right: number[] = [];
  for (const idx of indices) {
    if (X[idx][bestFeature] <= bestThreshold) left.push(idx);
    else right.push(idx);
  }
  if (left.length === 0 || right.length === 0) {
    return { isLeaf: true, classProbs: probs };
  }

  return {
    isLeaf: false,
    featureIndex: bestFeature,
    threshold: bestThreshold,
    left: buildTree(X, y, left, numClasses, depth + 1, maxDepth, maxFeatures, rng),
    right: buildTree(X, y, right, numClasses, depth + 1, maxDepth, maxFeatures, rng),
  };
}

function trainRandomForest(
  X: number[][],
  y: number[],
  numClasses: number,
  nTrees: number,
  maxDepth: number,
  seed: number
): RandomForestModelData {
  const n = X.length;
  const d = X[0]?.length ?? 1;
  const maxFeatures = Math.max(2, Math.round(Math.sqrt(d)));
  const rng = createRng(seed + 777);
  const trees: DecisionTreeNode[] = [];

  for (let t = 0; t < nTrees; t++) {
    const boot = Array.from({ length: n }, () => Math.floor(rng() * n));
    trees.push(buildTree(X, y, boot, numClasses, 0, maxDepth, maxFeatures, rng));
  }
  return { algorithm: 'random_forest', trees, maxDepth };
}

function predictForestProbs(
  model: RandomForestModelData,
  x: number[],
  numClasses: number
): number[] {
  const probs = new Array(numClasses).fill(0);
  if (model.trees.length === 0) return probs;

  for (const tree of model.trees) {
    let curr = tree;
    while (!curr.isLeaf) {
      const val = x[curr.featureIndex ?? 0] ?? 0;
      curr = val <= (curr.threshold ?? 0) ? curr.left! : curr.right!;
    }
    const tp = curr.classProbs ?? [];
    for (let c = 0; c < numClasses; c++) probs[c] += tp[c] ?? 0;
  }
  for (let c = 0; c < numClasses; c++) probs[c] /= model.trees.length;
  return probs;
}

// ============================================================
// Shared Inference API (identical featureSet used for train & live)
// ============================================================
export function predictWithModel(
  modelData: SerializedModelData,
  scaler: ScalerParams | null,
  classOrder: GestureClassId[],
  canonicalFeatures63: number[],
  featureSet: FeatureSetId = 'FS-A'
): PredictionOutput {
  const rawVector = buildFeatureVector(canonicalFeatures63, featureSet);
  const x = scaler ? transformSingleVector(rawVector, scaler) : rawVector;
  const numClasses = classOrder.length;
  let probs: number[];

  if (modelData.algorithm === 'dummy_baseline') {
    probs = predictDummyProbs(modelData);
  } else if (modelData.algorithm === 'knn') {
    probs = predictKNNProbs(modelData, x, numClasses);
  } else if (modelData.algorithm === 'svm') {
    probs = predictRBFSVMProbs(modelData, x);
  } else {
    probs = predictForestProbs(modelData, x, numClasses);
  }

  let bestIdx = 0;
  let bestProb = probs[0] ?? 0;
  const probMap = {} as Record<GestureClassId, number>;

  for (let c = 0; c < classOrder.length; c++) {
    const p = Math.max(0, Math.min(1, probs[c] ?? 0));
    probMap[classOrder[c]] = p;
    if (p > bestProb) {
      bestProb = p;
      bestIdx = c;
    }
  }

  return {
    predictedClass: classOrder[bestIdx],
    confidence: bestProb,
    probabilities: probMap,
  };
}

function fitModelByAlgorithm(
  algo: ModelAlgorithm,
  XTrain: number[][],
  yTrain: number[],
  numClasses: number,
  config: TrainingConfig
): SerializedModelData {
  if (algo === 'dummy_baseline') return trainDummyBaseline(yTrain, numClasses);
  if (algo === 'knn') return trainKNN(XTrain, yTrain, config.knnK);
  if (algo === 'svm') return trainRBFSVM(XTrain, yTrain, numClasses, config.svmC, config.svmGamma, config.randomSeed);
  return trainRandomForest(XTrain, yTrain, numClasses, config.rfTrees, config.rfMaxDepth, config.randomSeed);
}

function predictIndices(
  modelData: SerializedModelData,
  XTestScaled: number[][],
  numClasses: number
): { preds: number[]; maxProbs: number[]; latencyMs: number } {
  const start = performance.now();
  const preds: number[] = [];
  const maxProbs: number[] = [];

  for (const x of XTestScaled) {
    const probs =
      modelData.algorithm === 'dummy_baseline'
        ? predictDummyProbs(modelData)
        : modelData.algorithm === 'knn'
          ? predictKNNProbs(modelData, x, numClasses)
          : modelData.algorithm === 'svm'
            ? predictRBFSVMProbs(modelData, x)
            : predictForestProbs(modelData, x, numClasses);
    let bestIdx = 0;
    let bestP = probs[0] ?? 0;
    for (let c = 1; c < probs.length; c++) {
      if (probs[c] > bestP) {
        bestP = probs[c];
        bestIdx = c;
      }
    }
    preds.push(bestIdx);
    maxProbs.push(bestP);
  }

  const totalMs = performance.now() - start;
  return {
    preds,
    maxProbs,
    latencyMs: XTestScaled.length > 0 ? Number((totalMs / XTestScaled.length).toFixed(3)) : 0,
  };
}

function computeMetrics(
  yTrue: number[],
  yPred: number[],
  maxProbs: number[],
  classOrder: GestureClassId[],
  splitInfo: SplitResult,
  evalConfThreshold: number,
  latencyMs: number,
  modelSizeKb: number,
  cvFolds: GroupFoldSummary[]
): EvaluationMetrics {
  const numClasses = classOrder.length;
  const matrix: number[][] = Array.from({ length: numClasses }, () =>
    new Array(numClasses).fill(0)
  );
  const neutralIdx = classOrder.indexOf('neutral');

  let correct = 0;
  let falseAlerts = 0;
  let missedRequests = 0;
  let wrongRequests = 0;
  let rejectedCount = 0;
  let trueNeutralCount = 0;
  let trueActiveCount = 0;

  for (let i = 0; i < yTrue.length; i++) {
    const t = yTrue[i];
    const p = yPred[i];
    const rejected = maxProbs[i] < evalConfThreshold;
    matrix[t][p] += 1;

    if (t === p) correct += 1;
    if (rejected) rejectedCount += 1;

    if (neutralIdx !== -1 && t === neutralIdx) {
      trueNeutralCount += 1;
      if (p !== neutralIdx && !rejected) falseAlerts += 1;
    } else {
      trueActiveCount += 1;
      if ((neutralIdx !== -1 && p === neutralIdx) || rejected) {
        missedRequests += 1;
      } else if (p !== t) {
        wrongRequests += 1;
      }
    }
  }

  const perClass: PerClassMetrics[] = classOrder.map((classId, idx) => {
    const tp = matrix[idx][idx];
    let colSum = 0;
    let rowSum = 0;
    for (let k = 0; k < numClasses; k++) {
      colSum += matrix[k][idx];
      rowSum += matrix[idx][k];
    }
    const precision = colSum > 0 ? tp / colSum : 0;
    const recall = rowSum > 0 ? tp / rowSum : 0;
    const f1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;
    return { classId, precision, recall, f1, support: rowSum };
  });

  const active = perClass.filter((pc) => pc.support > 0);
  const denom = active.length || 1;

  let cvMeanMacroF1: number | null = null;
  let cvStdMacroF1: number | null = null;
  if (cvFolds.length > 0) {
    const vals = cvFolds.map((f) => f.macroF1);
    const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
    const variance = vals.reduce((s, v) => s + (v - mean) ** 2, 0) / vals.length;
    cvMeanMacroF1 = mean;
    cvStdMacroF1 = Math.sqrt(variance);
  }

  return {
    accuracy: yTrue.length > 0 ? correct / yTrue.length : 0,
    macroPrecision: active.reduce((s, c) => s + c.precision, 0) / denom,
    macroRecall: active.reduce((s, c) => s + c.recall, 0) / denom,
    macroF1: active.reduce((s, c) => s + c.f1, 0) / denom,
    falseAlerts,
    falseAlertRate: trueNeutralCount > 0 ? falseAlerts / trueNeutralCount : 0,
    missedRequests,
    missedRequestRate: trueActiveCount > 0 ? missedRequests / trueActiveCount : 0,
    wrongRequests,
    rejectedCount,
    totalTestSamples: yTrue.length,
    confusionMatrix: matrix,
    classOrder,
    perClass,
    trainCount: splitInfo.trainSamples.length,
    testCount: splitInfo.testSamples.length,
    splitUsed: splitInfo.splitUsed,
    splitWarning: splitInfo.warning,
    trainGroups: splitInfo.trainGroups,
    testGroups: splitInfo.testGroups,
    cvMeanMacroF1,
    cvStdMacroF1,
    cvFolds,
    predictionLatencyMs: latencyMs,
    modelSizeKb,
  };
}

function estimateSizeKb(obj: unknown): number {
  try {
    return Number((JSON.stringify(obj).length / 1024).toFixed(1));
  } catch {
    return 0;
  }
}

export function trainAndCompareModels(
  samples: DatasetSample[],
  config: TrainingConfig,
  onProgress?: (message: string) => void
): {
  results: TrainedModelResult[];
  bestAlgorithm: ModelAlgorithm;
  featureSetComparison: FeatureSetComparisonRow[];
} {
  const validSamples = samples.filter(
    (s) => s.features?.length === 63 && s.features.every((v) => Number.isFinite(v))
  );
  const presentClasses = GESTURE_CLASS_ORDER.filter((cls) =>
    validSamples.some((s) => s.label === cls)
  );
  if (presentClasses.length < 2) {
    throw new Error('At least 2 valid gesture classes are required before training.');
  }
  if (validSamples.length < 10) {
    throw new Error('Collect at least 10 valid samples before training.');
  }

  const labelToIndex = new Map<GestureClassId, number>();
  presentClasses.forEach((cls, idx) => labelToIndex.set(cls, idx));

  const splitInfo = splitDataset(
    validSamples,
    config.splitStrategy,
    config.testRatio,
    config.randomSeed
  );
  if (splitInfo.trainSamples.length === 0 || splitInfo.testSamples.length === 0) {
    throw new Error('Train/test split produced an empty partition.');
  }

  const yTrain = splitInfo.trainSamples.map((s) => labelToIndex.get(s.label)!);
  const yTest = splitInfo.testSamples.map((s) => labelToIndex.get(s.label)!);

  onProgress?.(`Comparing feature sets FS-A, FS-B, FS-C on ${splitInfo.splitUsed} split...`);
  const allSets: FeatureSetId[] = ['FS-A', 'FS-B', 'FS-C'];
  const featureSetComparison: FeatureSetComparisonRow[] = [];

  let selectedResults: TrainedModelResult[] = [];
  let selectedBest: ModelAlgorithm = 'random_forest';

  const folds = config.useGroupKFold
    ? makeGroupKFolds(validSamples, splitInfo.splitUsed, config.kFolds)
    : [];

  for (const fs of allSets) {
    const XTrainRaw = splitInfo.trainSamples.map((s) => buildFeatureVector(s.features, fs));
    const XTestRaw = splitInfo.testSamples.map((s) => buildFeatureVector(s.features, fs));

    // Fit StandardScaler strictly on training data ONLY
    const scaler = fitStandardScaler(XTrainRaw);
    const XTrain = transformWithScaler(XTrainRaw, scaler);
    const XTest = transformWithScaler(XTestRaw, scaler);

    const algosToRun: ModelAlgorithm[] =
      fs === config.featureSet
        ? ['dummy_baseline', 'knn', 'svm', 'random_forest']
        : ['knn', 'svm', 'random_forest'];

    const fsResults: TrainedModelResult[] = [];

    for (const algo of algosToRun) {
      if (fs === config.featureSet) {
        onProgress?.(`Training ${ALGORITHM_LABELS[algo]} on ${fs} (${getFeatureDimension(fs)}-D)...`);
      }

      const useScaler = algo !== 'dummy_baseline';
      const tStart = performance.now();
      const modelData = fitModelByAlgorithm(
        algo,
        useScaler ? XTrain : XTrainRaw,
        yTrain,
        presentClasses.length,
        config
      );
      const durationMs = Math.round(performance.now() - tStart);

      const { preds, maxProbs, latencyMs } = predictIndices(
        modelData,
        useScaler ? XTest : XTestRaw,
        presentClasses.length
      );

      // Run GroupKFold CV for real classifiers on selected feature set
      const cvFolds: GroupFoldSummary[] = [];
      if (fs === config.featureSet && algo !== 'dummy_baseline' && folds.length >= 2) {
        folds.forEach((fold, fIdx) => {
          if (fold.train.length === 0 || fold.test.length === 0) return;
          const fxTrRaw = fold.train.map((s) => buildFeatureVector(s.features, fs));
          const fyTr = fold.train.map((s) => labelToIndex.get(s.label)!);
          const fxTeRaw = fold.test.map((s) => buildFeatureVector(s.features, fs));
          const fyTe = fold.test.map((s) => labelToIndex.get(s.label)!);

          const foldScaler = fitStandardScaler(fxTrRaw);
          const fxTr = transformWithScaler(fxTrRaw, foldScaler);
          const fxTe = transformWithScaler(fxTeRaw, foldScaler);

          const fm = fitModelByAlgorithm(algo, fxTr, fyTr, presentClasses.length, config);
          const fp = predictIndices(fm, fxTe, presentClasses.length);
          let corr = 0;
          const cm: number[][] = Array.from({ length: presentClasses.length }, () =>
            new Array(presentClasses.length).fill(0)
          );
          for (let i = 0; i < fyTe.length; i++) {
            cm[fyTe[i]][fp.preds[i]] += 1;
            if (fyTe[i] === fp.preds[i]) corr += 1;
          }
          let f1Sum = 0;
          let activeCls = 0;
          for (let c = 0; c < presentClasses.length; c++) {
            const tp = cm[c][c];
            let rs = 0;
            let cs = 0;
            for (let k = 0; k < presentClasses.length; k++) {
              rs += cm[c][k];
              cs += cm[k][c];
            }
            if (rs > 0) {
              activeCls += 1;
              const p = cs > 0 ? tp / cs : 0;
              const r = tp / rs;
              f1Sum += p + r > 0 ? (2 * p * r) / (p + r) : 0;
            }
          }
          cvFolds.push({
            fold: fIdx + 1,
            testGroups: fold.testGroups,
            accuracy: corr / fyTe.length,
            macroF1: activeCls > 0 ? f1Sum / activeCls : 0,
          });
        });
      }

      const sizeKb = estimateSizeKb({ modelData, scaler: useScaler ? scaler : null });
      const metrics = computeMetrics(
        yTest,
        preds,
        maxProbs,
        presentClasses,
        splitInfo,
        algo === 'dummy_baseline' ? 0 : config.confidenceThresholdForEval,
        latencyMs,
        sizeKb,
        cvFolds
      );

      const hyperparams: Record<string, number | string> =
        algo === 'dummy_baseline'
          ? { strategy: 'most_frequent' }
          : algo === 'knn'
            ? { k: config.knnK, weighting: 'distance' }
            : algo === 'svm'
              ? { kernel: 'rbf', C: config.svmC, gamma: config.svmGamma }
              : { trees: config.rfTrees, maxDepth: config.rfMaxDepth };

      fsResults.push({
        algorithm: algo,
        name: ALGORITHM_LABELS[algo],
        featureSet: fs,
        featureDim: getFeatureDimension(fs),
        trainedAt: new Date().toISOString(),
        trainingDurationMs: durationMs,
        classOrder: presentClasses,
        scaler: useScaler ? scaler : null,
        modelData,
        metrics,
        hyperparameters: hyperparams,
      });
    }

    const nonDummy = fsResults.filter((r) => r.algorithm !== 'dummy_baseline');
    const ranked = [...nonDummy].sort((a, b) => {
      if (Math.abs(b.metrics.macroF1 - a.metrics.macroF1) > 1e-4) {
        return b.metrics.macroF1 - a.metrics.macroF1;
      }
      if (a.metrics.falseAlertRate !== b.metrics.falseAlertRate) {
        return a.metrics.falseAlertRate - b.metrics.falseAlertRate;
      }
      return b.metrics.accuracy - a.metrics.accuracy;
    });

    const winner = ranked[0];
    featureSetComparison.push({
      featureSet: fs,
      featureDim: getFeatureDimension(fs),
      bestAlgorithm: winner.algorithm,
      accuracy: winner.metrics.accuracy,
      macroF1: winner.metrics.macroF1,
      falseAlertRate: winner.metrics.falseAlertRate,
      missedRequestRate: winner.metrics.missedRequestRate,
      avgLatencyMs: winner.metrics.predictionLatencyMs,
    });

    if (fs === config.featureSet) {
      selectedResults = fsResults;
      selectedBest = winner.algorithm;
    }
  }

  onProgress?.(`Complete. Best on ${config.featureSet}: ${ALGORITHM_LABELS[selectedBest]}.`);
  return { results: selectedResults, bestAlgorithm: selectedBest, featureSetComparison };
}
