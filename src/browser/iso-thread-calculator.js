/* ZeroPart ISO Metric Thread, Tap Drill & Clearance Calculator — 100% Pure Vanilla ES2020 JS */
(function () {
  'use strict';

  const SVG_NS = 'http://www.w3.org/2000/svg';

  // Verified ISO 261 / ISO 273 / ISO 4762 / ISO 7380 / ISO 10642 dataset (M1.6 to M24 coarse + common fine pitches)
  const ISO_THREADS = [
    { id: 'M1.6x0.35', label: 'M1.6 × 0.35', series: 'Coarse', d: 1.6, p: 0.35, cutTap: 1.25, formTap: 1.45, clear: { close: 1.7, medium: 1.8, free: 2.0 }, shcsHead: 3.0, shcsH: 1.6, cboreD: 3.5, cboreH: 1.8, btnHead: 2.8, btnH: 0.9, cskD: 3.3, cskH: 1.0 },
    { id: 'M2x0.4',    label: 'M2 × 0.40',   series: 'Coarse', d: 2.0, p: 0.40, cutTap: 1.60, formTap: 1.80, clear: { close: 2.2, medium: 2.4, free: 2.6 }, shcsHead: 3.8, shcsH: 2.0, cboreD: 4.4, cboreH: 2.2, btnHead: 3.5, btnH: 1.3, cskD: 4.2, cskH: 1.2 },
    { id: 'M2.5x0.45', label: 'M2.5 × 0.45', series: 'Coarse', d: 2.5, p: 0.45, cutTap: 2.05, formTap: 2.30, clear: { close: 2.7, medium: 2.9, free: 3.1 }, shcsHead: 4.5, shcsH: 2.5, cboreD: 5.4, cboreH: 2.7, btnHead: 4.5, btnH: 1.5, cskD: 5.2, cskH: 1.5 },
    { id: 'M3x0.5',    label: 'M3 × 0.50',   series: 'Coarse', d: 3.0, p: 0.50, cutTap: 2.50, formTap: 2.80, clear: { close: 3.2, medium: 3.4, free: 3.6 }, shcsHead: 5.5, shcsH: 3.0, cboreD: 6.5, cboreH: 3.4, btnHead: 5.7, btnH: 1.65, cskD: 6.4, cskH: 1.8 },
    { id: 'M4x0.7',    label: 'M4 × 0.70',   series: 'Coarse', d: 4.0, p: 0.70, cutTap: 3.30, formTap: 3.70, clear: { close: 4.3, medium: 4.5, free: 4.8 }, shcsHead: 7.0, shcsH: 4.0, cboreD: 8.0, cboreH: 4.4, btnHead: 7.6, btnH: 2.2, cskD: 8.4, cskH: 2.4 },
    { id: 'M5x0.8',    label: 'M5 × 0.80',   series: 'Coarse', d: 5.0, p: 0.80, cutTap: 4.20, formTap: 4.65, clear: { close: 5.3, medium: 5.5, free: 5.8 }, shcsHead: 8.5, shcsH: 5.0, cboreD: 9.5, cboreH: 5.4, btnHead: 9.5, btnH: 2.75, cskD: 10.4, cskH: 2.9 },
    { id: 'M6x1.0',    label: 'M6 × 1.00',   series: 'Coarse', d: 6.0, p: 1.00, cutTap: 5.00, formTap: 5.55, clear: { close: 6.4, medium: 6.6, free: 7.0 }, shcsHead: 10.0, shcsH: 6.0, cboreD: 11.0, cboreH: 6.4, btnHead: 10.5, btnH: 3.3, cskD: 12.4, cskH: 3.4 },
    { id: 'M8x1.25',   label: 'M8 × 1.25',   series: 'Coarse', d: 8.0, p: 1.25, cutTap: 6.80, formTap: 7.40, clear: { close: 8.4, medium: 9.0, free: 10.0 }, shcsHead: 13.0, shcsH: 8.0, cboreD: 14.5, cboreH: 8.6, btnHead: 14.0, btnH: 4.4, cskD: 16.4, cskH: 4.5 },
    { id: 'M10x1.5',   label: 'M10 × 1.50',  series: 'Coarse', d: 10.0, p: 1.50, cutTap: 8.50, formTap: 9.30, clear: { close: 10.5, medium: 11.0, free: 12.0 }, shcsHead: 16.0, shcsH: 10.0, cboreD: 17.5, cboreH: 10.6, btnHead: 17.5, btnH: 5.5, cskD: 20.4, cskH: 5.6 },
    { id: 'M12x1.75',  label: 'M12 × 1.75',  series: 'Coarse', d: 12.0, p: 1.75, cutTap: 10.20, formTap: 11.20, clear: { close: 13.0, medium: 13.5, free: 14.5 }, shcsHead: 18.0, shcsH: 12.0, cboreD: 20.0, cboreH: 12.6, btnHead: 21.0, btnH: 6.6, cskD: 24.4, cskH: 6.6 },
    { id: 'M14x2.0',   label: 'M14 × 2.00',  series: 'Coarse', d: 14.0, p: 2.00, cutTap: 12.00, formTap: 13.10, clear: { close: 15.0, medium: 15.5, free: 16.5 }, shcsHead: 21.0, shcsH: 14.0, cboreD: 23.0, cboreH: 14.6, btnHead: 24.5, btnH: 7.7, cskD: 27.4, cskH: 7.1 },
    { id: 'M16x2.0',   label: 'M16 × 2.00',  series: 'Coarse', d: 16.0, p: 2.00, cutTap: 14.00, formTap: 15.10, clear: { close: 17.0, medium: 17.5, free: 18.5 }, shcsHead: 24.0, shcsH: 16.0, cboreD: 26.0, cboreH: 16.6, btnHead: 28.0, btnH: 8.8, cskD: 30.4, cskH: 7.6 },
    { id: 'M20x2.5',   label: 'M20 × 2.50',  series: 'Coarse', d: 20.0, p: 2.50, cutTap: 17.50, formTap: 18.90, clear: { close: 21.0, medium: 22.0, free: 24.0 }, shcsHead: 30.0, shcsH: 20.0, cboreD: 33.0, cboreH: 20.6, btnHead: 35.0, btnH: 11.0, cskD: 36.4, cskH: 8.6 },
    { id: 'M24x3.0',   label: 'M24 × 3.00',  series: 'Coarse', d: 24.0, p: 3.00, cutTap: 21.00, formTap: 22.65, clear: { close: 25.0, medium: 26.0, free: 28.0 }, shcsHead: 36.0, shcsH: 24.0, cboreD: 39.0, cboreH: 24.6, btnHead: 42.0, btnH: 13.2, cskD: 42.4, cskH: 9.6 },
    // Common Fine Pitches
    { id: 'M6x0.75',   label: 'M6 × 0.75 (Fine)',  series: 'Fine', d: 6.0, p: 0.75, cutTap: 5.25, formTap: 5.65, clear: { close: 6.4, medium: 6.6, free: 7.0 }, shcsHead: 10.0, shcsH: 6.0, cboreD: 11.0, cboreH: 6.4, btnHead: 10.5, btnH: 3.3, cskD: 12.4, cskH: 3.4 },
    { id: 'M8x1.0',    label: 'M8 × 1.00 (Fine)',  series: 'Fine', d: 8.0, p: 1.00, cutTap: 7.00, formTap: 7.55, clear: { close: 8.4, medium: 9.0, free: 10.0 }, shcsHead: 13.0, shcsH: 8.0, cboreD: 14.5, cboreH: 8.6, btnHead: 14.0, btnH: 4.4, cskD: 16.4, cskH: 4.5 },
    { id: 'M10x1.25',  label: 'M10 × 1.25 (Fine)', series: 'Fine', d: 10.0, p: 1.25, cutTap: 8.80, formTap: 9.40, clear: { close: 10.5, medium: 11.0, free: 12.0 }, shcsHead: 16.0, shcsH: 10.0, cboreD: 17.5, cboreH: 10.6, btnHead: 17.5, btnH: 5.5, cskD: 20.4, cskH: 5.6 },
    { id: 'M12x1.25',  label: 'M12 × 1.25 (Fine)', series: 'Fine', d: 12.0, p: 1.25, cutTap: 10.80, formTap: 11.40, clear: { close: 13.0, medium: 13.5, free: 14.5 }, shcsHead: 18.0, shcsH: 12.0, cboreD: 20.0, cboreH: 12.6, btnHead: 21.0, btnH: 6.6, cskD: 24.4, cskH: 6.6 },
    { id: 'M16x1.5',   label: 'M16 × 1.50 (Fine)', series: 'Fine', d: 16.0, p: 1.50, cutTap: 14.50, formTap: 15.30, clear: { close: 17.0, medium: 17.5, free: 18.5 }, shcsHead: 24.0, shcsH: 16.0, cboreD: 26.0, cboreH: 16.6, btnHead: 28.0, btnH: 8.8, cskD: 30.4, cskH: 7.6 }
  ];

  const MATERIAL_FACTORS = {
    steel:     { label: 'Steel / Stainless', factor: 1.0 },
    aluminum:  { label: 'Aluminum Alloy', factor: 1.5 },
    cast_iron: { label: 'Cast Iron / Brass', factor: 1.5 },
    plastic:   { label: 'Engineering Plastic', factor: 2.5 }
  };

  const FIT_LABELS = {
    close: 'Close (Fine)',
    medium: 'Medium (Normal)',
    free: 'Free (Coarse)'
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

  function findThread(id) {
    for (let i = 0; i < ISO_THREADS.length; i++) {
      if (ISO_THREADS[i].id === id) return ISO_THREADS[i];
    }
    return ISO_THREADS[6]; // M6x1.0 default
  }

  function populateSelect() {
    const sel = document.getElementById('iso-size');
    if (!sel) return;
    while (sel.firstChild) sel.removeChild(sel.firstChild);

    const optCoarse = document.createElement('optgroup');
    optCoarse.label = 'ISO 261 Coarse Pitch (Standard)';
    const optFine = document.createElement('optgroup');
    optFine.label = 'ISO 261 Fine Pitch';

    ISO_THREADS.forEach(function (t) {
      const o = document.createElement('option');
      o.value = t.id;
      o.textContent = t.label;
      if (t.series === 'Fine') optFine.appendChild(o);
      else optCoarse.appendChild(o);
    });

    sel.appendChild(optCoarse);
    sel.appendChild(optFine);
    sel.value = 'M6x1.0';
  }

  function drawCrossSectionSVG(spec) {
    const svg = document.getElementById('iso-svg');
    if (!svg) return;
    while (svg.firstChild) svg.removeChild(svg.firstChild);

    const cx = 250;
    const topY = 58;
    const plate1H = 92;
    const splitY = topY + plate1H;
    const plate2H = 132;
    const botY = splitY + plate2H;

    // Normalize horizontal display widths proportionally for clean readable proportions
    const refD = spec.headType === 'countersunk' ? spec.cskD : spec.headType === 'button' ? spec.btnHead + 1.0 : spec.cboreD;
    const pxPerMm = 76 / Math.max(refD, spec.clearDia * 1.4);

    const rClear = Math.max(16, (spec.clearDia * 0.5) * pxPerMm);
    const rTap = Math.max(12, (spec.tapDrill * 0.5) * pxPerMm);
    const rMajor = Math.max(14, (spec.d * 0.5) * pxPerMm);
    const rHead = Math.max(rClear + 10, (spec.pocketDia * 0.5) * pxPerMm);
    const hHead = Math.max(22, Math.min(plate1H - 22, spec.pocketDepth * pxPerMm * 1.15));

    const plateLeft = 72;
    const plateRight = 428;

    // Subtle background & hatch pattern
    const defs = svgEl('defs');
    const pat1 = svgEl('pattern', { id: 'hatchTop', width: 8, height: 8, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' });
    pat1.appendChild(svgEl('line', { x1: 0, y1: 0, x2: 0, y2: 8, stroke: 'rgba(56,189,248,0.18)', 'stroke-width': 1.2 }));
    const pat2 = svgEl('pattern', { id: 'hatchBot', width: 8, height: 8, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(-45)' });
    pat2.appendChild(svgEl('line', { x1: 0, y1: 0, x2: 0, y2: 8, stroke: 'rgba(52,211,153,0.18)', 'stroke-width': 1.2 }));
    defs.appendChild(pat1);
    defs.appendChild(pat2);
    svg.appendChild(defs);

    // Top plate (left & right cross-section around clearance + head pocket)
    let leftTopPath, rightTopPath;
    if (spec.headType === 'countersunk') {
      const cskH = Math.min(plate1H - 18, Math.max(24, rHead - rClear));
      leftTopPath = 'M ' + plateLeft + ' ' + topY +
        ' H ' + (cx - rHead) +
        ' L ' + (cx - rClear) + ' ' + (topY + cskH) +
        ' V ' + splitY +
        ' H ' + plateLeft + ' Z';
      rightTopPath = 'M ' + plateRight + ' ' + topY +
        ' H ' + (cx + rHead) +
        ' L ' + (cx + rClear) + ' ' + (topY + cskH) +
        ' V ' + splitY +
        ' H ' + plateRight + ' Z';
    } else if (spec.headType === 'socket_cap') {
      leftTopPath = 'M ' + plateLeft + ' ' + topY +
        ' H ' + (cx - rHead) +
        ' V ' + (topY + hHead) +
        ' H ' + (cx - rClear) +
        ' V ' + splitY +
        ' H ' + plateLeft + ' Z';
      rightTopPath = 'M ' + plateRight + ' ' + topY +
        ' H ' + (cx + rHead) +
        ' V ' + (topY + hHead) +
        ' H ' + (cx + rClear) +
        ' V ' + splitY +
        ' H ' + plateRight + ' Z';
    } else {
      // Button head sits proud on top surface (with optional clearance zone)
      leftTopPath = 'M ' + plateLeft + ' ' + topY +
        ' H ' + (cx - rClear) +
        ' V ' + splitY +
        ' H ' + plateLeft + ' Z';
      rightTopPath = 'M ' + plateRight + ' ' + topY +
        ' H ' + (cx + rClear) +
        ' V ' + splitY +
        ' H ' + plateRight + ' Z';
    }

    svg.appendChild(svgEl('path', { d: leftTopPath, fill: 'url(#hatchTop)', stroke: '#38bdf8', 'stroke-width': 1.6 }));
    svg.appendChild(svgEl('path', { d: rightTopPath, fill: 'url(#hatchTop)', stroke: '#38bdf8', 'stroke-width': 1.6 }));

    // Button head outline sitting on top plate
    if (spec.headType === 'button') {
      const bh = 22;
      const dBtn = 'M ' + (cx - rHead) + ' ' + topY +
        ' Q ' + (cx - rHead) + ' ' + (topY - bh) + ' ' + cx + ' ' + (topY - bh) +
        ' Q ' + (cx + rHead) + ' ' + (topY - bh) + ' ' + (cx + rHead) + ' ' + topY + ' Z';
      svg.appendChild(svgEl('path', { d: dBtn, fill: 'rgba(148,163,184,0.16)', stroke: '#9aa3b8', 'stroke-width': 1.4, 'stroke-dasharray': '4 3' }));
    }

    // Bottom tapped plate around blind tap drill hole (with 118 deg cone)
    const threadH = 74;
    const drillH = 102;
    const coneH = Math.max(8, rTap * 0.6);
    const leftBotPath = 'M ' + plateLeft + ' ' + splitY +
      ' H ' + (cx - rTap) +
      ' V ' + (splitY + drillH) +
      ' L ' + cx + ' ' + (splitY + drillH + coneH) +
      ' L ' + (cx + rTap) + ' ' + (splitY + drillH) +
      ' V ' + splitY +
      ' H ' + plateRight +
      ' V ' + botY +
      ' H ' + plateLeft + ' Z';
    svg.appendChild(svgEl('path', { d: leftBotPath, fill: 'url(#hatchBot)', stroke: '#34d399', 'stroke-width': 1.6 }));

    // Dashed major thread diameter lines in tapped plate
    svg.appendChild(svgEl('line', { x1: cx - rMajor, y1: splitY, x2: cx - rMajor, y2: splitY + threadH, stroke: '#fbbf24', 'stroke-width': 1.4, 'stroke-dasharray': '4 3' }));
    svg.appendChild(svgEl('line', { x1: cx + rMajor, y1: splitY, x2: cx + rMajor, y2: splitY + threadH, stroke: '#fbbf24', 'stroke-width': 1.4, 'stroke-dasharray': '4 3' }));
    svg.appendChild(svgEl('line', { x1: cx - rMajor, y1: splitY + threadH, x2: cx + rMajor, y2: splitY + threadH, stroke: '#fbbf24', 'stroke-width': 1.1, 'stroke-dasharray': '3 3' }));

    // Centerline
    svg.appendChild(svgEl('line', { x1: cx, y1: 18, x2: cx, y2: botY + 14, stroke: 'rgba(255,255,255,0.28)', 'stroke-width': 1, 'stroke-dasharray': '8 4 2 4' }));

    // Dimension Callouts
    // 1. Head / Counterbore / Countersink callout at top
    const dimTopY = spec.headType === 'button' ? 22 : 34;
    svg.appendChild(svgEl('line', { x1: cx - rHead, y1: dimTopY, x2: cx + rHead, y2: dimTopY, stroke: '#bae6fd', 'stroke-width': 1.2 }));
    svg.appendChild(svgEl('line', { x1: cx - rHead, y1: dimTopY - 4, x2: cx - rHead, y2: topY - 4, stroke: 'rgba(186,230,253,0.45)', 'stroke-width': 1 }));
    svg.appendChild(svgEl('line', { x1: cx + rHead, y1: dimTopY - 4, x2: cx + rHead, y2: topY - 4, stroke: 'rgba(186,230,253,0.45)', 'stroke-width': 1 }));
    const headDimText = spec.headType === 'countersunk'
      ? '90° CSK Ø' + spec.cskD.toFixed(1) + ' mm'
      : spec.headType === 'socket_cap'
        ? 'CBORE Ø' + spec.cboreD.toFixed(1) + ' × ' + spec.cboreH.toFixed(1) + ' mm'
        : 'BTN HEAD Ø' + spec.btnHead.toFixed(1) + ' × ' + spec.btnH.toFixed(1) + ' mm';
    svg.appendChild(svgEl('text', {
      x: cx, y: dimTopY - 7, fill: '#bae6fd', 'font-family': 'JetBrains Mono, monospace',
      'font-size': 11, 'text-anchor': 'middle', 'font-weight': 600
    }, headDimText));

    // 2. Clearance hole callout (right side top plate)
    const clY = topY + plate1H - 18;
    svg.appendChild(svgEl('line', { x1: cx + rClear, y1: clY, x2: plateRight + 16, y2: clY, stroke: '#38bdf8', 'stroke-width': 1.1 }));
    svg.appendChild(svgEl('text', {
      x: plateRight + 20, y: clY + 4, fill: '#7dd3fc', 'font-family': 'JetBrains Mono, monospace',
      'font-size': 11, 'font-weight': 600
    }, 'Clear Ø' + spec.clearDia.toFixed(1)));

    // 3. Thread engagement callout (right side bottom plate)
    const engX = plateRight + 24;
    svg.appendChild(svgEl('line', { x1: engX, y1: splitY, x2: engX, y2: splitY + threadH, stroke: '#fbbf24', 'stroke-width': 1.3 }));
    svg.appendChild(svgEl('line', { x1: plateRight + 4, y1: splitY, x2: engX + 5, y2: splitY, stroke: 'rgba(251,191,36,0.5)', 'stroke-width': 1 }));
    svg.appendChild(svgEl('line', { x1: plateRight + 4, y1: splitY + threadH, x2: engX + 5, y2: splitY + threadH, stroke: 'rgba(251,191,36,0.5)', 'stroke-width': 1 }));
    svg.appendChild(svgEl('text', {
      x: engX + 8, y: splitY + threadH * 0.5 - 3, fill: '#fde68a', 'font-family': 'JetBrains Mono, monospace',
      'font-size': 11, 'font-weight': 600
    }, 'Min Eng.'));
    svg.appendChild(svgEl('text', {
      x: engX + 8, y: splitY + threadH * 0.5 + 11, fill: '#fde68a', 'font-family': 'JetBrains Mono, monospace',
      'font-size': 11, 'font-weight': 600
    }, spec.minEngage.toFixed(1) + ' mm'));

    // 4. Tap drill callout (left side bottom plate)
    const tapY = splitY + drillH - 12;
    svg.appendChild(svgEl('line', { x1: plateLeft - 14, y1: tapY, x2: cx - rTap, y2: tapY, stroke: '#34d399', 'stroke-width': 1.1 }));
    svg.appendChild(svgEl('text', {
      x: 12, y: tapY - 4, fill: '#a7f3d0', 'font-family': 'JetBrains Mono, monospace',
      'font-size': 10.5, 'font-weight': 600
    }, 'Tap Drill'));
    svg.appendChild(svgEl('text', {
      x: 12, y: tapY + 10, fill: '#34d399', 'font-family': 'JetBrains Mono, monospace',
      'font-size': 11, 'font-weight': 600
    }, 'Ø' + spec.tapDrill.toFixed(2)));

    // 5. Part labels
    svg.appendChild(svgEl('text', {
      x: plateLeft + 10, y: topY + 20, fill: '#9aa3b8', 'font-family': 'JetBrains Mono, monospace', 'font-size': 10
    }, 'TOP PLATE (CLEARANCE)'));
    svg.appendChild(svgEl('text', {
      x: plateLeft + 10, y: splitY + 20, fill: '#9aa3b8', 'font-family': 'JetBrains Mono, monospace', 'font-size': 10
    }, 'BASE (' + spec.matLabel.toUpperCase() + ')'));
    svg.appendChild(svgEl('text', {
      x: cx, y: botY + 26, fill: '#677086', 'font-family': 'JetBrains Mono, monospace',
      'font-size': 10.5, 'text-anchor': 'middle'
    }, spec.label + ' · Blind Drill Depth ≥ ' + spec.blindDrillDepth.toFixed(1) + ' mm'));
  }

  function renderReferenceTable(activeId) {
    const tbody = document.getElementById('iso-table-body');
    if (!tbody) return;
    while (tbody.firstChild) tbody.removeChild(tbody.firstChild);

    ISO_THREADS.forEach(function (t) {
      const tr = document.createElement('tr');
      tr.className = 'clickable' + (t.id === activeId ? ' selected' : '');
      tr.addEventListener('click', function () {
        document.getElementById('iso-size').value = t.id;
        update();
      });

      const cells = [
        { text: t.label, cls: '' },
        { text: t.cutTap.toFixed(2) + ' mm', cls: 'win' },
        { text: t.formTap.toFixed(2) + ' mm', cls: 'accent' },
        { text: t.clear.close.toFixed(1) + ' mm', cls: '' },
        { text: t.clear.medium.toFixed(1) + ' mm', cls: 'accent' },
        { text: t.clear.free.toFixed(1) + ' mm', cls: '' },
        { text: 'Ø' + t.cboreD.toFixed(1) + ' × ' + t.cboreH.toFixed(1) + ' mm', cls: '' }
      ];
      cells.forEach(function (c) {
        const td = document.createElement('td');
        if (c.cls) td.className = c.cls;
        td.textContent = c.text;
        tr.appendChild(td);
      });
      tbody.appendChild(tr);
    });
  }

  function update() {
    const sizeId = document.getElementById('iso-size').value;
    const fitKey = document.getElementById('iso-fit').value;
    const headType = document.getElementById('iso-head').value;
    const matKey = document.getElementById('iso-mat').value;
    const tapType = document.getElementById('iso-tap').value;

    const t = findThread(sizeId);
    const mat = MATERIAL_FACTORS[matKey] || MATERIAL_FACTORS.aluminum;
    const tapDrill = tapType === 'forming' ? t.formTap : t.cutTap;
    const clearDia = t.clear[fitKey] || t.clear.medium;
    const minEngage = t.d * mat.factor;
    const blindDrillDepth = minEngage + 3.0 * t.p;
    // ISO 68-1 pitch diameter d2 = D - 0.64952*P, minor diameter d1 = D - 1.08253*P
    const pitchDia = t.d - 0.64952 * t.p;
    const minorDia = t.d - 1.08253 * t.p;

    let pocketTitle = 'Counterbore Pocket';
    let pocketText = 'Ø' + t.cboreD.toFixed(1) + ' × ' + t.cboreH.toFixed(1) + ' mm';
    let headSubText = 'ISO 4762 SHCS head Ø' + t.shcsHead.toFixed(1) + ' × ' + t.shcsH.toFixed(1) + ' mm';
    let pocketDia = t.cboreD;
    let pocketDepth = t.cboreH;

    if (headType === 'button') {
      pocketTitle = 'Button Head Envelope';
      pocketText = 'Ø' + t.btnHead.toFixed(1) + ' × ' + t.btnH.toFixed(1) + ' mm';
      headSubText = 'ISO 7380 button head (flush clearance Ø' + (t.btnHead + 1.0).toFixed(1) + ' mm)';
      pocketDia = t.btnHead + 1.0;
      pocketDepth = t.btnH;
    } else if (headType === 'countersunk') {
      pocketTitle = '90° Countersink';
      pocketText = 'Ø' + t.cskD.toFixed(1) + ' × 90°';
      headSubText = 'ISO 10642 flat head depth ' + t.cskH.toFixed(1) + ' mm';
      pocketDia = t.cskD;
      pocketDepth = t.cskH;
    }

    document.getElementById('iso-series-badge').textContent = t.series + ' Pitch';
    document.getElementById('iso-tap-drill').textContent = tapDrill.toFixed(2) + ' mm';
    document.getElementById('iso-tap-sub').textContent = tapType === 'forming'
      ? 'Chipless roll-forming tap (cut tap: ' + t.cutTap.toFixed(2) + ' mm)'
      : '75% cut thread (forming tap: ' + t.formTap.toFixed(2) + ' mm)';

    document.getElementById('iso-clearance').textContent = clearDia.toFixed(1) + ' mm';
    document.getElementById('iso-clear-sub').textContent = 'ISO 273 ' + (FIT_LABELS[fitKey] || 'Medium') + ' fit';

    document.getElementById('iso-cbore-label').textContent = pocketTitle;
    document.getElementById('iso-cbore').textContent = pocketText;
    document.getElementById('iso-head-sub').textContent = headSubText;

    document.getElementById('iso-engage').textContent = minEngage.toFixed(1) + ' mm';
    document.getElementById('iso-engage-sub').textContent = mat.factor.toFixed(1) + '×D in ' + mat.label + ' · Drill ≥ ' + blindDrillDepth.toFixed(1) + ' mm';

    document.getElementById('iso-pitch').textContent = t.p.toFixed(2) + ' mm';
    document.getElementById('iso-minor-sub').textContent = 'Major Ø' + t.d.toFixed(1) + ' · Pitch Ø' + pitchDia.toFixed(2) + ' · Minor Ø' + minorDia.toFixed(2);

    document.getElementById('iso-all-fits').textContent =
      t.clear.close.toFixed(1) + ' / ' + t.clear.medium.toFixed(1) + ' / ' + t.clear.free.toFixed(1) + ' mm';

    // ZeroPart JSON Hole Snippet
    const headSpecJson = headType === 'countersunk'
      ? { type: 'countersink', angle_deg: 90, diameter_mm: t.cskD, depth_mm: t.cskH }
      : headType === 'socket_cap'
        ? { type: 'counterbore', diameter_mm: t.cboreD, depth_mm: t.cboreH, fastener_head_mm: t.shcsHead }
        : { type: 'button_head_clearance', diameter_mm: Number((t.btnHead + 1.0).toFixed(1)), head_height_mm: t.btnH };

    const snippet = {
      feature: 'iso_metric_hole',
      standard: 'ISO 261 / ISO 273',
      thread: t.id,
      pitch_mm: t.p,
      tap_type: tapType,
      tap_drill_mm: tapDrill,
      clearance_fit: fitKey,
      clearance_dia_mm: clearDia,
      head_pocket: headSpecJson,
      base_material: matKey,
      min_engagement_mm: Number(minEngage.toFixed(2)),
      blind_drill_depth_mm: Number(blindDrillDepth.toFixed(2))
    };
    document.getElementById('iso-json-code').textContent = JSON.stringify(snippet, null, 2);

    drawCrossSectionSVG({
      label: t.label,
      d: t.d,
      p: t.p,
      tapDrill: tapDrill,
      clearDia: clearDia,
      headType: headType,
      cboreD: t.cboreD,
      cboreH: t.cboreH,
      btnHead: t.btnHead,
      btnH: t.btnH,
      cskD: t.cskD,
      cskH: t.cskH,
      pocketDia: pocketDia,
      pocketDepth: pocketDepth,
      minEngage: minEngage,
      blindDrillDepth: blindDrillDepth,
      matLabel: mat.label
    });

    renderReferenceTable(t.id);
  }

  function init() {
    if (!document.getElementById('iso-size')) return;
    populateSelect();
    ['iso-size', 'iso-fit', 'iso-head', 'iso-mat', 'iso-tap'].forEach(function (id) {
      document.getElementById(id).addEventListener('change', update);
    });
    update();
  }

  document.addEventListener('DOMContentLoaded', init);
})();
