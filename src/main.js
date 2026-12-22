import { BeatClock } from '@monquixote/music-viz';
import { SignalEngine, unpackBundle, packBundle, fromAudioBuffer } from '@monquixote/music-viz/signals';
import { PRESETS, getPresetById } from './presets/index.js';
import { autoMapSignals } from './core/autoPatch.js';
import { generateDemoProject } from './core/demoGenerator.js';
import { createStage } from './core/stage.js';
import { exportMp4 } from './core/mp4Exporter.js';
import { createRouteScratch, evaluateRoutes, normalizeRoutes } from './core/routeEvaluator.js';
import { createDropModal } from './ui/dropModal.js';
import { createTransport } from './ui/transport.js';
import { createInspector } from './ui/inspector.js';

const audioEl = document.getElementById('studio-audio');
const canvas = document.getElementById('scene-canvas');
const stageFrame = document.getElementById('stage-frame');
const emptyState = document.getElementById('empty-state');
const projectBadge = document.getElementById('project-badge');
const drawer = document.getElementById('inspector-drawer');
const btnToggleDrawer = document.getElementById('btn-toggle-drawer');
const btnToggleHud = document.getElementById('btn-toggle-hud');

const stage = createStage(canvas, stageFrame);

let worker = null;
let workerReqId = 0;

const appState = {
  bundle: null,
  engine: null,
  beatClock: new BeatClock({ bpm: 120, beatsPerBar: 4, sections: [{ name: 'Intro', startBar: 1 }] }),
  preset: PRESETS[0],
  routes: {},
  routeScratch: createRouteScratch(PRESETS[0]),
  artist: 'Monquixote',
  title: 'DAWproject Studio',
  hudVisible: true,
  loopSection: false,
  duration: 0,
  audioUrl: null,
  audioBlob: null,
  isExporting: false,
  exportAbort: null,
  previewTime: 0,
  lastMeterMs: 0,
  clockAnchorWall: 0,
  clockAnchorAudio: 0,
  lastPlayT: 0,
  wasPlaying: false,
};

function resetAudioClock(sec = 0) {
  appState.wasPlaying = false;
  appState.lastPlayT = Math.max(0, sec || 0);
}

stage.setPreset(appState.preset);
stage.setHudMeta({ artist: appState.artist, title: appState.title, visible: appState.hudVisible });

function getWorker() {
  if (!worker) {
    worker = new Worker(new URL('./worker/extractWorker.js', import.meta.url), { type: 'module' });
  }
  return worker;
}

function runWorkerExtraction(payload, transferables, onProgress) {
  return new Promise((resolve, reject) => {
    const w = getWorker();
    const id = ++workerReqId;
    const onMsg = (ev) => {
      const msg = ev.data;
      if (!msg || msg.id !== id) return;
      if (msg.type === 'progress') {
        onProgress?.(msg.value, msg.label);
      } else if (msg.type === 'done') {
        w.removeEventListener('message', onMsg);
        w.removeEventListener('error', onErr);
        resolve(msg);
      } else if (msg.type === 'error') {
        w.removeEventListener('message', onMsg);
        w.removeEventListener('error', onErr);
        reject(new Error(msg.error));
      }
    };
    const onErr = (err) => {
      w.removeEventListener('message', onMsg);
      w.removeEventListener('error', onErr);
      reject(err);
    };
    w.addEventListener('message', onMsg);
    w.addEventListener('error', onErr);
    w.postMessage({ id, ...payload }, transferables);
  });
}

