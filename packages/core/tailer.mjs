/**
 * Incremental O(delta) JSONL Tailer for transcript.jsonl & board.jsonl.
 * - Maintains exact Step-1-to-Now cumulative token totals (`totals: { input, cacheRead, output, stepsCount }`)
 *   even across multi-thousand-step conversations, using a single streaming 64KB chunk pass on cold start
 *   and O(delta) incremental accumulation thereafter.
 * - Uses Node's StringDecoder('utf8') so multi-byte UTF-8 characters (Chinese / Emoji) split across 64KB
 *   boundaries never corrupt into U+FFFD or break JSON lines.
 * - Caps both kept records (400/file) and cached file descriptors/entries (32 LRU) for bounded memory.
 */
import fs from 'node:fs';
import { StringDecoder } from 'node:string_decoder';

const MAX_COLD_TAIL_BYTES = 512 * 1024; // Keep full parsed objects only for the latest 512KB window
const MAX_KEPT_RECORDS = 400;
const MAX_CACHED_FILES = 32;
const CHUNK_SIZE = 64 * 1024;

function extractFastTokenNum(line, key) {
  const needle = `"${key}":`;
  const idx = line.indexOf(needle);
  if (idx === -1) return 0;
  let pos = idx + needle.length;
  while (pos < line.length && line.charCodeAt(pos) === 32) pos++;
  let end = pos;
  while (end < line.length) {
    const ch = line.charCodeAt(end);
    if (ch >= 48 && ch <= 57) end++;
    else break;
  }
  return end > pos ? Number(line.slice(pos, end)) : 0;
}

function accumulateLineTotals(line, totals) {
  if (line.indexOf('"PLANNER_RESPONSE"') === -1) return;
  if (line.indexOf('"type":"PLANNER_RESPONSE"') === -1 && line.indexOf('"type": "PLANNER_RESPONSE"') === -1) {
    return;
  }
  totals.input += extractFastTokenNum(line, 'input_tokens');
  totals.cacheRead += extractFastTokenNum(line, 'cache_read_tokens');
  totals.output += extractFastTokenNum(line, 'output_tokens');
  totals.stepsCount += 1;
}

function accumulateRecordTotals(rec, totals) {
  if (rec && rec.type === 'PLANNER_RESPONSE') {
    totals.input += Number(rec.input_tokens || 0);
    totals.cacheRead += Number(rec.cache_read_tokens || 0);
    totals.output += Number(rec.output_tokens || 0);
    totals.stepsCount += 1;
  }
}

export class JsonlTailer {
  constructor() {
    this.cache = new Map(); // filePath -> { ino, offset, remainder, decoder, records, totals }
  }

  _touchLru(filePath, entry) {
    this.cache.delete(filePath);
    this.cache.set(filePath, entry);
    if (this.cache.size > MAX_CACHED_FILES) {
      this.cache.delete(this.cache.keys().next().value);
    }
  }

  read(filePath) {
    let st;
    try {
      st = fs.statSync(filePath);
    } catch {
      this.cache.delete(filePath);
      return {
        exists: false,
        mtimeMs: 0,
        offset: 0,
        records: [],
        delta: [],
        totals: { input: 0, cacheRead: 0, output: 0, stepsCount: 0 },
      };
    }

    let entry = this.cache.get(filePath);
    const reset =
      !entry ||
      entry.ino !== st.ino ||
      st.size < entry.offset;

    if (reset) {
      entry = {
        ino: st.ino,
        offset: 0,
        remainder: '',
        decoder: new StringDecoder('utf8'),
        records: [],
        totals: { input: 0, cacheRead: 0, output: 0, stepsCount: 0 },
      };
    }
    this._touchLru(filePath, entry);

    const delta = [];
    if (st.size > entry.offset) {
      const keepParsedFrom = reset && st.size > MAX_COLD_TAIL_BYTES
        ? st.size - MAX_COLD_TAIL_BYTES
        : 0;

      let fd = -1;
      try {
        fd = fs.openSync(filePath, 'r');
        const chunkBuf = Buffer.allocUnsafe(Math.min(CHUNK_SIZE, st.size - entry.offset));
        while (entry.offset < st.size) {
          const toRead = Math.min(chunkBuf.length, st.size - entry.offset);
          const n = fs.readSync(fd, chunkBuf, 0, toRead, entry.offset);
          if (n <= 0) break;
          const chunkEndOffset = entry.offset + n;
          entry.offset = chunkEndOffset;

          const decoded = entry.decoder.write(chunkBuf.subarray(0, n));
          const text = entry.remainder + decoded;
          const lines = text.split('\n');
          entry.remainder = lines.pop() || '';

          const inTailWindow = chunkEndOffset >= keepParsedFrom;
          for (const rawLine of lines) {
            const line = rawLine.trim();
            if (!line) continue;
            if (!inTailWindow) {
              // Fast streaming accumulation for historical prefix (0 retained objects!)
              accumulateLineTotals(line, entry.totals);
              continue;
            }
            try {
              const parsed = JSON.parse(line);
              if (parsed && typeof parsed === 'object') {
                accumulateRecordTotals(parsed, entry.totals);
                entry.records.push(parsed);
                delta.push(parsed);
              }
            } catch {
              // torn line or partial write; ignore cleanly
            }
          }
          if (entry.records.length > MAX_KEPT_RECORDS) {
            entry.records = entry.records.slice(-MAX_KEPT_RECORDS);
          }
        }
      } finally {
        if (fd >= 0) {
          try { fs.closeSync(fd); } catch {}
        }
      }
    }

    return {
      exists: true,
      mtimeMs: st.mtimeMs,
      offset: entry.offset,
      records: entry.records,
      delta,
      totals: { ...entry.totals },
    };
  }
}
