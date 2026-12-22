/**
 * Pure Hand-Pixelled Isometric Studio Architecture & Furniture Sprite Renderer (v0.4)
 * Compact 12 x 7 Sidecar-optimized studio with ZERO non-interactive filler props,
 * crisp hand-pixelled furniture & wall sprites, and live micro-animations!
 */
import { gridToScreen, TILE_H, TILE_W } from './iso.mjs';
import { getFloorZone, MAP_H, MAP_W, RUGS } from './map-kairosoft.mjs';

const OUTLINE = '#2a1d19';

export const PROP_FILES = {
  desk_dual_front: 'desk_dual_front.png',
  desk_design_front: 'desk_design_front.png',
  chair_se: 'chair_se.png',
  bookshelf_sw: 'bookshelf_sw.png',
  sofa_orange: 'sofa_orange.png',
  espresso_bar: 'espresso_bar.png',
  vinyl_console: 'vinyl_console.png',
  pc_tower: 'pc_tower.png',
  server_rack: 'server_rack.png',
  coffee_table: 'coffee_table.png',
  speaker_stand: 'speaker_stand.png',
  wall_window_day: 'wall_window_day.png',
  wall_window_sunset: 'wall_window_sunset.png',
  wall_window_night: 'wall_window_night.png',
  wall_whiteboard: 'wall_whiteboard.png',
  wall_kanban_clock: 'wall_kanban_clock.png',
  wall_award_poster: 'wall_award_poster.png',
};

// Pixel-calibrated scales & ground anchors matching cozy_48 (~36px tall) characters!
const PROP_LAYOUT = {
  chair:            { key: 'chair_se',          scale: 0.62, ox: 0, oy: 10, shadow: [9, 4] },
  desk_dual:        { key: 'desk_dual_front',   scale: 0.88, ox: 0, oy: 12, shadow: [23, 10] },
  desk_design:      { key: 'desk_design_front', scale: 0.88, ox: 0, oy: 12, shadow: [23, 10] },
  bookshelf:        { key: 'bookshelf_sw',      scale: 0.82, ox: 0, oy: 10, shadow: [17, 7] },
  pc_tower:         { key: 'pc_tower',          scale: 0.66, ox: 0, oy: 9,  shadow: [12, 6] },
  server_rack:      { key: 'server_rack',       scale: 0.90, ox: 0, oy: 10, shadow: [15, 7] },
  vinyl_console:    { key: 'vinyl_console',     scale: 0.88, ox: 0, oy: 11, shadow: [19, 8] },
  speaker:          { key: 'speaker_stand',     scale: 0.62, ox: 0, oy: 9,  shadow: [8, 4] },
  espresso_counter: { key: 'espresso_bar',      scale: 0.96, ox: 0, oy: 12, shadow: [27, 11] },
  sofa:             { key: 'sofa_orange',       scale: 1.08, ox: 0, oy: 14, shadow: [28, 13] },
  coffee_table:     { key: 'coffee_table',      scale: 0.70, ox: 0, oy: 9,  shadow: [16, 7] },
};

function poly(ctx, pts, fill, stroke = OUTLINE, lineWidth = 1) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    ctx.lineTo(pts[i][0], pts[i][1]);
  }
  ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) {
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
}