async function decodeNonWavToMono(file) {
  const arr = await file.arrayBuffer();
  const ac = new (window.AudioContext || window.webkitAudioContext)();
  try {
    const audioBuf = await ac.decodeAudioData(arr);
    const src = fromAudioBuffer(audioBuf);
    return { samples: src.toMonoFloat32(), sampleRate: src.sampleRate };
  } finally {
    await ac.close().catch(() => {});
  }
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function setAudioBlob(blob) {
  if (appState.audioUrl) URL.revokeObjectURL(appState.audioUrl);
  appState.audioBlob = blob;
  appState.audioUrl = URL.createObjectURL(blob);
  audioEl.src = appState.audioUrl;
  audioEl.load();
}

function applyLoadedBundle(bundle, { title, artist, initialPatch = null }) {
  appState.bundle = bundle;
  appState.duration = bundle.duration || 0;
  appState.title = title || appState.title;
  appState.artist = artist || appState.artist;
  appState.previewTime = Math.min(2.5, appState.duration * 0.5);
  resetAudioClock(appState.previewTime);

  const bpm = bundle.project?.bpm || 120;
  const beatsPerBar = bundle.project?.beatsPerBar || 4;
  const sections =
    bundle.markers && bundle.markers.length > 0
      ? bundle.markers.map((m) => ({ name: m.name, startBar: m.barFloat || m.bar }))
      : [{ name: 'Track', startBar: 1 }];

  appState.beatClock = new BeatClock({ bpm, beatsPerBar, sections });
  appState.engine = new SignalEngine(bundle);

  if (initialPatch && initialPatch.presetId) {
    appState.preset = getPresetById(initialPatch.presetId);
    stage.setPreset(appState.preset, initialPatch.theme || null);
  }
  appState.routeScratch = createRouteScratch(appState.preset);
  const auto = autoMapSignals(bundle, appState.preset);
  if (initialPatch) {
    const normalized = normalizeRoutes(initialPatch, appState.preset);
    appState.routes = {};
    for (const inp of appState.preset.inputs) {
      appState.routes[inp.id] = normalized[inp.id]?.length ? normalized[inp.id] : (auto.routes[inp.id] || []);
    }
  } else {
    appState.routes = auto.routes;
  }

  stage.setHudMeta({ artist: appState.artist, title: appState.title, visible: appState.hudVisible });
  projectBadge.textContent = `${appState.title} • ${Math.round(bpm)} BPM • ${bundle.catalog.length} signals`;
  emptyState.hidden = true;

  transport.setProjectMeta({
    nextDuration: appState.duration,
    nextBpm: bpm,
    markers: bundle.markers,
  });

  inspector.renderSceneTab({
    preset: appState.preset,
    theme: stage.getTheme(),
    artist: appState.artist,
    title: appState.title,
    hudVisible: appState.hudVisible,
  });
  inspector.renderPatchbayTab({
    bundle: appState.bundle,
    preset: appState.preset,
    routes: appState.routes,
  });
  inspector.renderSignalsTab(appState.bundle);
}

const transport = createTransport({
  onTogglePlay() {
    if (!appState.audioUrl) return;
    if (audioEl.paused) {
      if (audioEl.currentTime >= appState.duration - 0.05) audioEl.currentTime = 0;
      audioEl.play().catch(() => {});
    } else {
      audioEl.pause();
    }
  },
  onSeek(sec) {
    const clamped = Math.max(0, Math.min(appState.duration || 0, sec));
    if (appState.audioUrl) audioEl.currentTime = clamped;
    appState.previewTime = clamped;
    resetAudioClock(clamped);
  },
  onLoopToggle(enabled) {
    appState.loopSection = enabled;
  },
});

const inspector = createInspector({
  presets: PRESETS,
  onSelectPreset(presetId) {
    const next = getPresetById(presetId);
    appState.preset = next;
    appState.routeScratch = createRouteScratch(next);
    stage.setPreset(next);
    if (appState.bundle) {
      const auto = autoMapSignals(appState.bundle, next);
      appState.routes = auto.routes;
    }
    inspector.renderSceneTab({
      preset: next,
      theme: stage.getTheme(),
      artist: appState.artist,
      title: appState.title,
      hudVisible: appState.hudVisible,
    });
    inspector.renderPatchbayTab({
      bundle: appState.bundle,
      preset: next,
      routes: appState.routes,
    });
    inspector.renderSignalsTab(appState.bundle);
  },
  onThemeChange(partial) {
    stage.setTheme(partial);
  },
  onHudMetaChange(partial) {
    if (partial.title !== undefined) appState.title = partial.title;
    if (partial.artist !== undefined) appState.artist = partial.artist;
    if (partial.visible !== undefined) {
      appState.hudVisible = partial.visible;
      btnToggleHud.setAttribute('aria-pressed', partial.visible ? 'true' : 'false');
    }
    stage.setHudMeta(partial);
  },
  onPatchChange(routes) {
    appState.routes = routes;
  },
  onDownloadPatch() {
    const payload = {
      schemaVersion: 2,
      presetId: appState.preset.id,
      theme: stage.getTheme(),
      routes: appState.routes,
    };
    downloadBlob(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }), 'patch.json');
  },
  async onUploadPatch(file) {
    try {
      const parsed = JSON.parse(await file.text());
      if (parsed.presetId) {
        appState.preset = getPresetById(parsed.presetId);
        appState.routeScratch = createRouteScratch(appState.preset);
        stage.setPreset(appState.preset, parsed.theme || null);
      } else if (parsed.theme) {
        stage.setTheme(parsed.theme);
      }
      appState.routes = normalizeRoutes(parsed, appState.preset);
      inspector.renderSceneTab({
        preset: appState.preset,
        theme: stage.getTheme(),
        artist: appState.artist,
        title: appState.title,
        hudVisible: appState.hudVisible,
      });
      inspector.renderPatchbayTab({
        bundle: appState.bundle,
        preset: appState.preset,
        routes: appState.routes,
      });
    } catch (err) {
      alert(`Failed to load patch.json: ${err?.message || err}`);
    }
  },
  onDownloadBundle() {
    if (!appState.bundle) return;
    const { manifest, binary } = packBundle(appState.bundle);
    downloadBlob(new Blob([JSON.stringify(manifest)], { type: 'application/json' }), 'signals.json');
    setTimeout(() => {
      downloadBlob(new Blob([binary], { type: 'application/octet-stream' }), 'signals.bin');
    }, 250);
  },
  async onExportMp4({ width, height, fps, bitrate, rangeMode }) {
    if (!appState.bundle || !appState.engine) {
      inspector.setExportState({ active: false, pct: 0, label: 'Load a project or demo first.' });
      return;
    }
    if (appState.isExporting) return;

    let startSec = 0;
    let durationSec = appState.duration;
    if (rangeMode === 'section' && appState.bundle.markers?.length) {
      const curT = appState.audioUrl ? audioEl.currentTime : 0;
      const info = appState.beatClock.getTimeInfo(curT);
      const markers = appState.bundle.markers;
      const idx = Math.max(0, Math.min(markers.length - 1, info.sectionIndex));
      startSec = markers[idx].timeSec || 0;
      const endSec = idx + 1 < markers.length ? markers[idx + 1].timeSec : appState.duration;
      durationSec = Math.max(0.5, endSec - startSec);
    }

    const abort = new AbortController();
    appState.isExporting = true;
    appState.exportAbort = abort;
    audioEl.pause();
    inspector.setExportState({ active: true, pct: 0, label: 'Starting export…' });

    try {
      const res = await exportMp4({
        stage,
        engine: appState.engine,
        beatClock: appState.beatClock,
        preset: appState.preset,
        routes: appState.routes,
        audioBlob: appState.audioBlob,
        duration: appState.duration,
        width,
        height,
        fps,
        bitrate,
        startSec,
        durationSec,
        signal: abort.signal,
        onProgress: ({ frame, totalFrames, label }) => {
          const pct = totalFrames > 0 ? (frame / totalFrames) * 100 : 0;
          inspector.setExportState({ active: true, pct, label });
        },
      });
      const slug = (appState.title || 'dawproject-video').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      const filename = `${slug}-${res.height}p${res.fps}.mp4`;
      downloadBlob(res.blob, filename);
      const mb = (res.blob.size / (1024 * 1024)).toFixed(1);
      const audioNote = res.hasAudio ? 'with AAC audio' : 'video only';
      inspector.setExportState({ active: false, pct: 100, label: `Saved ${filename} (${mb} MB, ${audioNote})` });
    } catch (err) {
      if (err?.name === 'AbortError') {
        inspector.setExportState({ active: false, pct: 0, label: 'Export cancelled.' });
      } else {
        inspector.setExportState({ active: false, pct: 0, label: `Error: ${err?.message || err}` });
      }
    } finally {
      appState.isExporting = false;
      appState.exportAbort = null;
    }
  },
  onCancelExport() {
    appState.exportAbort?.abort();
  },
});

