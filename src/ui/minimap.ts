import type { CityManifest, DistrictSummary } from "../types";

const SVG_NS = "http://www.w3.org/2000/svg";
const DEFAULT_HOVER_HINT = "悬停查看 · 点击直达区市县";

export class MiniMapController {
  private svg: SVGSVGElement;
  private areaStatEl: HTMLElement;
  private hoverHintEl: HTMLElement | null;
  private targetDot: SVGCircleElement | null = null;
  private targetPulse: SVGCircleElement | null = null;
  private dotMap = new Map<string, SVGCircleElement>();
  private districtPaths = new Map<number, SVGPathElement>();
  private axisPath: SVGPathElement | null = null;
  private axisDotIds = new Set<string>();

  private minX = -250;
  private minZ = -200;
  private scale = 1;
  private padX = 12;
  private padY = 10;
  private fourthRingArea = 540;
  private municipalArea = 14335;

  constructor(
    svg: SVGSVGElement,
    areaStatEl: HTMLElement,
    manifest: CityManifest,
    onOverviewClick: () => void,
    onLandmarkClick: (id: string) => void,
    onDistrictClick?: (district: DistrictSummary) => void
  ) {
    this.svg = svg;
    this.areaStatEl = areaStatEl;
    this.hoverHintEl = svg.parentElement?.querySelector<HTMLElement>(".minimap-hint") ?? null;
    this.fourthRingArea = Math.round(manifest.fourthRingAreaKm2 || 540);
    this.municipalArea = Math.round(manifest.municipalAreaKm2 || 14335);
    this.areaStatEl.textContent = `成都市域 · ${this.municipalArea.toLocaleString()} km²`;
    if (this.hoverHintEl) {
      this.hoverHintEl.textContent = DEFAULT_HOVER_HINT;
    }

    const [bx0, bz0, bx1, bz1] = manifest.bounds;
    this.minX = bx0;
    this.minZ = bz0;
    const spanX = Math.max(10, bx1 - bx0);
    const spanZ = Math.max(10, bz1 - bz0);
    const innerW = 240 - 24;
    const innerH = 180 - 20;
    this.scale = Math.min(innerW / spanX, innerH / spanZ);
    this.padX = (240 - spanX * this.scale) * 0.5;
    this.padY = (180 - spanZ * this.scale) * 0.5;

    this.renderBase(manifest, onOverviewClick, onLandmarkClick, onDistrictClick);
  }

  private toSvg(x: number, z: number): [number, number] {
    return [this.padX + (x - this.minX) * this.scale, this.padY + (z - this.minZ) * this.scale];
  }

