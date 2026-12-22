import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Book, UserProfile, AppSettings, Annotation, TranslatedBook, CharacterGlossaryEntry } from './types';
import { AVATAR_TEMPLATES, LEGACY_AVATAR_URLS } from './mockData';

// Component Imports
import Library from './components/Library';
import BookSearch from './components/BookSearch';
import TranslatedBooks from './components/TranslatedBooks';
import Settings from './components/Settings';
import LiquidGlassTabBar, { AppTab } from './components/LiquidGlassTabBar';
import ReaderView from './components/ReaderView';
import MiniPlayer from './components/MiniPlayer';
import { AudioPlayerProvider, useAudioPlayerActions } from './contexts/AudioPlayerContext';
import {
  AuthProvider,
  deleteCloudBook,
  loadCloudBookContent,
  loadCloudUserState,
  sanitizeDocId,
  saveCloudBook,
  saveCloudPreferences,
  saveCloudProfile,
  useAuth,
} from './contexts/AuthContext';
import { stripBlankPagesFromBook } from './utils/bookParser';
import { fetchBookSynopsis } from './utils/bookSynopsis';
import { isCapacitorNative } from './utils/ttsUtils';
import { translateTextDirect } from './utils/nativeApiFallback';

const DEFAULT_SETTINGS: AppSettings = {
  theme: 'dark',
  accentColor: '#3b82f6', // Liquid Blue default
  glassIntensity: 45,
  animationsEnabled: true,
  fontSizeMultiplier: 1.0,
  defaultSpeechSpeed: 1.0,
  defaultSpeechPitch: 1.0,
  defaultVoiceURI: '',
  openLastReadOnStartup: false,
  customGestures: true,
  infiniteReading: false,
  pronunciations: []
};

interface AppContentProps {
  settings: AppSettings;
  setSettings: React.Dispatch<React.SetStateAction<AppSettings>>;
}

