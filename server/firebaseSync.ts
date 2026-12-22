import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';

export interface FirebaseConfigFile {
  projectId: string;
  projectNumber?: string;
  storageBucket?: string;
  apiKey: string;
  androidAppId?: string;
  packageName?: string;
}

export interface FirebaseStatus {
  configured: boolean;
  connected: boolean;
  databaseExists: boolean;
  projectId: string;
  projectNumber: string;
  storageBucket: string;
  authMode: 'service_account' | 'api_key';
  lastCheckedAt: string | null;
  lastSyncedAt: string | null;
  lastError: string | null;
  syncedCounts: Record<string, number>;
}

interface ServiceAccountKey {
  client_email: string;
  private_key: string;
  token_uri?: string;
}

type FirestoreValue =
  | { stringValue: string }
  | { integerValue: string }
  | { doubleValue: number }
  | { booleanValue: boolean }
  | { nullValue: null };

const CONFIG_PATH = path.resolve(process.cwd(), 'firebase-config.json');
const SERVICE_ACCOUNT_PATH = path.resolve(
  process.cwd(),
  'firebase-service-account.json'
);

let cachedAccessToken: { token: string; expiresAt: number } | null = null;
let firebaseTimer: NodeJS.Timeout | null = null;
let firebaseInFlight = false;

const statusState: FirebaseStatus = {
  configured: false,
  connected: false,
  databaseExists: false,
  projectId: '',
  projectNumber: '',
  storageBucket: '',
  authMode: 'api_key',
  lastCheckedAt: null,
  lastSyncedAt: null,
  lastError: null,
  syncedCounts: {},
};

export function loadFirebaseConfig(): FirebaseConfigFile | null {
  try {
    if (!fs.existsSync(CONFIG_PATH)) return null;
    const raw = fs.readFileSync(CONFIG_PATH, 'utf8');
    const parsed = JSON.parse(raw) as FirebaseConfigFile;
    if (!parsed.projectId || !parsed.apiKey) return null;
    return parsed;
  } catch {
    return null;
  }
}

