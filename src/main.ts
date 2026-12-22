import "./styles/main.css";
import { ChengduScene, type DragMode } from "./scene/ChengduScene";
import { loadDataSourcesDoc, loadManifest, loadMetroPayload } from "./scene/dataLoader";
import { buildRegionPresets } from "./scene/geo";
import { fetchRecentSichuanSeismic } from "./services/seismic";
import { copyShareUrl, parseUrlState, writeUrlState } from "./services/urlState";
import { fetchChengduWeather } from "./services/weather";
import type { LightPreset, ObservationLens } from "./types";
import { UiControlsManager } from "./ui/controls";
import { DetailCardController } from "./ui/detailCard";
import { MiniMapController } from "./ui/minimap";
import { renderSkylineComparison } from "./ui/skylineModal";

function getChengduCurrentHour(): number {
  const now = new Date();
  const utcHours = now.getUTCHours() + now.getUTCMinutes() / 60;
  return (utcHours + 8) % 24;
}

function setBootProgress(percent: number, stage: string): void {
  const clamped = Math.max(6, Math.min(100, Math.round(percent)));
  const fill = document.getElementById("boot-progress-fill");
  const pct = document.getElementById("boot-pct-text");
  const txt = document.getElementById("boot-stage-text");
  if (fill) fill.style.width = `${clamped}%`;
  if (pct) pct.textContent = `${clamped}%`;
  if (txt) txt.textContent = stage;
}

function finishBootLoader(): void {
  setBootProgress(100, "已进入成都三维沙盘");
  const loader = document.getElementById("boot-loader");
  if (!loader) return;
  requestAnimationFrame(() => {
    loader.classList.add("is-done");
    window.setTimeout(() => {
      loader.hidden = true;
    }, 420);
  });
}

function failBootLoader(message: string): void {
  const txt = document.getElementById("boot-stage-text");
  const retry = document.getElementById("boot-retry-btn");
  if (txt) txt.textContent = message;
  if (retry) retry.hidden = false;
}

