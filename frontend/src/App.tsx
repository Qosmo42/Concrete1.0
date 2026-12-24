import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowLeft,
  BookOpen,
  CheckSquare,
  ChevronDown,
  ChevronsUpDown,
  ChevronRight,
  Database,
  FolderKanban,
  FolderOpen,
  KeyRound,
  Layers,
  LockKeyhole,
  MessageSquare,
  Pencil,
  PanelLeft,
  PanelLeftClose,
  PanelRight,
  PanelRightClose,
  Plus,
  RefreshCw,
  Scale,
  Search,
  Settings,
  SlidersHorizontal,
  Server,
  Sparkles,
} from 'lucide-react';
import {
  OrchestratorApiError,
  OrchestratorEventStreamClient,
  orchestratorApi,
  setUnauthorizedHandler,
} from './orchestratorApi';
import {
  buildBrowserEnrollTranscript,
  buildBrowserHandoffTranscript,
  deleteBrowserKeyRecord,
  generateNonExtractableBrowserKey,
  isWebCryptoIdentityAvailable,
  loadBrowserKeyRecord,
  saveBrowserKeyRecord,
  signBrowserTranscript,
} from './deviceCrypto';
import {
  ArtifactSummaryRecord,
  AuthSessionState,
  ConversationMessageRecord,
  ConversationRecord,
  CrossProjectPendingDecisionItem,
  CrossProjectPendingDecisionsResponse,
  FreezeResponse,
  GlobalHoldRecord,
  GrantsResponse,
  HumanDecisionRecord,
  IncidentsResponse,
  LiabilitiesResponse,
  NativeFolderPickResponse,
  OrchestratorEventData,
  ProjectOverviewResponse,
  PromotionsResponse,
  ReconcileSnapshotData,
  RegisteredProjectItem,
  ReviewsResponse,
  RoutingResponse,
  SseConnectionState,
  StreamCheckpointRecord,
  TaskRecord,
  VerificationRecord,
  WorkerStatusResponse,
} from './orchestratorTypes';
import { UnlockScreen } from './components/UnlockScreen';
import { ActiveGenerationState, WorkspaceView } from './components/WorkspaceView';
import { TasksGraphView } from './components/TasksGraphView';
import { SystemGovernanceView } from './components/SystemGovernanceView';
// The model archive is private benchmark tooling. It is absent from the public
// export; when absent, the glob is empty and the archive entry is never shown.
const archiveModules = import.meta.glob<{ BenchmarkArchiveView: React.FC<{ onOpenGuide?: () => void }> }>(
  './benchmark_archive/BenchmarkArchiveView.tsx'
);
const loadArchive = Object.values(archiveModules)[0];
const BenchmarkArchiveView = loadArchive
  ? React.lazy(() => loadArchive().then((m) => ({ default: m.BenchmarkArchiveView })))
  : null;
import { HelpGuideView } from './components/HelpGuideView';
import { ConnectedAccountsView } from './components/ConnectedAccountsView';
import { ProvidersView } from './components/ProvidersView';
import { OnboardingModalMode, ProjectOnboardingModal } from './components/ProjectOnboardingModal';
import { FIRST_RUN_GUIDE_KEY, FirstRunGuide } from './components/FirstRunGuide';
import {
  describeAiAccess,
  describeBackgroundWork,
  describeProviderHealth,
  describeSpend,
  formatSnapshotAge,
  formatUsd,
  SPENDING_POLICY_NOTE,
} from './projectState';
import {
  DecisionsDesk,
  DeskDialog,
  ProjectDetailsPanel,
  ProjectDetailsTab,
  ProjectMark,
  ProjectsDirectoryDesk,
} from './components/ProductDesk';
import { DeciplainLockup } from './components/Identity';
import './productDesk.css';
import {
  CONVERSATION_GROUP_LABEL,
  ConversationGroupKey,
  conversationGroup,
  conversationLabel,
  PLACEHOLDER_TITLE,
  shortRelativeTime,
} from './conversationTitles';
import { ARCHITECT, GUIDE } from './roleNames';

type ActiveTab = 'workspace' | 'projects' | 'decisions' | 'tasks' | 'governance' | 'guide' | 'archive' | 'accounts' | 'providers';
type DeskMenu = 'projects' | 'commands' | 'settings';

// Strictly non-secret UI layout preferences (opaque IDs & pixel widths only; zero auth/token data)
const PREF_LAST_PROJECT_KEY = 'luna_sol_ui_pref_last_project';
const PREF_LAST_CONV_MAP_KEY = 'luna_sol_ui_pref_last_conv_by_project';
const PREF_SIDEBAR_W_KEY = 'luna_sol_ui_pref_sidebar_w';
const PREF_DETAILS_W_KEY = 'luna_sol_ui_pref_details_w';

function readPrefNumber(key: string, fallback: number, min: number, max: number): number {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    const n = Number(raw);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, Math.round(n)));
  } catch {
    return fallback;
  }
}

function writePrefNumber(key: string, val: number): void {
  try {
    window.localStorage.setItem(key, String(Math.round(val)));
  } catch {
    // Non-fatal
  }
}

function readPrefLastProject(): string | null {
  try {
    const val = window.localStorage.getItem(PREF_LAST_PROJECT_KEY);
    return val && val.trim() ? val.trim() : null;
  } catch {
    return null;
  }
}

function writePrefLastProject(projectId: string | null): void {
  try {
    if (projectId) {
      window.localStorage.setItem(PREF_LAST_PROJECT_KEY, projectId);
    } else {
      window.localStorage.removeItem(PREF_LAST_PROJECT_KEY);
    }
  } catch {
    // Non-fatal
  }
}

