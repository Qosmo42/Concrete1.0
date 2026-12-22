// Strada HUD: Circular Alpine Minimap + Radial Tachometer/Speedometer + Contextual Alerts

function polarToCartesian(cx, cy, r, angleDeg) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

function describeArc(cx, cy, r, startAngle, endAngle) {
  const start = polarToCartesian(cx, cy, r, endAngle);
  const end = polarToCartesian(cx, cy, r, startAngle);
  const largeArc = endAngle - startAngle <= 180 ? '0' : '1';
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArc} 0 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

export function createHUD() {
  const mmCanvas = document.getElementById('minimap-canvas');
  const mmCtx = mmCanvas.getContext('2d');
  const speedEl = document.getElementById('hud-speed');
  const gearEl = document.getElementById('hud-gear');
  const unitEl = document.getElementById('hud-unit');
  const modeLabelEl = document.getElementById('hud-mode-label');
  const transBtnEl = document.getElementById('hud-trans-btn');
  const modeStatEl = document.getElementById('hud-mode-stat');
  const destNameEl = document.getElementById('hud-dest-name');
  const destDistEl = document.getElementById('hud-dest-dist');
  const alertEl = document.getElementById('hud-alert');
  const alertTitleEl = document.getElementById('hud-alert-title');
  const alertSubEl = document.getElementById('hud-alert-sub');
  const tachTrack = document.getElementById('tach-track');
  const tachActive = document.getElementById('tach-active');
  const tachTicks = document.getElementById('tach-ticks');

  const startAng = -135;
  const sweepAng = 270;
  tachTrack.setAttribute('d', describeArc(110, 110, 86, startAng, startAng + sweepAng));

  // Build radial tachometer ticks 0..9
  const maxTick = 9;
  for (let i = 0; i <= maxTick * 2; i++) {
    const isMajor = i % 2 === 0;
    const frac = i / (maxTick * 2);
    const ang = startAng + frac * sweepAng;
    const p1 = polarToCartesian(110, 110, isMajor ? 74 : 79, ang);
    const p2 = polarToCartesian(110, 110, 83, ang);
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    line.setAttribute('x1', p1.x);
    line.setAttribute('y1', p1.y);
    line.setAttribute('x2', p2.x);
    line.setAttribute('y2', p2.y);
    line.setAttribute('stroke', frac > 0.82 ? '#ff4633' : 'rgba(255,255,255,0.7)');
    line.setAttribute('stroke-width', isMajor ? '2' : '1');
    tachTicks.appendChild(line);

    if (isMajor) {
      const lp = polarToCartesian(110, 110, 62, ang);
      const txt = document.createElementNS('http://www.w3.org/2000/svg', 'text');
      txt.setAttribute('x', lp.x);
      txt.setAttribute('y', lp.y + 4);
      txt.setAttribute('fill', frac > 0.82 ? '#ff6452' : 'rgba(235,240,245,0.85)');
      txt.setAttribute('font-size', '11');
      txt.setAttribute('font-weight', '600');
      txt.setAttribute('text-anchor', 'middle');
      txt.setAttribute('font-family', 'Inter, sans-serif');
      txt.textContent = String(i / 2);
      tachTicks.appendChild(txt);
    }
  }

  let flashTimeout = null;
  function flashAlert(title, sub, isGood = false, durationMs = 2600) {
    alertTitleEl.textContent = title;
    alertSubEl.textContent = sub;
    alertEl.classList.toggle('good', isGood);
    alertEl.classList.remove('hidden');
    clearTimeout(flashTimeout);
    flashTimeout = setTimeout(() => {
      alertEl.classList.add('hidden');
    }, durationMs);
  }

  function updateMinimap(world, carState, rivals = []) {
    const w = mmCanvas.width;
    const h = mmCanvas.height;
    const cx = w / 2;
    const cy = h * 0.56;
    const scale = 0.72;

    mmCtx.clearRect(0, 0, w, h);
    mmCtx.save();
    mmCtx.beginPath();
    mmCtx.arc(w / 2, h / 2, w / 2 - 2, 0, Math.PI * 2);
    mmCtx.clip();

    // Subtle dark alpine topographic backdrop
    mmCtx.fillStyle = 'rgba(18, 25, 27, 0.72)';
    mmCtx.fillRect(0, 0, w, h);

    // Rotate map relative to player heading so UP is always ahead!
    mmCtx.translate(cx, cy);
    mmCtx.rotate(carState.heading - Math.PI);

    const toLocal = (pt) => ({
      x: -(pt.x - carState.pos.x) * scale,
      y: -(pt.z - carState.pos.z) * scale
    });

    // River ribbon along the right edge
    mmCtx.strokeStyle = 'rgba(42, 134, 148, 0.65)';
    mmCtx.lineWidth = 7;
    mmCtx.lineCap = 'round';
    mmCtx.lineJoin = 'round';
    mmCtx.beginPath();
    for (let i = 0; i <= world.frames.length; i += 4) {
      const f = world.frames[i % world.frames.length];
      const rp = toLocal(f.pos.clone().addScaledVector(f.right, 10));
      if (i === 0) mmCtx.moveTo(rp.x, rp.y);
      else mmCtx.lineTo(rp.x, rp.y);
    }
    mmCtx.stroke();

    // Full road loop
    mmCtx.strokeStyle = 'rgba(210, 218, 224, 0.78)';
    mmCtx.lineWidth = 4.5;
    mmCtx.beginPath();
    for (let i = 0; i <= world.frames.length; i += 3) {
      const f = world.frames[i % world.frames.length];
      const p = toLocal(f.pos);
      if (i === 0) mmCtx.moveTo(p.x, p.y);
      else mmCtx.lineTo(p.x, p.y);
    }
    mmCtx.stroke();

    // Active amber route ribbon ahead of the player (~240m)
    mmCtx.strokeStyle = '#f4b631';
    mmCtx.lineWidth = 6.5;
    mmCtx.beginPath();
    for (let d = 0; d <= 260; d += 8) {
      const s = world.sampleTrack(carState.trackDist + d);
      const p = toLocal(s.pos);
      if (d === 0) mmCtx.moveTo(p.x, p.y);
      else mmCtx.lineTo(p.x, p.y);
    }
    mmCtx.stroke();

    // Checkpoint diamonds
    world.checkpoints.forEach((cp) => {
      const s = world.sampleTrack(cp.s * world.trackLength);
      const p = toLocal(s.pos);
      mmCtx.fillStyle = '#f4b631';
      mmCtx.beginPath();
      mmCtx.arc(p.x, p.y, 4.5, 0, Math.PI * 2);
      mmCtx.fill();
    });

    // AI Rival dots (Road Race mode)
    rivals.forEach((r) => {
      const p = toLocal(r.pos);
      mmCtx.fillStyle = r.color || '#ff4d3d';
      mmCtx.beginPath();
      mmCtx.arc(p.x, p.y, 5, 0, Math.PI * 2);
      mmCtx.fill();
      mmCtx.strokeStyle = '#fff';
      mmCtx.lineWidth = 1.5;
      mmCtx.stroke();
    });

    mmCtx.restore();

    // North compass dot orbiting edge
    const nAng = -carState.heading + Math.PI / 2;
    const nx = w / 2 + Math.cos(nAng) * (w / 2 - 14);
    const ny = h / 2 + Math.sin(nAng) * (h / 2 - 14);
    mmCtx.fillStyle = '#111618';
    mmCtx.beginPath();
    mmCtx.arc(nx, ny, 9.5, 0, Math.PI * 2);
    mmCtx.fill();
    mmCtx.strokeStyle = '#fff';
    mmCtx.lineWidth = 1.4;
    mmCtx.stroke();
    mmCtx.fillStyle = '#fff';
    mmCtx.font = 'bold 10px Inter, sans-serif';
    mmCtx.textAlign = 'center';
    mmCtx.textBaseline = 'middle';
    mmCtx.fillText('N', nx, ny + 0.5);

    // Player chevron arrow centered
    mmCtx.save();
    mmCtx.translate(cx, cy);
    mmCtx.fillStyle = '#ffffff';
    mmCtx.strokeStyle = '#0c1012';
    mmCtx.lineWidth = 2;
    mmCtx.beginPath();
    mmCtx.moveTo(0, -11);
    mmCtx.lineTo(7.5, 8);
    mmCtx.lineTo(0, 4);
    mmCtx.lineTo(-7.5, 8);
    mmCtx.closePath();
    mmCtx.fill();
    mmCtx.stroke();
    mmCtx.restore();
  }

  let lastMinimapTime = 0;
  function update(world, carState, { mode, units, rivals, racePosText, timerText, manualGears }) {
    const mph = Math.abs(carState.speedMs) * 2.23694;
    const dispSpeed = units === 'kmh' ? mph * 1.60934 : mph;
    speedEl.textContent = String(Math.round(dispSpeed));
    unitEl.textContent = units === 'kmh' ? 'KM/H' : 'MPH';
    gearEl.textContent = carState.gear === -1 ? 'R' : carState.gear === 0 ? 'N' : String(carState.gear);
    gearEl.classList.toggle('redline', carState.rpm > carState.spec.redlineRpm * 0.92);
    if (transBtnEl) {
      transBtnEl.textContent = manualGears ? 'MANUAL' : 'AUTO';
      transBtnEl.classList.toggle('manual', !!manualGears);
    }

    const rpmFrac = Math.max(0.02, Math.min(1, carState.rpm / (carState.spec.redlineRpm * 1.08)));
    tachActive.setAttribute('d', describeArc(110, 110, 86, startAng, startAng + rpmFrac * sweepAng));

    modeLabelEl.textContent = mode === 'race' ? 'ROAD RACE' : mode === 'timetrial' ? 'TIME TRIAL' : 'TOUR';

    // Next destination calculation
    const curFrac = carState.trackDist / world.trackLength;
    let nextCp = world.checkpoints.find((c) => c.s > curFrac) || world.checkpoints[0];
    let distM = (nextCp.s - curFrac) * world.trackLength;
    if (distM < 0) distM += world.trackLength;
    const distDisp = units === 'kmh' ? `${(distM / 1000).toFixed(1)} km` : `${(distM / 1609.34).toFixed(1)} mi`;
    destNameEl.textContent = nextCp.name;
    destDistEl.textContent = distDisp;

    // Mode live stat badge
    if (mode === 'race' && racePosText) {
      modeStatEl.classList.remove('hidden');
      modeStatEl.textContent = racePosText;
    } else if (mode === 'timetrial' && timerText) {
      modeStatEl.classList.remove('hidden');
      modeStatEl.textContent = timerText;
    } else {
      modeStatEl.classList.add('hidden');
    }

    // Persistent Wheel Damage alert (matching screenshot 1!) if damaged and no transient flash active
    if (carState.damage > 30 && !flashTimeout) {
      alertTitleEl.textContent = 'Wheel damage';
      alertSubEl.textContent = 'Press R to repair';
      alertEl.classList.remove('good');
      alertEl.classList.remove('hidden');
    } else if (carState.damage <= 30 && !flashTimeout) {
      alertEl.classList.add('hidden');
    }

    // Throttle 2D minimap redraw to ~15 FPS (huge CPU savings on low-end PCs!)
    const now = performance.now();
    if (now - lastMinimapTime > 66) {
      lastMinimapTime = now;
      updateMinimap(world, carState, rivals);
    }
  }

  return {
    update,
    flashAlert: (title, sub, isGood = false, ms = 2600) => {
      alertTitleEl.textContent = title;
      alertSubEl.textContent = sub;
      alertEl.classList.toggle('good', isGood);
      alertEl.classList.remove('hidden');
      clearTimeout(flashTimeout);
      flashTimeout = setTimeout(() => {
        flashTimeout = null;
        alertEl.classList.add('hidden');
      }, ms);
    }
  };
}
