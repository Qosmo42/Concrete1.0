import * as THREE from 'three';
import { markShared } from '../../../player/ProceduralAssetUtils.js';

import { petalInsignia } from './PanelFinish.js';

const colours = {
  river_rose: ['#301036', '#ff287d', '#ffe3f4'],
  river_mint: ['#071b31', '#00dcd7', '#d6ffff'],
  river_orange: ['#371027', '#ff6035', '#ffeed2'],
  river_sky: ['#111035', '#516cff', '#d2ebff'],
};
const faceFont = '"PingFang SC","Noto Sans SC","Microsoft YaHei",sans-serif';

function paintBlade(c, w, h, title, accent, white) {
  c.strokeStyle = accent;
  c.lineWidth = w * 0.022;
  c.shadowColor = accent;
  c.shadowBlur = w * 0.096;
  c.beginPath();
  c.roundRect(w * 0.056, w * 0.056, w * 0.888, h - w * 0.112, w * 0.37);
  c.stroke();
  c.shadowBlur = 0;
  c.save();
  c.translate(w / 2, w * 0.61);
  c.scale(w, w);
  c.strokeStyle = white;
  c.lineWidth = 0.035;
  c.lineCap = 'round';
  c.shadowBlur = 18;
  if (title === '嗦粉') {
    c.beginPath();
    c.arc(0, 0.015, 0.269, 0.06, Math.PI - 0.06);
    c.stroke();
    c.beginPath();
    c.moveTo(-0.271, 0.022);
    c.lineTo(0.271, 0.022);
    c.moveTo(-0.105, 0.29);
    c.lineTo(0.105, 0.29);
    c.stroke();
    c.strokeStyle = accent;
    for (let i = -1; i <= 1; i++) {
      const x = i * 0.12;
      c.beginPath();
      c.moveTo(x, -0.047);
      c.bezierCurveTo(x + 0.13, -0.166, x - 0.124, -0.18, x, -0.301);
      c.stroke();
    }
  } else if (title === '黑胶') {
    for (const r of [0.294, 0.193, 0.051]) {
      c.beginPath();
      c.arc(0, 0, r, r === 0.193 ? 0.45 : 0, r === 0.193 ? 3.04 : Math.PI * 2);
      c.stroke();
    }
    c.strokeStyle = accent;
    c.beginPath();
    c.moveTo(0.21, -0.224);
    c.lineTo(0.164, -0.069);
    c.lineTo(0.036, 0.037);
    c.stroke();
  } else {
    c.beginPath();
    c.arc(0, 0, 0.316, 0, 2 * Math.PI);
    c.stroke();
    c.font = '900 .52px Arial,sans-serif';
    c.fillStyle = white;
    c.fillText('8', 0, 0.033);
  }
  c.restore();
  c.font = '900 ' + Math.floor(0.65 * w) + 'px ' + faceFont;
  for (let i = 0; i < title.length; i++) {
    const y = 1.16 * w + ((i + 0.5) * (h - 1.5 * w)) / title.length;
    c.shadowBlur = 0.15 * w;
    c.fillStyle = white;
    c.fillText(title[i], w / 2, y, w * 0.72);
    c.shadowBlur = 0.044 * w;
    c.fillText(title[i], w / 2, y, w * 0.72);
  }
}

