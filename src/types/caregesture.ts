export type GestureClassId =
  | 'assistance'
  | 'water'
  | 'food'
  | 'comfort'
  | 'discomfort'
  | 'neutral';

export type FeatureSetId = 'FS-A' | 'FS-B' | 'FS-C';

export type ModelAlgorithm = 'dummy_baseline' | 'knn' | 'svm' | 'random_forest';

export type SplitStrategy = 'participant' | 'session' | 'stratified';

export type RequestSource = 'gesture' | 'manual';

export type RequestStatus = 'pending' | 'acknowledged';

export type AppPage =
  | 'overview'
  | 'live'
  | 'dataset'
  | 'training'
  | 'evaluation'
  | 'caregiver'
  | 'history'
  | 'settings';

export interface HandLandmark {
  x: number;
  y: number;
  z: number;
}

export interface GestureClassConfig {
  id: GestureClassId;
  label: string;
  caregiverMessage: string;
  gestureHint: string;
  color: string;
  enabled: boolean;
  isNeutral?: boolean;
  speechPhrase: string;
}

export type HandUsed = 'right' | 'left';
export type CameraDistance = 'near' | 'medium' | 'far';
export type BackgroundCondition = 'plain' | 'cluttered' | 'varied';

export interface DatasetSample {
  id: string;
  label: GestureClassId;
  participantId: string;
  sessionId: string;
  cameraAngle: 'front' | 'left' | 'right' | 'elevated';
  lightingCondition: 'bright' | 'normal' | 'dim';
  distance: CameraDistance;
  handUsed: HandUsed;
  backgroundCondition: BackgroundCondition;
  frameIndex: number;
  timestamp: string;
  rawLandmarks?: HandLandmark[]; // optional transient/import reference for FS recomputation
  features: number[]; // canonical FS-A 63-D wrist-origin, wrist-to-MCP(9) scaled, left-hand mirrored coords
  qualityFlags: string[]; // e.g. ['ok'], ['low_light'], ['degenerate_scale']
  origin: 'webcam' | 'csv' | 'demo_synthetic';
}

export interface DatasetQualityReport {
  totalSamples: number;
  missingOrInvalidValues: number;
  duplicateVectors: number;
  degenerateScaleSamples: number;
  lowLightFlaggedSamples: number;
  syntheticSamples: number;
  distinctParticipants: number;
  distinctSessions: number;
  classesPresent: number;
  minClassCount: number;
  maxClassCount: number;
  imbalanceRatio: number;
  readyForGroupSplit: boolean;
  readyForSessionSplit: boolean;
  warnings: string[];
}

export interface ScalerParams {
  mean: number[];
  std: number[];
}

export interface TrainingConfig {
  featureSet: FeatureSetId;
  splitStrategy: SplitStrategy;
  testRatio: number; // 0.15 to 0.4
  useGroupKFold: boolean;
  kFolds: number;
  confidenceThresholdForEval: number;
  knnK: number;
  svmC: number;
  svmGamma: number;
  rfTrees: number;
  rfMaxDepth: number;
  randomSeed: number;
}

export interface PerClassMetrics {
  classId: GestureClassId;
  precision: number;
  recall: number;
  f1: number;
  support: number;
}

export interface GroupFoldSummary {
  fold: number;
  testGroups: string[];
  accuracy: number;
  macroF1: number;
}

export interface EvaluationMetrics {
  accuracy: number;
  macroPrecision: number;
  macroRecall: number;
  macroF1: number;
  falseAlerts: number; // neutral true label predicted as non-neutral request
  falseAlertRate: number; // falseAlerts / neutral true count
  missedRequests: number; // non-neutral true label predicted as neutral or rejected
  missedRequestRate: number; // missedRequests / non-neutral true count
  wrongRequests: number; // non-neutral true label predicted as a DIFFERENT non-neutral class
  rejectedCount: number; // predictions below eval confidence threshold
  totalTestSamples: number;
  confusionMatrix: number[][]; // rows = true, cols = predicted
  classOrder: GestureClassId[];
  perClass: PerClassMetrics[];
  trainCount: number;
  testCount: number;
  splitUsed: SplitStrategy;
  splitWarning: string | null;
  trainGroups: string[];
  testGroups: string[];
  cvMeanMacroF1: number | null;
  cvStdMacroF1: number | null;
  cvFolds: GroupFoldSummary[];
  predictionLatencyMs: number; // mean ms per single inference
  modelSizeKb: number; // serialized size estimate in KB
}