  private makeEl<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>): SVGElementTagNameMap[K] {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
      el.setAttribute(k, String(v));
    }
    return el;
  }

  private toPolylinePath(pts: [number, number][], close = false): string {
    if (!pts || pts.length === 0) return "";
    return (
      pts
        .map((p, idx) => {
          const [sx, sy] = this.toSvg(p[0], p[1]);
          return `${idx === 0 ? "M" : "L"}${sx.toFixed(1)},${sy.toFixed(1)}`;
        })
        .join(" ") + (close ? " Z" : "")
    );
  }

  private renderBase(
    manifest: CityManifest,
    onOverviewClick: () => void,
    onLandmarkClick: (id: string) => void,
    onDistrictClick?: (district: DistrictSummary) => void
  ): void {
    this.svg.innerHTML = "";
    this.dotMap.clear();
    this.districtPaths.clear();
    this.axisPath = null;
    this.axisDotIds.clear();

    const bg = this.makeEl("rect", { x: 0, y: 0, width: 240, height: 180, fill: "#141d1f" });
    bg.addEventListener("click", () => {
      this.setActiveDistrict(null);
      onOverviewClick();
    });
    this.svg.appendChild(bg);

    // 20-District Chengdu Municipality Polygons (interactive)
    const districts = manifest.districtPolygons ?? [];
    if (districts.length > 0) {
      for (const dist of districts) {
        const pathData = dist.rings
          .map((ring) => this.toPolylinePath(ring, true))
          .filter(Boolean)
          .join(" ");
        if (!pathData) continue;

        const poly = this.makeEl("path", {
          d: pathData,
          class: `mm-district mm-district--${dist.tier}`,
          "data-district": dist.id
        });
        const title = document.createElementNS(SVG_NS, "title");
        title.textContent = `${dist.name} (${Math.round(dist.areaKm2)} km²)`;
        poly.appendChild(title);

        poly.addEventListener("pointerenter", () => {
          if (this.hoverHintEl) {
            this.hoverHintEl.textContent = `${dist.name} · ${Math.round(dist.areaKm2)} km² · 点击直达`;
          }
        });
        poly.addEventListener("pointerleave", () => {
          if (this.hoverHintEl) {
            this.hoverHintEl.textContent = DEFAULT_HOVER_HINT;
          }
        });
        poly.addEventListener("click", (e) => {
          e.stopPropagation();
          this.setActiveDistrict(dist.id);
          onDistrictClick?.(dist);
        });

        this.svg.appendChild(poly);
        this.districtPaths.set(dist.id, poly);
      }
    } else if (manifest.miniMap.chengduBoundary?.length) {
      for (const ring of manifest.miniMap.chengduBoundary) {
        if (ring.length < 3) continue;
        this.svg.appendChild(
          this.makeEl("path", {
            d: this.toPolylinePath(ring, true),
            fill: "rgba(38, 53, 56, 0.55)",
            stroke: "rgba(236,236,228,0.2)",
            "stroke-width": 0.9,
            "pointer-events": "none"
          })
        );
      }
    }

    // Subtle coordinate crosshair at Tianfu origin (0,0)
    const [ox, oy] = this.toSvg(0, 0);
    this.svg.appendChild(
      this.makeEl("line", {
        x1: 0,
        y1: oy,
        x2: 240,
        y2: oy,
        stroke: "rgba(236,236,228,0.06)",
        "stroke-width": 1
      })
    );
    this.svg.appendChild(
      this.makeEl("line", {
        x1: ox,
        y1: 0,
        x2: ox,
        y2: 180,
        stroke: "rgba(236,236,228,0.06)",
        "stroke-width": 1
      })
    );

    // Jinjiang River network
    for (const seg of manifest.miniMap.jinjiang) {
      if (seg.length < 2) continue;
      this.svg.appendChild(
        this.makeEl("path", {
          d: this.toPolylinePath(seg, false),
          fill: "none",
          stroke: "#5f9393",
          "stroke-width": 1.35,
          "stroke-linecap": "round",
          opacity: 0.85,
          "pointer-events": "none"
        })
      );
    }

    // Tianfu Central Axis
    if (manifest.miniMap.tianfuAxis.length >= 2) {
      this.axisPath = this.makeEl("path", {
        d: this.toPolylinePath(manifest.miniMap.tianfuAxis, false),
        class: "mm-axis-path",
        fill: "none",
        stroke: "rgba(223,185,104,0.45)",
        "stroke-width": 1.1,
        "stroke-dasharray": "3 2",
        "pointer-events": "none"
      });
      this.svg.appendChild(this.axisPath);
    }

    // 2nd Outer Ring Road (成都二绕)
    if (manifest.miniMap.secondOuterRing?.length) {
      for (const seg of manifest.miniMap.secondOuterRing) {
        if (seg.length < 2) continue;
        this.svg.appendChild(
          this.makeEl("path", {
            d: this.toPolylinePath(seg, false),
            fill: "none",
            stroke: "rgba(223, 185, 104, 0.34)",
            "stroke-width": 0.85,
            "stroke-dasharray": "2.5 2",
            "pointer-events": "none"
          })
        );
      }
    }

    // 4th Ring Road (绕城四环)
    if (manifest.miniMap.fourthRing.length >= 3) {
      this.svg.appendChild(
        this.makeEl("path", {
          d: this.toPolylinePath(manifest.miniMap.fourthRing, true),
          fill: "rgba(198, 108, 76, 0.08)",
          stroke: "#c66c4c",
          "stroke-width": 1.3,
          "pointer-events": "none"
        })
      );
    }

    // 3rd Ring Road (三环)
    if (manifest.miniMap.thirdRing.length >= 3) {
      this.svg.appendChild(
        this.makeEl("path", {
          d: this.toPolylinePath(manifest.miniMap.thirdRing, true),
          fill: "none",
          stroke: "rgba(236,236,228,0.28)",
          "stroke-width": 0.9,
          "pointer-events": "none"
        })
      );
    }

    // Landmark Dots
    for (const lm of manifest.landmarks) {
      const [sx, sy] = this.toSvg(lm.position[0], lm.position[1]);
      const dot = this.makeEl("circle", {
        cx: sx.toFixed(1),
        cy: sy.toFixed(1),
        r: lm.macroPriority ? 2.4 : 1.8,
        fill: "#ecece4",
        opacity: lm.macroPriority ? 0.85 : 0.65,
        "data-macro": lm.macroPriority ? "1" : "0",
        cursor: "pointer"
      });
      const title = document.createElementNS(SVG_NS, "title");
      title.textContent = lm.districtName ? `${lm.name}（${lm.districtName}）` : lm.name;
      dot.appendChild(title);
      dot.addEventListener("click", (e) => {
        e.stopPropagation();
        onLandmarkClick(lm.id);
      });
      this.svg.appendChild(dot);
      this.dotMap.set(lm.id, dot);
      if (lm.onCentralAxis) {
        this.axisDotIds.add(lm.id);
      }
    }

    // Live camera target dot (warm brass)
    this.targetPulse = this.makeEl("circle", {
      cx: ox.toFixed(1),
      cy: oy.toFixed(1),
      r: 7,
      fill: "none",
      stroke: "#dfb968",
      "stroke-width": 1,
      opacity: 0.55,
      "pointer-events": "none"
    });
    this.targetDot = this.makeEl("circle", {
      cx: ox.toFixed(1),
      cy: oy.toFixed(1),
      r: 3.3,
      fill: "#dfb968",
      stroke: "#141d1f",
      "stroke-width": 1,
      "pointer-events": "none"
    });
    this.svg.appendChild(this.targetPulse);
    this.svg.appendChild(this.targetDot);
  }

  public setActiveDistrict(districtId: number | null): void {
    for (const [id, path] of this.districtPaths.entries()) {
      path.classList.toggle("is-active", districtId !== null && id === districtId);
    }
  }

  public setAxisHighlight(active: boolean): void {
    if (this.axisPath) {
      this.axisPath.classList.toggle("is-active", active);
      this.axisPath.setAttribute("stroke", active ? "#f0cf7b" : "rgba(223,185,104,0.45)");
      this.axisPath.setAttribute("stroke-width", active ? "2.4" : "1.1");
      this.axisPath.setAttribute("stroke-dasharray", active ? "none" : "3 2");
    }
    for (const [lmId, dot] of this.dotMap.entries()) {
      const isAxis = this.axisDotIds.has(lmId);
      dot.classList.toggle("is-axis-dot", active && isAxis);
    }
  }

  public setSelectedLandmark(id: string | null): void {
    for (const [lmId, dot] of this.dotMap.entries()) {
      const active = lmId === id;
      const isMacro = dot.getAttribute("data-macro") === "1";
      dot.setAttribute("r", active ? "3.8" : isMacro ? "2.4" : "1.8");
      dot.setAttribute("fill", active ? "#dfb968" : "#ecece4");
      dot.setAttribute("opacity", active ? "1" : isMacro ? "0.85" : "0.65");
    }
  }

  public updateCameraTarget(x: number, z: number, camDist?: number): void {
    if (!this.targetDot || !this.targetPulse) return;
    const [rawX, rawY] = this.toSvg(x, z);
    const sx = Math.min(234, Math.max(6, rawX)).toFixed(1);
    const sy = Math.min(174, Math.max(6, rawY)).toFixed(1);
    this.targetDot.setAttribute("cx", sx);
    this.targetDot.setAttribute("cy", sy);
    this.targetPulse.setAttribute("cx", sx);
    this.targetPulse.setAttribute("cy", sy);

    const insideCore = Math.hypot(x, z) < 138 && (camDist === undefined || camDist < 280);
    this.areaStatEl.textContent = insideCore
      ? `绕城之内 · ~${this.fourthRingArea} km²`
      : `成都市域 · ${this.municipalArea.toLocaleString()} km²`;
  }
}