function AppContent({ settings, setSettings }: AppContentProps) {
  // Subscribe ONLY to stable actions so App & Library never re-render during TTS sentence reading
  const audioActions = useAudioPlayerActions();
  const { user, authReady } = useAuth();
  const hydratedUidRef = useRef<string | null>(null);
  const lastProfileSigRef = useRef<string>('');
  const lastPrefsSigRef = useRef<string>('');
  const lastBookSigsRef = useRef<Map<string, string>>(new Map());
  const uploadedContentIdsRef = useRef<Set<string>>(new Set());
  const skipNextCloudPushRef = useRef<boolean>(false);

  // 1. Core State Managers
  const [activeTab, setActiveTab] = useState<AppTab>('library');
  const [isKeyboardVisible, setIsKeyboardVisible] = useState(false);
  const [showMiniPlayer, setShowMiniPlayer] = useState(false);

  useEffect(() => {
    if (isCapacitorNative()) {
      import('@capacitor/status-bar').then(({ StatusBar, Style }) => {
        StatusBar.setStyle({ style: Style.Dark }).catch(() => {});
        StatusBar.setBackgroundColor({ color: '#07070b' }).catch(() => {});
      }).catch(() => {});

      import('@capacitor/splash-screen').then(({ SplashScreen }) => {
        SplashScreen.hide().catch(() => {});
      }).catch(() => {});
    }
  }, []);

  useEffect(() => {
    const handleFocusIn = (e: FocusEvent) => {
      const target = e.target as HTMLElement;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
        setIsKeyboardVisible(true);
      }
    };
    const handleFocusOut = () => {
      setIsKeyboardVisible(false);
    };

    document.addEventListener('focusin', handleFocusIn);
    document.addEventListener('focusout', handleFocusOut);
    return () => {
      document.removeEventListener('focusin', handleFocusIn);
      document.removeEventListener('focusout', handleFocusOut);
    };
  }, []);

  const [books, setBooks] = useState<Book[]>(() => {
    try {
      const saved = localStorage.getItem('yubooks_stored_books');
      const parsed: Book[] = saved ? JSON.parse(saved) : [];
      return Array.isArray(parsed) ? parsed.map(stripBlankPagesFromBook) : [];
    } catch {
      return [];
    }
  });
  const booksRef = useRef<Book[]>(books);
  useEffect(() => {
    booksRef.current = books;
  }, [books]);

  const [userProfile, setUserProfile] = useState<UserProfile>(() => {
    const saved = localStorage.getItem('yubooks_stored_profile');
    if (saved) {
      try {
        const parsed = JSON.parse(saved) as UserProfile;
        if (!parsed.avatar || LEGACY_AVATAR_URLS.includes(parsed.avatar)) {
          return { ...parsed, avatar: AVATAR_TEMPLATES[0] };
        }
        return parsed;
      } catch {
        // Fallback to default profile
      }
    }
    return {
      name: 'Leitor YuBooks',
      avatar: AVATAR_TEMPLATES[0]
    };
  });
  const userProfileRef = useRef<UserProfile>(userProfile);
  useEffect(() => {
    userProfileRef.current = userProfile;
  }, [userProfile]);

  const [collections, setCollections] = useState<string[]>(() => {
    const saved = localStorage.getItem('yubooks_stored_collections');
    return saved ? JSON.parse(saved) : ['Estudos', 'Trabalho', 'Ficção'];
  });

  const [activeBook, setActiveBook] = useState<Book | null>(null);
  const [translatedBooks, setTranslatedBooks] = useState<TranslatedBook[]>(() => {
    try {
      const saved = localStorage.getItem('yubooks_translated_books');
      const parsed: TranslatedBook[] = saved ? JSON.parse(saved) : [];
      return Array.isArray(parsed) ? parsed.map(stripBlankPagesFromBook) : [];
    } catch {
      return [];
    }
  });
  const [translationJob, setTranslationJob] = useState<{
    bookId: string;
    translatedBookId: string;
    title: string;
    targetLanguage: string;
    completedPages: number;
    totalPages: number;
    error?: string | null;
  } | null>(null);
  const translationAbortRef = useRef<AbortController | null>(null);

  const infiniteReadingRef = useRef<boolean>(settings.infiniteReading);
  useEffect(() => {
    infiniteReadingRef.current = settings.infiniteReading;
  }, [settings.infiniteReading]);

  // 2. Synchronize Cache / LocalStorage
  useEffect(() => {
    localStorage.setItem('yubooks_stored_books', JSON.stringify(books));
  }, [books]);

  useEffect(() => {
    try {
      localStorage.setItem('yubooks_translated_books', JSON.stringify(translatedBooks));
    } catch {
      // Ignore storage quota errors
    }
  }, [translatedBooks]);

  useEffect(() => {
    localStorage.setItem('yubooks_stored_profile', JSON.stringify(userProfile));
  }, [userProfile]);

  useEffect(() => {
    localStorage.setItem('yubooks_stored_settings', JSON.stringify(settings));
    audioActions.syncSettings(settings);
  }, [settings, audioActions]);

  useEffect(() => {
    localStorage.setItem('yubooks_stored_collections', JSON.stringify(collections));
  }, [collections]);

  // 2b. Google Account Cloud Hydration & Debounced Sync
  const settingsRef = useRef<AppSettings>(settings);
  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  const collectionsRef = useRef<string[]>(collections);
  useEffect(() => {
    collectionsRef.current = collections;
  }, [collections]);

  useEffect(() => {
    if (!authReady) return;
    if (!user || !user.email) {
      hydratedUidRef.current = null;
      lastProfileSigRef.current = '';
      lastPrefsSigRef.current = '';
      lastBookSigsRef.current.clear();
      uploadedContentIdsRef.current.clear();
      return;
    }

    const uid = user.uid;
    const email = user.email;
    let cancelled = false;

    const hydrate = async () => {
      try {
        const cloud = await loadCloudUserState(uid);
        if (cancelled) return;

        skipNextCloudPushRef.current = true;

        // Merge profile
        const localProf = userProfileRef.current;
        let nextProfile: UserProfile = localProf;
        if (cloud.profile && cloud.profile.name) {
          nextProfile = {
            name: cloud.profile.name,
            avatar: cloud.profile.avatar || localProf.avatar || AVATAR_TEMPLATES[0],
          };
          setUserProfile(nextProfile);
        } else {
          const isDefaultName = !localProf.name || localProf.name === 'Leitor YuBooks';
          const isDefaultAvatar = !localProf.avatar || AVATAR_TEMPLATES.includes(localProf.avatar);
          nextProfile = {
            name: isDefaultName && user.displayName ? user.displayName.slice(0, 80) : localProf.name,
            avatar: isDefaultAvatar && user.photoURL ? user.photoURL : localProf.avatar,
          };
          setUserProfile(nextProfile);
          void saveCloudProfile(uid, nextProfile, email);
        }
        lastProfileSigRef.current = JSON.stringify(nextProfile);

        // Merge preferences & pronunciation dictionary
        const localSettings = settingsRef.current;
        const localCollections = collectionsRef.current;
        if (cloud.preferences) {
          const cloudDict = Array.isArray(cloud.preferences.pronunciations) ? cloud.preferences.pronunciations : [];
          const localDict = Array.isArray(localSettings.pronunciations) ? localSettings.pronunciations : [];
          const mergedDictMap = new Map<string, { id: string; original: string; replaced: string }>();
          for (const item of cloudDict) {
            if (item?.original) mergedDictMap.set(item.original.toLowerCase(), item);
          }
          for (const item of localDict) {
            if (item?.original && !mergedDictMap.has(item.original.toLowerCase())) {
              mergedDictMap.set(item.original.toLowerCase(), item);
            }
          }
          const mergedDict = Array.from(mergedDictMap.values()).slice(0, 300);

          const mergedSettings: AppSettings = {
            ...localSettings,
            theme: cloud.preferences.theme,
            accentColor: cloud.preferences.accentColor,
            glassIntensity: cloud.preferences.glassIntensity,
            animationsEnabled: cloud.preferences.animationsEnabled,
            fontSizeMultiplier: cloud.preferences.fontSizeMultiplier,
            defaultSpeechSpeed: cloud.preferences.defaultSpeechSpeed,
            defaultSpeechPitch: cloud.preferences.defaultSpeechPitch,
            defaultVoiceURI: cloud.preferences.defaultVoiceURI,
            openLastReadOnStartup: cloud.preferences.openLastReadOnStartup,
            customGestures: cloud.preferences.customGestures,
            infiniteReading: cloud.preferences.infiniteReading,
            pronunciations: mergedDict,
          };
          setSettings(mergedSettings);
          setCollections(cloud.preferences.collections);
          lastPrefsSigRef.current = JSON.stringify({
            theme: mergedSettings.theme,
            accentColor: mergedSettings.accentColor,
            glassIntensity: mergedSettings.glassIntensity,
            animationsEnabled: mergedSettings.animationsEnabled,
            fontSizeMultiplier: mergedSettings.fontSizeMultiplier,
            defaultSpeechSpeed: mergedSettings.defaultSpeechSpeed,
            defaultSpeechPitch: mergedSettings.defaultSpeechPitch ?? 1.0,
            defaultVoiceURI: mergedSettings.defaultVoiceURI,
            openLastReadOnStartup: mergedSettings.openLastReadOnStartup,
            customGestures: mergedSettings.customGestures,
            infiniteReading: Boolean(mergedSettings.infiniteReading),
            collections: cloud.preferences.collections,
            pronunciations: mergedDict,
          });
          // Push back immediately if local dictionary had extra entries not yet in cloud
          if (mergedDict.length > cloudDict.length) {
            void saveCloudPreferences(uid, mergedSettings, cloud.preferences.collections).catch((err) => {
              console.error('Dictionary merge sync error:', err);
            });
          }
        } else {
          void saveCloudPreferences(uid, localSettings, localCollections);
          lastPrefsSigRef.current = JSON.stringify({
            theme: localSettings.theme,
            accentColor: localSettings.accentColor,
            glassIntensity: localSettings.glassIntensity,
            animationsEnabled: localSettings.animationsEnabled,
            fontSizeMultiplier: localSettings.fontSizeMultiplier,
            defaultSpeechSpeed: localSettings.defaultSpeechSpeed,
            defaultSpeechPitch: localSettings.defaultSpeechPitch ?? 1.0,
            defaultVoiceURI: localSettings.defaultVoiceURI,
            openLastReadOnStartup: localSettings.openLastReadOnStartup,
            customGestures: localSettings.customGestures,
            infiniteReading: Boolean(localSettings.infiniteReading),
            collections: localCollections,
            pronunciations: localSettings.pronunciations || [],
          });
        }

        // Merge book progress, metadata, covers AND full text chunks across devices
        const cloudMap = new Map(cloud.books.map((cb) => [cb.bookId, cb]));
        const localSafeIds = new Set(booksRef.current.map((b) => sanitizeDocId(b.id)));
        const uploadedSet = new Set<string>();
        const sigs = new Map<string, string>();

        for (const cb of cloud.books) {
          if (cb.chunkCount > 0) {
            uploadedSet.add(cb.bookId);
          }
        }

        // 1. Update matching local books when cloud has newer progress
        if (cloud.books.length > 0) {
          setBooks((prev) => {
            let changed = false;
            const merged = prev.map((localBook) => {
              const safeId = sanitizeDocId(localBook.id);
              const cb = cloudMap.get(safeId);
              if (!cb) return localBook;
              if (cb.lastReadDate && cb.lastReadDate > localBook.lastReadDate) {
                changed = true;
                return {
                  ...localBook,
                  title: cb.title || localBook.title,
                  author: cb.author || localBook.author,
                  currentPage: Math.min(localBook.totalPages, Math.max(1, cb.currentPage)),
                  progress: cb.progress,
                  status: cb.status,
                  lastReadDate: cb.lastReadDate,
                  isFavorite: cb.isFavorite,
                  isPinned: typeof cb.isPinned === 'boolean' ? cb.isPinned : localBook.isPinned,
                  coverImage: localBook.coverImage || cb.coverImage || undefined,
                  collection: cb.collection || localBook.collection,
                  synopsis: cb.synopsis || localBook.synopsis || undefined,
                  bookmarks: cb.bookmarks.length > 0 ? cb.bookmarks : localBook.bookmarks,
                };
              }
              return localBook;
            });
            return changed ? merged : prev;
          });
        }

        // 2. Download cloud-only books (including cover + full chunked text) onto this device
        const missingLocally = cloud.books.filter((cb) => !localSafeIds.has(cb.bookId));
        if (missingLocally.length > 0) {
          const restoredBooks: Book[] = [];
          for (const cb of missingLocally) {
            if (cancelled) return;
            const pages = cb.chunkCount > 0 ? await loadCloudBookContent(uid, cb.bookId) : [];
            const contentPages = pages.length > 0 ? pages : ['Conteúdo ainda não sincronizado a partir do dispositivo original.'];
            const restored: Book = stripBlankPagesFromBook({
              id: cb.bookId,
              title: cb.title,
              author: cb.author,
              format: cb.format,
              totalPages: contentPages.length,
              currentPage: Math.min(contentPages.length, Math.max(1, cb.currentPage)),
              progress: cb.progress,
              coverColor: cb.coverColor,
              coverEmoji: cb.coverEmoji,
              coverImage: cb.coverImage || undefined,
              importDate: cb.importDate,
              lastReadDate: cb.lastReadDate,
              fileSize: cb.fileSize,
              isFavorite: cb.isFavorite,
              isPinned: cb.isPinned,
              collection: cb.collection || 'Geral',
              status: cb.status,
              synopsis: cb.synopsis || undefined,
              content: contentPages,
              notes: [],
              bookmarks: cb.bookmarks || [],
            });
            restoredBooks.push(restored);
            sigs.set(
              cb.bookId,
              JSON.stringify([
                restored.title,
                restored.author,
                restored.currentPage,
                restored.progress,
                restored.status,
                restored.isFavorite,
                Boolean(restored.isPinned),
                restored.collection,
                restored.synopsis || '',
                restored.lastReadDate,
                restored.bookmarks,
              ])
            );
          }
          if (restoredBooks.length > 0 && !cancelled) {
            setBooks((prev) => {
              const existingIds = new Set(prev.map((b) => sanitizeDocId(b.id)));
              const toAdd = restoredBooks.filter((rb) => !existingIds.has(sanitizeDocId(rb.id)));
              return toAdd.length > 0 ? [...prev, ...toAdd] : prev;
            });
          }
        }

        // 3. Snapshot already-uploaded local books; leave un-uploaded books unsnapshotted so they upload with full content!
        for (const b of booksRef.current) {
          const safeId = sanitizeDocId(b.id);
          if (cloudMap.has(safeId) && uploadedSet.has(safeId)) {
            sigs.set(
              safeId,
              JSON.stringify([
                b.title,
                b.author,
                b.currentPage,
                b.progress,
                b.status,
                b.isFavorite,
                Boolean(b.isPinned),
                b.collection,
                b.synopsis || '',
                b.lastReadDate,
                b.bookmarks,
              ])
            );
          }
        }
        uploadedContentIdsRef.current = uploadedSet;
        lastBookSigsRef.current = sigs;

        hydratedUidRef.current = uid;
        setTimeout(() => {
          skipNextCloudPushRef.current = false;
        }, 400);
      } catch (err) {
        console.error('Cloud hydration error:', err);
        hydratedUidRef.current = uid;
        skipNextCloudPushRef.current = false;
      }
    };

    void hydrate();

    return () => {
      cancelled = true;
    };
  }, [authReady, user, setSettings]);

  // Debounced cloud profile save
  useEffect(() => {
    if (!user || !user.email || hydratedUidRef.current !== user.uid || skipNextCloudPushRef.current) {
      return;
    }
    const sig = JSON.stringify(userProfile);
    if (sig === lastProfileSigRef.current) return;

    const timer = window.setTimeout(() => {
      lastProfileSigRef.current = sig;
      void saveCloudProfile(user.uid, userProfile, user.email!).catch((err) => {
        console.error('Profile sync error:', err);
      });
    }, 1200);

    return () => window.clearTimeout(timer);
  }, [user, userProfile]);

  // Debounced cloud preferences save
  useEffect(() => {
    if (!user || hydratedUidRef.current !== user.uid || skipNextCloudPushRef.current) {
      return;
    }
    const sig = JSON.stringify({
      theme: settings.theme,
      accentColor: settings.accentColor,
      glassIntensity: settings.glassIntensity,
      animationsEnabled: settings.animationsEnabled,
      fontSizeMultiplier: settings.fontSizeMultiplier,
      defaultSpeechSpeed: settings.defaultSpeechSpeed,
      defaultSpeechPitch: settings.defaultSpeechPitch ?? 1.0,
      defaultVoiceURI: settings.defaultVoiceURI,
      openLastReadOnStartup: settings.openLastReadOnStartup,
      customGestures: settings.customGestures,
      infiniteReading: Boolean(settings.infiniteReading),
      collections,
      pronunciations: settings.pronunciations || [],
    });
    if (sig === lastPrefsSigRef.current) return;

    const timer = window.setTimeout(() => {
      lastPrefsSigRef.current = sig;
      void saveCloudPreferences(user.uid, settings, collections).catch((err) => {
        console.error('Preferences sync error:', err);
      });
    }, 1500);

    return () => window.clearTimeout(timer);
  }, [user, settings, collections]);

  // Debounced cloud book metadata/progress save (only changed books)
  useEffect(() => {
    if (!user || hydratedUidRef.current !== user.uid || skipNextCloudPushRef.current) {
      return;
    }
    const dirtyBooks: Book[] = [];
    for (const b of books) {
      const safeId = sanitizeDocId(b.id);
      const sig = JSON.stringify([
        b.title,
        b.author,
        b.currentPage,
        b.progress,
        b.status,
        b.isFavorite,
        Boolean(b.isPinned),
        b.collection,
        b.synopsis || '',
        b.lastReadDate,
        b.bookmarks,
      ]);
      if (lastBookSigsRef.current.get(safeId) !== sig) {
        dirtyBooks.push(b);
      }
    }
    if (dirtyBooks.length === 0) return;

    const timer = window.setTimeout(() => {
      for (const b of dirtyBooks.slice(0, 15)) {
        const safeId = sanitizeDocId(b.id);
        const sig = JSON.stringify([
          b.title,
          b.author,
          b.currentPage,
          b.progress,
          b.status,
          b.isFavorite,
          Boolean(b.isPinned),
          b.collection,
          b.synopsis || '',
          b.lastReadDate,
          b.bookmarks,
        ]);
        const shouldUploadContent =
          !uploadedContentIdsRef.current.has(safeId) &&
          !b.isTranslating &&
          Array.isArray(b.content) &&
          b.content.length > 0;
        lastBookSigsRef.current.set(safeId, sig);
        void saveCloudBook(user.uid, b, { uploadContent: shouldUploadContent })
          .then((count) => {
            if (shouldUploadContent && count > 0) {
              uploadedContentIdsRef.current.add(safeId);
            }
          })
          .catch((err) => {
            console.error('Book sync error:', err);
          });
      }
    }, 1800);

    return () => window.clearTimeout(timer);
  }, [user, books]);

  // Register page-change-only persistence callback for the global audio player
  useEffect(() => {
    const handleAudioPagePersist = (bookId: string, page: number, progress: number) => {
      const now = new Date().toISOString();
      const newStatus = progress === 100 ? 'Concluído' : 'Em Andamento';

      setBooks((prev) => {
        const idx = prev.findIndex((b) => b.id === bookId);
        if (idx === -1) return prev;
        if (prev[idx].currentPage === page && prev[idx].progress === progress) return prev;
        const next = prev.slice();
        next[idx] = {
          ...prev[idx],
          currentPage: page,
          progress,
          status: newStatus,
          lastReadDate: now,
        };
        return next;
      });

      setActiveBook((prev) => {
        if (!prev || prev.id !== bookId) return prev;
        if (prev.currentPage === page && prev.progress === progress) return prev;
        return {
          ...prev,
          currentPage: page,
          progress,
          status: newStatus,
          lastReadDate: now,
        };
      });
    };

    audioActions.registerPagePersistCallback(handleAudioPagePersist);
    return () => {
      audioActions.registerPagePersistCallback(null);
    };
  }, [audioActions]);

  // 3. Theme Controller Engine (Light / Dark / Auto)
  useEffect(() => {
    const applyTheme = () => {
      const root = document.documentElement;
      let isDark = settings.theme === 'dark';

      if (settings.theme === 'auto') {
        const sysDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
        isDark = sysDark;
      }

      const bgColor = isDark ? '#07070b' : '#f8fafc';
      if (isDark) {
        root.classList.add('dark');
        root.style.color = '#e2e8f0';
      } else {
        root.classList.remove('dark');
        root.style.color = '#1e293b';
      }
      root.style.backgroundColor = bgColor;
      document.body.style.backgroundColor = bgColor;
      let themeMeta = document.querySelector('meta[name="theme-color"]');
      if (!themeMeta) {
        themeMeta = document.createElement('meta');
        themeMeta.setAttribute('name', 'theme-color');
        document.head.appendChild(themeMeta);
      }
      themeMeta.setAttribute('content', bgColor);
    };

    applyTheme();

    if (settings.theme === 'auto') {
      const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
      const listener = () => applyTheme();
      mediaQuery.addEventListener('change', listener);
      return () => mediaQuery.removeEventListener('change', listener);
    }
  }, [settings.theme]);

  // 4. Cold launch always starts on the Home screen (Library).
  // Switching apps briefly without closing keeps the active reader mounted.

  // 5. Update Book Progress & State from Reader View
  const handleUpdateBookProgress = useCallback((
    bookId: string,
    page: number,
    progress: number,
    notes?: Annotation[],
    bookmarks?: number[]
  ) => {
    const now = new Date().toISOString();
    const isCompleted = progress === 100;
    const newStatus = isCompleted ? 'Concluído' : 'Em Andamento';

    setBooks((prev) => {
      const idx = prev.findIndex((b) => b.id === bookId);
      if (idx === -1) return prev;
      const existing = prev[idx];
      if (
        existing.currentPage === page &&
        existing.progress === progress &&
        (notes === undefined || existing.notes === notes) &&
        (bookmarks === undefined || existing.bookmarks === bookmarks)
      ) {
        return prev;
      }
      const next = prev.slice();
      next[idx] = {
        ...existing,
        currentPage: page,
        progress,
        status: newStatus,
        lastReadDate: now,
        notes: notes !== undefined ? notes : existing.notes,
        bookmarks: bookmarks !== undefined ? bookmarks : existing.bookmarks
      };
      return next;
    });

    setActiveBook((prev) => {
      if (!prev || prev.id !== bookId) return prev;
      if (
        prev.currentPage === page &&
        prev.progress === progress &&
        (notes === undefined || prev.notes === notes) &&
        (bookmarks === undefined || prev.bookmarks === bookmarks)
      ) {
        return prev;
      }
      return {
        ...prev,
        currentPage: page,
        progress,
        status: newStatus,
        lastReadDate: now,
        notes: notes !== undefined ? notes : prev.notes,
        bookmarks: bookmarks !== undefined ? bookmarks : prev.bookmarks
      };
    });

    // Auto-advance to next book if Infinite Reading is enabled and book is completed
    if (progress === 100 && infiniteReadingRef.current) {
      const currentBooks = booksRef.current;
      const currentIndex = currentBooks.findIndex(b => b.id === bookId);
      if (currentIndex !== -1) {
        const nextBookCandidate = currentBooks.find((b, idx) => idx > currentIndex && b.id !== bookId)
                               || currentBooks.find(b => b.id !== bookId)
                               || currentBooks[currentIndex];

        if (nextBookCandidate && nextBookCandidate.id !== bookId) {
          setTimeout(() => {
            setActiveBook({
              ...nextBookCandidate,
              currentPage: 1,
              progress: 0
            });
          }, 2000);
        }
      }
    }
  }, []);

  // 6. Memoized callbacks so memoized child screens do not re-render unnecessarily
  const handleOpenBook = useCallback((book: Book) => {
    const latest =
      booksRef.current.find(b => b.id === book.id) ||
      translatedBooks.find(b => b.id === book.id);
    setActiveBook(latest ? { ...latest, currentPage: book.currentPage } : book);
  }, [translatedBooks]);

  const handleCloseReader = useCallback(() => {
    // Only show MiniPlayer on home/other tabs if audio is actually playing when leaving the reader
    const playingNow = audioActions.isCurrentlyPlaying();
    setShowMiniPlayer(playingNow);
    setActiveBook(null);
  }, [audioActions]);

  const handleCancelTranslation = useCallback(() => {
    translationAbortRef.current?.abort();
    translationAbortRef.current = null;
    setTranslationJob(null);
  }, []);

  const handleStartTranslateBook = useCallback(
    async (book: Book, langCode: string, langLabel: string) => {
      translationAbortRef.current?.abort();
      const controller = new AbortController();
      translationAbortRef.current = controller;

      const translatedBookId = `tr-${book.id}-${langCode}`;
      const totalPages = book.totalPages || book.content.length || 1;
      const now = new Date().toISOString();

      const existing = translatedBooks.find((b) => b.id === translatedBookId);
      const translatedContent: string[] = existing?.content?.length === totalPages
        ? [...existing.content]
        : Array(totalPages).fill('');
      let glossary: CharacterGlossaryEntry[] = existing?.glossary ? [...existing.glossary] : [];
      let completedCount = translatedContent.filter((p) => p && p.trim().length > 0).length;

      const baseEntry: TranslatedBook = {
        ...book,
        id: translatedBookId,
        sourceBookId: book.id,
        title: `${book.title} (${langCode})`,
        targetLanguage: langLabel,
        targetLangCode: langCode,
        glossary,
        translatedPagesCount: completedCount,
        isComplete: completedCount >= totalPages,
        content: translatedContent,
        currentPage: existing?.currentPage || 1,
        progress: existing?.progress || 0,
        importDate: existing?.importDate || now,
        lastReadDate: now,
        notes: existing?.notes || [],
        bookmarks: existing?.bookmarks || [],
        addedToLibrary: existing?.addedToLibrary || false,
      };

      setTranslatedBooks((prev) => {
        const idx = prev.findIndex((b) => b.id === translatedBookId);
        if (idx >= 0) {
          const next = prev.slice();
          next[idx] = baseEntry;
          return next;
        }
        return [baseEntry, ...prev];
      });

      setTranslationJob({
        bookId: book.id,
        translatedBookId,
        title: book.title,
        targetLanguage: langLabel,
        completedPages: completedCount,
        totalPages,
        error: null,
      });

      // Build adaptive batches (max 4 pages AND max ~9,500 chars) so proxy never times out
      const MAX_BATCH_PAGES = 4;
      const MAX_BATCH_CHARS = 9500;
      const pendingIndices: number[] = [];
      for (let i = 0; i < totalPages; i++) {
        if (translatedContent[i] && translatedContent[i].trim().length > 0) {
          continue;
        }
        const originalPage = book.content[i] || '';
        if (!originalPage.trim()) {
          translatedContent[i] = '';
          completedCount += 1;
          continue;
        }
        pendingIndices.push(i);
      }

      // Flush any skipped blank pages immediately
      if (completedCount > 0) {
        const snapContent = [...translatedContent];
        const doneNow = completedCount;
        setTranslatedBooks((prev) =>
          prev.map((b) =>
            b.id === translatedBookId
              ? {
                  ...b,
                  content: snapContent,
                  translatedPagesCount: doneNow,
                  isComplete: doneNow >= totalPages,
                }
              : b
          )
        );
        setTranslationJob((prev) =>
          prev && prev.translatedBookId === translatedBookId
            ? { ...prev, completedPages: doneNow }
            : prev
        );
      }

      const batches: number[][] = [];
      let currentBatch: number[] = [];
      let currentChars = 0;
      for (const idx of pendingIndices) {
        const len = (book.content[idx] || '').length;
        if (
          currentBatch.length > 0 &&
          (currentBatch.length >= MAX_BATCH_PAGES || currentChars + len > MAX_BATCH_CHARS)
        ) {
          batches.push(currentBatch);
          currentBatch = [];
          currentChars = 0;
        }
        currentBatch.push(idx);
        currentChars += len;
      }
      if (currentBatch.length > 0) {
        batches.push(currentBatch);
      }

      const fetchTranslatedPagesSafe = async (pagesToTranslate: string[]): Promise<string[]> => {
        const sleep = (ms: number) =>
          new Promise<void>((resolve, reject) => {
            const t = setTimeout(resolve, ms);
            controller.signal.addEventListener(
              'abort',
              () => {
                clearTimeout(t);
                reject(new DOMException('Aborted', 'AbortError'));
              },
              { once: true }
            );
          });

        let lastErr: Error = new Error('Falha temporária na tradução.');
        for (let attempt = 0; attempt < 3; attempt++) {
          if (controller.signal.aborted) {
            throw new DOMException('Aborted', 'AbortError');
          }
          try {
            if (isCapacitorNative()) {
              const outPages = await Promise.all(
                pagesToTranslate.map((pageText) =>
                  pageText.trim()
                    ? translateTextDirect(pageText, langLabel, controller.signal)
                    : Promise.resolve(pageText)
                )
              );
              return outPages.map((tr, offset) =>
                typeof tr === 'string' && tr.trim() ? tr : pagesToTranslate[offset]
              );
            }
            const res = await fetch('/api/translate', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                pages: pagesToTranslate,
                targetLanguage: langLabel,
                glossary,
              }),
              signal: controller.signal,
            });
            const rawText = await res.text();
            let data: any = null;
            try {
              data = rawText ? JSON.parse(rawText) : null;
            } catch {
              throw new Error('Resposta incompleta do servidor de tradução.');
            }
            if (!res.ok || !data) {
              throw new Error(
                typeof data?.error === 'string' && data.error.trim()
                  ? data.error
                  : 'Falha temporária ao traduzir.'
              );
            }
            if (Array.isArray(data.glossary)) {
              glossary = data.glossary;
            }
            const returned: string[] = Array.isArray(data.translatedPages)
              ? data.translatedPages
              : typeof data.translatedText === 'string'
                ? [data.translatedText]
                : pagesToTranslate;
            return pagesToTranslate.map((orig, offset) => {
              const tr = returned[offset];
              return typeof tr === 'string' && tr.trim() ? tr : orig;
            });
          } catch (err: any) {
            if (err?.name === 'AbortError' || controller.signal.aborted) {
              throw err;
            }
            const rawMsg = typeof err?.message === 'string' ? err.message : '';
            const isWebKitParseMsg = /expected pattern|unexpected token|json/i.test(rawMsg);
            lastErr = new Error(
              isWebKitParseMsg
                ? 'Conexão instável durante a tradução. Tente novamente.'
                : rawMsg || 'Falha temporária ao traduzir.'
            );
            if (attempt < 2) {
              await sleep(600 * (attempt + 1));
            }
          }
        }
        throw lastErr;
      };

      const flushProgress = () => {
        const updatedContent = [...translatedContent];
        const updatedGlossary = [...glossary];
        const doneNow = completedCount;
        const isComplete = doneNow >= totalPages;

        setTranslatedBooks((prev) =>
          prev.map((b) =>
            b.id === translatedBookId
              ? {
                  ...b,
                  content: updatedContent,
                  glossary: updatedGlossary,
                  translatedPagesCount: doneNow,
                  isComplete,
                  lastReadDate: new Date().toISOString(),
                }
              : b
          )
        );

        // Update copy in Library ONLY if the user explicitly clicked "Biblioteca"
        setBooks((prev) => {
          if (!prev.some((b) => b.id === translatedBookId)) return prev;
          return prev.map((b) =>
            b.id === translatedBookId
              ? {
                  ...b,
                  content: updatedContent,
                  isTranslating: !isComplete,
                  translatedPagesCount: doneNow,
                  lastReadDate: new Date().toISOString(),
                }
              : b
          );
        });

        setTranslationJob((prev) =>
          prev && prev.translatedBookId === translatedBookId
            ? { ...prev, completedPages: doneNow, error: null }
            : prev
        );
      };

      for (const batchIndices of batches) {
        if (controller.signal.aborted) return;
        const batchTexts = batchIndices.map((idx) => book.content[idx] || '');

        try {
          let results: string[];
          try {
            results = await fetchTranslatedPagesSafe(batchTexts);
          } catch (batchErr: any) {
            if (batchErr?.name === 'AbortError' || controller.signal.aborted) return;
            // If multi-page batch failed, retry each page individually so progress never stops
            if (batchIndices.length > 1) {
              results = [];
              for (const singleText of batchTexts) {
                if (controller.signal.aborted) return;
                const [singleRes] = await fetchTranslatedPagesSafe([singleText]);
                results.push(singleRes);
              }
            } else {
              throw batchErr;
            }
          }

          batchIndices.forEach((pageIdx, offset) => {
            translatedContent[pageIdx] = results[offset] ?? book.content[pageIdx] ?? '';
            completedCount += 1;
          });
          flushProgress();
        } catch (err: any) {
          if (err?.name === 'AbortError' || controller.signal.aborted) {
            return;
          }
          const msg = typeof err?.message === 'string' && err.message.trim()
            ? err.message
            : 'Conexão instável durante a tradução. Tente novamente.';
          setTranslationJob((prev) =>
            prev && prev.translatedBookId === translatedBookId
              ? { ...prev, error: /expected pattern/i.test(msg) ? 'Conexão instável durante a tradução. Tente novamente.' : msg }
              : prev
          );
          return;
        }
      }

      if (translationAbortRef.current === controller) {
        translationAbortRef.current = null;
        setTranslationJob(null);
      }
    },
    [translatedBooks]
  );

  const handleAddTranslatedToLibrary = useCallback((translated: TranslatedBook) => {
    const now = new Date().toISOString();
    const isStillTranslating =
      !translated.isComplete &&
      Boolean(translationJob?.translatedBookId === translated.id || translated.translatedPagesCount < translated.totalPages);
    const libBook: Book = {
      id: translated.id,
      title: translated.title,
      author: translated.author,
      format: translated.format,
      totalPages: translated.totalPages,
      currentPage: 1,
      progress: 0,
      coverColor: translated.coverColor,
      coverEmoji: translated.coverEmoji,
      coverImage: translated.coverImage,
      importDate: now,
      lastReadDate: now,
      fileSize: translated.fileSize,
      isFavorite: false,
      isPinned: false,
      isTranslating: isStillTranslating,
      translatedPagesCount: translated.translatedPagesCount,
      collection: 'Geral',
      status: 'Não Iniciado',
      content: translated.content,
      notes: [],
      bookmarks: [],
    };
    setBooks((prev) => (prev.some((b) => b.id === libBook.id) ? prev : [libBook, ...prev]));
    setTranslatedBooks((prev) =>
      prev.map((b) => (b.id === translated.id ? { ...b, addedToLibrary: true } : b))
    );
    if (!libBook.synopsis) {
      void fetchBookSynopsis(libBook.title).then((syn) => {
        if (!syn) return;
        setBooks((prev) =>
          prev.map((b) =>
            b.id === libBook.id && b.title === libBook.title ? { ...b, synopsis: syn } : b
          )
        );
      });
    }
  }, [translationJob]);

  const handleDeleteTranslatedBook = useCallback((id: string) => {
    if (translationJob?.translatedBookId === id) {
      translationAbortRef.current?.abort();
      translationAbortRef.current = null;
      setTranslationJob(null);
    }
    setTranslatedBooks((prev) => prev.filter((b) => b.id !== id));
    setActiveBook((prev) => (prev && prev.id === id ? null : prev));
  }, [translationJob]);

  const handleRenameBook = useCallback((bookId: string, newTitle: string, newAuthor: string) => {
    const existingBook = booksRef.current.find((b) => b.id === bookId);
    const titleChanged =
      existingBook && existingBook.title.trim().toLowerCase() !== newTitle.trim().toLowerCase();

    setBooks((prev) =>
      prev.map((b) =>
        b.id === bookId
          ? { ...b, title: newTitle, author: newAuthor, ...(titleChanged ? { synopsis: undefined } : {}) }
          : b
      )
    );
    setActiveBook((prev) =>
      prev && prev.id === bookId
        ? { ...prev, title: newTitle, author: newAuthor, ...(titleChanged ? { synopsis: undefined } : {}) }
        : prev
    );
    audioActions.syncBookMeta(bookId, newTitle, newAuthor);

    if (titleChanged) {
      void fetchBookSynopsis(newTitle).then((syn) => {
        setBooks((prev) =>
          prev.map((b) =>
            b.id === bookId && b.title === newTitle ? { ...b, synopsis: syn || undefined } : b
          )
        );
        setActiveBook((prev) =>
          prev && prev.id === bookId && prev.title === newTitle
            ? { ...prev, synopsis: syn || undefined }
            : prev
        );
      });
    }
  }, [audioActions]);

  const handleDeleteBook = useCallback((bookId: string) => {
    setBooks(prev => prev.filter(b => b.id !== bookId));
    setTranslatedBooks(prev =>
      prev.some(b => b.id === bookId)
        ? prev.map(b => (b.id === bookId ? { ...b, addedToLibrary: false } : b))
        : prev
    );
    setActiveBook(prev => (prev && prev.id === bookId ? null : prev));
    audioActions.syncBookDeleted(bookId);
    if (user && hydratedUidRef.current === user.uid) {
      const safeId = sanitizeDocId(bookId);
      lastBookSigsRef.current.delete(safeId);
      uploadedContentIdsRef.current.delete(safeId);
      void deleteCloudBook(user.uid, bookId).catch((err) => {
        console.error('Book delete sync error:', err);
      });
    }
  }, [audioActions, user]);

  const handleCreateCollection = useCallback((name: string) => {
    setCollections(prev => [...prev, name]);
  }, []);

  const handleChangeProfile = useCallback(() => {
    const newName = prompt("Insira seu nome de leitor para personalizar o YuBooks localmente:", userProfileRef.current.name);
    if (newName && newName.trim()) {
      const randomIndex = Math.floor(Math.random() * AVATAR_TEMPLATES.length);
      setUserProfile({
        name: newName.trim(),
        avatar: AVATAR_TEMPLATES[randomIndex]
      });
    }
  }, []);

  const handleUpdateProfile = useCallback((name: string, avatar: string) => {
    setUserProfile({ name, avatar });
  }, []);

  const handleRestoreBackup = useCallback((newBooks: Book[]) => {
    setBooks(Array.isArray(newBooks) ? newBooks.map(stripBlankPagesFromBook) : []);
  }, []);

  const handleClearCache = useCallback(() => {
    if (confirm("Isto restaurará todas as preferências do YuBooks Reader aos padrões originais do sistema. Prosseguir?")) {
      localStorage.clear();
      window.location.reload();
    }
  }, []);

  return (
    <div className="app-shell bg-[#f8fafc] dark:bg-[#07070b] text-gray-800 dark:text-gray-100 transition-colors duration-500 flex flex-col select-none">

      {/* Dynamic Ambient Background Elements */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none z-0">
        {/* Floating gradient blur blob 1 */}
        <div
          className="absolute w-[400px] h-[400px] rounded-full fluid-blob"
          style={{
            backgroundColor: `${settings.accentColor}20`,
            top: activeTab === 'library' ? '-5%' : activeTab === 'search' ? '20%' : '50%',
            left: activeTab === 'library' ? '-10%' : activeTab === 'search' ? '40%' : '10%',
            transition: 'all 1.5s cubic-bezier(0.16, 1, 0.3, 1)',
            filter: 'blur(100px)'
          }}
        />
        {/* Floating gradient blur blob 2 */}
        <div
          className="absolute w-[350px] h-[350px] rounded-full fluid-blob"
          style={{
            backgroundColor: '#a855f715', // Lavender/Purple touch
            bottom: activeTab === 'library' ? '10%' : activeTab === 'search' ? '-10%' : '30%',
            right: activeTab === 'library' ? '-5%' : activeTab === 'search' ? '10%' : '40%',
            transition: 'all 1.5s cubic-bezier(0.16, 1, 0.3, 1)',
            filter: 'blur(100px)'
          }}
        />
      </div>

      {/* Main Layout Workspace Content */}
      <div className="relative z-10 w-full h-full flex flex-col justify-between overflow-hidden">

        {/* Dynamic View rendering */}
        <main className="flex-1 w-full relative flex flex-col overflow-hidden">
          {activeTab === 'library' && (
            <Library
              books={books}
              onOpenBook={handleOpenBook}
              onUpdateBooks={setBooks}
              userProfile={userProfile}
              onChangeProfile={handleChangeProfile}
              onUpdateProfile={handleUpdateProfile}
              collections={collections}
              onCreateCollection={handleCreateCollection}
              accentColor={settings.accentColor}
              onDeleteBook={handleDeleteBook}
              translatingBookId={translationJob?.translatedBookId || null}
              translationProgress={
                translationJob
                  ? { completed: translationJob.completedPages, total: translationJob.totalPages }
                  : null
              }
            />
          )}

          {activeTab === 'search' && (
            <BookSearch
              accentColor={settings.accentColor}
            />
          )}

          {activeTab === 'translated' && (
            <TranslatedBooks
              translatedBooks={translatedBooks}
              libraryBooks={books}
              translationJob={translationJob}
              accentColor={settings.accentColor}
              onOpenBook={handleOpenBook}
              onAddToLibrary={handleAddTranslatedToLibrary}
              onDeleteTranslatedBook={handleDeleteTranslatedBook}
              onStartTranslateBook={handleStartTranslateBook}
              onCancelTranslation={handleCancelTranslation}
            />
          )}

          {activeTab === 'settings' && (
            <Settings
              userProfile={userProfile}
              onUpdateProfile={handleUpdateProfile}
              settings={settings}
              onUpdateSettings={setSettings}
              books={books}
              onRestoreBackup={handleRestoreBackup}
              onClearCache={handleClearCache}
              accentColor={settings.accentColor}
            />
          )}
        </main>

        {/* Global Floating MiniPlayer above Bottom Navigation */}
        <MiniPlayer
          accentColor={settings.accentColor}
          isVisible={!activeBook && !isKeyboardVisible && showMiniPlayer}
          onOpenBook={handleOpenBook}
        />

        {/* Global Floating Navigation tab bar */}
        <LiquidGlassTabBar
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          accentColor={settings.accentColor}
          isVisible={!isKeyboardVisible}
        />
      </div>

      {/* Full viewport Reader overlay portal */}
      {activeBook && (
        <ReaderView
          book={activeBook}
          onClose={handleCloseReader}
          onUpdateBookProgress={handleUpdateBookProgress}
          onRenameBook={handleRenameBook}
          onDeleteBook={handleDeleteBook}
          accentColor={settings.accentColor}
          settings={settings}
          onStartTranslateBook={handleStartTranslateBook}
          isTranslatingThisBook={translationJob?.bookId === activeBook.id}
          translationProgressLabel={
            translationJob?.bookId === activeBook.id
              ? `${translationJob.completedPages}/${translationJob.totalPages}`
              : undefined
          }
        />
      )}
    </div>
  );
}

export default function App() {
  const [settings, setSettings] = useState<AppSettings>(() => {
    const saved = localStorage.getItem('yubooks_stored_settings');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        return {
          ...DEFAULT_SETTINGS,
          ...parsed,
          pronunciations: parsed.pronunciations || []
        };
      } catch {
        return DEFAULT_SETTINGS;
      }
    }
    return DEFAULT_SETTINGS;
  });

  return (
    <AuthProvider>
      <AudioPlayerProvider initialSettings={settings}>
        <AppContent settings={settings} setSettings={setSettings} />
      </AudioPlayerProvider>
    </AuthProvider>
  );
}
