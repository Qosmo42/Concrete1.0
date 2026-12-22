import type {
  CityManifest,
  LandmarkCategory,
  LandmarkManifest,
  LightPreset,
  LiveWeatherState,
  ObservationLens,
  RegionPreset,
  SeismicEvent
} from "../types";
import type { DragMode, LayerVisibility } from "../scene/ChengduScene";

export interface UiHandlers {
  onSelectRegion: (preset: RegionPreset) => void;
  onSelectLandmark: (id: string) => void;
  onSelectAxisCorridor: () => void;
  onToggleAxisCruise: () => void;
  onExitAxis: () => void;
  onChangeLens: (lens: ObservationLens) => void;
  onChangeLayers: (vis: LayerVisibility) => void;
  onChangeVScale: (scale: 1 | 2 | 4) => void;
  onSelectLightPreset: (preset: LightPreset) => void;
  onChangeSolarHour: (hour: number) => void;
  onChangeClarity: (clarity01: number) => void;
  onResetOverview: () => void;
  onSelectCore: () => void;
  onToggleTour: () => void;
  onChangeDragMode: (mode: DragMode) => void;
  onResetNorth: () => void;
  onZoom: (factor: number) => void;
  onShare: () => void;
  onOpenSources: () => void;
  onSkylineOpen: () => void;
}

