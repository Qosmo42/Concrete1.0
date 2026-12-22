/* ZeroPart CNC Milling DFM & Sheet-Metal Bend Calculator — 100% Pure Vanilla ES2020 JS */
(function () {
  'use strict';

  const SVG_NS = 'http://www.w3.org/2000/svg';

  const CNC_MATERIALS = {
    al6061:   { name: 'Aluminum 6061-T6', minWallHard: 0.8, minWallRec: 1.0, maxStdLD: 3.0, maxWarnLD: 5.0, thinPlate: false },
    steel:    { name: 'Steel 1018 / 304 SS', minWallHard: 0.8, minWallRec: 1.2, maxStdLD: 3.0, maxWarnLD: 4.5, thinPlate: false },
    titanium: { name: 'Ti-6Al-4V Titanium', minWallHard: 1.0, minWallRec: 1.5, maxStdLD: 2.5, maxWarnLD: 4.0, thinPlate: false },
    cfrp:     { name: 'Carbon Fiber Plate (CFRP)', minWallHard: 1.5, minWallRec: 2.0, maxStdLD: 3.0, maxWarnLD: 4.0, thinPlate: true },
    plastic:  { name: 'Acetal / Delrin / Plastic', minWallHard: 1.5, minWallRec: 2.0, maxStdLD: 3.5, maxWarnLD: 5.0, thinPlate: false }
  };

  const SHEET_PRESETS = {
    al5052:     { label: 'Aluminum 5052-H32', k: 0.38 },
    mild_steel: { label: 'Mild Steel 1018 / A36', k: 0.42 },
    ss304:      { label: '304 Stainless Steel', k: 0.45 }
  };

  function svgEl(tag, attrs, text) {
    const el = document.createElementNS(SVG_NS, tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        el.setAttribute(k, String(attrs[k]));
      });
    }
    if (text !== undefined) el.textContent = String(text);
    return el;
  }

  function clampNum(val, min, max, fallback) {
    const n = parseFloat(val);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, n));
  }

  function setStatusClass(el, status) {
    el.classList.remove('emerald', 'accent', 'warn', 'fail');
    if (status === 'pass') el.classList.add('emerald');
    else if (status === 'warn') el.classList.add('warn');
    else if (status === 'fail') el.classList.add('fail');
    else el.classList.add('accent');
  }

  // ---------- TAB 1: CNC MILLING & ROUTER DFM ----------
  function drawCncSVG(d) {
    const svg = document.getElementById('cnc-svg');
    if (!svg) return;
    while (svg.firstChild) svg.removeChild(svg.firstChild);

    const defs = svgEl('defs');
    const pat = svgEl('pattern', { id: 'cncHatch', width: 8, height: 8, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' });
    pat.appendChild(svgEl('line', { x1: 0, y1: 0, x2: 0, y2: 8, stroke: 'rgba(56,189,248,0.18)', 'stroke-width': 1.2 }));
    defs.appendChild(pat);
    svg.appendChild(defs);

    // Left panel: Top-Down Pocket Corner Relief
    svg.appendChild(svgEl('text', {
      x: 135, y: 24, fill: '#9aa3b8', 'font-family': 'JetBrains Mono, monospace',
      'font-size': 11, 'text-anchor': 'middle', 'font-weight': 600
    }, 'TOP VIEW: CORNER RELIEF'));

    const px = 42, py = 46, pw = 186, ph = 186;
    const cornerR = Math.max(12, Math.min(62, d.cornerRadius * 7.5));
    // Outer stock wall
    svg.appendChild(svgEl('rect', { x: px, y: py, width: pw, height: ph, rx: 6, fill: 'url(#cncHatch)', stroke: '#38bdf8', 'stroke-width': 1.5 }));
    // Inner milled pocket
    const inset = Math.max(14, Math.min(34, d.wall * 8));
    const ix = px + inset, iy = py + inset, iw = pw - inset * 2, ih = ph - inset * 2;
    const pocketStroke = d.ldStatus === 'fail' ? '#fb7185' : d.ldStatus === 'warn' ? '#fbbf24' : '#34d399';
    svg.appendChild(svgEl('rect', { x: ix, y: iy, width: iw, height: ih, rx: Math.min(cornerR, iw * 0.45), fill: '#07090e', stroke: pocketStroke, 'stroke-width': 1.8 }));

    // Endmill circle nested in top-left pocket corner
    const drawR = Math.min(cornerR, iw * 0.45);
    const toolDrawR = Math.max(8, drawR * 0.86);
    const tcx = ix + drawR;
    const tcy = iy + drawR;
    svg.appendChild(svgEl('circle', { cx: tcx, cy: tcy, r: toolDrawR, fill: 'rgba(56,189,248,0.16)', stroke: '#38bdf8', 'stroke-width': 1.4, 'stroke-dasharray': '4 2' }));
    svg.appendChild(svgEl('circle', { cx: tcx, cy: tcy, r: 2.5, fill: '#38bdf8' }));
    svg.appendChild(svgEl('line', { x1: tcx, y1: tcy, x2: ix + drawR * 0.29, y2: iy + drawR * 0.29, stroke: '#bae6fd', 'stroke-width': 1.2 }));

    svg.appendChild(svgEl('text', {
      x: 135, y: 256, fill: '#bae6fd', 'font-family': 'JetBrains Mono, monospace',
      'font-size': 11, 'text-anchor': 'middle', 'font-weight': 600
    }, 'R = ' + d.cornerRadius.toFixed(2) + ' mm (Max Tool Ø' + (d.cornerRadius * 2).toFixed(1) + ')'));
    svg.appendChild(svgEl('text', {
      x: 135, y: 274, fill: d.wallStatus === 'fail' ? '#fb7185' : d.wallStatus === 'warn' ? '#fbbf24' : '#a7f3d0',
      'font-family': 'JetBrains Mono, monospace', 'font-size': 10.5, 'text-anchor': 'middle'
    }, 'Wall = ' + d.wall.toFixed(2) + ' mm · Rec R ≥ ' + d.recRadiusRelief.toFixed(2) + ' mm'));

    // Divider
    svg.appendChild(svgEl('line', { x1: 274, y1: 20, x2: 274, y2: 280, stroke: 'rgba(255,255,255,0.09)', 'stroke-width': 1 }));

    // Right panel: Side Cross-Section (Pocket Depth vs Plate Thickness + Tool L/D)
    svg.appendChild(svgEl('text', {
      x: 416, y: 24, fill: '#9aa3b8', 'font-family': 'JetBrains Mono, monospace',
      'font-size': 11, 'text-anchor': 'middle', 'font-weight': 600
    }, 'SECTION: DEPTH & WORKHOLDING'));

    const sx = 304, sy = 76, sw = 224;
    const maxRefH = Math.max(d.plateThick, d.pocketDepth + 2, 10);
    const sh = Math.max(26, Math.min(144, (d.plateThick / maxRefH) * 144));
    const pDepthPx = Math.max(12, Math.min(sh - 8, (d.pocketDepth / maxRefH) * 144));
    const wallPx = Math.max(14, Math.min(34, d.wall * 7));

    // Cross-section polygon with milled pocket cutout
    const sectD = 'M ' + sx + ' ' + sy +
      ' H ' + (sx + wallPx) +
      ' V ' + (sy + pDepthPx) +
      ' H ' + (sx + sw - wallPx) +
      ' V ' + sy +
      ' H ' + (sx + sw) +
      ' V ' + (sy + sh) +
      ' H ' + sx + ' Z';
    svg.appendChild(svgEl('path', { d: sectD, fill: 'url(#cncHatch)', stroke: '#38bdf8', 'stroke-width': 1.6 }));

    // Endmill shank descending into pocket
    const toolW = Math.max(16, Math.min(48, d.cornerRadius * 5.2));
    const toolX = sx + sw * 0.5 - toolW * 0.5;
    svg.appendChild(svgEl('rect', {
      x: toolX, y: 40, width: toolW, height: (sy + pDepthPx) - 40,
      fill: 'rgba(148,163,184,0.2)', stroke: pocketStroke, 'stroke-width': 1.4
    }));

    // Workholding base indicator underneath stock
    const baseY = sy + sh + 4;
    if (d.vacuumHold) {
      svg.appendChild(svgEl('rect', { x: sx - 8, y: baseY, width: sw + 16, height: 14, rx: 3, fill: 'rgba(251,191,36,0.16)', stroke: '#fbbf24', 'stroke-width': 1.2 }));
      svg.appendChild(svgEl('text', {
        x: sx + sw * 0.5, y: baseY + 10.5, fill: '#fde68a', 'font-family': 'JetBrains Mono, monospace',
        'font-size': 9.5, 'text-anchor': 'middle', 'font-weight': 600
      }, 'VACUUM TABLE / FIXTURE PLATE'));
    } else {
      svg.appendChild(svgEl('rect', { x: sx - 12, y: sy + sh * 0.45, width: 10, height: sh * 0.55 + 10, fill: 'rgba(52,211,153,0.2)', stroke: '#34d399', 'stroke-width': 1.2 }));
      svg.appendChild(svgEl('rect', { x: sx + sw + 2, y: sy + sh * 0.45, width: 10, height: sh * 0.55 + 10, fill: 'rgba(52,211,153,0.2)', stroke: '#34d399', 'stroke-width': 1.2 }));
    }

    // Depth dimension callout
    svg.appendChild(svgEl('text', {
      x: 416, y: 256, fill: pocketStroke, 'font-family': 'JetBrains Mono, monospace',
      'font-size': 11, 'text-anchor': 'middle', 'font-weight': 600
    }, 'Depth = ' + d.pocketDepth.toFixed(1) + ' mm · L/D = ' + d.ldRatio.toFixed(2) + ':1'));
    svg.appendChild(svgEl('text', {
      x: 416, y: 274, fill: '#9aa3b8', 'font-family': 'JetBrains Mono, monospace',
      'font-size': 10.5, 'text-anchor': 'middle'
    }, 'Plate = ' + d.plateThick.toFixed(1) + ' mm · Hole = ' + d.holeLD.toFixed(1) + '×D'));
  }

  function updateCNC() {
    const matKey = document.getElementById('cnc-material').value;
    const mat = CNC_MATERIALS[matKey] || CNC_MATERIALS.al6061;
    const pocketDepth = clampNum(document.getElementById('cnc-depth').value, 0.1, 500, 18);
    const cornerRadius = clampNum(document.getElementById('cnc-radius').value, 0.1, 100, 3.2);
    const wall = clampNum(document.getElementById('cnc-wall').value, 0.05, 100, 1.5);
    const plateThick = clampNum(document.getElementById('cnc-thick').value, 0.2, 500, 22);
    const holeDia = clampNum(document.getElementById('cnc-hole-d').value, 0.2, 200, 5.0);
    const holeDepth = clampNum(document.getElementById('cnc-hole-depth').value, 0.2, 500, 20);

    const maxToolDia = cornerRadius * 2.0;
    const ldRatio = pocketDepth / maxToolDia;
    const minBaseR = Math.max(pocketDepth / 6.0, 1.0);
    const recRadiusRelief = minBaseR + 0.2;
    const holeLD = holeDepth / holeDia;

    const ldStatus = ldRatio <= mat.maxStdLD ? 'pass' : ldRatio <= mat.maxWarnLD ? 'warn' : 'fail';
    const wallStatus = wall >= mat.minWallRec ? 'pass' : wall >= mat.minWallHard ? 'warn' : 'fail';
    const holeStatus = holeLD <= 4.0 ? 'pass' : holeLD <= 10.0 ? 'warn' : 'fail';
    const vacuumHold = plateThick <= 3.0 || mat.thinPlate;

    // Metric boxes
    const ldEl = document.getElementById('cnc-ld');
    ldEl.textContent = ldRatio.toFixed(2) + ' : 1';
    setStatusClass(ldEl, ldStatus);
    document.getElementById('cnc-ld-sub').textContent =
      ldStatus === 'pass' ? 'Ideal standard endmill reach (≤ ' + mat.maxStdLD.toFixed(1) + ':1)' :
      ldStatus === 'warn' ? 'Long-reach endmill needed — slow feedrate' :
      'Severe chatter risk — increase corner radius';

    document.getElementById('cnc-min-r').textContent = recRadiusRelief.toFixed(2) + ' mm';
    document.getElementById('cnc-min-r-sub').textContent = 'Base max(depth/6, 1.0) = ' + minBaseR.toFixed(2) + ' mm + 0.20 mm relief';

    const wallEl = document.getElementById('cnc-wall-status');
    wallEl.textContent = wallStatus === 'pass' ? 'PASS (' + wall.toFixed(2) + ' mm)' :
      wallStatus === 'warn' ? 'THIN (' + wall.toFixed(2) + ' mm)' : 'TOO THIN (' + wall.toFixed(2) + ' mm)';
    setStatusClass(wallEl, wallStatus);
    document.getElementById('cnc-wall-sub').textContent =
      mat.name + ': min ' + mat.minWallHard.toFixed(1) + ' mm (rec ≥ ' + mat.minWallRec.toFixed(1) + ' mm)';

    const holdEl = document.getElementById('cnc-hold');
    const holdSub = document.getElementById('cnc-hold-sub');
    if (vacuumHold) {
      holdEl.textContent = 'Vacuum Table / Fixture Plate';
      setStatusClass(holdEl, 'warn');
      holdSub.textContent = plateThick <= 3.0
        ? 'Thin plate (≤ 3.0 mm) bows in vise jaws — use vacuum or fixture plate'
        : 'Composite plate requires vacuum table or sacrificial spoilboard';
    } else if (plateThick <= 8.0) {
      holdEl.textContent = 'Soft Jaws / Toe Clamps';
      setStatusClass(holdEl, 'accent');
      holdSub.textContent = 'Medium-thin stock (' + plateThick.toFixed(1) + ' mm) benefits from stepped soft jaws';
    } else {
      holdEl.textContent = 'Standard CNC Vise';
      setStatusClass(holdEl, 'pass');
      holdSub.textContent = 'Rigid stock height (' + plateThick.toFixed(1) + ' mm) clamps cleanly on parallels';
    }

    const holeEl = document.getElementById('cnc-hole-ld');
    holeEl.textContent = holeLD.toFixed(1) + ' × D';
    setStatusClass(holeEl, holeStatus);
    document.getElementById('cnc-hole-sub').textContent =
      holeStatus === 'pass' ? 'Standard jobber drill cycle' :
      holeStatus === 'warn' ? 'Parabolic flute + peck drilling cycle' :
      'Deep-hole / gun drill required (> 10×D)';

    document.getElementById('cnc-tool-d').textContent = 'Ø' + maxToolDia.toFixed(2) + ' mm';

    // Overall verdict & actionable findings
    const findings = [];
    if (ldStatus === 'fail') findings.push('Increase internal corner radius to at least ' + recRadiusRelief.toFixed(2) + ' mm or reduce pocket depth.');
    else if (ldStatus === 'warn') findings.push('Pocket requires long-flute tooling (L/D ' + ldRatio.toFixed(2) + ':1); expect higher machining cost.');
    if (cornerRadius < recRadiusRelief) findings.push('Corner radius (' + cornerRadius.toFixed(2) + ' mm) is below recommended ' + recRadiusRelief.toFixed(2) + ' mm with +0.2 mm cutter relief.');
    if (wallStatus === 'fail') findings.push('Wall thickness (' + wall.toFixed(2) + ' mm) is below ' + mat.minWallHard.toFixed(1) + ' mm hard limit for ' + mat.name + ' — risk of deflection or tear-out.');
    else if (wallStatus === 'warn') findings.push('Wall thickness (' + wall.toFixed(2) + ' mm) is marginal; increase to ≥ ' + mat.minWallRec.toFixed(1) + ' mm where possible.');
    if (vacuumHold) findings.push('Workholding flag: specify Vacuum Table or Fixture Plate instead of standard vise jaws.');
    if (holeStatus === 'fail') findings.push('Deep hole (' + holeLD.toFixed(1) + '×D) exceeds standard twist drill range.');
    if (pocketDepth > plateThick) findings.push('Pocket depth (' + pocketDepth.toFixed(1) + ' mm) exceeds plate thickness (' + plateThick.toFixed(1) + ' mm) — feature is a through-cutout.');
    if (findings.length === 0) findings.push('All CNC milling DFM checks passed cleanly for standard 3-axis tooling.');

    const verdictEl = document.getElementById('cnc-verdict');
    verdictEl.classList.remove('badge-emerald', 'badge-warn', 'badge-fail');
    if (ldStatus === 'fail' || wallStatus === 'fail' || holeStatus === 'fail') {
      verdictEl.classList.add('badge-fail');
      verdictEl.textContent = 'REDESIGN RECOMMENDED';
    } else if (ldStatus === 'warn' || wallStatus === 'warn' || holeStatus === 'warn' || vacuumHold || cornerRadius < recRadiusRelief) {
      verdictEl.classList.add('badge-warn');
      verdictEl.textContent = 'CAUTION · REVIEW';
    } else {
      verdictEl.classList.add('badge-emerald');
      verdictEl.textContent = 'DFM PASS ✓';
    }

    const listEl = document.getElementById('cnc-findings');
    while (listEl.firstChild) listEl.removeChild(listEl.firstChild);
    findings.forEach(function (msg) {
      const li = document.createElement('li');
      li.textContent = msg;
      listEl.appendChild(li);
    });

    drawCncSVG({
      pocketDepth: pocketDepth,
      cornerRadius: cornerRadius,
      recRadiusRelief: recRadiusRelief,
      wall: wall,
      plateThick: plateThick,
      ldRatio: ldRatio,
      holeLD: holeLD,
      ldStatus: ldStatus,
      wallStatus: wallStatus,
      vacuumHold: vacuumHold
    });
  }

  // ---------- TAB 2: SHEET-METAL BEND ALLOWANCE & FLAT PATTERN ----------
  function drawSheetSVG(s) {
    const svg = document.getElementById('sheet-svg');
    if (!svg) return;
    while (svg.firstChild) svg.removeChild(svg.firstChild);

    // Draw bent L/V profile in upper region + flat blank length bar in lower region
    // Keep Flange A horizontal going left from bend tangent, and Flange B angled upward by bend angle `angle`
    const rad = (s.angle * Math.PI) / 180;
    const tDraw = Math.max(8, Math.min(20, s.t * 5));
    const rIn = Math.max(10, Math.min(34, s.r * 6));
    const rMid = rIn + s.k * tDraw;
    const rOut = rIn + tDraw;

    const legA = Math.max(55, Math.min(130, s.a * 2.1));
    const legB = Math.max(48, Math.min(115, s.b * 2.1));

    // Bend center at (cx, cy); Flange A lies along bottom going left from (cx, cy + rOut)
    const cx = 310;
    const cy = 128;

    // Inner arc goes from angle +pi/2 (bottom, (cx, cy+rIn)) CCW (decreasing SVG angle) by `rad` to pi/2 - rad
    const aStart = Math.PI / 2;
    const aEnd = Math.PI / 2 - rad;

    function pt(r, a) {
      return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) };
    }

    // Flange A straight end points (left of cx)
    const aOutEnd = { x: cx - legA, y: cy + rOut };
    const aInEnd = { x: cx - legA, y: cy + rIn };
    const aOutTan = pt(rOut, aStart);
    const aInTan = pt(rIn, aStart);

    // Arc end tangent points for Flange B
    const bOutTan = pt(rOut, aEnd);
    const bInTan = pt(rIn, aEnd);
    // Direction vector along Flange B (tangent to circle at aEnd going toward smaller angle: (sin(aEnd), -cos(aEnd)))
    const dirX = Math.sin(aEnd);
    const dirY = -Math.cos(aEnd);
    const bOutEnd = { x: bOutTan.x + dirX * legB, y: bOutTan.y + dirY * legB };
    const bInEnd = { x: bInTan.x + dirX * legB, y: bInTan.y + dirY * legB };

    const largeArc = rad > Math.PI ? 1 : 0;

    // Closed bent sheet outline
    const sheetPath =
      'M ' + aOutEnd.x.toFixed(1) + ' ' + aOutEnd.y.toFixed(1) +
      ' L ' + aOutTan.x.toFixed(1) + ' ' + aOutTan.y.toFixed(1) +
      ' A ' + rOut.toFixed(1) + ' ' + rOut.toFixed(1) + ' 0 ' + largeArc + ' 0 ' + bOutTan.x.toFixed(1) + ' ' + bOutTan.y.toFixed(1) +
      ' L ' + bOutEnd.x.toFixed(1) + ' ' + bOutEnd.y.toFixed(1) +
      ' L ' + bInEnd.x.toFixed(1) + ' ' + bInEnd.y.toFixed(1) +
      ' L ' + bInTan.x.toFixed(1) + ' ' + bInTan.y.toFixed(1) +
      ' A ' + rIn.toFixed(1) + ' ' + rIn.toFixed(1) + ' 0 ' + largeArc + ' 1 ' + aInTan.x.toFixed(1) + ' ' + aInTan.y.toFixed(1) +
      ' L ' + aInEnd.x.toFixed(1) + ' ' + aInEnd.y.toFixed(1) +
      ' Z';

    svg.appendChild(svgEl('path', { d: sheetPath, fill: 'rgba(56,189,248,0.16)', stroke: '#38bdf8', 'stroke-width': 1.8, 'stroke-linejoin': 'round' }));

    // Neutral axis dashed line along bend + flanges
    const aMidEnd = { x: cx - legA, y: cy + rMid };
    const aMidTan = pt(rMid, aStart);
    const bMidTan = pt(rMid, aEnd);
    const bMidEnd = { x: bMidTan.x + dirX * legB, y: bMidTan.y + dirY * legB };
    const neutralPath =
      'M ' + aMidEnd.x.toFixed(1) + ' ' + aMidEnd.y.toFixed(1) +
      ' L ' + aMidTan.x.toFixed(1) + ' ' + aMidTan.y.toFixed(1) +
      ' A ' + rMid.toFixed(1) + ' ' + rMid.toFixed(1) + ' 0 ' + largeArc + ' 0 ' + bMidTan.x.toFixed(1) + ' ' + bMidTan.y.toFixed(1) +
      ' L ' + bMidEnd.x.toFixed(1) + ' ' + bMidEnd.y.toFixed(1);
    svg.appendChild(svgEl('path', { d: neutralPath, fill: 'none', stroke: '#fbbf24', 'stroke-width': 1.5, 'stroke-dasharray': '5 3' }));

    // Bend center & radius leader
    svg.appendChild(svgEl('circle', { cx: cx, cy: cy, r: 2.5, fill: '#34d399' }));
    const midA = aStart - rad * 0.5;
    const rPt = pt(rIn, midA);
    svg.appendChild(svgEl('line', { x1: cx, y1: cy, x2: rPt.x, y2: rPt.y, stroke: '#34d399', 'stroke-width': 1.2 }));

    // Labels
    svg.appendChild(svgEl('text', {
      x: 280, y: 22, fill: '#9aa3b8', 'font-family': 'JetBrains Mono, monospace',
      'font-size': 11, 'text-anchor': 'middle', 'font-weight': 600
    }, 'BEND PROFILE · ' + s.angle.toFixed(0) + '° · K = ' + s.k.toFixed(2) + ' · R = ' + s.r.toFixed(1) + ' mm · t = ' + s.t.toFixed(1) + ' mm'));

    svg.appendChild(svgEl('text', {
      x: cx - legA * 0.5, y: cy + rOut + 20, fill: '#bae6fd', 'font-family': 'JetBrains Mono, monospace',
      'font-size': 11, 'text-anchor': 'middle', 'font-weight': 600
    }, 'Flange A = ' + s.a.toFixed(1) + ' mm'));

    svg.appendChild(svgEl('text', {
      x: Math.min(490, bOutEnd.x + 14), y: Math.max(46, bOutEnd.y + 16), fill: '#bae6fd', 'font-family': 'JetBrains Mono, monospace',
      'font-size': 11, 'text-anchor': 'start', 'font-weight': 600
    }, 'Flange B = ' + s.b.toFixed(1) + ' mm'));

    svg.appendChild(svgEl('text', {
      x: cx - 10, y: cy - 10, fill: '#a7f3d0', 'font-family': 'JetBrains Mono, monospace',
      'font-size': 10.5, 'text-anchor': 'end', 'font-weight': 600
    }, 'Inside R' + s.r.toFixed(1)));

    // Developed Flat Pattern Bar at bottom
    const barY = 236;
    const barW = 420;
    const barX = 70;
    const flatTotal = Math.max(1, s.flat);
    const flatA = Math.max(0, s.a - s.ossb);
    const flatB = Math.max(0, s.b - s.ossb);
    const wA = (flatA / flatTotal) * barW;
    const wBA = (s.ba / flatTotal) * barW;
    const wB = Math.max(0, barW - wA - wBA);

    svg.appendChild(svgEl('rect', { x: barX, y: barY, width: Math.max(2, wA), height: 22, fill: 'rgba(56,189,248,0.18)', stroke: '#38bdf8', 'stroke-width': 1.2 }));
    svg.appendChild(svgEl('rect', { x: barX + wA, y: barY, width: Math.max(4, wBA), height: 22, fill: 'rgba(251,191,36,0.28)', stroke: '#fbbf24', 'stroke-width': 1.2 }));
    svg.appendChild(svgEl('rect', { x: barX + wA + wBA, y: barY, width: Math.max(2, wB), height: 22, fill: 'rgba(56,189,248,0.18)', stroke: '#38bdf8', 'stroke-width': 1.2 }));

    svg.appendChild(svgEl('text', {
      x: 280, y: barY - 7, fill: '#fde68a', 'font-family': 'JetBrains Mono, monospace',
      'font-size': 10.5, 'text-anchor': 'middle', 'font-weight': 600
    }, 'DEVELOPED FLAT BLANK = ' + s.flat.toFixed(2) + ' mm (BA = ' + s.ba.toFixed(2) + ' mm · BD = ' + s.bd.toFixed(2) + ' mm)'));

    svg.appendChild(svgEl('text', {
      x: barX + wA + wBA * 0.5, y: barY + 36, fill: '#9aa3b8', 'font-family': 'JetBrains Mono, monospace',
      'font-size': 10, 'text-anchor': 'middle'
    }, 'Bend Zone (BA)'));
  }

  function updateSheet() {
    const t = clampNum(document.getElementById('sheet-t').value, 0.1, 50, 2.0);
    const r = clampNum(document.getElementById('sheet-r').value, 0.05, 100, 2.0);
    const angle = clampNum(document.getElementById('sheet-angle').value, 1, 175, 90);
    const k = clampNum(document.getElementById('sheet-k').value, 0.1, 0.6, 0.38);
    const a = clampNum(document.getElementById('sheet-a').value, 1, 2000, 40);
    const b = clampNum(document.getElementById('sheet-b').value, 1, 2000, 30);

    const rad = (Math.PI / 180) * angle;
    const ba = rad * (r + k * t);
    const ossb = Math.tan(rad / 2) * (r + t);
    const bd = 2 * ossb - ba;
    const flat = a + b - bd;
    const minFlange = 4 * t + r;
    const rtRatio = r / t;

    const flangeOk = a >= minFlange && b >= minFlange;
    const rtOk = rtRatio >= 1.0;

    document.getElementById('sheet-ba').textContent = ba.toFixed(2) + ' mm';
    document.getElementById('sheet-bd').textContent = bd.toFixed(2) + ' mm';
    document.getElementById('sheet-ossb').textContent = ossb.toFixed(2) + ' mm';
    document.getElementById('sheet-flat').textContent = flat.toFixed(2) + ' mm';
    document.getElementById('sheet-flat-sub').textContent = 'A (' + a.toFixed(1) + ') + B (' + b.toFixed(1) + ') − BD (' + bd.toFixed(2) + ')';

    const mfEl = document.getElementById('sheet-min-flange');
    mfEl.textContent = minFlange.toFixed(2) + ' mm';
    setStatusClass(mfEl, flangeOk ? 'pass' : 'fail');
    document.getElementById('sheet-flange-sub').textContent = flangeOk
      ? 'Both flanges clear V-die min (' + minFlange.toFixed(1) + ' mm)'
      : 'Warning: flange shorter than 4·t + R may slip into V-die';

    const rtEl = document.getElementById('sheet-rt');
    rtEl.textContent = rtRatio.toFixed(2) + '× t';
    setStatusClass(rtEl, rtOk ? 'pass' : 'warn');
    document.getElementById('sheet-rt-sub').textContent = rtOk
      ? 'Safe inside bend radius (R ≥ t)'
      : 'Tight bend (R < t) — outer surface cracking risk';

    const verdict = document.getElementById('sheet-verdict');
    verdict.classList.remove('badge-emerald', 'badge-warn', 'badge-fail');
    if (!flangeOk) {
      verdict.classList.add('badge-fail');
      verdict.textContent = 'FLANGE TOO SHORT';
    } else if (!rtOk) {
      verdict.classList.add('badge-warn');
      verdict.textContent = 'TIGHT BEND RADIUS';
    } else {
      verdict.classList.add('badge-emerald');
      verdict.textContent = 'VALID BEND ✓';
    }

    drawSheetSVG({ t: t, r: r, angle: angle, k: k, a: a, b: b, ba: ba, ossb: ossb, bd: bd, flat: flat });
  }

  // ---------- Tab Switching & Init ----------
  function activateTab(tabName) {
    const isCnc = tabName === 'cnc';
    const tabCnc = document.getElementById('tab-cnc');
    const tabSheet = document.getElementById('tab-sheet');
    const panelCnc = document.getElementById('panel-cnc');
    const panelSheet = document.getElementById('panel-sheet');

    tabCnc.setAttribute('aria-selected', isCnc ? 'true' : 'false');
    tabSheet.setAttribute('aria-selected', isCnc ? 'false' : 'true');
    panelCnc.hidden = !isCnc;
    panelSheet.hidden = isCnc;
  }

  function init() {
    const tabCnc = document.getElementById('tab-cnc');
    const tabSheet = document.getElementById('tab-sheet');
    if (!tabCnc || !tabSheet) return;

    tabCnc.addEventListener('click', function () { activateTab('cnc'); });
    tabSheet.addEventListener('click', function () { activateTab('sheet'); });

    // CNC input listeners
    ['cnc-material', 'cnc-depth', 'cnc-radius', 'cnc-wall', 'cnc-thick', 'cnc-hole-d', 'cnc-hole-depth'].forEach(function (id) {
      const el = document.getElementById(id);
      if (el) {
        el.addEventListener('input', updateCNC);
        el.addEventListener('change', updateCNC);
      }
    });

    // Sheet-metal preset & input listeners
    const presetSel = document.getElementById('sheet-preset');
    const kInput = document.getElementById('sheet-k');
    presetSel.addEventListener('change', function () {
      const p = SHEET_PRESETS[presetSel.value];
      if (p) {
        kInput.value = p.k.toFixed(2);
      }
      updateSheet();
    });
    kInput.addEventListener('input', function () {
      presetSel.value = 'custom';
      updateSheet();
    });
    ['sheet-t', 'sheet-r', 'sheet-angle', 'sheet-a', 'sheet-b'].forEach(function (id) {
      const el = document.getElementById(id);
      if (el) {
        el.addEventListener('input', updateSheet);
        el.addEventListener('change', updateSheet);
      }
    });

    // Compute initial values for both tabs so all IDs are populated immediately
    updateCNC();
    updateSheet();
    activateTab('cnc');
  }

  document.addEventListener('DOMContentLoaded', init);
})();
