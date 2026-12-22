import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  Sun,
  Volume2,
  VolumeX,
  AlertCircle,
  CheckCircle2,
  Timer,
} from 'lucide-react';
import {
  AppPage,
  AppSettings,
  GestureClassConfig,
  GestureClassId,
  HandUsed,
  LiveTrialRecord,
  PredictionOutput,
  TrainedModelResult,
} from '../types/caregesture';
import { getHandLandmarker } from '../ml/mediapipe';
import {
  drawHandSkeleton,
  measureFrameBrightness,
  normalizeLandmarksCanonical,
} from '../ml/landmarks';
import { predictWithModel } from '../ml/algorithms';
import { ReliabilityGate } from '../ml/reliability';
import { ManualRequestButtons } from '../components/ManualRequestButtons';
import { ALGORITHM_LABELS } from '../data/defaults';

interface LiveDetectionPageProps {
  activeModel: TrainedModelResult | null;
  gestures: GestureClassConfig[];
  settings: AppSettings;
  pendingGestureIds: Set<GestureClassId>;
  onUpdateSettings: (next: AppSettings) => void;
  onCreateRequest: (
    gestureId: GestureClassId,
    source: 'gesture' | 'manual',
    confidence: number | null
  ) => boolean;
  onAddTrial: (trial: LiveTrialRecord) => void;
  onNavigate: (page: AppPage) => void;
}

const GATE_STATUS_LABELS: Record<string, string> = {
  no_hand: 'No Hand Detected',
  uncertain_rejected: 'Uncertain (Rejected)',
  neutral_released: 'Neutral Hand (Released)',
  awaiting_release: 'Release Required (Return to Neutral / Remove Hand)',
  duplicate_pending: 'Suppressed (Same Request Pending)',
  cooldown_active: 'Cooldown Active',
  stabilizing: 'Stabilizing Gesture Hold',
  triggered: 'Request Triggered',
};

