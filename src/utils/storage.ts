import {
  AppSettings,
  DatasetSample,
  GestureClassConfig,
  GestureClassId,
  LiveTrialRecord,
  PatientRequest,
  TrainingRunArtifact,
} from '../types/caregesture';
import { DEFAULT_GESTURE_CLASSES, DEFAULT_SETTINGS, GESTURE_CLASS_ORDER } from '../data/defaults';

const STORAGE_KEYS = {
  dataset: 'caregesture_dataset_v2',
  trainingRun: 'caregesture_training_run_v2',
  activeAlgorithm: 'caregesture_active_algo_v2',
  requests: 'caregesture_requests_v2',
  gestures: 'caregesture_gestures_v2',
  settings: 'caregesture_settings_v2',
  trials: 'caregesture_live_trials_v2',
};

function safeRead<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWrite<T>(key: string, value: T): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export const storage = {
  loadDataset: (): DatasetSample[] => safeRead<DatasetSample[]>(STORAGE_KEYS.dataset, []),
  saveDataset: (data: DatasetSample[]) => safeWrite(STORAGE_KEYS.dataset, data),

  loadTrainingRun: (): TrainingRunArtifact | null =>
    safeRead<TrainingRunArtifact | null>(STORAGE_KEYS.trainingRun, null),
  saveTrainingRun: (run: TrainingRunArtifact | null) =>
    safeWrite(STORAGE_KEYS.trainingRun, run),

  loadActiveAlgorithm: (): string | null =>
    safeRead<string | null>(STORAGE_KEYS.activeAlgorithm, null),
  saveActiveAlgorithm: (algo: string | null) =>
    safeWrite(STORAGE_KEYS.activeAlgorithm, algo),

  loadRequests: (): PatientRequest[] =>
    safeRead<PatientRequest[]>(STORAGE_KEYS.requests, []),
  saveRequests: (requests: PatientRequest[]) => safeWrite(STORAGE_KEYS.requests, requests),

  loadGestures: (): GestureClassConfig[] =>
    safeRead<GestureClassConfig[]>(STORAGE_KEYS.gestures, DEFAULT_GESTURE_CLASSES),
  saveGestures: (gestures: GestureClassConfig[]) =>
    safeWrite(STORAGE_KEYS.gestures, gestures),

  loadSettings: (): AppSettings => {
    const saved = safeRead<Partial<AppSettings>>(STORAGE_KEYS.settings, {});
    return { ...DEFAULT_SETTINGS, ...saved };
  },
  saveSettings: (settings: AppSettings) => safeWrite(STORAGE_KEYS.settings, settings),

  loadTrials: (): LiveTrialRecord[] => safeRead<LiveTrialRecord[]>(STORAGE_KEYS.trials, []),
  saveTrials: (trials: LiveTrialRecord[]) => safeWrite(STORAGE_KEYS.trials, trials),

  clearAll: () => {
    Object.values(STORAGE_KEYS).forEach((k) => localStorage.removeItem(k));
  },
};

export function triggerDownload(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Exports dataset samples to the exact Phase 2 canonical CSV schema.
 */
export function exportDatasetToCSV(samples: DatasetSample[]): string {
  const featureHeaders: string[] = [];
  for (let i = 0; i < 21; i++) {
    featureHeaders.push(`lm_${i}_x`, `lm_${i}_y`, `lm_${i}_z`);
  }
  const header = [
    'id',
    'label',
    'participant_id',
    'session_id',
    'camera_angle',
    'lighting_condition',
    'distance',
    'hand_used',
    'background_condition',
    'frame_index',
    'quality_flags',
    'timestamp',
    'origin',
    ...featureHeaders,
  ].join(',');

  const rows = samples.map((s) =>
    [
      s.id,
      s.label,
      s.participantId,
      s.sessionId,
      s.cameraAngle,
      s.lightingCondition,
      s.distance ?? 'medium',
      s.handUsed ?? 'right',
      s.backgroundCondition ?? 'plain',
      s.frameIndex ?? 0,
      (s.qualityFlags ?? ['ok']).join(';'),
      s.timestamp,
      s.origin,
      ...s.features.map((v) => v.toFixed(6)),
    ].join(',')
  );

  return [header, ...rows].join('\n');
}

export function parseDatasetCSV(csvText: string): {
  samples: DatasetSample[];
  errors: string[];
} {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length < 2) {
    return { samples: [], errors: ['CSV file is empty or missing data rows.'] };
  }

  const headers = lines[0].split(',').map((h) => h.trim().toLowerCase());
  const col = (name: string) => headers.indexOf(name);

  const labelIdx = col('label');
  const featureIndices: number[] = [];
  for (let i = 0; i < 21; i++) {
    const ix = col(`lm_${i}_x`);
    const iy = col(`lm_${i}_y`);
    const iz = col(`lm_${i}_z`);
    if (ix !== -1 && iy !== -1 && iz !== -1) {
      featureIndices.push(ix, iy, iz);
    }
  }

  if (labelIdx === -1 || featureIndices.length !== 63) {
    return {
      samples: [],
      errors: ['CSV must include "label" and all 63 landmark columns (lm_0_x through lm_20_z).'],
    };
  }

  const validLabels = new Set<string>(GESTURE_CLASS_ORDER);
  const samples: DatasetSample[] = [];
  const errors: string[] = [];

  for (let r = 1; r < lines.length; r++) {
    const cols = lines[r].split(',').map((c) => c.trim());
    const rawLabel = (cols[labelIdx] ?? '').toLowerCase() as GestureClassId;
    if (!validLabels.has(rawLabel)) {
      errors.push(`Row ${r + 1}: unknown label "${rawLabel}" skipped.`);
      continue;
    }

    const features = featureIndices.map((idx) => Number(cols[idx]));
    if (features.some((v) => !Number.isFinite(v))) {
      errors.push(`Row ${r + 1}: invalid numeric landmark skipped.`);
      continue;
    }

    const rawAngle = cols[col('camera_angle')] ?? 'front';
    const rawLight = cols[col('lighting_condition')] ?? 'normal';
    const rawDist = cols[col('distance')] ?? 'medium';
    const rawHand = cols[col('hand_used')] ?? 'right';
    const rawBg = cols[col('background_condition')] ?? 'plain';
    const rawFlags = cols[col('quality_flags')] ?? 'ok';

    samples.push({
      id: `csv_${Date.now()}_${r}_${Math.random().toString(36).slice(2, 6)}`,
      label: rawLabel,
      participantId: cols[col('participant_id')] || 'P01',
      sessionId: cols[col('session_id')] || 'S01',
      cameraAngle: (['front', 'left', 'right', 'elevated'].includes(rawAngle)
        ? rawAngle
        : 'front') as DatasetSample['cameraAngle'],
      lightingCondition: (['bright', 'normal', 'dim'].includes(rawLight)
        ? rawLight
        : 'normal') as DatasetSample['lightingCondition'],
      distance: (['near', 'medium', 'far'].includes(rawDist)
        ? rawDist
        : 'medium') as DatasetSample['distance'],
      handUsed: rawHand === 'left' ? 'left' : 'right',
      backgroundCondition: (['plain', 'cluttered', 'varied'].includes(rawBg)
        ? rawBg
        : 'plain') as DatasetSample['backgroundCondition'],
      frameIndex: Number(cols[col('frame_index')]) || r,
      qualityFlags: rawFlags ? rawFlags.split(';').filter(Boolean) : ['ok'],
      timestamp: cols[col('timestamp')] || new Date().toISOString(),
      features,
      origin: cols[col('origin')] === 'demo_synthetic' ? 'demo_synthetic' : 'csv',
    });
  }

  return { samples, errors };
}

