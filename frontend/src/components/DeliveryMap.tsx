"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import maplibregl from "maplibre-gl";
import type { Cluster, ConsolidatedStop, Hub, RiderRoute } from "@/lib/types";

const ROUTE_COLORS = [
  "#0B3D91", "#138808", "#e67e00", "#7c3aed", "#dc2626",
  "#0284c7", "#0d9488", "#db2777", "#4f46e5", "#65a30d",
  "#d97706", "#0891b2", "#be123c", "#1d4ed8", "#15803d",
];

function makeStyle(dark: boolean): maplibregl.StyleSpecification {
  return {
    version: 8,
    sources: {
      basemap: {
        type: "raster",
        tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
        tileSize: 256,
        attribution: "© OpenStreetMap contributors",
      },
    },
    layers: [
      {
        id: "basemap-layer",
        type: "raster",
        source: "basemap",
        paint: dark
          ? { "raster-brightness-max": 0.42, "raster-contrast": 0.18, "raster-saturation": -0.55 }
          : { "raster-brightness-max": 0.98, "raster-saturation": -0.15 },
      },
    ],
  };
}

function routesToGeoJson(hub: Hub, routes: RiderRoute[], selectedRider: string | null) {
  return {
    type: "FeatureCollection" as const,
    features: routes.map((r, i) => {
      const dim = selectedRider !== null && selectedRider !== r.rider_id;
      return {
        type: "Feature" as const,
        properties: {
          rider_id: r.rider_id,
          color: ROUTE_COLORS[i % ROUTE_COLORS.length],
          width: selectedRider === r.rider_id ? 4.5 : dim ? 1.2 : 2.6,
          opacity: dim ? 0.16 : 0.88,
        },
        geometry: {
          type: "LineString" as const,
          coordinates: [
            [hub.lng, hub.lat],
            ...r.stops.map((s) => [s.lng, s.lat]),
            [hub.lng, hub.lat],
          ],
        },
      };
    }),
  };
}