function paint(c, w, h, { title, subtitle, style }) {
  const [ink, accent, white] = colours[style] || colours.river_mint;
  const bg = c.createLinearGradient(0, h, w, 0);
  bg.addColorStop(0, ink);
  bg.addColorStop(0.5, '#080c23');
  bg.addColorStop(1, ink);
  c.fillStyle = bg;
  c.fillRect(0, 0, w, h);
  c.textBaseline = 'middle';
  c.textAlign = 'center';
  if (h > w) return paintBlade(c, w, h, title, accent, white);
  const gate = title === '夜航里' || title.includes('紫荆舞台') || title.includes('柳江夜场');
  const rim = h * 0.048;
  c.lineWidth = Math.max(1.5, h * 0.012);
  c.strokeStyle = accent;
  c.shadowColor = accent;
  c.shadowBlur = h * 0.05;
  c.beginPath();
  c.moveTo(rim, h * 0.64);
  c.lineTo(rim, h * 0.165);
  c.lineTo(h * 0.165, rim);
  c.lineTo(w - h * 0.24, rim);
  c.moveTo(w - rim, h * 0.36);
  c.lineTo(w - rim, h * 0.835);
  c.lineTo(w - h * 0.165, h - rim);
  c.lineTo(h * 0.24, h - rim);
  c.stroke();
  c.fillStyle = accent;
  const narrow = w / h < 2.41;
  if (!narrow) {
    for (const side of [-1, 1]) {
      c.save();
      c.translate(side < 0 ? h * 0.35 : w - h * 0.35, h * 0.435);
      if (gate) petalInsignia(c, 0, 0, h * 0.208);
      else {
        c.transform(side, 0, -0.34 * side, 1, 0, 0);
        for (let i = -1; i <= 1; i++)
          c.fillRect((i * 0.081 - 0.025) * h, (-0.088 + 0.021 * i) * h, 0.045 * h, (0.22 - 0.042 * i) * h);
      }
      c.restore();
    }
  }
  const words = title === '夜航里' ? '夜 航 里' : title;
  c.font = '900 ' + Math.round((gate ? 0.466 : 0.4) * h) + 'px ' + faceFont;
  c.fillStyle = white;
  const max = w - h * (narrow ? 0.34 : 1.18),
    y = h * 0.394;
  c.shadowBlur = h * 0.13;
  c.fillText(words, w * 0.5, y, max);
  c.shadowBlur = h * 0.045;
  c.fillText(words, w * 0.5, y, max);
  c.shadowBlur = 0;
  c.fillStyle = white;
  c.font = '700 ' + Math.round(h * 0.19) + 'px ' + faceFont;
  c.globalAlpha = 0.88;
  c.fillText(subtitle, w * 0.5, h * 0.775, w * 0.83);
}

// Shared static faces can join the island's existing geographic mesh batches.
// A two-pixel inset protects the border at grazing angles. The dynamic ferry
// displays and the old menu boards retain their own materials.
export function createIslandSignAtlas() {
  if (typeof document === 'undefined') return null;
  const pages = [];
  const columns = 4,
    rows = 5,
    w = 512,
    h = 204;
  let count = 0;
  function newPage() {
    const canvas = document.createElement('canvas');
    canvas.width = w * columns;
    canvas.height = h * rows;
    const ctx = canvas.getContext('2d');
    const map = markShared(new THREE.CanvasTexture(canvas));
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
    map.userData.staticIslandSurface = true;
    const material = markShared(new THREE.MeshBasicMaterial({ map }));
    material.userData.skipAnimeOutline = true;
    const page = { ctx, map, material };
    pages.push(page);
    return page;
  }
  function face(width, height, config) {
    const index = count++ % (columns * rows);
    const { ctx, map, material } = index === 0 ? newPage() : pages[pages.length - 1];
    const x = (index % columns) * w,
      y = Math.floor(index / columns) * h;
    const vertical = height > width;
    const logicalW = vertical ? h : w;
    const logicalH = (logicalW * height) / width;
    ctx.save();
    ctx.translate(x, y);
    ctx.beginPath();
    ctx.rect(0, 0, w, h);
    ctx.clip();
    if (vertical) {
      ctx.translate(w, 0);
      ctx.rotate(Math.PI / 2);
    }
    ctx.scale(1, (vertical ? w : h) / logicalH);
    paint(ctx, logicalW, logicalH, config);
    ctx.restore();
    map.needsUpdate = true;
    const geometry = new THREE.PlaneGeometry(width, height);
    const uv = geometry.attributes.uv;
    for (let j = 0; j < uv.count; j++) {
      const s = vertical ? uv.getY(j) : uv.getX(j),
        t = vertical ? uv.getX(j) : 1 - uv.getY(j);
      uv.setXY(j, (x + 2 + s * (w - 4)) / map.image.width, 1 - (y + 2 + t * (h - 4)) / map.image.height);
    }
    return new THREE.Mesh(geometry, material);
  }
  function setClayMode(clay) {
    for (const { material, map } of pages) {
      material.map = clay ? null : map;
      material.color.setHex(clay ? 0xd7cdba : 0xffffff);
      material.needsUpdate = true;
    }
  }
  function dispose() {
    for (const { map, material } of pages) {
      material.dispose();
      map.dispose();
    }
    pages.length = 0;
  }
  return { face, setClayMode, dispose };
}
