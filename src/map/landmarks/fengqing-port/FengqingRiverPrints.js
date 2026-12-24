import { makeRandom, paintedMap } from '../../urban/PromenadeMaterials.js';

// 一张画布容纳六幅 768 × 272 的柳江小景和两块导向牌。自然光从清晨过渡到入夜。
// 原创展窗版画，仅供街景使用。所有画面取固定种子，白天和夜晚共用同一张图。
const PALETTES = [
  ['#7bc6cd', '#fff1c6', '#658e88', '#216a69', '#f27f65'],
  ['#569ae1', '#ffedca', '#779eb5', '#1c6668', '#ed6763'],
  ['#f5ad91', '#ffe6a8', '#c58465', '#6e4250', '#de4942'],
  ['#cf7393', '#ffd5a4', '#a06b90', '#51375a', '#e45453'],
  ['#293f79', '#ffad79', '#775176', '#372f61', '#ff9972'],
  ['#183459', '#428ea4', '#325981', '#172e4c', '#ffb275'],
];

function panorama(c, id) {
  const rand = makeRandom(595 + id * 3461);
  const [sky, horizon, ridge, ink, vermilion] = PALETTES[id];
  const pearl = '#fff3c4';
  function fill(paint, x, y, w, h) {
    c.fillStyle = paint;
    c.fillRect(x, y, w, h);
  }
  function oval(paint, x, y, w, h, angle = 0) {
    c.beginPath();
    c.ellipse(x, y, w, h, angle, 0, Math.PI * 2);
    c.fillStyle = paint;
    c.fill();
  }
  function stroke(color, width) {
    c.lineWidth = width;
    c.strokeStyle = color;
    c.stroke();
  }
  function wash(from, to, a, b) {
    const g = c.createLinearGradient(0, from, 0, to);
    g.addColorStop(0, a);
    g.addColorStop(1, b);
    fill(g, 0, from, 768, to - from);
  }
  wash(0, 188, sky, horizon);
  wash(188, 272, horizon, ink);
  const xSun = [277, 531, 375, 245, 459, 575][id];
  oval(pearl, xSun, 86, 42, 42);
  c.globalAlpha = .48;
  for (let i = 0; i < 22; i++) {
    const x = rand() * 768, y = 12 + 93 * rand();
    if (id > 3) oval(pearl, x, y, 1.6, 1.6);
    else oval(pearl, x, y, 18 + rand() * 87, 1 + rand() * 4);
  }
  // 细长的石山与倒影。每道山脊的两侧各由一段曲线刻出。
  for (let layer = 0; layer < 2; layer++) {
    c.globalAlpha = .53 + layer * .47;
    for (let x = -22; x < 852; x += 42 + rand() * 60) {
      const w = 37 + rand() * 88;
      const y = (layer ? 71 : 33) + 93 * rand() + Math.max(0, 69 - Math.abs(x - xSun));
      const peak = Math.min(y, 157);
      const color = layer ? ink : ridge;
      c.beginPath();
      c.moveTo(x - w, 188);
      c.bezierCurveTo(x - w * .27, 181, x - w * .4, peak, x - 5, peak);
      c.bezierCurveTo(x + w * .42, peak + 4, x + w * .16, 159, x + w, 188);
      c.fillStyle = color;
      c.fill();
    }
  }
  for (let i = 0; i < 65; i++) {
    const x = 768 * rand(), y = 135 + 46 * rand(), w = 7 + 21 * rand();
    fill(id < 4 ? '#ffe8b7' : ridge, x, y, w, 188 - y);
    fill(ink, x + w * .72, y, w * .28, 188 - y);
    for (let j = y + 4; j < 186; j += 7) fill(id < 4 ? ridge : pearl, x + 2, j, w * .53, 2.6);
  }
  for (let i = 0; i < 320; i++) {
    const x = rand() * 768, y = 190 + rand() * 84;
    c.globalAlpha = rand() * .67 + .19;
    fill(Math.abs(x - xSun) < 18 + rand() * 52 ? pearl : i % 2 ? ink : horizon, x, y, rand() * 56, rand() * 3);
  }
  c.globalAlpha = 1;
  if (id % 3 === 0) {
    // 红拱从岸边连向城市，中孔较高，两侧小拱收在山脚。
    for (const [x, w, rise] of [[-12, 246, 81], [234, 301, 115], [535, 249, 81]]) {
      fill(ink, x - 9, 169, 18, 47);
      fill(horizon, x - 5, 176, 4, 34);
      for (let i = 1; i < 16; i++) {
        const t = i / 16;
        fill(pearl, x + t * w - 1, 176 - 2 * rise * t * (1 - t), 2, 2 * rise * t * (1 - t));
      }
      for (const dx of [9, 0]) {
        c.beginPath();
        c.moveTo(x + dx, 178);
        c.quadraticCurveTo(x + dx + w / 2, 178 - rise, x + dx + w, 178);
        stroke(dx ? ink : vermilion, 7);
      }
    }
    fill(ink, 0, 169, 768, 7);
    fill(pearl, 0, 165, 768, 4);
  } else if (id % 3 === 1) {
    // 水柱以主喷两侧的弧形水幕展开。
    for (let i = -22; i <= 22; i++) {
      const y = Math.abs(i) % 8, x = 384 + i * 14;
      c.beginPath();
      c.moveTo(x, 216);
      c.quadraticCurveTo(x, 31 + y * 13 + Math.abs(i) * 3, x + (i > 0 ? 47 : -47), 218);
      stroke(i % 2 ? pearl : '#ffae9e', 3);
      oval(pearl, x, 216, 15, 2.1);
    }
  } else {
    // 江边灯笼沿弯曲栏杆向远处收小。
    c.beginPath();
    c.moveTo(0, 197);
    c.quadraticCurveTo(261, 210, 448, 272);
    c.lineTo(0, 272);
    c.fillStyle = ink;
    c.fill();
    for (let j = 0; j < 6; j++) {
      const x = 32 + j * j * 12, h = 45 + 19 * j;
      const y = 201 + j * j * 1.72;
      fill(ink, x - 3, y - h, 6, h);
      fill(ink, x, y - h, h * .34, 5);
      oval(vermilion, x + h * .26, y - h * .83, h * .107, h * .15);
      fill(pearl, x + h * .23, y - h * .88, h * .03, h * .15);
    }
  }
  // 近景花枝与几只掠过水面的燕子。
  c.save();
  if (id % 2) {
    c.translate(768, 0);
    c.scale(-1, 1);
  }
  for (const [x, y, r] of [[138, 30, 92], [48, 94, 71], [198, 18, 35]]) {
    c.beginPath();
    c.moveTo(-10, 135);
    c.quadraticCurveTo(27, 57, x, y);
    stroke(ink, r * .113);
    for (let i = 0; i < 56; i++) {
      const a = rand() * 6.28, d = Math.sqrt(rand()) * r;
      oval([ink, '#e95776', '#ffadac', '#ffc8b6'][i % 4],
        x + Math.cos(a) * d, y + Math.sin(a) * d * .63, 5 + rand() * 8, 5 + rand() * 5, a);
    }
  }
  c.restore();
  for (let i = 0; i < 4; i++) {
    const x = xSun + (id % 2 ? -1 : 1) * (41 + rand() * 120), y = 30 + 57 * rand();
    c.beginPath();
    c.moveTo(x - 11, y - 4);
    c.quadraticCurveTo(x - 4, y - 5, x, y + 2);
    c.quadraticCurveTo(x + 6, y - 6, x + 10, y - 5);
    stroke(ink, 2.5);
  }
  // 印刷纸上的细点和灯箱边缘阴影都烘进图集。
  c.globalAlpha = .135;
  for (let i = 0; i < 1500; i++) fill(i % 2 ? ink : pearl, rand() * 768, rand() * 272, 1.8, 1.2);
  c.globalAlpha = 1;
  const shade = c.createLinearGradient(0, 0, 0, 272);
  shade.addColorStop(0, '#180f0d66');
  shade.addColorStop(.08, '#fffae308');
  shade.addColorStop(.88, '#fffae300');
  shade.addColorStop(1, '#2d151263');
  fill(shade, 0, 0, 768, 272);
}