// Initial Scene tab render
inspector.renderSceneTab({
  preset: appState.preset,
  theme: stage.getTheme(),
  artist: appState.artist,
  title: appState.title,
  hudVisible: appState.hudVisible,
});
inspector.renderPatchbayTab({ bundle: null, preset: appState.preset, routes: {} });
inspector.renderSignalsTab(null);

async function handleLoadDemo({ onProgress } = {}) {
  onProgress?.(5, 'Synthesizing demo track…');
  const demo = generateDemoProject();
  const dawBuf = demo.dawprojectBytes.buffer.slice(0);
  const masterBuf = demo.masterWavBytes.buffer.slice(0);
  const vocalBuf = demo.vocalWavBytes.buffer.slice(0);

  const res = await runWorkerExtraction(
    {
      dawprojectBuffer: dawBuf,
      masterWavBuffer: masterBuf,
      extraStems: { vocals: vocalBuf },
      includeWaves: true,
    },
    [dawBuf, masterBuf, vocalBuf],
    onProgress
  );

  setAudioBlob(new Blob([demo.masterWavBytes], { type: 'audio/wav' }));
  const bundle = unpackBundle(res.manifest, res.binary, res.analysis);
  applyLoadedBundle(bundle, { title: demo.title, artist: demo.artist });
  // Jump right to Drop preview so the first paused frame looks awesome!
  audioEl.currentTime = 7.5;
  appState.previewTime = 7.5;
  resetAudioClock(7.5);
}

