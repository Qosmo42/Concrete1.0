/**
 * Near-Zero-Latency OS File Watcher (fs.watch) for Antigravity transcripts & swarm boards.
 * Fires subscribers within ~25ms of any byte appended to transcript.jsonl / board.jsonl / members.json.
 * Enforces an LRU cap (16 active conversation watch slots) so long-running sessions never leak OS handles.
 */
import fs from 'node:fs';
import path from 'node:path';
import { invalidateRecentConversationsCache, swarmDirFor, transcriptPathFor } from './discovery.mjs';

const MAX_WATCHED_CONVS = 16;

export class RealtimeOfficeWatcher {
  constructor(collector) {
    this.collector = collector;
    this.rootWatchers = new Map(); // brainDirPath -> FSWatcher (pinned)
    this.convWatchers = new Map(); // convId -> [FSWatcher, ...] (LRU capped)
    this.listeners = new Set(); // fn(rev)
    this.rev = 1;
    this.debounceTimer = null;
    this.heartbeat = null;
  }

  subscribe(fn) {
    this.listeners.add(fn);
    if (this.listeners.size === 1) {
      this.start();
    }
    return () => {
      this.listeners.delete(fn);
      if (this.listeners.size === 0) {
        this.stop();
      }
    };
  }

  start() {
    this.syncWatches();
    // Low-overhead 30s fallback resync (new brain/ folders are picked up immediately via brain/ fs.watch!)
    this.heartbeat = setInterval(() => this.syncWatches(), 30_000);
    if (typeof this.heartbeat.unref === 'function') this.heartbeat.unref();
  }

  stop() {
    if (this.heartbeat) clearInterval(this.heartbeat);
    this.heartbeat = null;
    if (this.debounceTimer) clearTimeout(this.debounceTimer);
    this.debounceTimer = null;
    for (const w of this.rootWatchers.values()) {
      try { w.close(); } catch {}
    }
    this.rootWatchers.clear();
    for (const list of this.convWatchers.values()) {
      for (const w of list) {
        try { w.close(); } catch {}
      }
    }
    this.convWatchers.clear();
  }

  bump(reason = 'fs') {
    if (this.debounceTimer) return;
    this.debounceTimer = setTimeout(() => {
      this.debounceTimer = null;
      this.rev++;
      for (const fn of this.listeners) {
        try { fn(this.rev, reason); } catch {}
      }
    }, 25);
  }

  _watchBrainRoot(dirPath) {
    if (!dirPath || this.rootWatchers.has(dirPath)) return;
    try {
      if (!fs.existsSync(dirPath)) return;
      const watcher = fs.watch(dirPath, { persistent: false }, () => {
        invalidateRecentConversationsCache();
        this.bump('brain_dir');
      });
      watcher.on('error', () => {
        try { watcher.close(); } catch {}
        this.rootWatchers.delete(dirPath);
      });
      this.rootWatchers.set(dirPath, watcher);
    } catch {
      // ignore unwatched path
    }
  }

  _watchConv(convId, dirs) {
    if (!convId) return;
    if (this.convWatchers.has(convId)) {
      // Refresh LRU order
      const existing = this.convWatchers.get(convId);
      this.convWatchers.delete(convId);
      this.convWatchers.set(convId, existing);
      return;
    }

    const opened = [];
    for (const appData of dirs) {
      for (const dirPath of [path.dirname(transcriptPathFor(appData, convId)), swarmDirFor(appData, convId)]) {
        try {
          if (!fs.existsSync(dirPath)) continue;
          const watcher = fs.watch(dirPath, { persistent: false }, (_eventType, filename) => {
            if (!filename || /\.(jsonl|json)$/i.test(String(filename))) {
              this.bump(filename || 'dir');
            }
          });
          watcher.on('error', () => {
            try { watcher.close(); } catch {}
          });
          opened.push(watcher);
        } catch {
          // ignore unwatched path
        }
      }
    }

    if (opened.length > 0) {
      this.convWatchers.set(convId, opened);
      while (this.convWatchers.size > MAX_WATCHED_CONVS) {
        const oldestKey = this.convWatchers.keys().next().value;
        const oldestWatchers = this.convWatchers.get(oldestKey) || [];
        this.convWatchers.delete(oldestKey);
        for (const w of oldestWatchers) {
          try { w.close(); } catch {}
        }
      }
    }
  }

  /**
   * Ensure watches cover brain/ roots + active/recent conversation log & swarm dirs (LRU capped).
   */
  syncWatches(extraConvIds = []) {
    const dirs = this.collector.getAppDataDirs();
    for (const appData of dirs) {
      this._watchBrainRoot(path.join(appData, 'brain'));
    }

    const recent = this.collector.listSessions(8);
    const targetIds = new Set([...recent.map((r) => r.id), ...extraConvIds.filter(Boolean)]);
    for (const convId of targetIds) {
      this._watchConv(convId, dirs);
    }
  }

  ensureConversationWatched(convId, childIds = []) {
    const ids = [convId, ...childIds].filter(Boolean);
    const missing = ids.filter((id) => !this.convWatchers.has(id));
    if (missing.length > 0) this.syncWatches(missing);
  }
}
