import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppSettings, Book } from '../types';
import {
  splitTextIntoChunks,
  createSilentWavBlobUrl,
  revokeSilentWavUrl,
  saveTtsPosition,
  loadTtsPosition,
  isCapacitorNative,
  getCapacitorTTSPlugin,
  NeuralVoiceInfo,
  FALLBACK_NEURAL_VOICES,
  LOCAL_MALE_VOICE_URI,
  LOCAL_FEMALE_VOICE_URI,
  DEFAULT_BACKGROUND_VOICE_URI,
  TTS_VOICE_MIGRATION_KEY,
  isLocalPresetVoiceUri,
  getLocalPresetGender,
  isNeuralVoiceUri,
  extractNeuralVoiceId,
  findBestLocalVoice,
  fetchTtsVoicesFromServer,
  fetchTtsAudioBlob,
  TTS_SPEED_KEY,
  TTS_PITCH_KEY,
  TTS_VOICE_URI_KEY,
  recordTtsStopLog,
} from '../utils/ttsUtils';

export interface AudioPlayerState {
  activeAudioBook: Book | null;
  isPlaying: boolean;
  isTtsConnecting: boolean;
  ttsErrorMessage: string | null;
  currentPage: number;
  currentSentenceIndex: number;
  highlightedPhraseIndex: number | null;
  progress: number;
  speechSpeed: number;
  speechPitch: number;
  selectedVoiceUri: string;
  voices: SpeechSynthesisVoice[];
  neuralVoices: NeuralVoiceInfo[];
  resolvedMaleVoice: SpeechSynthesisVoice | null;
  resolvedFemaleVoice: SpeechSynthesisVoice | null;
  sleepTimeLeft: number | null;
  selectedSleepDuration: number | null;
}

export interface AudioPlayerActions {
  playBook: (book: Book, startPage?: number, startSentenceIndex?: number) => void;
  togglePlayPause: () => void;
  play: () => void;
  pause: () => void;
  stop: () => void;
  skipSentences: (delta: number) => void;
  seekToPage: (page: number, sentenceIndex?: number, keepPlayingState?: boolean) => void;
  setSpeed: (speed: number) => void;
  setPitch: (pitch: number) => void;
  setVoiceUri: (uri: string) => void;
  setSleepTimer: (minutes: number | null) => void;
  clearError: () => void;
  syncBookMeta: (bookId: string, title: string, author: string) => void;
  syncBookDeleted: (bookId: string) => void;
  syncSettings: (settings: AppSettings) => void;
  registerPagePersistCallback: (
    cb: ((bookId: string, page: number, progress: number) => void) | null
  ) => void;
  isCurrentlyPlaying: () => boolean;
}

const AudioPlayerStateContext = createContext<AudioPlayerState | null>(null);
const AudioPlayerActionsContext = createContext<AudioPlayerActions | null>(null);

const MAX_CLIENT_AUDIO_CACHE = 40;