async function bootstrap(): Promise<void> {
  const canvas = document.getElementById("scene-canvas") as HTMLCanvasElement;
  const labelsLayer = document.getElementById("labels-layer") as HTMLElement;

  setBootProgress(10, "读取成都市域空间索引与 72 处地标…");
  const manifest = await loadManifest();
  setBootProgress(18, "准备载入全市域地形与路网…");
  const presets = buildRegionPresets(manifest.landmarks, manifest);
  const overviewPreset = presets.find((p) => p.id === "all")!;
  const corePreset = presets.find((p) => p.id === "core")!;
  const axisPreset = presets.find((p) => p.id === "axis-corridor")!;

  let currentLens: ObservationLens = "sandtable";
  let currentHour = 8.75;
  let currentClarity = 0.80;
  let currentVScale: 1 | 2 | 4 = 1;
  let selectedLandmarkId: string | null = null;

  let metroLoaded = false;
  let metroLoading = false;
  let seismicLoaded = false;
  let sourcesLoaded = false;
  let liveWeatherClarity = 0.62;

  let sceneRef: ChengduScene | null = null;
  let uiRef: UiControlsManager | null = null;
  let miniMapRef: MiniMapController | null = null;
  let detailRef: DetailCardController | null = null;
  let urlSyncTimer: number | null = null;

  const scheduleUrlSync = (): void => {
    if (!sceneRef) return;
    if (urlSyncTimer !== null) clearTimeout(urlSyncTimer);
    urlSyncTimer = window.setTimeout(() => {
      if (!sceneRef) return;
      const cam = sceneRef.getCameraState();
      writeUrlState({
        ...cam,
        hour: currentHour,
        haze: currentClarity,
        lens: currentLens,
        vscale: currentVScale,
        landmark: selectedLandmarkId
      });
    }, 350);
  };

  const activateLens = (lens: ObservationLens): void => {
    currentLens = lens;
    sceneRef?.setLens(lens);
    uiRef?.syncLensPanels(lens);
    miniMapRef?.setAxisHighlight(lens === "axis");

    if (lens === "metro" && !metroLoaded && !metroLoading) {
      metroLoading = true;
      uiRef?.showToast("正在载入成都地铁轨交网络…");
      void loadMetroPayload(manifest)
        .then((payload) => {
          metroLoaded = true;
          sceneRef?.attachMetroData(payload);
        })
        .catch((err) => {
          console.warn("地铁数据载入失败:", err);
          uiRef?.showToast("地铁数据暂未就绪");
        })
        .finally(() => {
          metroLoading = false;
        });
    }

    if (lens === "geomorph" && !seismicLoaded) {
      seismicLoaded = true;
      void fetchRecentSichuanSeismic().then(({ events }) => {
        sceneRef?.setSeismicEvents(events);
        uiRef?.updateSeismicList(events);
      });
    }

    scheduleUrlSync();
  };

  const applyLightPreset = (preset: LightPreset): void => {
    switch (preset) {
      case "dawn":
        currentHour = 8.75;
        currentClarity = 0.82;
        break;
      case "day":
        currentHour = 13.5;
        currentClarity = 0.82;
        break;
      case "sunset":
        currentHour = 18.17;
        currentClarity = 0.78;
        break;
      case "night":
        currentHour = 21.0;
        currentClarity = 0.72;
        break;
      case "live":
        currentHour = getChengduCurrentHour();
        currentClarity = liveWeatherClarity;
        break;
    }
    sceneRef?.setSolarHour(currentHour);
    sceneRef?.setClarity(currentClarity);
    uiRef?.setSolarHourDisplay(currentHour);
    uiRef?.setClarityDisplay(currentClarity);
    scheduleUrlSync();
  };

  const detailCard = new DetailCardController(
    document.getElementById("detail")!,
    document.getElementById("detail-content")!,
    document.getElementById("detail-close") as HTMLButtonElement,
    (id) => sceneRef?.selectLandmarkById(id, true, true),
    () => {
      selectedLandmarkId = null;
      sceneRef?.selectLandmarkById(null, false);
      miniMapRef?.setSelectedLandmark(null);
      uiRef?.setSelectedLandmark(null);
      scheduleUrlSync();
    }
  );
  detailRef = detailCard;

  const miniMap = new MiniMapController(
    document.getElementById("minimap-svg") as unknown as SVGSVGElement,
    document.getElementById("minimap-area-stat")!,
    manifest,
    () => {
      sceneRef?.stopTour();
      uiRef?.setTourRunning(false);
      uiRef?.setActiveRegion("all");
      sceneRef?.selectLandmarkById(null, false);
      detailRef?.hide();
      sceneRef?.flyTo(overviewPreset.target, overviewPreset.cameraOffset, 1100);
      uiRef?.closeMobileRail();
    },
    (id) => {
      miniMapRef?.setActiveDistrict(null);
      sceneRef?.selectLandmarkById(id, true, false);
      uiRef?.closeMobileRail();
    },
    (district) => {
      sceneRef?.stopTour();
      uiRef?.setTourRunning(false);
      sceneRef?.selectLandmarkById(null, false);
      detailRef?.hide();
      uiRef?.setCustomFocusBreadcrumb(
        district.name,
        `${district.name} · ${Math.round(district.areaKm2)} km² · 拖拽旋转或点击建筑查看详情`
      );
      sceneRef?.flyToDistrict(district);
      uiRef?.closeMobileRail();
    }
  );
  miniMapRef = miniMap;

  const ui = new UiControlsManager(manifest, presets, {
    onSelectRegion: (preset) => {
      sceneRef?.stopTour();
      ui.setTourRunning(false);
      miniMap.setActiveDistrict(null);
      sceneRef?.flyTo(preset.target, preset.cameraOffset, 1250);
    },
    onSelectLandmark: (id) => {
      sceneRef?.stopTour();
      ui.setTourRunning(false);
      miniMap.setActiveDistrict(null);
      sceneRef?.selectLandmarkById(id, true, false);
    },
    onSelectAxisCorridor: () => {
      sceneRef?.stopTour();
      ui.setTourRunning(false);
      miniMap.setActiveDistrict(null);
      sceneRef?.selectLandmarkById(null, false);
      detailRef?.hide();
      activateLens("axis");
      ui.setActiveRegion("axis-corridor");
      sceneRef?.flyTo(axisPreset.target, axisPreset.cameraOffset, 1300);
    },
    onToggleAxisCruise: () => {
      if (!sceneRef) return;
      if (sceneRef.isAxisCruising()) {
        sceneRef.stopAxisCruise();
        ui.setAxisCruiseRunning(false);
      } else {
        if (currentLens !== "axis") {
          activateLens("axis");
        }
        ui.setTourRunning(false);
        ui.setActiveRegion("axis-corridor");
        sceneRef.selectLandmarkById(null, false);
        detailRef?.hide();
        ui.setAxisCruiseRunning(true);
        sceneRef.startAxisCruise(({ km, label }) => {
          ui.updateAxisOdometer(km, label);
        });
      }
    },
    onExitAxis: () => {
      sceneRef?.stopAxisCruise();
      ui.setAxisCruiseRunning(false);
      activateLens("sandtable");
    },
    onChangeLens: (lens) => activateLens(lens),
    onChangeLayers: (vis) => sceneRef?.setLayerVisibility(vis),
    onChangeVScale: (scale) => {
      currentVScale = scale;
      sceneRef?.setHeightScale(scale);
      scheduleUrlSync();
    },
    onSelectLightPreset: (preset) => applyLightPreset(preset),
    onChangeSolarHour: (hour) => {
      currentHour = hour;
      sceneRef?.setSolarHour(hour);
      scheduleUrlSync();
    },
    onChangeClarity: (clarity01) => {
      currentClarity = clarity01;
      sceneRef?.setClarity(clarity01);
      scheduleUrlSync();
    },
    onResetOverview: () => {
      sceneRef?.stopTour();
      ui.setTourRunning(false);
      ui.setActiveRegion("all");
      miniMap.setActiveDistrict(null);
      sceneRef?.selectLandmarkById(null, false);
      detailRef?.hide();
      sceneRef?.flyTo(overviewPreset.target, overviewPreset.cameraOffset, 1100);
    },
    onSelectCore: () => {
      sceneRef?.stopTour();
      ui.setTourRunning(false);
      ui.setActiveRegion("core");
      miniMap.setActiveDistrict(null);
      sceneRef?.selectLandmarkById(null, false);
      detailRef?.hide();
      sceneRef?.flyTo(corePreset.target, corePreset.cameraOffset, 1150);
    },
    onToggleTour: () => {
      if (!sceneRef) return;
      if (sceneRef.isTourRunning()) {
        sceneRef.stopTour();
        ui.setTourRunning(false);
      } else {
        ui.setTourRunning(true);
        sceneRef.startTour();
      }
    },
    onChangeDragMode: (mode: DragMode) => {
      sceneRef?.setDragMode(mode);
      ui.showToast(mode === "pan" ? "左键已切为「平移地图」（右键/Shift 旋转）" : "左键已切为「旋转视角」（右键/Shift 平移）");
    },
    onResetNorth: () => sceneRef?.resetNorthUp(),
    onZoom: (factor) => sceneRef?.zoomBy(factor),
    onShare: () => {
      if (!sceneRef) return;
      const cam = sceneRef.getCameraState();
      const url = writeUrlState({
        ...cam,
        hour: currentHour,
        haze: currentClarity,
        lens: currentLens,
        vscale: currentVScale,
        landmark: selectedLandmarkId
      });
      void copyShareUrl(url).then((ok) => {
        ui.showToast(ok ? "已复制当前观察视角链接" : "已在地址栏更新当前视角参数");
      });
    },
    onOpenSources: () => {
      if (sourcesLoaded) return;
      sourcesLoaded = true;
      void loadDataSourcesDoc().then((doc) => ui.setSourcesDoc(doc));
    },
    onSkylineOpen: () => {
      renderSkylineComparison(document.getElementById("skyline-body")!, manifest.landmarks, (id) => {
        (document.getElementById("skyline-dialog") as HTMLDialogElement).close();
        sceneRef?.selectLandmarkById(id, true, false);
      });
    }
  });
  uiRef = ui;

  const chengduScene = await ChengduScene.create(canvas, labelsLayer, manifest, {
    onSelectLandmark: (lm) => {
      selectedLandmarkId = lm?.id ?? null;
      miniMap.setSelectedLandmark(selectedLandmarkId);
      ui.setSelectedLandmark(lm);
      if (lm) {
        detailCard.showLandmark(lm);
      } else {
        detailCard.hide();
      }
      scheduleUrlSync();
    },
    onSelectBuilding: (b) => {
      selectedLandmarkId = null;
      miniMap.setSelectedLandmark(null);
      ui.setSelectedLandmark(null);
      if (b) {
        detailCard.showBuilding(b);
      } else {
        detailCard.hide();
      }
      scheduleUrlSync();
    },
    onChunkProgress: (loaded, total, activeInMemory, isIdle) => {
      ui.updateChunkProgress(loaded, total, activeInMemory, isIdle);
    },
    onAxisCruiseStateChange: (running) => {
      ui.setAxisCruiseRunning(running);
      if (!running) {
        ui.resetAxisOdometer();
      }
    },
    onCameraMove: ({ tx, tz, ox, oy, oz, azimuthRad }) => {
      miniMap.updateCameraTarget(tx, tz, Math.hypot(ox, oy, oz));
      ui.updateCompass(azimuthRad);
      if (!chengduScene.isTourRunning()) {
        ui.setTourRunning(false);
      }
      scheduleUrlSync();
    }
  }, ({ percent, stage }) => {
    setBootProgress(percent, stage);
  });
  sceneRef = chengduScene;

  // Apply URL hash state if present
  const urlState = parseUrlState();
  if (
    urlState.tx !== undefined &&
    urlState.ty !== undefined &&
    urlState.tz !== undefined &&
    urlState.ox !== undefined &&
    urlState.oy !== undefined &&
    urlState.oz !== undefined
  ) {
    chengduScene.setCameraImmediate(
      [urlState.tx, urlState.ty, urlState.tz],
      [urlState.ox, urlState.oy, urlState.oz]
    );
  }
  if (urlState.hour !== undefined) {
    currentHour = urlState.hour;
    chengduScene.setSolarHour(currentHour);
    ui.setSolarHourDisplay(currentHour);
    ui.setLightPresetActive(null);
  }
  if (urlState.haze !== undefined) {
    currentClarity = urlState.haze;
    chengduScene.setClarity(currentClarity);
    ui.setClarityDisplay(currentClarity);
  }
  if (urlState.vscale === 1 || urlState.vscale === 2 || urlState.vscale === 4) {
    currentVScale = urlState.vscale;
    chengduScene.setHeightScale(currentVScale);
    ui.setVScaleActive(currentVScale);
  }
  if (urlState.lens) {
    activateLens(urlState.lens);
    if (urlState.lens === "axis") {
      ui.setActiveRegion("axis-corridor");
    }
  }
  if (urlState.landmark) {
    chengduScene.selectLandmarkById(urlState.landmark, false);
  }
  finishBootLoader();

  // Non-blocking live weather fetch
  void fetchChengduWeather().then((weather) => {
    liveWeatherClarity = Math.min(1, Math.max(0.18, weather.snowScore / 100));
    ui.updateWeatherUI(weather);
  });

  // Global keyboard shortcuts
  window.addEventListener("keydown", (e) => {
    const target = e.target as HTMLElement | null;
    const isTyping = target?.tagName === "INPUT" || target?.tagName === "TEXTAREA";

    if (e.key === "Escape") {
      ui.closePopovers();
      if (isTyping) {
        target?.blur();
      } else {
        detailCard.hide();
        chengduScene.selectLandmarkById(null, false);
        chengduScene.stopTour();
        ui.setTourRunning(false);
        chengduScene.stopAxisCruise();
        ui.setAxisCruiseRunning(false);
      }
      return;
    }

    if (isTyping || e.ctrlKey || e.metaKey || e.altKey) return;

    if (e.key === "/") {
      e.preventDefault();
      ui.focusSearch();
    } else if (e.key === "0") {
      chengduScene.stopTour();
      ui.setTourRunning(false);
      ui.setActiveRegion("all");
      miniMap.setActiveDistrict(null);
      chengduScene.selectLandmarkById(null, false);
      detailCard.hide();
      chengduScene.flyTo(overviewPreset.target, overviewPreset.cameraOffset, 1100);
    } else if (e.key === "1") {
      chengduScene.stopTour();
      ui.setTourRunning(false);
      ui.setActiveRegion("core");
      miniMap.setActiveDistrict(null);
      chengduScene.selectLandmarkById(null, false);
      detailCard.hide();
      chengduScene.flyTo(corePreset.target, corePreset.cameraOffset, 1150);
    } else if (e.key === "a" || e.key === "A") {
      chengduScene.stopTour();
      ui.setTourRunning(false);
      miniMap.setActiveDistrict(null);
      if (currentLens === "axis") {
        chengduScene.stopAxisCruise();
        ui.setAxisCruiseRunning(false);
        activateLens("sandtable");
      } else {
        chengduScene.selectLandmarkById(null, false);
        detailCard.hide();
        activateLens("axis");
        ui.setActiveRegion("axis-corridor");
        chengduScene.flyTo(axisPreset.target, axisPreset.cameraOffset, 1300);
      }
    } else if (e.key === "t" || e.key === "T") {
      if (chengduScene.isTourRunning()) {
        chengduScene.stopTour();
        ui.setTourRunning(false);
      } else {
        ui.setTourRunning(true);
        chengduScene.startTour();
      }
    } else if (e.key === "m" || e.key === "M") {
      const nextMode: DragMode = chengduScene.getDragMode() === "pan" ? "rotate" : "pan";
      chengduScene.setDragMode(nextMode);
      ui.setDragModeActive(nextMode);
      ui.showToast(nextMode === "pan" ? "左键已切为「平移地图」（右键/Shift 旋转）" : "左键已切为「旋转视角」（右键/Shift 平移）");
    } else if (e.key === "?") {
      ui.closePopovers();
      (document.getElementById("help-dialog") as HTMLDialogElement).showModal();
    }
  });
}

bootstrap().catch((err) => {
  console.error("成都城市观察初始化失败:", err);
  failBootLoader("沙盘数据加载受阻，请检查网络后重试");
  const hint = document.getElementById("hint-text");
  if (hint) {
    hint.textContent = "数据载入中或暂未就绪，请检查静态数据目录 ./data/manifest.json";
  }
});