function loadServiceAccount(): ServiceAccountKey | null {
  try {
    const inlineJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
    if (inlineJson) {
      const parsed = JSON.parse(inlineJson) as ServiceAccountKey;
      if (parsed.client_email && parsed.private_key) return parsed;
    }

    const envPath = process.env.GOOGLE_APPLICATION_CREDENTIALS;
    const targetPath =
      envPath && fs.existsSync(envPath)
        ? envPath
        : fs.existsSync(SERVICE_ACCOUNT_PATH)
          ? SERVICE_ACCOUNT_PATH
          : null;

    if (!targetPath) return null;
    const parsed = JSON.parse(
      fs.readFileSync(targetPath, 'utf8')
    ) as ServiceAccountKey;
    if (parsed.client_email && parsed.private_key) return parsed;
    return null;
  } catch {
    return null;
  }
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

async function getServiceAccountAccessToken(
  sa: ServiceAccountKey
): Promise<string> {
  const nowSec = Math.floor(Date.now() / 1000);
  if (cachedAccessToken && cachedAccessToken.expiresAt > nowSec + 300) {
    return cachedAccessToken.token;
  }

  const tokenUri = sa.token_uri || 'https://oauth2.googleapis.com/token';
  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const payload = base64UrlEncode(
    JSON.stringify({
      iss: sa.client_email,
      scope: 'https://www.googleapis.com/auth/datastore',
      aud: tokenUri,
      iat: nowSec,
      exp: nowSec + 3600,
    })
  );

  const unsigned = `${header}.${payload}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(unsigned);
  const signature = base64UrlEncode(signer.sign(sa.private_key));
  const assertion = `${unsigned}.${signature}`;

  const res = await fetch(tokenUri, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`OAuth token exchange failed (${res.status}): ${text}`);
  }

  const data = (await res.json()) as {
    access_token: string;
    expires_in?: number;
  };
  cachedAccessToken = {
    token: data.access_token,
    expiresAt: nowSec + (data.expires_in ?? 3600),
  };
  return data.access_token;
}

async function getAuthHeadersAndQuery(config: FirebaseConfigFile): Promise<{
  headers: Record<string, string>;
  query: string;
  authMode: 'service_account' | 'api_key';
}> {
  const sa = loadServiceAccount();
  if (sa) {
    const token = await getServiceAccountAccessToken(sa);
    return {
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      query: '',
      authMode: 'service_account',
    };
  }
  return {
    headers: { 'Content-Type': 'application/json' },
    query: `?key=${encodeURIComponent(config.apiKey)}`,
    authMode: 'api_key',
  };
}

function toFirestoreValue(val: unknown): FirestoreValue {
  if (val === null || val === undefined) {
    return { nullValue: null };
  }
  if (typeof val === 'boolean') {
    return { booleanValue: val };
  }
  if (typeof val === 'number') {
    if (Number.isInteger(val)) {
      return { integerValue: String(val) };
    }
    return { doubleValue: val };
  }
  const str = String(val);
  // Keep individual field safely below Firestore's 1 MiB document limit
  const safeStr =
    Buffer.byteLength(str, 'utf8') > 800_000
      ? str.slice(0, 200_000) + '...[truncated]'
      : str;
  return { stringValue: safeStr };
}

function rowToFirestoreFields(
  row: Record<string, unknown>
): Record<string, FirestoreValue> {
  const fields: Record<string, FirestoreValue> = {};
  for (const [k, v] of Object.entries(row)) {
    fields[k] = toFirestoreValue(v);
  }
  return fields;
}

function updateConfigSnapshot(config: FirebaseConfigFile | null) {
  if (!config) {
    statusState.configured = false;
    statusState.projectId = '';
    statusState.projectNumber = '';
    statusState.storageBucket = '';
    return;
  }
  statusState.configured = true;
  statusState.projectId = config.projectId;
  statusState.projectNumber = config.projectNumber || '';
  statusState.storageBucket = config.storageBucket || '';
}

export function getFirebaseStatusSnapshot(): FirebaseStatus {
  const config = loadFirebaseConfig();
  updateConfigSnapshot(config);
  return { ...statusState, syncedCounts: { ...statusState.syncedCounts } };
}

export async function checkFirebaseConnection(): Promise<FirebaseStatus> {
  const config = loadFirebaseConfig();
  updateConfigSnapshot(config);
  statusState.lastCheckedAt = new Date().toISOString();

  if (!config) {
    statusState.connected = false;
    statusState.databaseExists = false;
    statusState.lastError = 'firebase-config.json is missing or incomplete.';
    return getFirebaseStatusSnapshot();
  }

  try {
    const auth = await getAuthHeadersAndQuery(config);
    statusState.authMode = auth.authMode;
    const url = `https://firestore.googleapis.com/v1/projects/${config.projectId}/databases/(default)/documents/app_meta/sync_summary${auth.query}`;
    const res = await fetch(url, { method: 'GET', headers: auth.headers });
    const bodyText = await res.text();

    if (res.ok) {
      statusState.connected = true;
      statusState.databaseExists = true;
      statusState.lastError = null;
      return getFirebaseStatusSnapshot();
    }

    // 404 can mean either the database doesn't exist OR the document doesn't exist yet
    if (res.status === 404) {
      if (bodyText.includes('does not exist for project')) {
        statusState.connected = false;
        statusState.databaseExists = false;
        statusState.lastError = `Firestore database (default) not created yet in project "${config.projectId}". Enable Cloud Firestore in Firebase Console.`;
      } else {
        // Database exists; document just hasn't been written yet
        statusState.connected = true;
        statusState.databaseExists = true;
        statusState.lastError = null;
      }
      return getFirebaseStatusSnapshot();
    }

    if (res.status === 403 || res.status === 401) {
      statusState.connected = false;
      statusState.databaseExists = true;
      statusState.lastError = `Firestore permission denied (${res.status}). Set Firestore rules or add firebase-service-account.json.`;
      return getFirebaseStatusSnapshot();
    }

    statusState.connected = false;
    statusState.lastError = `Firestore HTTP ${res.status}: ${bodyText.slice(0, 220)}`;
    return getFirebaseStatusSnapshot();
  } catch (err) {
    statusState.connected = false;
    statusState.lastError = err instanceof Error ? err.message : String(err);
    return getFirebaseStatusSnapshot();
  }
}