const dropModal = createDropModal({
  async onExtractFiles({ dawFile, masterFile, stemFiles, patchFile, includeWaves, onProgress }) {
    const transferables = [];
    const dawBuf = dawFile ? await dawFile.arrayBuffer() : null;
    if (dawBuf) transferables.push(dawBuf);

    let masterWavBuffer = null;
    let masterPcm = null;
    if (masterFile) {
      if (masterFile.name.toLowerCase().endsWith('.wav')) {
        masterWavBuffer = await masterFile.arrayBuffer();
        transferables.push(masterWavBuffer);
      } else {
        onProgress?.(10, `Decoding ${masterFile.name}…`);
        masterPcm = await decodeNonWavToMono(masterFile);
        transferables.push(masterPcm.samples.buffer);
      }
      setAudioBlob(masterFile);
    }

    const extraStems = {};
    for (const f of stemFiles || []) {
      const stemName = f.name.replace(/\.[^.]+$/, '').toLowerCase().replace(/[^a-z0-9]+/g, '_');
      if (f.name.toLowerCase().endsWith('.wav')) {
        const b = await f.arrayBuffer();
        extraStems[stemName] = b;
        transferables.push(b);
      } else {
        const pcm = await decodeNonWavToMono(f);
        extraStems[stemName] = pcm;
        transferables.push(pcm.samples.buffer);
      }
    }

    let initialPatch = null;
    if (patchFile) {
      initialPatch = JSON.parse(await patchFile.text());
    }

    const res = await runWorkerExtraction(
      { dawprojectBuffer: dawBuf, masterWavBuffer, masterPcm, extraStems, includeWaves },
      transferables,
      onProgress
    );
    const bundle = unpackBundle(res.manifest, res.binary, res.analysis);
    const cleanTitle = masterFile
      ? masterFile.name.replace(/\.[^.]+$/, '')
      : dawFile
        ? dawFile.name.replace(/\.[^.]+$/, '')
        : 'Untitled';
    applyLoadedBundle(bundle, { title: cleanTitle, artist: appState.artist, initialPatch });
  },
  onLoadDemo: handleLoadDemo,
});

// Wire topbar & empty-state actions
document.getElementById('btn-open-load').addEventListener('click', () => dropModal.open());
document.getElementById('btn-empty-load').addEventListener('click', () => dropModal.open());
document.getElementById('btn-demo-quick').addEventListener('click', () => handleLoadDemo());
document.getElementById('btn-empty-demo').addEventListener('click', () => handleLoadDemo());

btnToggleDrawer.addEventListener('click', () => {
  const collapsed = drawer.classList.toggle('is-collapsed');
  btnToggleDrawer.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
});

btnToggleHud.addEventListener('click', () => {
  appState.hudVisible = !appState.hudVisible;
  btnToggleHud.setAttribute('aria-pressed', appState.hudVisible ? 'true' : 'false');
  stage.setHudMeta({ visible: appState.hudVisible });
});