function readPrefLastConversation(projectId: string): string | null {
  try {
    const raw = window.localStorage.getItem(PREF_LAST_CONV_MAP_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const val = parsed?.[projectId];
    return typeof val === 'string' && val.trim() ? val.trim() : null;
  } catch {
    return null;
  }
}

function writePrefLastConversation(projectId: string, conversationId: string | null): void {
  try {
    const raw = window.localStorage.getItem(PREF_LAST_CONV_MAP_KEY);
    const parsed: Record<string, string> = raw ? (JSON.parse(raw) as Record<string, string>) : {};
    if (conversationId) {
      parsed[projectId] = conversationId;
    } else {
      delete parsed[projectId];
    }
    window.localStorage.setItem(PREF_LAST_CONV_MAP_KEY, JSON.stringify(parsed));
  } catch {
    // Non-fatal
  }
}

export const App: React.FC = () => {
  const [sessionChecked, setSessionChecked] = useState(false);
  const [session, setSession] = useState<AuthSessionState | null>(null);
  const [retryingTrustedUnlock, setRetryingTrustedUnlock] = useState(false);
  const [backendNotice, setBackendNotice] = useState<string | null>(null);
  const authAttemptInFlightRef = useRef(false);
  const focusRetryTimerRef = useRef<number | null>(null);

  const [activeTab, setActiveTab] = useState<ActiveTab>('workspace');
  const [archiveServed, setArchiveServed] = useState(false);
  const archiveAvailable = BenchmarkArchiveView !== null && archiveServed;
  useEffect(() => {
    if (!BenchmarkArchiveView) return;
    let cancelled = false;
    orchestratorApi
      .getServerIdentity()
      .then((identity) => {
        if (!cancelled) setArchiveServed(identity.benchmark_archive_available === true);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);
  const [projects, setProjects] = useState<RegisteredProjectItem[]>([]);
  const [projectsLoaded, setProjectsLoaded] = useState(false);
  const [crossProjectDecisions, setCrossProjectDecisions] =
    useState<CrossProjectPendingDecisionsResponse | null>(null);
  const [deskMenu, setDeskMenu] = useState<DeskMenu | null>(null);
  const [commandQuery, setCommandQuery] = useState('');
  const [controlSection, setControlSection] = useState<'execution' | 'budget' | 'audit'>('execution');

  // Chat-First Layout State: compact collapsible left sidebar, LARGE center chat, collapsed-by-default right Project Details!
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [sidebarWidth, setSidebarWidth] = useState<number>(() => readPrefNumber(PREF_SIDEBAR_W_KEY, 236, 190, 300));
  const [detailsOpen, setDetailsOpen] = useState(false);
  const detailsSheetRef = useRef<HTMLDivElement | null>(null);
  const [renamingConvId, setRenamingConvId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [renameError, setRenameError] = useState<string | null>(null);
  // Guards against a second commit from the blur that follows Enter/Escape unmounting the input.
  const renamingRef = useRef<string | null>(null);
  const [detailsTab, setDetailsTab] = useState<ProjectDetailsTab>('context');
  const [detailsWidth, setDetailsWidth] = useState<number>(() => readPrefNumber(PREF_DETAILS_W_KEY, 372, 310, 540));
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [draggingPane, setDraggingPane] = useState<'sidebar' | 'details' | null>(null);
  const [isNarrowViewport, setIsNarrowViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth <= 1024 : false
  );

  // Details docks beside the chat only when the window is wide enough for both
  // a full reading column and the panel; otherwise it opens as an overlay sheet.
  const [canDockDetails, setCanDockDetails] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1600 : false
  );
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(min-width: 1600px)');
    const sync = () => setCanDockDetails(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  // Overlay details sheet: focus it on open, close on Escape, return focus on close.
  useEffect(() => {
    if (!detailsOpen || (canDockDetails && !isNarrowViewport)) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const raf = window.requestAnimationFrame(() => detailsSheetRef.current?.focus());
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && detailsSheetRef.current && !e.defaultPrevented) {
        e.preventDefault();
        setDetailsOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKey);
      if (previouslyFocused && document.contains(previouslyFocused)) previouslyFocused.focus();
    };
  }, [detailsOpen, canDockDetails, isNarrowViewport]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(max-width: 1024px)');
    const sync = () => setIsNarrowViewport(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    window.addEventListener('resize', sync);
    return () => {
      mq.removeEventListener('change', sync);
      window.removeEventListener('resize', sync);
    };
  }, []);

  const [decisionTarget, setDecisionTarget] = useState<{ projectId: string; id: string | null } | null>(null);
  const [evidenceTarget, setEvidenceTarget] = useState<{ taskId?: string; artifactId?: string }>({});
  const [objectiveDraft, setObjectiveDraft] = useState<{ text: string } | null>(null);
  const [conversationVersion, setConversationVersion] = useState(0);
  const [stopHoldTriggerNonce, setStopHoldTriggerNonce] = useState(0);
  const [detailsWorkerBusy, setDetailsWorkerBusy] = useState(false);
  const freshConversationProjectRef = useRef<string | null>(null);
  const [stateRoot, setStateRoot] = useState<string>('');
  const [operatorKeyPath, setOperatorKeyPath] = useState<string | null>(null);
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);

  // Project onboarding & native KDE Open Folder picker state
  const [onboardingModalOpen, setOnboardingModalOpen] = useState(false);
  const [onboardingMode, setOnboardingMode] = useState<OnboardingModalMode>('new_project');
  const [pendingFolderPick, setPendingFolderPick] = useState<NativeFolderPickResponse | null>(null);
  const [pickingFolder, setPickingFolder] = useState(false);
  const [pickerError, setPickerError] = useState<string | null>(null);

  // Project state (core loaded immediately; secondary lazy-loaded when needed!)
  const [overview, setOverview] = useState<ProjectOverviewResponse | null>(null);
  const [tasks, setTasks] = useState<TaskRecord[]>([]);
  const [artifacts, setArtifacts] = useState<ArtifactSummaryRecord[]>([]);
  const [verifications, setVerifications] = useState<VerificationRecord[]>([]);
  const [reviews, setReviews] = useState<ReviewsResponse | null>(null);
  const [promotions, setPromotions] = useState<PromotionsResponse | null>(null);
  const [decisions, setDecisions] = useState<HumanDecisionRecord[]>([]);
  const [holds, setHolds] = useState<GlobalHoldRecord[]>([]);
  const [routing, setRouting] = useState<RoutingResponse | null>(null);
  const [incidents, setIncidents] = useState<IncidentsResponse | null>(null);
  const [worker, setWorker] = useState<WorkerStatusResponse | null>(null);
  const [liabilities, setLiabilities] = useState<LiabilitiesResponse | null>(null);
  const [grants, setGrants] = useState<GrantsResponse | null>(null);
  const [freeze, setFreeze] = useState<FreezeResponse | null>(null);
  const secondaryLoadedForRef = useRef<string | null>(null);

  const [conversations, setConversations] = useState<ConversationRecord[]>([]);
  const [selectedConversationId, setSelectedConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ConversationMessageRecord[]>([]);
  const [streamCheckpoints, setStreamCheckpoints] = useState<StreamCheckpointRecord[]>([]);

  // Active generation & strict late-chunk cancellation guards
  const [activeGeneration, setActiveGeneration] = useState<ActiveGenerationState | null>(null);
  const cancelledStreamIdsRef = useRef<Set<string>>(new Set());
  const cancelledMessageIdsRef = useRef<Set<string>>(new Set());

  const [loadingProject, setLoadingProject] = useState(false);
  const [loadingSecondary, setLoadingSecondary] = useState(false);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const messagesFetchSeqRef = useRef(0);

  // Real SSE client state
  const [sseState, setSseState] = useState<SseConnectionState>('IDLE');
  const [sseDetail, setSseDetail] = useState<string | null>(null);
  const sseClientRef = useRef<OrchestratorEventStreamClient | null>(null);
  const activeProjectRef = useRef<string | null>(null);
  const activeConversationRef = useRef<string | null>(null);
  const conversationVersionRef = useRef(conversationVersion);

  activeProjectRef.current = selectedProjectId;
  activeConversationRef.current = selectedConversationId;
  conversationVersionRef.current = conversationVersion;

  // First-run guide: opens once when neither Luna nor Sol has a model yet (until finished or skipped here).
  const [firstRunOpen, setFirstRunOpen] = useState(false);
  useEffect(() => {
    if (!session?.authenticated) return;
    let seen: string | null = null;
    try {
      seen = window.localStorage.getItem(FIRST_RUN_GUIDE_KEY);
    } catch {
      seen = null;
    }
    if (seen) return;
    let cancelled = false;
    orchestratorApi
      .getIntelligenceSettings()
      .then((s) => {
        if (!cancelled && !s.roles.luna.configured && !s.roles.sol.configured) setFirstRunOpen(true);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [session?.authenticated]);
  const closeFirstRun = useCallback((completed: boolean) => {
    setFirstRunOpen(false);
    try {
      window.localStorage.setItem(FIRST_RUN_GUIDE_KEY, completed ? 'done' : 'skipped');
    } catch {
      // private mode: the guide may simply show again next time
    }
  }, []);

  useEffect(() => {
    if (!session?.authenticated) return;
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'k') return;
      if (document.querySelector('.modal-dialog, dialog[open]')) return;
      event.preventDefault();
      setCommandQuery('');
      setDeskMenu('commands');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [session?.authenticated]);

  // Keyboard resizing for the separators (Arrow keys ±16px, Shift ±48px, Home/End to limits).
  const resizeWithKeyboard = (pane: 'sidebar' | 'details', e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 48 : 16;
    const [min, max] = pane === 'sidebar' ? [190, 300] : [310, 540];
    const current = pane === 'sidebar' ? sidebarWidth : detailsWidth;
    // The sidebar grows to the right; the details panel grows to the left.
    const grow = pane === 'sidebar' ? 'ArrowRight' : 'ArrowLeft';
    const shrink = pane === 'sidebar' ? 'ArrowLeft' : 'ArrowRight';
    let next: number | null = null;
    if (e.key === grow) next = current + step;
    else if (e.key === shrink) next = current - step;
    else if (e.key === 'Home') next = min;
    else if (e.key === 'End') next = max;
    if (next === null) return;
    e.preventDefault();
    next = Math.min(max, Math.max(min, next));
    if (pane === 'sidebar') {
      setSidebarWidth(next);
      writePrefNumber(PREF_SIDEBAR_W_KEY, next);
    } else {
      setDetailsWidth(next);
      writePrefNumber(PREF_DETAILS_W_KEY, next);
    }
  };

  useEffect(() => {
    if (!draggingPane) return;
    const onMove = (e: PointerEvent) => {
      if (draggingPane === 'sidebar') {
        const next = Math.min(300, Math.max(190, Math.round(e.clientX)));
        setSidebarWidth(next);
        writePrefNumber(PREF_SIDEBAR_W_KEY, next);
      } else if (draggingPane === 'details') {
        const maxDetails = Math.max(320, Math.min(540, window.innerWidth - (sidebarOpen ? sidebarWidth : 0) - 420));
        const next = Math.min(maxDetails, Math.max(310, Math.round(window.innerWidth - e.clientX)));
        setDetailsWidth(next);
        writePrefNumber(PREF_DETAILS_W_KEY, next);
      }
    };
    const onUp = () => setDraggingPane(null);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [draggingPane, sidebarOpen, sidebarWidth]);

  useEffect(() => {
    if (activeTab !== 'workspace' || loadingProject || decisionTarget?.projectId !== selectedProjectId) return;
    const frame = requestAnimationFrame(() => {
      const target =
        document.getElementById(decisionTarget.id ? `workspace-decision-${decisionTarget.id}` : 'workspace-hold') ||
        document.getElementById('workspace-decisions');
      if (target) {
        target.scrollIntoView({ block: 'nearest' });
        target.focus({ preventScroll: true });
      }
      setDecisionTarget(null);
    });
    return () => cancelAnimationFrame(frame);
  }, [activeTab, decisionTarget, loadingProject, selectedProjectId]);

  const clearSensitiveSessionState = useCallback((notice: string | null) => {
    if (sseClientRef.current) {
      sseClientRef.current.close();
      sseClientRef.current = null;
    }
    setSession({ authenticated: false, actor_id: null, can_auto_sign_operator_proof: false });
    setBackendNotice(notice);
    setProjects([]);
    setCrossProjectDecisions(null);
    setDeskMenu(null);
    setProjectsLoaded(false);
    setActiveTab('workspace');
    setObjectiveDraft(null);
    setDecisionTarget(null);
    setEvidenceTarget({});
    setDetailsOpen(false);
    setActiveGeneration(null);
    cancelledStreamIdsRef.current.clear();
    cancelledMessageIdsRef.current.clear();
    secondaryLoadedForRef.current = null;
    freshConversationProjectRef.current = null;
    setStateRoot('');
    setOperatorKeyPath(null);
    setSelectedProjectId(null);
    setOverview(null);
    setTasks([]);
    setArtifacts([]);
    setVerifications([]);
    setReviews(null);
    setPromotions(null);
    setDecisions([]);
    setHolds([]);
    setRouting(null);
    setIncidents(null);
    setWorker(null);
    setLiabilities(null);
    setGrants(null);
    setFreeze(null);
    setConversations([]);
    setSelectedConversationId(null);
    setMessages([]);
    setStreamCheckpoints([]);
    setPendingFolderPick(null);
    setOnboardingModalOpen(false);
    setErrorBanner(null);
    setPickerError(null);
    setSseDetail(null);
    setSseState('OFFLINE');
  }, []);

  const handleSessionLost = useCallback(() => {
    clearSensitiveSessionState(
      'Your local session ended, expired, or was revoked. Re-open from the Deciplain launcher or paste a fresh terminal unlock token.'
    );
  }, [clearSensitiveSessionState]);

  useEffect(() => {
    setUnauthorizedHandler(handleSessionLost);
    return () => setUnauthorizedHandler(null);
  }, [handleSessionLost]);

  // Dual-bound trusted-device handoff & session probe (unchanged security boundary)
  const attemptSessionAndHandoff = useCallback(async (opts?: { isInitial?: boolean }): Promise<boolean> => {
    if (authAttemptInFlightRef.current) return false;
    authAttemptInFlightRef.current = true;
    if (!opts?.isInitial) setRetryingTrustedUnlock(true);
    try {
      const s = await orchestratorApi.getSession();
      if (s.authenticated) {
        setSession(s);
        setBackendNotice(null);
        return true;
      }
      if (!s.explicitly_locked) {
        let revokedDevice = false;
        try {
          const keyRec = await loadBrowserKeyRecord();
          if (keyRec && keyRec.origin === window.location.origin) {
            try {
              const ch = await orchestratorApi.requestDeviceHandoffChallenge(keyRec.browser_key_id);
              const transcript = buildBrowserHandoffTranscript(
                ch.handoff_id,
                ch.device_id,
                ch.browser_key_id,
                window.location.origin,
                ch.browser_nonce_b64
              );
              const sigB64 = await signBrowserTranscript(keyRec.privateKey, transcript);
              const handoffSess = await orchestratorApi.completeDeviceHandoff({
                handoff_id: ch.handoff_id,
                browser_key_id: ch.browser_key_id,
                signature_b64: sigB64,
              });
              if (handoffSess.authenticated) {
                setSession(handoffSess);
                setBackendNotice(null);
                return true;
              }
            } catch (handoffErr: unknown) {
              if (handoffErr instanceof OrchestratorApiError && handoffErr.detail.includes('DEVICE_REVOKED')) {
                revokedDevice = true;
                await deleteBrowserKeyRecord(keyRec.browser_key_id);
                setSession({ authenticated: false, actor_id: null, can_auto_sign_operator_proof: false });
                setBackendNotice('This trusted device was revoked. Use emergency recovery or open Deciplain again from your applications menu.');
                return false;
              }
            }
          }
        } catch {
          // Fail closed cleanly
        }

        if (!revokedDevice && isWebCryptoIdentityAvailable()) {
          let generatedKeyId: string | null = null;
          try {
            const aCh = await orchestratorApi.beginAutoEnroll();
            const gen = await generateNonExtractableBrowserKey();
            generatedKeyId = gen.browserKeyId;
            await saveBrowserKeyRecord({
              slot: 'primary',
              browser_key_id: gen.browserKeyId,
              device_id: aCh.device_id,
              origin: window.location.origin,
              created_at_iso: new Date().toISOString(),
              privateKey: gen.privateKey,
              publicKey: gen.publicKey,
            });
            const enrollTranscript = buildBrowserEnrollTranscript(
              aCh.device_id,
              gen.browserKeyId,
              window.location.origin,
              aCh.enroll_nonce_b64
            );
            const popSigB64 = await signBrowserTranscript(gen.privateKey, enrollTranscript);
            const autoSess = await orchestratorApi.completeAutoEnroll({
              challenge_id: aCh.challenge_id,
              device_id: aCh.device_id,
              browser_key_id: gen.browserKeyId,
              browser_public_key_spki_b64: gen.publicKeySpkiB64,
              pop_signature_b64: popSigB64,
            });
            if (autoSess.authenticated) {
              setSession(autoSess);
              setBackendNotice(null);
              return true;
            }
          } catch {
            if (generatedKeyId) {
              await deleteBrowserKeyRecord(generatedKeyId).catch(() => undefined);
            }
          }
        }
      }
      setSession(s);
      if (s.explicitly_locked) {
        setBackendNotice(
          'Workspace is locked. Open Deciplain from your applications menu to unlock automatically, or use emergency recovery.'
        );
      }
      return false;
    } catch (err: unknown) {
      setSession({ authenticated: false, actor_id: null, can_auto_sign_operator_proof: false });
      if (err instanceof OrchestratorApiError) setBackendNotice(err.detail);
      else if (err instanceof Error) setBackendNotice(err.message);
      return false;
    } finally {
      authAttemptInFlightRef.current = false;
      if (!opts?.isInitial) setRetryingTrustedUnlock(false);
      setSessionChecked(true);
    }
  }, []);

  useEffect(() => {
    void attemptSessionAndHandoff({ isInitial: true });
  }, [attemptSessionAndHandoff]);

  useEffect(() => {
    if (!sessionChecked || session?.authenticated) return;
    const scheduleRecheck = () => {
      if (document.visibilityState === 'hidden') return;
      if (focusRetryTimerRef.current !== null) window.clearTimeout(focusRetryTimerRef.current);
      focusRetryTimerRef.current = window.setTimeout(() => {
        focusRetryTimerRef.current = null;
        void attemptSessionAndHandoff();
      }, 600);
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') scheduleRecheck();
    };
    window.addEventListener('focus', scheduleRecheck);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('focus', scheduleRecheck);
      document.removeEventListener('visibilitychange', handleVisibility);
      if (focusRetryTimerRef.current !== null) {
        window.clearTimeout(focusRetryTimerRef.current);
        focusRetryTimerRef.current = null;
      }
    };
  }, [sessionChecked, session?.authenticated, attemptSessionAndHandoff]);

  // Fast project registry load (never runs heavy /freeze check unless explicitly requested!)
  const loadProjects = useCallback(async (opts?: { includeFreeze?: boolean }) => {
    try {
      const [projRes, crossDecRes, freezeRes] = await Promise.all([
        orchestratorApi.listProjects(),
        orchestratorApi.listCrossProjectPendingDecisions().catch(() => null),
        opts?.includeFreeze ? orchestratorApi.getFreeze().catch(() => null) : Promise.resolve(null),
      ]);
      setProjects(projRes.projects);
      setCrossProjectDecisions(crossDecRes);
      setStateRoot(projRes.state_root || '');
      setOperatorKeyPath(projRes.operator_key_path ?? null);
      if (freezeRes) setFreeze(freezeRes);
      setSelectedProjectId((prev) => {
        if (prev && projRes.projects.some((p) => p.project_id === prev)) return prev;
        const savedProj = readPrefLastProject();
        if (savedProj && projRes.projects.some((p) => p.project_id === savedProj)) return savedProj;
        return projRes.projects[0]?.project_id ?? null;
      });
    } catch (err: unknown) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to load project registry.');
    } finally {
      setProjectsLoaded(true);
    }
  }, []);

  useEffect(() => {
    if (session?.authenticated) {
      void loadProjects({ includeFreeze: true });
    }
  }, [session?.authenticated, loadProjects]);

  // Secondary project-management data (lazy-loaded ONLY when Project Details / Tasks / Controls / Decisions are needed!)
  const loadProjectSecondary = useCallback(async (projectId: string) => {
    setLoadingSecondary(true);
    try {
      const [
        taskRes,
        artRes,
        verRes,
        revRes,
        promRes,
        decRes,
        holdRes,
        rtRes,
        incRes,
        wrkRes,
        liabRes,
        grRes,
      ] = await Promise.all([
        orchestratorApi.getTasks(projectId),
        orchestratorApi.getArtifacts(projectId),
        orchestratorApi.getVerifications(projectId),
        orchestratorApi.getReviews(projectId),
        orchestratorApi.getPromotions(projectId),
        orchestratorApi.getDecisions(projectId),
        orchestratorApi.getHolds(projectId),
        orchestratorApi.getRouting(projectId),
        orchestratorApi.getIncidents(projectId),
        orchestratorApi.getWorker(projectId),
        orchestratorApi.getLiabilities(projectId),
        orchestratorApi.getGrants(projectId),
      ]);
      if (activeProjectRef.current !== projectId) return;
      secondaryLoadedForRef.current = projectId;
      setTasks(taskRes.tasks);
      setArtifacts(artRes.artifacts);
      setVerifications(verRes.verifications);
      setReviews(revRes);
      setPromotions(promRes);
      setDecisions(decRes.decisions);
      setHolds(holdRes.holds);
      setRouting(rtRes);
      setIncidents(incRes);
      setWorker(wrkRes);
      setLiabilities(liabRes);
      setGrants(grRes);
    } catch {
      // Non-fatal for chat
    } finally {
      if (activeProjectRef.current === projectId) {
        setLoadingSecondary(false);
      }
    }
  }, []);

  // Fast 2-request core load on opening a project (keeps chat-first startup snappy!)
  const loadProjectCore = useCallback(
    async (projectId: string) => {
      setLoadingProject(true);
      setErrorBanner(null);
      try {
        const [ovRes, convRes] = await Promise.all([
          orchestratorApi.getProjectOverview(projectId),
          orchestratorApi.listConversations(projectId),
        ]);
        if (activeProjectRef.current !== projectId) return;
        setOverview(ovRes);
        setRouting(ovRes.routing);
        setConversations(convRes.conversations);
        setSelectedConversationId((prev) => {
          if (prev && convRes.conversations.some((c) => c.conversation_id === prev)) return prev;
          if (freshConversationProjectRef.current === projectId) return null;
          const savedConv = readPrefLastConversation(projectId);
          if (savedConv && convRes.conversations.some((c) => c.conversation_id === savedConv)) return savedConv;
          return convRes.conversations[0]?.conversation_id ?? null;
        });
        // Only fetch pending decisions / holds immediately if overview shows something active!
        if (ovRes.pending_human_decisions_count > 0 || ovRes.active_global_hold !== null) {
          const [decRes, holdRes] = await Promise.all([
            orchestratorApi.getDecisions(projectId),
            orchestratorApi.getHolds(projectId),
          ]);
          if (activeProjectRef.current === projectId) {
            setDecisions(decRes.decisions);
            setHolds(holdRes.holds);
          }
        }
      } catch (err: unknown) {
        if (activeProjectRef.current === projectId) {
          setErrorBanner(err instanceof Error ? err.message : 'Unable to load project data.');
        }
      } finally {
        if (activeProjectRef.current === projectId) {
          setLoadingProject(false);
        }
      }
    },
    []
  );

  const loadOverviewOnly = useCallback(async (projectId: string) => {
    try {
      const ovRes = await orchestratorApi.getProjectOverview(projectId);
      if (activeProjectRef.current !== projectId) return;
      setOverview(ovRes);
      setRouting(ovRes.routing);
      if (ovRes.pending_human_decisions_count > 0 || ovRes.active_global_hold !== null) {
        const [decRes, holdRes] = await Promise.all([
          orchestratorApi.getDecisions(projectId),
          orchestratorApi.getHolds(projectId),
        ]);
        if (activeProjectRef.current === projectId) {
          setDecisions(decRes.decisions);
          setHolds(holdRes.holds);
        }
      }
    } catch {
      // Non-fatal
    }
  }, []);

  const selectProject = useCallback((projectId: string | null) => {
    if (projectId === activeProjectRef.current) {
      setErrorBanner(null);
      return;
    }
    activeProjectRef.current = projectId;
    activeConversationRef.current = null;
    freshConversationProjectRef.current = null;
    secondaryLoadedForRef.current = null;
    setSelectedProjectId(projectId);
    setSelectedConversationId(null);
    setActiveGeneration(null);
    setOverview(null);
    setTasks([]);
    setArtifacts([]);
    setVerifications([]);
    setReviews(null);
    setPromotions(null);
    setDecisions([]);
    setHolds([]);
    setRouting(null);
    setIncidents(null);
    setWorker(null);
    setLiabilities(null);
    setGrants(null);
    setConversations([]);
    setObjectiveDraft(null);
    setEvidenceTarget({});
    setMessages([]);
    setStreamCheckpoints([]);
    setLoadingProject(Boolean(projectId));
    setLoadingMessages(false);
    setErrorBanner(null);
  }, []);

  useEffect(() => {
    if (!session?.authenticated || !selectedProjectId) return;
    writePrefLastProject(selectedProjectId);
    setMessages([]);
    setStreamCheckpoints([]);
    setSelectedConversationId(null);
    setLoadingMessages(false);
    void loadProjectCore(selectedProjectId);
  }, [session?.authenticated, selectedProjectId, loadProjectCore]);

  // Lazy-load secondary project data ONLY when the user opens Project Details, Tasks, or Project Controls!
  useEffect(() => {
    if (!session?.authenticated || !selectedProjectId) return;
    const needsSecondary = detailsOpen || activeTab === 'tasks' || activeTab === 'governance';
    if (needsSecondary && secondaryLoadedForRef.current !== selectedProjectId) {
      void loadProjectSecondary(selectedProjectId);
    }
  }, [session?.authenticated, selectedProjectId, detailsOpen, activeTab, loadProjectSecondary]);

  useEffect(() => {
    if (session?.authenticated && selectedProjectId && selectedConversationId) {
      writePrefLastConversation(selectedProjectId, selectedConversationId);
    }
  }, [session?.authenticated, selectedProjectId, selectedConversationId]);

  const loadConversationMessages = useCallback(async (projectId: string, conversationId: string) => {
    const fetchSeq = ++messagesFetchSeqRef.current;
    setLoadingMessages(true);
    try {
      const res = await orchestratorApi.listMessages(projectId, conversationId);
      if (
        messagesFetchSeqRef.current !== fetchSeq ||
        activeProjectRef.current !== projectId ||
        activeConversationRef.current !== conversationId
      ) {
        return;
      }
      // Preserve locally stopped freeze against any stale snapshot race
      const reconciledMsgs = res.messages.map((m) => {
        if (cancelledMessageIdsRef.current.has(m.message_id) && m.status === 'STREAMING') {
          return { ...m, status: 'CANCELLED_UI_ONLY' };
        }
        return m;
      });
      setMessages(reconciledMsgs);
      setStreamCheckpoints(res.stream_checkpoints);
    } catch (err: unknown) {
      if (
        messagesFetchSeqRef.current === fetchSeq &&
        activeProjectRef.current === projectId &&
        activeConversationRef.current === conversationId
      ) {
        setErrorBanner(err instanceof Error ? err.message : 'Unable to load conversation messages.');
      }
    } finally {
      if (
        messagesFetchSeqRef.current === fetchSeq &&
        activeProjectRef.current === projectId &&
        (activeConversationRef.current === conversationId || activeConversationRef.current === null)
      ) {
        setLoadingMessages(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!session?.authenticated || !selectedProjectId || !selectedConversationId) {
      setMessages([]);
      setStreamCheckpoints([]);
      setLoadingMessages(false);
      return;
    }
    void loadConversationMessages(selectedProjectId, selectedConversationId);
  }, [session?.authenticated, selectedProjectId, selectedConversationId, loadConversationMessages]);

  // Immediate local state updates when starting or cancelling a generation
  const handleConversationCreated = useCallback((conv: ConversationRecord) => {
    setConversations((prev) => {
      if (prev.some((c) => c.conversation_id === conv.conversation_id)) return prev;
      return [conv, ...prev];
    });
  }, []);

  const handleGenerationStarted = useCallback(
    (info: {
      projectId: string;
      conversationId: string;
      ownerMessage: ConversationMessageRecord;
      replyMessage: ConversationMessageRecord;
      streamCheckpoint: StreamCheckpointRecord | null;
      generationId: string | null;
      streamId: string | null;
      isStreaming: boolean;
      supersededFromSeq?: number | null;
    }) => {
      if (activeProjectRef.current !== info.projectId) return;
      // Invalidate any earlier empty-thread fetch (e.g., right after createConversation)
      messagesFetchSeqRef.current += 1;
      setLoadingMessages(false);
      if (info.streamId) {
        cancelledStreamIdsRef.current.delete(info.streamId);
      }
      if (info.replyMessage?.message_id) {
        cancelledMessageIdsRef.current.delete(info.replyMessage.message_id);
      }

      setMessages((prev) => {
        let next = prev;
        if (typeof info.supersededFromSeq === 'number') {
          const cutoff = info.supersededFromSeq;
          next = next.map((m) =>
            m.seq >= cutoff && !m.metadata?.superseded
              ? { ...m, metadata: { ...(m.metadata || {}), superseded: true } }
              : m
          );
        }
        const upsert = (list: ConversationMessageRecord[], item: ConversationMessageRecord) => {
          const idx = list.findIndex((x) => x.message_id === item.message_id);
          if (idx >= 0) {
            const copy = [...list];
            copy[idx] = item;
            return copy;
          }
          return [...list, item];
        };
        next = upsert(next, info.ownerMessage);
        next = upsert(next, info.replyMessage);
        return next;
      });

      if (info.streamCheckpoint) {
        const ckpt = info.streamCheckpoint;
        setStreamCheckpoints((prev) => {
          const idx = prev.findIndex((c) => c.stream_id === ckpt.stream_id);
          if (idx >= 0) {
            const copy = [...prev];
            copy[idx] = ckpt;
            return copy;
          }
          return [...prev, ckpt];
        });
      }

      if (info.isStreaming) {
        setActiveGeneration({
          generationId: info.generationId,
          streamId: info.streamId,
          messageId: info.replyMessage.message_id,
          conversationId: info.conversationId,
          projectId: info.projectId,
          startedAtMs: performance.now(),
        });
      } else {
        setActiveGeneration(null);
      }
    },
    []
  );

  const handleGenerationStoppedLocally = useCallback(
    (info: {
      projectId: string;
      conversationId: string;
      streamId: string | null;
      messageId: string | null;
    }) => {
      if (info.streamId) cancelledStreamIdsRef.current.add(info.streamId);
      if (info.messageId) cancelledMessageIdsRef.current.add(info.messageId);

      setActiveGeneration((prev) => {
        if (!prev) return null;
        if (
          prev.projectId === info.projectId &&
          prev.conversationId === info.conversationId &&
          (!info.streamId || !prev.streamId || prev.streamId === info.streamId)
        ) {
          return null;
        }
        return prev;
      });

      setStreamCheckpoints((prev) =>
        prev.map((c) => {
          const matches =
            (info.streamId && c.stream_id === info.streamId) ||
            (info.messageId && c.message_id === info.messageId) ||
            (c.conversation_id === info.conversationId && c.status === 'ACTIVE');
          if (!matches) return c;
          cancelledStreamIdsRef.current.add(c.stream_id);
          cancelledMessageIdsRef.current.add(c.message_id);
          return {
            ...c,
            status: 'ABORTED_UI_DETACHED',
            ui_stop_requested: true,
            upstream_confirmed_terminated: false,
          };
        })
      );

      setMessages((prev) =>
        prev.map((m) => {
          const matches =
            (info.messageId && m.message_id === info.messageId) ||
            (m.conversation_id === info.conversationId && m.status === 'STREAMING');
          if (!matches) return m;
          cancelledMessageIdsRef.current.add(m.message_id);
          return {
            ...m,
            status: 'CANCELLED_UI_ONLY',
            metadata: {
              ...(m.metadata || {}),
              ui_stop_requested: true,
              cancelled_by_owner: true,
              upstream_confirmed_terminated: false,
            },
          };
        })
      );
    },
    []
  );

  // Real SSE Event Subscription with instant push delivery + strict late-chunk immunity!
  useEffect(() => {
    if (sseClientRef.current) {
      sseClientRef.current.close();
      sseClientRef.current = null;
    }
    setSseDetail(null);

    if (!session?.authenticated || !selectedProjectId) {
      setSseState('IDLE');
      return;
    }

    const boundProject = selectedProjectId;
    const boundConv = selectedConversationId;

    const client = new OrchestratorEventStreamClient({
      projectId: boundProject,
      conversationId: boundConv,
      onStatusChange: (state, detail) => {
        if (activeProjectRef.current !== boundProject) return;
        setSseState(state);
        setSseDetail(detail ?? null);
      },
      onUnauthorized: handleSessionLost,
      onSnapshot: (snap: ReconcileSnapshotData) => {
        if (activeProjectRef.current !== boundProject) return;
        if (boundConv && snap.conversation_id !== boundConv) return;
        const safeCkpts = snap.stream_checkpoints.map((ck) => {
          if (cancelledStreamIdsRef.current.has(ck.stream_id) || cancelledMessageIdsRef.current.has(ck.message_id)) {
            return { ...ck, status: 'ABORTED_UI_DETACHED', ui_stop_requested: true, upstream_confirmed_terminated: false };
          }
          return ck;
        });
        setStreamCheckpoints(safeCkpts);
        if (safeCkpts.length > 0) {
          // If an active generation already finished while SSE was reconnecting, clear activeGeneration cleanly
          setActiveGeneration((prev) => {
            if (!prev) return null;
            const match = safeCkpts.find(
              (c) => (prev.streamId && c.stream_id === prev.streamId) || (prev.messageId && c.message_id === prev.messageId)
            );
            if (match && match.status !== 'ACTIVE') return null;
            return prev;
          });
          setMessages((prevMsgs) => {
            let changed = false;
            const byMsgId = new Map(safeCkpts.map((c) => [c.message_id, c]));
            const next = prevMsgs.map((m) => {
              const ck = byMsgId.get(m.message_id);
              if (!ck) return m;
              // Strict late-chunk immunity: never lengthen or un-cancel a locally stopped message!
              if (cancelledMessageIdsRef.current.has(m.message_id) || m.status === 'CANCELLED_UI_ONLY') {
                if (m.status !== 'CANCELLED_UI_ONLY') {
                  changed = true;
                  return { ...m, status: 'CANCELLED_UI_ONLY' };
                }
                return m;
              }
              const nextStatus =
                ck.status === 'INTERRUPTED'
                  ? 'INTERRUPTED_PARTIAL'
                  : ck.status === 'ABORTED_UI_DETACHED'
                  ? 'CANCELLED_UI_ONLY'
                  : ck.status === 'COMPLETED'
                  ? 'COMPLETED'
                  : ck.status === 'FAILED'
                  ? 'FAILED'
                  : m.status;
              const nextText =
                ck.accumulated_text.length > m.content_text.length ? ck.accumulated_text : m.content_text;
              if (nextStatus !== m.status || nextText !== m.content_text) {
                changed = true;
                return { ...m, status: nextStatus, content_text: nextText };
              }
              return m;
            });
            return changed ? next : prevMsgs;
          });
        }
      },
      onEvent: (ev: OrchestratorEventData) => {
        if (activeProjectRef.current !== boundProject) return;

        if (ev.event_type === 'STREAM_DELTA' && ev.message_id) {
          const evStreamId = String(ev.payload?.stream_id || '');
          // STRICT LATE-CHUNK GUARD: ignore any chunk for a cancelled stream or message!
          if (
            cancelledMessageIdsRef.current.has(ev.message_id) ||
            (evStreamId && cancelledStreamIdsRef.current.has(evStreamId))
          ) {
            return;
          }
          const deltaText = String(ev.payload?.delta_text || '');
          if (deltaText) {
            setMessages((prev) =>
              prev.map((m) => {
                if (m.message_id !== ev.message_id) return m;
                if (m.status === 'CANCELLED_UI_ONLY') return m;
                return { ...m, content_text: m.content_text + deltaText };
              })
            );
          }
        } else if (ev.event_type === 'LUNA_ESCALATED_TO_SOL' && ev.message_id) {
          const toModelId = String(ev.payload?.to_model_id || 'glm-5.4');
          const fromModelId = String(ev.payload?.from_model_id || '');
          const brief = String(ev.payload?.handoff_brief || '');
          const reason = String(ev.payload?.routing_reason || '');
          const lunaReqId = ev.payload?.luna_provider_request_id ? String(ev.payload.luna_provider_request_id) : null;
          setMessages((prev) =>
            prev.map((m) => {
              if (m.message_id !== ev.message_id) return m;
              if (m.status === 'CANCELLED_UI_ONLY') return m;
              return {
                ...m,
                sender_role: 'sol',
                sender_actor: `sol:${toModelId}`,
                model_id: toModelId,
                metadata: {
                  ...(m.metadata || {}),
                  responsible_role: 'sol',
                  routing_path: 'luna_escalated_to_sol',
                  routing_reason: reason || m.metadata?.routing_reason,
                  delivered_via_luna_bridge: true,
                  bridge_mode: 'LUNA_MODEL_ESCALATION',
                  luna_model_inference_used: true,
                  paid_luna_inference_used: Boolean(ev.payload?.paid_luna_inference_used),
                  handoff_evidence: {
                    escalated: true,
                    luna_model_id: fromModelId || null,
                    luna_provider_request_id: lunaReqId,
                    handoff_brief: brief || null,
                    routing_reason: reason || null,
                  },
                },
              };
            })
          );
        } else if (ev.event_type === 'LUNA_FALLBACK_ACTIVATED' && ev.message_id) {
          const toModelId = String(ev.payload?.to_model_id || '');
          if (toModelId) {
            setMessages((prev) =>
              prev.map((m) => {
                if (m.message_id !== ev.message_id) return m;
                if (m.status === 'CANCELLED_UI_ONLY') return m;
                return {
                  ...m,
                  model_id: toModelId,
                  sender_actor: `luna:${toModelId}`,
                  metadata: {
                    ...(m.metadata || {}),
                    luna_fallback_used: true,
                  },
                };
              })
            );
          }
        } else if (
          [
            'STREAM_COMPLETED',
            'STREAM_INTERRUPTED',
            'STREAM_UI_DETACHED',
            'STREAM_SETTLED_AFTER_UI_DETACH',
            'STREAM_FAILED',
            'STREAM_INTERRUPTED_ON_RESTART',
          ].includes(ev.event_type)
        ) {
          const evStreamId = String(ev.payload?.stream_id || '');
          const evMsgId = ev.message_id || String(ev.payload?.message_id || '');
          if (ev.event_type === 'STREAM_UI_DETACHED' || ev.event_type === 'STREAM_SETTLED_AFTER_UI_DETACH') {
            if (evStreamId) cancelledStreamIdsRef.current.add(evStreamId);
            if (evMsgId) cancelledMessageIdsRef.current.add(evMsgId);
          }
          setActiveGeneration((prev) => {
            if (!prev) return null;
            if (
              (evStreamId && prev.streamId === evStreamId) ||
              (evMsgId && prev.messageId === evMsgId)
            ) {
              return null;
            }
            return prev;
          });
          const targetConv = boundConv || ev.conversation_id || activeConversationRef.current;
          if (targetConv && targetConv === activeConversationRef.current) {
            void loadConversationMessages(boundProject, targetConv);
          }
        } else if (
          ['CONVERSATION_MESSAGE_CREATED', 'CONVERSATION_LIVE_DISABLED_NOTICE'].includes(ev.event_type)
        ) {
          // Only reload if the message isn't already in state (avoids redundant fetch on our own optimistic send!)
          const evMid = ev.message_id;
          if (boundConv && evMid) {
            setMessages((cur) => {
              if (!cur.some((m) => m.message_id === evMid)) {
                void loadConversationMessages(boundProject, boundConv);
              }
              return cur;
            });
          }
        } else if (
          [
            'GLOBAL_HOLD_REQUESTED',
            'GLOBAL_HOLD_ENTERED',
            'GLOBAL_HOLD_CLARIFICATION_TURN',
            'GLOBAL_HOLD_PLAN_PROPOSED',
            'GLOBAL_HOLD_RELEASED',
            'HUMAN_DECISION_RESOLVED',
            'CONVERSATION_CREATED',
            'PROJECT_POLICY_ACTIVATED',
            'PROJECT_POLICY_PAUSED',
            'PROJECT_POLICY_ACTIVE',
            'PROJECT_POLICY_REVOKED',
            'WORKER_STARTED',
            'WORKER_STATE_CHANGED',
            'WORKER_RUNNING',
            'WORKER_PAUSED',
            'WORKER_STOPPED',
            'WORKSPACE_ACCESS_UPDATED',
          ].includes(ev.event_type)
        ) {
          if (
            [
              'WORKSPACE_ACCESS_UPDATED',
              'GLOBAL_HOLD_REQUESTED',
              'GLOBAL_HOLD_ENTERED',
              'GLOBAL_HOLD_RELEASED',
              'HUMAN_DECISION_RESOLVED',
              'WORKER_STARTED',
              'WORKER_STATE_CHANGED',
              'WORKER_RUNNING',
              'WORKER_PAUSED',
              'WORKER_STOPPED',
            ].includes(ev.event_type)
          ) {
            void loadProjects();
          }
          if (
            boundConv &&
            ['GLOBAL_HOLD_ENTERED', 'GLOBAL_HOLD_PLAN_PROPOSED', 'GLOBAL_HOLD_RELEASED'].includes(ev.event_type)
          ) {
            void loadConversationMessages(boundProject, boundConv);
          }
          void loadProjectCore(boundProject);
          if (secondaryLoadedForRef.current === boundProject) {
            void loadProjectSecondary(boundProject);
          }
        }
      },
    });

    sseClientRef.current = client;
    client.start();

    return () => {
      client.close();
      if (sseClientRef.current === client) {
        sseClientRef.current = null;
      }
    };
  }, [
    session?.authenticated,
    selectedProjectId,
    selectedConversationId,
    handleSessionLost,
    loadConversationMessages,
    loadProjectCore,
    loadProjectSecondary,
    loadProjects,
  ]);

  const handleRefreshAll = useCallback(async () => {
    if (!selectedProjectId) {
      await loadProjects();
      return;
    }
    await Promise.all([
      loadProjects(),
      loadProjectCore(selectedProjectId),
      secondaryLoadedForRef.current === selectedProjectId || detailsOpen || activeTab === 'governance' || activeTab === 'tasks'
        ? loadProjectSecondary(selectedProjectId)
        : Promise.resolve(),
      selectedConversationId
        ? loadConversationMessages(selectedProjectId, selectedConversationId)
        : Promise.resolve(),
    ]);
  }, [
    selectedProjectId,
    selectedConversationId,
    detailsOpen,
    activeTab,
    loadProjects,
    loadProjectCore,
    loadProjectSecondary,
    loadConversationMessages,
  ]);

  const handleDetailsWorkerAction = useCallback(
    async (action: 'start' | 'pause' | 'resume' | 'stop') => {
      if (!selectedProjectId || detailsWorkerBusy) return;
      setDetailsWorkerBusy(true);
      setErrorBanner(null);
      try {
        if (action === 'start') {
          const stepUp = await orchestratorApi.createSignedStepUpAssertion('worker_start', selectedProjectId);
          const approvedAgents =
            !overview?.registry_entry.read_only_workspace && overview?.has_verification_contract
              ? overview?.active_policy?.approved_external_agents || []
              : [];
          const primaryAgent = approvedAgents[0] || 'none';
          const fallbackAgents = approvedAgents.slice(1);
          await orchestratorApi.startProjectWorker(selectedProjectId, {
            mode: 'live',
            external_agent: primaryAgent,
            external_agent_fallback: fallbackAgents,
            auto_handoff: fallbackAgents.length > 0,
            step_up: stepUp,
          });
        } else {
          await orchestratorApi.controlProjectWorker(selectedProjectId, action);
        }
        await Promise.all([loadProjectCore(selectedProjectId), loadProjectSecondary(selectedProjectId)]);
      } catch (err: unknown) {
        setErrorBanner(err instanceof Error ? err.message : `Unable to ${action} background worker.`);
      } finally {
        setDetailsWorkerBusy(false);
      }
    },
    [selectedProjectId, detailsWorkerBusy, overview, loadProjectCore, loadProjectSecondary]
  );

  const handleWorkspaceCreated = useCallback(
    async (project: RegisteredProjectItem) => {
      await loadProjects();
      selectProject(project.project_id);
      setActiveTab('workspace');
    },
    [loadProjects, selectProject]
  );

  const handleStartOpenFolder = useCallback(async () => {
    setPickingFolder(true);
    setPickerError(null);
    try {
      const res = await orchestratorApi.pickLocalFolder();
      if (res.cancelled) return;
      setPendingFolderPick(res);
      setOnboardingMode('open_folder');
      setOnboardingModalOpen(true);
    } catch (err: unknown) {
      if (err instanceof OrchestratorApiError && err.status === 503) {
        setPickerError(
          'The system folder picker is unavailable in this session. Register a folder via the Terminal CLI tab.'
        );
        setPendingFolderPick(null);
        setOnboardingMode('cli');
        setOnboardingModalOpen(true);
      } else if (err instanceof OrchestratorApiError) {
        setPickerError(err.detail);
      } else if (err instanceof Error) {
        setPickerError(err.message);
      } else {
        setPickerError('Unable to open the local desktop folder picker.');
      }
    } finally {
      setPickingFolder(false);
    }
  }, []);

  const handleOpenOnboardingModal = useCallback((mode: OnboardingModalMode) => {
    setPendingFolderPick(null);
    setPickerError(null);
    setOnboardingMode(mode);
    setOnboardingModalOpen(true);
  }, []);

  const handleLogout = async () => {
    if (sseClientRef.current) {
      sseClientRef.current.close();
      sseClientRef.current = null;
    }
    try {
      await orchestratorApi.logout();
    } catch {
      // Clear local state regardless
    }
    clearSensitiveSessionState(
      'Session locked across all open tabs. Re-open from the Deciplain desktop launcher or paste a fresh single-use terminal unlock token.'
    );
  };

  if (!sessionChecked) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)', fontSize: 'var(--fs-sm)' }}>
        Checking local session…
      </div>
    );
  }

  if (!session?.authenticated) {
    return (
      <>
        <a href="#main-content" className="skip-link">
          Skip to unlock form
        </a>
        <UnlockScreen
          backendNotice={backendNotice}
          onRetryTrustedUnlock={() => attemptSessionAndHandoff()}
          retryingTrustedUnlock={retryingTrustedUnlock}
          onUnlocked={(s) => {
            setSession(s);
            setBackendNotice(null);
          }}
        />
      </>
    );
  }

  const selectedProject = projects.find((project) => project.project_id === selectedProjectId) || null;
  const activeConversation =
    conversations.find((conversation) => conversation.conversation_id === selectedConversationId) || null;
  const ownerActor = session.actor_id || 'local_owner';
  const latestPolicyStatusUpper = String(overview?.latest_policy_status || '').toUpperCase();
  const standingReady =
    overview?.standing_authorization_ready ??
    (latestPolicyStatusUpper !== 'REVOKED' && latestPolicyStatusUpper !== 'PAUSED');
  const liveEnabled = Boolean(overview?.live_conversation_enabled || standingReady);
  const attention = crossProjectDecisions?.total_attention_count ?? 0;
  const attentionItems = crossProjectDecisions?.items ?? null;
  const projectPendingDecisionsCount = decisions.filter((d) => d.status === 'PENDING').length;
  const activeHold = holds.find((h) => h.status !== 'AUTHORIZED_TO_RESUME') || overview?.active_global_hold || null;
  const unresolvedLiabilitiesCount = overview?.financial_summary.unresolved_liability_count ?? 0;
  const isChatGeneratingNow =
    Boolean(activeGeneration && activeGeneration.projectId === selectedProjectId) ||
    streamCheckpoints.some((s) => s.status === 'ACTIVE');

  const navigate = (tab: ActiveTab) => {
    setDeskMenu(null);
    setMobileNavOpen(false);
    if (tab === 'tasks') setEvidenceTarget({});
    setActiveTab(tab);
  };

  const openProject = (id: string) => {
    selectProject(id);
    setDeskMenu(null);
    setMobileNavOpen(false);
    setActiveTab('workspace');
  };

  const openControls = (section: 'execution' | 'budget' | 'audit' = 'execution') => {
    setControlSection(section);
    if (section === 'audit') {
      void loadProjects({ includeFreeze: true });
    }
    navigate('governance');
  };

  const openEvidence = (taskId?: string, artifactId?: string) => {
    setEvidenceTarget({ taskId, artifactId });
    setDeskMenu(null);
    setMobileNavOpen(false);
    setActiveTab('tasks');
  };

  const newConversation = (projectId: string, text = '') => {
    selectProject(projectId);
    freshConversationProjectRef.current = projectId;
    activeConversationRef.current = null;
    setSelectedConversationId(null);
    setObjectiveDraft(text ? { text } : null);
    setConversationVersion((version) => version + 1);
    setActiveTab('workspace');
    setMobileNavOpen(false);
  };

  const chooseConversation = (conversationId: string | null) => {
    if (activeProjectRef.current !== selectedProjectId || conversationVersionRef.current !== conversationVersion) return;
    freshConversationProjectRef.current = conversationId ? null : selectedProjectId;
    if (conversationId) setObjectiveDraft(null);
    setSelectedConversationId(conversationId);
    setActiveTab('workspace');
    setMobileNavOpen(false);
  };

  const startRename = (conv: ConversationRecord) => {
    setRenameError(null);
    setRenameDraft(conversationLabel(conv));
    renamingRef.current = conv.conversation_id;
    setRenamingConvId(conv.conversation_id);
  };

  const commitRename = async (conv: ConversationRecord) => {
    if (renamingRef.current !== conv.conversation_id) return;
    renamingRef.current = null;
    const title = renameDraft.replace(/\s+/g, ' ').trim().slice(0, 120);
    setRenamingConvId(null);
    if (!title || title === conversationLabel(conv) || !selectedProjectId) return;
    const projectId = selectedProjectId;
    // Optimistic: show the owner's title immediately; roll back if the server refuses.
    const before = conversations;
    setConversations((prev) =>
      prev.map((c) => (c.conversation_id === conv.conversation_id ? { ...c, title, display_title: title } : c))
    );
    try {
      const res = await orchestratorApi.renameConversation(projectId, conv.conversation_id, title);
      if (activeProjectRef.current !== projectId) return;
      setConversations((prev) =>
        prev.map((c) => (c.conversation_id === conv.conversation_id ? { ...c, ...res.conversation } : c))
      );
    } catch (err) {
      if (activeProjectRef.current !== projectId) return;
      setConversations(before);
      setRenameError(err instanceof Error ? err.message : 'Could not rename this conversation.');
    }
  };

  const reviewDecision = (item: CrossProjectPendingDecisionItem) => {
    openProject(item.project_id);
    setDecisionTarget({ projectId: item.project_id, id: item.decision_id });
  };

  const showCommands = () => {
    setCommandQuery('');
    setDeskMenu('commands');
  };

  const commandItems = [
    ...(selectedProject
      ? [
          { name: 'New conversation', detail: selectedProject.label, run: () => newConversation(selectedProject.project_id) },
          {
            name: detailsOpen ? 'Hide Project Details' : 'Open Project Details',
            detail: 'Context, tasks, files, checks, usage & worker controls',
            run: () => {
              setDeskMenu(null);
              setActiveTab('workspace');
              setDetailsOpen((v) => !v);
            },
          },
          { name: 'Tasks & Dependency Graph', detail: selectedProject.label, run: () => navigate('tasks') },
          { name: 'Project controls', detail: 'Background work, AI access & spending, diagnostics', run: () => openControls('execution') },
        ]
      : []),
    { name: 'Projects', detail: 'Switch workspaces or open folder', run: () => navigate('projects') },
    { name: 'Decisions', detail: 'Questions and approvals across projects', run: () => navigate('decisions') },
    { name: 'AI providers', detail: `Provider and model for ${GUIDE} and ${ARCHITECT}: online, free, custom or local`, run: () => navigate('providers') },
    { name: `Set up ${GUIDE} and ${ARCHITECT}`, detail: 'Guided setup: choose where the models run and which ones to use', run: () => { setDeskMenu(null); setFirstRunOpen(true); } },
    { name: 'Connected accounts', detail: 'Codex, Claude Code and Antigravity sign-in, models and quota', run: () => navigate('accounts') },
    { name: 'How it works', detail: `${ARCHITECT}, ${GUIDE}, Codex and Claude Code guide`, run: () => navigate('guide') },
    ...(archiveAvailable
      ? [{ name: 'Model archive', detail: 'Frozen Phase 1 model selection evidence', run: () => navigate('archive') }]
      : []),
    ...projects.map((project) => ({
      name: project.label,
      detail: 'Open project',
      run: () => openProject(project.project_id),
    })),
  ].filter((item) =>
    `${item.name} ${item.detail}`.toLocaleLowerCase().includes(commandQuery.trim().toLocaleLowerCase())
  );

  // Independent status dimensions (never merged into one pill): background work, AI access,
  // project hold / waiting decisions, provider health and spending.
  const workView = describeBackgroundWork(worker ?? overview?.worker ?? null, activeHold);
  const accessView = describeAiAccess(latestPolicyStatusUpper);
  const providerView = describeProviderHealth(overview?.routing ?? routing);
  const spendView = describeSpend(overview);
  const toneToPill: Record<string, { cls: string; dot: string }> = {
    active: { cls: 'ls-header-pill-success', dot: 'status-dot-green' },
    success: { cls: 'ls-header-pill-success', dot: 'status-dot-green' },
    waiting: { cls: 'ls-header-pill-warn', dot: 'status-dot-amber' },
    paused: { cls: 'ls-header-pill-warn', dot: 'status-dot-amber' },
    danger: { cls: 'ls-header-pill-danger', dot: 'status-dot-red' },
    idle: { cls: 'ls-header-pill-subtle', dot: 'status-dot-slate' },
  };
  const workPill = toneToPill[workView.tone] || toneToPill.idle;

  const headerTitle =
    activeTab === 'projects'
      ? 'Projects'
      : activeTab === 'decisions'
      ? 'Decisions'
      : activeTab === 'tasks'
      ? selectedProject ? `${selectedProject.label} · Tasks & Graph` : 'Tasks & Graph'
      : activeTab === 'governance'
      ? 'Project Controls'
      : activeTab === 'guide'
      ? 'How It Works'
      : activeTab === 'archive'
      ? 'Model Archive'
      : activeTab === 'accounts'
      ? 'Connected Accounts'
      : activeTab === 'providers'
      ? 'AI Providers'
      : selectedProject
      ? activeConversation
        ? conversationLabel(activeConversation)
        : PLACEHOLDER_TITLE
      : 'Deciplain';

  const headerSub =
    activeTab === 'workspace' && selectedProject
      ? selectedProject.label
      : null;

  // Compact, collapsible Project & Conversation Sidebar (Chat-First!)
  const sidebarContent = (
    <>
      <div className="ls-brand-row">
        <button
          type="button"
          className="ls-brand-btn"
          onClick={() => navigate('workspace')}
          aria-label="Deciplain — back to your conversation"
        >
          <DeciplainLockup height={24} label={null} />
        </button>
        <div className="ls-brand-actions">
        <button
          type="button"
          className="btn btn-icon"
          aria-label="Settings"
          title="Settings"
          aria-haspopup="dialog"
          onClick={() => setDeskMenu('settings')}
        >
          <Settings size={15} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="btn btn-icon"
          aria-label="Collapse sidebar"
          title="Collapse sidebar"
          onClick={() => {
            if (isNarrowViewport) setMobileNavOpen(false);
            else setSidebarOpen(false);
          }}
        >
          <PanelLeftClose size={15} aria-hidden="true" />
        </button>
        </div>
      </div>

      <div className="ls-sidebar-top-controls">
        {selectedProject ? (
          <div className="ls-sidebar-proj-row">
            <button
              type="button"
              className="ls-project-switcher"
              onClick={() => setDeskMenu('projects')}
              aria-haspopup="dialog"
              data-testid="quick-project-switcher-btn"
              title="Switch active project"
            >
              <span className="ls-project-monogram" aria-hidden="true">
                {Array.from(selectedProject.label.trim())[0]?.toLocaleUpperCase() || 'P'}
              </span>
              <span className="ls-project-meta">
                <span className="ls-project-switcher-name">{selectedProject.label}</span>
                <span className="ls-project-access">
                  {selectedProject.read_only_workspace ? 'Read-only' : 'Scoped writes'}
                </span>
              </span>
              <ChevronsUpDown size={13} color="var(--text-muted)" aria-hidden="true" />
            </button>
            <button
              type="button"
              className="btn btn-icon"
              onClick={() => handleOpenOnboardingModal('new_project')}
              title="New project or open folder"
              aria-label="Add project"
            >
              <FolderOpen size={14} aria-hidden="true" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            style={{ width: '100%' }}
            onClick={() => handleStartOpenFolder()}
          >
            <FolderOpen size={14} aria-hidden="true" />
            <span>Open Folder</span>
          </button>
        )}

        {selectedProject && (
          <button
            type="button"
            className="ls-new-chat-btn"
            onClick={() => newConversation(selectedProject.project_id)}
            data-testid="new-conversation-btn"
          >
            <Plus size={14} aria-hidden="true" />
            <span>New conversation</span>
          </button>
        )}
      </div>

      {/* Primary Scrollable Conversations List */}
      <nav className="ls-sidebar-scroll" aria-label="Conversations">
        {selectedProject && (
          <>
            <div className="ls-conv-list" aria-label="Conversation history" data-testid="sidebar-conversation-list">
              {conversations.length === 0 ? (
                <div className="ls-conv-empty">Your conversations with {GUIDE} and {ARCHITECT} will appear here.</div>
              ) : (
                (['today', 'yesterday', 'week', 'earlier'] as ConversationGroupKey[]).map((group) => {
                  const items = conversations.filter((c) => conversationGroup(c.updated_at_utc) === group);
                  if (items.length === 0) return null;
                  return (
                    <div key={group} className="ls-conv-group" role="group" aria-label={CONVERSATION_GROUP_LABEL[group]}>
                      <div className="ls-sidebar-conv-heading">{CONVERSATION_GROUP_LABEL[group]}</div>
                      {items.map((conv) => {
                        const label = conversationLabel(conv);
                        const isActive = activeTab === 'workspace' && conv.conversation_id === selectedConversationId;
                        if (renamingConvId === conv.conversation_id) {
                          return (
                            <form
                              key={conv.conversation_id}
                              className="ls-conv-row ls-conv-row-editing"
                              onSubmit={(e) => {
                                e.preventDefault();
                                void commitRename(conv);
                              }}
                            >
                              <input
                                autoFocus
                                className="ls-conv-rename-input"
                                aria-label="Conversation name"
                                value={renameDraft}
                                maxLength={120}
                                onChange={(e) => setRenameDraft(e.target.value)}
                                onFocus={(e) => e.currentTarget.select()}
                                onBlur={() => void commitRename(conv)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Escape') {
                                    e.preventDefault();
                                    renamingRef.current = null;
                                    setRenamingConvId(null);
                                  }
                                }}
                                data-testid={`conv-rename-input-${conv.conversation_id}`}
                              />
                            </form>
                          );
                        }
                        return (
                          <div key={conv.conversation_id} className={`ls-conv-item ${isActive ? 'active' : ''}`}>
                            <button
                              type="button"
                              className={`ls-conv-row ${isActive ? 'active' : ''}`}
                              aria-current={isActive ? 'page' : undefined}
                              onClick={() => chooseConversation(conv.conversation_id)}
                              onDoubleClick={() => startRename(conv)}
                              title={label}
                              data-testid={`conv-item-${conv.conversation_id}`}
                            >
                              <span className="ls-conv-label">{label}</span>
                              <span className="ls-conv-time">{shortRelativeTime(conv.updated_at_utc)}</span>
                            </button>
                            <button
                              type="button"
                              className="ls-conv-rename-btn"
                              aria-label={`Rename “${label}”`}
                              title="Rename"
                              onClick={() => startRename(conv)}
                              data-testid={`conv-rename-${conv.conversation_id}`}
                            >
                              <Pencil size={12} aria-hidden="true" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  );
                })
              )}
              {renameError && (
                <div className="ls-conv-error" role="alert">
                  {renameError}
                </div>
              )}
            </div>
          </>
        )}
      </nav>

      {/* Secondary navigation dock */}
      <div className="ls-sidebar-footer ls-dock" role="group" aria-label="Workspace tools">
        <button
          type="button"
          className={`ls-dock-btn ${activeTab === 'projects' ? 'active' : ''}`}
          aria-current={activeTab === 'projects' ? 'page' : undefined}
          onClick={() => navigate('projects')}
          title={`Projects (${projects.length})`}
        >
          <FolderKanban size={16} aria-hidden="true" />
          <span>Projects</span>
        </button>
        <button
          type="button"
          className={`ls-dock-btn ${activeTab === 'decisions' ? 'active' : ''}`}
          aria-current={activeTab === 'decisions' ? 'page' : undefined}
          onClick={() => navigate('decisions')}
          title="Decisions"
          data-testid="cross-project-attention-btn"
        >
          <CheckSquare size={16} aria-hidden="true" />
          <span>Decisions</span>
          {attention > 0 && (
            <span className={`ls-nav-badge ${activeHold ? 'ls-nav-badge-danger' : ''}`}>{attention}</span>
          )}
        </button>
        <button
          type="button"
          className={`ls-dock-btn ${activeTab === 'governance' ? 'active' : ''}`}
          aria-current={activeTab === 'governance' ? 'page' : undefined}
          onClick={() => openControls('execution')}
          title="Project Controls"
          aria-label="Project Controls"
        >
          <SlidersHorizontal size={16} aria-hidden="true" />
          <span>Controls</span>
          {unresolvedLiabilitiesCount > 0 && (
            <span className="ls-nav-badge ls-nav-badge-danger">{unresolvedLiabilitiesCount}</span>
          )}
        </button>
        <button
          type="button"
          className={`ls-dock-btn ${activeTab === 'guide' ? 'active' : ''}`}
          aria-current={activeTab === 'guide' ? 'page' : undefined}
          data-testid="nav-how-it-works-btn"
          onClick={() => navigate('guide')}
          title="How it works"
        >
          <BookOpen size={16} aria-hidden="true" />
          <span>Help</span>
        </button>
      </div>
    </>
  );

  return (
    <div className="ls-app ls-app-chat-first">
      <a href="#main-content" className="skip-link">
        Skip to conversation
      </a>

      <div className="ls-body">
        {/* LEFT — COMPACT COLLAPSIBLE PROJECT & CONVERSATION SIDEBAR */}
        {sidebarOpen && !isNarrowViewport && (
          <>
            <aside
              className="ls-sidebar ls-sidebar-desktop"
              style={{ width: `${sidebarWidth}px` }}
              aria-label="Projects and conversations"
              data-testid="left-sidebar"
            >
              {sidebarContent}
            </aside>
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize sidebar"
              aria-valuenow={sidebarWidth}
              aria-valuemin={190}
              aria-valuemax={300}
              tabIndex={0}
              className={`ls-resizer ${draggingPane === 'sidebar' ? 'dragging' : ''}`}
              onPointerDown={(e) => {
                e.preventDefault();
                setDraggingPane('sidebar');
              }}
              onKeyDown={(e) => resizeWithKeyboard('sidebar', e)}
            />
          </>
        )}

        {/* Mobile / Narrow Left Drawer */}
        {mobileNavOpen && (
          <div className="ls-mobile-drawer-backdrop" onClick={() => setMobileNavOpen(false)}>
            <div className="ls-mobile-drawer-panel" onClick={(e) => e.stopPropagation()}>
              {sidebarContent}
            </div>
          </div>
        )}

        {/* CENTER — LARGE, COMFORTABLE PRIMARY CONVERSATION WORKSPACE */}
        <section className="ls-center" aria-label="Main workspace" data-testid="primary-workspace-stage">
          <header className="ls-center-header ls-chat-topbar">
            <div className="ls-center-header-left">
              {(!sidebarOpen || isNarrowViewport) && (
                <button
                  type="button"
                  className="btn btn-icon"
                  aria-label="Open sidebar"
                  title="Open sidebar"
                  onClick={() => {
                    if (isNarrowViewport) setMobileNavOpen(true);
                    else setSidebarOpen(true);
                  }}
                  data-testid="open-sidebar-btn"
                >
                  <PanelLeft size={16} aria-hidden="true" />
                </button>
              )}

              {activeTab !== 'workspace' && selectedProject && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => navigate('workspace')}
                  data-testid="back-to-chat-btn"
                >
                  <ArrowLeft size={14} aria-hidden="true" />
                  <span>Chat</span>
                </button>
              )}

              <div className="ls-center-titles">
                <h1 className="ls-center-title">{headerTitle}</h1>
                {headerSub && <span className="ls-center-sub">{headerSub}</span>}
              </div>
            </div>

            <div className="ls-center-header-right">
              {sseState === 'OFFLINE' && (
                <button
                  type="button"
                  className="btn btn-amber btn-sm"
                  title={sseDetail || 'Reconnect event stream'}
                  onClick={() => sseClientRef.current?.reconnectNow()}
                >
                  <RefreshCw size={12} aria-hidden="true" />
                  <span>Reconnect</span>
                </button>
              )}

              {freeze && freeze.ok === false && (
                <button
                  type="button"
                  className="ls-header-pill ls-header-pill-danger"
                  onClick={() => openControls('audit')}
                >
                  <AlertTriangle size={12} aria-hidden="true" />
                  <span>Freeze mismatch</span>
                </button>
              )}

              {selectedProject && overview && (
                <div className="ls-status-capsule" role="group" aria-label="Project status">
                  {/* Background work — one meaning only: the project's background worker. */}
                  <button
                    type="button"
                    className={`ls-header-pill ${workPill.cls}`}
                    onClick={() => {
                      if (activeHold) {
                        setActiveTab('workspace');
                        setDecisionTarget({ projectId: selectedProject.project_id, id: null });
                        return;
                      }
                      setDetailsTab('context');
                      setDetailsOpen(true);
                    }}
                    title={
                      activeHold?.status === 'HOLD_REQUESTED'
                        ? workView.detail
                        : activeHold
                        ? 'The project is on hold: no new work is scheduled until you release it. Chat stays available. Click to review.'
                        : `Background work: ${workView.label}. ${workView.detail} Click for status and controls.`
                    }
                    aria-label={`Background work: ${workView.label}. Open project status`}
                    data-testid="project-status-pill"
                  >
                    <span className={`status-dot ${workPill.dot}`} aria-hidden="true" />
                    <span>{workView.label}</span>
                  </button>

                  {/* AI access is a separate policy dimension; only surfaced when it limits something. */}
                  {accessView.state !== 'active' && (
                    <button
                      type="button"
                      className={`ls-header-pill ${accessView.state === 'revoked' ? 'ls-header-pill-danger' : 'ls-header-pill-warn'}`}
                      onClick={() => openControls('budget')}
                      title={`${accessView.detail} Click to manage AI access.`}
                      data-testid="ai-access-pill"
                    >
                      <LockKeyhole size={12} aria-hidden="true" />
                      <span>{accessView.label}</span>
                    </button>
                  )}

                  {projectPendingDecisionsCount > 0 && (
                    <button
                      type="button"
                      className="ls-header-pill ls-header-pill-warn"
                      onClick={() => {
                        setActiveTab('workspace');
                        setDecisionTarget({ projectId: selectedProject.project_id, id: null });
                      }}
                      title="Questions or approvals are waiting for you. Click to review."
                    >
                      <Scale size={12} aria-hidden="true" />
                      <span>{projectPendingDecisionsCount} waiting for you</span>
                    </button>
                  )}

                  {(providerView.tone === 'warn' || providerView.tone === 'danger') && (
                    <button
                      type="button"
                      className={`ls-header-pill ${providerView.tone === 'danger' ? 'ls-header-pill-danger' : 'ls-header-pill-warn'}`}
                      onClick={() => openControls('audit')}
                      title={`${providerView.detail} Click for diagnostics.`}
                      data-testid="provider-health-pill"
                    >
                      <AlertTriangle size={12} aria-hidden="true" />
                      <span>{providerView.label}</span>
                    </button>
                  )}

                  {/* Spending visibility (no caps — 7 Dec decision). Hidden while the Details panel,
                      which shows the full Spending section, is open. */}
                  {!(detailsOpen && activeTab === 'workspace' && canDockDetails && !isNarrowViewport) && (
                  <button
                    type="button"
                    className="ls-header-pill ls-header-pill-subtle ls-header-spend"
                    onClick={() => {
                      setDetailsTab('context');
                      setDetailsOpen(true);
                    }}
                    title={[
                      `Spent on this project: ${formatUsd(spendView.projectMicro, { precise: true })} across ${spendView.calls} paid call${spendView.calls === 1 ? '' : 's'}.`,
                      spendView.unconfirmedCharges > 0
                        ? `${spendView.unconfirmedCharges} charge${spendView.unconfirmedCharges === 1 ? '' : 's'} not yet confirmed by the provider.`
                        : 'All charges reconciled.',
                      spendView.balanceMicro != null
                        ? `Provider balance ${formatUsd(spendView.balanceMicro, { precise: true })} (checked ${formatSnapshotAge(spendView.balance?.observed_at_utc)}).`
                        : 'Provider balance not reported.',
                      SPENDING_POLICY_NOTE,
                    ].join('\n')}
                    data-testid="header-spend-pill"
                  >
                    <span>{formatUsd(spendView.projectMicro)} spent</span>
                    {spendView.balanceMicro != null && (
                      <span className="ls-header-spend-secondary">· {formatUsd(spendView.balanceMicro)} left</span>
                    )}
                    {spendView.unconfirmedCharges > 0 && (
                      <span className="ls-header-spend-flag" aria-label={`${spendView.unconfirmedCharges} unconfirmed charges`}>
                        ●
                      </span>
                    )}
                  </button>
                  )}
                </div>
              )}

              {!selectedProject && projectPendingDecisionsCount > 0 && (
                <button
                  type="button"
                  className="ls-header-pill ls-header-pill-warn"
                  onClick={() => navigate('decisions')}
                  title="Questions or approvals are waiting for you"
                >
                  <Scale size={12} aria-hidden="true" />
                  <span>{projectPendingDecisionsCount} waiting for you</span>
                </button>
              )}

              <button
                type="button"
                className="btn btn-icon"
                aria-label="Search commands"
                title="Commands (Ctrl+K)"
                onClick={showCommands}
              >
                <Search size={15} aria-hidden="true" />
              </button>

              {selectedProject && activeTab === 'workspace' && (
                <button
                  type="button"
                  className={`btn btn-sm ${detailsOpen ? 'btn-secondary' : 'btn-ghost'}`}
                  aria-expanded={detailsOpen}
                  aria-label={detailsOpen ? 'Collapse project details' : 'Open project details'}
                  title={detailsOpen ? 'Collapse project details' : 'Project details (tasks, files, checks, usage, worker)'}
                  onClick={() => setDetailsOpen((v) => !v)}
                  data-testid="toggle-project-details-btn"
                >
                  {detailsOpen ? <PanelRightClose size={14} aria-hidden="true" /> : <PanelRight size={14} aria-hidden="true" />}
                  <span>Details</span>
                </button>
              )}
            </div>
          </header>

          <main
            id="main-content"
            className={activeTab === 'workspace' ? 'ls-center-chat-host' : 'ls-center-scroll'}
            tabIndex={-1}
          >
            {activeTab === 'workspace' && (
              <WorkspaceView
                key={`${selectedProjectId || 'none'}:${conversationVersion}`}
                initialObjective={objectiveDraft?.text}
                projects={projects}
                stateRoot={stateRoot}
                operatorKeyPath={operatorKeyPath}
                ownerActor={ownerActor}
                selectedProjectId={selectedProjectId}
                onStartOpenFolder={handleStartOpenFolder}
                onOpenOnboardingModal={handleOpenOnboardingModal}
                pickingFolder={pickingFolder}
                pickerError={pickerError}
                overview={overview}
                tasks={tasks}
                decisions={decisions}
                holds={holds}
                selectedConversationId={selectedConversationId}
                onSelectConversation={chooseConversation}
                onConversationCreated={handleConversationCreated}
                messages={messages}
                streamCheckpoints={streamCheckpoints}
                activeGeneration={activeGeneration}
                onGenerationStarted={handleGenerationStarted}
                onGenerationStoppedLocally={handleGenerationStoppedLocally}
                onRefreshAll={handleRefreshAll}
                onRefreshProjects={() => loadProjects()}
                onRefreshOverviewOnly={loadOverviewOnly}
                onNavigateTab={(tab) => {
                  if (tab === 'governance') openControls('budget');
                  else navigate(tab);
                }}
                onOpenModelSetup={() => setFirstRunOpen(true)}
                onOpenProviders={() => navigate('providers')}
                stopHoldTriggerNonce={stopHoldTriggerNonce}
                loadingProject={loadingProject}
                loadingMessages={loadingMessages}
                errorBanner={errorBanner}
              />
            )}

            {activeTab === 'projects' && (
              <ProjectsDirectoryDesk
                projects={projects}
                selectedProjectId={selectedProjectId}
                stateRoot={stateRoot}
                loading={!projectsLoaded}
                openingFolder={pickingFolder}
                error={pickerError || errorBanner}
                onOpenProject={openProject}
                onOpenFolder={handleStartOpenFolder}
                onCreateProject={() => handleOpenOnboardingModal('new_project')}
                onRegister={() => handleOpenOnboardingModal('cli')}
                onRefresh={() => loadProjects()}
              />
            )}

            {activeTab === 'decisions' && (
              <DecisionsDesk
                items={attentionItems}
                loading={!projectsLoaded}
                onReview={reviewDecision}
                onRefresh={() => loadProjects()}
              />
            )}

            {activeTab === 'tasks' && (
              <TasksGraphView
                key={`${selectedProjectId}:${evidenceTarget.taskId || ''}:${evidenceTarget.artifactId || ''}`}
                initialTaskId={evidenceTarget.taskId}
                initialArtifactId={evidenceTarget.artifactId}
                projectId={selectedProjectId}
                projectLabel={selectedProject?.label ?? null}
                tasks={tasks}
                artifacts={artifacts}
                verifications={verifications}
                reviews={reviews}
                promotions={promotions}
                decisions={decisions}
                worker={worker}
                grants={grants}
                activePolicyExternalAgents={overview?.active_policy?.approved_external_agents}
                liveConversationEnabled={liveEnabled}
                hasVerificationContract={overview?.has_verification_contract}
                onReturnToChat={() => navigate('workspace')}
                onOpenControls={() => openControls('execution')}
                onOpenGuide={() => navigate('guide')}
              />
            )}

            {activeTab === 'governance' && (
              <SystemGovernanceView
                key={`${selectedProjectId}:${controlSection}`}
                initialSection={controlSection}
                projectId={selectedProjectId}
                projectLabel={selectedProject?.label ?? null}
                workspacePath={selectedProject?.workspace_path ?? null}
                readOnlyWorkspace={Boolean(selectedProject?.read_only_workspace)}
                stateRoot={stateRoot}
                operatorKeyPath={operatorKeyPath}
                ownerActor={ownerActor}
                session={session}
                routing={routing}
                worker={worker}
                holds={holds}
                decisions={decisions}
                incidents={incidents}
                grants={grants}
                liabilities={liabilities}
                freeze={freeze}
                onRefreshAll={handleRefreshAll}
                onOpenChat={() => navigate('workspace')}
                onOpenGuide={() => navigate('guide')}
              />
            )}

            {activeTab === 'guide' && (
              <HelpGuideView
                selectedProject={selectedProject}
                overview={overview}
                tasks={tasks}
                worker={worker}
                projectsCount={projects.length}
                onNavigate={navigate}
                onStartOpenFolder={handleStartOpenFolder}
                onOpenSetup={() => setFirstRunOpen(true)}
              />
            )}

            {activeTab === 'archive' && archiveAvailable && BenchmarkArchiveView && (
              <React.Suspense fallback={null}>
                <BenchmarkArchiveView onOpenGuide={() => navigate('guide')} />
              </React.Suspense>
            )}

            {activeTab === 'accounts' && <ConnectedAccountsView />}

            {activeTab === 'providers' && <ProvidersView />}
          </main>
        </section>

        {/* RIGHT — COLLAPSIBLE PROJECT DETAILS PANEL (Collapsed by default so Chat dominates!) */}
        {selectedProject && activeTab === 'workspace' && detailsOpen && !isNarrowViewport && canDockDetails && (
          <>
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize project details panel"
              aria-valuenow={detailsWidth}
              aria-valuemin={310}
              aria-valuemax={540}
              tabIndex={0}
              className={`ls-resizer ${draggingPane === 'details' ? 'dragging' : ''}`}
              onPointerDown={(e) => {
                e.preventDefault();
                setDraggingPane('details');
              }}
              onKeyDown={(e) => resizeWithKeyboard('details', e)}
            />
            <div className="ls-details-docked" style={{ width: `${detailsWidth}px`, flexShrink: 0, display: 'flex' }}>
              <ProjectDetailsPanel
                project={selectedProject}
                overview={overview}
                tasks={tasks}
                artifacts={artifacts}
                verifications={verifications}
                decisions={decisions}
                holds={holds}
                reviews={reviews}
                worker={worker}
                loading={loadingSecondary}
                activeTab={detailsTab}
                onSelectTab={setDetailsTab}
                onClose={() => setDetailsOpen(false)}
                onInspectTask={openEvidence}
                onOpenFullTasks={() => navigate('tasks')}
                onOpenControls={openControls}
                onOpenDecisions={() => {
                  setDecisionTarget({ projectId: selectedProject.project_id, id: null });
                }}
                onWorkerAction={handleDetailsWorkerAction}
                workerBusy={detailsWorkerBusy}
                onTriggerStopHold={() => setStopHoldTriggerNonce((n) => n + 1)}
              />
            </div>
          </>
        )}

        {/* Narrow Viewport Slide-Over Project Details Drawer */}
        {selectedProject && activeTab === 'workspace' && detailsOpen && (isNarrowViewport || !canDockDetails) && (
          <div
            className={`ls-mobile-drawer-backdrop${isNarrowViewport ? '' : ' ls-details-sheet-backdrop'}`}
            onClick={() => setDetailsOpen(false)}
          >
            <div
              ref={detailsSheetRef}
              className={`ls-mobile-chat-panel${isNarrowViewport ? '' : ' ls-details-sheet'}`}
              style={isNarrowViewport ? undefined : { width: `min(${detailsWidth}px, 92vw)` }}
              role="dialog"
              aria-modal="true"
              aria-label="Project details"
              tabIndex={-1}
              onClick={(e) => e.stopPropagation()}
            >
              <ProjectDetailsPanel
                project={selectedProject}
                overview={overview}
                tasks={tasks}
                artifacts={artifacts}
                verifications={verifications}
                decisions={decisions}
                holds={holds}
                reviews={reviews}
                worker={worker}
                loading={loadingSecondary}
                activeTab={detailsTab}
                onSelectTab={setDetailsTab}
                onClose={() => setDetailsOpen(false)}
                onInspectTask={openEvidence}
                onOpenFullTasks={() => navigate('tasks')}
                onOpenControls={openControls}
                onOpenDecisions={() => {
                  setDetailsOpen(false);
                  setDecisionTarget({ projectId: selectedProject.project_id, id: null });
                }}
                onWorkerAction={handleDetailsWorkerAction}
                workerBusy={detailsWorkerBusy}
                onTriggerStopHold={() => {
                  setDetailsOpen(false);
                  setStopHoldTriggerNonce((n) => n + 1);
                }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Dialogs (Switch project / Command palette / Settings) */}
      {deskMenu && (
        <DeskDialog
          key={deskMenu}
          title={{
            projects: 'Switch project',
            commands: 'Go to a project or action',
            settings: 'Settings',
          }[deskMenu]}
          onClose={() => setDeskMenu(null)}
        >
          {deskMenu === 'projects' && (
            <div className="desk-menu-list" data-testid="project-switcher-popover">
              {projects.map((project, index) => (
                <button
                  key={project.project_id}
                  type="button"
                  className="desk-menu-row"
                  aria-current={project.project_id === selectedProjectId ? 'true' : undefined}
                  onClick={() => openProject(project.project_id)}
                >
                  <ProjectMark label={project.label} index={index} />
                  <span>
                    <strong>{project.label}</strong>
                    <small>{project.read_only_workspace ? 'Read only' : 'Scoped writes'}</small>
                  </span>
                  <ChevronRight size={15} aria-hidden="true" />
                </button>
              ))}
              <button
                type="button"
                className="desk-menu-row"
                onClick={() => {
                  setDeskMenu(null);
                  void handleStartOpenFolder();
                }}
              >
                <FolderOpen size={16} aria-hidden="true" />
                <strong>Open folder</strong>
              </button>
              <button
                type="button"
                className="desk-menu-row"
                onClick={() => {
                  setDeskMenu(null);
                  handleOpenOnboardingModal('new_project');
                }}
              >
                <Plus size={16} aria-hidden="true" />
                <strong>New isolated sandbox</strong>
              </button>
            </div>
          )}

          {deskMenu === 'commands' && (
            <div className="desk-menu-list desk-command-menu">
              <label className="desk-sr" htmlFor="desk-commands">
                Search commands
              </label>
              <input
                id="desk-commands"
                type="search"
                value={commandQuery}
                onChange={(event) => setCommandQuery(event.target.value)}
                placeholder="Search projects and actions…"
                autoFocus
              />
              {commandItems.length ? (
                commandItems.map((item, index) => (
                  <button type="button" className="desk-menu-row" onClick={item.run} key={`${item.name}-${index}`}>
                    <span>
                      <strong>{item.name}</strong>
                      <small>{item.detail}</small>
                    </span>
                    <ChevronRight size={15} aria-hidden="true" />
                  </button>
                ))
              ) : (
                <p className="desk-empty">No matching projects or actions.</p>
              )}
            </div>
          )}

          {deskMenu === 'settings' && (
            <div className="desk-menu-list">
              <button
                type="button"
                className="desk-menu-row"
                onClick={() => {
                  setDeskMenu(null);
                  setFirstRunOpen(true);
                }}
              >
                <Sparkles size={16} aria-hidden="true" />
                <span>
                  <strong>Guided setup</strong>
                  <small>Choose where {GUIDE} and {ARCHITECT} run and which models they use</small>
                </span>
                <ChevronRight size={15} aria-hidden="true" />
              </button>
              <button type="button" className="desk-menu-row" onClick={() => navigate('providers')}>
                <Server size={16} aria-hidden="true" />
                <span>
                  <strong>AI providers</strong>
                  <small>Provider and model for {GUIDE} and {ARCHITECT}: online, free, custom or local</small>
                </span>
                <ChevronRight size={15} aria-hidden="true" />
              </button>
              <button type="button" className="desk-menu-row" onClick={() => navigate('accounts')}>
                <KeyRound size={16} aria-hidden="true" />
                <span>
                  <strong>Connected accounts</strong>
                  <small>Codex, Claude Code and Antigravity sign-in, models and quota</small>
                </span>
                <ChevronRight size={15} aria-hidden="true" />
              </button>
              <button type="button" className="desk-menu-row" onClick={() => openControls('audit')}>
                <SlidersHorizontal size={16} aria-hidden="true" />
                <span>
                  <strong>Diagnostics</strong>
                  <small>Provider keys, trusted device, model routing and integrity checks</small>
                </span>
                <ChevronRight size={15} aria-hidden="true" />
              </button>
              {selectedProject && (
                <button type="button" className="desk-menu-row" onClick={() => openControls('execution')}>
                  <Database size={16} aria-hidden="true" />
                  <span>
                    <strong>Project Controls</strong>
                    <small>Background work, AI access, spending &amp; workspace access</small>
                  </span>
                  <ChevronRight size={15} aria-hidden="true" />
                </button>
              )}
              <button type="button" className="desk-menu-row" onClick={() => navigate('guide')}>
                <BookOpen size={16} aria-hidden="true" />
                <strong>How it works</strong>
                <ChevronRight size={15} aria-hidden="true" />
              </button>
              {archiveAvailable && (
                <button type="button" className="desk-menu-row" onClick={() => navigate('archive')}>
                  <Archive size={16} aria-hidden="true" />
                  <strong>Model archive</strong>
                  <ChevronRight size={15} aria-hidden="true" />
                </button>
              )}
              <button
                type="button"
                className="desk-menu-row"
                onClick={() => {
                  setDeskMenu(null);
                  void handleLogout();
                }}
              >
                <LockKeyhole size={16} aria-hidden="true" />
                <strong>Lock local session</strong>
              </button>
            </div>
          )}
        </DeskDialog>
      )}

      <ProjectOnboardingModal
        open={onboardingModalOpen}
        initialMode={onboardingMode}
        initialPick={pendingFolderPick}
        onClose={() => {
          setOnboardingModalOpen(false);
          setPendingFolderPick(null);
        }}
        stateRoot={stateRoot}
        onWorkspaceCreated={handleWorkspaceCreated}
        onRefreshProjects={() => loadProjects()}
      />
      {session?.authenticated && (
        <FirstRunGuide
          open={firstRunOpen}
          onClose={closeFirstRun}
          onCreateProject={() => handleOpenOnboardingModal('new_project')}
          onOpenFolder={() => void handleStartOpenFolder()}
          onOpenAccounts={() => navigate('accounts')}
          onOpenProviders={() => navigate('providers')}
        />
      )}
    </div>
  );
};

export default App;
