import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  Bug,
  ChevronRight,
  Lightbulb,
  MessageSquare,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Wrench,
  X,
} from 'lucide-react';
import { AboutSection } from './components/AboutSection.tsx';
import { AdminDashboard } from './components/AdminDashboard.tsx';
import { AuthModal } from './components/AuthModal.tsx';
import { CinematicBackground } from './components/CinematicBackground.tsx';
import { CodeEditor } from './components/CodeEditor.tsx';
import { ConceptTutorPanel } from './components/ConceptTutorPanel.tsx';
import { DebugPanel } from './components/DebugPanel.tsx';
import { ExplanationPanel } from './components/ExplanationPanel.tsx';
import { FixCodePanel } from './components/FixCodePanel.tsx';
import { Header, type ActiveNavSection } from './components/Header.tsx';
import { HeroCodeVisual } from './components/HeroCodeVisual.tsx';
import { LanguageLogos } from './components/LanguageLogos.tsx';
import { MentorChatPanel } from './components/MentorChatPanel.tsx';
import { RevealSection } from './components/RevealSection.tsx';
import { SampleModal } from './components/SampleModal.tsx';
import {
  auth,
  signInWithGooglePopup,
  signOutFirebase,
  testConnection,
} from './lib/firebase.ts';
import {
  requestConceptExplanation,
  requestDebugCode,
  requestExplainCode,
  requestFixCode,
  requestMentorChat,
} from './services/api.ts';
import {
  deleteCloudSnippet,
  fetchCuratedSamples,
  fetchUserSnippets,
  saveSnippetToCloud,
  syncUserSession,
  type CloudSavedSnippet,
} from './services/firestore.ts';
import {
  evaluatePortalEntry,
  type AuthSessionUser,
  type PortalMode,
} from './shared/auth.ts';
import { CODE_SAMPLES, type CodeSample } from './shared/samples.ts';
import type {
  ChatMessage,
  CodeAnalysisResult,
  ConceptTutorResult,
  DebugAnalysisResult,
  FixCodeResult,
  FixMode,
  SavedHistoryEntry,
  SupportedLanguage,
} from './shared/types.ts';

type OutputTab = 'explain' | 'debug' | 'fix' | 'concept' | 'chat';
type ViewMode = 'landing' | 'admin';

const HISTORY_STORAGE_KEY = 'fixora_recent_history_v1';

const FEATURE_CARDS = [
  {
    title: 'Understand Your Code',
    description:
      'Every meaningful line is translated into clear English with real-world analogies, construct highlights, and expected output.',
    Icon: Lightbulb,
    accent: 'text-violet-300',
  },
  {
    title: "Find What's Broken",
    description:
      'Spot syntax mistakes, undefined variables, indentation slips, and subtle logic traps—pointing straight to the exact line.',
    Icon: Bug,
    accent: 'text-rose-300',
  },
  {
    title: 'Fix It Smarter',
    description:
      'Compare original vs. repaired code line by line and toggle between Beginner Mode and Smart Mode without losing your logic.',
    Icon: Wrench,
    accent: 'text-emerald-300',
  },
  {
    title: 'Learn Without Limits',
    description:
      'Explore fundamentals in the Concept Tutor or ask follow-up questions in the AI Mentor whenever something feels unclear.',
    Icon: MessageSquare,
    accent: 'text-blue-300',
  },
] as const;

const HOW_IT_WORKS_STEPS = [
  {
    number: '01',
    title: 'Paste Your Code',
    description:
      'Drop in any snippet in Python, Java, C, C++, JavaScript, TypeScript, HTML, or CSS—or load a starter sample in one click.',
  },
  {
    number: '02',
    title: 'Let FIXORA Understand It',
    description:
      'FIXORA traces program flow, spots confirmed bugs or uncertain runtime assumptions, and prepares plain-English explanations.',
  },
  {
    number: '03',
    title: 'Learn, Debug, and Improve',
    description:
      'Walk through each line, compare Beginner and Smart repairs side by side, and save verified snippets to your cloud library.',
  },
] as const;