export function LiveDetectionPage({
  activeModel,
  gestures,
  settings,
  pendingGestureIds,
  onUpdateSettings,
  onCreateRequest,
  onAddTrial,
  onNavigate,
}: LiveDetectionPageProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const overlayRef = useRef<HTMLCanvasElement | null>(null);
  const brightnessCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastVideoTimeRef = useRef<number>(-1);
  const brightnessTickRef = useRef<number>(0);

  const gateRef = useRef<ReliabilityGate>(new ReliabilityGate());
  const activeModelRef = useRef(activeModel);
  const settingsRef = useRef(settings);
  const gesturesRef = useRef(gestures);
  const pendingRef = useRef(pendingGestureIds);
  const onCreateRequestRef = useRef(onCreateRequest);
  const activeTrialStartRef = useRef<{ gesture: GestureClassId | 'neutral' | 'no_hand'; startedAt: number } | null>(null);

  activeModelRef.current = activeModel;
  settingsRef.current = settings;
  gesturesRef.current = gestures;
  pendingRef.current = pendingGestureIds;
  onCreateRequestRef.current = onCreateRequest;

  const [cameraActive, setCameraActive] = useState(false);
  const [loadingModel, setLoadingModel] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [handDetected, setHandDetected] = useState(false);
  const [detectedHand, setDetectedHand] = useState<HandUsed | null>(null);
  const [brightness, setBrightness] = useState<number>(128);
  const [prediction, setPrediction] = useState<PredictionOutput | null>(null);
  const [gateStatus, setGateStatus] = useState<string>('no_hand');
  const [stableCount, setStableCount] = useState<number>(0);
  const [elapsedHoldMs, setElapsedHoldMs] = useState<number>(0);
  const [cooldownRemaining, setCooldownRemaining] = useState<number>(0);
  const [lastTriggeredText, setLastTriggeredText] = useState<string | null>(null);
  const [manualFeedback, setManualFeedback] = useState<string | null>(null);

  // Live Request-Level Trial Tracker state
  const [trialIntended, setTrialIntended] = useState<GestureClassId | 'no_hand'>('water');
  const [trialActive, setTrialActive] = useState(false);
  const [trialMsg, setTrialMsg] = useState<string | null>(null);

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
    const overlay = overlayRef.current;
    if (overlay) {
      const ctx = overlay.getContext('2d');
      ctx?.clearRect(0, 0, overlay.width, overlay.height);
    }
    gateRef.current.reset();
    setCameraActive(false);
    setHandDetected(false);
    setDetectedHand(null);
    setPrediction(null);
    setGateStatus('no_hand');
    setStableCount(0);
    setElapsedHoldMs(0);
  }, []);

  useEffect(() => {
    return () => stopCamera();
  }, [stopCamera]);

  const startCamera = async () => {
    setErrorMsg(null);
    setLoadingModel(true);

    if (!navigator.mediaDevices?.getUserMedia) {
      setErrorMsg('Camera API unavailable in this browser. Use manual requests below.');
      setLoadingModel(false);
      return;
    }

    try {
      const [landmarker, stream] = await Promise.all([
        getHandLandmarker(),
        navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' },
          audio: false,
        }),
      ]);

      streamRef.current = stream;
      const video = videoRef.current;
      if (!video) {
        stream.getTracks().forEach((t) => t.stop());
        setLoadingModel(false);
        return;
      }

      video.srcObject = stream;
      await video.play();
      setCameraActive(true);
      setLoadingModel(false);

      if (!brightnessCanvasRef.current) {
        brightnessCanvasRef.current = document.createElement('canvas');
      }

      const loop = () => {
        const vid = videoRef.current;
        const canvas = overlayRef.current;
        if (!vid || !canvas || !streamRef.current) return;

        if (vid.readyState >= 2) {
          if (canvas.width !== vid.videoWidth || canvas.height !== vid.videoHeight) {
            canvas.width = vid.videoWidth;
            canvas.height = vid.videoHeight;
          }

          brightnessTickRef.current += 1;
          if (brightnessTickRef.current % 15 === 0 && brightnessCanvasRef.current) {
            setBrightness(measureFrameBrightness(vid, brightnessCanvasRef.current));
          }

          if (vid.currentTime !== lastVideoTimeRef.current) {
            lastVideoTimeRef.current = vid.currentTime;
            const ctx = canvas.getContext('2d');
            if (ctx) {
              ctx.clearRect(0, 0, canvas.width, canvas.height);
              const results = landmarker.detectForVideo(vid, performance.now());

              if (results.landmarks && results.landmarks.length > 0) {
                const hand = results.landmarks[0];
                const rawHanded = results.handedness?.[0]?.[0]?.categoryName?.toLowerCase();
                const handUsed: HandUsed = rawHanded === 'left' ? 'left' : 'right';
                setHandDetected(true);
                setDetectedHand(handUsed);

                drawHandSkeleton(ctx, hand, canvas.width, canvas.height, {
                  mirror: settingsRef.current.mirrorCamera,
                });

                const model = activeModelRef.current;
                if (model) {
                  const norm = normalizeLandmarksCanonical(hand, handUsed);
                  if (norm.degenerateScale) {
                    const dec = gateRef.current.handleNoHand(settingsRef.current);
                    setGateStatus(dec.status);
                    setStableCount(0);
                    setElapsedHoldMs(0);
                  } else {
                    const pred = predictWithModel(
                      model.modelData,
                      model.scaler,
                      model.classOrder,
                      norm.features63,
                      model.featureSet
                    );
                    setPrediction(pred);

                    const gCfg = gesturesRef.current.find((g) => g.id === pred.predictedClass);
                    const dec = gateRef.current.process(
                      pred.predictedClass,
                      pred.confidence,
                      Boolean(gCfg?.isNeutral),
                      Boolean(gCfg?.enabled),
                      settingsRef.current,
                      pendingRef.current,
                      Date.now()
                    );

                    setGateStatus(dec.status);
                    setStableCount(dec.stableCount);
                    setElapsedHoldMs(dec.elapsedHoldMs);
                    setCooldownRemaining(dec.cooldownRemainingSec);

                    if (dec.triggered) {
                      const created = onCreateRequestRef.current(
                        dec.triggered,
                        'gesture',
                        pred.confidence
                      );
                      if (created) {
                        setLastTriggeredText(
                          `${gCfg?.label ?? dec.triggered} request sent (${Math.round(pred.confidence * 100)}%)`
                        );
                        // Automatically conclude active live trial if running
                        if (activeTrialStartRef.current) {
                          const trial = activeTrialStartRef.current;
                          const lat = Date.now() - trial.startedAt;
                          const outcome =
                            trial.gesture === 'neutral' || trial.gesture === 'no_hand'
                              ? 'false_alert'
                              : trial.gesture === dec.triggered
                                ? 'correct'
                                : 'wrong_request';
                          onAddTrial({
                            id: `trial_${Date.now()}`,
                            timestamp: new Date().toISOString(),
                            intendedGesture: trial.gesture,
                            outcome,
                            triggeredGesture: dec.triggered,
                            latencyMs: lat,
                          });
                          activeTrialStartRef.current = null;
                          setTrialActive(false);
                          setTrialMsg(
                            `Trial logged: ${outcome.replace('_', ' ')} (${lat} ms latency).`
                          );
                        }
                      }
                    }
                  }
                }
              } else {
                setHandDetected(false);
                setDetectedHand(null);
                setPrediction(null);
                const dec = gateRef.current.handleNoHand(settingsRef.current);
                setGateStatus(dec.status);
                setStableCount(0);
                setElapsedHoldMs(0);
                setCooldownRemaining(0);
              }
            }
          }
        }
        rafRef.current = requestAnimationFrame(loop);
      };
      rafRef.current = requestAnimationFrame(loop);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to start camera or MediaPipe.';
      setErrorMsg(
        msg.toLowerCase().includes('permission') || msg.toLowerCase().includes('denied')
          ? 'Camera permission denied. Allow webcam access in browser settings, or use manual requests below.'
          : msg
      );
      stopCamera();
      setLoadingModel(false);
    }
  };

  const handleManual = (gestureId: GestureClassId) => {
    onCreateRequest(gestureId, 'manual', null);
    const label = gestures.find((g) => g.id === gestureId)?.label ?? gestureId;
    setManualFeedback(`Manual "${label}" request sent.`);
    window.setTimeout(() => setManualFeedback(null), 3500);
  };

  const startTrial = () => {
    activeTrialStartRef.current = { gesture: trialIntended, startedAt: Date.now() };
    setTrialActive(true);
    setTrialMsg(`Hold "${trialIntended}" steadily — latency timer running...`);
  };

  const markTrialMissed = () => {
    if (!activeTrialStartRef.current) return;
    const trial = activeTrialStartRef.current;
    onAddTrial({
      id: `trial_${Date.now()}`,
      timestamp: new Date().toISOString(),
      intendedGesture: trial.gesture,
      outcome: trial.gesture === 'neutral' || trial.gesture === 'no_hand' ? 'correct' : 'missed',
      triggeredGesture: null,
      latencyMs: null,
    });
    activeTrialStartRef.current = null;
    setTrialActive(false);
    setTrialMsg('Trial stopped and recorded.');
  };

  const lowLight = cameraActive && brightness < settings.minBrightnessThreshold;

  return (
    <div className="space-y-6">
      {!activeModel && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <p className="text-[13.5px] font-semibold text-amber-900">
                No trained ML model active yet
              </p>
              <p className="text-[13px] text-amber-800 mt-0.5">
                Start the webcam to preview 21-landmark detection, or train a model on your dataset first.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('dataset')}
            className="px-4 py-2 rounded-lg bg-amber-900 text-white text-[13px] font-medium whitespace-nowrap cursor-pointer"
          >
            Go to Dataset
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
          <p className="text-[13.5px] text-red-900">{errorMsg}</p>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Webcam Feed */}
        <section className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-[13px] text-slate-600">
              <span className="font-semibold text-slate-900">Live Recognition</span>
              <span aria-hidden="true">·</span>
              <span>
                {cameraActive
                  ? handDetected
                    ? `Hand detected (${detectedHand ?? 'right'} hand mirrored consistently)`
                    : 'No Hand Detected'
                  : 'Camera stopped'}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  onUpdateSettings({ ...settings, speechEnabled: !settings.speechEnabled })
                }
                className={`px-3 py-1.5 rounded-lg border text-[12.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                  settings.speechEnabled
                    ? 'border-[#0D7A75]/30 bg-[#EEF6F6] text-[#0D7A75]'
                    : 'border-slate-200 text-slate-600'
                }`}
              >
                {settings.speechEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                {settings.speechEnabled ? 'Speech On' : 'Speech Off'}
              </button>
              <button
                type="button"
                onClick={cameraActive ? stopCamera : startCamera}
                disabled={loadingModel}
                className={`px-4 py-1.5 rounded-lg text-[13px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-60 ${
                  cameraActive ? 'bg-slate-900 text-white' : 'bg-[#0D7A75] text-white'
                }`}
              >
                {cameraActive ? <CameraOff className="w-4 h-4" /> : <Camera className="w-4 h-4" />}
                {cameraActive ? 'Stop Camera' : loadingModel ? 'Loading MediaPipe...' : 'Start Camera'}
              </button>
            </div>
          </div>

          <div className="relative aspect-[4/3] bg-slate-950 overflow-hidden">
            <video
              ref={videoRef}
              playsInline
              muted
              className={`w-full h-full object-cover ${settings.mirrorCamera ? 'scale-x-[-1]' : ''} ${cameraActive ? 'opacity-100' : 'opacity-0'}`}
            />
            <canvas
              ref={overlayRef}
              className="absolute inset-0 w-full h-full pointer-events-none object-cover"
            />
            {!cameraActive && (
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-6">
                <p className="text-[15px] font-medium text-white">Camera is stopped</p>
                <p className="text-[13px] text-slate-400 mt-1.5 max-w-md">
                  Raw video frames stay strictly in memory only. No images are recorded or uploaded.
                </p>
              </div>
            )}
            {lowLight && (
              <div className="absolute top-3 left-3 right-3 sm:right-auto bg-amber-950/90 text-amber-100 border border-amber-500/40 rounded-lg px-3 py-2 flex items-center gap-2 text-[12.5px]">
                <Sun className="w-4 h-4 text-amber-300 shrink-0" />
                <span>Low lighting ({brightness}/255). Improve room illumination.</span>
              </div>
            )}
            {lastTriggeredText && (
              <div className="absolute bottom-3 left-3 right-3 sm:right-auto bg-[#0D7A75]/95 text-white rounded-lg px-3.5 py-2 flex items-center gap-2 text-[13px] font-medium">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{lastTriggeredText}</span>
              </div>
            )}
          </div>

          <div className="px-5 py-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[12px] text-slate-500 tabular-nums">
            <span>
              Brightness: {cameraActive ? `${brightness}/255` : '—'} · Gate: {GATE_STATUS_LABELS[gateStatus] ?? gateStatus}
            </span>
            <span>
              {activeModel ? `${ALGORITHM_LABELS[activeModel.algorithm]} (${activeModel.featureSet}, ${activeModel.featureDim}-D)` : 'No model'}
            </span>
          </div>
        </section>

        {/* Right: Prediction & Reliability Pipeline */}
        <section className="lg:col-span-4 space-y-5">
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="text-[12px] font-medium text-slate-500 mb-1">
              Recognition Status
            </div>
            <div className="text-xl font-semibold text-slate-900">
              {!cameraActive
                ? 'Idle'
                : !handDetected
                  ? 'No Hand Detected'
                  : !activeModel
                    ? 'Tracking Only'
                    : GATE_STATUS_LABELS[gateStatus] ?? 'Evaluating'}
            </div>
            <div className="mt-1 text-[13px] text-slate-500 font-mono tabular-nums">
              {prediction
                ? `${gestures.find((g) => g.id === prediction.predictedClass)?.label ?? prediction.predictedClass} · ${(prediction.confidence * 100).toFixed(1)}% (min ${(settings.confidenceThreshold * 100).toFixed(0)}%)`
                : 'Awaiting hand landmarks'}
            </div>

            <div className="mt-4 pt-4 border-t border-slate-100 space-y-2.5">
              <div className="flex justify-between text-[12.5px]">
                <span className="text-slate-600">Stability frames</span>
                <span className="font-mono tabular-nums text-slate-900 font-medium">
                  {stableCount} / {settings.stabilityFrames}
                </span>
              </div>
              <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#0D7A75] transition-all duration-100"
                  style={{ width: `${Math.min(100, (stableCount / Math.max(1, settings.stabilityFrames)) * 100)}%` }}
                />
              </div>
              <div className="flex justify-between text-[12px] text-slate-500 font-mono tabular-nums">
                <span>Hold: {(elapsedHoldMs / 1000).toFixed(2)}s / {(settings.stabilityWindowMs / 1000).toFixed(2)}s</span>
                <span>{cooldownRemaining > 0 ? `Cooldown ${cooldownRemaining}s` : 'Ready'}</span>
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <h3 className="text-[14px] font-semibold text-slate-900 mb-3">
              Class Probabilities
            </h3>
            {!activeModel ? (
              <p className="text-[13px] text-slate-500">
                Train a model first to view per-class probabilities.
              </p>
            ) : (
              <div className="space-y-2.5">
                {activeModel.classOrder.map((cls) => {
                  const cfg = gestures.find((g) => g.id === cls);
                  const pct = Math.round((prediction?.probabilities[cls] ?? 0) * 100);
                  const passes =
                    prediction?.predictedClass === cls &&
                    (prediction?.confidence ?? 0) >= settings.confidenceThreshold;
                  return (
                    <div key={cls}>
                      <div className="flex justify-between text-[12.5px] mb-1">
                        <span className={passes ? 'font-semibold text-slate-900' : 'text-slate-600'}>
                          {cfg?.label ?? cls}
                        </span>
                        <span className="font-mono tabular-nums text-slate-600">{pct}%</span>
                      </div>
                      <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className="h-full"
                          style={{
                            width: `${pct}%`,
                            backgroundColor: passes ? cfg?.color ?? '#0D7A75' : '#94A3B8',
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Live Request-Level Trial Logger */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <div className="flex items-center gap-2 text-[14px] font-semibold text-slate-900">
              <Timer className="w-4 h-4 text-[#0D7A75]" />
              <span>Request-Level Trial Logger</span>
            </div>
            <p className="text-[12px] text-slate-500">
              Measure held-gesture latency to displayed request for Section 16 live testing.
            </p>
            <div className="flex items-center gap-2">
              <select
                value={trialIntended}
                onChange={(e) => setTrialIntended(e.target.value as GestureClassId | 'no_hand')}
                disabled={trialActive}
                className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-[12.5px] bg-white"
              >
                {gestures.map((g) => (
                  <option key={g.id} value={g.id}>{g.label}</option>
                ))}
                <option value="no_hand">No Hand</option>
              </select>
              {!trialActive ? (
                <button
                  type="button"
                  onClick={startTrial}
                  disabled={!cameraActive || !activeModel}
                  className="px-3 py-1.5 rounded-lg bg-[#0D7A75] text-white text-[12.5px] font-medium disabled:opacity-45 cursor-pointer"
                >
                  Start Trial
                </button>
              ) : (
                <button
                  type="button"
                  onClick={markTrialMissed}
                  className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-[12.5px] font-medium cursor-pointer"
                >
                  Stop / Log
                </button>
              )}
            </div>
            {trialMsg && <div className="text-[12px] text-[#0D7A75] font-medium">{trialMsg}</div>}
          </div>
        </section>
      </div>

      {/* Fallback Manual Request Panel */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <h3 className="text-[15.5px] font-semibold text-slate-900">
              Manual Request Fallback
            </h3>
            <p className="text-[13px] text-slate-500 mt-0.5">
              Always available when no hand is detected, lighting is poor, or camera is unavailable.
            </p>
          </div>
          {manualFeedback && (
            <span className="text-[13px] font-medium text-[#0D7A75]">{manualFeedback}</span>
          )}
        </div>
        <ManualRequestButtons gestures={gestures} onTrigger={handleManual} compact />
      </section>
    </div>
  );
}
