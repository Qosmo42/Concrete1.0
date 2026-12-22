import type { LandmarkManifest } from "../types";

function drawSilhouette(id: string, x: number, baseY: number, w: number, h: number): string {
  const cx = x + w * 0.5;
  switch (id) {
    case "greenland-468": {
      const spireH = h * 0.14;
      return `<polygon class="sky-silhouette" points="${x},${baseY} ${x + w * 0.15},${baseY - h * 0.85} ${cx},${baseY - h} ${x + w * 0.85},${baseY - h * 0.85} ${x + w},${baseY}" fill="#2b3d40" />
        <line x1="${cx}" y1="${baseY - h * 0.85}" x2="${cx}" y2="${baseY - h - spireH * 0.1}" stroke="#dfb968" stroke-width="1.2" />`;
    }
    case "tianfu-park-cbd": {
      return `<polygon class="sky-silhouette" points="${x},${baseY} ${x + w * 0.08},${baseY - h * 0.78} ${x + w * 0.28},${baseY - h * 0.92} ${cx},${baseY - h} ${x + w * 0.72},${baseY - h * 0.92} ${x + w * 0.92},${baseY - h * 0.78} ${x + w},${baseY}" fill="#283a3d" />
        <polygon points="${cx},${baseY - h} ${x + w * 0.72},${baseY - h * 0.92} ${x + w * 0.62},${baseY} ${cx},${baseY}" fill="rgba(223,185,104,0.16)" />
        <line x1="${cx}" y1="${baseY - h}" x2="${cx}" y2="${baseY - h * 0.12}" stroke="#dfb968" stroke-width="1.1" opacity="0.82" />`;
    }
    case "panda-tower-339": {
      const podY = baseY - h * 0.64;
      return `<rect class="sky-silhouette" x="${cx - 4}" y="${baseY - h * 0.66}" width="8" height="${h * 0.66}" fill="#2b3d40" />
        <ellipse class="sky-silhouette" cx="${cx}" cy="${podY}" rx="${w * 0.48}" ry="9" fill="#3a4f52" />
        <line x1="${cx}" y1="${podY - 6}" x2="${cx}" y2="${baseY - h}" stroke="#2b3d40" stroke-width="2.4" />`;
    }
    case "ifs-chengdu": {
      const gap = w * 0.14;
      const tw = (w - gap) * 0.5;
      return `<rect class="sky-silhouette" x="${x}" y="${baseY - h}" width="${tw}" height="${h}" rx="1.5" fill="#2b3d40" />
        <rect class="sky-silhouette" x="${x + tw + gap}" y="${baseY - h}" width="${tw}" height="${h}" rx="1.5" fill="#2b3d40" />
        <rect class="sky-silhouette" x="${x - 4}" y="${baseY - h * 0.18}" width="${w + 8}" height="${h * 0.18}" fill="#3d5053" />`;
    }
    case "twin-towers": {
      const gap = w * 0.22;
      const tw = (w - gap) * 0.5;
      return `<rect class="sky-silhouette" x="${x}" y="${baseY - h}" width="${tw}" height="${h}" rx="1" fill="#2b3d40" />
        <rect class="sky-silhouette" x="${x + tw + gap}" y="${baseY - h}" width="${tw}" height="${h}" rx="1" fill="#2b3d40" />
        <line x1="${x + tw * 0.5}" y1="${baseY - h * 0.85}" x2="${x + tw * 0.5}" y2="${baseY - h * 0.15}" stroke="#dfb968" stroke-width="1.3" opacity="0.85" />
        <line x1="${x + tw + gap + tw * 0.5}" y1="${baseY - h * 0.85}" x2="${x + tw + gap + tw * 0.5}" y2="${baseY - h * 0.15}" stroke="#dfb968" stroke-width="1.3" opacity="0.85" />`;
    }
    case "europe-center": {
      return `<polygon class="sky-silhouette" points="${x},${baseY} ${x + w * 0.12},${baseY - h} ${x + w * 0.88},${baseY - h * 0.94} ${x + w},${baseY}" fill="#2b3d40" />`;
    }
    case "global-center": {
      return `<path class="sky-silhouette" d="M ${x} ${baseY} L ${x + 6} ${baseY - h * 0.72} Q ${cx} ${baseY - h * 1.16} ${x + w - 6} ${baseY - h * 0.72} L ${x + w} ${baseY} Z" fill="#2b3d40" />`;
    }
    case "panda-base": {
      return `<polygon class="sky-silhouette" points="${x + w * 0.15},${baseY} ${cx},${baseY - h} ${x + w * 0.85},${baseY}" fill="#3d8b85" />`;
    }
    case "wangjiang-tower": {
      return `<polygon class="sky-silhouette" points="${x},${baseY} ${x + w * 0.25},${baseY - h * 0.55} ${cx},${baseY - h} ${x + w * 0.75},${baseY - h * 0.55} ${x + w},${baseY}" fill="#8a4c3b" />`;
    }
    case "tianfu-airport": {
      const wingH = Math.max(12, h * 0.36);
      const wingSpan = w * 0.44;
      return `<path class="sky-silhouette" d="M ${x} ${baseY} Q ${x + wingSpan * 0.45} ${baseY - wingH * 1.15} ${cx - 8} ${baseY - wingH * 0.72} L ${cx - 8} ${baseY} Z" fill="#32464a" />
        <path class="sky-silhouette" d="M ${cx + 8} ${baseY} L ${cx + 8} ${baseY - wingH * 0.72} Q ${x + w - wingSpan * 0.45} ${baseY - wingH * 1.15} ${x + w} ${baseY} Z" fill="#32464a" />
        <rect class="sky-silhouette" x="${cx - 3.5}" y="${baseY - h * 0.86}" width="7" height="${h * 0.86}" fill="#2b3d40" />
        <polygon class="sky-silhouette" points="${cx - 10},${baseY - h * 0.86} ${cx + 10},${baseY - h * 0.86} ${cx + 13},${baseY - h} ${cx - 13},${baseY - h}" fill="#dfb968" />`;
    }
    default:
      return `<rect class="sky-silhouette" x="${x}" y="${baseY - h}" width="${w}" height="${h}" fill="#2b3d40" />`;
  }
}

