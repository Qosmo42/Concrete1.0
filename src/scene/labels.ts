import * as THREE from "three";
import type { GeomorphMarker } from "./geomorphLayer";
import type { AxisMilestone, LandmarkManifest, MountainPeak } from "../types";

interface Box2D {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

function overlaps(a: Box2D, b: Box2D): boolean {
  return !(a.x1 < b.x0 || a.x0 > b.x1 || a.y1 < b.y0 || a.y0 > b.y1);
}

export class SceneLabelManager {
  private container: HTMLElement;
  private landmarkEls = new Map<string, HTMLButtonElement>();
  private peakEls = new Map<string, HTMLDivElement>();
  private seismicEls = new Map<string, HTMLDivElement>();
  private axisEls = new Map<string, HTMLDivElement>();
  private projVec = new THREE.Vector3();
  private frameCounter = 0;
  private onSelectLandmark: (id: string) => void;

  constructor(
    container: HTMLElement,
    landmarks: LandmarkManifest[],
    peaks: MountainPeak[],
    onSelectLandmark: (id: string) => void
  ) {
    this.container = container;
    this.onSelectLandmark = onSelectLandmark;

    for (const lm of landmarks) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "scene-label landmark-label";
      btn.dataset.id = lm.id;
      const dot = document.createElement("span");
      dot.className = "lbl-dot";
      const lblText = document.createElement("span");
      lblText.className = "lbl-text";
      lblText.textContent = lm.name;
      btn.append(dot, lblText);
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        this.onSelectLandmark(lm.id);
      });
      this.container.appendChild(btn);
      this.landmarkEls.set(lm.id, btn);
    }

    for (const pk of peaks) {
      if (pk.kind !== "snow") continue;
      const el = document.createElement("div");
      el.className = "scene-label peak-tick";
      const cap = document.createElement("span");
      cap.className = "peak-cap";
      cap.textContent = `${pk.name} `;
      const em = document.createElement("em");
      em.textContent = `${pk.elevM}m · ${Math.round(pk.distKm)}km`;
      cap.appendChild(em);
      const stem = document.createElement("span");
      stem.className = "peak-stem";
      el.append(cap, stem);
      this.container.appendChild(el);
      this.peakEls.set(pk.id, el);
    }
  }

  public syncSeismicMarkers(markers: GeomorphMarker[], visible: boolean): void {
    for (const el of this.seismicEls.values()) {
      el.remove();
    }
    this.seismicEls.clear();
    if (!visible) return;

    for (const mk of markers) {
      const el = document.createElement("div");
      el.className = "scene-label seismic-callout";
      const mag = document.createElement("span");
      mag.className = "seismic-mag";
      mag.textContent = `M${mk.event.magnitude.toFixed(1)}`;
      const info = document.createElement("span");
      info.textContent = `${mk.event.place} · ${mk.event.directionLabel} ${mk.event.distKm}km`;
      el.append(mag, info);
      this.container.appendChild(el);
      this.seismicEls.set(mk.event.id, el);
    }
  }

  public syncAxisMilestones(milestones: AxisMilestone[], visible: boolean): void {
    for (const el of this.axisEls.values()) {
      el.remove();
    }
    this.axisEls.clear();
    if (!visible) return;

    const formatKm = (km: number): string => {
      const abs = Math.abs(km);
      const s = abs.toFixed(1).replace(/\.0$/, "");
      return km === 0 ? "0 km" : km < 0 ? `北 ${s} km` : `南 ${s} km`;
    };

    for (const ms of milestones) {
      const el = document.createElement("div");
      el.className = "scene-label axis-milestone";
      const dot = document.createElement("span");
      dot.className = "axis-ms-dot";
      el.appendChild(dot);

      if (ms.label.startsWith("↑") || ms.label.startsWith("↓")) {
        el.classList.add("is-extension");
        const textSpan = document.createElement("span");
        textSpan.className = "axis-ms-name";
        textSpan.textContent = ms.label;
        el.appendChild(textSpan);
      } else {
        const kmSpan = document.createElement("span");
        kmSpan.className = "axis-ms-km";
        kmSpan.textContent = formatKm(ms.km);
        const sep = document.createElement("span");
        sep.className = "axis-ms-sep";
        sep.textContent = "·";
        const nameSpan = document.createElement("span");
        nameSpan.className = "axis-ms-name";
        nameSpan.textContent = ms.km === 0 && ms.label === "天府广场" ? "天府广场原点" : ms.label;
        el.append(kmSpan, sep, nameSpan);
      }

      this.container.appendChild(el);
      this.axisEls.set(ms.id, el);
    }
  }

  public update(params: {
    camera: THREE.PerspectiveCamera;
    camDist: number;
    polarAngleRad: number;
    width: number;
    height: number;
    landmarks: LandmarkManifest[];
    peaks: MountainPeak[];
    seismicMarkers: GeomorphMarker[];
    showGeomorph: boolean;
    axisMilestones?: AxisMilestone[];
    showAxis?: boolean;
    selectedLandmarkId: string | null;
    heightScale: number;
    clarity: number;
    showHorizon?: boolean;
    force?: boolean;
  }): void {
    this.frameCounter++;
    if (!params.force && this.frameCounter % 2 !== 0) return;

    const { camera, camDist, polarAngleRad, width, height, landmarks, peaks, selectedLandmarkId, heightScale } = params;
    const polarDeg = (polarAngleRad * 180) / Math.PI;
    const showSnowTicks = polarDeg > 68 && params.clarity > 0.16;
    const isMacroOverview = camDist > 520;
    const hasMacroFlags = landmarks.some((l) => l.macroPriority);
    const maxCityLabels = polarDeg > 68 ? 6 : isMacroOverview ? 12 : 16;

    const placedBoxes: Box2D[] = [];

    // 1. Snow-mountain horizon ticks when camera pitches low toward horizon (>68°)
    for (const pk of peaks) {
      if (pk.kind !== "snow") continue;
      const el = this.peakEls.get(pk.id);
      if (!el) continue;

      if (!showSnowTicks || (!pk.insideChengdu && params.showHorizon === false)) {
        el.style.display = "none";
        continue;
      }

      this.projVec.set(pk.worldPos[0], pk.worldPos[1], pk.worldPos[2]);
      this.projVec.project(camera);

      if (this.projVec.z > 1 || this.projVec.z < -1) {
        el.style.display = "none";
        continue;
      }

      const sx = (this.projVec.x * 0.5 + 0.5) * width;
      const sy = (-this.projVec.y * 0.5 + 0.5) * height;

      if (sx < 60 || sx > width - 60 || sy < 48 || sy > height * 0.62) {
        el.style.display = "none";
        continue;
      }

      const box: Box2D = { x0: sx - 68, y0: sy - 54, x1: sx + 68, y1: sy + 4 };
      if (placedBoxes.some((b) => overlaps(box, b))) {
        el.style.display = "none";
        continue;
      }

      placedBoxes.push(box);
      el.style.display = "flex";
      el.style.transform = `translate(${Math.round(sx)}px, ${Math.round(sy)}px) translate(-50%, -100%)`;
      el.style.opacity = String(Math.min(1, Math.max(0.32, params.clarity * 1.15)));
    }

    // 2. Geomorph seismic callouts when geomorph lens is active
    if (params.showGeomorph) {
      for (const mk of params.seismicMarkers) {
        const el = this.seismicEls.get(mk.event.id);
        if (!el) continue;
        this.projVec.copy(mk.worldPos).project(camera);
        if (this.projVec.z > 1 || this.projVec.z < -1) {
          el.style.display = "none";
          continue;
        }
        const sx = (this.projVec.x * 0.5 + 0.5) * width;
        const sy = (-this.projVec.y * 0.5 + 0.5) * height;
        if (sx < 60 || sx > width - 60 || sy < 56 || sy > height - 72) {
          el.style.display = "none";
          continue;
        }
        const box: Box2D = { x0: sx - 80, y0: sy - 24, x1: sx + 80, y1: sy + 4 };
        if (placedBoxes.some((b) => overlaps(box, b))) {
          el.style.display = "none";
          continue;
        }
        placedBoxes.push(box);
        el.style.display = "inline-flex";
        el.style.transform = `translate(${Math.round(sx)}px, ${Math.round(sy)}px) translate(-50%, -115%)`;
      }
    } else {
      for (const el of this.seismicEls.values()) {
        el.style.display = "none";
      }
    }

    // 2.5 Axial milestone editorial pills when axis lens is active
    if (params.showAxis && params.axisMilestones?.length) {
      const sortedMs = params.axisMilestones
        .map((ms) => {
          const dist = Math.hypot(
            ms.worldPos[0] - camera.position.x,
            ms.worldPos[1] - camera.position.y,
            ms.worldPos[2] - camera.position.z
          );
          const prio = (ms.km === 0 ? 5000 : 0) + (ms.label.startsWith("↑") || ms.label.startsWith("↓") ? 2400 : 0) - dist;
          return { ms, prio };
        })
        .sort((a, b) => b.prio - a.prio);

      for (const { ms } of sortedMs) {
        const el = this.axisEls.get(ms.id);
        if (!el) continue;
        const yLift = ms.km === 0 ? 4.4 : 3.0;
        this.projVec.set(ms.worldPos[0], ms.worldPos[1] + yLift, ms.worldPos[2]).project(camera);
        if (this.projVec.z > 1 || this.projVec.z < -1) {
          el.style.display = "none";
          continue;
        }
        const sx = (this.projVec.x * 0.5 + 0.5) * width;
        const sy = (-this.projVec.y * 0.5 + 0.5) * height;
        if (sx < 56 || sx > width - 56 || sy < 54 || sy > height - 88) {
          el.style.display = "none";
          continue;
        }
        const labelW = Math.min(210, ms.label.length * 11 + 68);
        const box: Box2D = { x0: sx - labelW * 0.5, y0: sy - 26, x1: sx + labelW * 0.5, y1: sy + 4 };
        if (placedBoxes.some((b) => overlaps(box, b))) {
          el.style.display = "none";
          continue;
        }
        placedBoxes.push(box);
        el.style.display = "inline-flex";
        el.style.transform = `translate(${Math.round(sx)}px, ${Math.round(sy)}px) translate(-50%, -100%)`;
      }
    } else {
      for (const el of this.axisEls.values()) {
        el.style.display = "none";
      }
    }

    // 3. Sort landmarks by priority (selected first, then skylineCompare, then distance to camera)
    const camPos = camera.position;
    const candidates = landmarks
      .map((lm) => {
        const y = lm.groundY + (lm.height / 100) * heightScale + 0.25;
        const dx = lm.position[0] - camPos.x;
        const dy = y - camPos.y;
        const dz = lm.position[1] - camPos.z;
        const distSq = dx * dx + dy * dy + dz * dz;
        const priority =
          (lm.id === selectedLandmarkId ? 100000 : 0) +
          (params.showAxis && lm.onCentralAxis ? 1600 : 0) +
          (lm.macroPriority ? 2400 : 0) +
          (lm.skylineCompare ? 1200 : 0) -
          Math.sqrt(distSq);
        return { lm, y, distSq, priority };
      })
      .sort((a, b) => b.priority - a.priority);

    let shownCount = 0;
    for (const item of candidates) {
      const el = this.landmarkEls.get(item.lm.id);
      if (!el) continue;

      const isSelected = item.lm.id === selectedLandmarkId;
      el.classList.toggle("is-selected", isSelected);

      if (isMacroOverview && hasMacroFlags && !item.lm.macroPriority && !isSelected) {
        el.style.display = "none";
        continue;
      }

      if (shownCount >= maxCityLabels && !isSelected) {
        el.style.display = "none";
        continue;
      }

      this.projVec.set(item.lm.position[0], item.y, item.lm.position[1]);
      this.projVec.project(camera);

      if (this.projVec.z > 1 || this.projVec.z < -1) {
        el.style.display = "none";
        continue;
      }

      const sx = (this.projVec.x * 0.5 + 0.5) * width;
      const sy = (-this.projVec.y * 0.5 + 0.5) * height;

      if (sx < 44 || sx > width - 44 || sy < 56 || sy > height - 64) {
        el.style.display = "none";
        continue;
      }

      const labelW = Math.min(148, item.lm.name.length * 13 + 28);
      const box: Box2D = { x0: sx - labelW * 0.5, y0: sy - 26, x1: sx + labelW * 0.5, y1: sy + 4 };

      if (!isSelected && placedBoxes.some((b) => overlaps(box, b))) {
        el.style.display = "none";
        continue;
      }

      placedBoxes.push(box);
      shownCount++;
      el.style.display = "inline-flex";
      el.style.transform = `translate(${Math.round(sx)}px, ${Math.round(sy)}px) translate(-50%, -100%)`;
    }
  }
}