export interface DummyModelData {
  algorithm: 'dummy_baseline';
  majorityClassIndex: number;
  classDistribution: number[];
}

export interface KNNModelData {
  algorithm: 'knn';
  k: number;
  XTrain: number[][];
  yTrain: number[];
}

export interface SVMModelData {
  algorithm: 'svm';
  c: number;
  gamma: number;
  supportVectors: number[][];
  supportLabels: number[];
  alphas: number[][]; // One-vs-Rest dual coefficients (class x nSamples)
  biases: number[];
}

export interface DecisionTreeNode {
  isLeaf: boolean;
  classProbs?: number[];
  featureIndex?: number;
  threshold?: number;
  left?: DecisionTreeNode;
  right?: DecisionTreeNode;
}

export interface RandomForestModelData {
  algorithm: 'random_forest';
  trees: DecisionTreeNode[];
  maxDepth: number;
}

export type SerializedModelData =
  | DummyModelData
  | KNNModelData
  | SVMModelData
  | RandomForestModelData;

export interface TrainedModelResult {
  algorithm: ModelAlgorithm;
  name: string;
  featureSet: FeatureSetId;
  featureDim: number;
  trainedAt: string;
  trainingDurationMs: number;
  classOrder: GestureClassId[];
  scaler: ScalerParams | null;
  modelData: SerializedModelData;
  metrics: EvaluationMetrics;
  hyperparameters: Record<string, number | string>;
}

export interface FeatureSetComparisonRow {
  featureSet: FeatureSetId;
  featureDim: number;
  bestAlgorithm: ModelAlgorithm;
  accuracy: number;
  macroF1: number;
  falseAlertRate: number;
  missedRequestRate: number;
  avgLatencyMs: number;
}

export interface TrainingRunArtifact {
  id: string;
  createdAt: string;
  datasetSize: number;
  containsSyntheticData: boolean;
  config: TrainingConfig;
  results: TrainedModelResult[];
  bestAlgorithm: ModelAlgorithm;
  featureSetComparison: FeatureSetComparisonRow[];
}

export interface PatientRequest {
  id: string;
  gestureId: GestureClassId;
  label: string;
  message: string;
  source: RequestSource;
  status: RequestStatus;
  confidence: number | null;
  timestamp: string;
  acknowledgedAt: string | null;
  sessionLabel: string;
}

export interface LiveTrialRecord {
  id: string;
  timestamp: string;
  intendedGesture: GestureClassId | 'neutral' | 'no_hand';
  outcome: 'correct' | 'missed' | 'false_alert' | 'wrong_request' | 'duplicate';
  triggeredGesture: GestureClassId | null;
  latencyMs: number | null; // ms from gesture hold start to displayed request
  notes?: string;
}

export interface AppSettings {
  confidenceThreshold: number; // 0.40 - 0.98
  stabilityWindowMs: number; // ~1000ms default hypothesis, configurable
  stabilityFrames: number; // 3 - 30 consecutive frames
  cooldownSeconds: number; // 3 - 30 seconds
  requireReleaseBetweenRepeats: boolean; // Neutral or No-Hand required before same gesture repeats
  suppressDuplicateWhilePending: boolean; // Do not duplicate same gesture while pending
  minBrightnessThreshold: number; // 20 - 110 (0-255 luminance)
  sessionLabel: string; // Non-identifiable session label e.g. Session-A
  speechEnabled: boolean;
  speechRate: number;
  speechVoiceName: string;
  chimeEnabled: boolean;
  mirrorCamera: boolean;
}

export interface PredictionOutput {
  predictedClass: GestureClassId;
  confidence: number;
  probabilities: Record<GestureClassId, number>;
}
