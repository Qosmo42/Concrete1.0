import { DEFAULT_SETTINGS, type AppSettings, type ChatSession } from '../types';

const SETTINGS_KEY = 'drft_ai_settings_v1';
const PIN_STATE_KEY = 'drft_ai_pin_state_v1';
const DB_NAME = 'drft_ai_db_v1';
const DB_VERSION = 1;
const STORE_CHATS = 'chats';
const STORE_KV = 'kv';

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    return {
      language: parsed.language || DEFAULT_SETTINGS.language,
      selectedDrftModel:
        parsed.selectedDrftModel === 'drft-1' ||
        parsed.selectedDrftModel === 'drft-turbo' ||
        parsed.selectedDrftModel === 'drft-galaxy'
          ? parsed.selectedDrftModel
          : DEFAULT_SETTINGS.selectedDrftModel,
      pinEnabled: Boolean(parsed.pinEnabled),
      pinHash: typeof parsed.pinHash === 'string' ? parsed.pinHash : '',
      autoSpeak: Boolean(parsed.autoSpeak),
      background: {
        ...DEFAULT_SETTINGS.background,
        ...(parsed.background || {}),
      },
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: AppSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // ignore quota error safely
  }
}

export interface PinLockState {
  failedAttempts: number;
  lockoutUntil: number;
}

export function loadPinLockState(): PinLockState {
  try {
    const raw = localStorage.getItem(PIN_STATE_KEY);
    if (!raw) return { failedAttempts: 0, lockoutUntil: 0 };
    return JSON.parse(raw) as PinLockState;
  } catch {
    return { failedAttempts: 0, lockoutUntil: 0 };
  }
}

export function savePinLockState(state: PinLockState): void {
  try {
    localStorage.setItem(PIN_STATE_KEY, JSON.stringify(state));
  } catch {
    // ignore
  }
}

export async function hashPin(pin: string): Promise<string> {
  const enc = new TextEncoder().encode(`drft_pin_salt_v1:${pin}`);
  const buf = await crypto.subtle.digest('SHA-256', enc);
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_CHATS)) {
        db.createObjectStore(STORE_CHATS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_KV)) {
        db.createObjectStore(STORE_KV);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function loadChats(): Promise<ChatSession[]> {
  try {
    const db = await openDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_CHATS, 'readonly');
      const req = tx.objectStore(STORE_CHATS).getAll();
      req.onsuccess = () => {
        const list = (req.result as ChatSession[]) || [];
        list.sort((a, b) => b.updatedAt - a.updatedAt);
        resolve(list);
      };
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

export async function saveChat(chat: ChatSession): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_CHATS, 'readwrite');
      tx.objectStore(STORE_CHATS).put(chat);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}

export async function deleteChat(id: string): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_CHATS, 'readwrite');
      tx.objectStore(STORE_CHATS).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}

export async function clearAllChats(): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_CHATS, 'readwrite');
      tx.objectStore(STORE_CHATS).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}

export async function saveBackgroundImage(dataUrl: string | null): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_KV, 'readwrite');
      const store = tx.objectStore(STORE_KV);
      if (dataUrl) store.put(dataUrl, 'bg_image');
      else store.delete('bg_image');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}

export async function loadBackgroundImage(): Promise<string | null> {
  try {
    const db = await openDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_KV, 'readonly');
      const req = tx.objectStore(STORE_KV).get('bg_image');
      req.onsuccess = () => resolve((req.result as string) || null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}