export function AudioPlayerProvider({
  children,
  initialSettings,
}: {
  children: React.ReactNode;
  initialSettings?: AppSettings;
}) {
  const [activeAudioBook, setActiveAudioBook] = useState<Book | null>(null);
  const activeBookRef = useRef<Book | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const shouldBePlayingRef = useRef(false);

  const [isTtsConnecting, setIsTtsConnecting] = useState(false);
  const [ttsErrorMessage, setTtsErrorMessage] = useState<string | null>(null);

  const [currentPage, setCurrentPage] = useState(1);
  const currentPageRef = useRef(1);

  const [currentSentenceIndex, setCurrentSentenceIndex] = useState(0);
  const currentSentenceIndexRef = useRef(0);

  const [highlightedPhraseIndex, setHighlightedPhraseIndex] = useState<number | null>(null);

  const [speechSpeed, setSpeechSpeedState] = useState<number>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem(TTS_SPEED_KEY);
      if (saved) {
        const parsed = parseFloat(saved);
        if (Number.isFinite(parsed) && parsed > 0) return parsed;
      }
    }
    return initialSettings?.defaultSpeechSpeed ?? 1.0;
  });
  const speechSpeedRef = useRef(speechSpeed);

  const [speechPitch, setSpeechPitchState] = useState<number>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem(TTS_PITCH_KEY);
      if (saved) {
        const parsed = parseFloat(saved);
        if (Number.isFinite(parsed) && parsed > 0) return parsed;
      }
    }
    return initialSettings?.defaultSpeechPitch ?? 1.0;
  });
  const speechPitchRef = useRef(speechPitch);

  const speechVolumeRef = useRef(1.0);

  // Default to Antonio natural male neural voice (free /api/tts MP3 stream with background playback)
  const [selectedVoiceUri, setSelectedVoiceUriState] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem(TTS_VOICE_URI_KEY);
      const migrated = localStorage.getItem(TTS_VOICE_MIGRATION_KEY);
      if (!migrated) {
        localStorage.setItem(TTS_VOICE_MIGRATION_KEY, '1');
        if (
          !saved ||
          saved === LOCAL_MALE_VOICE_URI ||
          saved === 'neural:pt-BR-FranciscaNeural'
        ) {
          localStorage.setItem(TTS_VOICE_URI_KEY, DEFAULT_BACKGROUND_VOICE_URI);
          return DEFAULT_BACKGROUND_VOICE_URI;
        }
      }
      return saved || DEFAULT_BACKGROUND_VOICE_URI;
    }
    return DEFAULT_BACKGROUND_VOICE_URI;
  });
  const selectedVoiceUriRef = useRef(selectedVoiceUri);

  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const voicesRef = useRef<SpeechSynthesisVoice[]>([]);

  const [neuralVoices, setNeuralVoices] = useState<NeuralVoiceInfo[]>(FALLBACK_NEURAL_VOICES);
  const capacitorVoiceIndexMapRef = useRef<Map<string, number>>(new Map());

  const [sleepTimeLeft, setSleepTimeLeft] = useState<number | null>(null);
  const [selectedSleepDuration, setSelectedSleepDuration] = useState<number | null>(null);

  // External settings & persistence callback refs (keeps App.tsx & Library completely free of sentence re-renders)
  const settingsRef = useRef<AppSettings | undefined>(initialSettings);
  const onPagePersistRef = useRef<((bookId: string, page: number, progress: number) => void) | null>(null);
  const lastPersistedPageRef = useRef<{ bookId: string; page: number } | null>(null);

  // Audio element & chunk cache refs (silentWavUrl created inside useEffect to stay StrictMode-safe!)
  const silentWavUrlRef = useRef<string>('');
  const [silentWavUrl, setSilentWavUrl] = useState<string>('');
  const ttsAudioRef = useRef<HTMLAudioElement | null>(null);
  const keepAliveAudioRef = useRef<HTMLAudioElement | null>(null);
  const isPlayingPlaceholderRef = useRef<boolean>(false);
  const isFetchingCurrentChunkRef = useRef<boolean>(false);
  const fetchStartedAtRef = useRef<number>(0);
  const isSwappingSrcRef = useRef<boolean>(false);
  const swapGuardTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastAudioCurrentTimeRef = useRef<number>(0);
  const lastAudioProgressAtRef = useRef<number>(0);
  const chunkStartedAtRef = useRef<number>(0);
  const chunkExpectedMsRef = useRef<number>(18000);
  const lastEndedGuardRef = useRef<string>('');
  const chunkRetryRef = useRef<{ key: string; attempts: number }>({ key: '', attempts: 0 });
  const consecutiveSkipRef = useRef<number>(0);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastPrefetchCheckKeyRef = useRef<string>('');
  const audioBlobCacheRef = useRef<Map<string, string>>(new Map());
  const audioInFlightRef = useRef<Map<string, Promise<string>>>(new Map());
  const neuralChunkPositionRef = useRef<{ page: number; index: number } | null>(null);
  const isMountedRef = useRef<boolean>(true);

  // Web Speech API GC-retention & watchdog refs
  const activeUtteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const playbackSessionIdRef = useRef<number>(0);
  const speakDelayTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const utteranceStartedAtRef = useRef<number>(0);
  const utteranceMaxDurationMsRef = useRef<number>(15000);
  const localWatchdogRetriesRef = useRef<number>(0);
  const wakeLockRef = useRef<any>(null);

  // Sync refs
  activeBookRef.current = activeAudioBook;
  speechSpeedRef.current = speechSpeed;
  speechPitchRef.current = speechPitch;
  selectedVoiceUriRef.current = selectedVoiceUri;
  voicesRef.current = voices;

  // Derived realistic local pt-BR male & female system voices
  const resolvedMaleVoice = useMemo(() => findBestLocalVoice(voices, 'male'), [voices]);
  const resolvedFemaleVoice = useMemo(() => findBestLocalVoice(voices, 'female'), [voices]);

  const progress = useMemo(() => {
    if (!activeAudioBook) return 0;
    return Math.round(((currentPage - 1) / (activeAudioBook.totalPages - 1 || 1)) * 100);
  }, [activeAudioBook, currentPage]);

  // Create & revoke silent WAV URL cleanly per mount (prevents React StrictMode revoked-blob bug!)
  useEffect(() => {
    isMountedRef.current = true;
    const wavUrl = createSilentWavBlobUrl(2);
    silentWavUrlRef.current = wavUrl;
    setSilentWavUrl(wavUrl);

    return () => {
      isMountedRef.current = false;
      shouldBePlayingRef.current = false;
      revokeSilentWavUrl(wavUrl);
      if (silentWavUrlRef.current === wavUrl) {
        silentWavUrlRef.current = '';
      }
      audioBlobCacheRef.current.forEach((url) => {
        try {
          URL.revokeObjectURL(url);
        } catch {
          // Ignore
        }
      });
      audioBlobCacheRef.current.clear();
      audioInFlightRef.current.clear();
      if (speakDelayTimerRef.current) {
        clearTimeout(speakDelayTimerRef.current);
      }
      if (swapGuardTimerRef.current) {
        clearTimeout(swapGuardTimerRef.current);
      }
      if (retryTimerRef.current) {
        clearTimeout(retryTimerRef.current);
      }
      if (typeof window !== 'undefined' && window.speechSynthesis) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  // Load curated Neural voices list (only used when user explicitly chooses a neural:* voice)
  useEffect(() => {
    let active = true;
    fetchTtsVoicesFromServer().then((list) => {
      if (active && list.length > 0) {
        setNeuralVoices(list);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  // Load local system / Capacitor voices
  useEffect(() => {
    if (typeof window === 'undefined') return;
    let isMounted = true;

    const applyLoadedVoices = (allVoices: SpeechSynthesisVoice[]) => {
      if (!isMounted || !allVoices || allVoices.length === 0) return;
      voicesRef.current = allVoices;
      setVoices(allVoices);
    };

    const loadVoices = async () => {
      const capPlugin = isCapacitorNative() ? getCapacitorTTSPlugin() : null;
      if (capPlugin && capPlugin.getSupportedVoices) {
        try {
          const res = await capPlugin.getSupportedVoices();
          if (res?.voices && res.voices.length > 0) {
            const indexMap = new Map<string, number>();
            const mappedVoices = res.voices.map((v, idx) => {
              const uri = v.voiceURI || `${v.name}-${v.lang}-${idx}`;
              indexMap.set(uri, idx);
              return {
                voiceURI: uri,
                name: v.name,
                lang: v.lang,
                localService: v.localService ?? true,
                default: v.default ?? false,
              } as SpeechSynthesisVoice;
            });
            capacitorVoiceIndexMapRef.current = indexMap;
            applyLoadedVoices(mappedVoices);
            return;
          }
        } catch (err) {
          console.warn('[Capacitor TTS] getSupportedVoices failed:', err);
        }
      }

      if (window.speechSynthesis) {
        const allVoices = window.speechSynthesis.getVoices();
        if (allVoices && allVoices.length > 0) {
          applyLoadedVoices(allVoices);
        }
      }
    };

    loadVoices();

    const handleVoicesChanged = () => {
      loadVoices();
    };

    if (window.speechSynthesis) {
      window.speechSynthesis.addEventListener?.('voiceschanged', handleVoicesChanged);
      if (window.speechSynthesis.onvoiceschanged !== undefined) {
        window.speechSynthesis.onvoiceschanged = handleVoicesChanged;
      }
    }

    const intervalId = setInterval(() => {
      if (window.speechSynthesis) {
        const allVoices = window.speechSynthesis.getVoices();
        if (allVoices && allVoices.length > 0) {
          applyLoadedVoices(allVoices);
          clearInterval(intervalId);
        }
      }
    }, 500);

    return () => {
      isMounted = false;
      if (window.speechSynthesis) {
        window.speechSynthesis.removeEventListener?.('voiceschanged', handleVoicesChanged);
        if (window.speechSynthesis.onvoiceschanged === handleVoicesChanged) {
          window.speechSynthesis.onvoiceschanged = null;
        }
      }
      clearInterval(intervalId);
    };
  }, []);

  // Wake lock while playing (release on pause)
  useEffect(() => {
    const requestWakeLock = async () => {
      if (typeof window !== 'undefined' && 'wakeLock' in navigator && isPlaying) {
        try {
          if (!wakeLockRef.current) {
            wakeLockRef.current = await (navigator.wakeLock as any).request('screen');
          }
        } catch {
          // Ignore wake lock rejection
        }
      }
    };

    const releaseWakeLock = async () => {
      if (wakeLockRef.current) {
        try {
          await wakeLockRef.current.release();
        } catch {
          // Ignore
        } finally {
          wakeLockRef.current = null;
        }
      }
    };

    if (isPlaying) {
      requestWakeLock();
    } else {
      releaseWakeLock();
    }

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && isPlaying) {
        requestWakeLock();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      releaseWakeLock();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [isPlaying]);

  const applyPronunciationRules = (text: string): string => {
    let processed = text;
    const rules = settingsRef.current?.pronunciations || [];
    for (const rule of rules) {
      if (rule.original && rule.replaced) {
        try {
          const escaped = rule.original.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&');
          const regex = new RegExp(`\\b${escaped}\\b`, 'gi');
          processed = processed.replace(regex, rule.replaced);
        } catch {
          processed = processed.split(rule.original).join(rule.replaced);
        }
      }
    }
    return processed;
  };

  const notifyPageChangedIfNeeded = (book: Book, page: number) => {
    const last = lastPersistedPageRef.current;
    if (last && last.bookId === book.id && last.page === page) return;
    lastPersistedPageRef.current = { bookId: book.id, page };
    const calcProgress = Math.round(((page - 1) / (book.totalPages - 1 || 1)) * 100);
    onPagePersistRef.current?.(book.id, page, calcProgress);
  };

  const resolveSystemVoiceForUri = (uri: string): SpeechSynthesisVoice | null => {
    const available =
      voicesRef.current.length > 0
        ? voicesRef.current
        : typeof window !== 'undefined' && window.speechSynthesis
          ? window.speechSynthesis.getVoices()
          : [];

    if (available.length === 0) return null;

    if (isLocalPresetVoiceUri(uri)) {
      const gender = getLocalPresetGender(uri) || 'male';
      return findBestLocalVoice(available, gender);
    }

    if (!isNeuralVoiceUri(uri)) {
      return (
        available.find((v) => v.voiceURI === uri) ||
        findBestLocalVoice(available, 'male')
      );
    }

    if (isNeuralVoiceUri(uri)) {
      return null;
    }

    return null;
  };

  // Client-side LRU cache for optional neural MP3 blobs
  const getChunkCacheKey = (voiceId: string, pitchVal: number, processedText: string) =>
    `${voiceId}|${pitchVal.toFixed(2)}|${processedText}`;

  const storeAudioBlobUrl = (key: string, url: string) => {
    const cache = audioBlobCacheRef.current;
    if (cache.has(key)) {
      cache.delete(key);
    } else if (cache.size >= MAX_CLIENT_AUDIO_CACHE) {
      const oldestKey = cache.keys().next().value;
      if (oldestKey) {
        const oldestUrl = cache.get(oldestKey);
        cache.delete(oldestKey);
        if (oldestUrl && ttsAudioRef.current?.src !== oldestUrl) {
          try {
            URL.revokeObjectURL(oldestUrl);
          } catch {
            // Ignore
          }
        }
      }
    }
    cache.set(key, url);
  };

  const getOrFetchChunkAudioUrl = (
    rawText: string,
    voiceId: string,
    pitchVal: number
  ): Promise<string> => {
    const processed = applyPronunciationRules(rawText);
    const key = getChunkCacheKey(voiceId, pitchVal, processed);
    const cached = audioBlobCacheRef.current.get(key);
    if (cached) return Promise.resolve(cached);

    const inFlight = audioInFlightRef.current.get(key);
    if (inFlight) return inFlight;

    const promise = (async () => {
      try {
        const blob = await fetchTtsAudioBlob(processed, voiceId, pitchVal);
        const blobUrl = URL.createObjectURL(blob);
        if (!isMountedRef.current) {
          try {
            URL.revokeObjectURL(blobUrl);
          } catch {
            // Ignore
          }
          return blobUrl;
        }
        storeAudioBlobUrl(key, blobUrl);
        return blobUrl;
      } finally {
        audioInFlightRef.current.delete(key);
      }
    })();

    audioInFlightRef.current.set(key, promise);
    return promise;
  };

  const evictAudioBlobFromCache = (voiceId: string, pitchVal: number, processedText: string) => {
    const key = getChunkCacheKey(voiceId, pitchVal, processedText);
    const existingUrl = audioBlobCacheRef.current.get(key);
    if (existingUrl) {
      audioBlobCacheRef.current.delete(key);
      if (ttsAudioRef.current?.src !== existingUrl) {
        try {
          URL.revokeObjectURL(existingUrl);
        } catch {
          // Ignore
        }
      }
    }
  };

  const prefetchUpcomingChunks = (
    book: Book,
    startPage: number,
    startIndex: number,
    voiceId: string,
    pitchVal: number,
    count = 6
  ) => {
    let p = startPage;
    let idx = startIndex;
    let queued = 0;

    while (queued < count && p <= book.totalPages) {
      const pageChunks = splitTextIntoChunks(book.content[p - 1] || '', 200);
      if (idx < pageChunks.length) {
        const chunkText = pageChunks[idx];
        if (chunkText && chunkText.trim()) {
          getOrFetchChunkAudioUrl(chunkText, voiceId, pitchVal).catch(() => {});
          queued += 1;
        }
        idx += 1;
      } else {
        p += 1;
        idx = 0;
      }
    }
  };

  const startSilentAudioKeepAlive = () => {
    try {
      const keepAlive = keepAliveAudioRef.current;
      const wavUrl = silentWavUrlRef.current;
      if (!keepAlive || !wavUrl) return;
      if (keepAlive.src !== wavUrl) {
        keepAlive.loop = true;
        keepAlive.src = wavUrl;
      }
      keepAlive.loop = true;
      keepAlive.defaultPlaybackRate = 1.0;
      keepAlive.playbackRate = 1.0;
      keepAlive.volume = 1.0;
      if (keepAlive.paused) {
        const playPromise = keepAlive.play();
        if (playPromise && typeof playPromise.catch === 'function') {
          playPromise.catch(() => {
            // Keep-alive may briefly fail if interrupted by iOS system alert
          });
        }
      }
    } catch {
      // Ignore keep-alive startup errors
    }
  };

  const stopSilentAudioKeepAlive = () => {
    try {
      const keepAlive = keepAliveAudioRef.current;
      if (keepAlive) {
        keepAlive.loop = false;
        if (!keepAlive.paused) {
          keepAlive.pause();
        }
      }
    } catch {
      // Ignore
    }
  };

  const stopTtsAudioElement = () => {
    try {
      isSwappingSrcRef.current = true;
      if (swapGuardTimerRef.current) {
        clearTimeout(swapGuardTimerRef.current);
        swapGuardTimerRef.current = null;
      }
      if (retryTimerRef.current) {
        clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
      const audio = ttsAudioRef.current;
      if (audio) {
        audio.loop = false;
        if (!audio.paused) {
          audio.pause();
        }
      }
      stopSilentAudioKeepAlive();
      isPlayingPlaceholderRef.current = false;
      isFetchingCurrentChunkRef.current = false;
      fetchStartedAtRef.current = 0;
      swapGuardTimerRef.current = setTimeout(() => {
        isSwappingSrcRef.current = false;
        swapGuardTimerRef.current = null;
      }, 250);
    } catch (err) {
      isSwappingSrcRef.current = false;
      console.warn('[Audio TTS] failed to pause:', err);
    }
  };

  const cancelActiveSpeech = () => {
    playbackSessionIdRef.current += 1;
    if (speakDelayTimerRef.current) {
      clearTimeout(speakDelayTimerRef.current);
      speakDelayTimerRef.current = null;
    }
    if (retryTimerRef.current) {
      clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }

    const capPlugin = isCapacitorNative() ? getCapacitorTTSPlugin() : null;
    if (capPlugin) {
      capPlugin.stop().catch(() => {});
    }

    if (typeof window !== 'undefined' && window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
    if (activeUtteranceRef.current) {
      activeUtteranceRef.current = null;
    }
  };

  const speakCurrentSentence = (
    page: number,
    index: number,
    overrideVoiceUri?: string,
    interrupt = true
  ) => {
    if (typeof window === 'undefined') return;
    const book = activeBookRef.current;
    if (!book) return;

    const sessionId = ++playbackSessionIdRef.current;
    if (speakDelayTimerRef.current) {
      clearTimeout(speakDelayTimerRef.current);
      speakDelayTimerRef.current = null;
    }
    if (retryTimerRef.current) {
      clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }

    const rawText = book.content[page - 1];
    if (!rawText) {
      shouldBePlayingRef.current = false;
      setIsPlaying(false);
      setIsTtsConnecting(false);
      stopTtsAudioElement();
      return;
    }

    const pageSentences = splitTextIntoChunks(rawText, 200);
    const sentenceToRead = pageSentences[index];

    if (!sentenceToRead || !sentenceToRead.trim()) {
      if (page < book.totalPages) {
        const nextPage = page + 1;
        currentPageRef.current = nextPage;
        currentSentenceIndexRef.current = 0;
        setCurrentPage(nextPage);
        setCurrentSentenceIndex(0);
        saveTtsPosition(book.id, nextPage, 0);
        notifyPageChangedIfNeeded(book, nextPage);
        speakCurrentSentence(nextPage, 0, overrideVoiceUri, interrupt);
      } else {
        shouldBePlayingRef.current = false;
        setIsPlaying(false);
        setIsTtsConnecting(false);
        setHighlightedPhraseIndex(null);
        stopTtsAudioElement();
        if ('mediaSession' in navigator) {
          navigator.mediaSession.playbackState = 'paused';
        }
      }
      return;
    }

    // Persist exact sentence position and update state
    const pageChanged = currentPageRef.current !== page;
    currentPageRef.current = page;
    currentSentenceIndexRef.current = index;
    neuralChunkPositionRef.current = { page, index };
    if (pageChanged) {
      setCurrentPage(page);
      notifyPageChangedIfNeeded(book, page);
    }
    setCurrentSentenceIndex(index);
    setHighlightedPhraseIndex(index);
    saveTtsPosition(book.id, page, index);

    const activeUri =
      overrideVoiceUri !== undefined ? overrideVoiceUri : selectedVoiceUriRef.current;
    const processedSentence = applyPronunciationRules(sentenceToRead);
    const rate = speechSpeedRef.current;
    const pitch = speechPitchRef.current;
    const volume = speechVolumeRef.current;

    const advanceToNextChunk = () => {
      if (playbackSessionIdRef.current !== sessionId || !shouldBePlayingRef.current) return;
      if (index + 1 < pageSentences.length) {
        const nextIdx = index + 1;
        currentSentenceIndexRef.current = nextIdx;
        setCurrentSentenceIndex(nextIdx);
        saveTtsPosition(book.id, page, nextIdx);
        speakCurrentSentence(page, nextIdx, overrideVoiceUri, false);
      } else if (page < book.totalPages) {
        const nextPage = page + 1;
        currentPageRef.current = nextPage;
        currentSentenceIndexRef.current = 0;
        setCurrentPage(nextPage);
        setCurrentSentenceIndex(0);
        saveTtsPosition(book.id, nextPage, 0);
        notifyPageChangedIfNeeded(book, nextPage);
        speakCurrentSentence(nextPage, 0, overrideVoiceUri, false);
      } else {
        shouldBePlayingRef.current = false;
        setIsPlaying(false);
        setHighlightedPhraseIndex(null);
        stopTtsAudioElement();
        if ('mediaSession' in navigator) {
          navigator.mediaSession.playbackState = 'paused';
        }
      }
    };

    const chunkUniqueKey = `${book.id}:${page}:${index}`;
    const estimatedChunkMs = Math.max(
      9000,
      Math.ceil((processedSentence.length / Math.max(0.5, rate)) * 125) + 5500
    );
    chunkStartedAtRef.current = Date.now();
    chunkExpectedMsRef.current = estimatedChunkMs;
    lastAudioProgressAtRef.current = Date.now();
    lastAudioCurrentTimeRef.current = 0;
    lastPrefetchCheckKeyRef.current = '';

    const handleNeuralRetryOrAdvance = (reason: string, voiceId: string, evictCache = false) => {
      if (playbackSessionIdRef.current !== sessionId || !shouldBePlayingRef.current) return;
      isFetchingCurrentChunkRef.current = false;
      fetchStartedAtRef.current = 0;

      if (evictCache) {
        evictAudioBlobFromCache(voiceId, pitch, processedSentence);
      }

      if (chunkRetryRef.current.key !== chunkUniqueKey) {
        chunkRetryRef.current = { key: chunkUniqueKey, attempts: 0 };
      }

      if (chunkRetryRef.current.attempts < 1) {
        chunkRetryRef.current.attempts += 1;
        recordTtsStopLog({
          event: 'retry',
          reason: `${reason} (tentando novamente a mesma frase)`,
          bookId: book.id,
          page,
          sentenceIndex: index,
        });
        setIsTtsConnecting(true);
        startSilentAudioKeepAlive();
        retryTimerRef.current = setTimeout(() => {
          retryTimerRef.current = null;
          if (playbackSessionIdRef.current !== sessionId || !shouldBePlayingRef.current) return;
          speakCurrentSentenceRef.current(page, index, overrideVoiceUri, false);
        }, 300);
        return;
      }

      consecutiveSkipRef.current += 1;
      recordTtsStopLog({
        event: 'skip',
        reason: `${reason} (avançando após falha na nova tentativa)`,
        bookId: book.id,
        page,
        sentenceIndex: index,
      });

      if (consecutiveSkipRef.current >= 6) {
        recordTtsStopLog({
          event: 'stop',
          reason: 'Muitas falhas consecutivas de rede/áudio',
          bookId: book.id,
          page,
          sentenceIndex: index,
        });
        setTtsErrorMessage('Conexão instável com o áudio. Toque em play para retomar.');
        shouldBePlayingRef.current = false;
        setIsPlaying(false);
        setIsTtsConnecting(false);
        stopTtsAudioElement();
        if ('mediaSession' in navigator) {
          navigator.mediaSession.playbackState = 'paused';
        }
        return;
      }

      chunkRetryRef.current = { key: '', attempts: 0 };
      advanceToNextChunk();
    };

    const startNeuralMp3Playback = (fallbackVoiceId?: string) => {
      if (
        typeof window !== 'undefined' &&
        window.speechSynthesis &&
        (window.speechSynthesis.speaking || window.speechSynthesis.pending)
      ) {
        window.speechSynthesis.cancel();
      }

      const audio = ttsAudioRef.current;
      if (!audio) return;

      const voiceId = fallbackVoiceId || extractNeuralVoiceId(activeUri);
      const cacheKey = getChunkCacheKey(voiceId, pitch, processedSentence);
      const cachedUrl = audioBlobCacheRef.current.get(cacheKey);

      // Keep dedicated silent WAV session alive during ALL neural playback & fetch gaps
      startSilentAudioKeepAlive();

      const playRealMp3Url = (blobUrl: string) => {
        if (playbackSessionIdRef.current !== sessionId || !shouldBePlayingRef.current) return;
        isFetchingCurrentChunkRef.current = false;
        fetchStartedAtRef.current = 0;
        isPlayingPlaceholderRef.current = false;
        setIsTtsConnecting(false);
        setTtsErrorMessage(null);

        // Guard against benign pause/abort events triggered by replacing audio.src
        isSwappingSrcRef.current = true;
        if (swapGuardTimerRef.current) {
          clearTimeout(swapGuardTimerRef.current);
        }

        audio.loop = false;
        audio.src = blobUrl;
        audio.defaultPlaybackRate = speechSpeedRef.current;
        audio.playbackRate = speechSpeedRef.current;
        audio.volume = speechVolumeRef.current;

        const now = Date.now();
        utteranceStartedAtRef.current = now;
        chunkStartedAtRef.current = now;
        lastAudioProgressAtRef.current = now;
        lastAudioCurrentTimeRef.current = 0;
        chunkExpectedMsRef.current = estimatedChunkMs;

        if ('mediaSession' in navigator) {
          navigator.mediaSession.playbackState = 'playing';
        }

        const p = audio.play();
        swapGuardTimerRef.current = setTimeout(() => {
          isSwappingSrcRef.current = false;
          swapGuardTimerRef.current = null;
        }, 350);

        if (p && typeof p.then === 'function') {
          p.then(() => {
            if (playbackSessionIdRef.current !== sessionId) return;
            isSwappingSrcRef.current = false;
            consecutiveSkipRef.current = 0;
            lastAudioProgressAtRef.current = Date.now();
          }).catch((err) => {
            isSwappingSrcRef.current = false;
            if (playbackSessionIdRef.current !== sessionId || !shouldBePlayingRef.current) return;
            const errName = (err as Error)?.name || '';
            if (errName === 'AbortError') return;
            if (isCapacitorNative()) {
              startLocalSystemSpeech();
              return;
            }
            handleNeuralRetryOrAdvance(
              `play_rejected:${errName || (err as Error)?.message || 'unknown'}`,
              voiceId,
              false
            );
          });
        }

        prefetchUpcomingChunks(book, page, index + 1, voiceId, pitch, 6);
      };

      if (cachedUrl) {
        playRealMp3Url(cachedUrl);
      } else {
        isFetchingCurrentChunkRef.current = true;
        fetchStartedAtRef.current = Date.now();
        setIsTtsConnecting(true);
        startSilentAudioKeepAlive();
        prefetchUpcomingChunks(book, page, index + 1, voiceId, pitch, 6);

        getOrFetchChunkAudioUrl(sentenceToRead, voiceId, pitch)
          .then((blobUrl) => {
            if (playbackSessionIdRef.current !== sessionId || !shouldBePlayingRef.current) return;
            playRealMp3Url(blobUrl);
          })
          .catch((err) => {
            if (playbackSessionIdRef.current !== sessionId || !shouldBePlayingRef.current) return;
            if (isCapacitorNative()) {
              startLocalSystemSpeech();
              return;
            }
            const errMsg = (err as Error)?.message || 'fetch_failed';
            handleNeuralRetryOrAdvance(`fetch_error:${errMsg}`, voiceId, true);
          });
      }
    };

    const startLocalSystemSpeech = () => {
      if (typeof window === 'undefined' || !window.speechSynthesis) {
        if (!isCapacitorNative()) {
          startNeuralMp3Playback(extractNeuralVoiceId(activeUri));
        } else {
          shouldBePlayingRef.current = false;
          setIsPlaying(false);
          setIsTtsConnecting(false);
          setTtsErrorMessage('Voz nativa indisponível neste aparelho.');
        }
        return;
      }

      // Pause silent WAV before local speechSynthesis so iOS audio session doesn't mute Web Speech
      stopTtsAudioElement();
      setIsTtsConnecting(false);
      localWatchdogRetriesRef.current = 0;

      const activeDeviceVoice = resolveSystemVoiceForUri(activeUri);
      const expectedMs = Math.max(
        9000,
        Math.ceil((processedSentence.length / Math.max(0.5, rate)) * 130) + 6000
      );
      utteranceStartedAtRef.current = Date.now();
      utteranceMaxDurationMsRef.current = expectedMs;

      const triggerWebSpeech = (forceNoVoiceObject = false) => {
        if (playbackSessionIdRef.current !== sessionId || !shouldBePlayingRef.current) return;

        const utterance = new SpeechSynthesisUtterance(processedSentence);
        utterance.lang = activeDeviceVoice?.lang || 'pt-BR';
        if (!forceNoVoiceObject && activeDeviceVoice) {
          utterance.voice = activeDeviceVoice;
        }
        utterance.rate = rate;
        utterance.pitch = pitch;
        utterance.volume = volume;

        utterance.onstart = () => {
          if (playbackSessionIdRef.current !== sessionId) return;
          localWatchdogRetriesRef.current = 0;
          utteranceStartedAtRef.current = Date.now();
          setIsPlaying(true);
          setHighlightedPhraseIndex(index);
          setTtsErrorMessage(null);
          if ('mediaSession' in navigator) {
            navigator.mediaSession.playbackState = 'playing';
          }
        };

        utterance.onend = () => {
          if (activeUtteranceRef.current === utterance) {
            activeUtteranceRef.current = null;
          }
          if (playbackSessionIdRef.current !== sessionId || !shouldBePlayingRef.current) return;
          advanceToNextChunk();
        };

        utterance.onerror = (event) => {
          if (activeUtteranceRef.current === utterance) {
            activeUtteranceRef.current = null;
          }
          if (playbackSessionIdRef.current !== sessionId) return;
          const benignErrors = ['interrupted', 'canceled', 'success'];
          if (event.error && benignErrors.includes(event.error)) {
            return;
          }
          console.warn('[Local TTS] playback event:', event.error || event);
          // Retry once without forcing a specific voice object on iOS, then advance without stalling
          if (!forceNoVoiceObject && shouldBePlayingRef.current) {
            recordTtsStopLog({
              event: 'retry',
              reason: `local_tts_error:${event.error || 'unknown'}`,
              bookId: book.id,
              page,
              sentenceIndex: index,
            });
            triggerWebSpeech(true);
          } else {
            recordTtsStopLog({
              event: 'skip',
              reason: `local_tts_skip:${event.error || 'unknown'}`,
              bookId: book.id,
              page,
              sentenceIndex: index,
            });
            advanceToNextChunk();
          }
        };

        // Keep strong ref so browser GC never cancels onend
        activeUtteranceRef.current = utterance;
        utteranceStartedAtRef.current = Date.now();

        try {
          if (window.speechSynthesis.paused) {
            window.speechSynthesis.resume();
          }
          window.speechSynthesis.speak(utterance);
        } catch (err) {
          console.warn('[Local TTS] speak exception:', err);
          if (!forceNoVoiceObject) {
            triggerWebSpeech(true);
          }
        }
      };

      if (interrupt && (window.speechSynthesis.speaking || window.speechSynthesis.pending)) {
        window.speechSynthesis.cancel();
        speakDelayTimerRef.current = setTimeout(() => triggerWebSpeech(false), 45);
      } else {
        triggerWebSpeech(false);
      }
    };

    // 1. Curated realistic neural background voices (Antonio, Francisca, Thalita, Duarte, Raquel, Guy, Jenny, Elvira)
    // Used on both web and native IPA with continuous pre-fetched MP3 streaming & silent keep-alive!
    if (isNeuralVoiceUri(activeUri)) {
      startNeuralMp3Playback();
      return;
    }

    // 2. Native Capacitor TTS for explicit local device voices when running inside .ipa/.apk
    const capPlugin = isCapacitorNative() ? getCapacitorTTSPlugin() : null;
    if (capPlugin) {
      stopTtsAudioElement();
      setIsTtsConnecting(false);
      const activeDeviceVoice = resolveSystemVoiceForUri(activeUri);

      const runCapacitorSpeak = async (allowVoiceIndex = true) => {
        try {
          if (interrupt) {
            await capPlugin.stop().catch(() => {});
          }
          if (playbackSessionIdRef.current !== sessionId || !shouldBePlayingRef.current) return;
          utteranceStartedAtRef.current = Date.now();
          setIsPlaying(true);
          setTtsErrorMessage(null);
          if ('mediaSession' in navigator) {
            navigator.mediaSession.playbackState = 'playing';
          }
          const voiceIndex =
            allowVoiceIndex && activeDeviceVoice
              ? capacitorVoiceIndexMapRef.current.get(activeDeviceVoice.voiceURI)
              : undefined;
          const speakOptions: {
            text: string;
            lang: string;
            rate: number;
            pitch: number;
            volume: number;
            category: string;
            voice?: number;
          } = {
            text: processedSentence,
            lang: activeDeviceVoice?.lang || 'pt-BR',
            rate: Math.min(2.0, Math.max(0.5, rate)),
            pitch: Math.min(2.0, Math.max(0.5, pitch)),
            volume: Math.min(1.0, Math.max(0.0, volume)),
            category: 'playback',
          };
          if (typeof voiceIndex === 'number' && Number.isInteger(voiceIndex) && voiceIndex >= 0) {
            speakOptions.voice = voiceIndex;
          }
          await capPlugin.speak(speakOptions);
          advanceToNextChunk();
        } catch (err) {
          if (playbackSessionIdRef.current !== sessionId || !shouldBePlayingRef.current) return;
          if (allowVoiceIndex) {
            console.warn('[Capacitor TTS] retrying without explicit voice index:', err);
            runCapacitorSpeak(false);
            return;
          }
          console.warn('[Capacitor TTS] falling back to Web Speech:', err);
          startLocalSystemSpeech();
        }
      };
      runCapacitorSpeak(true);
      return;
    }

    // 3. Web Speech API fallback for local voices
    startLocalSystemSpeech();
  };

  const handleAudioEnded = (source = 'onEnded') => {
    if (isPlayingPlaceholderRef.current) return;
    if (!shouldBePlayingRef.current) return;
    if (!isNeuralVoiceUri(selectedVoiceUriRef.current)) return;

    const book = activeBookRef.current;
    if (!book) return;

    const pos = neuralChunkPositionRef.current || {
      page: currentPageRef.current,
      index: currentSentenceIndexRef.current,
    };

    const guardKey = `${book.id}:${pos.page}:${pos.index}`;
    if (lastEndedGuardRef.current === guardKey) {
      return;
    }
    lastEndedGuardRef.current = guardKey;
    consecutiveSkipRef.current = 0;
    chunkRetryRef.current = { key: '', attempts: 0 };

    if (source !== 'onEnded') {
      recordTtsStopLog({
        event: 'ended_missed',
        reason: source,
        bookId: book.id,
        page: pos.page,
        sentenceIndex: pos.index,
      });
    }

    const pageChunks = splitTextIntoChunks(book.content[pos.page - 1] || '', 200);

    if (pos.index + 1 < pageChunks.length) {
      const nextIdx = pos.index + 1;
      currentSentenceIndexRef.current = nextIdx;
      setCurrentSentenceIndex(nextIdx);
      saveTtsPosition(book.id, pos.page, nextIdx);
      speakCurrentSentenceRef.current(pos.page, nextIdx, undefined, false);
    } else if (pos.page < book.totalPages) {
      const nextPage = pos.page + 1;
      currentPageRef.current = nextPage;
      currentSentenceIndexRef.current = 0;
      setCurrentPage(nextPage);
      setCurrentSentenceIndex(0);
      saveTtsPosition(book.id, nextPage, 0);
      notifyPageChangedIfNeeded(book, nextPage);
      speakCurrentSentenceRef.current(nextPage, 0, undefined, false);
    } else {
      recordTtsStopLog({
        event: 'stop',
        reason: 'Fim do livro',
        bookId: book.id,
        page: pos.page,
        sentenceIndex: pos.index,
      });
      shouldBePlayingRef.current = false;
      setIsPlaying(false);
      setHighlightedPhraseIndex(null);
      stopTtsAudioElement();
      if ('mediaSession' in navigator) {
        navigator.mediaSession.playbackState = 'paused';
      }
    }
  };

  const handlePlay = useCallback(() => {
    if (!activeBookRef.current) return;
    setTtsErrorMessage(null);
    lastEndedGuardRef.current = '';
    consecutiveSkipRef.current = 0;
    chunkRetryRef.current = { key: '', attempts: 0 };
    shouldBePlayingRef.current = true;
    setIsPlaying(true);
    if ('mediaSession' in navigator) {
      navigator.mediaSession.playbackState = 'playing';
    }
    if (isNeuralVoiceUri(selectedVoiceUriRef.current)) {
      startSilentAudioKeepAlive();
    }
    speakCurrentSentenceRef.current(
      currentPageRef.current,
      currentSentenceIndexRef.current,
      undefined,
      true
    );
  }, []);

  const handlePause = useCallback((reason: string = 'user_pause') => {
    const safeReason = typeof reason === 'string' ? reason : 'user_pause';
    const book = activeBookRef.current;
    if (shouldBePlayingRef.current) {
      recordTtsStopLog({
        event: 'pause',
        reason: safeReason,
        bookId: book?.id,
        page: currentPageRef.current,
        sentenceIndex: currentSentenceIndexRef.current,
      });
    }
    shouldBePlayingRef.current = false;
    setIsPlaying(false);
    setIsTtsConnecting(false);
    stopTtsAudioElement();
    cancelActiveSpeech();
    if (book) {
      saveTtsPosition(book.id, currentPageRef.current, currentSentenceIndexRef.current);
    }
    if ('mediaSession' in navigator) {
      navigator.mediaSession.playbackState = 'paused';
    }
  }, []);

  const handleStop = useCallback(() => {
    const book = activeBookRef.current;
    if (book) {
      recordTtsStopLog({
        event: 'stop',
        reason: 'manual_stop',
        bookId: book.id,
        page: currentPageRef.current,
        sentenceIndex: currentSentenceIndexRef.current,
      });
    }
    shouldBePlayingRef.current = false;
    setIsPlaying(false);
    setIsTtsConnecting(false);
    setHighlightedPhraseIndex(null);
    setSleepTimeLeft(null);
    setSelectedSleepDuration(null);
    lastEndedGuardRef.current = '';
    consecutiveSkipRef.current = 0;
    chunkRetryRef.current = { key: '', attempts: 0 };
    stopTtsAudioElement();
    cancelActiveSpeech();
    activeBookRef.current = null;
    setActiveAudioBook(null);
    if ('mediaSession' in navigator) {
      navigator.mediaSession.playbackState = 'none';
    }
  }, []);

  const handlePlayBook = useCallback(
    (book: Book, startPage?: number, startSentenceIndex?: number) => {
      const sameBook = activeBookRef.current?.id === book.id;

      let targetPage = startPage ?? book.currentPage ?? 1;
      let targetSentence = startSentenceIndex ?? 0;

      if (startPage === undefined && startSentenceIndex === undefined) {
        const savedPos = loadTtsPosition(book.id);
        if (savedPos && savedPos.page === targetPage) {
          const chunks = splitTextIntoChunks(book.content[targetPage - 1] || '', 200);
          if (savedPos.sentenceIndex < chunks.length) {
            targetSentence = savedPos.sentenceIndex;
          }
        }
      }

      targetPage = Math.max(1, Math.min(book.totalPages || 1, targetPage));

      if (!sameBook) {
        cancelActiveSpeech();
        stopTtsAudioElement();
        lastPersistedPageRef.current = { bookId: book.id, page: targetPage };
      }

      activeBookRef.current = book;
      currentPageRef.current = targetPage;
      currentSentenceIndexRef.current = targetSentence;
      setActiveAudioBook(book);
      setCurrentPage(targetPage);
      setCurrentSentenceIndex(targetSentence);
      setHighlightedPhraseIndex(targetSentence);
      setTtsErrorMessage(null);
      saveTtsPosition(book.id, targetPage, targetSentence);
      notifyPageChangedIfNeeded(book, targetPage);

      lastEndedGuardRef.current = '';
      consecutiveSkipRef.current = 0;
      chunkRetryRef.current = { key: '', attempts: 0 };
      shouldBePlayingRef.current = true;
      setIsPlaying(true);
      if ('mediaSession' in navigator) {
        navigator.mediaSession.playbackState = 'playing';
      }
      if (isNeuralVoiceUri(selectedVoiceUriRef.current)) {
        startSilentAudioKeepAlive();
      }
      speakCurrentSentenceRef.current(targetPage, targetSentence, undefined, true);
    },
    []
  );

  const handleTogglePlayPause = useCallback(() => {
    if (shouldBePlayingRef.current) {
      handlePause();
    } else {
      handlePlay();
    }
  }, [handlePause, handlePlay]);

  const handleSkipSentences = useCallback((delta: number) => {
    const book = activeBookRef.current;
    if (!book) return;

    let targetPage = currentPageRef.current;
    let targetIndex = currentSentenceIndexRef.current + delta;

    while (targetIndex < 0 && targetPage > 1) {
      targetPage -= 1;
      const prevChunks = splitTextIntoChunks(book.content[targetPage - 1] || '', 200);
      targetIndex += Math.max(1, prevChunks.length);
    }
    if (targetIndex < 0) targetIndex = 0;

    let currChunks = splitTextIntoChunks(book.content[targetPage - 1] || '', 200);
    while (targetIndex >= currChunks.length && targetPage < book.totalPages) {
      targetIndex -= Math.max(1, currChunks.length);
      targetPage += 1;
      currChunks = splitTextIntoChunks(book.content[targetPage - 1] || '', 200);
    }
    if (currChunks.length > 0 && targetIndex >= currChunks.length) {
      targetIndex = currChunks.length - 1;
    }

    const pageChanged = currentPageRef.current !== targetPage;
    currentPageRef.current = targetPage;
    currentSentenceIndexRef.current = targetIndex;
    if (pageChanged) {
      setCurrentPage(targetPage);
      notifyPageChangedIfNeeded(book, targetPage);
    }
    setCurrentSentenceIndex(targetIndex);
    saveTtsPosition(book.id, targetPage, targetIndex);

    if (shouldBePlayingRef.current) {
      speakCurrentSentenceRef.current(targetPage, targetIndex, undefined, true);
    } else {
      setHighlightedPhraseIndex(targetIndex);
    }
  }, []);

  const handleSeekToPage = useCallback(
    (page: number, sentenceIndex = 0, keepPlayingState = true) => {
      const book = activeBookRef.current;
      if (!book) return;
      const safePage = Math.max(1, Math.min(book.totalPages || 1, page));
      const pageChanged = currentPageRef.current !== safePage;
      currentPageRef.current = safePage;
      currentSentenceIndexRef.current = sentenceIndex;
      if (pageChanged) {
        setCurrentPage(safePage);
        notifyPageChangedIfNeeded(book, safePage);
      }
      setCurrentSentenceIndex(sentenceIndex);
      setHighlightedPhraseIndex(sentenceIndex > 0 ? sentenceIndex : null);
      saveTtsPosition(book.id, safePage, sentenceIndex);

      if (keepPlayingState && shouldBePlayingRef.current) {
        speakCurrentSentenceRef.current(safePage, sentenceIndex, undefined, true);
      }
    },
    []
  );

  const handleSetSpeed = useCallback((speed: number) => {
    setSpeechSpeedState(speed);
    speechSpeedRef.current = speed;
    if (typeof window !== 'undefined') {
      localStorage.setItem(TTS_SPEED_KEY, speed.toString());
    }
    if (isNeuralVoiceUri(selectedVoiceUriRef.current)) {
      const audio = ttsAudioRef.current;
      if (audio && !isPlayingPlaceholderRef.current) {
        audio.defaultPlaybackRate = speed;
        audio.playbackRate = speed;
      }
    } else if (shouldBePlayingRef.current) {
      speakCurrentSentenceRef.current(
        currentPageRef.current,
        currentSentenceIndexRef.current,
        undefined,
        true
      );
    }
  }, []);

  const handleSetPitch = useCallback((pitch: number) => {
    setSpeechPitchState(pitch);
    speechPitchRef.current = pitch;
    if (typeof window !== 'undefined') {
      localStorage.setItem(TTS_PITCH_KEY, pitch.toString());
    }
    if (shouldBePlayingRef.current) {
      speakCurrentSentenceRef.current(
        currentPageRef.current,
        currentSentenceIndexRef.current,
        undefined,
        true
      );
    }
  }, []);

  const handleSetVoiceUri = useCallback((uri: string) => {
    const normalized = uri || DEFAULT_BACKGROUND_VOICE_URI;
    setSelectedVoiceUriState(normalized);
    selectedVoiceUriRef.current = normalized;
    if (typeof window !== 'undefined') {
      localStorage.setItem(TTS_VOICE_URI_KEY, normalized);
    }
    if (shouldBePlayingRef.current) {
      speakCurrentSentenceRef.current(
        currentPageRef.current,
        currentSentenceIndexRef.current,
        normalized,
        true
      );
    }
  }, []);

  const handleSetSleepTimer = useCallback((minutes: number | null) => {
    if (minutes === null) {
      setSleepTimeLeft(null);
      setSelectedSleepDuration(null);
    } else {
      setSelectedSleepDuration(minutes);
      setSleepTimeLeft(minutes * 60);
    }
  }, []);

  const handleClearError = useCallback(() => {
    setTtsErrorMessage(null);
  }, []);

  const handleSyncBookMeta = useCallback((bookId: string, title: string, author: string) => {
    setActiveAudioBook((prev) => {
      if (!prev || prev.id !== bookId) return prev;
      if (prev.title === title && prev.author === author) return prev;
      return { ...prev, title, author };
    });
  }, []);

  const handleSyncBookDeleted = useCallback(
    (bookId: string) => {
      if (activeBookRef.current?.id === bookId) {
        handleStop();
      }
    },
    [handleStop]
  );

  const handleSyncSettings = useCallback((newSettings: AppSettings) => {
    settingsRef.current = newSettings;
  }, []);

  const handleRegisterPagePersistCallback = useCallback(
    (cb: ((bookId: string, page: number, progress: number) => void) | null) => {
      onPagePersistRef.current = cb;
    },
    []
  );

  const handleIsCurrentlyPlaying = useCallback(() => {
    return shouldBePlayingRef.current;
  }, []);

  // Fresh callback refs for MediaSession, watchdog & sleep timer
  const handlePlayRef = useRef(handlePlay);
  const handlePauseRef = useRef(handlePause);
  const handleSkipSentencesRef = useRef(handleSkipSentences);
  const speakCurrentSentenceRef = useRef(speakCurrentSentence);
  const handleAudioEndedRef = useRef(handleAudioEnded);

  handlePlayRef.current = handlePlay;
  handlePauseRef.current = handlePause;
  handleSkipSentencesRef.current = handleSkipSentences;
  speakCurrentSentenceRef.current = speakCurrentSentence;
  handleAudioEndedRef.current = handleAudioEnded;

  // Sleep Timer countdown (global so it works even after closing the book)
  useEffect(() => {
    if (sleepTimeLeft === null || sleepTimeLeft <= 0) return;

    const interval = setInterval(() => {
      setSleepTimeLeft((prev) => {
        if (prev === null || prev <= 1) {
          clearInterval(interval);
          handlePauseRef.current('sleep_timer');
          return null;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [sleepTimeLeft]);

  // Global MediaSession Metadata (only updates on book or page change, never per sentence!)
  useEffect(() => {
    if (typeof window === 'undefined' || !('mediaSession' in navigator) || !activeAudioBook) {
      return;
    }

    try {
      const coverSrc = activeAudioBook.coverImage || '/icon.png';
      const coverType = coverSrc.startsWith('data:image/jpeg')
        ? 'image/jpeg'
        : coverSrc.startsWith('data:image/webp')
          ? 'image/webp'
          : 'image/png';

      navigator.mediaSession.metadata = new MediaMetadata({
        title: `${activeAudioBook.title} — Pág. ${currentPage}`,
        artist: activeAudioBook.author || 'Autor Desconhecido',
        album: 'Leitor YuBooks',
        artwork: [
          { src: coverSrc, sizes: '192x192', type: coverType },
          { src: coverSrc, sizes: '512x512', type: coverType },
        ],
      });
    } catch (e) {
      console.warn('[MediaSession] Failed to set metadata:', e);
    }
  }, [
    activeAudioBook?.id,
    activeAudioBook?.title,
    activeAudioBook?.author,
    activeAudioBook?.coverImage,
    currentPage,
  ]);

  // Global MediaSession Action Handlers (registered once!)
  useEffect(() => {
    if (typeof window === 'undefined' || !('mediaSession' in navigator)) return;

    const actions: Array<[MediaSessionAction, MediaSessionActionHandler]> = [
      ['play', () => handlePlayRef.current()],
      ['pause', () => handlePauseRef.current('mediasession_pause')],
      ['previoustrack', () => handleSkipSentencesRef.current(-3)],
      ['nexttrack', () => handleSkipSentencesRef.current(3)],
      ['seekbackward', () => handleSkipSentencesRef.current(-1)],
      ['seekforward', () => handleSkipSentencesRef.current(1)],
    ];

    for (const [action, handler] of actions) {
      try {
        navigator.mediaSession.setActionHandler(action, handler);
      } catch {
        // Ignore unsupported action
      }
    }

    return () => {
      for (const [action] of actions) {
        try {
          navigator.mediaSession.setActionHandler(action, null);
        } catch {
          // Ignore
        }
      }
    };
  }, []);

  // Global Background Watchdog & Auto-Resume (handles screen lock, backgrounding, dropped onend, stalls, timeouts)
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const advanceLocalToNext = (book: Book, reason: string) => {
      const page = currentPageRef.current;
      const idx = currentSentenceIndexRef.current;
      const pageChunks = splitTextIntoChunks(book.content[page - 1] || '', 200);
      localWatchdogRetriesRef.current = 0;

      recordTtsStopLog({
        event: 'ended_missed',
        reason,
        bookId: book.id,
        page,
        sentenceIndex: idx,
      });

      if (idx + 1 < pageChunks.length) {
        speakCurrentSentenceRef.current(page, idx + 1, undefined, true);
      } else if (page < book.totalPages) {
        notifyPageChangedIfNeeded(book, page + 1);
        speakCurrentSentenceRef.current(page + 1, 0, undefined, true);
      } else {
        shouldBePlayingRef.current = false;
        setIsPlaying(false);
        setHighlightedPhraseIndex(null);
        stopTtsAudioElement();
      }
    };

    const recoverPlaybackIfNeeded = (reason: string) => {
      const book = activeBookRef.current;
      if (!shouldBePlayingRef.current || !book) return;
      if (isCapacitorNative() && getCapacitorTTSPlugin()) return;

      if ('mediaSession' in navigator) {
        navigator.mediaSession.playbackState = 'playing';
      }

      if (isNeuralVoiceUri(selectedVoiceUriRef.current)) {
        startSilentAudioKeepAlive();
        const audio = ttsAudioRef.current;
        if (!audio) return;

        const now = Date.now();
        const page = currentPageRef.current;
        const idx = currentSentenceIndexRef.current;
        const chunkKey = `${book.id}:${page}:${idx}`;

        // 1. Fetch timeout recovery (never hang forever waiting on mobile network)
        if (isFetchingCurrentChunkRef.current) {
          if (fetchStartedAtRef.current > 0 && now - fetchStartedAtRef.current > 15000) {
            isFetchingCurrentChunkRef.current = false;
            fetchStartedAtRef.current = 0;
            if (chunkRetryRef.current.key !== chunkKey) {
              chunkRetryRef.current = { key: chunkKey, attempts: 0 };
            }
            if (chunkRetryRef.current.attempts < 1) {
              chunkRetryRef.current.attempts += 1;
              recordTtsStopLog({
                event: 'timeout',
                reason: `fetch_timeout:${reason} (tentando novamente)`,
                bookId: book.id,
                page,
                sentenceIndex: idx,
              });
              speakCurrentSentenceRef.current(page, idx, undefined, false);
            } else {
              recordTtsStopLog({
                event: 'skip',
                reason: `fetch_timeout:${reason} (avançando)`,
                bookId: book.id,
                page,
                sentenceIndex: idx,
              });
              chunkRetryRef.current = { key: '', attempts: 0 };
              handleAudioEndedRef.current('fetch_timeout_skip');
            }
          }
          return;
        }

        // 2. Audio ended without firing onEnded (common iOS WebKit background bug)
        if (audio.ended && !isSwappingSrcRef.current) {
          handleAudioEndedRef.current(`watchdog_ended:${reason}`);
          return;
        }

        // 3. Audio reached end of duration without firing ended event
        if (
          !isSwappingSrcRef.current &&
          Number.isFinite(audio.duration) &&
          audio.duration > 0.3 &&
          audio.currentTime >= audio.duration - 0.15 &&
          now - lastAudioProgressAtRef.current > 1100
        ) {
          handleAudioEndedRef.current(`watchdog_at_eof:${reason}`);
          return;
        }

        // 4. Unexpectedly paused while supposed to be playing
        if (audio.paused && !isSwappingSrcRef.current) {
          recordTtsStopLog({
            event: 'recover',
            reason: `resume_paused:${reason}`,
            bookId: book.id,
            page,
            sentenceIndex: idx,
          });
          const p = audio.play();
          if (p && typeof p.catch === 'function') {
            p.catch((err) => {
              if (!shouldBePlayingRef.current) return;
              const errName = (err as Error)?.name || '';
              if (errName === 'AbortError') return;
              if (chunkRetryRef.current.key !== chunkKey) {
                chunkRetryRef.current = { key: chunkKey, attempts: 0 };
              }
              if (chunkRetryRef.current.attempts < 1) {
                chunkRetryRef.current.attempts += 1;
                speakCurrentSentenceRef.current(page, idx, undefined, false);
              } else {
                chunkRetryRef.current = { key: '', attempts: 0 };
                handleAudioEndedRef.current(`resume_failed_skip:${errName}`);
              }
            });
          }
          return;
        }

        // 5. Playing state stuck with frozen currentTime or exceeded chunk max duration
        if (
          !isSwappingSrcRef.current &&
          chunkStartedAtRef.current > 0 &&
          now - chunkStartedAtRef.current > chunkExpectedMsRef.current
        ) {
          handleAudioEndedRef.current(`watchdog_chunk_timeout:${reason}`);
          return;
        }

        if (
          !isSwappingSrcRef.current &&
          !audio.paused &&
          lastAudioProgressAtRef.current > 0 &&
          now - lastAudioProgressAtRef.current > 5500
        ) {
          if (chunkRetryRef.current.key !== chunkKey) {
            chunkRetryRef.current = { key: chunkKey, attempts: 0 };
          }
          if (chunkRetryRef.current.attempts < 1) {
            chunkRetryRef.current.attempts += 1;
            recordTtsStopLog({
              event: 'stall',
              reason: `audio_stalled:${reason} (tentando novamente)`,
              bookId: book.id,
              page,
              sentenceIndex: idx,
            });
            speakCurrentSentenceRef.current(page, idx, undefined, false);
          } else {
            chunkRetryRef.current = { key: '', attempts: 0 };
            handleAudioEndedRef.current(`audio_stalled_skip:${reason}`);
          }
        }
        return;
      }

      // Local Web Speech API recovery
      if (!window.speechSynthesis) return;

      if (window.speechSynthesis.paused) {
        try {
          window.speechSynthesis.resume();
        } catch {
          // Ignore
        }
      }

      const elapsed = Date.now() - utteranceStartedAtRef.current;

      if (elapsed > utteranceMaxDurationMsRef.current) {
        window.speechSynthesis.cancel();
        advanceLocalToNext(book, `local_timeout:${reason}`);
        return;
      }

      if (
        !window.speechSynthesis.speaking &&
        !window.speechSynthesis.pending &&
        !speakDelayTimerRef.current &&
        elapsed > 2500
      ) {
        if (localWatchdogRetriesRef.current < 1) {
          localWatchdogRetriesRef.current += 1;
          recordTtsStopLog({
            event: 'recover',
            reason: `local_retry:${reason}`,
            bookId: book.id,
            page: currentPageRef.current,
            sentenceIndex: currentSentenceIndexRef.current,
          });
          speakCurrentSentenceRef.current(
            currentPageRef.current,
            currentSentenceIndexRef.current,
            undefined,
            true
          );
        } else {
          advanceLocalToNext(book, `local_stopped_skip:${reason}`);
        }
      }
    };

    const handleVisibilityChange = () =>
      recoverPlaybackIfNeeded(`visibility:${document.visibilityState}`);
    const handlePageHide = () => recoverPlaybackIfNeeded('pagehide');
    const handlePageShow = () => recoverPlaybackIfNeeded('pageshow');
    const handleFocus = () => recoverPlaybackIfNeeded('focus');
    const handleOnline = () => recoverPlaybackIfNeeded('online');

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('pageshow', handlePageShow);
    window.addEventListener('focus', handleFocus);
    window.addEventListener('online', handleOnline);

    const watchdogInterval = setInterval(() => {
      recoverPlaybackIfNeeded('interval');
    }, 1000);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('pageshow', handlePageShow);
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('online', handleOnline);
      clearInterval(watchdogInterval);
    };
  }, []);

  const actionsValue = useMemo<AudioPlayerActions>(
    () => ({
      playBook: handlePlayBook,
      togglePlayPause: handleTogglePlayPause,
      play: handlePlay,
      pause: handlePause,
      stop: handleStop,
      skipSentences: handleSkipSentences,
      seekToPage: handleSeekToPage,
      setSpeed: handleSetSpeed,
      setPitch: handleSetPitch,
      setVoiceUri: handleSetVoiceUri,
      setSleepTimer: handleSetSleepTimer,
      clearError: handleClearError,
      syncBookMeta: handleSyncBookMeta,
      syncBookDeleted: handleSyncBookDeleted,
      syncSettings: handleSyncSettings,
      registerPagePersistCallback: handleRegisterPagePersistCallback,
      isCurrentlyPlaying: handleIsCurrentlyPlaying,
    }),
    [
      handlePlayBook,
      handleTogglePlayPause,
      handlePlay,
      handlePause,
      handleStop,
      handleSkipSentences,
      handleSeekToPage,
      handleSetSpeed,
      handleSetPitch,
      handleSetVoiceUri,
      handleSetSleepTimer,
      handleClearError,
      handleSyncBookMeta,
      handleSyncBookDeleted,
      handleSyncSettings,
      handleRegisterPagePersistCallback,
      handleIsCurrentlyPlaying,
    ]
  );

  const stateValue = useMemo<AudioPlayerState>(
    () => ({
      activeAudioBook,
      isPlaying,
      isTtsConnecting,
      ttsErrorMessage,
      currentPage,
      currentSentenceIndex,
      highlightedPhraseIndex,
      progress,
      speechSpeed,
      speechPitch,
      selectedVoiceUri,
      voices,
      neuralVoices,
      resolvedMaleVoice,
      resolvedFemaleVoice,
      sleepTimeLeft,
      selectedSleepDuration,
    }),
    [
      activeAudioBook,
      isPlaying,
      isTtsConnecting,
      ttsErrorMessage,
      currentPage,
      currentSentenceIndex,
      highlightedPhraseIndex,
      progress,
      speechSpeed,
      speechPitch,
      selectedVoiceUri,
      voices,
      neuralVoices,
      resolvedMaleVoice,
      resolvedFemaleVoice,
      sleepTimeLeft,
      selectedSleepDuration,
    ]
  );

  return (
    <AudioPlayerActionsContext.Provider value={actionsValue}>
      <AudioPlayerStateContext.Provider value={stateValue}>
        {/* Dedicated silent keep-alive <audio playsInline loop>: keeps iOS AVAudioSession active during neural fetch/swap gaps */}
        <audio
          ref={keepAliveAudioRef}
          src={silentWavUrl || undefined}
          playsInline
          loop
          preload="auto"
          aria-hidden="true"
          className="fixed w-0 h-0 opacity-0 pointer-events-none"
        />
        {/* Global persistent TTS <audio playsInline> element: NEVER unmounts when closing a book */}
        <audio
          ref={ttsAudioRef}
          playsInline
          preload="auto"
          onEnded={() => handleAudioEndedRef.current('onEnded')}
          onPause={() => {
            const audio = ttsAudioRef.current;
            if (
              !audio ||
              !shouldBePlayingRef.current ||
              !isNeuralVoiceUri(selectedVoiceUriRef.current) ||
              isSwappingSrcRef.current ||
              isFetchingCurrentChunkRef.current ||
              audio.ended
            ) {
              return;
            }
            const book = activeBookRef.current;
            const page = currentPageRef.current;
            const idx = currentSentenceIndexRef.current;
            recordTtsStopLog({
              event: 'unexpected_pause',
              reason: 'audio_onpause_unexpected',
              bookId: book?.id,
              page,
              sentenceIndex: idx,
            });
            setTimeout(() => {
              const cur = ttsAudioRef.current;
              if (
                !cur ||
                !shouldBePlayingRef.current ||
                isSwappingSrcRef.current ||
                isFetchingCurrentChunkRef.current ||
                cur.ended ||
                !cur.paused
              ) {
                return;
              }
              cur.play().catch((err) => {
                if (!shouldBePlayingRef.current) return;
                const errName = (err as Error)?.name || '';
                if (errName === 'AbortError') return;
                const chunkKey = `${book?.id}:${page}:${idx}`;
                if (chunkRetryRef.current.key !== chunkKey) {
                  chunkRetryRef.current = { key: chunkKey, attempts: 0 };
                }
                if (chunkRetryRef.current.attempts < 1) {
                  chunkRetryRef.current.attempts += 1;
                  speakCurrentSentenceRef.current(page, idx, undefined, false);
                } else {
                  chunkRetryRef.current = { key: '', attempts: 0 };
                  handleAudioEndedRef.current(`pause_resume_skip:${errName}`);
                }
              });
            }, 150);
          }}
          onError={() => {
            if (
              !isPlayingPlaceholderRef.current &&
              shouldBePlayingRef.current &&
              isNeuralVoiceUri(selectedVoiceUriRef.current)
            ) {
              const book = activeBookRef.current;
              const page = currentPageRef.current;
              const idx = currentSentenceIndexRef.current;
              const chunkKey = `${book?.id}:${page}:${idx}`;
              const mediaErr = ttsAudioRef.current?.error?.code ?? 'unknown';
              setIsTtsConnecting(false);
              if (chunkRetryRef.current.key !== chunkKey) {
                chunkRetryRef.current = { key: chunkKey, attempts: 0 };
              }
              if (chunkRetryRef.current.attempts < 1) {
                chunkRetryRef.current.attempts += 1;
                recordTtsStopLog({
                  event: 'error',
                  reason: `audio_element_error_code_${mediaErr} (tentando novamente)`,
                  bookId: book?.id,
                  page,
                  sentenceIndex: idx,
                });
                if (book) {
                  const rawText = book.content[page - 1] || '';
                  const chunks = splitTextIntoChunks(rawText, 200);
                  const sent = chunks[idx];
                  if (sent) {
                    evictAudioBlobFromCache(
                      extractNeuralVoiceId(selectedVoiceUriRef.current),
                      speechPitchRef.current,
                      applyPronunciationRules(sent)
                    );
                  }
                }
                retryTimerRef.current = setTimeout(() => {
                  retryTimerRef.current = null;
                  if (shouldBePlayingRef.current) {
                    speakCurrentSentenceRef.current(page, idx, undefined, false);
                  }
                }, 300);
              } else {
                chunkRetryRef.current = { key: '', attempts: 0 };
                recordTtsStopLog({
                  event: 'skip',
                  reason: `audio_element_error_code_${mediaErr} (avançando)`,
                  bookId: book?.id,
                  page,
                  sentenceIndex: idx,
                });
                handleAudioEndedRef.current(`audio_error_skip_${mediaErr}`);
              }
            }
          }}
          onStalled={() => {
            if (!shouldBePlayingRef.current || isSwappingSrcRef.current || isFetchingCurrentChunkRef.current) return;
            recordTtsStopLog({
              event: 'stall',
              reason: 'audio_onstalled',
              bookId: activeBookRef.current?.id,
              page: currentPageRef.current,
              sentenceIndex: currentSentenceIndexRef.current,
            });
          }}
          onWaiting={() => {
            if (!shouldBePlayingRef.current || isSwappingSrcRef.current) return;
            lastAudioProgressAtRef.current = Date.now();
          }}
          onLoadedMetadata={() => {
            const audio = ttsAudioRef.current;
            if (audio && !isPlayingPlaceholderRef.current) {
              const rate = Math.max(0.5, speechSpeedRef.current);
              audio.defaultPlaybackRate = rate;
              audio.playbackRate = rate;
              if (Number.isFinite(audio.duration) && audio.duration > 0) {
                chunkExpectedMsRef.current = Math.max(
                  8000,
                  Math.ceil((audio.duration / rate) * 1000) + 4500
                );
              }
            }
          }}
          onPlay={() => {
            const audio = ttsAudioRef.current;
            if (audio && !isPlayingPlaceholderRef.current) {
              isSwappingSrcRef.current = false;
              audio.playbackRate = speechSpeedRef.current;
              lastAudioProgressAtRef.current = Date.now();
            }
          }}
          onPlaying={() => {
            isSwappingSrcRef.current = false;
            lastAudioProgressAtRef.current = Date.now();
            if ('mediaSession' in navigator && shouldBePlayingRef.current) {
              navigator.mediaSession.playbackState = 'playing';
            }
          }}
          onTimeUpdate={() => {
            const audio = ttsAudioRef.current;
            if (!audio || isPlayingPlaceholderRef.current || !shouldBePlayingRef.current) return;
            if (Math.abs(audio.currentTime - lastAudioCurrentTimeRef.current) > 0.05) {
              lastAudioCurrentTimeRef.current = audio.currentTime;
              lastAudioProgressAtRef.current = Date.now();
            }
            if (audio.currentTime >= 3.0 && chunkRetryRef.current.attempts > 0) {
              const curKey = `${activeBookRef.current?.id}:${currentPageRef.current}:${currentSentenceIndexRef.current}`;
              if (chunkRetryRef.current.key === curKey) {
                chunkRetryRef.current = { key: '', attempts: 0 };
              }
            }
            // Preload next phrases once playback reaches 40% of the current chunk
            if (
              Number.isFinite(audio.duration) &&
              audio.duration > 0 &&
              audio.currentTime / audio.duration >= 0.4 &&
              activeBookRef.current
            ) {
              const p = currentPageRef.current;
              const i = currentSentenceIndexRef.current;
              const key = `${activeBookRef.current.id}:${p}:${i}`;
              if (lastPrefetchCheckKeyRef.current !== key) {
                lastPrefetchCheckKeyRef.current = key;
                prefetchUpcomingChunks(
                  activeBookRef.current,
                  p,
                  i + 1,
                  extractNeuralVoiceId(selectedVoiceUriRef.current),
                  speechPitchRef.current,
                  6
                );
              }
            }
          }}
          aria-hidden="true"
          className="fixed w-0 h-0 opacity-0 pointer-events-none"
        />
        {children}
      </AudioPlayerStateContext.Provider>
    </AudioPlayerActionsContext.Provider>
  );
}

export function useAudioPlayerState(): AudioPlayerState {
  const ctx = useContext(AudioPlayerStateContext);
  if (!ctx) {
    throw new Error('useAudioPlayerState must be used inside AudioPlayerProvider');
  }
  return ctx;
}

export function useAudioPlayerActions(): AudioPlayerActions {
  const ctx = useContext(AudioPlayerActionsContext);
  if (!ctx) {
    throw new Error('useAudioPlayerActions must be used inside AudioPlayerProvider');
  }
  return ctx;
}
