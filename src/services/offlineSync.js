import api from '@/api/apiClient';

const DB_NAME = 'sadaksaathi_offline_db';
const STORE_NAME = 'offline_reports';
const DB_VERSION = 1;

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'local_id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function queueOfflineReport(report) {
  const db = await openDb();
  const item = {
    ...report,
    local_id: `off_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    queued_at: new Date().toISOString(),
  };
  await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(item);
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
  const status = await getSyncStatus();
  window.dispatchEvent(new CustomEvent('sadaksaathi-sync-status', { detail: status }));
  return item;
}

export async function getQueuedReports() {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

async function clearQueuedReports() {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).clear();
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
}

export async function getSyncStatus() {
  const pending = (await getQueuedReports()).length;
  return {
    online: navigator.onLine,
    pending,
  };
}

export async function syncOfflineComplaints() {
  const reports = await getQueuedReports();
  if (!navigator.onLine || reports.length === 0) return getSyncStatus();
  try {
    await api.sync.offline(reports);
    await clearQueuedReports();
  } catch (err) {
    console.warn('[offlineSync] Sync failed, will retry when online:', err.message);
  }
  const status = await getSyncStatus();
  window.dispatchEvent(new CustomEvent('sadaksaathi-sync-status', { detail: status }));
  return status;
}

export async function registerOfflineSupport() {
  if ('serviceWorker' in navigator) {
    try {
      await navigator.serviceWorker.register('/sw.js');
      navigator.serviceWorker.addEventListener('message', (event) => {
        if (event.data?.type === 'SADAKSAATHI_SYNC_REQUEST') syncOfflineComplaints();
      });
    } catch {
      // ignore SW registration failure in unsupported environments
    }
  }
  window.addEventListener('online', syncOfflineComplaints);
  const status = await getSyncStatus();
  window.dispatchEvent(new CustomEvent('sadaksaathi-sync-status', { detail: status }));
}