export default function App() {
  const [viewMode, setViewMode] = useState<ViewMode>('landing');
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [portalMode, setPortalMode] = useState<PortalMode>('user');
  const [sessionUser, setSessionUser] = useState<AuthSessionUser | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [code, setCode] = useState<string>(CODE_SAMPLES[0].code);
  const [language, setLanguage] = useState<SupportedLanguage>(CODE_SAMPLES[0].language);
  const [activeTab, setActiveTab] = useState<OutputTab>('explain');
  const [activeNav, setActiveNav] = useState<ActiveNavSection>('home');
  const [activeLine, setActiveLine] = useState<number | null>(null);
  const [isSampleModalOpen, setIsSampleModalOpen] = useState(false);

  const [analysis, setAnalysis] = useState<CodeAnalysisResult | null>(null);
  const [debugResult, setDebugResult] = useState<DebugAnalysisResult | null>(null);
  const [fixResult, setFixResult] = useState<FixCodeResult | null>(null);
  const [fixMode, setFixMode] = useState<FixMode>('beginner');
  const [conceptResult, setConceptResult] = useState<ConceptTutorResult | null>(null);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);

  const [cloudSnippets, setCloudSnippets] = useState<CloudSavedSnippet[]>([]);
  const [loadingCloudSnippets, setLoadingCloudSnippets] = useState(false);
  const [isSavingCloud, setIsSavingCloud] = useState(false);
  const [isSavedCloud, setIsSavedCloud] = useState(false);
  const [customSamples, setCustomSamples] = useState<CodeSample[]>([]);

  const [loadingExplain, setLoadingExplain] = useState(false);
  const [loadingDebug, setLoadingDebug] = useState(false);
  const [loadingFix, setLoadingFix] = useState(false);
  const [loadingConcept, setLoadingConcept] = useState(false);
  const [loadingChat, setLoadingChat] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const [history, setHistory] = useState<SavedHistoryEntry[]>(() => {
    try {
      const saved = localStorage.getItem(HISTORY_STORAGE_KEY);
      if (!saved) return [];
      const parsed: unknown = JSON.parse(saved);
      return Array.isArray(parsed) ? (parsed as SavedHistoryEntry[]) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(history));
    } catch {
      // Ignore storage quota errors
    }
  }, [history]);

  const loadUserCloudData = useCallback(async (uid: string) => {
    setLoadingCloudSnippets(true);
    try {
      const [snippets, curated] = await Promise.all([
        fetchUserSnippets(uid),
        fetchCuratedSamples(),
      ]);
      setCloudSnippets(snippets);
      setCustomSamples(
        curated.map((c) => ({
          id: `cloud-${c.id}`,
          title: c.title,
          language: c.language,
          category: c.category,
          description: c.description,
          code: c.code,
        }))
      );
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : 'Unable to sync cloud snippets.'
      );
    } finally {
      setLoadingCloudSnippets(false);
    }
  }, []);

  const refreshCuratedSamples = useCallback(async () => {
    if (!auth.currentUser) return;
    try {
      const curated = await fetchCuratedSamples();
      setCustomSamples(
        curated.map((c) => ({
          id: `cloud-${c.id}`,
          title: c.title,
          language: c.language,
          category: c.category,
          description: c.description,
          code: c.code,
        }))
      );
    } catch {
      // Ignore transient refresh failures
    }
  }, []);

  const portalModeRef = React.useRef<PortalMode>(portalMode);
  portalModeRef.current = portalMode;
  const isSigningInRef = React.useRef(false);
  isSigningInRef.current = isSigningIn;

  useEffect(() => {
    testConnection();
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      if (!firebaseUser) {
        setSessionUser(null);
        setCloudSnippets([]);
        setCustomSamples([]);
        return;
      }

      try {
        const synced = await syncUserSession(firebaseUser);
        setSessionUser(synced);
        if (!isSigningInRef.current) {
          setAuthError(null);
        }
        await loadUserCloudData(synced.uid);
      } catch (err) {
        setAuthError(
          err instanceof Error ? err.message : 'Unable to finish Google Sign-In.'
        );
      }
    });

    return () => unsubscribe();
  }, [loadUserCloudData]);

  const handleGoogleSignIn = async () => {
    setAuthError(null);
    setIsSigningIn(true);
    try {
      const credential = await signInWithGooglePopup();
      const synced = await syncUserSession(credential.user);
      setSessionUser(synced);
      await loadUserCloudData(synced.uid);

      const portalCheck = evaluatePortalEntry(portalMode, synced.isAdmin);
      if (!portalCheck.allowed) {
        setAuthError(portalCheck.reason || 'Admin authorization required.');
        return;
      }

      setIsAuthModalOpen(false);
      if (portalMode === 'admin' && synced.isAdmin) {
        setViewMode('admin');
        setActiveNav('admin');
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } else {
        setViewMode('landing');
        setActiveNav('home');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google Sign-In failed.';
      if (msg.includes('popup-closed-by-user')) {
        setAuthError('Sign-in popup was closed before completing login.');
      } else {
        setAuthError(msg);
      }
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    try {
      await signOutFirebase();
      setSessionUser(null);
      setCloudSnippets([]);
      setAuthError(null);
      setViewMode('landing');
      setActiveNav('home');
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Sign out failed.');
    }
  };

  const scrollToSection = useCallback((elementId: string) => {
    setViewMode('landing');
    requestAnimationFrame(() => {
      document.getElementById(elementId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }, []);

  const handleNavigate = (section: ActiveNavSection) => {
    setActiveNav(section);
    if (section === 'admin' && sessionUser?.isAdmin) {
      setViewMode('admin');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    setViewMode('landing');
    if (section === 'features') {
      scrollToSection('features-section');
    } else if (section === 'how-it-works') {
      scrollToSection('how-it-works-section');
    } else if (section === 'about') {
      scrollToSection('about-section');
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const errorLines = useMemo(() => {
    const sourceIssues = debugResult ? debugResult.issues : analysis?.issues ?? [];
    return sourceIssues
      .filter((issue) => issue.severity === 'Error' && issue.line_number !== null)
      .map((issue) => issue.line_number as number);
  }, [debugResult, analysis]);

  const issueCount = useMemo(() => {
    if (debugResult) return debugResult.issues.length;
    return analysis?.issues.length ?? 0;
  }, [debugResult, analysis]);

  const validateNonEmptyEditor = (): boolean => {
    if (!code.trim()) {
      setErrorBanner(
        'Your code editor is empty! Type or paste some code, or click Samples to try a demo.'
      );
      return false;
    }
    setErrorBanner(null);
    return true;
  };

  const saveToHistory = (
    snippetCode: string,
    snippetLang: SupportedLanguage,
    result: CodeAnalysisResult
  ) => {
    const entry: SavedHistoryEntry = {
      id: `${Date.now()}`,
      language: snippetLang,
      code: snippetCode,
      overview: result.program_overview,
      createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      analysis: result,
    };
    setHistory((prev) => [entry, ...prev.filter((item) => item.code !== snippetCode)].slice(0, 6));
  };

  const handleExplainOrAnalyze = async (switchToDebugIfErrors = false) => {
    if (!validateNonEmptyEditor()) return;
    setActiveTab('explain');
    setLoadingExplain(true);
    setActiveLine(null);
    setIsSavedCloud(false);

    try {
      const result = await requestExplainCode(code, language);
      setAnalysis(result);
      setDebugResult(null);
      saveToHistory(code, language, result);
      if (switchToDebugIfErrors && result.issues.some((i) => i.severity === 'Error')) {
        // Alert badge highlights issues in Errors & Debug tab
      }
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to explain code.');
    } finally {
      setLoadingExplain(false);
    }
  };

  const handleSaveAnalysisToCloud = async () => {
    if (!sessionUser || !analysis) return;
    setIsSavingCloud(true);
    setErrorBanner(null);
    try {
      const firstLine = code.trim().split('\n')[0]?.slice(0, 50) || `${language} Snippet`;
      await saveSnippetToCloud({
        language,
        title: `${language}: ${firstLine}`,
        code,
        overview: analysis.program_overview,
        expectedOutput: analysis.expected_output || '',
        issuesCount: analysis.issues.length,
      });
      setIsSavedCloud(true);
      await loadUserCloudData(sessionUser.uid);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Could not save snippet to cloud.');
    } finally {
      setIsSavingCloud(false);
    }
  };

  const handleDeleteCloudSnippet = async (snippetId: string) => {
    if (!sessionUser) return;
    try {
      await deleteCloudSnippet(snippetId);
      setCloudSnippets((prev) => prev.filter((item) => item.id !== snippetId));
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Could not delete saved snippet.');
    }
  };

  const handleRunDebug = async () => {
    if (!validateNonEmptyEditor()) return;
    setActiveTab('debug');
    setLoadingDebug(true);
    setActiveLine(null);

    try {
      const result = await requestDebugCode(code, language);
      setDebugResult(result);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to debug code.');
    } finally {
      setLoadingDebug(false);
    }
  };

  const handleRunFix = async (requestedMode: FixMode = fixMode) => {
    if (!validateNonEmptyEditor()) return;
    setActiveTab('fix');
    setLoadingFix(true);

    try {
      const result = await requestFixCode(code, language, requestedMode);
      setFixResult(result);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to fix code.');
    } finally {
      setLoadingFix(false);
    }
  };

  const handleAskConcept = async (topic: string) => {
    setErrorBanner(null);
    setActiveTab('concept');
    setLoadingConcept(true);

    try {
      const result = await requestConceptExplanation(topic, language, code);
      setConceptResult(result);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to load concept lesson.');
    } finally {
      setLoadingConcept(false);
    }
  };

  const handleSendChat = async (question: string) => {
    setErrorBanner(null);
    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: question,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };
    const nextHistory = [...chatMessages, userMsg];
    setChatMessages(nextHistory);
    setLoadingChat(true);

    try {
      const apiMessages = chatMessages.map((m) => ({
        role: m.role,
        content: m.content,
      }));
      const res = await requestMentorChat(code, language, apiMessages, question);
      const assistantMsg: ChatMessage = {
        id: `bot-${Date.now()}`,
        role: 'assistant',
        content: res.reply,
        related_lines: res.related_lines,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };
      setChatMessages([...nextHistory, assistantMsg]);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to reach AI Mentor.');
    } finally {
      setLoadingChat(false);
    }
  };

  const handleSelectSample = (sample: CodeSample) => {
    setCode(sample.code);
    setLanguage(sample.language);
    setAnalysis(null);
    setDebugResult(null);
    setFixResult(null);
    setActiveLine(null);
    setIsSavedCloud(false);
    setErrorBanner(null);
    setActiveTab('explain');
  };

  const handleClearEditor = () => {
    setCode('');
    setAnalysis(null);
    setDebugResult(null);
    setFixResult(null);
    setActiveLine(null);
    setIsSavedCloud(false);
    setErrorBanner(null);
  };

  const handleApplyFixToEditor = (correctedCode: string) => {
    setCode(correctedCode);
    setAnalysis(null);
    setDebugResult(null);
    setActiveLine(null);
    setIsSavedCloud(false);
  };

  const handlePickLanguageFromShowcase = (selectedLang: SupportedLanguage) => {
    setLanguage(selectedLang);
    const isUneditedBuiltIn = CODE_SAMPLES.some((s) => s.code === code);
    if (!code.trim() || isUneditedBuiltIn) {
      const matchingSample = CODE_SAMPLES.find((s) => s.language === selectedLang);
      if (matchingSample) {
        setCode(matchingSample.code);
        setAnalysis(null);
        setDebugResult(null);
        setFixResult(null);
        setActiveLine(null);
        setIsSavedCloud(false);
      }
    }
    scrollToSection('workbench-section');
  };

  const loadingAction = loadingExplain
    ? 'explain'
    : loadingDebug
    ? 'debug'
    : loadingFix
    ? 'fix'
    : null;

  const tabs: Array<{
    id: OutputTab;
    label: string;
    Icon: React.ComponentType<{ className?: string }>;
    count?: number;
  }> = [
    { id: 'explain', label: 'Explanation', Icon: Lightbulb },
    { id: 'debug', label: 'Errors & Debug', Icon: Bug, count: issueCount },
    { id: 'fix', label: 'Fix My Code', Icon: Wrench },
    { id: 'concept', label: 'Concept Tutor', Icon: BookOpen },
    { id: 'chat', label: 'AI Mentor', Icon: MessageSquare },
  ];

  return (
    <div id="home" className="relative min-h-screen overflow-x-clip bg-[#06060A] text-slate-100">
      <CinematicBackground />

      <div className="relative z-10 flex min-h-screen flex-col">
        <Header
          activeSection={activeNav}
          sessionUser={sessionUser}
          onNavigate={handleNavigate}
          onOpenSignIn={() => {
            setPortalMode('user');
            setAuthError(null);
            setIsAuthModalOpen(true);
          }}
          onGetStarted={() => scrollToSection('workbench-section')}
          onSignOut={handleSignOut}
        />

        {viewMode === 'admin' && sessionUser?.isAdmin ? (
          <main className="mx-auto w-full max-w-[1360px] flex-1 px-4 py-8 sm:px-6">
            <AdminDashboard
              sessionUser={sessionUser}
              onSamplesUpdated={refreshCuratedSamples}
              onLoadCodeInWorkbench={(nextCode, nextLang) => {
                setCode(nextCode);
                setLanguage(nextLang);
                setAnalysis(null);
                setDebugResult(null);
                setFixResult(null);
                setIsSavedCloud(false);
                setViewMode('landing');
                setActiveNav('home');
                scrollToSection('workbench-section');
              }}
            />
          </main>
        ) : (
          <main className="flex-1">
            {/* Cinematic Hero Section */}
            <section className="mx-auto max-w-[1360px] px-4 pt-14 pb-20 text-center sm:px-6 sm:pt-20 sm:pb-28">
              <p className="text-[11px] font-semibold tracking-[0.22em] text-violet-300 uppercase">
                Introducing FIXORA — Your AI Coding Companion
              </p>

              <h1 className="mx-auto mt-5 max-w-4xl font-display text-4xl font-extrabold tracking-[-0.03em] text-white sm:text-6xl lg:text-[68px] lg:leading-[1.06] text-balance">
                Your Code.{' '}
                <span className="block sm:inline">
                  Understood.{' '}
                  <span className="bg-gradient-to-r from-violet-300 via-purple-300 to-blue-400 bg-clip-text text-transparent">
                    Perfected.
                  </span>
                </span>
              </h1>

              <p className="mx-auto mt-6 max-w-2xl text-base leading-relaxed text-slate-400 sm:text-lg">
                Stop struggling with confusing code. Analyze, understand, debug, and improve your
                programs with an AI companion that makes programming easier for everyone.
              </p>

              <div className="mt-9 flex flex-wrap items-center justify-center gap-3.5">
                <button
                  type="button"
                  onClick={() => scrollToSection('workbench-section')}
                  className="group inline-flex items-center gap-2 rounded-xl bg-violet-600 px-6 py-3 text-sm font-semibold text-white shadow-[0_0_32px_-6px_rgba(124,58,237,0.85)] transition-all hover:bg-violet-500 cursor-pointer"
                >
                  <span>Start Coding</span>
                  <ArrowRight
                    className="h-4 w-4 transition-transform group-hover:translate-x-0.5"
                    aria-hidden="true"
                  />
                </button>

                <button
                  type="button"
                  onClick={() => scrollToSection('features-section')}
                  className="group inline-flex items-center gap-1.5 rounded-xl border border-white/12 bg-white/[0.04] px-6 py-3 text-sm font-semibold text-slate-200 transition-colors hover:border-white/25 hover:bg-white/[0.08] hover:text-white cursor-pointer"
                >
                  <span>Explore Features</span>
                  <ChevronRight
                    className="h-4 w-4 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-white"
                    aria-hidden="true"
                  />
                </button>
              </div>

              <HeroCodeVisual onTryInStudio={() => scrollToSection('workbench-section')} />
            </section>

            {/* Section A: What FIXORA Does */}
            <RevealSection
              id="features-section"
              className="mx-auto max-w-[1360px] border-t border-white/[0.08] px-4 py-20 sm:px-6"
            >
              <div className="max-w-2xl">
                <p className="text-xs font-semibold tracking-[0.18em] text-violet-300 uppercase">
                  What FIXORA Does
                </p>
                <h2 className="mt-3 font-display text-3xl font-bold tracking-tight text-white sm:text-4xl text-balance">
                  Everything you need to understand your code.
                </h2>
              </div>

              <div className="mt-12 grid grid-cols-1 gap-5 md:grid-cols-2">
                {FEATURE_CARDS.map(({ title, description, Icon, accent }) => (
                  <article
                    key={title}
                    className="group relative overflow-hidden rounded-2xl border border-white/10 bg-[#0C0C14]/85 p-6 sm:p-7 transition-colors hover:border-violet-400/35"
                  >
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-violet-400/0 to-transparent transition-opacity group-hover:via-violet-400/50"
                    />
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-[#07070D]">
                      <Icon className={`h-5 w-5 ${accent}`} aria-hidden="true" />
                    </div>
                    <h3 className="mt-4 font-display text-lg font-bold text-white">
                      {title}
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-slate-400">
                      {description}
                    </p>
                  </article>
                ))}
              </div>
            </RevealSection>

            {/* Section B: Live Interactive Product Showcase */}
            <RevealSection
              id="workbench-section"
              className="mx-auto max-w-[1360px] border-t border-white/[0.08] px-4 py-20 sm:px-6"
            >
              <div className="mb-8 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
                <div className="max-w-2xl">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-violet-300">
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    <span className="tracking-[0.16em] uppercase">Live FIXORA Studio</span>
                    {sessionUser ? (
                      <>
                        <span aria-hidden="true" className="text-slate-600">·</span>
                        <span className="inline-flex items-center gap-1 text-emerald-300">
                          {sessionUser.isAdmin ? (
                            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          {sessionUser.displayName} ({sessionUser.isAdmin ? 'Admin' : 'Student'})
                        </span>
                      </>
                    ) : (
                      <>
                        <span aria-hidden="true" className="text-slate-600">·</span>
                        <span className="text-slate-400 font-normal">Guest Learner Session</span>
                      </>
                    )}
                  </div>
                  <h2 className="mt-2 font-display text-3xl font-bold tracking-tight text-white sm:text-4xl text-balance">
                    Write, explain, and debug in real time.
                  </h2>
                  <p className="mt-2 text-sm leading-relaxed text-slate-400">
                    Paste your snippet below to run a full line-by-line walkthrough, static bug scan,
                    side-by-side repair, or live mentor chat.
                  </p>
                </div>

                {!sessionUser && (
                  <button
                    type="button"
                    onClick={() => {
                      setPortalMode('user');
                      setAuthError(null);
                      setIsAuthModalOpen(true);
                    }}
                    className="self-start whitespace-nowrap shrink-0 rounded-lg border border-white/12 bg-white/[0.04] px-3.5 py-2 text-xs font-semibold text-slate-200 transition-colors hover:bg-white/[0.08] cursor-pointer"
                  >
                    Sign In to Sync Snippets
                  </button>
                )}
              </div>

              {/* Error / Validation Alert */}
              {errorBanner && (
                <div
                  role="alert"
                  className="mb-5 flex items-center justify-between gap-3 rounded-xl border border-rose-500/30 bg-rose-950/40 px-4 py-3 text-sm text-rose-200"
                >
                  <div className="flex items-center gap-2.5">
                    <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
                    <span>{errorBanner}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setErrorBanner(null)}
                    aria-label="Dismiss error message"
                    className="rounded-md p-1 text-rose-300 hover:bg-rose-500/20 cursor-pointer"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              )}

              {/* Embedded Real Two-Column Workbench Inside Cinematic Glass Frame */}
              <div className="relative rounded-2xl border border-white/12 bg-[#0A0A12]/90 p-3 sm:p-5 shadow-[0_32px_90px_-24px_rgba(6,6,10,0.95),0_0_50px_-22px_rgba(124,58,237,0.28)]">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-12 top-0 h-px bg-gradient-to-r from-transparent via-violet-400/50 to-transparent"
                />
                <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
                  {/* Left Column: Code Studio */}
                  <div className="lg:col-span-6">
                    <CodeEditor
                      code={code}
                      language={language}
                      activeLine={activeLine}
                      errorLines={errorLines}
                      isLoading={loadingExplain || loadingDebug || loadingFix}
                      loadingAction={loadingAction}
                      onCodeChange={(next) => {
                        setCode(next);
                        setIsSavedCloud(false);
                        if (errorBanner) setErrorBanner(null);
                      }}
                      onLanguageChange={(nextLang) => {
                        setLanguage(nextLang);
                        setIsSavedCloud(false);
                        setErrorBanner(null);
                      }}
                      onAnalyze={() => handleExplainOrAnalyze(true)}
                      onExplain={() => handleExplainOrAnalyze(false)}
                      onFix={() => handleRunFix(fixMode)}
                      onOpenConcept={() => setActiveTab('concept')}
                      onOpenSamples={() => setIsSampleModalOpen(true)}
                      onClear={handleClearEditor}
                    />
                  </div>

                  {/* Right Column: AI Explanation, Debug, Fix, Concept Tutor & Mentor */}
                  <section
                    aria-label="AI analysis and learning panel"
                    className="flex flex-col overflow-hidden rounded-xl border border-white/10 bg-[#0B0B13] lg:col-span-6"
                  >
                    {/* Segmented Tab Navigation */}
                    <div
                      role="tablist"
                      aria-label="FIXORA tools"
                      className="flex items-center gap-1 overflow-x-auto border-b border-white/[0.08] bg-[#10101B] px-3 py-2.5"
                    >
                      {tabs.map(({ id, label, Icon, count }) => {
                        const isSelected = activeTab === id;
                        return (
                          <button
                            key={id}
                            role="tab"
                            type="button"
                            aria-selected={isSelected}
                            onClick={() => setActiveTab(id)}
                            className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                              isSelected
                                ? 'bg-violet-600 text-white'
                                : 'text-slate-400 hover:bg-white/[0.06] hover:text-white'
                            }`}
                          >
                            <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{label}</span>
                            {typeof count === 'number' && count > 0 && (
                              <span
                                className={`ml-0.5 font-mono text-[11px] tabular-nums ${
                                  isSelected ? 'text-rose-200' : 'text-rose-400'
                                }`}
                              >
                                ({count})
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>

                    {/* Active Panel Body */}
                    <div className="min-h-[480px]">
                      {activeTab === 'explain' && (
                        <ExplanationPanel
                          analysis={analysis}
                          isLoading={loadingExplain}
                          activeLine={activeLine}
                          canSaveToCloud={Boolean(sessionUser)}
                          isSavingCloud={isSavingCloud}
                          isSavedCloud={isSavedCloud}
                          onSaveToCloud={handleSaveAnalysisToCloud}
                          onSelectLine={(line) => setActiveLine(line)}
                          onExplainConceptTopic={(topic) => handleAskConcept(topic)}
                          onAnalyze={() => handleExplainOrAnalyze(true)}
                          onOpenSamples={() => setIsSampleModalOpen(true)}
                        />
                      )}

                      {activeTab === 'debug' && (
                        <DebugPanel
                          debugResult={debugResult}
                          fallbackIssues={analysis?.issues ?? []}
                          isLoading={loadingDebug}
                          onRunDebug={handleRunDebug}
                          onSelectLine={(line) => setActiveLine(line)}
                          onFixCode={() => handleRunFix(fixMode)}
                        />
                      )}

                      {activeTab === 'fix' && (
                        <FixCodePanel
                          fixResult={fixResult}
                          fixMode={fixMode}
                          isLoading={loadingFix}
                          onModeChange={(nextMode) => setFixMode(nextMode)}
                          onRunFix={(modeToRun) => handleRunFix(modeToRun)}
                          onApplyToEditor={handleApplyFixToEditor}
                        />
                      )}

                      {activeTab === 'concept' && (
                        <ConceptTutorPanel
                          language={language}
                          conceptResult={conceptResult}
                          isLoading={loadingConcept}
                          onAskConcept={handleAskConcept}
                          onLoadExampleToEditor={(exampleCode) => {
                            setCode(exampleCode);
                            setAnalysis(null);
                            setDebugResult(null);
                            setFixResult(null);
                            setIsSavedCloud(false);
                            setActiveTab('explain');
                          }}
                        />
                      )}

                      {activeTab === 'chat' && (
                        <MentorChatPanel
                          language={language}
                          hasCode={code.trim().length > 0}
                          messages={chatMessages}
                          isLoading={loadingChat}
                          onSendMessage={handleSendChat}
                          onClearChat={() => setChatMessages([])}
                          onSelectLine={(line) => setActiveLine(line)}
                        />
                      )}
                    </div>
                  </section>
                </div>
              </div>
            </RevealSection>

            {/* Section C: How It Works */}
            <RevealSection
              id="how-it-works-section"
              className="mx-auto max-w-[1360px] border-t border-white/[0.08] px-4 py-20 sm:px-6"
            >
              <div className="max-w-2xl">
                <p className="text-xs font-semibold tracking-[0.18em] text-violet-300 uppercase">
                  How It Works
                </p>
                <h2 className="mt-3 font-display text-3xl font-bold tracking-tight text-white sm:text-4xl text-balance">
                  From confusion to clarity in three steps.
                </h2>
              </div>

              <div className="mt-12 grid grid-cols-1 gap-5 md:grid-cols-3">
                {HOW_IT_WORKS_STEPS.map((step) => (
                  <div
                    key={step.number}
                    className="relative rounded-2xl border border-white/10 bg-[#0C0C14]/80 p-6 sm:p-7"
                  >
                    <div className="font-mono text-2xl font-bold tracking-tight text-violet-300">
                      {step.number}
                    </div>
                    <h3 className="mt-4 font-display text-lg font-bold text-white">
                      {step.title}
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-slate-400">
                      {step.description}
                    </p>
                  </div>
                ))}
              </div>
            </RevealSection>

            {/* Section D: Supported Languages */}
            <RevealSection className="mx-auto max-w-[1360px] border-t border-white/[0.08] px-4 py-20 sm:px-6">
              <div className="mb-10 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                <div className="max-w-xl">
                  <p className="text-xs font-semibold tracking-[0.18em] text-violet-300 uppercase">
                    Supported Languages
                  </p>
                  <h2 className="mt-3 font-display text-3xl font-bold tracking-tight text-white sm:text-4xl text-balance">
                    Eight languages, one clear mental model.
                  </h2>
                </div>
                <p className="text-xs text-slate-400">
                  Select any language to load it into the studio.
                </p>
              </div>

              <LanguageLogos
                activeLanguage={language}
                onSelectLanguage={handlePickLanguageFromShowcase}
              />
            </RevealSection>

            {/* Cloud Snippets, Browser Sessions & About */}
            <AboutSection
              isAuthenticated={Boolean(sessionUser)}
              cloudSnippets={cloudSnippets}
              loadingCloudSnippets={loadingCloudSnippets}
              onRestoreCloudSnippet={(snippet) => {
                setCode(snippet.code);
                setLanguage(snippet.language);
                setAnalysis(null);
                setDebugResult(null);
                setFixResult(null);
                setIsSavedCloud(true);
                setActiveTab('explain');
                scrollToSection('workbench-section');
              }}
              onDeleteCloudSnippet={handleDeleteCloudSnippet}
              history={history}
              onRestoreHistory={(entry) => {
                setCode(entry.code);
                setLanguage(entry.language);
                setAnalysis(entry.analysis);
                setDebugResult(null);
                setFixResult(null);
                setActiveTab('explain');
                scrollToSection('workbench-section');
              }}
              onClearHistory={() => setHistory([])}
              onOpenLogin={() => {
                setPortalMode('user');
                setAuthError(null);
                setIsAuthModalOpen(true);
              }}
            />

            {/* Section E: Final Call To Action */}
            <RevealSection className="mx-auto max-w-[1360px] border-t border-white/[0.08] px-4 py-20 sm:px-6">
              <div className="relative overflow-hidden rounded-3xl border border-white/12 bg-gradient-to-b from-[#141028]/90 via-[#0C0C16]/95 to-[#08080F] px-6 py-16 text-center sm:px-12">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-16 top-0 h-px bg-gradient-to-r from-transparent via-violet-400/70 to-transparent"
                />
                <h2 className="mx-auto max-w-2xl font-display text-3xl font-bold tracking-tight text-white sm:text-4xl text-balance">
                  Ready to become better at coding?
                </h2>
                <p className="mx-auto mt-3 max-w-xl text-sm leading-relaxed text-slate-400 sm:text-base">
                  Your next coding breakthrough starts with understanding.
                </p>
                <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => scrollToSection('workbench-section')}
                    className="group inline-flex items-center gap-2 rounded-xl bg-violet-600 px-6 py-3 text-sm font-semibold text-white shadow-[0_0_32px_-6px_rgba(124,58,237,0.85)] transition-all hover:bg-violet-500 cursor-pointer"
                  >
                    <span>Start with FIXORA</span>
                    <ArrowRight
                      className="h-4 w-4 transition-transform group-hover:translate-x-0.5"
                      aria-hidden="true"
                    />
                  </button>
                </div>
              </div>
            </RevealSection>
          </main>
        )}

        <footer className="border-t border-white/[0.08] bg-[#06060A]/80 py-7 text-center text-xs text-slate-500">
          FIXORA — Find the bug. Fix the code. Own the logic.
        </footer>
      </div>

      <AuthModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
        portalMode={portalMode}
        onPortalModeChange={(mode) => {
          setPortalMode(mode);
          setAuthError(null);
        }}
        onSignInGoogle={handleGoogleSignIn}
        onContinueAsGuest={() => {
          setIsAuthModalOpen(false);
          scrollToSection('workbench-section');
        }}
        onEnterStudentWorkbench={() => {
          setAuthError(null);
          setIsAuthModalOpen(false);
          setViewMode('landing');
          scrollToSection('workbench-section');
        }}
        onSignOut={handleSignOut}
        isSigningIn={isSigningIn}
        authError={authError}
        sessionUser={sessionUser}
      />

      <SampleModal
        isOpen={isSampleModalOpen}
        onClose={() => setIsSampleModalOpen(false)}
        onSelectSample={handleSelectSample}
        customSamples={customSamples}
      />
    </div>
  );
}