export function DeliveryMap({
  dark,
  hub,
  stops,
  clusters,
  routes,
  baselineRoutes,
  beforeRoutes,
  afterRoutes,
  changedRiders,
  selectedPincode,
  onClearPincode,
  onSelectStop,
}: {
  dark: boolean;
  hub: Hub | null;
  stops: ConsolidatedStop[];
  clusters: Cluster[];
  routes: RiderRoute[];
  baselineRoutes: RiderRoute[];
  beforeRoutes: RiderRoute[] | null;
  afterRoutes: RiderRoute[] | null;
  changedRiders: string[];
  selectedPincode: string | null;
  onClearPincode: () => void;
  onSelectStop: (stop: ConsolidatedStop) => void;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const [showClusters, setShowClusters] = useState(true);
  const [mode, setMode] = useState<"optimised" | "baseline" | "diff">("optimised");
  const [selectedRider, setSelectedRider] = useState<string | null>(null);

  useEffect(() => {
    if (beforeRoutes && afterRoutes) setMode("diff");
  }, [beforeRoutes, afterRoutes]);

  const visibleStops = useMemo(() => {
    if (selectedPincode) return stops.filter((s) => s.pincode === selectedPincode);
    if (selectedRider) {
      const r = routes.find((x) => x.rider_id === selectedRider);
      if (r) {
        const ids = new Set(r.stops.map((s) => s.id));
        return stops.filter((s) => ids.has(s.stop_id));
      }
    }
    return stops;
  }, [stops, selectedPincode, selectedRider, routes]);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: makeStyle(dark),
      center: [hub?.lng ?? 77.634, hub?.lat ?? 12.936],
      zoom: 12.2,
      attributionControl: { compact: true },
    });
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    map.on("load", () => setMapReady(true));
    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
      setMapReady(false);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !map.getLayer("basemap-layer")) return;
    map.setPaintProperty("basemap-layer", "raster-brightness-max", dark ? 0.42 : 0.98);
    map.setPaintProperty("basemap-layer", "raster-contrast", dark ? 0.18 : 0.0);
    map.setPaintProperty("basemap-layer", "raster-saturation", dark ? -0.55 : -0.15);
  }, [dark, mapReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !hub) return;

    const rmL = (id: string) => {
      if (map.getLayer(id)) map.removeLayer(id);
    };
    const rmS = (id: string) => {
      if (map.getSource(id)) map.removeSource(id);
    };

    ["stops-layer", "clusters-layer", "routes-after", "routes-before", "routes-main", "hub-layer"].forEach(rmL);
    ["stops-src", "clusters-src", "routes-after-src", "routes-before-src", "routes-main-src", "hub-src"].forEach(rmS);

    if (showClusters && clusters.length > 0 && !selectedRider) {
      map.addSource("clusters-src", {
        type: "geojson",
        data: {
          type: "FeatureCollection",
          features: clusters.map((c) => ({
            type: "Feature",
            properties: { parcel_count: c.parcel_count },
            geometry: { type: "Point", coordinates: [c.lng, c.lat] },
          })),
        },
      });
      map.addLayer({
        id: "clusters-layer",
        type: "circle",
        source: "clusters-src",
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["get", "parcel_count"], 2, 16, 40, 36],
          "circle-color": "#0B3D91",
          "circle-opacity": 0.1,
          "circle-stroke-color": "#0B3D91",
          "circle-stroke-width": 1.2,
          "circle-stroke-opacity": 0.35,
        },
      });
    }

    if (mode === "diff" && beforeRoutes && afterRoutes) {
      map.addSource("routes-before-src", {
        type: "geojson",
        data: routesToGeoJson(hub, beforeRoutes, selectedRider),
      });
      map.addLayer({
        id: "routes-before",
        type: "line",
        source: "routes-before-src",
        paint: {
          "line-color": "#64748b",
          "line-width": 1.8,
          "line-opacity": 0.5,
          "line-dasharray": [2, 2],
        },
      });
      const changedSet = new Set(changedRiders);
      const afterGeo = routesToGeoJson(hub, afterRoutes, selectedRider);
      afterGeo.features = afterGeo.features.map((f) => ({
        ...f,
        properties: {
          ...f.properties,
          color: changedSet.has(f.properties.rider_id) ? "#dc2626" : "#138808",
          width: changedSet.has(f.properties.rider_id) ? 3.5 : 1.8,
          opacity: changedSet.has(f.properties.rider_id) ? 0.92 : 0.45,
        },
      }));
      map.addSource("routes-after-src", { type: "geojson", data: afterGeo });
      map.addLayer({
        id: "routes-after",
        type: "line",
        source: "routes-after-src",
        paint: {
          "line-color": ["get", "color"],
          "line-width": ["get", "width"],
          "line-opacity": ["get", "opacity"],
        },
      });
    } else {
      const chosen = mode === "baseline" ? baselineRoutes : routes;
      if (chosen.length > 0) {
        map.addSource("routes-main-src", {
          type: "geojson",
          data: routesToGeoJson(hub, chosen, selectedRider),
        });
        map.addLayer({
          id: "routes-main",
          type: "line",
          source: "routes-main-src",
          paint: {
            "line-color": mode === "baseline" ? "#64748b" : ["get", "color"],
            "line-width": mode === "baseline" ? 1.8 : ["get", "width"],
            "line-opacity": mode === "baseline" ? 0.55 : ["get", "opacity"],
          },
        });
      }
    }

    if (visibleStops.length > 0) {
      map.addSource("stops-src", {
        type: "geojson",
        data: {
          type: "FeatureCollection",
          features: visibleStops.map((s) => ({
            type: "Feature",
            properties: {
              stop_id: s.stop_id,
              p_fail: s.p_fail_avg,
              parcels: s.parcel_count,
            },
            geometry: { type: "Point", coordinates: [s.lng, s.lat] },
          })),
        },
      });
      map.addLayer({
        id: "stops-layer",
        type: "circle",
        source: "stops-src",
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["get", "parcels"], 1, 5.2, 6, 8.5, 25, 14],
          "circle-color": [
            "interpolate",
            ["linear"],
            ["get", "p_fail"],
            0.05, "#138808",
            0.22, "#e67e00",
            0.38, "#dc2626",
          ],
          "circle-opacity": 0.94,
          "circle-stroke-color": "#ffffff",
          "circle-stroke-width": 1.6,
        },
      });

      const clickHandler = (e: maplibregl.MapMouseEvent & { features?: maplibregl.MapGeoJSONFeature[] }) => {
        const sid = e.features?.[0]?.properties?.stop_id;
        const found = stops.find((x) => x.stop_id === sid);
        if (found) onSelectStop(found);
      };
      map.on("click", "stops-layer", clickHandler);
      map.on("mouseenter", "stops-layer", () => {
        map.getCanvas().style.cursor = "pointer";
      });
      map.on("mouseleave", "stops-layer", () => {
        map.getCanvas().style.cursor = "";
      });
    }

    map.addSource("hub-src", {
      type: "geojson",
      data: {
        type: "FeatureCollection",
        features: [
          {
            type: "Feature",
            properties: { name: hub.name },
            geometry: { type: "Point", coordinates: [hub.lng, hub.lat] },
          },
        ],
      },
    });
    map.addLayer({
      id: "hub-layer",
      type: "circle",
      source: "hub-src",
      paint: {
        "circle-radius": 10,
        "circle-color": "#0B3D91",
        "circle-stroke-color": "#ffffff",
        "circle-stroke-width": 3.5,
      },
    });
  }, [mapReady, hub, stops, visibleStops, clusters, routes, baselineRoutes, beforeRoutes, afterRoutes, changedRiders, mode, showClusters, dark, selectedRider, onSelectStop]);

  return (
    <div className="rounded-2xl border-2 border-border bg-surface overflow-hidden shadow-sm flex flex-col">
      {/* Header + BIG Toggle Buttons */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b-2 border-border bg-surface-2">
        <div>
          <h3 className="text-sm font-extrabold text-[#0B3D91] dark:text-sky-400">
            Interactive Bengaluru Dispatch Map (DIGIPIN Grid)
          </h3>
          <p className="text-xs text-muted">
            Click any stop dot to view SHAP failure reasons, DIGIPIN correction &amp; WhatsApp/UPI prompt
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            onClick={() => setMode("optimised")}
            className={`px-3.5 py-2 rounded-xl border-2 font-bold transition ${
              mode === "optimised"
                ? "bg-[#0B3D91] border-[#0B3D91] text-white shadow"
                : "bg-surface border-border text-ink hover:border-[#0B3D91]"
            }`}
          >
            Optimised Routes
          </button>
          <button
            onClick={() => setMode("baseline")}
            disabled={baselineRoutes.length === 0}
            className={`px-3.5 py-2 rounded-xl border-2 font-bold transition disabled:opacity-40 ${
              mode === "baseline"
                ? "bg-slate-700 border-slate-700 text-white shadow"
                : "bg-surface border-border text-ink hover:border-slate-600"
            }`}
          >
            Naive Baseline
          </button>
          {beforeRoutes && afterRoutes && (
            <button
              onClick={() => setMode("diff")}
              className={`px-3.5 py-2 rounded-xl border-2 font-bold transition ${
                mode === "diff"
                  ? "bg-rose-600 border-rose-600 text-white shadow"
                  : "bg-surface border-rose-300 text-rose-700"
              }`}
            >
              Before / After Diff
            </button>
          )}
          <label className="ml-1 inline-flex items-center gap-1.5 font-semibold text-ink cursor-pointer">
            <input
              type="checkbox"
              checked={showClusters}
              onChange={(e) => setShowClusters(e.target.checked)}
              className="accent-[#0B3D91] h-4 w-4"
            />
            Clusters
          </label>
        </div>
      </div>

      {/* Interactive Rider Filter Strip */}
      {routes.length > 0 && (
        <div className="px-3 py-2 border-b border-border bg-surface flex items-center gap-1.5 overflow-x-auto text-[11px]">
          <button
            onClick={() => {
              setSelectedRider(null);
              onClearPincode();
            }}
            className={`shrink-0 rounded-lg border px-2.5 py-1 font-bold transition ${
              !selectedRider && !selectedPincode
                ? "bg-[#0B3D91] border-[#0B3D91] text-white"
                : "bg-surface-2 border-border text-ink hover:border-[#0B3D91]"
            }`}
          >
            All ({routes.length})
          </button>
          {selectedPincode && (
            <button
              onClick={onClearPincode}
              className="shrink-0 rounded-lg border-2 border-amber-500 bg-amber-100 px-2.5 py-1 font-bold text-amber-900"
            >
              Pincode: {selectedPincode} ×
            </button>
          )}
          {routes.map((r, i) => {
            const active = selectedRider === r.rider_id;
            return (
              <button
                key={r.rider_id}
                onClick={() => setSelectedRider(active ? null : r.rider_id)}
                className={`shrink-0 inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 font-mono font-semibold transition ${
                  active
                    ? "bg-[#0B3D91] border-[#0B3D91] text-white shadow"
                    : "bg-surface-2 border-border text-ink hover:border-[#0B3D91]"
                }`}
              >
                <span
                  className="w-2 h-2 rounded-full"
                  style={{ backgroundColor: ROUTE_COLORS[i % ROUTE_COLORS.length] }}
                />
                {r.rider_id.replace("RDR-", "R")}
                <span className="opacity-70">{r.vehicle_type === "EV" ? "EV" : "P"}</span>
                <span className="opacity-70">{r.distance_km.toFixed(1)}k</span>
              </button>
            );
          })}
        </div>
      )}

      <div className="relative h-[440px] w-full">
        <div ref={containerRef} className="h-full w-full" />
        <div className="absolute bottom-3 left-3 rounded-xl bg-white/95 dark:bg-slate-900/90 border-2 border-border px-3.5 py-2 text-xs font-semibold flex flex-wrap items-center gap-3 shadow-lg">
          <span className="inline-flex items-center gap-1.5 text-ink">
            <span className="w-3 h-3 rounded-full bg-[#138808]" /> Low Risk
          </span>
          <span className="inline-flex items-center gap-1.5 text-ink">
            <span className="w-3 h-3 rounded-full bg-[#e67e00]" /> Medium
          </span>
          <span className="inline-flex items-center gap-1.5 text-ink">
            <span className="w-3 h-3 rounded-full bg-[#dc2626]" /> High Risk (≥40%)
          </span>
          <span className="inline-flex items-center gap-1.5 text-ink">
            <span className="w-3 h-3 rounded-full bg-[#0B3D91] border-2 border-white shadow" /> Hub
          </span>
          {mode === "diff" && (
            <span className="text-rose-600 font-bold">Red = Rerouted • Dashed = Prior</span>
          )}
        </div>
      </div>
    </div>
  );
}
