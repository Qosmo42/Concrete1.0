import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithCredential,
  signInWithPopup,
  signOut,
  User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../firebase';
import { AppSettings, Book, BookFormat, UserProfile } from '../types';
import { getApiUrl, isCapacitorNative } from '../utils/ttsUtils';

export interface CloudPreferencesData {
  theme: 'light' | 'dark' | 'auto';
  accentColor: string;
  glassIntensity: number;
  animationsEnabled: boolean;
  fontSizeMultiplier: number;
  defaultSpeechSpeed: number;
  defaultSpeechPitch: number;
  defaultVoiceURI: string;
  openLastReadOnStartup: boolean;
  customGestures: boolean;
  infiniteReading: boolean;
  collections: string[];
  pronunciations: Array<{ id: string; original: string; replaced: string }>;
}

export interface CloudBookMeta {
  bookId: string;
  title: string;
  author: string;
  format: BookFormat;
  totalPages: number;
  currentPage: number;
  progress: number;
  coverColor: string;
  coverEmoji: string;
  coverImage: string;
  chunkCount: number;
  importDate: string;
  lastReadDate: string;
  fileSize: string;
  isFavorite: boolean;
  isPinned: boolean;
  collection: string;
  status: 'Não Iniciado' | 'Em Andamento' | 'Concluído';
  synopsis: string;
  bookmarks: number[];
}

export interface CloudUserState {
  profile: UserProfile | null;
  preferences: CloudPreferencesData | null;
  books: CloudBookMeta[];
}

const VALID_FORMATS: BookFormat[] = ['PDF', 'EPUB', 'MOBI', 'AZW3', 'TXT', 'DOCX'];
const VALID_STATUSES: Array<'Não Iniciado' | 'Em Andamento' | 'Concluído'> = [
  'Não Iniciado',
  'Em Andamento',
  'Concluído',
];
const VALID_THEMES: Array<'light' | 'dark' | 'auto'> = ['light', 'dark', 'auto'];

export function sanitizeDocId(id: string): string {
  const cleaned = (id || '').replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 128);
  return cleaned.length > 0 ? cleaned : 'book_item';
}

function clampStr(val: string | undefined | null, maxLen: number, fallback = ''): string {
  const s = typeof val === 'string' ? val : fallback;
  return s.slice(0, maxLen);
}

function clampNum(val: number | undefined, min: number, max: number, fallback: number): number {
  const n = typeof val === 'number' && Number.isFinite(val) ? val : fallback;
  return Math.min(max, Math.max(min, n));
}

function clampInt(val: number | undefined, min: number, max: number, fallback: number): number {
  return Math.round(clampNum(val, min, max, fallback));
}

const PAGE_CHUNK_DELIMITER = '\u001E__YB_PG__\u001E';
const MAX_CHUNK_CHARS = 380000;
const MAX_CHUNKS_PER_BOOK = 20;

function sanitizePronunciations(
  list: Array<{ id?: string; original?: string; replaced?: string }> | undefined | null
): Array<{ id: string; original: string; replaced: string }> {
  if (!Array.isArray(list)) return [];
  const out: Array<{ id: string; original: string; replaced: string }> = [];
  for (const item of list) {
    if (!item || typeof item.original !== 'string' || typeof item.replaced !== 'string') continue;
    const orig = item.original.trim().slice(0, 120);
    const rep = item.replaced.trim().slice(0, 120);
    if (!orig) continue;
    const id = (typeof item.id === 'string' && item.id.trim() ? item.id.trim() : `p_${out.length}`).slice(0, 80);
    out.push({ id, original: orig, replaced: rep });
    if (out.length >= 300) break;
  }
  return out;
}

function splitPagesIntoChunks(pages: string[]): string[] {
  const safePages = Array.isArray(pages) ? pages : [];
  const chunks: string[] = [];
  let buf = '';
  for (let i = 0; i < safePages.length; i++) {
    const piece = (safePages[i] ?? '').slice(0, MAX_CHUNK_CHARS);
    const candidate = buf.length === 0 ? piece : `${buf}${PAGE_CHUNK_DELIMITER}${piece}`;
    if (buf.length > 0 && candidate.length > MAX_CHUNK_CHARS) {
      chunks.push(buf);
      if (chunks.length >= MAX_CHUNKS_PER_BOOK) return chunks;
      buf = piece;
    } else {
      buf = candidate;
    }
  }
  if (buf.length > 0 && chunks.length < MAX_CHUNKS_PER_BOOK) {
    chunks.push(buf);
  }
  return chunks;
}