export function exportRequestsToCSV(requests: PatientRequest[]): string {
  const header = [
    'id',
    'created_at',
    'request_type',
    'source',
    'confidence',
    'status',
    'acknowledged_at',
    'session_label',
  ].join(',');

  const rows = requests.map((r) =>
    [
      r.id,
      r.timestamp,
      r.gestureId,
      r.source,
      r.confidence !== null ? r.confidence.toFixed(3) : '',
      r.status,
      r.acknowledgedAt ?? '',
      `"${(r.sessionLabel || '').replace(/"/g, '""')}"`,
    ].join(',')
  );

  return [header, ...rows].join('\n');
}

export function exportEvaluationToCSV(run: TrainingRunArtifact): string {
  const header = [
    'algorithm',
    'feature_set',
    'feature_dim',
    'split_used',
    'train_count',
    'test_count',
    'accuracy',
    'macro_precision',
    'macro_recall',
    'macro_f1',
    'cv_mean_macro_f1',
    'cv_std_macro_f1',
    'false_alerts',
    'false_alert_rate',
    'missed_requests',
    'missed_request_rate',
    'wrong_requests',
    'rejected_count',
    'latency_ms_per_sample',
    'model_size_kb',
    'contains_synthetic_data',
  ].join(',');

  const rows = run.results.map((r) =>
    [
      r.algorithm,
      r.featureSet,
      r.featureDim,
      r.metrics.splitUsed,
      r.metrics.trainCount,
      r.metrics.testCount,
      r.metrics.accuracy.toFixed(4),
      r.metrics.macroPrecision.toFixed(4),
      r.metrics.macroRecall.toFixed(4),
      r.metrics.macroF1.toFixed(4),
      r.metrics.cvMeanMacroF1 !== null ? r.metrics.cvMeanMacroF1.toFixed(4) : '',
      r.metrics.cvStdMacroF1 !== null ? r.metrics.cvStdMacroF1.toFixed(4) : '',
      r.metrics.falseAlerts,
      r.metrics.falseAlertRate.toFixed(4),
      r.metrics.missedRequests,
      r.metrics.missedRequestRate.toFixed(4),
      r.metrics.wrongRequests,
      r.metrics.rejectedCount,
      r.metrics.predictionLatencyMs.toFixed(3),
      r.metrics.modelSizeKb.toFixed(1),
      run.containsSyntheticData ? 'true' : 'false',
    ].join(',')
  );

  return [header, ...rows].join('\n');
}

export function speakMessage(text: string, rate = 0.95, voiceName = ''): boolean {
  if (typeof window === 'undefined' || !('speechSynthesis' in window) || !text.trim()) {
    return false;
  }
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = rate;
    utterance.pitch = 1;
    if (voiceName) {
      const voices = window.speechSynthesis.getVoices();
      const match = voices.find((v) => v.name === voiceName);
      if (match) utterance.voice = match;
    }
    window.speechSynthesis.speak(utterance);
    return true;
  } catch {
    return false;
  }
}

export function playGentleChime(urgent = false): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const freqs = urgent ? [587.33, 493.88, 587.33] : [523.25, 659.25];
    freqs.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.14);
      gain.gain.setValueAtTime(0.001, now + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.08, now + idx * 0.14 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.14 + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.14);
      osc.stop(now + idx * 0.14 + 0.36);
    });
  } catch {
    // Never interrupt request creation if audio playback fails
  }
}

export function formatTimeAgo(isoString: string): string {
  const diffSec = Math.floor((Date.now() - new Date(isoString).getTime()) / 1000);
  if (diffSec < 10) return 'Just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return new Date(isoString).toLocaleDateString();
}
