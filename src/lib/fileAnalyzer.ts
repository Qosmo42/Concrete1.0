import type { AnalyzedFile } from '../types';

export const MAX_FILE_SIZE_BYTES = 50 * 1024 * 1024; // 50 MB

const MEDIA_UNSUPPORTED_NOTE = 'Images, video, and audio are not sent to chat. Only file info is shown.';

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

// Decode simple PDF text streams in-browser (no external CDN worker required)
async function extractPdfText(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const latin = new TextDecoder('latin1').decode(bytes);
  const chunks: string[] = [];

  const collectLiterals = (src: string) => {
    const btRegex = /BT([\s\S]*?)ET/g;
    let m: RegExpExecArray | null;
    while ((m = btRegex.exec(src)) !== null) {
      const strRegex = /\(([^()\\]*(?:\\.[^()\\]*)*)\)/g;
      let s: RegExpExecArray | null;
      const line: string[] = [];
      while ((s = strRegex.exec(m[1])) !== null) {
        const cleaned = s[1]
          .replace(/\\n/g, '\n')
          .replace(/\\r/g, ' ')
          .replace(/\\t/g, ' ')
          .replace(/\\\(/g, '(')
          .replace(/\\\)/g, ')')
          .replace(/\\\\/g, '\\');
        if (cleaned.trim()) line.push(cleaned);
      }
      if (line.length) chunks.push(line.join(' '));
      if (chunks.join(' ').length > 12000) break;
    }
  };

  collectLiterals(latin);

  // Also try FlateDecode streams via DecompressionStream if available
  if (chunks.join(' ').trim().length < 60 && typeof DecompressionStream !== 'undefined') {
    let idx = 0;
    let attempts = 0;
    while (attempts < 40) {
      const streamStart = latin.indexOf('stream', idx);
      if (streamStart === -1) break;
      let dataStart = streamStart + 6;
      if (latin[dataStart] === '\r' && latin[dataStart + 1] === '\n') dataStart += 2;
      else if (latin[dataStart] === '\n') dataStart += 1;
      const streamEnd = latin.indexOf('endstream', dataStart);
      if (streamEnd === -1) break;
      idx = streamEnd + 9;
      attempts++;

      const slice = bytes.slice(dataStart, streamEnd);
      try {
        const ds = new DecompressionStream('deflate');
        const writer = ds.writable.getWriter();
        writer.write(slice).catch(() => {});
        writer.close().catch(() => {});
        const outBuf = await new Response(ds.readable).arrayBuffer();
        const decoded = new TextDecoder('latin1').decode(outBuf);
        collectLiterals(decoded);
        if (chunks.join(' ').length > 12000) break;
      } catch {
        // non-deflate or corrupt stream; skip honestly
      }
    }
  }

  return chunks
    .join('\n')
    .replace(/[^\x20-\x7E\u0900-\u0D7F\n]/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim()
    .slice(0, 10000);
}

// Read basic video metadata in-browser without extracting frames
async function readVideoMetadata(file: File): Promise<{ duration: number; width: number; height: number } | null> {
  return new Promise((resolve) => {
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;
    const objectUrl = URL.createObjectURL(file);
    video.src = objectUrl;

    const cleanup = () => {
      URL.revokeObjectURL(objectUrl);
      video.removeAttribute('src');
      video.load();
    };

    const timer = window.setTimeout(() => {
      cleanup();
      resolve(null);
    }, 5000);

    video.onerror = () => {
      window.clearTimeout(timer);
      cleanup();
      resolve(null);
    };

    video.onloadedmetadata = () => {
      window.clearTimeout(timer);
      const duration = Number.isFinite(video.duration) ? video.duration : 0;
      const width = video.videoWidth || 0;
      const height = video.videoHeight || 0;
      cleanup();
      resolve({ duration, width, height });
    };
  });
}

// Compute audio duration, sample rate, and channels using Web Audio API
async function analyzeAudioMetadata(
  file: File
): Promise<{ duration: number; sampleRate: number; channels: number } | null> {
  const AudioCtx =
    window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  const ctx = new AudioCtx();
  try {
    const arrayBuf = await file.arrayBuffer();
    const audioBuf = await ctx.decodeAudioData(arrayBuf.slice(0));
    return {
      duration: audioBuf.duration,
      sampleRate: audioBuf.sampleRate,
      channels: audioBuf.numberOfChannels,
    };
  } catch {
    return null;
  } finally {
    await ctx.close().catch(() => {});
  }
}

export async function analyzeFileInBrowser(file: File): Promise<AnalyzedFile> {
  if (file.size > MAX_FILE_SIZE_BYTES) {
    throw new Error(`File is ${formatBytes(file.size)}. Maximum allowed size is 50 MB.`);
  }

  const lower = file.name.toLowerCase();

  // Image — local file info only
  if (file.type.startsWith('image/')) {
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error('Failed to read image file.'));
      reader.readAsDataURL(file);
    });
    const dimensions = await new Promise<{ width: number; height: number } | undefined>((resolve) => {
      const el = new Image();
      el.onload = () => resolve({ width: el.naturalWidth, height: el.naturalHeight });
      el.onerror = () => resolve(undefined);
      el.src = dataUrl;
    });
    return {
      name: file.name,
      size: file.size,
      type: file.type,
      category: 'image',
      dimensions,
      previewDataUrl: dataUrl,
      note: MEDIA_UNSUPPORTED_NOTE,
    };
  }

  // PDF — extract text locally for chat summary
  if (file.type === 'application/pdf' || lower.endsWith('.pdf')) {
    const text = await extractPdfText(file);
    return {
      name: file.name,
      size: file.size,
      type: file.type || 'application/pdf',
      category: 'pdf',
      extractedText: text || undefined,
      note: text
        ? `Extracted ${text.length} readable characters locally to send for summary.`
        : 'No selectable text could be extracted locally (this PDF may be scanned images).',
    };
  }

  // Text / code / csv / json — extract text locally for chat summary
  if (
    file.type.startsWith('text/') ||
    /\.(txt|md|json|csv|js|ts|tsx|jsx|py|html|css|xml|yaml|yml|log|sql|java|cpp|c)$/.test(lower)
  ) {
    const rawText = await file.text();
    return {
      name: file.name,
      size: file.size,
      type: file.type || 'text/plain',
      category: 'text',
      extractedText: rawText.slice(0, 12000),
      note:
        rawText.length > 12000
          ? 'Loaded first 12,000 characters locally (trimmed to fit the 4,000 character chat limit when sent).'
          : `Loaded ${rawText.length} characters locally to send for summary.`,
    };
  }

  // Video — local file info only
  if (file.type.startsWith('video/') || /\.(mp4|webm|mov|mkv)$/.test(lower)) {
    const meta = await readVideoMetadata(file);
    return {
      name: file.name,
      size: file.size,
      type: file.type || 'video/mp4',
      category: 'video',
      dimensions: meta && meta.width > 0 ? { width: meta.width, height: meta.height } : undefined,
      note: meta
        ? `Duration: ${meta.duration.toFixed(1)}s. ${MEDIA_UNSUPPORTED_NOTE}`
        : MEDIA_UNSUPPORTED_NOTE,
    };
  }

  // Audio — local file info only
  if (file.type.startsWith('audio/') || /\.(mp3|wav|ogg|m4a|aac|flac)$/.test(lower)) {
    const audioMeta = await analyzeAudioMetadata(file);
    return {
      name: file.name,
      size: file.size,
      type: file.type || 'audio/mpeg',
      category: 'audio',
      audioMeta: audioMeta || undefined,
      note: audioMeta
        ? `Duration: ${audioMeta.duration.toFixed(1)}s · ${audioMeta.sampleRate} Hz · ${audioMeta.channels} ch. ${MEDIA_UNSUPPORTED_NOTE}`
        : MEDIA_UNSUPPORTED_NOTE,
    };
  }

  return {
    name: file.name,
    size: file.size,
    type: file.type || 'application/octet-stream',
    category: 'other',
    note: 'File info read locally. Text and PDF files can be summarized in chat.',
  };
}
