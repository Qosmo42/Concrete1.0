import { signs, streetAtlas } from '../../urban/StreetKit.js';

const FACE = '"PingFang SC", "Microsoft YaHei", sans-serif';
const POSTERS = [
  ['柳江夜航', '水上来信', '#143450', '#367d89', '#ffe0a3'],
  ['春天正好', '紫荆树下', '#eddcc2', '#ea8987', '#5e2c43'],
  ['山上见', '马鞍山的黄昏', '#a24b47', '#f99954', '#fff1c9'],
];

// 一张图集。三张手绘戏单、门牌、雨棚跑灯与玻璃后面的售票厅共用一个材质。
function paintMarquee(ctx) {
  const rect = (color, x, y, w, h) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  };
  const dot = (color, x, y, r) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  };
  const font = (size = 46) => {
    ctx.font = `800 ${size}px ${FACE}`;
  };
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  rect('#291e24', 0, 0, 1152, 1024);
  rect('#161e28', 0, 0, 1152, 248);
  for (const y of [12, 227]) {
    rect('#b67747', 10, y, 1132, 4);
    for (let i = 0; i < 54; i++) dot('#f1cc84', 18 + 21 * i, y + 8, 2.3);
  }
  font(172);
  for (const [i, c] of Array.from('欧秀影城').entries()) {
    const x = 576 + (i - 1.5) * 215;
    ctx.fillStyle = '#874635';
    ctx.fillText(c, x + 4, 130);
    ctx.fillStyle = '#fff1c4';
    ctx.fillText(c, x, 124);
  }
  for (let a = 0; a < 6; a++) {
    const len = Math.min(a + 1, 6 - a) * 18;
    rect('#ddb56d', 64 - len / 2, 78 + a * 16, len, 5);
    rect('#ddb56d', 1088 - len / 2, 78 + a * 16, len, 5);
  }
  for (const [index, [title, place, sky, water, ink]] of POSTERS.entries()) {
    ctx.save();
    ctx.translate(index * 384, 252);
    ctx.beginPath();
    ctx.rect(0, 0, 384, 544);
    ctx.clip();
    const bg = ctx.createLinearGradient(0, 0, 0, 438);
    bg.addColorStop(0, sky);
    bg.addColorStop(1, water);
    rect(bg, 0, 0, 384, 544);
    dot(index === 1 ? '#fff2d5' : ink, 269, 218, index ? 66 : 51);
    for (let j = 0; j < 3; j++) {
      ctx.fillStyle = (index === 1 ? ['#c56368', '#a74353', '#592f47'] : ['#5e6970', '#293b4b', '#162638'])[j];
      ctx.beginPath();
      ctx.moveTo(0, 544);
      for (let x = 0; x <= 388; x += 4) {
        const t = x * 0.022 + j * 3.1 + index;
        const h = 309 + 46 * j;
        const peak = 42 * Math.sin(t) + 9 * Math.sin(3 * t) + 6 * Math.cos(6 * t);
        ctx.lineTo(x, h - peak - (index === 2 ? 69 * Math.exp(-(((x - 104) / 42) ** 2)) : 0));
      }
      ctx.lineTo(388, 544);
      ctx.fill();
    }
    if (index === 0) {
      rect('#19374c', 0, 357, 384, 187);
      for (let i = 0; i < 23; i++) rect(i % 3 ? '#3a8190' : ink, (137 * i) % 356, 362 + 4.6 * i, 8 + i * 2, 1.2);
      rect('#fed589', 96, 332, 135, 28);
      rect('#1b3140', 86, 324, 149, 9);
      for (let i = 0; i < 9; i++) rect('#c2753f', 96 + 15 * i, 332, 3, 28);
      ctx.fillStyle = '#111f33';
      ctx.beginPath();
      ctx.moveTo(67, 352);
      ctx.lineTo(260, 352);
      ctx.lineTo(232, 376);
      ctx.lineTo(96, 376);
      ctx.fill();
    } else if (index === 1) {
      ctx.strokeStyle = ink;
      ctx.lineWidth = 12;
      ctx.beginPath();
      ctx.moveTo(-7, 375);
      ctx.quadraticCurveTo(135, 335, 313, 143);
      ctx.stroke();
      for (let i = 0; i < 17; i++) {
        const x = 22 + i * 17;
        ctx.save();
        ctx.translate(x, 376 - x * 0.58 + 44 * Math.sin(i * 3.34));
        ctx.rotate(i * 0.98);
        for (let j = 0; j < 5; j++) {
          ctx.rotate(Math.PI * 0.4);
          ctx.fillStyle = i % 2 ? '#fff1dc' : '#dc6481';
          ctx.beginPath();
          ctx.ellipse(0, -19, 14, 23, 0.18, 0, Math.PI * 2);
          ctx.fill();
        }
        dot('#eba140', 0, 0, 7);
        ctx.restore();
      }
    } else {
      for (let x = 0; x < 384; x += 13) {
        const top = 375 - 44 * Math.cos(x * 1.81);
        rect('#182639', x, top, 12, 100);
        for (let i = 0; i < 5; i++) rect(ink, x + 5, top + 7 + i * 9, 3, 4);
      }
    }
    font(64);
    ctx.fillStyle = ink;
    ctx.fillText(title, 192, 74);
    font(23);
    ctx.fillStyle = '#fff2cd';
    ctx.fillText(place, 192, 486);
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#d6a85c';
    ctx.strokeRect(8, 8, 368, 528);
    ctx.restore();
  }
  // 低亮门厅给玻璃衬底，保留真实四扇门与台阶。
  rect('#643733', 0, 800, 560, 224);
  for (let j = 0; j < 7; j++) {
    rect('#915348', j * 80 + 5, 811, 74, 193);
    rect('#ffc170', j * 80 + 23, 812, 35, 6);
    rect('#c0804f', j * 80 + 32, 811, 18, 32);
  }
  rect('#2b2229', 72, 844, 416, 43);
  ctx.fillStyle = '#ffe6ac';
  font(24);
  ctx.fillText('风 情 港    ·    欧 秀 影 城', 280, 866);
  rect('#c98b57', 48, 944, 464, 10);
  rect('#552b2a', 48, 954, 464, 64);
  for (let j = 0; j < 24; j++) rect('#9e5b43', 50 + 19 * j, 954, 5, 58);
  rect('#a26145', 568, 800, 584, 180);
  for (let j = 0; j < 16; j++) dot('#ffe0a8', 587 + 36 * j, 837, 11);
  rect('#ffd593', 568, 898, 584, 35);
}

