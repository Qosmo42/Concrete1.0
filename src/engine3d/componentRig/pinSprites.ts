/**
 * CircuitLoft — 3D Designator, Pinout, Live V/I Overlay & Socket Aiming Reticle Sprites
 */

import * as THREE from 'three';
import type { ManagedComponentEntry } from './types';

export const VI_BADGE_W = 400;
export const VI_BADGE_H = 72;

/** Create crisp high-DPI LTR badge sprite for pinout labels (E, B, C, G, D, S, +, -, designator) */
export function createPinBadgeSprite(
  text: string,
  bgColor = '#0f172a',
  borderColor = '#38bdf8',
  textColor = '#f8fafc',
  scaleH = 0.0024
): THREE.Sprite {
  const fontSpec = '700 36px Consolas, "JetBrains Mono", monospace';
  const canvasH = 72;
  const margin = 8;
  const padX = 24;

  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = canvasH;
  const ctx = canvas.getContext('2d')!;
  ctx.font = fontSpec;
  const measuredW = Math.ceil(ctx.measureText(text).width);
  const canvasW = Math.max(96, measuredW + padX * 2 + margin * 2);

  canvas.width = canvasW;
  canvas.height = canvasH;

  ctx.clearRect(0, 0, canvasW, canvasH);
  ctx.fillStyle = bgColor;
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 5;

  const x0 = margin;
  const y0 = margin;
  const x1 = canvasW - margin;
  const y1 = canvasH - margin;
  const r = 16;

  ctx.beginPath();
  ctx.moveTo(x0 + r, y0);
  ctx.lineTo(x1 - r, y0);
  ctx.quadraticCurveTo(x1, y0, x1, y0 + r);
  ctx.lineTo(x1, y1 - r);
  ctx.quadraticCurveTo(x1, y1, x1 - r, y1);
  ctx.lineTo(x0 + r, y1);
  ctx.quadraticCurveTo(x0, y1, x0, y1 - r);
  ctx.lineTo(x0, y0 + r);
  ctx.quadraticCurveTo(x0, y0, x0 + r, y0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = textColor;
  ctx.font = fontSpec;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, canvasW * 0.5, canvasH * 0.5 + 2);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;

  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(scaleH * (canvasW / canvasH), scaleH, 1);
  sprite.renderOrder = 25;
  return sprite;
}

export function formatViVoltage(v: number): string {
  const av = Math.abs(v);
  if (av < 1e-4) return '0.00 V';
  if (av < 1) return `${(v * 1000).toFixed(av < 0.05 ? 1 : 0)} mV`;
  if (av < 10) return `${v.toFixed(2)} V`;
  return `${v.toFixed(1)} V`;
}

export function formatViCurrent(a: number): string {
  const aa = Math.abs(a);
  if (aa < 1e-7) return '0 A';
  if (aa < 1e-3) return `${(a * 1e6).toFixed(aa < 1e-5 ? 1 : 0)} µA`;
  if (aa < 1) return `${(a * 1000).toFixed(aa < 0.01 ? 2 : 1)} mA`;
  return `${a.toFixed(2)} A`;
}

