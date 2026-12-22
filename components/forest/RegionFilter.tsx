"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import L from "leaflet";
import { formatArea, polygonArea, type LatLng } from "@/lib/geo";
import { searchRegions, type Region } from "@/lib/regions";
import { CloseIcon } from "../map-sidebar/icons";
import { PanelHeader, SourcePicker, useLayerGroup, useSourcePoints, type PanelProps } from "../map-sidebar/shared";

const POLYGON_COLOR = "#17694a";
const MIN_POINTS = 3;
const MAX_POINTS = 50;
const WORLD: L.LatLngTuple[] = [[-85, -720], [85, -720], [85, 720], [-85, 720]];

const toLatLngs = (region: Region) => region.rings.map((ring) => ring.map(([lng, lat]): L.LatLngTuple => [lat, lng]));

export const regionBounds = (region: Region) => L.latLngBounds(toLatLngs(region).flat());

/** Menggelapkan peta di luar daerah: satu poligon seluas dunia dengan daerahnya sebagai lubang. */
export function useRegionOutline(map: L.Map, region: Region | null) {
  const outline = useLayerGroup(map);
  useEffect(() => {
    outline.clearLayers();
    if (!region) return;
    L.polygon([WORLD, ...toLatLngs(region)], {
      color: "#fff",
      weight: 2.5,
      fillColor: "#0f1f1b",
      fillOpacity: 0.45,
      interactive: false,
    }).addTo(outline);
  }, [outline, region]);
}

type PopupProps = {
  title: string;
  description: string;
  open: boolean;
  onClose: () => void;
  children: ReactNode;
};

function FilterPopup({ title, description, open, onClose, children }: PopupProps) {
  return (
    <section className="filter-popup" aria-label={title} hidden={!open}>
      <button type="button" className="filter-popup-close" aria-label={`Close ${title}`} onClick={onClose}>
        <CloseIcon />
      </button>
      <PanelHeader title={title} description={description} />
      {children}
    </section>
  );
}

type FilterProps = Pick<PopupProps, "open" | "onClose"> & {
  onChange: (region: Region | null) => void;
};

/** Kartu popup untuk mencari satu daerah menurut namanya. */
export function AreaFilter({ open, onClose, onChange }: FilterProps) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Region[]>([]);
  const [status, setStatus] = useState<"idle" | "loading" | "empty" | "error">("idle");
  const abortRef = useRef<AbortController | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    inputRef.current?.focus();
    // Hasil yang datang setelah kartunya ditutup tidak boleh mengganti filter.
    return () => abortRef.current?.abort();
  }, [open]);

  const choose = (region: Region) => {
    setResults([]);
    onChange(region);
  };

  const search = async () => {
    const controller = new AbortController();
    abortRef.current = controller;
    setResults([]);
    setStatus("loading");
    try {
      const found = await searchRegions(query.trim(), controller.signal);
      controller.signal.throwIfAborted();
      setStatus(found.length ? "idle" : "empty");
      if (found.length === 1) choose(found[0]);
      else setResults(found);
    } catch (err) {
      if (!controller.signal.aborted) console.error(err);
      setStatus(controller.signal.aborted ? "idle" : "error");
    }
  };

  return (
    <FilterPopup
      title="Select a Region"
      description="Search for a province, regency, city, island, or national park."
      open={open}
      onClose={onClose}
    >
      <form
        className="source-form"
        onSubmit={(e) => {
          e.preventDefault();
          search();
        }}
      >
        <input
          ref={inputRef}
          type="search"
          aria-label="Region name"
          placeholder="For example: Riau"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <button type="submit" disabled={!query.trim() || status === "loading"}>{status === "loading" ? "Searching…" : "Search"}</button>
      </form>
      {status === "empty" && <p className="panel-error" role="alert">Region not found. Try its full name, for example Kabupaten Malang.</p>}
      {status === "error" && <p className="panel-error" role="alert">Search failed. Check your internet connection, then try again.</p>}
      {results.length > 0 && (
        <ul className="region-results" aria-label="Choose a region">
          {results.map((result, index) => (
            <li key={index}>
              <button type="button" onClick={() => choose(result)}>
                {result.name}
                <span>{result.detail}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </FilterPopup>
  );
}

/** Kartu popup untuk menggambar area sendiri, titik demi titik. */
export function PolygonFilter({ open, onClose, onChange, ...panel }: FilterProps & PanelProps) {
  const sketch = useLayerGroup(panel.map);
  const report = (next: LatLng[]) => {
    if (next.length < MIN_POINTS) return onChange(null);
    const ring = [...next, next[0]].map(({ lat, lng }) => [lng, lat]);
    onChange({ name: "Custom area", rings: [ring] });
  };
  const [points, setPoints] = useSourcePoints(panel, POLYGON_COLOR, report);
  const missing = MIN_POINTS - points.length;

  // Sebelum cukup titik, areanya belum ada; tampilkan garisnya dulu.
  useEffect(() => {
    sketch.clearLayers();
    if (panel.active && missing > 0) {
      L.polyline(points, { color: POLYGON_COLOR, weight: 3, dashArray: "6 6", interactive: false }).addTo(sketch);
    }
  }, [sketch, panel.active, points, missing]);

  return (
    <FilterPopup
      title="Draw a Polygon"
      description="Click points around the area you want to show. Drag a point to adjust the shape."
      open={open}
      onClose={onClose}
    >
      <SourcePicker
        {...panel}
        owner="forest"
        max={MAX_POINTS}
        points={points}
        onChange={(next) => {
          setPoints(next);
          report(next);
        }}
      />
      <div className="map-result" aria-live="polite">
        {missing > 0 ? (
          <span>Add {missing} more {missing === 1 ? "point" : "points"}.</span>
        ) : (
          <>
            <span>Area</span>
            <strong>{formatArea(polygonArea(points))}</strong>
          </>
        )}
      </div>
    </FilterPopup>
  );
}