async function compressCoverForCloud(coverImage?: string): Promise<string> {
  if (!coverImage || typeof coverImage !== 'string') return '';
  if (coverImage.length <= 180000 && !coverImage.startsWith('blob:')) return coverImage;
  if (typeof document === 'undefined') return '';
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.crossOrigin = 'anonymous';
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Cover load failed'));
      el.src = coverImage;
    });
    const maxW = 220;
    const scale = Math.min(1, maxW / Math.max(1, img.width));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const compressed = canvas.toDataURL('image/jpeg', 0.65);
    return compressed.length <= 195000 ? compressed : '';
  } catch {
    return '';
  }
}

export async function loadCloudUserState(uid: string): Promise<CloudUserState> {
  const safeUid = sanitizeDocId(uid);

  const profilePath = `users/${safeUid}/private/profile`;
  let profile: UserProfile | null = null;
  try {
    const profileSnap = await getDoc(doc(db, 'users', safeUid, 'private', 'profile'));
    if (profileSnap.exists()) {
      const data = profileSnap.data();
      profile = {
        name: typeof data.name === 'string' ? data.name : 'Leitor YuBooks',
        avatar: typeof data.avatar === 'string' ? data.avatar : '',
      };
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, profilePath);
  }

  const prefsPath = `users/${safeUid}/private/preferences`;
  let preferences: CloudPreferencesData | null = null;
  try {
    const prefsSnap = await getDoc(doc(db, 'users', safeUid, 'private', 'preferences'));
    if (prefsSnap.exists()) {
      const d = prefsSnap.data();
      preferences = {
        theme: VALID_THEMES.includes(d.theme) ? d.theme : 'dark',
        accentColor: typeof d.accentColor === 'string' ? d.accentColor : '#3b82f6',
        glassIntensity: clampNum(d.glassIntensity, 10, 100, 45),
        animationsEnabled: Boolean(d.animationsEnabled),
        fontSizeMultiplier: clampNum(d.fontSizeMultiplier, 0.5, 3.0, 1.0),
        defaultSpeechSpeed: clampNum(d.defaultSpeechSpeed, 0.5, 3.0, 1.0),
        defaultSpeechPitch: clampNum(d.defaultSpeechPitch, 0.5, 2.0, 1.0),
        defaultVoiceURI: typeof d.defaultVoiceURI === 'string' ? d.defaultVoiceURI : '',
        openLastReadOnStartup: Boolean(d.openLastReadOnStartup),
        customGestures: Boolean(d.customGestures),
        infiniteReading: Boolean(d.infiniteReading),
        collections: Array.isArray(d.collections)
          ? d.collections.filter((c): c is string => typeof c === 'string').slice(0, 50)
          : ['Estudos', 'Trabalho', 'Ficção'],
        pronunciations: sanitizePronunciations(d.pronunciations),
      };
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, prefsPath);
  }

  const booksPath = `users/${safeUid}/books`;
  const books: CloudBookMeta[] = [];
  try {
    const q = query(
      collection(db, 'users', safeUid, 'books'),
      where('ownerId', '==', safeUid),
      limit(200)
    );
    const snap = await getDocs(q);
    snap.forEach((docSnap) => {
      const d = docSnap.data();
      books.push({
        bookId: typeof d.bookId === 'string' ? d.bookId : docSnap.id,
        title: typeof d.title === 'string' ? d.title : 'Sem título',
        author: typeof d.author === 'string' ? d.author : '',
        format: VALID_FORMATS.includes(d.format) ? d.format : 'TXT',
        totalPages: clampInt(d.totalPages, 1, 50000, 1),
        currentPage: clampInt(d.currentPage, 1, 50000, 1),
        progress: clampNum(d.progress, 0, 100, 0),
        coverColor: typeof d.coverColor === 'string' ? d.coverColor : 'from-blue-600 to-cyan-950',
        coverEmoji: typeof d.coverEmoji === 'string' ? d.coverEmoji : '📖',
        coverImage: typeof d.coverImage === 'string' ? d.coverImage : '',
        chunkCount: clampInt(d.chunkCount, 0, MAX_CHUNKS_PER_BOOK, 0),
        importDate: typeof d.importDate === 'string' ? d.importDate : '',
        lastReadDate: typeof d.lastReadDate === 'string' ? d.lastReadDate : '',
        fileSize: typeof d.fileSize === 'string' ? d.fileSize : '0 MB',
        isFavorite: Boolean(d.isFavorite),
        isPinned: Boolean(d.isPinned),
        collection: typeof d.collection === 'string' ? d.collection : 'Geral',
        status: VALID_STATUSES.includes(d.status) ? d.status : 'Não Iniciado',
        synopsis: typeof d.synopsis === 'string' ? d.synopsis : '',
        bookmarks: Array.isArray(d.bookmarks)
          ? d.bookmarks.filter((n): n is number => Number.isInteger(n)).slice(0, 500)
          : [],
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, booksPath);
  }

  return { profile, preferences, books };
}

export async function saveCloudProfile(
  uid: string,
  profile: UserProfile,
  email: string
): Promise<void> {
  const safeUid = sanitizeDocId(uid);
  const path = `users/${safeUid}/private/profile`;
  const safeName = clampStr(profile.name.trim(), 80, 'Leitor YuBooks') || 'Leitor YuBooks';
  const safeAvatar =
    profile.avatar && profile.avatar.length <= 150000 ? profile.avatar : '';
  const safeEmail = clampStr(email.trim(), 254, '');
  if (!safeEmail) return;

  try {
    const ref = doc(db, 'users', safeUid, 'private', 'profile');
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      await updateDoc(ref, {
        name: safeName,
        avatar: safeAvatar,
        email: safeEmail,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: safeUid,
        name: safeName,
        avatar: safeAvatar,
        email: safeEmail,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function saveCloudPreferences(
  uid: string,
  settings: AppSettings,
  collectionsList: string[]
): Promise<void> {
  const safeUid = sanitizeDocId(uid);
  const path = `users/${safeUid}/private/preferences`;
  const hexColor = /^#[0-9a-fA-F]{3,8}$/.test(settings.accentColor)
    ? settings.accentColor
    : '#3b82f6';
  const safeCollections = collectionsList
    .map((c) => clampStr(c, 60))
    .filter((c) => c.length > 0)
    .slice(0, 50);

  const payload = {
    theme: VALID_THEMES.includes(settings.theme) ? settings.theme : 'dark',
    accentColor: hexColor,
    glassIntensity: clampNum(settings.glassIntensity, 10, 100, 45),
    animationsEnabled: Boolean(settings.animationsEnabled),
    fontSizeMultiplier: clampNum(settings.fontSizeMultiplier, 0.5, 3.0, 1.0),
    defaultSpeechSpeed: clampNum(settings.defaultSpeechSpeed, 0.5, 3.0, 1.0),
    defaultSpeechPitch: clampNum(settings.defaultSpeechPitch, 0.5, 2.0, 1.0),
    defaultVoiceURI: clampStr(settings.defaultVoiceURI, 200),
    openLastReadOnStartup: Boolean(settings.openLastReadOnStartup),
    customGestures: Boolean(settings.customGestures),
    infiniteReading: Boolean(settings.infiniteReading),
    collections: safeCollections,
    pronunciations: sanitizePronunciations(settings.pronunciations),
    updatedAt: serverTimestamp(),
  };

  try {
    const ref = doc(db, 'users', safeUid, 'private', 'preferences');
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      await updateDoc(ref, payload);
    } else {
      await setDoc(ref, {
        ownerId: safeUid,
        ...payload,
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function saveCloudBook(
  uid: string,
  book: Book,
  options?: { uploadContent?: boolean }
): Promise<number> {
  const safeUid = sanitizeDocId(uid);
  const safeBookId = sanitizeDocId(book.id);
  const path = `users/${safeUid}/books/${safeBookId}`;
  const safeBookmarks = Array.isArray(book.bookmarks)
    ? book.bookmarks
        .map((p) => Math.round(p))
        .filter((p) => Number.isInteger(p) && p >= 1 && p <= 50000)
        .slice(0, 500)
    : [];

  const chunks = options?.uploadContent ? splitPagesIntoChunks(book.content) : null;
  const coverImage = await compressCoverForCloud(book.coverImage);

  let existingChunkCount = 0;
  const ref = doc(db, 'users', safeUid, 'books', safeBookId);
  let existingExists = false;
  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      existingExists = true;
      existingChunkCount = clampInt(existingSnap.data()?.chunkCount, 0, MAX_CHUNKS_PER_BOOK, 0);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }

  const finalChunkCount = chunks !== null ? chunks.length : existingChunkCount;

  const updateFields = {
    title: clampStr(book.title.trim(), 200, 'Sem título') || 'Sem título',
    author: clampStr(book.author, 150),
    format: VALID_FORMATS.includes(book.format) ? book.format : 'TXT',
    totalPages: clampInt(book.totalPages, 1, 50000, 1),
    currentPage: clampInt(book.currentPage, 1, 50000, 1),
    progress: clampNum(book.progress, 0, 100, 0),
    coverColor: clampStr(book.coverColor, 80, 'from-blue-600 to-cyan-950'),
    coverEmoji: clampStr(book.coverEmoji, 16, '📖'),
    coverImage,
    chunkCount: finalChunkCount,
    importDate: clampStr(book.importDate, 40),
    lastReadDate: clampStr(book.lastReadDate, 40),
    fileSize: clampStr(book.fileSize, 30, '0 MB'),
    isFavorite: Boolean(book.isFavorite),
    isPinned: Boolean(book.isPinned),
    collection: clampStr(book.collection, 60, 'Geral'),
    status: VALID_STATUSES.includes(book.status) ? book.status : 'Não Iniciado',
    synopsis: clampStr(book.synopsis, 1000, ''),
    bookmarks: safeBookmarks,
    updatedAt: serverTimestamp(),
  };

  try {
    if (existingExists) {
      await updateDoc(ref, updateFields);
    } else {
      await setDoc(ref, {
        ownerId: safeUid,
        bookId: safeBookId,
        ...updateFields,
        createdAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }

  if (chunks !== null) {
    for (let i = 0; i < chunks.length; i++) {
      const chunkId = `chunk_${i}`;
      const chunkPath = `users/${safeUid}/books/${safeBookId}/chunks/${chunkId}`;
      try {
        const chunkRef = doc(db, 'users', safeUid, 'books', safeBookId, 'chunks', chunkId);
        await setDoc(chunkRef, {
          ownerId: safeUid,
          bookId: safeBookId,
          chunkIndex: i,
          text: chunks[i],
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, chunkPath);
      }
    }
  }

  return finalChunkCount;
}

export async function loadCloudBookContent(uid: string, bookId: string): Promise<string[]> {
  const safeUid = sanitizeDocId(uid);
  const safeBookId = sanitizeDocId(bookId);
  const path = `users/${safeUid}/books/${safeBookId}/chunks`;
  try {
    const q = query(
      collection(db, 'users', safeUid, 'books', safeBookId, 'chunks'),
      where('ownerId', '==', safeUid),
      limit(MAX_CHUNKS_PER_BOOK + 5)
    );
    const snap = await getDocs(q);
    const rows: Array<{ index: number; text: string }> = [];
    snap.forEach((docSnap) => {
      const d = docSnap.data();
      if (typeof d.text === 'string') {
        rows.push({
          index: typeof d.chunkIndex === 'number' ? d.chunkIndex : 0,
          text: d.text,
        });
      }
    });
    rows.sort((a, b) => a.index - b.index);
    const pages: string[] = [];
    for (const row of rows) {
      const split = row.text.split(PAGE_CHUNK_DELIMITER);
      for (const p of split) {
        pages.push(p);
      }
    }
    return pages;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
    return [];
  }
}

export async function deleteCloudBook(uid: string, bookId: string): Promise<void> {
  const safeUid = sanitizeDocId(uid);
  const safeBookId = sanitizeDocId(bookId);
  const path = `users/${safeUid}/books/${safeBookId}`;
  try {
    // Delete any content chunks first
    const q = query(
      collection(db, 'users', safeUid, 'books', safeBookId, 'chunks'),
      where('ownerId', '==', safeUid),
      limit(MAX_CHUNKS_PER_BOOK + 5)
    );
    const snap = await getDocs(q);
    await Promise.all(snap.docs.map((d) => deleteDoc(d.ref)));
  } catch {
    // Proceed deleting parent doc even if no chunks existed
  }
  try {
    await deleteDoc(doc(db, 'users', safeUid, 'books', safeBookId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

interface AuthContextValue {
  user: User | null;
  authReady: boolean;
  isSigningIn: boolean;
  authError: string | null;
  signInWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
  clearAuthError: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const pollTimerRef = useRef<number | null>(null);

  const loginWithIdToken = useCallback(async (token: string) => {
    try {
      setIsSigningIn(true);
      setAuthError(null);
      const credential = GoogleAuthProvider.credential(token);
      await signInWithCredential(auth, credential);
    } catch (err: any) {
      console.error('Falha ao autenticar com credencial Google:', err);
      setAuthError('Falha ao validar login com Google.');
    } finally {
      setIsSigningIn(false);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser && pollTimerRef.current) {
        window.clearInterval(pollTimerRef.current);
        pollTimerRef.current = null;
      }
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    const handlePotentialAuthUrl = (rawUrl: string) => {
      if (!rawUrl || !rawUrl.includes('idToken=')) return;
      try {
        const cleanUrl = rawUrl
          .replace(/^yubooks:\/\/auth\??/, 'https://app/?')
          .replace(/^com\.yubooks\.reader:\/\/auth\??/, 'https://app/?');
        const parsed = new URL(cleanUrl);
        const token = parsed.searchParams.get('idToken');
        if (token) {
          loginWithIdToken(token);
        }
      } catch (e) {
        console.warn('Erro ao processar URL de autenticação:', e);
      }
    };

    if (typeof window !== 'undefined' && window.location.search.includes('idToken=')) {
      handlePotentialAuthUrl(window.location.href);
      window.history.replaceState({}, document.title, window.location.pathname);
    }

    const cap = typeof window !== 'undefined' ? (window as any).Capacitor : null;
    let appUrlListener: any = null;
    if (cap?.Plugins?.App?.addListener) {
      try {
        appUrlListener = cap.Plugins.App.addListener('appUrlOpen', (event: { url: string }) => {
          if (event?.url) {
            handlePotentialAuthUrl(event.url);
          }
        });
      } catch {
        // Plugin not loaded in current environment
      }
    }

    return () => {
      if (appUrlListener && typeof appUrlListener.remove === 'function') {
        appUrlListener.remove();
      }
      if (pollTimerRef.current) {
        window.clearInterval(pollTimerRef.current);
        pollTimerRef.current = null;
      }
    };
  }, [loginWithIdToken]);

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    setIsSigningIn(true);

    // Native iOS/Android via Capacitor: Web Bridge flow with deep link and polling
    if (isCapacitorNative()) {
      const sessionId = 'yb_' + Math.random().toString(36).slice(2, 10) + '_' + Date.now().toString(36);
      const authUrl = `${getApiUrl('/native-auth.html')}?session=${encodeURIComponent(sessionId)}`;

      try {
        const opened = window.open(authUrl, '_blank');
        if (!opened) {
          window.location.href = authUrl;
        }
      } catch {
        window.location.href = authUrl;
      }

      if (pollTimerRef.current) {
        window.clearInterval(pollTimerRef.current);
        pollTimerRef.current = null;
      }

      const startTime = Date.now();
      const pollEndpoint = getApiUrl(`/api/auth/poll?session=${encodeURIComponent(sessionId)}`);

      pollTimerRef.current = window.setInterval(async () => {
        // Stop after 3 minutes
        if (Date.now() - startTime > 180000) {
          if (pollTimerRef.current) {
            window.clearInterval(pollTimerRef.current);
            pollTimerRef.current = null;
          }
          setIsSigningIn(false);
          return;
        }

        try {
          const res = await fetch(pollEndpoint);
          if (res.ok) {
            const data = await res.json();
            if (data?.ready && data?.idToken) {
              if (pollTimerRef.current) {
                window.clearInterval(pollTimerRef.current);
                pollTimerRef.current = null;
              }
              await loginWithIdToken(data.idToken);
            }
          }
        } catch {
          // Transient network poll error, keep trying
        }
      }, 1500);

      return;
    }

    // Web / PWA browser environment
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err: any) {
      const code = err?.code || '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        // User closed popup — ignore quietly
      } else if (code === 'auth/popup-blocked') {
        setAuthError('Permita pop-ups para entrar com Google.');
      } else {
        setAuthError('Falha ao entrar com Google.');
      }
    } finally {
      setIsSigningIn(false);
    }
  }, [loginWithIdToken]);

  const signOutUser = useCallback(async () => {
    setAuthError(null);
    if (pollTimerRef.current) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    try {
      await signOut(auth);
    } catch {
      setAuthError('Falha ao sair da conta.');
    }
  }, []);

  const clearAuthError = useCallback(() => setAuthError(null), []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      authReady,
      isSigningIn,
      authError,
      signInWithGoogle,
      signOutUser,
      clearAuthError,
    }),
    [user, authReady, isSigningIn, authError, signInWithGoogle, signOutUser, clearAuthError]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