function sign(c, direction) {
  const width = direction ? 512 : 1024, height = direction ? 104 : 208;
  c.fillStyle = '#124846';
  c.fillRect(0, 0, width, height);
  c.strokeStyle = '#f4c476';
  c.lineWidth = direction ? 3 : 5;
  c.strokeRect(9, 9, width - 18, height - 18);
  c.strokeStyle = '#fff1c9';
  c.fillStyle = c.strokeStyle;
  c.textBaseline = 'middle';
  c.textAlign = 'center';
  c.lineJoin = 'round';
  c.lineCap = 'round';
  if (!direction) {
    c.font = 'bold 105px "Songti SC", "STSong", "Noto Serif CJK SC", serif';
    c.fillText('风 情 港', 284, 108, 430);
  }
  c.font = 'bold 65px "PingFang SC", "Noto Sans CJK SC", sans-serif';
  c.fillText('上层步道', direction ? 256 : 827, height * .53, 294);
  // 阶梯标志与左右方向各自绘制，反面不镜像汉字。
  c.save();
  c.translate(direction ? (direction > 0 ? 25 : 409) : 540, direction ? 26 : 56);
  if (direction) c.scale(.57, .57);
  c.lineWidth = 12;
  c.beginPath();
  c.moveTo(0, 95);
  for (let i = 0; i < 3; i++) {
    c.lineTo(37 + i * 31, 95 - i * 31);
    c.lineTo(37 + i * 31, 64 - i * 31);
  }
  c.stroke();
  c.restore();
  if (!direction) return;
  c.save();
  c.translate(direction > 0 ? 444 : 68, 52);
  c.scale(direction, 1);
  c.lineWidth = 10;
  c.beginPath();
  c.moveTo(-30, 0);
  c.lineTo(34, 0);
  c.lineTo(9, -25);
  c.moveTo(34, 0);
  c.lineTo(9, 25);
  c.stroke();
  c.restore();
}

let cached;
export function riverAtlas() {
  if (!cached) cached = paintedMap(1536, 1024, (ctx) => {
    for (let i = 0; i < 6; i++) {
      ctx.save();
      ctx.translate((i % 2) * 768, Math.floor(i / 2) * 272);
      ctx.beginPath();
      ctx.rect(0, 0, 768, 272);
      ctx.clip();
      panorama(ctx, i);
      ctx.restore();
    }
    ctx.translate(0, 816);
    sign(ctx, 0);
    ctx.translate(1024, 0);
    sign(ctx, 1);
    ctx.translate(0, 104);
    sign(ctx, -1);
  }, 'Fengqing_LiujiangPrints');
  return cached;
}
