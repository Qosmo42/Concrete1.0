/**
 * Cross-platform Antigravity brain/ directory discovery (App / CLI / IDE).
 * Strictly read-only: never writes to Antigravity internal directories.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PRODUCT_DIRS = ['antigravity', 'antigravity-cli', 'antigravity-ide'];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f-]{12,}$/i;
const APP_DATA_CACHE_TTL_MS = 60_000;
const RECENT_CACHE_TTL_MS = 15_000;

let appDataCache = { key: null, ts: 0, dirs: [] };
let recentCache = { key: null, ts: 0, results: [] };

export function invalidateRecentConversationsCache() {
  recentCache.ts = 0;
}

export function discoverAppDataDirs(explicitDir) {
  const key = explicitDir || '';
  const now = Date.now();
  if (appDataCache.key === key && now - appDataCache.ts < APP_DATA_CACHE_TTL_MS && appDataCache.dirs.length > 0) {
    return appDataCache.dirs;
  }
  const candidates = [];
  const seen = new Set();

  const add = (dir) => {
    if (!dir) return;
    const resolved = path.resolve(dir);
    if (seen.has(resolved)) return;
    try {
      const brain = path.join(resolved, 'brain');
      if (fs.existsSync(brain) && fs.statSync(brain).isDirectory()) {
        seen.add(resolved);
        candidates.push(resolved);
      }
    } catch {
      // ignore inaccessible paths
    }
  };

  add(explicitDir);
  add(process.env.ANTIGRAVITY_SIDECAR_APP_DATA_DIR);
  add(process.env.ANTIGRAVITY_EXECUTABLE_DATA_DIR);

  const geminiRoot = path.join(os.homedir(), '.gemini');
  for (const name of PRODUCT_DIRS) {
    add(path.join(geminiRoot, name));
  }

  // Fallback: scan any other ~/.gemini/<product>/brain
  try {
    for (const entry of fs.readdirSync(geminiRoot, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        add(path.join(geminiRoot, entry.name));
      }
    }
  } catch {
    // ~/.gemini may not exist on demo machines
  }

  appDataCache = { key, ts: now, dirs: candidates };
  return candidates;
}

export function transcriptPathFor(appDataDir, convId) {
  return path.join(appDataDir, 'brain', convId, '.system_generated', 'logs', 'transcript.jsonl');
}

export function swarmDirFor(appDataDir, convId) {
  return path.join(appDataDir, 'brain', convId, '.system_generated', 'swarm');
}

/**
 * Lists recent conversations across all discovered brain/ roots sorted newest-first.
 */
export function listRecentConversations(appDataDirs, limit = 25, forceRefresh = false) {
  const key = appDataDirs.join('|');
  const now = Date.now();
  if (!forceRefresh && recentCache.key === key && now - recentCache.ts < RECENT_CACHE_TTL_MS) {
    return recentCache.results.slice(0, limit);
  }
  const results = [];
  for (const appData of appDataDirs) {
    const brainDir = path.join(appData, 'brain');
    let entries = [];
    try {
      entries = fs.readdirSync(brainDir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const ent of entries) {
      if (!ent.isDirectory() || !UUID_RE.test(ent.name)) continue;
      const convId = ent.name;
      const tPath = transcriptPathFor(appData, convId);
      try {
        const st = fs.statSync(tPath);
        const sDir = swarmDirFor(appData, convId);
        const hasSwarm = fs.existsSync(path.join(sDir, 'members.json'));
        results.push({
          convId,
          appData,
          product: path.basename(appData),
          transcriptPath: tPath,
          mtimeMs: st.mtimeMs,
          size: st.size,
          hasSwarm,
        });
      } catch {
        // conversation without transcript yet
      }
    }
  }
  results.sort((a, b) => b.mtimeMs - a.mtimeMs);
  recentCache = { key, ts: now, results };
  return results.slice(0, limit);
}
