import type { HeightTier, LandmarkManifest, PickedBuilding } from "../types";

const TIER_INFO: Record<HeightTier, { label: string; color: string }> = {
  0: { label: "OSM 实测高度", color: "#3d8b85" },
  1: { label: "OSM 楼层推算", color: "#c59a51" },
  2: { label: "GHSL 卫星反演", color: "#6c8c9e" },
  3: { label: "12m 暂估体量", color: "#a6a89f" }
};

function esc(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export class DetailCardController {
  private cardEl: HTMLElement;
  private contentEl: HTMLElement;
  private closeBtn: HTMLButtonElement;
  private onCloseupLandmark: (id: string) => void;
  private onClear: () => void;

  constructor(
    cardEl: HTMLElement,
    contentEl: HTMLElement,
    closeBtn: HTMLButtonElement,
    onCloseupLandmark: (id: string) => void,
    onClear: () => void
  ) {
    this.cardEl = cardEl;
    this.contentEl = contentEl;
    this.closeBtn = closeBtn;
    this.onCloseupLandmark = onCloseupLandmark;
    this.onClear = onClear;

    this.closeBtn.addEventListener("click", () => {
      this.hide();
      this.onClear();
    });
  }

  public showLandmark(lm: LandmarkManifest): void {
    const idxStr = String(lm.index).padStart(2, "0");
    const coords = `${lm.coordinates[0].toFixed(4)}°E, ${lm.coordinates[1].toFixed(4)}°N`;
    const osmLink = lm.osmUrl
      ? `<a href="${esc(lm.osmUrl)}" target="_blank" rel="noopener noreferrer">OSM ↗</a>`
      : "";
    const architectText =
      lm.architect || (lm.category === "historic" ? "传统营建 / 公开资料" : "公开建筑资料");
    const districtSuffix = lm.districtName ? `<span>·</span><span>${esc(lm.districtName)}</span>` : "";
    const regionOrDistrict = lm.districtName ? `${lm.regionLabel} · ${lm.districtName}` : lm.regionLabel;

    this.contentEl.innerHTML = `
      <div class="detail-kicker">
        <span>#${idxStr}</span>
        <span>·</span>
        <span>${esc(lm.regionLabel)}</span>
        ${districtSuffix}
      </div>
      <h2 class="detail-title">${esc(lm.name)}</h2>
      <p class="detail-en">${esc(lm.en)}</p>
      <p class="detail-desc">${esc(lm.description)}</p>
      <div class="detail-meta-grid">
        <div><span>建筑高度</span><strong>${lm.height} m</strong></div>
        <div><span>建筑设计</span><strong>${esc(architectText)}</strong></div>
        <div><span>经纬度 (WGS84)</span><strong>${coords}</strong></div>
        <div><span>所属片区</span><strong>${esc(regionOrDistrict)}</strong></div>
      </div>
      <div class="detail-actions">
        <div class="detail-links">
          <a href="${esc(lm.sourceUrl)}" target="_blank" rel="noopener noreferrer">${esc(lm.sourceLabel)} ↗</a>
          ${osmLink}
        </div>
        <button id="btn-landmark-closeup" class="detail-closeup-btn" type="button">近看建筑 ↗</button>
      </div>
    `;

    const btn = this.contentEl.querySelector<HTMLButtonElement>("#btn-landmark-closeup");
    btn?.addEventListener("click", () => this.onCloseupLandmark(lm.id));
    this.cardEl.hidden = false;
  }

  public showBuilding(b: PickedBuilding): void {
    const tierMeta = TIER_INFO[b.tier];
    const title = b.name ? b.name : "普通建筑轮廓";
    const coords = `${b.lonLat[0].toFixed(5)}°E, ${b.lonLat[1].toFixed(5)}°N`;

    this.contentEl.innerHTML = `
      <div class="detail-kicker">
        <span>城区建筑拾取</span>
        <span>·</span>
        <span>${esc(b.district)}</span>
      </div>
      <h2 class="detail-title">${esc(title)}</h2>
      <p class="detail-en">CHUNK ${esc(b.chunkId.toUpperCase())} · #${b.buildingIndex}</p>
      <div class="detail-meta-grid">
        <div><span>建筑高度</span><strong>${b.heightM.toFixed(1)} m</strong></div>
        <div><span>高度数据来源</span><span class="tier-badge" style="background:${tierMeta.color}">${tierMeta.label}</span></div>
        <div><span>所属行政区</span><strong>${esc(b.district)}</strong></div>
        <div><span>WGS84 坐标</span><strong>${coords}</strong></div>
      </div>
      <div class="detail-actions">
        <span style="font-size:11px;color:#5a6a6c">点击空白处或按 Esc 取消高亮</span>
      </div>
    `;
    this.cardEl.hidden = false;
  }

  public hide(): void {
    this.cardEl.hidden = true;
  }
}