export async function syncAllToFirebase(
  db: DatabaseSync
): Promise<FirebaseStatus & { ok: boolean }> {
  const config = loadFirebaseConfig();
  updateConfigSnapshot(config);
  statusState.lastCheckedAt = new Date().toISOString();

  if (!config) {
    statusState.connected = false;
    statusState.databaseExists = false;
    statusState.lastError = 'firebase-config.json is missing.';
    return { ...getFirebaseStatusSnapshot(), ok: false };
  }

  if (firebaseInFlight) {
    return { ...getFirebaseStatusSnapshot(), ok: statusState.connected };
  }

  firebaseInFlight = true;
  try {
    const auth = await getAuthHeadersAndQuery(config);
    statusState.authMode = auth.authMode;
    const baseDocPath = `projects/${config.projectId}/databases/(default)/documents`;

    const collections: Array<{
      name: string;
      rows: Record<string, unknown>[];
      idField?: string;
    }> = [
      {
        name: 'leads',
        rows: db.prepare('SELECT * FROM leads').all() as Record<string, unknown>[],
      },
      {
        name: 'activities',
        rows: db.prepare('SELECT * FROM activities').all() as Record<
          string,
          unknown
        >[],
      },
      {
        name: 'attendance',
        rows: db.prepare('SELECT * FROM attendance').all() as Record<
          string,
          unknown
        >[],
      },
      {
        name: 'paid_clients',
        rows: db.prepare('SELECT * FROM paid_clients').all() as Record<
          string,
          unknown
        >[],
      },
      {
        name: 'client_payments',
        rows: db.prepare('SELECT * FROM client_payments').all() as Record<
          string,
          unknown
        >[],
      },
      {
        name: 'courses',
        rows: db.prepare('SELECT * FROM courses').all() as Record<
          string,
          unknown
        >[],
      },
      {
        name: 'course_modules',
        rows: db.prepare('SELECT * FROM course_modules').all() as Record<
          string,
          unknown
        >[],
      },
      {
        name: 'course_lessons',
        rows: db.prepare('SELECT * FROM course_lessons').all() as Record<
          string,
          unknown
        >[],
      },
      {
        name: 'employees',
        rows: db.prepare('SELECT * FROM employees').all() as Record<
          string,
          unknown
        >[],
      },
      {
        name: 'employee_sales',
        rows: db.prepare('SELECT * FROM employee_sales').all() as Record<
          string,
          unknown
        >[],
      },
      {
        name: 'employee_payouts',
        rows: db.prepare('SELECT * FROM employee_payouts').all() as Record<
          string,
          unknown
        >[],
      },
    ];

    const settingsRows = db
      .prepare('SELECT key, value FROM settings')
      .all() as Array<{ key: string; value: string }>;
    const settingsObj: Record<string, string> = {};
    for (const s of settingsRows) {
      settingsObj[s.key] = s.value;
    }

    const syncedCounts: Record<string, number> = {};
    const writes: Array<{
      update: { name: string; fields: Record<string, FirestoreValue> };
    }> = [];

    for (const col of collections) {
      syncedCounts[col.name] = col.rows.length;
      for (const row of col.rows) {
        const docId = String(row[col.idField || 'id'] ?? '').replace(
          /[/\\]/g,
          '_'
        );
        if (!docId) continue;
        writes.push({
          update: {
            name: `${baseDocPath}/${col.name}/${docId}`,
            fields: rowToFirestoreFields({
              ...row,
              syncedAt: new Date().toISOString(),
            }),
          },
        });
      }
    }

    syncedCounts.app_settings = 1;
    writes.push({
      update: {
        name: `${baseDocPath}/app_settings/global`,
        fields: rowToFirestoreFields({
          ...settingsObj,
          updatedAt: new Date().toISOString(),
        }),
      },
    });

    const syncedAt = new Date().toISOString();
    writes.push({
      update: {
        name: `${baseDocPath}/app_meta/sync_summary`,
        fields: rowToFirestoreFields({
          projectId: config.projectId,
          lastSyncedAt: syncedAt,
          totalDocuments: writes.length,
          leadsCount: syncedCounts.leads ?? 0,
          paidClientsCount: syncedCounts.paid_clients ?? 0,
          employeesCount: syncedCounts.employees ?? 0,
          attendanceCount: syncedCounts.attendance ?? 0,
          coursesCount: syncedCounts.courses ?? 0,
        }),
      },
    });

    const commitUrl = `https://firestore.googleapis.com/v1/${baseDocPath}:commit${auth.query}`;
    const CHUNK_SIZE = 350;
    for (let i = 0; i < writes.length; i += CHUNK_SIZE) {
      const chunk = writes.slice(i, i + CHUNK_SIZE);
      const res = await fetch(commitUrl, {
        method: 'POST',
        headers: auth.headers,
        body: JSON.stringify({ writes: chunk }),
      });

      if (!res.ok) {
        const errText = await res.text();
        statusState.connected = false;
        statusState.databaseExists = !errText.includes('does not exist');
        statusState.lastError = errText.includes('does not exist')
          ? `Firestore database (default) not created yet in project "${config.projectId}". Create Cloud Firestore in Firebase Console.`
          : `Firestore sync failed (${res.status}): ${errText.slice(0, 220)}`;
        return { ...getFirebaseStatusSnapshot(), ok: false };
      }
    }

    statusState.connected = true;
    statusState.databaseExists = true;
    statusState.lastSyncedAt = syncedAt;
    statusState.lastError = null;
    statusState.syncedCounts = syncedCounts;
    return { ...getFirebaseStatusSnapshot(), ok: true };
  } catch (err) {
    statusState.connected = false;
    statusState.lastError = err instanceof Error ? err.message : String(err);
    return { ...getFirebaseStatusSnapshot(), ok: false };
  } finally {
    firebaseInFlight = false;
  }
}

export function scheduleFirebaseSync(db: DatabaseSync) {
  if (firebaseTimer) {
    clearTimeout(firebaseTimer);
  }
  firebaseTimer = setTimeout(() => {
    firebaseTimer = null;
    syncAllToFirebase(db).catch((err) => {
      console.warn('Background Firebase sync error:', err);
    });
  }, 1500);
}
