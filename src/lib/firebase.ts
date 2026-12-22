import { initializeApp, getApps, getApp, type FirebaseApp } from 'firebase/app';
import { getAnalytics, isSupported as isAnalyticsSupported, type Analytics } from 'firebase/analytics';
import { getAuth, type Auth } from 'firebase/auth';
import { getFirestore, type Firestore } from 'firebase/firestore';
import { getStorage, type FirebaseStorage } from 'firebase/storage';

export interface FirebaseClientConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
  measurementId?: string;
}

/**
 * CremaStamp Firebase Web App SDK Configuration
 *
 * Uses Vite build-time env vars (VITE_FIREBASE_*) if provided, otherwise falls
 * back directly to the CremaStamp Firebase project configuration so the app is
 * connected immediately on load. Runtime overrides from `/api/config/firebase`
 * are also supported without resetting any existing Firestore data.
 */
const DEFAULT_FIREBASE_CONFIG: FirebaseClientConfig = {
  apiKey: 'AIzaSyBBjwTpFEt1-puMCxdeDLJ8vrTCenP1xgc',
  authDomain: 'cremastamp.firebaseapp.com',
  projectId: 'cremastamp',
  storageBucket: 'cremastamp.firebasestorage.app',
  messagingSenderId: '1079334836588',
  appId: '1:1079334836588:web:57d8537bf1b3668e82fb49',
  measurementId: 'G-6746BVCN4E',
};

function readEnv(key: string): string {
  const raw = (import.meta.env as Record<string, string | undefined>)[key];
  return typeof raw === 'string' ? raw.trim() : '';
}

const envConfig: FirebaseClientConfig = {
  apiKey: readEnv('VITE_FIREBASE_API_KEY') || DEFAULT_FIREBASE_CONFIG.apiKey,
  authDomain: readEnv('VITE_FIREBASE_AUTH_DOMAIN') || DEFAULT_FIREBASE_CONFIG.authDomain,
  projectId: readEnv('VITE_FIREBASE_PROJECT_ID') || DEFAULT_FIREBASE_CONFIG.projectId,
  storageBucket:
    readEnv('VITE_FIREBASE_STORAGE_BUCKET') || DEFAULT_FIREBASE_CONFIG.storageBucket,
  messagingSenderId:
    readEnv('VITE_FIREBASE_MESSAGING_SENDER_ID') || DEFAULT_FIREBASE_CONFIG.messagingSenderId,
  appId: readEnv('VITE_FIREBASE_APP_ID') || DEFAULT_FIREBASE_CONFIG.appId,
  measurementId:
    readEnv('VITE_FIREBASE_MEASUREMENT_ID') || DEFAULT_FIREBASE_CONFIG.measurementId,
};

function isValidConfig(
  cfg: Partial<FirebaseClientConfig> | null | undefined
): cfg is FirebaseClientConfig {
  return Boolean(cfg && cfg.apiKey && cfg.projectId && cfg.authDomain && cfg.appId);
}

let activeConfig: FirebaseClientConfig = envConfig;
let configured = isValidConfig(envConfig);

let appInstance: FirebaseApp | null = null;
let authInstance: Auth | null = null;
let dbInstance: Firestore | null = null;
let storageInstance: FirebaseStorage | null = null;
let analyticsInstance: Analytics | null = null;
let analyticsInitStarted = false;
let initErrorMessage = '';

function initAnalyticsSafely(app: FirebaseApp) {
  if (analyticsInitStarted || typeof window === 'undefined' || !activeConfig.measurementId) return;
  analyticsInitStarted = true;
  isAnalyticsSupported()
    .then((supported) => {
      if (supported) {
        analyticsInstance = getAnalytics(app);
      }
    })
    .catch(() => {
      // Ignore analytics init errors in restricted iframes or ad-blocked browsers
    });
}

function initFirebaseFromConfig(cfg: FirebaseClientConfig): boolean {
  if (!isValidConfig(cfg)) return false;
  try {
    activeConfig = cfg;
    appInstance = getApps().length > 0 ? getApp() : initializeApp(cfg);
    authInstance = getAuth(appInstance);
    dbInstance = getFirestore(appInstance);
    storageInstance = getStorage(appInstance);
    storageInstance.maxUploadRetryTime = 4000;
    storageInstance.maxOperationRetryTime = 4000;
    configured = true;
    initErrorMessage = '';
    initAnalyticsSafely(appInstance);
    return true;
  } catch (err) {
    initErrorMessage = err instanceof Error ? err.message : 'Firebase initialization failed';
    console.warn('Firebase initialization failed:', err);
    return false;
  }
}

if (configured) {
  initFirebaseFromConfig(envConfig);
}

let runtimeInitPromise: Promise<boolean> | null = null;

export async function ensureFirebaseRuntimeReady(): Promise<boolean> {
  if (configured && dbInstance) return true;
  if (typeof window === 'undefined') return false;
  if (runtimeInitPromise) return runtimeInitPromise;

  runtimeInitPromise = (async () => {
    try {
      const res = await fetch('/api/config/firebase');
      if (!res.ok) return false;
      const json = (await res.json()) as {
        configured?: boolean;
        config?: Partial<FirebaseClientConfig>;
      };
      if (json.configured && isValidConfig(json.config)) {
        return initFirebaseFromConfig(json.config);
      }
      return false;
    } catch {
      return false;
    }
  })();

  return runtimeInitPromise;
}

export function isFirebaseReady(): boolean {
  return configured && Boolean(dbInstance);
}

export function getFirebaseInitError(): string {
  return initErrorMessage;
}

export function getFirebaseProjectId(): string {
  return activeConfig.projectId || '';
}

export function getFirebaseAuth(): Auth | null {
  return authInstance;
}

export function getFirestoreDb(): Firestore | null {
  return dbInstance;
}

export function getFirebaseStorage(): FirebaseStorage | null {
  return storageInstance;
}

export function getFirebaseAnalytics(): Analytics | null {
  return analyticsInstance;
}

// Named exports for direct access
export const firebaseConfig = activeConfig;
export const isFirebaseConfigured = configured;
export const firebaseApp = appInstance;
export const firebaseAuth = authInstance;
export const firestoreDb = dbInstance;
export const firebaseStorage = storageInstance;