function getSkylineShortName(lm: LandmarkManifest): string {
  const table: Record<string, string> = {
    "greenland-468": "蜀峰 468",
    "tianfu-park-cbd": "天府总部塔",
    "panda-tower-339": "339 熊猫塔",
    "ifs-chengdu": "IFS",
    "twin-towers": "天府双塔",
    "europe-center": "欧洲中心",
    "global-center": "环球中心",
    "tianfu-airport": "天府国际机场",
    "panda-base": "竹笋观光塔",
    "wangjiang-tower": "望江楼"
  };
  if (table[lm.id]) return table[lm.id];
  return lm.name
    .replace("绿地中心 · ", "")
    .replace("成都 ", "")
    .replace("国际金融中心", "")
    .replace("金融城", "")
    .replace("中国—", "")
    .replace("新世纪", "")
    .replace("熊猫基地 · ", "")
    .replace(" · 崇丽阁", "")
    .trim();
}

export function renderSkylineComparison(
  container: HTMLElement,
  landmarks: LandmarkManifest[],
  onSelectLandmark: (id: string) => void
): void {
  const items = landmarks
    .filter((l) => l.skylineCompare)
    .sort((a, b) => b.height - a.height);

  const pxPerMeter = 0.52;
  const baseY = 296;
  const svgH = 380;
  const gap = 22;

  let curX = 62;
  const placed = items.map((lm) => {
    const rawW = (lm.skylineWidthM ?? lm.footprintSize[0]) * pxPerMeter;
    const drawW = Math.max(20, rawW);
    const shortName = getSkylineShortName(lm);
    const shortNote = (lm.skylineNote || "").replace(/^\d+(?:\.\d+)?m\s*/, "");
    const slotW = Math.max(drawW + 20, shortName.length * 13 + 22, shortNote.length * 10 + 18, 108);
    const drawH = Math.max(12, lm.height * pxPerMeter);
    const slotX = curX;
    const x = slotX + (slotW - drawW) * 0.5;
    curX += slotW + gap;
    return { lm, shortName, shortNote, slotX, slotW, x, drawW, drawH };
  });

  const totalW = Math.max(960, Math.ceil(curX + 24));
  const ticks = [0, 100, 200, 300, 400, 468];

  const gridSvg = ticks
    .map((m) => {
      const y = baseY - m * pxPerMeter;
      return `<line x1="48" y1="${y.toFixed(1)}" x2="${totalW - 18}" y2="${y.toFixed(1)}" stroke="rgba(27,38,40,0.12)" stroke-dasharray="${m === 0 ? "none" : "3 3"}" />
        <text x="42" y="${(y + 4).toFixed(1)}" text-anchor="end" font-size="10.5" fill="#5a6a6c">${m}m</text>`;
    })
    .join("");

  const barsSvg = placed
    .map(({ lm, shortName, shortNote, slotX, slotW, x, drawW, drawH }) => {
      const cx = slotX + slotW * 0.5;
      const topY = baseY - drawH;
      return `<g class="skyline-bar-group" data-landmark-id="${lm.id}">
        <rect x="${slotX}" y="20" width="${slotW}" height="${svgH - 28}" fill="transparent" />
        ${drawSilhouette(lm.id, x, baseY, drawW, drawH)}
        <text x="${cx}" y="${topY - 7}" text-anchor="middle" font-size="11" font-weight="600" fill="#1b2628">${lm.height}m</text>
        <text x="${cx}" y="${baseY + 20}" text-anchor="middle" font-size="12" font-weight="600" fill="#1b2628">${shortName}</text>
        <text x="${cx}" y="${baseY + 37}" text-anchor="middle" font-size="10" fill="#5a6a6c">${shortNote}</text>
      </g>`;
    })
    .join("");

  container.innerHTML = `
    <svg class="skyline-svg" viewBox="0 0 ${totalW} ${svgH}" role="img" aria-label="成都天际线等比高度对比图">
      ${gridSvg}
      ${barsSvg}
    </svg>
  `;

  container.querySelectorAll<SVGGElement>(".skyline-bar-group").forEach((g) => {
    g.addEventListener("click", () => {
      const id = g.dataset.landmarkId;
      if (id) onSelectLandmark(id);
    });
  });
}

