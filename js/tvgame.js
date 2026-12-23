import * as THREE from 'three';

// An original side-scrolling game paused on the living room TV ("Kiwi Quest"):
// a round kiwi on floating grassy islands at golden hour, drawn on a canvas.
export function buildTVGame() {
  const W = 1280, H = 726, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  const R = (a, b) => a + Math.random() * (b - a);
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  // sky
  let gr = g.createLinearGradient(0, 0, 0, H);
  gr.addColorStop(0, '#2b3f7a'); gr.addColorStop(0.45, '#c7658a'); gr.addColorStop(0.75, '#f6b36b'); gr.addColorStop(1, '#ffe3a3');
  g.fillStyle = gr; g.fillRect(0, 0, W, H);
  // sun
  gr = g.createRadialGradient(900, 420, 10, 900, 420, 220); gr.addColorStop(0, 'rgba(255,245,200,1)'); gr.addColorStop(0.25, 'rgba(255,220,150,0.8)'); gr.addColorStop(1, 'rgba(255,200,120,0)');
  g.fillStyle = gr; g.fillRect(0, 0, W, H);
  g.fillStyle = '#fff4cf'; g.beginPath(); g.arc(900, 420, 58, 0, 7); g.fill();
  // clouds
  const cloud = (x, y, s, a) => { g.fillStyle = `rgba(255,236,230,${a})`; for (const [dx, dy, r] of [[0, 0, 40], [45, -18, 48], [95, 0, 38], [50, 12, 42]]) { g.beginPath(); g.arc(x + dx * s, y + dy * s, r * s, 0, 7); g.fill(); } };
  cloud(120, 130, 1.1, 0.55); cloud(520, 90, 0.8, 0.45); cloud(1040, 170, 1.3, 0.5); cloud(760, 250, 0.6, 0.4);
  // mountain layers
  const ridge = (base, amp, col, step) => { g.fillStyle = col; g.beginPath(); g.moveTo(0, H); let y = base;
    for (let x = 0; x <= W + step; x += step) { y = base - amp * (0.5 + 0.5 * Math.sin(x * 0.006 + base) * Math.cos(x * 0.013)) - rnd() * amp * 0.25; g.lineTo(x, y); }
    g.lineTo(W, H); g.fill(); };
  ridge(520, 190, '#8a5d86', 40); ridge(580, 140, '#6a4a78', 30); ridge(640, 90, '#4a3868', 24);
  // water at the bottom
  gr = g.createLinearGradient(0, 640, 0, H); gr.addColorStop(0, '#5a6fa6'); gr.addColorStop(1, '#2c3566'); g.fillStyle = gr; g.fillRect(0, 640, W, H - 640);
  g.strokeStyle = 'rgba(255,220,170,0.5)'; g.lineWidth = 3; for (let i = 0; i < 18; i++) { const x = 820 + R(-90, 90), y = R(650, 715); g.beginPath(); g.moveTo(x - R(10, 40), y); g.lineTo(x + R(10, 40), y); g.stroke(); }

  // floating islands
  const island = (x, y, w) => {
    g.fillStyle = '#7a4f35'; g.beginPath(); g.moveTo(x, y + 18); g.quadraticCurveTo(x + w * 0.5, y + w * 0.55, x + w, y + 18); g.fill();
    g.fillStyle = '#5c3a28'; g.beginPath(); g.moveTo(x + w * 0.25, y + 30); g.quadraticCurveTo(x + w * 0.5, y + w * 0.4, x + w * 0.75, y + 30); g.fill();
    gr = g.createLinearGradient(0, y - 6, 0, y + 24); gr.addColorStop(0, '#9be070'); gr.addColorStop(1, '#4f9a3a');
    g.fillStyle = gr; g.beginPath(); g.moveTo(x - 6, y + 20); g.quadraticCurveTo(x - 4, y - 8, x + 20, y - 6); g.lineTo(x + w - 20, y - 6); g.quadraticCurveTo(x + w + 4, y - 8, x + w + 6, y + 20); g.closePath(); g.fill();
    g.fillStyle = '#b8f08a'; for (let i = 0; i < w / 14; i++) { const gx = x + 8 + i * 14; g.beginPath(); g.moveTo(gx, y - 4); g.lineTo(gx + 4, y - 14 - rnd() * 6); g.lineTo(gx + 8, y - 4); g.fill(); }
  };
  island(40, 560, 330); island(430, 470, 210); island(720, 380, 170); island(980, 520, 260);
  // fern on the far island
  const fern = (x, y, s) => { g.strokeStyle = '#2f6e2c'; g.lineWidth = 3 * s; for (let k = -3; k <= 3; k++) { g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + k * 10 * s, y - 40 * s, x + k * 22 * s, y - 30 * s - Math.abs(k) * 2); g.stroke(); } };
  fern(1180, 512, 1.1); fern(110, 552, 0.9); fern(560, 462, 0.8);
  // golden fern-leaf tokens
  const token = (x, y) => { g.save(); g.translate(x, y); g.fillStyle = '#ffd34d'; g.strokeStyle = '#b07a12'; g.lineWidth = 3;
    g.beginPath(); g.arc(0, 0, 15, 0, 7); g.fill(); g.stroke(); g.strokeStyle = '#b07a12'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, 9); g.lineTo(0, -9);
    for (let k = -1; k <= 1; k += 2) for (let j = 0; j < 3; j++) { g.moveTo(0, 5 - j * 6); g.lineTo(k * 7, 1 - j * 6); } g.stroke(); g.restore(); };
  for (const [x, y] of [[480, 420], [530, 400], [580, 420], [760, 330], [800, 312], [840, 330], [1050, 470], [1100, 455]]) token(x, y);
  // a snail enemy on the right island
  g.fillStyle = '#d58b5a'; g.beginPath(); g.ellipse(1120, 506, 26, 8, 0, 0, 7); g.fill();
  g.fillStyle = '#7d4bb3'; g.beginPath(); g.arc(1112, 488, 20, 0, 7); g.fill(); g.strokeStyle = '#c9a3ef'; g.lineWidth = 3; g.beginPath(); g.arc(1112, 488, 11, 0, 5); g.stroke();
  g.fillStyle = '#222'; g.beginPath(); g.arc(1144, 494, 3, 0, 7); g.fill();

  // the kiwi hero, mid jump between islands
  g.save(); g.translate(360, 455); g.rotate(-0.12);
  g.strokeStyle = '#e3a33b'; g.lineWidth = 6; g.lineCap = 'round'; g.beginPath(); g.moveTo(-10, 38); g.lineTo(-18, 64); g.moveTo(14, 38); g.lineTo(22, 60); g.stroke();
  gr = g.createRadialGradient(-12, -14, 8, 0, 0, 50); gr.addColorStop(0, '#a77a4e'); gr.addColorStop(1, '#5d3e22');
  g.fillStyle = gr; g.beginPath(); g.ellipse(0, 0, 50, 42, 0, 0, 7); g.fill();
  g.strokeStyle = 'rgba(40,25,10,0.35)'; g.lineWidth = 2; for (let i = 0; i < 14; i++) { const a = R(0, 6.28), r = R(10, 38); g.beginPath(); g.moveTo(Math.cos(a) * r, Math.sin(a) * r); g.lineTo(Math.cos(a) * r - 6, Math.sin(a) * r + 6); g.stroke(); }
  g.strokeStyle = '#f0c27a'; g.lineWidth = 5; g.beginPath(); g.moveTo(40, -16); g.quadraticCurveTo(70, -6, 92, 18); g.stroke();
  g.fillStyle = '#fff'; g.beginPath(); g.arc(28, -18, 9, 0, 7); g.fill(); g.fillStyle = '#111'; g.beginPath(); g.arc(31, -18, 5, 0, 7); g.fill();
  g.fillStyle = '#fff'; g.beginPath(); g.arc(33, -20, 1.8, 0, 7); g.fill();
  g.fillStyle = '#d93b3b'; g.beginPath(); g.moveTo(-36, -30); g.quadraticCurveTo(-10, -52, 20, -38); g.lineTo(-30, -18); g.fill();   // red bandana
  g.fillRect(-58, -30, 24, 7);
  g.restore();
  // motion puffs
  g.fillStyle = 'rgba(255,255,255,0.6)'; for (const [x, y, r] of [[290, 520, 10], [270, 535, 7], [255, 545, 5]]) { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }

  // HUD
  const pill = (x, y, w, h) => { g.beginPath(); g.roundRect(x, y, w, h, h / 2); g.fill(); };
  g.fillStyle = 'rgba(20,16,40,0.55)'; pill(30, 26, 270, 54); pill(W - 250, 26, 220, 54);
  for (let i = 0; i < 3; i++) { const x = 62 + i * 40, y = 53; g.fillStyle = i < 2 ? '#ff5d6c' : 'rgba(255,255,255,0.25)'; g.beginPath(); g.moveTo(x, y + 12); g.bezierCurveTo(x - 22, y - 2, x - 10, y - 18, x, y - 6); g.bezierCurveTo(x + 10, y - 18, x + 22, y - 2, x, y + 12); g.fill(); }
  token(W - 210, 53); g.fillStyle = '#fff'; g.font = 'bold 30px system-ui, sans-serif'; g.textBaseline = 'middle'; g.fillText('× 047', W - 185, 54);
  g.font = 'bold 24px system-ui, sans-serif'; g.fillText('WORLD 3-2', 180, 54);
  g.font = '900 64px system-ui, sans-serif'; g.textAlign = 'center';
  g.fillStyle = 'rgba(30,20,50,0.55)'; g.fillText('KIWI QUEST', W / 2 + 4, 104); g.fillStyle = '#ffe9a8'; g.fillText('KIWI QUEST', W / 2, 100);

  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const mat = new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(0.85, 0.85, 0.85) });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.41, 0.80), mat); mesh.name = 'tvGame';
  return mesh;
}