export function formatHourClock(hour: number): string {
  const normalized = ((hour % 24) + 24) % 24;
  const h = Math.floor(normalized);
  const m = Math.round((normalized - h) * 60) % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export class UiControlsManager {
  private manifest: CityManifest;
  private presets: RegionPreset[];
  private handlers: UiHandlers;

  private activeCategory: "all" | "axis" | LandmarkCategory = "all";
  private searchQuery = "";
  private selectedLandmarkId: string | null = null;
  private activeRegionId: RegionPreset["id"] = "all";
  private customFocusName: string | null = null;
  private customFocusHint: string | null = null;
  private toastTimer: number | null = null;
  private chunkHideTimer: number | null = null;

  private leftRail = document.getElementById("left-rail")!;
  private regionGrid = document.getElementById("region-grid")!;
  private scaleSwitch = document.getElementById("scale-switch")!;
  private btnReset = document.getElementById("btn-reset")!;
  private btnCore = document.getElementById("btn-core")!;
  private axisCorridorBtn = document.getElementById("axis-corridor-btn")!;
  private snowTelephotoBtn = document.getElementById("snow-telephoto-btn")!;
  private axisBanner = document.getElementById("axis-banner")!;
  private axisOdometer = document.getElementById("axis-odometer")!;
  private btnAxisCruise = document.getElementById("btn-axis-cruise")!;
  private btnAxisExit = document.getElementById("btn-axis-exit")!;
  private searchInput = document.getElementById("landmark-search") as HTMLInputElement;
  private landmarkList = document.getElementById("landmark-list")!;
  private landmarkCountPill = document.getElementById("landmark-count-pill")!;
  private buildingCountEl = document.getElementById("building-count")!;

  private breadcrumbEl = document.getElementById("breadcrumb")!;
  private weatherChipText = document.getElementById("weather-chip-text")!;
  private hintTextEl = document.getElementById("hint-text")!;
  private chunkProgressEl = document.getElementById("chunk-progress")!;
  private compassNeedle = document.getElementById("compass-needle")!;
  private tourBtn = document.getElementById("btn-tour")!;
  private dragModeToggle = document.getElementById("drag-mode-toggle")!;
  private toastEl = document.getElementById("toast")!;

  private lensPanel = document.getElementById("lens-panel")!;
  private atmospherePanel = document.getElementById("atmosphere-panel")!;
  private btnLens = document.getElementById("btn-lens")!;
  private btnAtmosphere = document.getElementById("btn-atmosphere")!;

  private provenanceLegend = document.getElementById("provenance-legend")!;
  private seismicSummary = document.getElementById("seismic-summary")!;
  private seismicList = document.getElementById("seismic-list")!;

  private solarSlider = document.getElementById("solar-time-slider") as HTMLInputElement;
  private solarReadout = document.getElementById("solar-time-readout")!;
  private claritySlider = document.getElementById("clarity-slider") as HTMLInputElement;
  private clarityReadout = document.getElementById("clarity-readout")!;

  private weatherVerdict = document.getElementById("weather-verdict")!;
  private weatherScoreBadge = document.getElementById("weather-score-badge")!;
  private weatherMetrics = document.getElementById("weather-metrics")!;

  constructor(manifest: CityManifest, presets: RegionPreset[], handlers: UiHandlers) {
    this.manifest = manifest;
    this.presets = presets;
    this.handlers = handlers;

    this.renderRegionButtons();
    this.renderLandmarkList();
    this.bindEvents();
    this.buildingCountEl.textContent = `城区建筑 ${manifest.counts.total.toLocaleString()} 栋`;
  }

  private renderRegionButtons(): void {
    const narrative = this.presets.filter(
      (p) => p.id !== "all" && p.id !== "core" && p.id !== "snow-telephoto" && p.id !== "axis-corridor"
    );
    this.regionGrid.innerHTML = narrative
      .map(
        (p) => `
      <button type="button" class="region-btn" data-region="${p.id}">
        <strong>${p.name}</strong>
        <small>${p.subtitle}</small>
      </button>
    `
      )
      .join("");

    this.scaleSwitch.querySelectorAll<HTMLButtonElement>(".scale-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const scale = btn.dataset.scale;
        if (scale === "core") {
          this.handlers.onSelectCore();
        } else {
          this.handlers.onResetOverview();
        }
        this.closeMobileRail();
      });
    });

    this.regionGrid.querySelectorAll<HTMLButtonElement>(".region-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const preset = this.presets.find((p) => p.id === btn.dataset.region);
        if (preset) {
          this.setActiveRegion(preset.id);
          this.handlers.onSelectRegion(preset);
          this.closeMobileRail();
        }
      });
    });

    this.axisCorridorBtn.addEventListener("click", () => {
      this.handlers.onSelectAxisCorridor();
      this.closeMobileRail();
    });

    this.snowTelephotoBtn.addEventListener("click", () => {
      const snowPreset = this.presets.find((p) => p.id === "snow-telephoto");
      if (snowPreset) {
        this.setActiveRegion(snowPreset.id);
        this.handlers.onSelectRegion(snowPreset);
        this.closeMobileRail();
      }
    });
  }

  public setActiveRegion(regionId: RegionPreset["id"]): void {
    this.activeRegionId = regionId;
    this.customFocusName = null;
    this.customFocusHint = null;
    this.regionGrid.querySelectorAll<HTMLButtonElement>(".region-btn").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.region === regionId);
    });
    this.axisCorridorBtn.classList.toggle("is-active", regionId === "axis-corridor");
    this.snowTelephotoBtn.classList.toggle("is-active", regionId === "snow-telephoto");
    this.scaleSwitch.querySelectorAll<HTMLButtonElement>(".scale-btn").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.scale === regionId);
    });
    this.btnReset.classList.toggle("is-active", regionId === "all");
    this.btnCore.classList.toggle("is-active", regionId === "core");

    const preset = this.presets.find((p) => p.id === regionId);
    if (preset) {
      this.breadcrumbEl.textContent = `成都 / ${preset.name}`;
      if (preset.hint) {
        this.hintTextEl.textContent = preset.hint;
      }
    }
  }

  public setCustomFocusBreadcrumb(name: string, hint?: string): void {
    this.customFocusName = name;
    this.customFocusHint = hint ?? null;
    this.regionGrid.querySelectorAll<HTMLButtonElement>(".region-btn").forEach((b) => b.classList.remove("is-active"));
    this.axisCorridorBtn.classList.remove("is-active");
    this.snowTelephotoBtn.classList.remove("is-active");
    this.scaleSwitch.querySelectorAll<HTMLButtonElement>(".scale-btn").forEach((b) => b.classList.remove("is-active"));
    this.btnReset.classList.remove("is-active");
    this.btnCore.classList.remove("is-active");
    this.breadcrumbEl.textContent = `成都 / ${name}`;
    if (hint) {
      this.hintTextEl.textContent = hint;
    }
  }

  public renderLandmarkList(): void {
    const q = this.searchQuery.trim().toLowerCase();
    const filtered = this.manifest.landmarks.filter((lm) => {
      if (this.activeCategory === "axis") {
        if (!lm.onCentralAxis) return false;
      } else if (this.activeCategory !== "all" && lm.category !== this.activeCategory) {
        return false;
      }
      if (!q) return true;
      return (
        lm.name.toLowerCase().includes(q) ||
        lm.en.toLowerCase().includes(q) ||
        lm.regionLabel.toLowerCase().includes(q) ||
        (lm.districtName || "").toLowerCase().includes(q) ||
        (lm.architect || "").toLowerCase().includes(q)
      );
    });

    if (this.activeCategory === "axis") {
      filtered.sort((a, b) => (a.axisKm ?? 0) - (b.axisKm ?? 0) || a.index - b.index);
    }

    this.landmarkCountPill.textContent = `${filtered.length} / ${this.manifest.landmarks.length} 处`;

    this.landmarkList.innerHTML = filtered
      .map(
        (lm) => {
          const kmStr =
            this.activeCategory === "axis" && typeof lm.axisKm === "number"
              ? lm.axisKm === 0
                ? "0km 原点 · "
                : lm.axisKm < 0
                  ? `北 ${Math.abs(lm.axisKm)}km · `
                  : `南 ${lm.axisKm}km · `
              : "";
          return `
      <button type="button" class="landmark-item${lm.id === this.selectedLandmarkId ? " is-selected" : ""}" data-id="${lm.id}" role="listitem">
        <span class="lm-idx">${String(lm.index).padStart(2, "0")}</span>
        <span class="lm-body">
          <span class="lm-name">${lm.name}</span>
          <span class="lm-meta">${kmStr}${lm.regionLabel}${lm.districtName ? ` · ${lm.districtName}` : ""}</span>
        </span>
        <span class="lm-height">${lm.height}m</span>
      </button>
    `;
        }
      )
      .join("");

    this.landmarkList.querySelectorAll<HTMLButtonElement>(".landmark-item").forEach((item) => {
      item.addEventListener("click", () => {
        const id = item.dataset.id;
        if (id) {
          this.handlers.onSelectLandmark(id);
          this.closeMobileRail();
        }
      });
    });
  }

  public setSelectedLandmark(lm: LandmarkManifest | null): void {
    this.selectedLandmarkId = lm?.id ?? null;
    this.landmarkList.querySelectorAll<HTMLButtonElement>(".landmark-item").forEach((el) => {
      el.classList.toggle("is-selected", el.dataset.id === this.selectedLandmarkId);
    });
    if (lm) {
      const place = lm.districtName ? `${lm.regionLabel} · ${lm.districtName}` : lm.regionLabel;
      this.breadcrumbEl.textContent = `成都 / ${place} / ${lm.name}`;
      this.hintTextEl.textContent = "左键/双指平移 · 右键/Shift旋转 · 点击「近看建筑」或任意建筑查看详情";
    } else {
      if (this.customFocusName) {
        this.breadcrumbEl.textContent = `成都 / ${this.customFocusName}`;
        if (this.customFocusHint) {
          this.hintTextEl.textContent = this.customFocusHint;
        }
      } else {
        const preset = this.presets.find((p) => p.id === this.activeRegionId);
        this.breadcrumbEl.textContent = `成都 / ${preset ? preset.name : "大成都全域"}`;
        if (preset?.hint) {
          this.hintTextEl.textContent = preset.hint;
        }
      }
    }
  }

  private bindEvents(): void {
    // Search & Category filters
    this.searchInput.addEventListener("input", () => {
      this.searchQuery = this.searchInput.value;
      this.renderLandmarkList();
    });

    document.querySelectorAll<HTMLButtonElement>("#category-pills .cat-pill").forEach((pill) => {
      pill.addEventListener("click", () => {
        const cat = (pill.dataset.cat as "all" | "axis" | LandmarkCategory) || "all";
        this.activeCategory = cat;
        document.querySelectorAll("#category-pills .cat-pill").forEach((p) => {
          p.classList.toggle("is-active", p === pill);
        });
        this.renderLandmarkList();
      });
    });

    // Mobile drawer
    document.getElementById("mobile-rail-toggle")?.addEventListener("click", () => {
      this.leftRail.classList.add("is-open");
    });
    document.getElementById("rail-close-btn")?.addEventListener("click", () => this.closeMobileRail());

    // Popovers
    this.btnLens.addEventListener("click", () => this.togglePopover("lens"));
    this.btnAtmosphere.addEventListener("click", () => this.togglePopover("atmosphere"));
    document.getElementById("weather-chip")?.addEventListener("click", () => this.togglePopover("atmosphere", true));

    document.querySelectorAll<HTMLButtonElement>(".popover-close").forEach((btn) => {
      btn.addEventListener("click", () => this.closePopovers());
    });

    // Modals
    document.getElementById("btn-skyline")?.addEventListener("click", () => {
      this.closePopovers();
      this.handlers.onSkylineOpen();
      (document.getElementById("skyline-dialog") as HTMLDialogElement).showModal();
    });
    document.getElementById("btn-help")?.addEventListener("click", () => {
      this.closePopovers();
      (document.getElementById("help-dialog") as HTMLDialogElement).showModal();
    });
    document.getElementById("open-sources")?.addEventListener("click", () => {
      this.handlers.onOpenSources();
      (document.getElementById("sources-dialog") as HTMLDialogElement).showModal();
    });
    document.querySelectorAll<HTMLButtonElement>("[data-close-dialog]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.closeDialog;
        if (id) (document.getElementById(id) as HTMLDialogElement | null)?.close();
      });
    });

    // Click backdrop to close <dialog>
    document.querySelectorAll<HTMLDialogElement>("dialog.modal-dialog").forEach((dlg) => {
      dlg.addEventListener("click", (e) => {
        if (e.target === dlg) dlg.close();
      });
    });

    // Observation Lenses
    document.querySelectorAll<HTMLInputElement>('input[name="obs-lens"]').forEach((radio) => {
      radio.addEventListener("change", () => {
        if (!radio.checked) return;
        const lens = radio.value as ObservationLens;
        this.syncLensPanels(lens);
        this.handlers.onChangeLens(lens);
      });
    });

    // Layer Checkboxes
    const layerIds = ["chk-buildings", "chk-roads", "chk-waterpark", "chk-borders", "chk-estimated", "chk-mountains"];
    layerIds.forEach((id) => {
      document.getElementById(id)?.addEventListener("change", () => {
        this.handlers.onChangeLayers(this.getLayerVisibility());
      });
    });

    // Vertical Scale
    document.querySelectorAll<HTMLButtonElement>("#vscale-group .seg-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const s = Number(btn.dataset.vscale) as 1 | 2 | 4;
        this.setVScaleActive(s);
        this.handlers.onChangeVScale(s);
      });
    });

    // Lighting Presets
    document.querySelectorAll<HTMLButtonElement>("#light-presets .preset-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const preset = btn.dataset.preset as LightPreset;
        this.setLightPresetActive(preset);
        this.handlers.onSelectLightPreset(preset);
      });
    });

    // Solar Time & Clarity Sliders
    this.solarSlider.addEventListener("input", () => {
      const hour = Number(this.solarSlider.value);
      this.solarReadout.textContent = formatHourClock(hour);
      this.setLightPresetActive(null);
      this.handlers.onChangeSolarHour(hour);
    });

    this.claritySlider.addEventListener("input", () => {
      const pct = Number(this.claritySlider.value);
      this.clarityReadout.textContent = `${pct}%`;
      this.handlers.onChangeClarity(pct / 100);
    });

    document.getElementById("atmo-snow-btn")?.addEventListener("click", () => {
      const snowPreset = this.presets.find((p) => p.id === "snow-telephoto");
      if (snowPreset) {
        this.closePopovers();
        this.setActiveRegion(snowPreset.id);
        this.handlers.onSelectRegion(snowPreset);
      }
    });

    // Bottom bar & Share
    this.btnReset.addEventListener("click", () => this.handlers.onResetOverview());
    this.btnCore.addEventListener("click", () => this.handlers.onSelectCore());
    this.tourBtn.addEventListener("click", () => this.handlers.onToggleTour());
    this.dragModeToggle.querySelectorAll<HTMLButtonElement>(".drag-mode-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const mode = (btn.dataset.dragMode === "rotate" ? "rotate" : "pan") as DragMode;
        this.setDragModeActive(mode);
        this.handlers.onChangeDragMode(mode);
      });
    });
    this.btnAxisCruise.addEventListener("click", () => this.handlers.onToggleAxisCruise());
    this.btnAxisExit.addEventListener("click", () => this.handlers.onExitAxis());
    document.getElementById("compass-btn")?.addEventListener("click", () => this.handlers.onResetNorth());
    document.getElementById("btn-zoom-in")?.addEventListener("click", () => this.handlers.onZoom(0.76));
    document.getElementById("btn-zoom-out")?.addEventListener("click", () => this.handlers.onZoom(1.32));
    document.getElementById("btn-share")?.addEventListener("click", () => this.handlers.onShare());
  }

  public getLayerVisibility(): LayerVisibility {
    return {
      buildings: (document.getElementById("chk-buildings") as HTMLInputElement).checked,
      roads: (document.getElementById("chk-roads") as HTMLInputElement).checked,
      waterPark: (document.getElementById("chk-waterpark") as HTMLInputElement).checked,
      borders: (document.getElementById("chk-borders") as HTMLInputElement).checked,
      showEstimated: (document.getElementById("chk-estimated") as HTMLInputElement).checked,
      mountains: (document.getElementById("chk-mountains") as HTMLInputElement).checked
    };
  }

  public syncLensPanels(lens: ObservationLens): void {
    const radio = document.querySelector<HTMLInputElement>(`input[name="obs-lens"][value="${lens}"]`);
    if (radio) radio.checked = true;
    this.provenanceLegend.hidden = lens !== "provenance";
    this.seismicSummary.hidden = lens !== "geomorph";
    this.axisBanner.hidden = lens !== "axis";
    if (lens !== "axis") {
      this.setAxisCruiseRunning(false);
      this.resetAxisOdometer();
      if (this.activeRegionId === "axis-corridor") {
        this.axisCorridorBtn.classList.remove("is-active");
      }
    }
  }

  public setAxisCruiseRunning(running: boolean): void {
    this.btnAxisCruise.classList.toggle("is-running", running);
    this.btnAxisCruise.textContent = running ? "❚❚ 停止巡航" : "▷ 纵贯中轴巡航";
  }

  public updateAxisOdometer(km: number, label: string): void {
    if (Math.abs(km) < 0.25) {
      this.axisOdometer.textContent = "当前里程：0 km · 天府广场原点";
    } else if (km > 0) {
      this.axisOdometer.textContent = `当前里程：南 ${km.toFixed(1)} km · ${label}`;
    } else {
      this.axisOdometer.textContent = `当前里程：北 ${Math.abs(km).toFixed(1)} km · ${label}`;
    }
  }

  public resetAxisOdometer(): void {
    this.axisOdometer.textContent = "成都市域实景 84.9 km · 0 km 天府广场";
  }

  public setVScaleActive(scale: 1 | 2 | 4): void {
    document.querySelectorAll<HTMLButtonElement>("#vscale-group .seg-btn").forEach((btn) => {
      btn.classList.toggle("is-active", Number(btn.dataset.vscale) === scale);
    });
  }

  public setLightPresetActive(preset: LightPreset | null): void {
    document.querySelectorAll<HTMLButtonElement>("#light-presets .preset-btn").forEach((btn) => {
      btn.classList.toggle("is-active", preset !== null && btn.dataset.preset === preset);
    });
  }

  public setSolarHourDisplay(hour: number): void {
    this.solarSlider.value = String(hour);
    this.solarReadout.textContent = formatHourClock(hour);
  }

  public setClarityDisplay(clarity01: number): void {
    const pct = Math.round(clarity01 * 100);
    this.claritySlider.value = String(pct);
    this.clarityReadout.textContent = `${pct}%`;
  }

  public updateWeatherUI(w: LiveWeatherState): void {
    this.weatherChipText.textContent = `实况 ${Math.round(w.temperatureC)}°C · 观山 ${w.snowScore}%`;
    this.weatherVerdict.textContent = `${w.snowVerdict}（${w.weatherLabel}）`;
    this.weatherScoreBadge.textContent = `${w.snowScore}%`;
    this.weatherMetrics.innerHTML = `
      <span>气温 ${w.temperatureC}°C</span>
      <span>湿度 ${w.relativeHumidity}%</span>
      <span>能见度 ${w.visibilityKm} km</span>
      <span>PM2.5 ${w.pm25}</span>
      <span>云量 ${w.cloudCover}%</span>
    `;
  }

  public updateSeismicList(events: SeismicEvent[]): void {
    if (events.length === 0) {
      this.seismicList.textContent = "近期 350 km 内暂无 2.5 级以上记录";
      return;
    }
    this.seismicList.replaceChildren();
    for (const ev of events.slice(0, 5)) {
      const row = document.createElement("div");
      row.className = "seismic-row";
      const left = document.createElement("span");
      const strong = document.createElement("strong");
      strong.textContent = `M${ev.magnitude.toFixed(1)}`;
      left.append(strong, document.createTextNode(` ${ev.place}`));
      const right = document.createElement("span");
      right.textContent = `${ev.directionLabel} ${ev.distKm}km`;
      row.append(left, right);
      this.seismicList.appendChild(row);
    }
  }

  public updateChunkProgress(loaded: number, total: number, activeInMemory?: number, isIdle?: boolean): void {
    if (total === 0) return;
    if (this.chunkHideTimer !== null) {
      clearTimeout(this.chunkHideTimer);
      this.chunkHideTimer = null;
    }
    const active = activeInMemory ?? loaded;
    if (!isIdle && loaded < total) {
      this.chunkProgressEl.hidden = false;
      this.chunkProgressEl.textContent = `视口体量载入中 (${active}/${total} 块 · 动态流式)`;
    } else {
      this.chunkProgressEl.hidden = false;
      this.chunkProgressEl.textContent = `视口体量已载入 (${active}/${total} 块 · 动态流式)`;
      this.chunkHideTimer = window.setTimeout(() => {
        this.chunkProgressEl.hidden = true;
      }, 1800);
    }
  }

  public setTourRunning(running: boolean): void {
    this.tourBtn.classList.toggle("is-active", running);
    this.tourBtn.textContent = running ? "❚❚ 暂停巡游" : "▷ 地标巡游";
  }

  public setDragModeActive(mode: DragMode): void {
    this.dragModeToggle.querySelectorAll<HTMLButtonElement>(".drag-mode-btn").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.dragMode === mode);
    });
  }

  public updateCompass(azimuthRad: number): void {
    const deg = (azimuthRad * 180) / Math.PI;
    this.compassNeedle.style.transform = `rotate(${deg.toFixed(1)}deg)`;
  }

  public setSourcesDoc(markdown: string): void {
    document.getElementById("sources-body")!.textContent = markdown;
  }

  public showToast(msg: string): void {
    this.toastEl.textContent = msg;
    this.toastEl.hidden = false;
    if (this.toastTimer !== null) clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.toastEl.hidden = true;
    }, 2400);
  }

  public togglePopover(which: "lens" | "atmosphere", forceOpen?: boolean): void {
    const showLens = which === "lens" ? (forceOpen ?? this.lensPanel.hidden) : false;
    const showAtmo = which === "atmosphere" ? (forceOpen ?? this.atmospherePanel.hidden) : false;

    this.lensPanel.hidden = !showLens;
    this.atmospherePanel.hidden = !showAtmo;
    this.btnLens.classList.toggle("is-active", showLens);
    this.btnLens.setAttribute("aria-expanded", String(showLens));
    this.btnAtmosphere.classList.toggle("is-active", showAtmo);
    this.btnAtmosphere.setAttribute("aria-expanded", String(showAtmo));
  }

  public closePopovers(): void {
    this.lensPanel.hidden = true;
    this.atmospherePanel.hidden = true;
    this.btnLens.classList.remove("is-active");
    this.btnLens.setAttribute("aria-expanded", "false");
    this.btnAtmosphere.classList.remove("is-active");
    this.btnAtmosphere.setAttribute("aria-expanded", "false");
  }

  public focusSearch(): void {
    this.leftRail.classList.add("is-open");
    this.searchInput.focus();
    this.searchInput.select();
  }

  public closeMobileRail(): void {
    this.leftRail.classList.remove("is-open");
  }
}

