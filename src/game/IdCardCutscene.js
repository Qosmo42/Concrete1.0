import { clerkSpeaker, clerkDialogueStyles } from '../ui/ClerkDialogue.js';
import { assetUrl } from '../engine/AssetUrl.js';
import { STARTING_COINS } from './EconomyCatalog.js';
import { createIdPhotoBooth, PHOTO_BACKDROP_PRESETS, PHOTO_POSE_PRESETS } from './IdPhotoBooth.js';

const CARD_W = 960;
const CARD_H = 600;

function generateResidentNo() {
  const suffix = String(Math.floor(1000 + Math.random() * 9000));
  return `4502022026${suffix}`;
}

function formatDate(ts) {
  const d = new Date(ts || Date.now());
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}.${m}.${day}`;
}

function drawBauhiniaWatermark(g, cx, cy, r) {
  g.save();
  g.translate(cx, cy);
  g.fillStyle = 'rgba(243, 166, 200, 0.20)';
  for (let i = 0; i < 5; i++) {
    g.save();
    g.rotate((i * Math.PI * 2) / 5 - Math.PI / 2);
    g.beginPath();
    g.moveTo(0, -8);
    g.bezierCurveTo(r * 0.48, -r * 0.35, r * 0.42, -r * 0.95, 0, -r);
    g.bezierCurveTo(-r * 0.42, -r * 0.95, -r * 0.48, -r * 0.35, 0, -8);
    g.closePath();
    g.fill();
    g.restore();
  }
  g.beginPath();
  g.arc(0, 0, r * 0.13, 0, Math.PI * 2);
  g.fillStyle = 'rgba(204, 247, 58, 0.34)';
  g.fill();
  g.restore();
}

function drawOfficialSeal(g, cx, cy, r) {
  g.save();
  g.translate(cx, cy);
  g.rotate(-0.2);
  const sealRed = '#e53935';
  g.strokeStyle = sealRed;
  g.fillStyle = sealRed;

  // 外双圈
  g.lineWidth = 4.5;
  g.beginPath();
  g.arc(0, 0, r, 0, Math.PI * 2);
  g.stroke();

  g.lineWidth = 1.8;
  g.beginPath();
  g.arc(0, 0, r - 7, 0, Math.PI * 2);
  g.stroke();

  // 中心五角星
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const ang = -Math.PI / 2 + (i * Math.PI) / 5;
    const rad = i % 2 === 0 ? r * 0.27 : r * 0.11;
    const x = Math.cos(ang) * rad;
    const y = Math.sin(ang) * rad;
    if (i === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  }
  g.closePath();
  g.fill();

  // 环弧文字：柳州新市民核准
  const chars = ['柳', '州', '新', '市', '民', '核', '准'];
  const font = '"PingFang SC","Microsoft YaHei",sans-serif';
  g.font = '900 17px ' + font;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const startA = -Math.PI * 0.84;
  const endA = -Math.PI * 0.16;
  for (let i = 0; i < chars.length; i++) {
    const a = startA + ((endA - startA) * i) / (chars.length - 1);
    g.save();
    g.rotate(a + Math.PI / 2);
    g.fillText(chars[i], 0, -(r - 20));
    g.restore();
  }

  g.font = '800 12px "Barlow Condensed","PingFang SC",sans-serif';
  g.fillText('LIUZHOU PASS', 0, r - 21);
  g.restore();
}

/**
 * 纯 2D Canvas 合成 960×600 高清 Anime Neo-Pop《网上柳州 · 市民通行证》
 * 同时用于办证页展示、1802 室内墙面相框与 PNG 下载。
 * @param {object} profile
 * @param {function|null} onReady
 * @returns {HTMLCanvasElement}
 */
export function renderIdCardCanvas(profile = {}, onReady = null) {
  const canvas = document.createElement('canvas');
  canvas.width = CARD_W;
  canvas.height = CARD_H;
  const g = canvas.getContext('2d', { willReadFrequently: true });

  const name = (profile.name || '柳州新市民').trim();
  const residentNo = profile.idCard?.residentNo || profile.residentNo || generateResidentNo();
  const issuedAt = profile.idCard?.issuedAt || profile.issuedAt || Date.now();
  const photoSource = profile.photoCanvas || profile.photoImage || null;
  const photoDataUrl = profile.idCard?.photoDataUrl || profile.photoDataUrl || '';
  const backdropColor =
    typeof profile.backdropColor === 'string' && /^#[0-9a-f]{6}$/i.test(profile.backdropColor)
      ? profile.backdropColor
      : PHOTO_BACKDROP_PRESETS.blue.hex;

  const drawCard = (imgOrCanvas) => {
    g.clearRect(0, 0, CARD_W, CARD_H);
    const fontUi = '"DM Sans","PingFang SC","Microsoft YaHei",sans-serif';
    const fontNum = '"Barlow Condensed","DIN Condensed","Arial Narrow","PingFang SC",sans-serif';

    g.save();
    g.beginPath();
    g.roundRect(0, 0, CARD_W, CARD_H, 18);
    g.clip();

    // 纯白高清底板
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, CARD_W, CARD_H);

    // 淡洋紫荆花水印 + 柳江翠波纹底纹
    drawBauhiniaWatermark(g, 365, 345, 138);

    g.save();
    g.strokeStyle = 'rgba(0, 184, 148, 0.13)';
    g.lineWidth = 3;
    for (let k = 0; k < 3; k++) {
      g.beginPath();
      const baseY = 475 + k * 24;
      for (let x = 0; x <= CARD_W; x += 24) {
        const y = baseY + Math.sin(x * 0.015 + k * 1.1) * 9;
        if (x === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.stroke();
    }
    g.restore();

    // 顶部电光青柠主标栏（严格遵循青柠底配炭黑字铁律）
    g.fillStyle = '#ccf73a';
    g.fillRect(0, 0, CARD_W, 106);
    g.fillStyle = '#14181f';
    g.fillRect(0, 103, CARD_W, 4);

    // 顶部左侧主标题
    g.fillStyle = '#14181f';
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.font = '900 42px ' + fontUi;
    g.fillText('网上柳州 · 市民通行证', 38, 54);

    // 顶部右侧 LIUZHOU PASS 深炭黑徽章
    const pillX = 682;
    const pillY = 28;
    const pillW = 240;
    const pillH = 50;
    g.fillStyle = '#14181f';
    g.beginPath();
    g.roundRect(pillX, pillY, pillW, pillH, 12);
    g.fill();
    g.fillStyle = '#ccf73a';
    g.font = '900 24px ' + fontNum;
    g.textAlign = 'center';
    g.fillText('LIUZHOU PASS · 桂B', pillX + pillW / 2, pillY + pillH / 2 + 1);

    // 左侧个人信息字段
    g.textAlign = 'left';
    g.textBaseline = 'alphabetic';
    const drawField = (en, cn, value, top, size, isNum = false) => {
      g.font = '800 18px ' + fontUi;
      g.fillStyle = '#00a383';
      g.fillText(cn, 42, top);
      g.font = '800 15px ' + fontNum;
      g.fillStyle = '#677384';
      g.fillText(en, 42 + g.measureText(cn).width + 10, top - 1);

      g.font = (isNum ? '900 ' : '900 ') + size + 'px ' + (isNum ? fontNum : fontUi);
      g.fillStyle = '#14181f';
      g.fillText(value, 42, top + size + 7, 560);
    };

    drawField('CITIZEN NAME', '姓名', name, 166, 52, false);
    drawField('RESIDENT NO.', '居民编号', residentNo, 286, 40, true);
    drawField(
      'RESIDENCE',
      '住址',
      profile.idCard?.apartmentRoom || profile.apartmentRoom || '柳江湾景公寓 1802 室',
      392,
      32,
      false
    );

    // 底部签发地与入住日期胶囊
    g.fillStyle = '#f4f6f9';
    g.beginPath();
    g.roundRect(40, 476, 420, 56, 12);
    g.fill();
    g.strokeStyle = '#cbd5e1';
    g.lineWidth = 2;
    g.stroke();

    g.fillStyle = '#5b6675';
    g.font = '800 21px ' + fontUi;
    g.textBaseline = 'middle';
    g.fillText('签发地  柳州   ·   入住  ' + formatDate(issuedAt), 60, 504);

    // 朱红核准印章
    drawOfficialSeal(g, 548, 466, 62);

    // 右侧证件照相框（带青柠硬偏移底衬 + 炭黑粗描边）
    const px = 668;
    const py = 142;
    const pw = 246;
    const ph = 308;

    g.fillStyle = '#ccf73a';
    g.beginPath();
    g.roundRect(px + 7, py + 7, pw, ph, 12);
    g.fill();

    g.save();
    g.beginPath();
    g.roundRect(px, py, pw, ph, 12);
    g.clip();
    g.fillStyle = backdropColor;
    g.fillRect(px, py, pw, ph);

    if (imgOrCanvas) {
      g.drawImage(imgOrCanvas, px, py, pw, ph);
    } else {
      g.fillStyle = 'rgba(255,255,255,0.32)';
      g.beginPath();
      g.arc(px + pw / 2, py + ph * 0.38, 42, 0, Math.PI * 2);
      g.fill();
      g.beginPath();
      g.arc(px + pw / 2, py + ph * 0.96, 76, Math.PI, 0);
      g.fill();
    }
    g.restore();

    g.strokeStyle = '#14181f';
    g.lineWidth = 3.5;
    g.beginPath();
    g.roundRect(px, py, pw, ph, 12);
    g.stroke();

    // 右下角桂B条形码区
    const bx = 668;
    const by = 478;
    const bw = 246;
    const bh = 54;
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.roundRect(bx, by, bw, bh, 10);
    g.fill();
    g.strokeStyle = '#14181f';
    g.lineWidth = 2;
    g.stroke();

    g.fillStyle = '#14181f';
    g.font = '900 18px ' + fontNum;
    g.textBaseline = 'middle';
    g.fillText('桂B', bx + 12, by + bh / 2 + 1);

    const barPattern = [3, 1, 2, 1, 4, 2, 1, 3, 2, 1, 2, 3, 1, 2, 4, 1, 2, 1, 3, 2, 1, 2, 3, 1, 2, 3, 1, 4];
    let curX = bx + 56;
    for (let i = 0; i < barPattern.length && curX < bx + bw - 14; i++) {
      const w = barPattern[i] * 2;
      if (i % 2 === 0) {
        g.fillRect(curX, by + 11, w, bh - 22);
      }
      curX += w + 2;
    }

    g.restore();

    // 5px 主炭黑外框
    g.strokeStyle = '#14181f';
    g.lineWidth = 5;
    g.beginPath();
    g.roundRect(2.5, 2.5, CARD_W - 5, CARD_H - 5, 17);
    g.stroke();
  };

  drawCard(photoSource);

  if (!photoSource && photoDataUrl && typeof Image !== 'undefined') {
    const img = new Image();
    img.onload = () => {
      drawCard(img);
      onReady?.(canvas);
    };
    img.onerror = () => onReady?.(canvas);
    img.src = photoDataUrl;
  } else {
    onReady?.(canvas);
  }

  return canvas;
}

const ELEVATOR_CURTAIN_CSS = `
#lz-onboarding-curtain{
  position:fixed;inset:0;z-index:9998;
  display:grid;place-items:center;padding:20px;
  background:
    radial-gradient(ellipse 64% 46% at 50% 10%,rgba(204,247,58,.24),transparent 62%),
    var(--lz-bg,#f4f6f9);
  opacity:1;pointer-events:all;
  transition:opacity .26s ease;
  font-family:var(--font-ui,-apple-system,"PingFang SC","Microsoft YaHei",sans-serif);
  color:var(--lz-ink,#14181f);user-select:none;
}
#lz-onboarding-curtain .elev-card{
  width:min(390px,88vw);padding:24px 26px 22px;
  background:var(--lz-white,#ffffff);
  border:var(--lz-stroke-lg,2.5px) solid var(--lz-ink,#14181f);
  border-radius:var(--lz-r-xl,20px);
  box-shadow:var(--lz-shadow-lg,8px 8px 0 rgba(20,24,31,.20),0 24px 56px rgba(15,22,34,.18));
  display:flex;flex-direction:column;gap:14px;
}
#lz-onboarding-curtain .elev-eyebrow{
  align-self:flex-start;padding:3px 10px;border-radius:var(--lz-r-xs,6px);
  background:var(--lz-ink,#14181f);color:var(--lz-lime,#ccf73a);
  font:900 10.5px/1.1 var(--font-display);letter-spacing:.15em;
}
#lz-onboarding-curtain .elev-title{
  margin:0;font:italic 900 22px/1.15 var(--font-display);color:var(--lz-ink,#14181f);
}
#lz-onboarding-curtain .elev-display{
  display:flex;align-items:center;justify-content:space-between;gap:12px;
  padding:14px 16px;border-radius:var(--lz-r-md,12px);
  background:var(--lz-ink,#14181f);color:var(--lz-lime,#ccf73a);
  border:var(--lz-stroke,2px) solid var(--lz-ink,#14181f);
  box-shadow:var(--lz-shadow-lime,3px 3px 0 #ccf73a);
}
#lz-onboarding-curtain .elev-arrow{
  display:inline-flex;align-items:center;justify-content:center;
  width:38px;height:38px;border-radius:10px;
  background:var(--lz-lime,#ccf73a);color:var(--lz-ink,#14181f);
  animation:elevBounce .75s ease-in-out infinite alternate;
}
#lz-onboarding-curtain .elev-arrow svg{width:20px;height:20px}
@keyframes elevBounce{from{transform:translateY(2px)}to{transform:translateY(-3px)}}
#lz-onboarding-curtain .elev-floor{
  font:italic 900 44px/1 var(--font-display);letter-spacing:.03em;
  font-variant-numeric:tabular-nums;color:var(--lz-lime,#ccf73a);
}
#lz-onboarding-curtain .elev-dest{
  font:800 12px/1.2 var(--font-ui);color:var(--lz-white,#ffffff);opacity:.85;text-align:right;
  font-variant-numeric:tabular-nums;
}
#lz-onboarding-curtain .elev-track{
  height:12px;border-radius:999px;overflow:hidden;
  background:var(--lz-surface-soft,#eef2f7);
  border:var(--lz-stroke,2px) solid var(--lz-ink,#14181f);
}
#lz-onboarding-curtain .elev-bar{
  height:100%;width:12%;border-radius:999px;
  background:var(--lz-lime,#ccf73a);
  transition:width .22s var(--lz-ease,cubic-bezier(.2,.8,.2,1));
}
#lz-onboarding-curtain .elev-status{
  margin:0;font:700 12.5px/1.3 var(--font-ui);color:var(--lz-sub,#5b6675);
}
`;

const ELEVATOR_UP_SVG = `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 15.5V4.5M5.5 9L10 4.5 14.5 9"/></svg>`;

/**
 * 同步挂载轻潮「柳江湾景公寓 · 观光电梯」1F → 18F 过场幕布（仅在点击入住 1802 时调用）。
 * @param {object} [opts]
 * @returns {HTMLDivElement}
 */
export function mountElevatorCurtain({ floor = '1F', progressPct = 12, status = '正在直达 1802 室 · 江景落地窗已就绪' } = {}) {
  if (!document.getElementById('lz-onboarding-curtain-style')) {
    const st = document.createElement('style');
    st.id = 'lz-onboarding-curtain-style';
    st.textContent = ELEVATOR_CURTAIN_CSS;
    document.head.appendChild(st);
  }
  let curtain = document.getElementById('lz-onboarding-curtain');
  if (!curtain) {
    curtain = document.createElement('div');
    curtain.id = 'lz-onboarding-curtain';
    document.body.appendChild(curtain);
  }
  curtain.hidden = false;
  curtain.style.opacity = '1';
  curtain.style.pointerEvents = 'all';
  if (!curtain.querySelector('[data-elev-floor]')) {
    curtain.innerHTML = `
      <div class="elev-card">
        <span class="elev-eyebrow">LIUZHOU BAYVIEW RESIDENCE</span>
        <h2 class="elev-title">柳江湾景公寓 · 观光电梯</h2>
        <div class="elev-display">
          <span class="elev-arrow">${ELEVATOR_UP_SVG}</span>
          <span class="elev-floor" data-elev-floor>${floor}</span>
          <span class="elev-dest">TARGET<br>18F · 1802</span>
        </div>
        <div class="elev-track"><div class="elev-bar" data-elev-bar style="width:${progressPct}%"></div></div>
        <p class="elev-status" data-elev-status>${status}</p>
      </div>
    `;
  } else {
    const fl = curtain.querySelector('[data-elev-floor]');
    const bar = curtain.querySelector('[data-elev-bar]');
    const st = curtain.querySelector('[data-elev-status]');
    if (fl) fl.textContent = floor;
    if (bar) bar.style.width = `${progressPct}%`;
    if (st) st.textContent = status;
  }
  return curtain;
}

const ICON = {
  camera: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 6.8a1.8 1.8 0 0 1 1.8-1.8h1.5l1.1-1.6h4.2l1.1 1.6h1.5a1.8 1.8 0 0 1 1.8 1.8v7.4a1.8 1.8 0 0 1-1.8 1.8H5.3a1.8 1.8 0 0 1-1.8-1.8V6.8z"/><circle cx="10" cy="10.6" r="2.9"/></svg>`,
  retake: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4.6 9.8a5.6 5.6 0 1 1 1.6 4"/><path d="M4.2 5.6v4.2h4.2"/></svg>`,
  download: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M10 3.5v9M6.6 9.6L10 13l3.4-3.4M4.2 15.8h11.6"/></svg>`,
  elevator: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 15.5V4.5M5.8 8.7L10 4.5l4.2 4.2"/></svg>`,
  key: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="7.2" cy="10" r="3.4"/><path d="M10.6 10h6.2M14.6 10v2.5M16.8 10v2"/></svg>`,
  bolt: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M11 2.8L4.8 11h4.6L8.8 17.2 15.2 9h-4.6L11 2.8z"/></svg>`,
  coin: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="10" cy="10" r="7.2"/><path d="M7.6 7.1L10 10l2.4-2.9M10 10v4.1M7.7 11.4h4.6M7.7 13.3h4.6"/></svg>`,
};

const CSS = `
#viewport.idc-active {position:fixed;inset:0;z-index:9990}
#lz-idcard-cutscene {
  position:fixed;inset:0;margin:0;padding:0;width:100%;height:100%;max-width:none;max-height:none;
  border:0;background:transparent;color:var(--lz-ink,#14181f);
  font-family:var(--font-ui,-apple-system,"PingFang SC","Microsoft YaHei",sans-serif);
  overflow:hidden;user-select:none;
}
#lz-idcard-cutscene::backdrop {background:transparent}
#lz-idcard-cutscene::before {
  content:"";position:absolute;inset:0;pointer-events:none;background:var(--lz-bg,#f4f6f9);
  animation:idc-enter .32s ease-out both;
}
@keyframes idc-enter {from{opacity:1}to{opacity:0}}
#lz-idcard-cutscene [hidden]{display:none!important}
${clerkDialogueStyles}

/* 取景框四角 L 标与顶栏 */
.idc-vf {
  position:absolute;inset:clamp(14px,2.4vh,26px) clamp(16px,2.4vw,30px);
  pointer-events:none;z-index:2;
}
.idc-vf i {
  position:absolute;width:28px;height:28px;border-color:var(--lz-ink,#14181f);border-style:solid;
  box-shadow:0 0 0 2px rgba(204,247,58,.55);
}
.idc-vf i:nth-child(1){left:0;top:0;border-width:3px 0 0 3px;border-top-left-radius:6px}
.idc-vf i:nth-child(2){right:0;top:0;border-width:3px 3px 0 0;border-top-right-radius:6px}
.idc-vf i:nth-child(3){left:0;bottom:0;border-width:0 0 3px 3px;border-bottom-left-radius:6px}
.idc-vf i:nth-child(4){right:0;bottom:0;border-width:0 3px 3px 0;border-bottom-right-radius:6px}

.idc-topbar{
  position:absolute;left:clamp(22px,3vw,40px);right:clamp(22px,3vw,40px);top:clamp(20px,2.8vh,34px);
  display:flex;align-items:center;justify-content:space-between;gap:12px;z-index:4;pointer-events:none;
}
.idc-live-pill{
  pointer-events:auto;display:inline-flex;align-items:center;gap:8px;
  padding:7px 14px;border-radius:var(--lz-r-pill,999px);
  background:var(--lz-white,#ffffff);color:var(--lz-ink,#14181f);
  border:var(--lz-stroke,2px) solid var(--lz-ink,#14181f);
  box-shadow:var(--lz-shadow-sm,3px 3px 0 rgba(20,24,31,.16));
  font:800 12.5px/1 var(--font-ui);letter-spacing:.04em;
}
.idc-live-dot{
  width:9px;height:9px;border-radius:50%;background:var(--lz-jade,#00b894);
  box-shadow:0 0 0 0 rgba(0,184,148,.6);animation:idcPulse 1.5s infinite;
}
@keyframes idcPulse{
  0%{box-shadow:0 0 0 0 rgba(0,184,148,.55)}
  70%{box-shadow:0 0 0 8px rgba(0,184,148,0)}
  100%{box-shadow:0 0 0 0 rgba(0,184,148,0)}
}
.idc-skip{
  all:unset;box-sizing:border-box;pointer-events:auto;cursor:pointer;
  padding:8px 15px;border-radius:var(--lz-r-sm,9px);
  background:var(--lz-white,#ffffff);color:var(--lz-ink,#14181f);
  border:var(--lz-stroke,2px) solid var(--lz-ink,#14181f);
  box-shadow:var(--lz-shadow-xs,2px 2px 0 rgba(20,24,31,.14));
  font:800 12.5px/1 var(--font-ui);
  transition:background .14s ease,transform .14s var(--lz-ease);
}
.idc-skip:hover{background:var(--lz-lime,#ccf73a);transform:translateY(-1px)}

/* Screen 1 底部 Neo-Pop 拍立得控制坞 */
.idc-dock{
  position:absolute;bottom:max(env(safe-area-inset-bottom),24px);left:50%;transform:translateX(-50%);
  width:min(92vw,960px);padding:16px 22px 16px;z-index:5;
  background:var(--lz-white,#ffffff);color:var(--lz-ink,#14181f);
  border:var(--lz-stroke-lg,2.5px) solid var(--lz-ink,#14181f);
  border-radius:var(--lz-r-lg,16px);
  box-shadow:6px 6px 0 rgba(20,24,31,.18);
}
.idc-dock .reg-speaker{right:18px}
.idc-dock .reg-portrait{width:76px}
.idc-line{
  margin:0 156px 12px 0;
  font:800 clamp(15px,1.5vw,19px)/1.4 var(--font-ui);color:var(--lz-ink,#14181f);
}
.idc-controls{
  display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;
  padding-top:10px;border-top:1.5px solid var(--lz-border-soft,#cbd5e1);
}
.idc-picks{display:flex;align-items:center;gap:14px;flex-wrap:wrap}
.idc-pick-group{display:inline-flex;align-items:center;gap:6px;flex-wrap:wrap}
.idc-pick-lbl{
  font:800 11.5px/1 var(--font-ui);color:var(--lz-sub,#5b6675);margin-right:2px;
}
.idc-pill{
  all:unset;box-sizing:border-box;cursor:pointer;
  display:inline-flex;align-items:center;gap:6px;
  padding:6px 11px;border-radius:var(--lz-r-sm,9px);
  background:var(--lz-bg,#f4f6f9);color:var(--lz-ink,#14181f);
  border:var(--lz-stroke-sm,1.5px) solid var(--lz-border-soft,#cbd5e1);
  font:800 12px/1 var(--font-ui);
  transition:background .14s ease,border-color .14s ease,transform .12s var(--lz-ease),box-shadow .14s ease;
}
.idc-pill:hover{border-color:var(--lz-ink,#14181f);background:var(--lz-lime-soft,#f7fee0)}
.idc-pill.is-active{
  background:var(--lz-lime,#ccf73a);color:var(--lz-ink,#14181f);
  border:var(--lz-stroke,2px) solid var(--lz-ink,#14181f);
  box-shadow:2px 2px 0 var(--lz-ink,#14181f);
}
.idc-swatch{
  width:12px;height:12px;border-radius:50%;
  border:1.5px solid var(--lz-ink,#14181f);background:var(--sw,#5aa8e6);flex:none;
}

.idc-btn-lime{
  all:unset;box-sizing:border-box;cursor:pointer;
  display:inline-flex;align-items:center;justify-content:center;gap:8px;
  padding:11px 22px;border-radius:var(--lz-r-sm,9px);
  background:var(--lz-lime,#ccf73a);color:var(--lz-ink,#14181f);
  border:var(--lz-stroke-lg,2.5px) solid var(--lz-ink,#14181f);
  box-shadow:4px 4px 0 var(--lz-ink,#14181f);
  font:900 15px/1 var(--font-ui);letter-spacing:.04em;
  transition:background .14s ease,transform .13s var(--lz-ease),box-shadow .13s var(--lz-ease);
}
.idc-btn-lime svg{width:17px;height:17px;flex:none}
.idc-btn-lime:hover{background:var(--lz-lime-hi,#dbff5c);transform:translate(-1px,-1px);box-shadow:5px 5px 0 var(--lz-ink,#14181f)}
.idc-btn-lime:active{transform:translate(1px,1px);box-shadow:2px 2px 0 var(--lz-ink,#14181f)}

.idc-btn-ghost{
  all:unset;box-sizing:border-box;cursor:pointer;
  display:inline-flex;align-items:center;justify-content:center;gap:6px;
  padding:11px 16px;border-radius:var(--lz-r-sm,9px);
  background:var(--lz-white,#ffffff);color:var(--lz-ink,#14181f);
  border:var(--lz-stroke,2px) solid var(--lz-ink,#14181f);
  box-shadow:var(--lz-shadow-xs,2px 2px 0 rgba(20,24,31,.14));
  font:800 13.5px/1 var(--font-ui);
  transition:background .14s ease,transform .13s var(--lz-ease);
}
.idc-btn-ghost svg{width:15px;height:15px;flex:none}
.idc-btn-ghost:hover{background:var(--lz-surface-soft,#eef2f7);transform:translateY(-1px)}

/* 3-2-1 倒计时与白色快门闪光 */
.idc-count{
  position:absolute;left:50%;top:42%;transform:translate(-50%,-50%);z-index:6;pointer-events:none;
  font:italic 900 clamp(76px,14vh,136px)/1 var(--font-display);
  font-variant-numeric:tabular-nums;
  color:var(--lz-lime,#ccf73a);
  -webkit-text-stroke:4px var(--lz-ink,#14181f);
  text-shadow:6px 6px 0 var(--lz-ink,#14181f);
}
.idc-count.pop{animation:idcPop .35s var(--lz-ease,cubic-bezier(.2,.8,.2,1))}
@keyframes idcPop{from{transform:translate(-50%,-50%) scale(1.38);opacity:.3}to{transform:translate(-50%,-50%) scale(1);opacity:1}}

.idc-flash{position:absolute;inset:0;z-index:9;pointer-events:none;background:#ffffff;opacity:0}
.idc-flash.bang{animation:idcFlash .42s ease-out}
@keyframes idcFlash{0%{opacity:.92}100%{opacity:0}}

/* Screen 2 居中全息潮卡展示层（轻透毛玻璃，隐约透出明亮大厅） */
.idc-review{
  position:absolute;inset:0;z-index:7;
  display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;
  padding:clamp(14px,2.4vh,28px) 18px;
  background:rgba(244,246,249,.72);
  backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);
  animation:idcRevFade .22s var(--lz-ease,cubic-bezier(.2,.8,.2,1));
}
@keyframes idcRevFade{from{opacity:0}to{opacity:1}}

.idc-rev-head{
  display:flex;align-items:center;gap:10px;flex-wrap:wrap;justify-content:center;
}
.idc-rev-badge{
  padding:4px 11px;border-radius:var(--lz-r-xs,6px);
  background:var(--lz-ink,#14181f);color:var(--lz-lime,#ccf73a);
  font:900 11.5px/1.1 var(--font-display);letter-spacing:.14em;
}
.idc-rev-sub{
  font:800 15px/1.2 var(--font-ui);color:var(--lz-ink,#14181f);
}

.idc-card-stage{
  perspective:1100px;
  width:min(520px,80vw,calc(50vh * 1.6));
}
.idc-card-tilt{
  position:relative;border-radius:14px;overflow:hidden;
  transform-style:preserve-3d;
  box-shadow:10px 10px 0 rgba(20,24,31,.20),0 22px 46px rgba(15,22,34,.18);
  transition:transform .12s ease-out;
  animation:idcCardStamp .42s cubic-bezier(.18,1.18,.32,1) both;
}
@keyframes idcCardStamp{
  0%{opacity:0;transform:scale(1.14) rotate(-3.5deg)}
  100%{opacity:1;transform:scale(1) rotate(0deg)}
}
.idc-card-tilt canvas{display:block;width:100%;height:auto}
.idc-card-sheen{
  position:absolute;inset:0;pointer-events:none;border-radius:14px;
  background:linear-gradient(122deg,transparent 24%,rgba(255,255,255,.38) 46%,rgba(204,247,58,.18) 54%,transparent 72%);
  mix-blend-mode:screen;opacity:.65;
  transition:background-position .12s ease-out;
}

.idc-gifts{
  display:flex;align-items:center;justify-content:center;gap:9px;flex-wrap:wrap;
  max-width:min(680px,92vw);
}
.idc-gift{
  display:inline-flex;align-items:center;gap:6px;
  padding:6px 12px;border-radius:var(--lz-r-pill,999px);
  background:var(--lz-white,#ffffff);color:var(--lz-ink,#14181f);
  border:var(--lz-stroke,2px) solid var(--lz-ink,#14181f);
  box-shadow:var(--lz-shadow-xs,2px 2px 0 rgba(20,24,31,.14));
  font:800 12.5px/1.1 var(--font-ui);font-variant-numeric:tabular-nums;
}
.idc-gift svg{width:15px;height:15px;color:var(--lz-jade,#00b894);flex:none}
.idc-gift-lbl{
  font:900 11px/1 var(--font-display);letter-spacing:.1em;
  padding:3px 8px;border-radius:var(--lz-r-xs,6px);
  background:var(--lz-lime,#ccf73a);color:var(--lz-ink,#14181f);
  border:1.5px solid var(--lz-ink,#14181f);
}

.idc-rev-actions{
  display:flex;align-items:center;justify-content:center;gap:10px;flex-wrap:wrap;margin-top:2px;
}

#lz-idcard-cutscene button:focus-visible{outline:2px solid var(--lz-jade,#00b894);outline-offset:2px}
@media (max-width:720px){
  .idc-dock{padding:14px 14px 12px}
  .idc-dock .reg-speaker{right:10px;transform:translateY(-68%)}
  .idc-dock .reg-portrait{width:58px}
  .idc-line{margin:0 0 10px;font-size:14.5px}
  .idc-btn-lime{width:100%;padding:10px 16px;font-size:14px}
}
@media (prefers-reduced-motion:reduce){
  #lz-idcard-cutscene::before,.idc-flash.bang,.idc-card-tilt,.idc-count.pop{animation:none}
}
`;

export function createIdCardCutscene({ engine, sound } = {}) {
  let active = null;
  let disposed = false;

  function play(profile = {}, opts = {}) {
    if (active) return active.promise;
    if (disposed) return Promise.reject(new Error('办证窗口已关闭'));

    const keepCurtainOnResolve = Boolean(opts?.keepCurtainOnResolve);
    const onReviewReady = typeof opts?.onReviewReady === 'function' ? opts.onReviewReady : null;
    const onBeforeFinish = typeof opts?.onBeforeFinish === 'function' ? opts.onBeforeFinish : null;

    // 防御清理：Screen 1 / Screen 2 展示前绝不能存在遮盖画布的过场幕布
    const staleCurtain = document.getElementById('lz-onboarding-curtain');
    if (staleCurtain) staleCurtain.remove();

    let styleEl = document.querySelector('#lz-idcard-cutscene-style');
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = 'lz-idcard-cutscene-style';
      document.head.append(styleEl);
    }
    styleEl.textContent = CSS;

    const root = document.createElement('dialog');
    root.id = 'lz-idcard-cutscene';
    root.setAttribute('aria-label', '网上柳州 · 新市民服务中心');
    root.innerHTML = `
      <div class="idc-vf" data-idc-vf aria-hidden="true"><i></i><i></i><i></i><i></i></div>
      <div class="idc-topbar" data-idc-topbar>
        <span class="idc-live-pill"><span class="idc-live-dot"></span><span>LIVE · 柳州新市民入城登记</span></span>
        <button type="button" class="idc-skip" data-idc-skip>跳过拍证</button>
      </div>
      <div class="idc-count" data-idc-count aria-live="polite"></div>
      <div class="idc-flash" aria-hidden="true"></div>

      <footer class="idc-dock" data-idc-dock>
        ${clerkSpeaker}
        <p class="idc-line"><span data-line aria-live="polite"></span></p>
        <div class="idc-controls">
          <div class="idc-picks">
            <div class="idc-pick-group" role="group" aria-label="证件照底色">
              <span class="idc-pick-lbl">底色</span>
              ${Object.values(PHOTO_BACKDROP_PRESETS)
                .map(
                  (bg, idx) => `<button type="button" class="idc-pill${idx === 0 ? ' is-active' : ''}" data-idc-bg="${bg.id}">
                    <span class="idc-swatch" style="--sw:${bg.hex}"></span><span>${bg.label}</span>
                  </button>`
                )
                .join('')}
            </div>
            <div class="idc-pick-group" role="group" aria-label="拍照表情">
              <span class="idc-pick-lbl">表情</span>
              ${Object.values(PHOTO_POSE_PRESETS)
                .map(
                  (p, idx) => `<button type="button" class="idc-pill${idx === 0 ? ' is-active' : ''}" data-idc-pose="${p.id}">
                    <span>${p.label}</span>
                  </button>`
                )
                .join('')}
            </div>
          </div>
          <button type="button" class="idc-btn-lime" data-idc-shoot>${ICON.camera}<span>咔嚓拍照</span></button>
        </div>
      </footer>

      <section class="idc-review" data-idc-review hidden aria-label="市民通行证核发">
        <div class="idc-rev-head">
          <span class="idc-rev-badge">CITIZEN PASS · 核发成功</span>
          <span class="idc-rev-sub">你的柳州市民通行证已出炉，欢迎入住！</span>
        </div>
        <div class="idc-card-stage" data-idc-stage>
          <div class="idc-card-tilt" data-idc-tilt>
            <div data-idc-proof role="img" aria-label="网上柳州市民通行证"></div>
            <div class="idc-card-sheen" data-idc-sheen></div>
          </div>
        </div>
        <div class="idc-gifts">
          <span class="idc-gift-lbl">新市民入城礼</span>
          <span class="idc-gift">${ICON.key}<span>1802 江景公寓钥匙</span></span>
          <span class="idc-gift">${ICON.bolt}<span>九号猎户座电驴</span></span>
          <span class="idc-gift">${ICON.coin}<span data-starting-coins>¥${STARTING_COINS} 启程柳币</span></span>
        </div>
        <div class="idc-rev-actions">
          <button type="button" class="idc-btn-ghost" data-idc-retake>${ICON.retake}<span>重拍</span></button>
          <button type="button" class="idc-btn-ghost" data-idc-dl>${ICON.download}<span>保存通行证</span></button>
          <button type="button" class="idc-btn-lime" data-idc-go>${ICON.elevator}<span>领取通行证 · 乘电梯入住 1802</span></button>
        </div>
      </section>
    `;

    const find = (s) => root.querySelector(s);
    const line = find('[data-line]');
    const count = find('[data-idc-count]');
    const vfEl = find('[data-idc-vf]');
    const topbarEl = find('[data-idc-topbar]');
    const dockEl = find('[data-idc-dock]');
    const reviewEl = find('[data-idc-review]');
    const proofEl = find('[data-idc-proof]');
    const tiltEl = find('[data-idc-tilt]');
    const sheenEl = find('[data-idc-sheen]');
    const stageEl = find('[data-idc-stage]');
    const shoot = find('[data-idc-shoot]');
    const skip = find('[data-idc-skip]');
    const retake = find('[data-idc-retake]');
    const download = find('[data-idc-dl]');
    const claim = find('[data-idc-go]');

    const greeting = '来啦！坐好看看镜头，自然笑一下，马上给你拍居民证哦！';
    const voice = new Audio(assetUrl('/public/audio/id-booth-greeting.mp3?v=20261204b'));
    voice.preload = 'auto';
    const syncVolume = () => {
      const prefs = sound?.getPrefs?.();
      if (prefs?.muted || sound?.isDirectorSilent) {
        voice.volume = 0;
        return;
      }
      const masterScale = (prefs?.master ?? 0.72) / 0.72;
      const uiScale = (prefs?.ui ?? 0.68) / 0.68;
      voice.volume = Math.max(0, Math.min(1, 0.85 * masterScale * uiScale));
    };
    syncVolume();
    const unsubscribe = sound?.onChange?.(syncVolume);

    const resumeWorld = engine.isRunning;
    const viewport = engine.renderer.domElement;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const residentNo = profile.residentNo || generateResidentNo();
    const issuedAt = Date.now();

    let resolve;
    let reject;
    const promise = new Promise((ok, fail) => {
      resolve = ok;
      reject = fail;
    });

    let booth;
    let frame = 0;
    let phase = 'live';
    let started = performance.now();
    let phaseStart = started;
    let last = 0;
    let snapshot = null;
    let lastCount = '';
    let reviewReady = false;
    let activeBgId = 'blue';
    let activePoseId = 'smile';

    function stop(error) {
      if (!active) return;
      active = null;
      cancelAnimationFrame(frame);
      voice.pause();
      unsubscribe?.();
      const holdCurtain = !error && keepCurtainOnResolve;
      if (holdCurtain) {
        mountElevatorCurtain({
          floor: '1F',
          progressPct: 14,
          status: '正在直达 1802 室 · 江景落地窗已就绪',
        });
      }
      if (!error && onBeforeFinish) {
        try {
          onBeforeFinish(snapshot);
        } catch (err) {
          console.warn('[IdCardCutscene] onBeforeFinish error:', err);
        }
      }
      booth?.dispose();
      root.close();
      root.remove();
      viewport.classList.remove('idc-active');
      if (resumeWorld && !holdCurtain) engine.resume();
      if (error) reject(error);
      else resolve(snapshot);
    }

    active = { promise, cancel: () => stop(new Error('办证过场已关闭')) };

    function showReviewControls() {
      if (reviewReady) return;
      reviewReady = true;
      proofEl.replaceChildren(snapshot.idCardCanvas);
      vfEl.hidden = true;
      topbarEl.hidden = true;
      dockEl.hidden = true;
      reviewEl.hidden = false;
      sound?.playEmotePop?.();
      claim.focus({ preventScroll: true });
      if (onReviewReady) {
        try {
          onReviewReady(snapshot);
        } catch (err) {
          console.warn('[IdCardCutscene] onReviewReady error:', err);
        }
      }
    }

    function encodeCompactIdPhoto(srcCanvas) {
      if (!srcCanvas) return '';
      try {
        const w = 160;
        const h = 200;
        const tmp = document.createElement('canvas');
        tmp.width = w;
        tmp.height = h;
        const ctx = tmp.getContext('2d');
        if (!ctx) return srcCanvas.toDataURL('image/jpeg', 0.78);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(srcCanvas, 0, 0, w, h);
        let url = '';
        try {
          const webp = tmp.toDataURL('image/webp', 0.78);
          if (typeof webp === 'string' && webp.startsWith('data:image/webp')) {
            url = webp;
          }
        } catch {}
        if (!url) {
          url = tmp.toDataURL('image/jpeg', 0.78);
        }
        tmp.width = 0;
        tmp.height = 0;
        return url;
      } catch {
        return '';
      }
    }

    function expose(now, fast) {
      booth.updateResident(0, 1);
      const photoCanvas = booth.takePhoto();
      const backdropColor = booth.getBackdropColor?.() || PHOTO_BACKDROP_PRESETS[activeBgId]?.hex || '#5aa8e6';
      const idCardCanvas = renderIdCardCanvas({
        ...profile,
        residentNo,
        issuedAt,
        photoCanvas,
        backdropColor,
      });
      snapshot = {
        residentNo,
        issuedAt,
        backdropColor,
        photoDataUrl: encodeCompactIdPhoto(photoCanvas),
        idCardCanvas,
      };
      booth.setCard(idCardCanvas);
      count.textContent = '';
      count.classList.remove('pop');
      voice.pause();
      if (!fast) {
        sound?.playCameraShutter?.();
        const flashEl = find('.idc-flash');
        flashEl.classList.remove('bang');
        void flashEl.offsetWidth;
        flashEl.classList.add('bang');
      }
      phase = 'review';
      phaseStart = fast ? now - 1000 : now;
      if (fast) showReviewControls();
    }

    function tick(now) {
      if (!active) return;
      try {
        const dt = Math.min(0.1, (now - (last || now)) / 1000);
        last = now;
        const age = (now - phaseStart) / 1000;
        let ready = 0;
        if (phase === 'countdown') {
          if (age >= 2.25) {
            expose(now, false);
          } else {
            ready = Math.min(1, age / 1.85);
            const digit = String(3 - Math.floor(age / 0.75));
            if (digit !== lastCount) {
              lastCount = digit;
              count.textContent = digit;
              count.classList.remove('pop');
              void count.offsetWidth;
              count.classList.add('pop');
              sound?.playUiClick?.();
            }
          }
        }
        const reviewAge = (now - phaseStart) / 1000;
        const progress = phase === 'review' ? Math.max(0, Math.min(1, (reviewAge - 0.12) / 0.34)) : 0;
        const reveal = reduced && progress > 0 ? 1 : progress * progress * (3 - 2 * progress);
        booth.draw({
          dt,
          elapsed: reduced ? 3 : (now - started) / 1000,
          reveal,
          ready,
          live: phase !== 'review',
          talking: phase === 'live' && !voice.paused,
        });
        if (phase === 'review' && reveal >= 1) showReviewControls();
        frame = requestAnimationFrame(tick);
      } catch (error) {
        stop(error);
      }
    }

    function jump() {
      if (phase === 'live' || phase === 'countdown') {
        expose(performance.now(), true);
      } else if (phase === 'review') {
        phaseStart = performance.now() - 1000;
        showReviewControls();
      }
    }

    function press(btn) {
      if (!btn) return;
      const bgId = btn.dataset.idcBg;
      if (bgId && phase === 'live') {
        activeBgId = bgId;
        booth?.setBackdropColor?.(bgId);
        sound?.playUiClick?.();
        root.querySelectorAll('[data-idc-bg]').forEach((el) => {
          el.classList.toggle('is-active', el.dataset.idcBg === bgId);
        });
        return;
      }
      const poseId = btn.dataset.idcPose;
      if (poseId && phase === 'live') {
        activePoseId = poseId;
        booth?.setPose?.(poseId);
        sound?.playUiClick?.();
        root.querySelectorAll('[data-idc-pose]').forEach((el) => {
          el.classList.toggle('is-active', el.dataset.idcPose === poseId);
        });
        return;
      }
      if (btn === skip) {
        sound?.playUiClick?.();
        jump();
        return;
      }
      if (btn === shoot && phase === 'live') {
        voice.pause();
        dockEl.hidden = true;
        phase = 'countdown';
        phaseStart = performance.now();
        lastCount = '';
        return;
      }
      if (phase !== 'review' || !reviewReady) return;
      if (btn === retake) {
        sound?.playUiClick?.();
        reviewEl.hidden = true;
        proofEl.replaceChildren();
        snapshot = null;
        booth.setCard(null);
        reviewReady = false;
        lastCount = '';
        vfEl.hidden = false;
        topbarEl.hidden = false;
        dockEl.hidden = false;
        find('.idc-flash').classList.remove('bang');
        phase = 'live';
        phaseStart = performance.now();
        line.textContent = '好哒！换个底色或表情，准备好再咔嚓一张！';
        shoot.focus({ preventScroll: true });
      } else if (btn === download) {
        sound?.playUiClick?.();
        const a = document.createElement('a');
        a.download = `网上柳州_市民通行证_${profile.name || '新市民'}.png`;
        a.href = snapshot.idCardCanvas.toDataURL('image/png');
        a.click();
      } else if (btn === claim) {
        sound?.playTeleport?.();
        stop();
      }
    }

    // Screen 2 鼠标跟随 3D 全息潮卡倾角与扫光
    stageEl.addEventListener('pointermove', (e) => {
      if (reduced || reviewEl.hidden) return;
      const rect = stageEl.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const nx = (e.clientX - rect.left) / rect.width - 0.5;
      const ny = (e.clientY - rect.top) / rect.height - 0.5;
      tiltEl.style.transform = `rotateX(${(-ny * 13).toFixed(2)}deg) rotateY(${(nx * 16).toFixed(2)}deg)`;
      const sx = Math.round((nx + 0.5) * 100);
      sheenEl.style.background = `linear-gradient(${115 + nx * 35}deg, transparent ${Math.max(5, sx - 28)}%, rgba(255,255,255,.42) ${sx}%, rgba(204,247,58,.22) ${Math.min(95, sx + 10)}%, transparent ${Math.min(100, sx + 28)}%)`;
    });
    stageEl.addEventListener('pointerleave', () => {
      tiltEl.style.transform = 'rotateX(0deg) rotateY(0deg)';
    });

    root.addEventListener('click', (e) => {
      try {
        press(e.target.closest('button'));
      } catch (error) {
        stop(error);
      }
    });
    root.addEventListener('cancel', (e) => {
      e.preventDefault();
      try {
        jump();
      } catch (error) {
        stop(error);
      }
    });

    try {
      engine.pause();
      booth = createIdPhotoBooth(engine, { gender: profile.gender, ...profile.avatarLook });
      booth.setBackdropColor(activeBgId);
      booth.setPose(activePoseId);
      viewport.classList.add('idc-active');
      document.body.append(root);
      root.showModal();
      shoot.focus({ preventScroll: true });
      line.textContent = greeting;
      voice.play().catch(() => {});
      started = phaseStart = performance.now();
      tick(started);
    } catch (error) {
      stop(error);
    }

    return promise;
  }

  return {
    play,
    get isPlaying() {
      return Boolean(active);
    },
    dispose() {
      disposed = true;
      active?.cancel();
    },
  };
}
