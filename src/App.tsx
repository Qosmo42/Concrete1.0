import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AppPage,
  AppSettings,
  DatasetSample,
  GestureClassConfig,
  GestureClassId,
  LiveTrialRecord,
  ModelAlgorithm,
  PatientRequest,
  TrainingRunArtifact,
} from './types/caregesture';
import { DEFAULT_GESTURE_CLASSES, DEFAULT_SETTINGS } from './data/defaults';
import { playGentleChime, speakMessage, storage } from './utils/storage';
import { Layout } from './components/Layout';
import { OverviewPage } from './pages/OverviewPage';
import { LiveDetectionPage } from './pages/LiveDetectionPage';
import { DatasetCollectionPage } from './pages/DatasetCollectionPage';
import { ModelTrainingPage } from './pages/ModelTrainingPage';
import { ModelEvaluationPage } from './pages/ModelEvaluationPage';
import { CaregiverDashboardPage } from './pages/CaregiverDashboardPage';
import { RequestHistoryPage } from './pages/RequestHistoryPage';
import { SettingsPage } from './pages/SettingsPage';

export default function App() {
  const [activePage, setActivePage] = useState<AppPage>('overview');
  const [dataset, setDataset] = useState<DatasetSample[]>(() => storage.loadDataset());
  const [trainingRun, setTrainingRun] = useState<TrainingRunArtifact | null>(() =>
    storage.loadTrainingRun()
  );
  const [activeAlgorithm, setActiveAlgorithm] = useState<ModelAlgorithm | null>(() => {
    const saved = storage.loadActiveAlgorithm() as ModelAlgorithm | null;
    if (saved) return saved;
    const run = storage.loadTrainingRun();
    return run?.bestAlgorithm ?? null;
  });
  const [requests, setRequests] = useState<PatientRequest[]>(() =>
    storage.loadRequests()
  );
  const [gestures, setGestures] = useState<GestureClassConfig[]>(() =>
    storage.loadGestures()
  );
  const [settings, setSettings] = useState<AppSettings>(() => storage.loadSettings());
  const [trials, setTrials] = useState<LiveTrialRecord[]>(() => storage.loadTrials());

  useEffect(() => {
    storage.saveDataset(dataset);
  }, [dataset]);
  useEffect(() => {
    storage.saveTrainingRun(trainingRun);
  }, [trainingRun]);
  useEffect(() => {
    storage.saveActiveAlgorithm(activeAlgorithm);
  }, [activeAlgorithm]);
  useEffect(() => {
    storage.saveRequests(requests);
  }, [requests]);
  useEffect(() => {
    storage.saveGestures(gestures);
  }, [gestures]);
  useEffect(() => {
    storage.saveSettings(settings);
  }, [settings]);
  useEffect(() => {
    storage.saveTrials(trials);
  }, [trials]);

  const activeModel = useMemo(() => {
    if (!trainingRun || !trainingRun.results.length) return null;
    return (
      trainingRun.results.find((r) => r.algorithm === activeAlgorithm) ??
      trainingRun.results.find((r) => r.algorithm === trainingRun.bestAlgorithm) ??
      trainingRun.results[0]
    );
  }, [trainingRun, activeAlgorithm]);

  const pendingRequests = useMemo(
    () => requests.filter((r) => r.status === 'pending'),
    [requests]
  );

  const pendingGestureIds = useMemo(
    () => new Set<GestureClassId>(pendingRequests.map((r) => r.gestureId)),
    [pendingRequests]
  );

  const handleCreateRequest = useCallback(
    (
      gestureId: GestureClassId,
      source: 'gesture' | 'manual',
      confidence: number | null
    ): boolean => {
      const cfg = gestures.find((g) => g.id === gestureId);
      if (!cfg || cfg.isNeutral) return false;

      // Database-layer duplicate guard for automatic gesture triggers while PENDING
      if (
        source === 'gesture' &&
        settings.suppressDuplicateWhilePending &&
        pendingGestureIds.has(gestureId)
      ) {
        return false;
      }

      const req: PatientRequest = {
        id: `req_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        gestureId,
        label: cfg.label,
        message: cfg.caregiverMessage,
        source,
        status: 'pending',
        confidence,
        timestamp: new Date().toISOString(),
        acknowledgedAt: null,
        sessionLabel: settings.sessionLabel || 'Session-01',
      };
      setRequests((prev) => [req, ...prev]);

      // Speech/audio errors must never interrupt request creation
      try {
        if (settings.chimeEnabled) playGentleChime(gestureId === 'discomfort');
        if (settings.speechEnabled && cfg.speechPhrase) {
          speakMessage(cfg.speechPhrase, settings.speechRate, settings.speechVoiceName);
        }
      } catch {
        // intentionally swallowed
      }
      return true;
    },
    [gestures, pendingGestureIds, settings]
  );

  const handleAcknowledge = useCallback((requestId: string) => {
    setRequests((prev) =>
      prev.map((r) =>
        r.id === requestId
          ? {
              ...r,
              status: 'acknowledged',
              acknowledgedAt: new Date().toISOString(),
            }
          : r
      )
    );
  }, []);

  const handleAddSamples = useCallback((newSamples: DatasetSample[]) => {
    setDataset((prev) => [...prev, ...newSamples]);
  }, []);

  const handleCompleteTraining = useCallback(
    (run: TrainingRunArtifact, bestAlgo: ModelAlgorithm) => {
      setTrainingRun(run);
      setActiveAlgorithm(bestAlgo);
    },
    []
  );

  const handleAddTrial = useCallback((trial: LiveTrialRecord) => {
    setTrials((prev) => [trial, ...prev]);
  }, []);

  const handleResetAllData = useCallback(() => {
    storage.clearAll();
    setDataset([]);
    setTrainingRun(null);
    setActiveAlgorithm(null);
    setRequests([]);
    setTrials([]);
    setGestures(DEFAULT_GESTURE_CLASSES);
    setSettings(DEFAULT_SETTINGS);
  }, []);

  return (
    <Layout
      activePage={activePage}
      onNavigate={setActivePage}
      pendingCount={pendingRequests.length}
      hasActiveModel={Boolean(activeModel)}
      datasetCount={dataset.length}
    >
      {activePage === 'overview' && (
        <OverviewPage
          dataset={dataset}
          activeModel={activeModel}
          requests={requests}
          gestures={gestures}
          onNavigate={setActivePage}
        />
      )}
      {activePage === 'live' && (
        <LiveDetectionPage
          activeModel={activeModel}
          gestures={gestures}
          settings={settings}
          pendingGestureIds={pendingGestureIds}
          onUpdateSettings={setSettings}
          onCreateRequest={handleCreateRequest}
          onAddTrial={handleAddTrial}
          onNavigate={setActivePage}
        />
      )}
      {activePage === 'dataset' && (
        <DatasetCollectionPage
          dataset={dataset}
          gestures={gestures}
          settings={settings}
          onAddSamples={handleAddSamples}
          onReplaceDataset={setDataset}
          onClearDataset={() => setDataset([])}
        />
      )}
      {activePage === 'training' && (
        <ModelTrainingPage
          dataset={dataset}
          trainingRun={trainingRun}
          activeAlgorithm={activeAlgorithm}
          onCompleteTraining={handleCompleteTraining}
          onSelectActiveAlgorithm={setActiveAlgorithm}
          onNavigate={setActivePage}
        />
      )}
      {activePage === 'evaluation' && (
        <ModelEvaluationPage
          trainingRun={trainingRun}
          activeAlgorithm={activeAlgorithm}
          gestures={gestures}
          trials={trials}
          onClearTrials={() => setTrials([])}
          onNavigate={setActivePage}
        />
      )}
      {activePage === 'caregiver' && (
        <CaregiverDashboardPage
          requests={requests}
          gestures={gestures}
          onAcknowledge={handleAcknowledge}
          onCreateManual={(gestureId) => {
            handleCreateRequest(gestureId, 'manual', null);
          }}
        />
      )}
      {activePage === 'history' && (
        <RequestHistoryPage
          requests={requests}
          gestures={gestures}
          onAcknowledge={handleAcknowledge}
          onClearHistory={() => setRequests([])}
        />
      )}
      {activePage === 'settings' && (
        <SettingsPage
          gestures={gestures}
          settings={settings}
          onUpdateGestures={setGestures}
          onUpdateSettings={setSettings}
          onResetAllData={handleResetAllData}
        />
      )}
    </Layout>
  );
}