function groundShadow(ctx, x, y, rx, ry) {
  ctx.fillStyle = 'rgba(28, 16, 8, 0.24)';
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawPropSprite(ctx, img, cx, bottomY, scale = 1, pulseW = 0) {
  if (!img) return null;
  const ss = img._sharpScale || 1;
  const origW = img.width / ss;
  const origH = img.height / ss;
  const dw = origW * scale + pulseW;
  const dh = origH * scale;
  const dx = cx - dw / 2;
  const dy = bottomY - dh;
  ctx.drawImage(img, dx, dy, dw, dh);
  return { dx, dy, dw, dh };
}

export function getTimeMood(override = 'auto') {
  if (override !== 'auto') return override;
  const hour = new Date().getHours();
  if (hour >= 18 && hour < 20) return 'sunset';
  if (hour >= 20 || hour < 6) return 'night';
  return 'day';
}

function drawRug(ctx, rug) {
  const p0 = gridToScreen(rug.gx0, rug.gy0);
  const p1 = gridToScreen(rug.gx1, rug.gy0);
  const p2 = gridToScreen(rug.gx1, rug.gy1);
  const p3 = gridToScreen(rug.gx0, rug.gy1);
  poly(ctx, [[p0.x, p0.y], [p1.x, p1.y], [p2.x, p2.y], [p3.x, p3.y]], rug.border, 'rgba(42, 29, 25, 0.42)', 1);

  const inset = 0.12;
  const i0 = gridToScreen(rug.gx0 + inset, rug.gy0 + inset);
  const i1 = gridToScreen(rug.gx1 - inset, rug.gy0 + inset);
  const i2 = gridToScreen(rug.gx1 - inset, rug.gy1 - inset);
  const i3 = gridToScreen(rug.gx0 + inset, rug.gy1 - inset);
  poly(ctx, [[i0.x, i0.y], [i1.x, i1.y], [i2.x, i2.y], [i3.x, i3.y]], rug.fill, null);

  if (rug.pattern === 'geo') {
    const mx = (rug.gx0 + rug.gx1) / 2;
    const my = (rug.gy0 + rug.gy1) / 2;
    const c0 = gridToScreen(mx, my - 0.5);
    const c1 = gridToScreen(mx + 0.5, my);
    const c2 = gridToScreen(mx, my + 0.5);
    const c3 = gridToScreen(mx - 0.5, my);
    poly(ctx, [[c0.x, c0.y], [c1.x, c1.y], [c2.x, c2.y], [c3.x, c3.y]], 'rgba(245, 158, 11, 0.16)', 'rgba(245, 158, 11, 0.36)', 1);
  } else if (rug.pattern === 'weave' || rug.pattern === 'warm') {
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = 1;
    for (let t = 0.25; t < 0.9; t += 0.25) {
      const a = gridToScreen(rug.gx0 + 0.18, rug.gy0 + (rug.gy1 - rug.gy0) * t);
      const b = gridToScreen(rug.gx1 - 0.18, rug.gy0 + (rug.gy1 - rug.gy0) * t);
      ctx.beginPath();
      ctx.moveTo(Math.round(a.x), Math.round(a.y));
      ctx.lineTo(Math.round(b.x), Math.round(b.y));
      ctx.stroke();
    }
  }
}

const SHELL_CACHE_OX = 190;
const SHELL_CACHE_OY = 104;
const SHELL_CACHE_W = 520;
const SHELL_CACHE_H = 356;
const SHELL_CACHE_SCALE = 2.5; // Supersampled smooth vector cache: baked ONCE, 0ms cost during resize & zoom!
let staticShellCache = null;

function getStaticShellCanvas() {
  if (staticShellCache) return staticShellCache;
  if (typeof document === 'undefined') return null;

  const off = document.createElement('canvas');
  off.width = Math.round(SHELL_CACHE_W * SHELL_CACHE_SCALE);
  off.height = Math.round(SHELL_CACHE_H * SHELL_CACHE_SCALE);
  const octx = off.getContext('2d');
  if (!octx) return null;

  octx.setTransform(SHELL_CACHE_SCALE, 0, 0, SHELL_CACHE_SCALE, SHELL_CACHE_OX * SHELL_CACHE_SCALE, SHELL_CACHE_OY * SHELL_CACHE_SCALE);
  octx.imageSmoothingEnabled = true;
  octx.lineJoin = 'round';
  octx.lineCap = 'round';
  renderStaticFloorAndWalls(octx);
  staticShellCache = off;
  return staticShellCache;
}

function renderStaticFloorAndWalls(ctx) {
  const wallH = 72;
  const slabH = 14;

  // 1. Staggered Oak Planks & Checkered Cream Lounge Tiles (compact 12 x 7!)
  for (let gx = 0; gx < MAP_W; gx++) {
    for (let gy = 0; gy < MAP_H; gy++) {
      const p = gridToScreen(gx, gy);
      const zone = getFloorZone(gx, gy);
      const alt = (gx + gy) % 2 === 0;

      let fill;
      if (zone === 'orchestrator') fill = alt ? '#e3c08f' : '#dab480';
      else if (zone === 'lounge')  fill = alt ? '#f0dec0' : '#e4cca4';
      else                         fill = alt ? '#d9a468' : '#d19859';

      poly(ctx, [
        [p.x, p.y - TILE_H / 2],
        [p.x + TILE_W / 2, p.y],
        [p.x, p.y + TILE_H / 2],
        [p.x - TILE_W / 2, p.y],
      ], fill, zone === 'lounge' ? 'rgba(130, 96, 56, 0.24)' : 'rgba(104, 62, 26, 0.20)', 1);

      if (zone !== 'lounge') {
        ctx.strokeStyle = 'rgba(110, 62, 24, 0.17)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(Math.round(p.x - 11), Math.round(p.y - 3));
        ctx.lineTo(Math.round(p.x + 11), Math.round(p.y + 8));
        ctx.moveTo(Math.round(p.x - 3), Math.round(p.y - 8));
        ctx.lineTo(Math.round(p.x + 16), Math.round(p.y + 1));
        ctx.stroke();
        if ((gx * 7 + gy * 13) % 5 === 0) {
          ctx.fillStyle = 'rgba(255, 232, 185, 0.24)';
          ctx.fillRect(Math.round(p.x - 4), Math.round(p.y - 1), 6, 2);
        }
      } else {
        ctx.fillStyle = 'rgba(255, 252, 240, 0.26)';
        ctx.fillRect(Math.round(p.x - 2), Math.round(p.y - 4), 4, 2);
      }

      if (gy === MAP_H - 1) {
        poly(ctx, [
          [p.x - TILE_W / 2, p.y],
          [p.x, p.y + TILE_H / 2],
          [p.x, p.y + TILE_H / 2 + slabH],
          [p.x - TILE_W / 2, p.y + slabH],
        ], '#8c6042', OUTLINE);
        poly(ctx, [
          [p.x - TILE_W / 2, p.y + slabH - 4],
          [p.x, p.y + TILE_H / 2 + slabH - 4],
          [p.x, p.y + TILE_H / 2 + slabH],
          [p.x - TILE_W / 2, p.y + slabH],
        ], '#6b472f', null);
      }
      if (gx === MAP_W - 1) {
        poly(ctx, [
          [p.x, p.y + TILE_H / 2],
          [p.x + TILE_W / 2, p.y],
          [p.x + TILE_W / 2, p.y + slabH],
          [p.x, p.y + TILE_H / 2 + slabH],
        ], '#6c4932', OUTLINE);
      }
    }
  }

  // 2. Area Rugs + PC-to-Server Power Cable
  for (const rug of RUGS) drawRug(ctx, rug);

  const cA = gridToScreen(4.75, 0.68);
  const cB = gridToScreen(5.65, 0.65);
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(Math.round(cA.x), Math.round(cA.y));
  ctx.quadraticCurveTo(Math.round((cA.x + cB.x) / 2), Math.round((cA.y + cB.y) / 2 + 8), Math.round(cB.x), Math.round(cB.y));
  ctx.stroke();

  // 3. Flush Walls (Left Cream Wall 0..3.0 + Back 3-Zone Walls: Manager 0..2, Dev Teal 3..8, Lounge Cream 9..11)
  const drawLeftWallSeg = (gyStart, gyEnd, wallColor, trimColor) => {
    const a = gridToScreen(0, gyStart);
    const b = gridToScreen(0, gyEnd);
    const ax = a.x, ay = a.y - TILE_H / 2;
    const bx = b.x, by = b.y - TILE_H / 2;
    poly(ctx, [[ax, ay], [bx, by], [bx, by - wallH], [ax, ay - wallH]], wallColor, OUTLINE);
    poly(ctx, [[ax, ay], [bx, by], [bx, by - 14], [ax, ay - 14]], '#c99c68', OUTLINE);
    poly(ctx, [[ax, ay - wallH], [bx, by - wallH], [bx - 7, by - wallH - 3.5], [ax - 7, ay - wallH - 3.5]], trimColor, OUTLINE);
    ctx.strokeStyle = '#7d4430';
    ctx.lineWidth = 1;
    const steps = Math.max(2, Math.round((gyEnd - gyStart) * 2));
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const mx = ax + (bx - ax) * t;
      const my = ay + (by - ay) * t - wallH;
      ctx.beginPath();
      ctx.moveTo(Math.round(mx), Math.round(my));
      ctx.lineTo(Math.round(mx - 7), Math.round(my - 3.5));
      ctx.stroke();
    }
  };

  const drawRightWallSeg = (gxStart, gxEnd, wallColor, trimColor, dadoColor) => {
    const a = gridToScreen(gxStart, 0);
    const b = gridToScreen(gxEnd + 1, 0);
    const ax = a.x, ay = a.y - TILE_H / 2;
    const bx = b.x, by = b.y - TILE_H / 2;
    poly(ctx, [[ax, ay], [bx, by], [bx, by - wallH], [ax, ay - wallH]], wallColor, OUTLINE);
    poly(ctx, [[ax, ay], [bx, by], [bx, by - 14], [ax, ay - 14]], dadoColor, OUTLINE);
    poly(ctx, [[ax, ay - wallH], [bx, by - wallH], [bx + 7, by - wallH - 3.5], [ax + 7, ay - wallH - 3.5]], trimColor, OUTLINE);
    ctx.strokeStyle = '#7d4430';
    ctx.lineWidth = 1;
    const steps = Math.max(2, Math.round((gxEnd - gxStart + 1) * 2));
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const mx = ax + (bx - ax) * t;
      const my = ay + (by - ay) * t - wallH;
      ctx.beginPath();
      ctx.moveTo(Math.round(mx), Math.round(my));
      ctx.lineTo(Math.round(mx + 7), Math.round(my - 3.5));
      ctx.stroke();
    }
  };

  drawLeftWallSeg(0, 3.0, '#ead9bd', '#be7055');
  drawRightWallSeg(0, 2, '#f3e3c9', '#c77a5e', '#d1a874');
  drawRightWallSeg(3, 8, '#4fa2a6', '#c77a5e', '#3d8286');
  drawRightWallSeg(9, 11, '#efe0c5', '#c77a5e', '#cf9f68');
}

