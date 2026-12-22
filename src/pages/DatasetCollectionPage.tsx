import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  Download,
  FlaskConical,
  Trash2,
  Upload,
  AlertCircle,
  CheckCircle2,
  ShieldCheck,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AppSettings,
  BackgroundCondition,
  CameraDistance,
  DatasetSample,
  GestureClassConfig,
  GestureClassId,
  HandLandmark,
  HandUsed,
} from '../types/caregesture';
import { getHandLandmarker } from '../ml/mediapipe';
import {
  drawHandSkeleton,
  measureFrameBrightness,
  normalizeLandmarksCanonical,
} from '../ml/landmarks';
import { analyzeDatasetQuality } from '../ml/algorithms';
import { exportDatasetToCSV, parseDatasetCSV, triggerDownload } from '../utils/storage';
import { generateDemonstrationDataset } from '../utils/syntheticPose';

interface DatasetCollectionPageProps {
  dataset: DatasetSample[];
  gestures: GestureClassConfig[];
  settings: AppSettings;
  onAddSamples: (newSamples: DatasetSample[]) => void;
  onReplaceDataset: (nextDataset: DatasetSample[]) => void;
  onClearDataset: () => void;
}

export function DatasetCollectionPage({
  dataset,
  gestures,
  settings,
  onAddSamples,
  onReplaceDataset,
  onClearDataset,
}: DatasetCollectionPageProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const overlayRef = useRef<HTMLCanvasElement | null>(null);
  const brightnessCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastVideoTimeRef = useRef<number>(-1);
  const latestLandmarksRef = useRef<HandLandmark[] | null>(null);
  const latestHandedRef = useRef<HandUsed>('right');
  const latestBrightnessRef = useRef<number>(128);

  const [cameraActive, setCameraActive] = useState(false);
  const [loadingCam, setLoadingCam] = useState(false);
  const [handDetected, setHandDetected] = useState(false);
  const [selectedClass, setSelectedClass] = useState<GestureClassId>('assistance');
  const [participantId, setParticipantId] = useState('P01');
  const [sessionId, setSessionId] = useState('S01');
  const [cameraAngle, setCameraAngle] = useState<DatasetSample['cameraAngle']>('front');
  const [lightingCondition, setLightingCondition] =
    useState<DatasetSample['lightingCondition']>('normal');
  const [distance, setDistance] = useState<CameraDistance>('medium');
  const [handUsed, setHandUsed] = useState<HandUsed>('right');
  const [backgroundCondition, setBackgroundCondition] =
    useState<BackgroundCondition>('plain');
  const [targetPerClass, setTargetPerClass] = useState(20);
  const [bursting, setBursting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const quality = useMemo(() => analyzeDatasetQuality(dataset), [dataset]);

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) videoRef.current.srcObject = null;
    latestLandmarksRef.current = null;
    setCameraActive(false);
    setHandDetected(false);
  }, []);

  useEffect(() => () => stopCamera(), [stopCamera]);

  const startCamera = async () => {
    setStatusMessage(null);
    setLoadingCam(true);
    try {
      const [landmarker, stream] = await Promise.all([
        getHandLandmarker(),
        navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' },
          audio: false,
        }),
      ]);
      streamRef.current = stream;
      const vid = videoRef.current;
      if (!vid) {
        stream.getTracks().forEach((t) => t.stop());
        setLoadingCam(false);
        return;
      }
      vid.srcObject = stream;
      await vid.play();
      setCameraActive(true);
      setLoadingCam(false);
      if (!brightnessCanvasRef.current) {
        brightnessCanvasRef.current = document.createElement('canvas');
      }

      const loop = () => {
        const video = videoRef.current;
        const canvas = overlayRef.current;
        if (!video || !canvas || !streamRef.current) return;
        if (video.readyState >= 2) {
          if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
            canvas.width = video.videoWidth;
            canvas.height = video.videoHeight;
          }
          if (brightnessCanvasRef.current) {
            latestBrightnessRef.current = measureFrameBrightness(video, brightnessCanvasRef.current);
          }
          if (video.currentTime !== lastVideoTimeRef.current) {
            lastVideoTimeRef.current = video.currentTime;
            const ctx = canvas.getContext('2d');
            if (ctx) {
              ctx.clearRect(0, 0, canvas.width, canvas.height);
              const results = landmarker.detectForVideo(video, performance.now());
              if (results.landmarks && results.landmarks.length > 0) {
                const hand = results.landmarks[0];
                const rawH = results.handedness?.[0]?.[0]?.categoryName?.toLowerCase();
                latestHandedRef.current = rawH === 'left' ? 'left' : 'right';
                latestLandmarksRef.current = hand;
                setHandDetected(true);
                drawHandSkeleton(ctx, hand, canvas.width, canvas.height, { mirror: true });
              } else {
                latestLandmarksRef.current = null;
                setHandDetected(false);
              }
            }
          }
        }
        rafRef.current = requestAnimationFrame(loop);
      };
      rafRef.current = requestAnimationFrame(loop);
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to access webcam.',
      });
      setLoadingCam(false);
      stopCamera();
    }
  };

  const buildSample = (lm: HandLandmark[], frameIndex: number): DatasetSample => {
    const norm = normalizeLandmarksCanonical(lm, handUsed);
    const flags: string[] = [];
    if (norm.degenerateScale) flags.push('degenerate_scale');
    if (latestBrightnessRef.current < settings.minBrightnessThreshold || lightingCondition === 'dim') {
      flags.push('low_light');
    }
    if (flags.length === 0) flags.push('ok');

    return {
      id: `cam_${Date.now()}_${frameIndex}_${Math.random().toString(36).slice(2, 5)}`,
      label: selectedClass,
      participantId: participantId.trim() || 'P01',
      sessionId: sessionId.trim() || 'S01',
      cameraAngle,
      lightingCondition,
      distance,
      handUsed,
      backgroundCondition,
      frameIndex,
      qualityFlags: flags,
      timestamp: new Date().toISOString(),
      features: norm.features63,
      origin: 'webcam',
    };
  };

  const captureSingle = () => {
    const lm = latestLandmarksRef.current;
    if (!lm) {
      setStatusMessage({ type: 'error', text: 'No hand detected in webcam frame.' });
      return;
    }
    const sample = buildSample(lm, dataset.length + 1);
    onAddSamples([sample]);
    setStatusMessage({
      type: 'success',
      text: `Saved 1 sample for "${selectedClass}" (${sample.participantId}/${sample.sessionId}, flags: ${sample.qualityFlags.join(', ')}).`,
    });
  };

  const captureBurst = async (count = 10) => {
    if (!cameraActive || bursting) return;
    setBursting(true);
    setStatusMessage(null);
    const captured: DatasetSample[] = [];
    for (let i = 0; i < count; i++) {
      const lm = latestLandmarksRef.current;
      if (lm) captured.push(buildSample(lm, dataset.length + captured.length + 1));
      await new Promise((res) => setTimeout(res, 180));
    }
    setBursting(false);
    if (captured.length > 0) {
      onAddSamples(captured);
      setStatusMessage({
        type: 'success',
        text: `Burst complete: saved ${captured.length}/${count} frames for "${selectedClass}".`,
      });
    } else {
      setStatusMessage({ type: 'error', text: 'No hand detected during burst capture.' });
    }
  };

  const handleExportCSV = () => {
    if (dataset.length === 0) return;
    triggerDownload(
      exportDatasetToCSV(dataset),
      `caregesture_dataset_${new Date().toISOString().slice(0, 10)}.csv`,
      'text/csv'
    );
  };

  const handleImportCSV = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const { samples, errors } = parseDatasetCSV(await file.text());
    if (samples.length > 0) {
      onAddSamples(samples);
      setStatusMessage({
        type: 'success',
        text: `Imported ${samples.length} samples from ${file.name}${errors.length ? ` (${errors.length} skipped)` : ''}.`,
      });
    } else {
      setStatusMessage({ type: 'error', text: errors[0] ?? 'Failed to parse CSV.' });
    }
    e.target.value = '';
  };

  const handleLoadSmokeTestData = () => {
    const demo = generateDemonstrationDataset(8);
    onReplaceDataset(demo);
    setStatusMessage({
      type: 'success',
      text: `Loaded ${demo.length} synthetic pipeline smoke-test samples (4 participants, 2 sessions, left/right hands). Tagged as demo_synthetic so they are never confused with real evaluation data.`,
    });
  };

  const counts = gestures.map((g) => ({
    name: g.label,
    count: dataset.filter((s) => s.label === g.id).length,
  }));
  const totalGoal = gestures.length * targetPerClass;
  const totalProgress = Math.min(100, Math.round((dataset.length / Math.max(1, totalGoal)) * 100));

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-[13.5px] text-slate-600 tabular-nums">
          <span className="font-semibold text-slate-900">{quality.totalSamples}</span> samples ·{' '}
          {quality.distinctParticipants} participant(s) · {quality.distinctSessions} session(s)
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input ref={fileInputRef} type="file" accept=".csv" onChange={handleImportCSV} className="hidden" />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[13px] font-medium text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Upload className="w-4 h-4" />
            Import CSV
          </button>
          <button
            type="button"
            onClick={handleExportCSV}
            disabled={dataset.length === 0}
            className="px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[13px] font-medium text-slate-700 inline-flex items-center gap-1.5 disabled:opacity-45 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={handleLoadSmokeTestData}
            className="px-3.5 py-2 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-[13px] font-medium text-amber-900 inline-flex items-center gap-1.5 cursor-pointer"
            title="Loads synthetic geometric hand poses solely to test the ML pipeline when no webcam is attached"
          >
            <FlaskConical className="w-4 h-4" />
            Load Smoke-Test Data (Synthetic)
          </button>
          {dataset.length > 0 && (
            <button
              type="button"
              onClick={onClearDataset}
              className="px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-red-50 hover:text-red-700 text-slate-500 cursor-pointer"
              aria-label="Clear dataset"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {statusMessage && (
        <div
          className={`rounded-xl p-4 border flex items-start gap-3 text-[13.5px] ${
            statusMessage.type === 'success'
              ? 'bg-[#EEF6F6] border-[#0D7A75]/25 text-[#0A4F4C]'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          {statusMessage.type === 'success' ? (
            <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5 text-[#0D7A75]" />
          ) : (
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-red-700" />
          )}
          <span>{statusMessage.text}</span>
        </div>
      )}

      {/* Main Split: Capture + Extended Metadata */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
            <div className="text-[13.5px] font-semibold text-slate-900">
              Webcam Capture (Wrist-to-MCP(9) Normalized)
            </div>
            <button
              type="button"
              onClick={cameraActive ? stopCamera : startCamera}
              disabled={loadingCam}
              className={`px-3.5 py-1.5 rounded-lg text-[13px] font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                cameraActive ? 'bg-slate-900 text-white' : 'bg-[#0D7A75] text-white'
              }`}
            >
              {cameraActive ? <CameraOff className="w-4 h-4" /> : <Camera className="w-4 h-4" />}
              {cameraActive ? 'Stop' : loadingCam ? 'Starting...' : 'Start Camera'}
            </button>
          </div>
          <div className="relative aspect-[4/3] bg-slate-950">
            <video
              ref={videoRef}
              playsInline
              muted
              className={`w-full h-full object-cover scale-x-[-1] ${cameraActive ? 'opacity-100' : 'opacity-0'}`}
            />
            <canvas ref={overlayRef} className="absolute inset-0 w-full h-full pointer-events-none object-cover" />
            {!cameraActive && (
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-6">
                <p className="text-[14.5px] font-medium text-white">
                  Record consented demonstration samples
                </p>
                <p className="text-[12.5px] text-slate-400 mt-1.5 max-w-md">
                  Only normalized 21-landmark numerical coordinates are exported. Neutral means a visible resting hand (never No Hand).
                </p>
              </div>
            )}
          </div>
          <div className="p-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <span className="text-[12.5px] text-slate-500">
              {cameraActive ? (handDetected ? 'Hand locked — ready' : 'Show hand in frame') : 'Raw video stays in memory only'}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={captureSingle}
                disabled={!cameraActive || !handDetected || bursting}
                className="px-4 py-2 rounded-lg border border-slate-200 text-[13px] font-medium disabled:opacity-45 cursor-pointer"
              >
                Capture 1
              </button>
              <button
                type="button"
                onClick={() => captureBurst(10)}
                disabled={!cameraActive || !handDetected || bursting}
                className="px-4 py-2 rounded-lg bg-[#0D7A75] text-white text-[13px] font-medium disabled:opacity-45 cursor-pointer"
              >
                {bursting ? 'Capturing...' : 'Capture Burst (10)'}
              </button>
            </div>
          </div>
        </section>

        {/* Full Phase 2 Metadata Form */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <h3 className="text-[15px] font-semibold text-slate-900">
            Session Metadata &amp; Gesture Label
          </h3>

          <div className="grid grid-cols-2 gap-2">
            {gestures.map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => setSelectedClass(g.id)}
                className={`px-3 py-2 rounded-lg border text-left text-[13px] font-medium cursor-pointer ${
                  selectedClass === g.id
                    ? 'border-[#0D7A75] bg-[#EEF6F6] text-[#0D7A75]'
                    : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <div>{g.label}</div>
                <div className="text-[11px] font-mono tabular-nums text-slate-500">
                  {dataset.filter((s) => s.label === g.id).length} saved
                </div>
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">Participant ID</label>
              <input value={participantId} onChange={(e) => setParticipantId(e.target.value)} className="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-[13px] font-mono" />
            </div>
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">Session ID</label>
              <input value={sessionId} onChange={(e) => setSessionId(e.target.value)} className="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-[13px] font-mono" />
            </div>
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">Camera Angle</label>
              <select value={cameraAngle} onChange={(e) => setCameraAngle(e.target.value as DatasetSample['cameraAngle'])} className="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-[13px] bg-white">
                <option value="front">Front</option>
                <option value="left">Left</option>
                <option value="right">Right</option>
                <option value="elevated">Elevated</option>
              </select>
            </div>
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">Lighting</label>
              <select value={lightingCondition} onChange={(e) => setLightingCondition(e.target.value as DatasetSample['lightingCondition'])} className="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-[13px] bg-white">
                <option value="bright">Bright</option>
                <option value="normal">Normal</option>
                <option value="dim">Dim</option>
              </select>
            </div>
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">Distance</label>
              <select value={distance} onChange={(e) => setDistance(e.target.value as CameraDistance)} className="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-[13px] bg-white">
                <option value="near">Near</option>
                <option value="medium">Medium</option>
                <option value="far">Far</option>
              </select>
            </div>
            <div>
              <label className="block text-[12px] font-medium text-slate-700 mb-1">Hand Used</label>
              <select value={handUsed} onChange={(e) => setHandUsed(e.target.value as HandUsed)} className="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-[13px] bg-white">
                <option value="right">Right</option>
                <option value="left">Left (mirrored)</option>
              </select>
            </div>
            <div className="col-span-2">
              <label className="block text-[12px] font-medium text-slate-700 mb-1">Background Condition</label>
              <select value={backgroundCondition} onChange={(e) => setBackgroundCondition(e.target.value as BackgroundCondition)} className="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-[13px] bg-white">
                <option value="plain">Plain wall / neutral</option>
                <option value="cluttered">Cluttered room</option>
                <option value="varied">Varied / outdoor light</option>
              </select>
            </div>
          </div>

          <div className="pt-2 border-t border-slate-100">
            <div className="flex justify-between text-[12.5px] mb-1">
              <span className="text-slate-600">Progress ({targetPerClass}/class)</span>
              <span className="font-mono tabular-nums font-medium text-slate-900">
                {dataset.length}/{totalGoal} ({totalProgress}%)
              </span>
            </div>
            <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
              <div className="h-full bg-[#0D7A75]" style={{ width: `${totalProgress}%` }} />
            </div>
            <div className="mt-2 flex items-center justify-between text-[12px] text-slate-500">
              <span>Target per class:</span>
              <input
                type="number"
                min={5}
                max={200}
                value={targetPerClass}
                onChange={(e) => setTargetPerClass(Math.max(5, Number(e.target.value) || 20))}
                className="w-16 px-2 py-0.5 rounded border border-slate-200 text-right font-mono tabular-nums"
              />
            </div>
          </div>
        </section>
      </div>

      {/* Dataset Quality Audit */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-[#0D7A75]" />
          <h3 className="text-[15.5px] font-semibold text-slate-900">Dataset Quality Audit</h3>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 text-[13px]">
          <div>
            <div className="text-slate-500 text-[12px]">Missing / Invalid</div>
            <div className="font-mono tabular-nums text-lg font-semibold text-slate-900">{quality.missingOrInvalidValues}</div>
          </div>
          <div>
            <div className="text-slate-500 text-[12px]">Duplicate Vectors</div>
            <div className="font-mono tabular-nums text-lg font-semibold text-slate-900">{quality.duplicateVectors}</div>
          </div>
          <div>
            <div className="text-slate-500 text-[12px]">Degenerate Scale</div>
            <div className="font-mono tabular-nums text-lg font-semibold text-slate-900">{quality.degenerateScaleSamples}</div>
          </div>
          <div>
            <div className="text-slate-500 text-[12px]">Low-Light Flagged</div>
            <div className="font-mono tabular-nums text-lg font-semibold text-slate-900">{quality.lowLightFlaggedSamples}</div>
          </div>
          <div>
            <div className="text-slate-500 text-[12px]">Imbalance Ratio</div>
            <div className="font-mono tabular-nums text-lg font-semibold text-slate-900">{quality.imbalanceRatio || 0}:1</div>
          </div>
          <div>
            <div className="text-slate-500 text-[12px]">Group Split Ready</div>
            <div className="text-lg font-semibold text-slate-900">
              {quality.readyForGroupSplit ? 'Participant' : quality.readyForSessionSplit ? 'Session' : 'Pending'}
            </div>
          </div>
        </div>
        {quality.warnings.length > 0 && (
          <ul className="pt-3 border-t border-slate-100 space-y-1.5 text-[12.5px] text-amber-900">
            {quality.warnings.map((w, i) => (
              <li key={i} className="flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <span>{w}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Class Distribution Chart */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
        <h3 className="text-[15.5px] font-semibold text-slate-900 mb-3">Class Distribution</h3>
        <div className="h-60 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={counts} margin={{ top: 8, right: 16, left: -12, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
              <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#475569' }} />
              <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#475569' }} />
              <Tooltip contentStyle={{ borderRadius: '8px', border: '1px solid #E2E8F0', fontSize: '12.5px' }} />
              <Bar dataKey="count" radius={[6, 6, 0, 0]} fill="#0D7A75" />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>
    </div>
  );
}