export function addCinemaMarquee(
  group,
  lib,
  { signsAt, deep, portal, front, screen, entry, ground, landing, head, lintel, frame }
) {
  if (typeof document === 'undefined') return;
  const print = streetAtlas(1152, 1024, paintMarquee);
  if (!print) return;
  const art = signs(1152, 1024);
  art.face(screen, [0, 0, 1152, 248]);
  for (const [i, c] of [3.63, 23.9, 28.71].entries()) {
    const x0 = c - 1.61,
      x1 = c + 1.61,
      h = ground + 0.81;
    const rect = (z) => [signsAt(x0, h, z), signsAt(x1, h, z), signsAt(x1, h + 4.55, z), signsAt(x0, h + 4.55, z)];
    const corners = rect(0.255);
    for (let j = 0; j < 4; j++) frame.pushStrut(corners[j], corners[(j + 1) % 4], 0.176, 0.427);
    art.face(rect(0.288), [i * 384, 252, 384, 544]);
  }
  const [left, right] = portal;
  art.face(
    [
      deep(left, entry + 0.32, landing),
      deep(right, entry + 0.32, landing),
      deep(right, entry + 0.32, head),
      deep(left, entry + 0.32, head),
    ],
    [0, 800, 560, 224]
  );
  const at = (k, dy) => [front[k][0], lintel + dy, front[k][2] + 0.028];
  art.face([at(0, -0.142), at(1, -0.142), at(1, 0.119), at(0, 0.119)], [568, 814, 584, 46]);
  // 雨棚上方已有四根斜拉杆，灯带装在下沿。
  const line = (u, y) => deep(u, entry - 0.191, y);
  art.face(
    [line(left, head - 0.139), line(right, head - 0.139), line(right, head - 0.035), line(left, head - 0.035)],
    [570, 901, 580, 28]
  );
  art.finish(group, 'OuxiuCinema_SignageLettering', lib, print, {
    day: 0.335,
    fill: 1.68,
    cycle: 'late',
    tint: 0xffe7bd,
  });
}