export function drawOfficeShell(
  ctx,
  timeSec,
  mood,
  props = {},
  { managerPlanning = false, clockChimeTimer = 0, vinylParty = false } = {}
) {
  const ambientTint = {
    day: null,
    sunset: 'rgba(255, 128, 52, 0.08)',
    night: 'rgba(12, 20, 46, 0.25)',
  }[mood] || null;

  // Blit supersampled smooth vector floor, slabs, rugs & 3-zone walls in 1 drawImage call (0ms on resize!)
  const cachedShell = getStaticShellCanvas();
  if (cachedShell) {
    ctx.drawImage(cachedShell, -SHELL_CACHE_OX, -SHELL_CACHE_OY, SHELL_CACHE_W, SHELL_CACHE_H);
  } else {
    renderStaticFloorAndWalls(ctx);
  }

  // 4. Hand-Pixelled Wall Fixtures from F4 Atlas
  const awP = gridToScreen(0, 1.45);
  drawPropSprite(ctx, props.wall_award_poster, awP.x - 1, awP.y - TILE_H / 2 - 20, 0.54);

  const wbP = gridToScreen(1.45, 0);
  const wbBox = drawPropSprite(ctx, props.wall_whiteboard, wbP.x, wbP.y - TILE_H / 2 - 6, 0.80);
  // Subtle pulsing focus glow over whiteboard when tech_lead is actively planning!
  if (wbBox && managerPlanning) {
    const pulse = 0.16 + 0.12 * Math.sin(timeSec * 5);
    ctx.fillStyle = `rgba(250, 204, 21, ${pulse.toFixed(2)})`;
    ctx.beginPath();
    ctx.ellipse(wbBox.dx + wbBox.dw / 2, wbBox.dy + wbBox.dh / 2, 18, 12, 0.42, 0, Math.PI * 2);
    ctx.fill();
  }

  const kbP = gridToScreen(4.75, 0);
  const clockWobbleX = clockChimeTimer > 0 ? Math.round(Math.sin(timeSec * 36) * 1.6) : 0;
  const kbBox = drawPropSprite(ctx, props.wall_kanban_clock, kbP.x + clockWobbleX, kbP.y - TILE_H / 2 - 12, 0.70);

  // #6 Real-Time Local PC Clock overlaid cleanly inside the circular pixel clock face!
  if (kbBox) {
    const ccx = kbBox.dx + 62.7 * 0.70;
    const ccy = kbBox.dy + 14.9 * 0.70;
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.ellipse(ccx, ccy, 3.6, 4.8, 0, 0, Math.PI * 2);
    ctx.fill();

    const nowDate = new Date();
    const hr = (nowDate.getHours() % 12) + nowDate.getMinutes() / 60;
    const mn = nowDate.getMinutes() + nowDate.getSeconds() / 60;
    const hrAng = (hr / 12) * Math.PI * 2 - Math.PI / 2;
    const mnAng = (mn / 60) * Math.PI * 2 - Math.PI / 2;

    // Slight horizontal foreshortening (0.76x) to match isometric back-right wall perspective!
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(ccx, ccy);
    ctx.lineTo(ccx + Math.cos(hrAng) * 2.2, ccy + Math.sin(hrAng) * 2.8);
    ctx.stroke();

    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.moveTo(ccx, ccy);
    ctx.lineTo(ccx + Math.cos(mnAng) * 3.1, ccy + Math.sin(mnAng) * 4.0);
    ctx.stroke();

    ctx.fillStyle = clockChimeTimer > 0 ? '#f59e0b' : '#ef4444';
    ctx.fillRect(Math.round(ccx - 0.5), Math.round(ccy - 0.5), 1.5, 1.5);
  }

  // Subtle Neon Lo-Fi Vinyl Party floor shimmer on the bottom-left vinyl rug!
  if (vinylParty) {
    const vp = gridToScreen(1.45, 5.4);
    const huePulse = 0.22 + 0.10 * Math.sin(timeSec * 6.5);
    const grad = ctx.createRadialGradient(vp.x, vp.y, 4, vp.x, vp.y, 52);
    grad.addColorStop(0, `rgba(168, 85, 247, ${huePulse.toFixed(2)})`);
    grad.addColorStop(0.6, `rgba(251, 191, 36, ${(huePulse * 0.65).toFixed(2)})`);
    grad.addColorStop(1, 'rgba(168, 85, 247, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(vp.x, vp.y, 52, 0, Math.PI * 2);
    ctx.fill();
  }

  // Two Sunlit / Sunset / Starry 3-Pane Wooden Windows + Floor Light Beams
  const drawWallWindow = (gxCenter) => {
    const a = gridToScreen(gxCenter - 1.05, 0);
    const b = gridToScreen(gxCenter + 1.05, 0);
    const ay = a.y - TILE_H / 2;
    const by = b.y - TILE_H / 2;

    const flA = gridToScreen(gxCenter - 1.2, 2.45);
    const flB = gridToScreen(gxCenter + 0.9, 2.45);
    const beamGrad = ctx.createLinearGradient((a.x + b.x) / 2, (ay + by) / 2, (flA.x + flB.x) / 2, (flA.y + flB.y) / 2);
    if (mood === 'day') {
      beamGrad.addColorStop(0, 'rgba(255, 251, 212, 0.34)');
      beamGrad.addColorStop(1, 'rgba(255, 248, 196, 0.02)');
    } else if (mood === 'sunset') {
      beamGrad.addColorStop(0, 'rgba(255, 170, 78, 0.34)');
      beamGrad.addColorStop(1, 'rgba(255, 140, 56, 0.02)');
    } else {
      beamGrad.addColorStop(0, 'rgba(147, 197, 253, 0.14)');
      beamGrad.addColorStop(1, 'rgba(147, 197, 253, 0.01)');
    }
    poly(ctx, [[a.x, ay], [b.x, by], [flB.x, flB.y], [flA.x, flA.y]], beamGrad, null);

    const wp = gridToScreen(gxCenter, 0);
    const winSprite = mood === 'night'
      ? (props.wall_window_night || props.wall_window_day)
      : mood === 'sunset'
        ? (props.wall_window_sunset || props.wall_window_day)
        : props.wall_window_day;
    const winBox = drawPropSprite(ctx, winSprite, wp.x, wp.y - TILE_H / 2 - 8, 0.80);

    // #2 Late-Night Starry Shooting Star 🌠 clipped strictly inside the glass window panes!
    if (winBox && mood === 'night') {
      const cycle = (timeSec + gxCenter * 3.9) % 11.5;
      if (cycle < 0.72) {
        const prog = cycle / 0.72;
        const lx = winBox.dx + 12;
        const rx = winBox.dx + winBox.dw - 10;
        const lyTop = winBox.dy + 13;
        const ryTop = winBox.dy + 36;
        const paneH = 21;
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(lx, lyTop);
        ctx.lineTo(rx, ryTop);
        ctx.lineTo(rx, ryTop + paneH);
        ctx.lineTo(lx, lyTop + paneH);
        ctx.closePath();
        ctx.clip();

        const sx = lx + (rx - lx) * (0.12 + prog * 0.78);
        const sy = lyTop + (ryTop - lyTop) * (0.12 + prog * 0.78) + 4 + prog * 11;
        const tx = sx - 11;
        const ty = sy - 7;
        const alpha = Math.sin(prog * Math.PI);
        const stGrad = ctx.createLinearGradient(sx, sy, tx, ty);
        stGrad.addColorStop(0, `rgba(254, 240, 138, ${alpha.toFixed(2)})`);
        stGrad.addColorStop(1, 'rgba(186, 230, 253, 0)');
        ctx.strokeStyle = stGrad;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.lineTo(sx, sy);
        ctx.stroke();
        ctx.fillStyle = `rgba(255, 255, 255, ${alpha.toFixed(2)})`;
        ctx.fillRect(Math.round(sx - 1), Math.round(sy - 1), 2, 2);
        ctx.restore();
      }
    }
  };

  drawWallWindow(7.45);
  drawWallWindow(10.45);

  return ambientTint;
}

export function drawFurnitureItem(
  ctx,
  item,
  { timeSec, mood, deskState, designerVibing = false, vinylParty = false, coffeeBurstTimer = 0, props = {} }
) {
  const p = gridToScreen(item.gx, item.gy);
  const x = Math.round(p.x);
  const y = Math.round(p.y);

  if (item.type === 'glass_v') {
    const h = 46;
    poly(ctx, [[x, y - 12], [x - 24, y], [x - 24, y - h], [x, y - 12 - h]], 'rgba(186, 230, 253, 0.24)', '#64748b', 1.5);
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x - 24, y); ctx.lineTo(x - 24, y - h); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.42)';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(x - 17, y - 14); ctx.lineTo(x - 7, y - 34); ctx.stroke();
    return;
  }

  if (item.type === 'glass_h') {
    const h = 46;
    poly(ctx, [[x - 24, y], [x, y + 12], [x, y + 12 - h], [x - 24, y - h]], 'rgba(186, 230, 253, 0.20)', '#64748b', 1.5);
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x, y + 12); ctx.lineTo(x, y + 12 - h); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.38)';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(x - 18, y - 12); ctx.lineTo(x - 8, y - 30); ctx.stroke();
    return;
  }

  let layoutKey = item.type;
  if (item.type === 'desk') layoutKey = item.variant === 'design' ? 'desk_design' : 'desk_dual';
  const spec = PROP_LAYOUT[layoutKey];
  if (!spec) return;

  const img = props[spec.key];
  if (spec.shadow) groundShadow(ctx, x + spec.ox, y + Math.round(spec.oy * 0.45), spec.shadow[0], spec.shadow[1]);

  const speakerActive = designerVibing || vinylParty;
  const pulseW = (item.type === 'speaker' && speakerActive && Math.sin(timeSec * (vinylParty ? 18 : 12)) > 0.35)
    ? (vinylParty ? 3 : 2)
    : 0;
  drawPropSprite(ctx, img, x + spec.ox, y + spec.oy, spec.scale, pulseW);

  // Live animated micro-overlays
  if (item.type === 'desk') {
    const mode = deskState?.screenMode || 'idle';
    const glowMap = {
      coding: '#34d399',
      researching: '#38bdf8',
      qa: '#c084fc',
      designing: '#fb923c',
      error: '#f87171',
      slack_game: '#facc15',
    };
    const glowCol = glowMap[mode];
    if (glowCol) {
      ctx.fillStyle = `${glowCol}30`;
      ctx.beginPath();
      ctx.ellipse(x - 3, y - 14, 14, 7, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    if (mood === 'night') {
      const grad = ctx.createRadialGradient(x, y - 18, 2, x, y - 18, 36);
      grad.addColorStop(0, 'rgba(254, 240, 138, 0.34)');
      grad.addColorStop(1, 'rgba(254, 240, 138, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.arc(x, y - 18, 36, 0, Math.PI * 2); ctx.fill();
    }
    if (mode === 'error') {
      for (let i = 0; i < 3; i++) {
        const ph = (timeSec * 1.4 + i * 0.33) % 1;
        const sy = y - 28 - ph * 22;
        const sx = x + Math.sin(timeSec * 3.5 + i * 2) * 5;
        ctx.fillStyle = `rgba(148, 163, 184, ${(1 - ph) * 0.9})`;
        const r = 4 + ph * 4;
        ctx.fillRect(Math.round(sx - r / 2), Math.round(sy - r / 2), Math.round(r), Math.round(r));
      }
    }
  } else if (item.type === 'espresso_counter') {
    const steamCount = coffeeBurstTimer > 0 ? 5 : (mood === 'night' ? 3 : 2);
    for (let i = 0; i < steamCount; i++) {
      const sp = (timeSec * (coffeeBurstTimer > 0 ? 1.5 : 0.85) + i / steamCount) % 1;
      ctx.fillStyle = coffeeBurstTimer > 0
        ? `rgba(254, 240, 138, ${(1 - sp) * 0.85})`
        : `rgba(255, 255, 255, ${(1 - sp) * 0.72})`;
      ctx.fillRect(
        Math.round(x - 10 + Math.sin(timeSec * 4 + i * 1.4) * (coffeeBurstTimer > 0 ? 4 : 2)),
        Math.round(y - 32 - sp * (coffeeBurstTimer > 0 ? 18 : 12)),
        coffeeBurstTimer > 0 ? 3 : 2.5,
        coffeeBurstTimer > 0 ? 3 : 2.5
      );
    }
  } else if (item.type === 'vinyl_console' && (designerVibing || vinylParty)) {
    const ang = timeSec * (vinylParty ? 9 : 5);
    ctx.fillStyle = vinylParty ? '#c084fc' : '#fbbf24';
    ctx.fillRect(Math.round(x - 5 + Math.cos(ang) * 4), Math.round(y - 26 + Math.sin(ang) * 2), 2.5, 2.5);
    if (vinylParty) {
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(Math.round(x - 5 - Math.cos(ang) * 4), Math.round(y - 26 - Math.sin(ang) * 2), 2, 2);
    }
  } else if (item.type === 'server_rack') {
    const on = Math.sin(timeSec * 5.2) > 0;
    ctx.fillStyle = on ? '#22c55e' : '#38bdf8';
    ctx.fillRect(x + 4, y - 34, 2, 2);
    ctx.fillStyle = on ? '#f59e0b' : '#22c55e';
    ctx.fillRect(x + 8, y - 22, 2, 2);
  }
}
