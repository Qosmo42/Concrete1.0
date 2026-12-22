/**
 * Locked-16:9 Three.js stage host with ACESFilmicToneMapping, half-res UnrealBloomPass,
 * zero-leak preset swapping, and a clean HUD overlay card.
 */

import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { formatTime } from '@monquixote/music-viz';

export function createStage(canvas, frameEl) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
  });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  renderer.shadowMap.enabled = false;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.0));

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#070b18');

  const camera = new THREE.PerspectiveCamera(52, 16 / 9, 0.2, 1200);
  camera.position.set(0, 4, 14);

  const composer = new EffectComposer(renderer);
  const renderPass = new RenderPass(scene, camera);
  const bloomPass = new UnrealBloomPass(new THREE.Vector2(640, 360), 0.42, 0.5, 0.88);
  const outputPass = new OutputPass();
  composer.addPass(renderPass);
  composer.addPass(bloomPass);
  composer.addPass(outputPass);

  let activePreset = null;
  let activeInstance = null;
  let isExporting = false;
  let hudMeta = { artist: 'Monquixote', title: 'DAWproject Studio', visible: true };
  let theme = {
    accent: '#00f5ff',
    accent2: '#ff2a5f',
    bg: '#070b18',
    bloomStrength: 0.42,
    cameraEnergy: 1.0,
  };

  // HUD elements
  const hudEl = document.getElementById('hud-overlay');
  const hudArtist = document.getElementById('hud-artist');
  const hudTitle = document.getElementById('hud-title');
  const hudBarSection = document.getElementById('hud-bar-section');
  const hudProgress = document.getElementById('hud-progress-fill');
  const hudTime = document.getElementById('hud-time');
  const eqCanvas = document.getElementById('hud-eq-canvas');
  const eqCtx = eqCanvas ? eqCanvas.getContext('2d') : null;

  function resize() {
    if (isExporting) return;
    const rect = frameEl.getBoundingClientRect();
    const w = Math.max(320, Math.floor(rect.width));
    const h = Math.max(180, Math.floor(rect.height));
    const pr = Math.min(window.devicePixelRatio || 1, 1.0);
    renderer.setPixelRatio(pr);
    renderer.setSize(w, h, false);
    composer.setSize(w, h);
    bloomPass.resolution.set(Math.floor(w * 0.5), Math.floor(h * 0.5));
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  function setExportSize(width, height) {
    isExporting = true;
    renderer.setPixelRatio(1);
    renderer.setSize(width, height, false);
    composer.setSize(width, height);
    bloomPass.resolution.set(Math.floor(width * 0.5), Math.floor(height * 0.5));
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }

  function restoreResponsiveSize() {
    isExporting = false;
    resize();
  }

  const ro = new ResizeObserver(resize);
  ro.observe(frameEl);
  resize();

  function setPreset(presetDef, nextTheme = null) {
    if (activeInstance) {
      activeInstance.dispose?.();
      activeInstance = null;
    }
    while (scene.children.length > 0) {
      scene.remove(scene.children[0]);
    }
    scene.fog = null;

    activePreset = presetDef;
    theme = {
      ...theme,
      ...(presetDef.defaultTheme || {}),
      ...(nextTheme || {}),
    };
    scene.background = new THREE.Color(theme.bg);
    bloomPass.strength = theme.bloomStrength ?? 0.42;

    activeInstance = presetDef.create({ scene, camera, renderer, bloomPass, theme });
    activeInstance.setTheme?.(theme);
  }

  function setTheme(partial) {
    theme = { ...theme, ...partial };
    scene.background = new THREE.Color(theme.bg);
    bloomPass.strength = theme.bloomStrength ?? bloomPass.strength;
    document.documentElement.style.setProperty('--accent', theme.accent);
    document.documentElement.style.setProperty('--accent-2', theme.accent2);
    activeInstance?.setTheme?.(theme);
  }

  function setHudMeta({ artist, title, visible }) {
    if (artist !== undefined) hudMeta.artist = String(artist);
    if (title !== undefined) hudMeta.title = String(title);
    if (visible !== undefined) hudMeta.visible = Boolean(visible);
    if (hudArtist && artist !== undefined) hudArtist.textContent = String(artist).toUpperCase();
    if (hudTitle && title !== undefined) hudTitle.textContent = title || 'Untitled';
    if (hudEl && visible !== undefined) hudEl.hidden = !visible;
  }

  function updateHud(t, duration, timeInfo, master) {
    if (!hudEl || hudEl.hidden) return;
    const pct = duration > 0 ? Math.max(0, Math.min(100, (t / duration) * 100)) : 0;
    if (hudProgress) hudProgress.style.width = `${pct.toFixed(2)}%`;
    if (hudTime) hudTime.textContent = `${formatTime(t)} / ${formatTime(duration)}`;
    if (hudBarSection && timeInfo) {
      const barStr = String(timeInfo.bar).padStart(3, '0');
      hudBarSection.textContent = `BAR ${barStr} • ${String(timeInfo.section).toUpperCase()}`;
    }

    if (eqCtx && eqCanvas) {
      const w = eqCanvas.width;
      const h = eqCanvas.height;
      eqCtx.clearRect(0, 0, w, h);
      const bands = master?.bands;
      if (bands && bands.length > 0) {
        const peaks = master.peakBands || bands;
        const count = bands.length;
        const gap = 3;
        const barW = (w - gap * (count - 1)) / count;
        const grad = eqCtx.createLinearGradient(0, h, 0, 0);
        grad.addColorStop(0, theme.accent);
        grad.addColorStop(1, theme.accent2);
        for (let i = 0; i < count; i++) {
          const v = Math.max(0.05, Math.min(1, bands[i] || 0));
          const p = Math.max(v, Math.min(1, peaks[i] || v));
          const bh = v * (h - 4);
          const x = i * (barW + gap);
          eqCtx.fillStyle = grad;
          eqCtx.fillRect(x, h - bh, barW, bh);
          eqCtx.fillStyle = '#ffffff';
          eqCtx.fillRect(x, Math.max(1, h - p * (h - 4) - 2), barW, 2);
        }
      }
    }
  }

  function renderFrame(t, frameCtx, duration) {
    if (activeInstance) {
      activeInstance.update(t, { ...frameCtx, theme });
    }
    updateHud(t, duration, frameCtx.timeInfo, frameCtx.master);
    composer.render();
  }

  function dispose() {
    ro.disconnect();
    activeInstance?.dispose?.();
    composer.dispose();
    renderer.dispose();
  }

  return {
    scene,
    camera,
    renderer,
    bloomPass,
    setPreset,
    setTheme,
    setHudMeta,
    setExportSize,
    restoreResponsiveSize,
    renderFrame,
    dispose,
    getCanvas: () => canvas,
    getHudMeta: () => ({ ...hudMeta }),
    getPreset: () => activePreset,
    getTheme: () => theme,
  };
}