// Keyboard shortcuts
window.addEventListener('keydown', (e) => {
  const tag = e.target?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
  if (e.code === 'Space') {
    e.preventDefault();
    if (!appState.audioUrl) return;
    if (audioEl.paused) audioEl.play().catch(() => {});
    else audioEl.pause();
  } else if (e.key === 'h' || e.key === 'H') {
    document.body.classList.toggle('ui-hidden');
  } else if (e.key === 'f' || e.key === 'F') {
    if (!document.fullscreenElement) stageFrame.requestFullscreen?.().catch(() => {});
    else document.exitFullscreen?.().catch(() => {});
  } else if (e.key === 'ArrowRight') {
    const step = appState.beatClock.barSec;
    const next = Math.min(appState.duration, (audioEl.currentTime || 0) + step);
    audioEl.currentTime = next;
    appState.previewTime = next;
    resetAudioClock(next);
  } else if (e.key === 'ArrowLeft') {
    const step = appState.beatClock.barSec;
    const next = Math.max(0, (audioEl.currentTime || 0) - step);
    audioEl.currentTime = next;
    appState.previewTime = next;
    resetAudioClock(next);
  }
});

// Main 60fps deterministic render loop
const emptyObj = {};

function tick(now) {
  requestAnimationFrame(tick);
  if (appState.isExporting) return;

  const hasAudio = Boolean(appState.audioUrl);
  let t;
  if (hasAudio && !audioEl.paused) {
    // Wall-clock PLL synced to audioEl.currentTime (eliminates stepped ~20-40Hz currentTime judder!)
    const actual = audioEl.currentTime;
    if (!appState.wasPlaying) {
      appState.clockAnchorWall = now;
      appState.clockAnchorAudio = actual;
      appState.lastPlayT = actual;
      appState.wasPlaying = true;
      t = actual;
    } else {
      const predicted = appState.clockAnchorAudio + (now - appState.clockAnchorWall) / 1000;
      const drift = actual - predicted;
      if (Math.abs(drift) > 0.12) {
        appState.clockAnchorWall = now;
        appState.clockAnchorAudio = actual;
        t = actual;
      } else {
        appState.clockAnchorAudio += drift * 0.06;
        t = Math.max(appState.lastPlayT, appState.clockAnchorAudio + (now - appState.clockAnchorWall) / 1000);
      }
      t = Math.max(0, Math.min(appState.duration || Infinity, t));
      appState.lastPlayT = t;
    }
  } else {
    appState.wasPlaying = false;
    t = hasAudio ? audioEl.currentTime : now * 0.001;
  }

  // Section loop support
  if (appState.loopSection && hasAudio && !audioEl.paused && appState.bundle?.markers?.length) {
    const markers = appState.bundle.markers;
    const info = appState.beatClock.getTimeInfo(t);
    const idx = Math.max(0, Math.min(markers.length - 1, info.sectionIndex));
    const startSec = markers[idx].timeSec;
    const endSec = idx + 1 < markers.length ? markers[idx + 1].timeSec : appState.duration;
    if (t >= endSec - 0.03) {
      audioEl.currentTime = startSec;
      t = startSec;
      resetAudioClock(startSec);
    }
  }

  const timeInfo = appState.beatClock.getTimeInfo(t);
  let values = emptyObj;
  let smooth = emptyObj;
  let notes = emptyObj;
  let wave = emptyObj;
  let master = null;
  let evaluated = null;

  if (appState.engine) {
    master = appState.engine.getMaster(t);
    evaluated = evaluateRoutes(appState.engine, appState.preset, appState.routes, t, appState.routeScratch, {
      timeInfo,
      master,
    });
    values = evaluated.values;
    smooth = evaluated.smooth || emptyObj;
    notes = evaluated.notes;
    wave = evaluated.waves;
  }

  stage.renderFrame(t, { engine: appState.engine, values, smooth, notes, wave, master, timeInfo }, appState.duration);
  transport.update({ t: hasAudio ? t : 0, playing: hasAudio && !audioEl.paused, timeInfo });

  if (appState.engine && now - appState.lastMeterMs > 48) {
    appState.lastMeterMs = now;
    inspector.updateMeters(t, appState.engine, evaluated);
  }
}

requestAnimationFrame(tick);