/** Paint a crisp, minimal LTR V/I pill tightly wrapped inside a fixed-size transparent HiDPI canvas */
export function paintViBadgeCanvas(
  canvas: HTMLCanvasElement,
  voltageV: number,
  currentA: number,
  burnedOut: boolean
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const W = canvas.width;
  const H = canvas.height;
  ctx.clearRect(0, 0, W, H);

  const fontSpec = '700 32px Consolas, "JetBrains Mono", monospace';
  ctx.font = fontSpec;
  ctx.textBaseline = 'middle';

  const leftText = burnedOut ? 'BURNED' : formatViVoltage(voltageV);
  const sepText = ' · ';
  const rightText = burnedOut ? '0 A' : formatViCurrent(currentA);

  const wLeft = ctx.measureText(leftText).width;
  const wSep = ctx.measureText(sepText).width;
  const wRight = ctx.measureText(rightText).width;
  const totalTextW = wLeft + wSep + wRight;

  const padX = 24;
  const pillW = Math.min(W - 8, Math.max(150, Math.ceil(totalTextW + padX * 2)));
  const pillH = H - 12;
  const x0 = Math.round((W - pillW) * 0.5);
  const y0 = 6;
  const r = 18;

  const energized = !burnedOut && (Math.abs(currentA) >= 1e-5 || Math.abs(voltageV) >= 0.02);
  ctx.fillStyle = burnedOut ? 'rgba(127, 29, 29, 0.95)' : 'rgba(9, 15, 26, 0.92)';
  ctx.strokeStyle = burnedOut ? '#f87171' : energized ? '#38bdf8' : '#475569';
  ctx.lineWidth = 4;

  ctx.beginPath();
  ctx.moveTo(x0 + r, y0);
  ctx.lineTo(x0 + pillW - r, y0);
  ctx.quadraticCurveTo(x0 + pillW, y0, x0 + pillW, y0 + r);
  ctx.lineTo(x0 + pillW, y0 + pillH - r);
  ctx.quadraticCurveTo(x0 + pillW, y0 + pillH, x0 + pillW - r, y0 + pillH);
  ctx.lineTo(x0 + r, y0 + pillH);
  ctx.quadraticCurveTo(x0, y0 + pillH, x0, y0 + pillH - r);
  ctx.lineTo(x0, y0 + r);
  ctx.quadraticCurveTo(x0, y0, x0 + r, y0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  const textStartX = (W - totalTextW) * 0.5;
  const midY = H * 0.5 + 1;
  ctx.textAlign = 'left';

  if (burnedOut) {
    ctx.fillStyle = '#fecaca';
    ctx.fillText(leftText, textStartX, midY);
    ctx.fillStyle = '#f87171';
    ctx.fillText(sepText, textStartX + wLeft, midY);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(rightText, textStartX + wLeft + wSep, midY);
  } else {
    ctx.fillStyle = energized ? '#fde047' : '#e2e8f0';
    ctx.fillText(leftText, textStartX, midY);
    ctx.fillStyle = '#64748b';
    ctx.fillText(sepText, textStartX + wLeft, midY);
    ctx.fillStyle = energized ? '#34d399' : '#94a3b8';
    ctx.fillText(rightText, textStartX + wLeft + wSep, midY);
  }
}

/** Paint a floating socket pin label pill ('MCU1:D13') onto the reusable reticle canvas */
export function paintSocketReticleLabel(
  canvas: HTMLCanvasElement,
  label: string,
  colorHex: number
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const W = canvas.width;
  const H = canvas.height;
  ctx.clearRect(0, 0, W, H);
  ctx.font = '700 30px Consolas, "JetBrains Mono", monospace';
  const tw = ctx.measureText(label).width;
  const pillW = Math.min(W - 8, Math.max(112, Math.ceil(tw + 40)));
  const x0 = Math.round((W - pillW) * 0.5);
  const y0 = 6;
  const h = H - 12;
  const r = 14;
  ctx.fillStyle = 'rgba(7, 13, 24, 0.94)';
  ctx.strokeStyle = `#${colorHex.toString(16).padStart(6, '0')}`;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(x0 + r, y0);
  ctx.lineTo(x0 + pillW - r, y0);
  ctx.quadraticCurveTo(x0 + pillW, y0, x0 + pillW, y0 + r);
  ctx.lineTo(x0 + pillW, y0 + h - r);
  ctx.quadraticCurveTo(x0 + pillW, y0 + h, x0 + pillW - r, y0 + h);
  ctx.lineTo(x0 + r, y0 + h);
  ctx.quadraticCurveTo(x0, y0 + h, x0, y0 + h - r);
  ctx.lineTo(x0, y0 + r);
  ctx.quadraticCurveTo(x0, y0, x0 + r, y0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#f8fafc';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, W * 0.5, H * 0.5 + 1);
}

export interface PinReticleVisuals {
  pinReticleGroup: THREE.Group;
  pinReticleMat: THREE.MeshBasicMaterial;
  pinReticleLabelCanvas: HTMLCanvasElement;
  pinReticleLabelTex: THREE.CanvasTexture;
  pinReticleLabelSprite: THREE.Sprite;
  pinAnchorReticleGroup: THREE.Group;
  pinAnchorMat: THREE.MeshBasicMaterial;
}

/** Build zero-GC reusable emerald/cyan hover reticle + amber wire-start anchor ring for bench IoT sockets */
export function createPinReticleVisuals(): PinReticleVisuals {
  const pinReticleMat = new THREE.MeshBasicMaterial({
    color: 0x10b981,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  pinReticleMat.userData.skipFlirOverride = true;

  const pinReticleGroup = new THREE.Group();
  pinReticleGroup.name = 'IotPinHoverReticle';
  pinReticleGroup.visible = false;
  pinReticleGroup.userData.skipFlirOverride = true;
  pinReticleGroup.userData.skipEnvUpdate = true;

  const rInner = new THREE.Mesh(new THREE.RingGeometry(0.00072, 0.00112, 24), pinReticleMat);
  rInner.rotation.x = -Math.PI / 2;
  rInner.renderOrder = 26;
  const rOuter = new THREE.Mesh(new THREE.RingGeometry(0.00142, 0.00166, 24), pinReticleMat);
  rOuter.rotation.x = -Math.PI / 2;
  rOuter.renderOrder = 26;
  pinReticleGroup.add(rInner, rOuter);

  for (let i = 0; i < 4; i++) {
    const ang = (i * Math.PI) / 2;
    const tick = new THREE.Mesh(new THREE.PlaneGeometry(0.00075, 0.00022), pinReticleMat);
    tick.rotation.x = -Math.PI / 2;
    tick.rotation.z = ang;
    tick.position.set(Math.cos(ang) * 0.00192, 0.00004, -Math.sin(ang) * 0.00192);
    tick.renderOrder = 26;
    pinReticleGroup.add(tick);
  }

  const pinReticleLabelCanvas = document.createElement('canvas');
  pinReticleLabelCanvas.width = 280;
  pinReticleLabelCanvas.height = 68;
  const pinReticleLabelTex = new THREE.CanvasTexture(pinReticleLabelCanvas);
  pinReticleLabelTex.colorSpace = THREE.SRGBColorSpace;
  pinReticleLabelTex.generateMipmaps = false;
  pinReticleLabelTex.minFilter = THREE.LinearFilter;
  pinReticleLabelTex.magFilter = THREE.LinearFilter;

  const lblMat = new THREE.SpriteMaterial({
    map: pinReticleLabelTex,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  lblMat.userData.skipFlirOverride = true;
  const pinReticleLabelSprite = new THREE.Sprite(lblMat);
  pinReticleLabelSprite.scale.set(0.0046 * (280 / 68), 0.0046, 1);
  pinReticleLabelSprite.position.set(0, 0.0075, 0);
  pinReticleLabelSprite.renderOrder = 30;
  pinReticleGroup.add(pinReticleLabelSprite);

  const pinAnchorMat = new THREE.MeshBasicMaterial({
    color: 0xf59e0b,
    transparent: true,
    opacity: 0.96,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  pinAnchorMat.userData.skipFlirOverride = true;

  const pinAnchorReticleGroup = new THREE.Group();
  pinAnchorReticleGroup.name = 'IotPinAnchorReticle';
  pinAnchorReticleGroup.visible = false;
  pinAnchorReticleGroup.userData.skipFlirOverride = true;
  pinAnchorReticleGroup.userData.skipEnvUpdate = true;
  const anchorRing = new THREE.Mesh(new THREE.RingGeometry(0.00075, 0.00145, 24), pinAnchorMat);
  anchorRing.rotation.x = -Math.PI / 2;
  anchorRing.renderOrder = 25;
  pinAnchorReticleGroup.add(anchorRing);

  return {
    pinReticleGroup,
    pinReticleMat,
    pinReticleLabelCanvas,
    pinReticleLabelTex,
    pinReticleLabelSprite,
    pinAnchorReticleGroup,
    pinAnchorMat,
  };
}

/** Dirty-guarded lazy creation & update of floating V / I sprite directly above a placed component */
export function updateEntryViBadgeSprite(
  entry: ManagedComponentEntry,
  showViOverlay: boolean
): boolean {
  let dirty = false;

  if (!showViOverlay || entry.animMode === 'lifted') {
    if (entry.viBadgeSprite && entry.viBadgeSprite.visible) {
      entry.viBadgeSprite.visible = false;
      dirty = true;
    }
    return dirty;
  }

  if (!entry.viBadgeSprite || !entry.viBadgeCanvas || !entry.viBadgeTex) {
    const canvas = document.createElement('canvas');
    canvas.width = VI_BADGE_W;
    canvas.height = VI_BADGE_H;
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;

    const mat = new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(mat);
    const scaleH = 0.0056;
    sprite.scale.set(scaleH * (VI_BADGE_W / VI_BADGE_H), scaleH, 1);
    sprite.position.set(entry.bodyCenterLocal.x, entry.viBadgeHeightY, entry.bodyCenterLocal.z);
    sprite.renderOrder = 28;
    entry.root.add(sprite);

    entry.viBadgeCanvas = canvas;
    entry.viBadgeTex = tex;
    entry.viBadgeSprite = sprite;
    entry.lastViBadgeSig = '';
    dirty = true;
  }

  entry.viBadgeSprite.position.set(
    entry.bodyCenterLocal.x,
    entry.viBadgeHeightY,
    entry.bodyCenterLocal.z
  );
  if (!entry.viBadgeSprite.visible) {
    entry.viBadgeSprite.visible = true;
    dirty = true;
  }

  const sig = entry.burnedOut
    ? 'BURNED'
    : `${formatViVoltage(entry.voltageV)}|${formatViCurrent(entry.currentA)}`;
  if (sig === entry.lastViBadgeSig) return dirty;
  entry.lastViBadgeSig = sig;

  paintViBadgeCanvas(entry.viBadgeCanvas, entry.voltageV, entry.currentA, entry.burnedOut);
  entry.viBadgeTex.needsUpdate = true;
  return true;
}

export function clearLabelsGroup(g: THREE.Group): void {
  while (g.children.length > 0) {
    const child = g.children[0];
    g.remove(child);
    if (child instanceof THREE.Sprite) {
      child.material.map?.dispose();
      child.material.dispose();
    }
  }
}
