import {
  AppSettings,
  FeatureSetId,
  GestureClassConfig,
  GestureClassId,
  TrainingConfig,
} from '../types/caregesture';

export const GESTURE_CLASS_ORDER: GestureClassId[] = [
  'assistance',
  'water',
  'food',
  'comfort',
  'discomfort',
  'neutral',
];

export const DEFAULT_GESTURE_CLASSES: GestureClassConfig[] = [
  {
    id: 'assistance',
    label: 'Assistance',
    caregiverMessage: 'Patient needs general assistance',
    gestureHint: 'Open palm raised upright, five fingers extended clearly',
    color: '#1D6FA5',
    enabled: true,
    speechPhrase: 'Patient needs assistance.',
  },
  {
    id: 'water',
    label: 'Water',
    caregiverMessage: 'Patient would like a drink of water',
    gestureHint: 'Thumb and pinky extended clearly',
    color: '#0D7A75',
    enabled: true,
    speechPhrase: 'Patient is requesting water.',
  },
  {
    id: 'food',
    label: 'Food',
    caregiverMessage: 'Patient is requesting food or meal support',
    gestureHint: 'Pinch fingertips gently facing upward',
    color: '#2E7D32',
    enabled: true,
    speechPhrase: 'Patient is requesting food.',
  },
  {
    id: 'comfort',
    label: 'Comfort',
    caregiverMessage: 'Patient needs positioning, blanket, or comfort adjustment',
    gestureHint: 'Two fingers extended (index and middle) in a relaxed V sign',
    color: '#4F6D7A',
    enabled: true,
    speechPhrase: 'Patient needs comfort adjustment.',
  },
  {
    id: 'discomfort',
    label: 'Discomfort',
    caregiverMessage: 'Patient is experiencing physical discomfort',
    gestureHint: 'Closed fist held steady in front of camera',
    color: '#B91C1C',
    enabled: true,
    speechPhrase: 'Attention. Patient indicates discomfort.',
  },
  {
    id: 'neutral',
    label: 'Neutral',
    caregiverMessage: 'No active request',
    gestureHint: 'Visible resting hand not requesting anything (distinct from No Hand)',
    color: '#64748B',
    enabled: true,
    isNeutral: true,
    speechPhrase: '',
  },
];

export const DEFAULT_SETTINGS: AppSettings = {
  confidenceThreshold: 0.72,
  stabilityWindowMs: 1000,
  stabilityFrames: 10,
  cooldownSeconds: 8,
  requireReleaseBetweenRepeats: true,
  suppressDuplicateWhilePending: true,
  minBrightnessThreshold: 55,
  sessionLabel: 'Session-01',
  speechEnabled: true,
  speechRate: 0.95,
  speechVoiceName: '',
  chimeEnabled: true,
  mirrorCamera: true,
};

export const DEFAULT_TRAINING_CONFIG: TrainingConfig = {
  featureSet: 'FS-C',
  splitStrategy: 'participant',
  testRatio: 0.25,
  useGroupKFold: true,
  kFolds: 4,
  confidenceThresholdForEval: 0.65,
  knnK: 5,
  svmC: 1.5,
  svmGamma: 0.04,
  rfTrees: 40,
  rfMaxDepth: 8,
  randomSeed: 42,
};

export const ALGORITHM_LABELS: Record<string, string> = {
  dummy_baseline: 'Dummy Majority Baseline',
  knn: 'K-Nearest Neighbours (KNN)',
  svm: 'Support Vector Machine (RBF SVM)',
  random_forest: 'Random Forest',
};

export const FEATURE_SET_INFO: Record<
  FeatureSetId,
  { name: string; dims: number; description: string }
> = {
  'FS-A': {
    name: 'FS-A (Normalized x, y, z)',
    dims: 63,
    description: 'Wrist-origin translated, wrist-to-MCP(9) scaled 3D coordinates (21 × 3).',
  },
  'FS-B': {
    name: 'FS-B (Normalized x, y)',
    dims: 42,
    description: '2D planar wrist-origin coordinates dropping depth noise (21 × 2).',
  },
  'FS-C': {
    name: 'FS-C (FS-A + Geometric)',
    dims: 77,
    description: 'FS-A (63) plus 5 fingertip-to-wrist distances, 4 inter-tip distances, and 5 finger-flexion angles.',
  },
};
