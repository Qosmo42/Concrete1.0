// Network reviewer — local craft + live insights when a connector actually answers.
// Never invents views, comments, customers, or sentiment.

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { existsSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';

const execFileAsync = promisify(execFile);
const ROOF_HOOK = /\b(tpo|epdm|metal|drain|seam|roof|membrane|flashing|ponding|hail|inspection)\b/i;

export const CONNECTOR_KINDS = ['openai_compatible', 'image', 'webhook', 'http', 'insights'];

export function isHttpUrl(raw) {
  try {
    const u = new URL(String(raw || '').trim());
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

export function isLocalUrl(raw) {
  try {
    const h = new URL(String(raw || '').trim()).hostname.toLowerCase();
    return h === 'localhost' || h === '127.0.0.1' || h === '0.0.0.0' || h === 'host.docker.internal' || h.endsWith('.local');
  } catch {
    return false;
  }
}

export function normalizeConnector(body = {}, existing = {}) {
  const kind = CONNECTOR_KINDS.includes(body.kind) ? body.kind : (existing.kind || 'openai_compatible');
  const url = String(body.url ?? existing.url ?? '').trim();
  const auth = ['none', 'bearer', 'header'].includes(body.auth) ? body.auth : (existing.auth || (body.key || existing.key ? 'bearer' : 'none'));
  const method = String(body.method || existing.method || (kind === 'http' || kind === 'insights' ? 'GET' : 'POST')).toUpperCase() === 'GET' ? 'GET' : 'POST';
  const key = body.key !== undefined ? String(body.key || '').trim() : String(existing.key || '');
  const headerName = String(body.headerName || existing.headerName || (auth === 'header' ? 'X-API-Key' : '')).trim();
  return {
    id: String(body.id || existing.id || '').trim(),
    name: String(body.name || existing.name || 'Custom connector').trim().slice(0, 80),
    kind,
    url,
    auth,
    method,
    key,
    headerName,
    model: String(body.model ?? existing.model ?? '').trim().slice(0, 80),
    note: String(body.note ?? existing.note ?? '').trim().slice(0, 240),
    local: isLocalUrl(url),
  };
}

export function connectorConnected(row) {
  if (!row?.url || !isHttpUrl(row.url)) return false;
  if (row.auth === 'none') return true;
  return !!(row.key && String(row.key).trim());
}

export function connectorHeaders(row) {
  const h = { Accept: 'application/json' };
  if (row.auth === 'bearer' && row.key) h.Authorization = `Bearer ${row.key}`;
  if (row.auth === 'header' && row.key) h[row.headerName || 'X-API-Key'] = row.key;
  return h;
}

export function scorePresentation(piece = {}) {
  const issues = [];
  let score = 40;
  const caption = String(piece.caption || '').trim();
  const voice = String(piece.voiceover || '').trim();
  const dur = Number(piece.durationSec) || 0;
  const hasVideo = !!piece.hasVideo;
  const hasThumb = !!piece.hasThumb;
  const darkOpen = !!piece.darkOpen;
  const licenseOn = /104\.018326|#104|il\s*#?\s*104/i.test(caption + ' ' + voice);

  if (hasThumb) score += 12; else issues.push('no_thumbnail');
  if (hasVideo) score += 8;
  if (dur > 0 && dur < 4) { score -= 14; issues.push('too_short'); }
  else if (dur >= 8 && dur <= 45) score += 10;
  else if (dur > 90) { score -= 6; issues.push('too_long'); }
  if (darkOpen) { score -= 18; issues.push('dark_open'); }
  else if (hasVideo) score += 12;
  if (ROOF_HOOK.test(caption.slice(0, 140)) || ROOF_HOOK.test(voice.slice(0, 140))) score += 10;
  else issues.push('weak_hook');
  if (licenseOn) score += 6; else issues.push('no_license');
  if (hasVideo && !voice) issues.push('no_voiceover');
  else if (voice) score += 8;
  if (piece.startStill && piece.hasThumb && piece.startStillBytes && piece.thumbBytes) {
    const ratio = piece.startStillBytes / Math.max(1, piece.thumbBytes);
    if (ratio < 0.35) { score -= 8; issues.push('flat_open'); }
  }
  score = Math.max(8, Math.min(98, Math.round(score)));
  return { score, issues, watchRisk: score < 55 || issues.includes('dark_open') || issues.includes('no_thumbnail') };
}

export function pickLowViewed(pieces = []) {
  const withViews = pieces.filter((p) => Number.isFinite(p.views) && p.views >= 0);
  if (withViews.length < 2) return { known: withViews.length, low: [], note: withViews.length ? 'Not enough posted pieces with real view counts to rank.' : 'Views are unknown until an insights connector answers.' };
  const sorted = [...withViews].sort((a, b) => a.views - b.views);
  const median = sorted[Math.floor(sorted.length / 2)].views;
  const floor = Math.max(20, median * 0.35);
  const low = withViews.filter((p) => p.views < floor).map((p) => p.assetId);
  return { known: withViews.length, median, floor, low, note: low.length ? `${low.length} piece(s) sit below ${Math.round(floor)} views.` : 'No piece is a clear under-performer on the counts we have.' };
}

export function parseInsightsPayload(raw) {
  if (!raw) return [];
  const body = Array.isArray(raw) ? raw : (raw.posts || raw.items || raw.data || raw.videos || []);
  if (!Array.isArray(body)) return [];
  return body.map((p) => ({
    assetId: String(p.assetId || p.studioId || '').trim(),
    videoId: String(p.videoId || p.id || p.mediaId || '').trim(),
    channel: String(p.channel || p.platform || '').toLowerCase(),
    views: numOrNull(p.views ?? p.viewCount ?? p.impressions),
    likes: numOrNull(p.likes ?? p.likeCount),
    commentsCount: numOrNull(p.commentsCount ?? p.commentCount ?? (Array.isArray(p.comments) ? p.comments.length : null)),
    comments: Array.isArray(p.comments) ? p.comments.map((c) => String(c.text || c.message || c).slice(0, 400)).filter(Boolean) : [],
    permalink: String(p.permalink || p.url || '').trim(),
    title: String(p.title || p.caption || '').slice(0, 180),
    source: 'connector',
  }));
}

function numOrNull(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function fileIdOf(url) {
  const m = String(url || '').match(/\/_blob\/(FILE_[A-Z0-9]+)/);
  return m ? m[1] : '';
}

function ffprobeBin(ffmpegBin) {
  if (!ffmpegBin) return '';
  if (ffmpegBin === 'ffmpeg') return 'ffprobe';
  return ffmpegBin.replace(/ffmpeg(\.exe)?$/i, 'ffprobe$1');
}

async function runFf(bin, args, timeout = 18000) {
  try {
    return await execFileAsync(bin, args, { timeout, windowsHide: true, encoding: 'utf8', maxBuffer: 2_000_000 });
  } catch (e) {
    return { stdout: e.stdout || '', stderr: e.stderr || e.message || '', error: e };
  }
}

async function probeMedia(ffmpegBin, filePath) {
  const probe = ffprobeBin(ffmpegBin);
  if (!probe || !existsSync(filePath)) return { durationSec: 0, width: 0, height: 0 };
  const out = await runFf(probe, ['-v', 'error', '-show_format', '-show_streams', '-of', 'json', filePath], 12000);
  try {
    const j = JSON.parse(out.stdout || '{}');
    const v = (j.streams || []).find((s) => s.codec_type === 'video') || {};
    return {
      durationSec: Number(j.format?.duration || v.duration || 0) || 0,
      width: Number(v.width) || 0,
      height: Number(v.height) || 0,
    };
  } catch {
    return { durationSec: 0, width: 0, height: 0 };
  }
}

async function extractJpeg(ffmpegBin, src, dest, ss) {
  const r = await runFf(ffmpegBin, ['-y', '-ss', String(ss), '-i', src, '-frames:v', '1', '-q:v', '4', dest], 16000);
  return !r.error && existsSync(dest);
}

async function detectDarkOpen(ffmpegBin, src) {
  const r = await runFf(ffmpegBin, [
    '-hide_banner', '-ss', '0', '-t', '1.6', '-i', src,
    '-vf', 'blackdetect=d=0.2:pix_th=0.14',
    '-f', 'null', '-',
  ], 16000);
  const text = String(r.stderr || '') + String(r.stdout || '');
  return /black_start/i.test(text);
}

function captionOf(asset) {
  const sec = (k) => (asset.sections || []).find((s) => s.key === k)?.value || '';
  return sec('caption_instagram') || sec('caption_tiktok') || sec('caption_youtube') || asset.memorable || asset.title || '';
}

function voiceOf(asset) {
  return asset.promptSpec?.voiceover || asset.promptSpec?.voice || '';
}

function matchInsight(row, insights) {
  return insights.find((i) =>
    (row.assetId && i.assetId === row.assetId)
    || (row.videoId && i.videoId && i.videoId === row.videoId)
    || (row.permalink && i.permalink && i.permalink === row.permalink)
  ) || null;
}

export async function fetchConnectorInsights(connectors = []) {
  const rows = [];
  const errors = [];
  for (const c of connectors.filter((x) => x.kind === 'insights' && connectorConnected(x))) {
    try {
      const r = await fetch(c.url, {
        method: c.method || 'GET',
        headers: { ...connectorHeaders(c), 'Content-Type': 'application/json' },
        ...(c.method === 'POST' ? { body: JSON.stringify({ event: 'supreme_roofing.insights', at: new Date().toISOString() }) } : {}),
        signal: AbortSignal.timeout(12000),
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) { errors.push(`${c.name}: HTTP ${r.status}`); continue; }
      rows.push(...parseInsightsPayload(data).map((p) => ({ ...p, source: c.name, local: !!c.local })));
    } catch (e) {
      errors.push(`${c.name}: ${e.message || e}`);
    }
  }
  return { rows, errors };
}

export async function fetchYoutubeStats(apiKey, ids = []) {
  const clean = [...new Set(ids.map((x) => String(x || '').trim()).filter((id) => /^[\w-]{6,}$/.test(id)))];
  if (!apiKey || !clean.length) return [];
  try {
    const url = `https://www.googleapis.com/youtube/v3/videos?part=statistics,snippet&id=${encodeURIComponent(clean.join(','))}&key=${encodeURIComponent(apiKey)}`;
    const r = await fetch(url, { signal: AbortSignal.timeout(12000) });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) return [];
    return (data.items || []).map((it) => ({
      videoId: it.id,
      channel: 'youtube',
      views: numOrNull(it.statistics?.viewCount),
      likes: numOrNull(it.statistics?.likeCount),
      commentsCount: numOrNull(it.statistics?.commentCount),
      comments: [],
      title: it.snippet?.title || '',
      source: 'youtube',
    }));
  } catch {
    return [];
  }
}

export async function fetchInstagramStats(token, igUserId) {
  if (!token || !igUserId) return { rows: [], error: '' };
  try {
    const url = `https://graph.facebook.com/v21.0/${encodeURIComponent(igUserId)}/media?fields=id,caption,media_type,permalink,like_count,comments_count,timestamp,insights.metric(views,reach)&limit=12&access_token=${encodeURIComponent(token)}`;
    const r = await fetch(url, { signal: AbortSignal.timeout(12000) });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) return { rows: [], error: data.error?.message || `Instagram HTTP ${r.status}` };
    const rows = (data.data || []).map((it) => {
      const metrics = Object.fromEntries((it.insights?.data || []).map((m) => [m.name, Number(m.values?.[0]?.value)]));
      return {
        videoId: it.id,
        channel: 'instagram',
        views: numOrNull(metrics.views ?? metrics.reach),
        likes: numOrNull(it.like_count),
        commentsCount: numOrNull(it.comments_count),
        comments: [],
        permalink: it.permalink || '',
        title: String(it.caption || '').slice(0, 180),
        source: 'instagram',
      };
    });
    return { rows, error: '' };
  } catch (e) {
    return { rows: [], error: e.message || 'Instagram insights failed' };
  }
}

export async function inspectLocalMedia({ ffmpegBin, filesDir, files, tmpDir, asset, saveJpeg }) {
  const videoUrl = asset.videoUrl || '';
  const image = (asset.images || []).find((i) => i.kind === 'image' && i.status === 'final') || (asset.images || []).find((i) => i.kind === 'image');
  const thumbId = image?.id || fileIdOf(asset.imageUrl);
  const videoId = fileIdOf(videoUrl);
  const videoMeta = videoId ? files?.[videoId] : null;
  const thumbMeta = thumbId ? files?.[thumbId] : null;
  const videoPath = videoMeta ? join(filesDir, videoMeta.filename) : '';
  const out = {
    hasVideo: !!(videoPath && existsSync(videoPath)),
    hasThumb: !!(thumbMeta && existsSync(join(filesDir, thumbMeta.filename))),
    thumbUrl: thumbId ? '/_blob/' + thumbId : '',
    durationSec: 0,
    width: 0,
    height: 0,
    darkOpen: false,
    startUrl: '',
    beatUrl: '',
    startStillBytes: 0,
    thumbBytes: thumbMeta?.sizeBytes || 0,
  };
  if (!out.hasVideo || !ffmpegBin) return out;
  const probe = await probeMedia(ffmpegBin, videoPath);
  out.durationSec = probe.durationSec;
  out.width = probe.width;
  out.height = probe.height;
  out.darkOpen = await detectDarkOpen(ffmpegBin, videoPath);
  const startTmp = join(tmpDir, `start-${asset.id}.jpg`);
  const beatTmp = join(tmpDir, `beat-${asset.id}.jpg`);
  const ssBeat = Math.min(0.85, Math.max(0.25, (out.durationSec || 1) * 0.08));
  if (await extractJpeg(ffmpegBin, videoPath, startTmp, 0.04)) {
    const saved = saveJpeg(startTmp, `${asset.id}-open.jpg`);
    out.startUrl = saved.url;
    out.startStillBytes = saved.sizeBytes;
    out.startStill = true;
  }
  if (await extractJpeg(ffmpegBin, videoPath, beatTmp, ssBeat)) {
    const saved = saveJpeg(beatTmp, `${asset.id}-beat.jpg`);
    out.beatUrl = saved.url;
  }
  try { if (existsSync(startTmp)) unlinkSync(startTmp); } catch { /* */ }
  try { if (existsSync(beatTmp)) unlinkSync(beatTmp); } catch { /* */ }
  return out;
}

function idsFromReceipt(rec = {}) {
  const bag = [];
  const walk = (v) => {
    if (!v) return;
    if (typeof v === 'string') {
      const yt = v.match(/(?:youtu\.be\/|v=)([\w-]{8,})/);
      if (yt) bag.push(yt[1]);
      return;
    }
    if (Array.isArray(v)) { v.forEach(walk); return; }
    if (typeof v === 'object') {
      for (const k of ['videoId', 'youtubeId', 'mediaId', 'id', 'permalink', 'url']) walk(v[k]);
    }
  };
  walk(rec.results);
  walk(rec.payloadPreview);
  walk(rec.note);
  return [...new Set(bag)];
}

export async function runNetworkReview(ctx) {
  const {
    docs = {}, files = {}, filesDir, tmpDir, ffmpegBin,
    saveJpeg, customConnectors = [], youtubeKey = '', metaToken = '', igUserId = '',
    askJson,
  } = ctx;
  const receipts = Object.entries(docs)
    .filter(([k, v]) => k.startsWith('distribution/') && v && v.delivered !== false)
    .map(([k, v]) => ({ id: k.slice('distribution/'.length), ...v }))
    .sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')));
  const postedIds = [...new Set(receipts.map((r) => r.assetId).filter(Boolean))];
  const queue = docs['config/postingQueue'] || {};
  const queuedPosted = (queue.items || []).filter((x) => x.status === 'posted').map((x) => x.assetId);
  const ids = [...new Set([...postedIds, ...queuedPosted])];

  const { rows: connectorRows, errors: connectorErrors } = await fetchConnectorInsights(customConnectors);
  const ytIds = receipts.flatMap(idsFromReceipt);
  const ytRows = await fetchYoutubeStats(youtubeKey, ytIds);
  const ig = await fetchInstagramStats(metaToken, igUserId);
  const insights = [...connectorRows, ...ytRows, ...ig.rows];
  const insightErrors = [...connectorErrors, ig.error].filter(Boolean);

  const pieces = [];
  for (const assetId of ids) {
    const asset = docs[`assets/${assetId}`];
    if (!asset) continue;
    const rec = receipts.find((r) => r.assetId === assetId) || {};
    const local = await inspectLocalMedia({ ffmpegBin, filesDir, files, tmpDir, asset: { ...asset, id: assetId }, saveJpeg });
    const hit = matchInsight({ assetId, videoId: idsFromReceipt(rec)[0], permalink: rec.permalink }, insights)
      || insights.find((i) => i.title && asset.title && i.title.toLowerCase().includes(String(asset.title).slice(0, 18).toLowerCase()));
    const craft = scorePresentation({
      caption: captionOf(asset),
      voiceover: voiceOf(asset),
      durationSec: local.durationSec,
      hasVideo: local.hasVideo,
      hasThumb: local.hasThumb,
      darkOpen: local.darkOpen,
      startStill: local.startStill,
      startStillBytes: local.startStillBytes,
      thumbBytes: local.thumbBytes,
    });
    pieces.push({
      assetId,
      title: asset.title || assetId,
      channel: rec.channel || asset.channel || 'instagram',
      postedAt: rec.at || '',
      receiptId: rec.id || '',
      caption: captionOf(asset).slice(0, 280),
      ...local,
      ...craft,
      views: hit?.views ?? null,
      likes: hit?.likes ?? null,
      commentsCount: hit?.commentsCount ?? null,
      comments: hit?.comments || [],
      insightSource: hit?.source || '',
      viewsKnown: Number.isFinite(hit?.views),
    });
  }

  const ranked = pickLowViewed(pieces);
  const comments = pieces.flatMap((p) => (p.comments || []).map((text) => ({ assetId: p.assetId, text })));
  let sentiment = {
    overall: 'unavailable',
    n: comments.length,
    notes: comments.length ? '' : 'No comments were fetched. Sentiment is not guessed.',
    byPiece: [],
  };
  if (comments.length && typeof askJson === 'function') {
    try {
      const data = await askJson(
        'You review social comments for Supreme Roofing LLC (Palatine IL, license 104.018326). Return JSON {"overall":"positive|mixed|negative|unclear","notes":"one sentence","byPiece":[{"assetId":"","lean":"positive|mixed|negative|unclear","why":""}]}. Do not invent jobs, reviews, or revenue. Only use the comments given.\n\n'
        + JSON.stringify(comments.slice(0, 40)),
      );
      if (data && typeof data === 'object') {
        sentiment = {
          overall: String(data.overall || 'unclear'),
          n: comments.length,
          notes: String(data.notes || '').slice(0, 400),
          byPiece: Array.isArray(data.byPiece) ? data.byPiece.slice(0, 12) : [],
        };
      }
    } catch {
      sentiment.notes = 'Comments exist but the copy engine could not classify them.';
    }
  }

  const thumbs = pieces
    .filter((p) => p.issues.includes('no_thumbnail') || p.issues.includes('dark_open') || p.issues.includes('flat_open'))
    .map((p) => ({ assetId: p.assetId, title: p.title, issues: p.issues, startUrl: p.startUrl, thumbUrl: p.thumbUrl, score: p.score }));

  const report = {
    id: 'REV-' + Date.now().toString(36).toUpperCase(),
    at: new Date().toISOString(),
    timezone: 'America/Chicago',
    honest: {
      views: ranked.known > 0 ? 'live_or_connector' : 'unknown',
      sentiment: sentiment.overall === 'unavailable' ? 'unknown' : 'from_comments',
      craft: 'local_media',
    },
    summary: {
      pieces: pieces.length,
      viewsKnown: ranked.known,
      lowViewed: ranked.low.length,
      watchRisk: pieces.filter((p) => p.watchRisk).length,
      darkOpens: pieces.filter((p) => p.darkOpen).length,
      missingThumbs: pieces.filter((p) => !p.hasThumb).length,
      sentiment: sentiment.overall,
    },
    ranked,
    sentiment,
    thumbs,
    pieces,
    insightErrors,
    connectorsUsed: customConnectors.filter((c) => c.kind === 'insights' && connectorConnected(c)).map((c) => c.name),
    ffmpeg: !!ffmpegBin,
    note: pieces.length
      ? (ranked.known ? ranked.note : 'Craft is scored from the files on this machine. Views wait on an insights connector, YouTube key, or Instagram token.')
      : 'Nothing posted yet. Approve, queue, and Turn on — then this mind has something to review.',
  };
  return report;
}

export function memoryLinesFromReview(report) {
  const lines = [];
  for (const p of report.thumbs || []) {
    lines.push({
      kind: 'network',
      assetId: p.assetId,
      text: `Network reviewer: ${p.title} — ${p.issues.join(', ')} (craft ${p.score}).`,
    });
  }
  for (const id of report.ranked?.low || []) {
    const p = (report.pieces || []).find((x) => x.assetId === id);
    if (!p) continue;
    lines.push({
      kind: 'network',
      assetId: id,
      text: `Low views on ${p.channel}: ${p.title} · ${p.views} views. Check the open frame and thumbnail.`,
    });
  }
  return lines.slice(0, 8);
}

const FIELD_MAX = { voice: 620, headline: 110, cta: 52, kicker: 40 };

export const ISSUE_RECUT = {
  dark_open: {
    field: 'lighting',
    fieldText: 'First frame must be readable on a phone: lift exposure, no black or near-black open. Cool Palatine morning light on the membrane.',
    brief: 'The video opens too dark. Start on a lit roof detail, not a black frame.',
  },
  no_thumbnail: {
    field: 'composition',
    fieldText: 'Cover still must read at thumbnail size: one large roof detail, high contrast, subject fills the lower two-thirds.',
    brief: 'There is no usable thumbnail. Compose a still that names the roof at a glance.',
  },
  weak_hook: {
    field: 'voice',
    fieldText: 'First spoken line names the roof action (TPO drain, seam, flashing). No greeting. Hook in under two seconds.',
    extraField: 'headline',
    extraText: 'Name the roof detail in the first words.',
    brief: 'The hook is weak. Open by naming the roof detail, not a greeting.',
  },
  no_license: {
    field: 'voice',
    fieldText: 'Closer speaks IL #104.018326 once. Do not invent warranties, ratings, or job counts.',
    brief: 'License is missing from the spoken closer. Add IL #104.018326. Invent nothing else.',
  },
  too_short: {
    field: 'voice',
    fieldText: 'Hold the roof detail 12 to 20 seconds. One action, then the inspection ask.',
    brief: 'The piece is too short to read. Hold the detail longer.',
  },
  too_long: {
    field: 'voice',
    fieldText: 'One action only. Cut under 45 seconds. End on the free inspection ask.',
    brief: 'The piece runs long. Cut to one roof action.',
  },
  no_voiceover: {
    field: 'voice',
    fieldText: 'Spoken hook over the open frame: name the roof detail, then the free inspection.',
    brief: 'There is no voiceover. Write a spoken hook for the open.',
  },
  flat_open: {
    field: 'camera',
    fieldText: 'The first moving beat must differ from the cover still: push into the drain, seam or flashing. Do not hold a frozen poster.',
    brief: 'The open matches the thumb too closely. Move into the detail on beat one.',
  },
};

export function recutPlan(piece = {}, opts = {}) {
  const issues = [...new Set((Array.isArray(piece.issues) ? piece.issues : []).map(String).filter(Boolean))];
  const lowViewed = !!opts.lowViewed;
  const fieldBits = {};
  const briefs = [];
  const add = (key, text) => {
    if (!key || !text) return;
    (fieldBits[key] ||= []);
    if (!fieldBits[key].includes(text)) fieldBits[key].push(text);
  };
  for (const issue of issues) {
    const row = ISSUE_RECUT[issue];
    if (!row) continue;
    briefs.push(row.brief);
    add(row.field, row.fieldText);
    if (row.extraField) add(row.extraField, row.extraText);
  }
  if (lowViewed) {
    briefs.push('This post sits below the others we can actually count. Open on the roof action in the first second. Do not write a view count in the copy.');
    add('composition', 'First second must show the roof action large enough to read on a silent phone.');
  }
  const fields = {};
  for (const [k, lines] of Object.entries(fieldBits)) {
    fields[k] = lines.join(' ').slice(0, FIELD_MAX[k] || 1200);
  }
  return {
    issues,
    lowViewed,
    fields,
    brief: briefs.join(' '),
    note: briefs.length ? `Recut: ${(issues.length ? issues : ['low_views']).join(', ')}.` : 'No craft issues to recut.',
    canRecut: briefs.length > 0,
  };
}

export function mergeRecutFields(spec = {}, plan = {}) {
  const next = { ...(spec || {}) };
  for (const [k, v] of Object.entries(plan.fields || {})) {
    const recut = String(v || '').trim();
    if (!recut) continue;
    const max = FIELD_MAX[k] || 1200;
    const prev = String(next[k] || '').trim();
    if (!prev) next[k] = recut.slice(0, max);
    else if (prev.includes(recut.slice(0, Math.min(40, recut.length)))) next[k] = prev.slice(0, max);
    else next[k] = `${prev}\nRecut: ${recut}`.slice(0, max);
  }
  return next;
}

export function mergeRecutBrief(prev, plan) {
  const block = `RECUT FROM REVIEWER\n${String(plan?.brief || '').trim()}`.trim();
  if (!plan?.canRecut || block === 'RECUT FROM REVIEWER') return String(prev || '').trim();
  const base = String(prev || '').replace(/\n*RECUT FROM REVIEWER[\s\S]*$/i, '').trim();
  return (base ? `${base}\n\n${block}` : block).slice(0, 4000);
}
