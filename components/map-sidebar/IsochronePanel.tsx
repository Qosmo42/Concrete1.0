"use client";

import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import type { LatLng } from "@/lib/geo";
import { toKml, toKmz, type KmzResult } from "@/lib/kmz";
import { fetchIsochrone, fetchReachableRoads, MAX_ROAD_MINUTES, type TravelMode } from "@/lib/valhalla";
import { ClockIcon, DownloadIcon } from "./icons";
import {
  ChoiceGroup,
  downloadFile,
  fitResult,
  MODE_OPTIONS,
  PanelHeader,
  Section,
  SourcePicker,
  useLayerGroup,
  useSourcePoints,
  type PanelProps,
} from "./shared";

const ISO_COLOR = "#1f5fc4";

type Display = "both" | "area" | "roads";

export default function IsochronePanel(panel: PanelProps) {
  const { map } = panel;
  const areaLayer = useLayerGroup(map);
  const roadLayer = useLayerGroup(map);
  const abortRef = useRef<AbortController | null>(null);
  const [mode, setMode] = useState<TravelMode>("bicycle");
  const [minutes, setMinutes] = useState(30);
  const [chosenDisplay, setDisplay] = useState<Display>("both");
  /** Nomor titik yang sedang dihitung. */
  const [current, setCurrent] = useState<number | null>(null);
  const [failed, setFailed] = useState<number[]>([]);
  const [results, setResults] = useState<KmzResult[]>([]);

  const hasRoads = minutes <= MAX_ROAD_MINUTES;
  const display = hasRoads ? chosenDisplay : "area";

  useEffect(() => () => abortRef.current?.abort(), []);

  useEffect(() => {
    if (display === "roads") areaLayer.remove();
    else areaLayer.addTo(map);
    if (display === "area") roadLayer.remove();
    else roadLayer.addTo(map);
  }, [map, areaLayer, roadLayer, display]);

  const reset = () => {
    abortRef.current?.abort();
    areaLayer.clearLayers();
    roadLayer.clearLayers();
    setCurrent(null);
    setFailed([]);
    setResults([]);
  };

  const [points, setPoints] = useSourcePoints(panel, ISO_COLOR, reset);

  // Hasil di peta harus selalu sesuai dengan pilihan di panel.
  const resetThen = <T,>(change: (value: T) => void) => (value: T) => {
    reset();
    change(value);
  };

  const drawPoint = async (point: LatLng, number: number, signal: AbortSignal) => {
    const [area, roads] = await Promise.all([
      fetchIsochrone(point, mode, minutes, signal),
      hasRoads ? fetchReachableRoads(point, mode, minutes, signal) : null,
    ]);
    signal.throwIfAborted();
    const shape = L.geoJSON(area, {
      style: { color: ISO_COLOR, weight: 2, fillColor: ISO_COLOR, fillOpacity: 0.12 },
      interactive: false,
    }).addTo(areaLayer);
    if (roads) {
      L.geoJSON(roads, { style: { color: ISO_COLOR, weight: 3, opacity: 0.9, lineCap: "round" }, interactive: false }).addTo(roadLayer);
    }
    const modeLabel = MODE_OPTIONS.find(({ id }) => id === mode)?.label;
    const name = `Point ${number}: ${minutes} min, ${modeLabel}`;
    setResults((previous) => [...previous, { name, point, area, roads: roads ?? undefined }]);
    return shape.getBounds();
  };

  const run = async () => {
    reset();
    const controller = new AbortController();
    abortRef.current = controller;

    const bounds = L.latLngBounds([]);
    // Satu per satu, agar server publiknya tidak menerima banyak permintaan sekaligus.
    for (const [index, point] of points.entries()) {
      setCurrent(index + 1);
      try {
        bounds.extend(await drawPoint(point, index + 1, controller.signal));
      } catch (err) {
        if (controller.signal.aborted) return;
        console.error(err);
        setFailed((numbers) => [...numbers, index + 1]);
      }
    }
    setCurrent(null);
    if (bounds.isValid()) fitResult(map, bounds);
  };

  /** Isinya sama dengan yang sedang tampil di peta. */
  const download = async () => {
    const shown = results.map(({ area, roads, ...result }) => ({
      ...result,
      area: display === "roads" ? undefined : area,
      roads: display === "area" ? undefined : roads,
    }));
    downloadFile(await toKmz(toKml("Isochrone", ISO_COLOR, shown)), "isochrone.kmz");
  };

  return (
    <>
      <PanelHeader
        title="Isochrone Analysis"
        description="See the area you can reach from one to five points within a set time, following the road network."
      />

      <SourcePicker {...panel} owner="isochrone" points={points} onChange={resetThen(setPoints)} />

      <Section label="Travel Mode">
        <ChoiceGroup options={MODE_OPTIONS} value={mode} onChange={resetThen(setMode)} />
      </Section>

      <Section label="Travel Time" value={`${minutes} min`}>
        <input
          type="range"
          className="slider"
          min={5}
          max={60}
          step={5}
          value={minutes}
          onChange={(e) => resetThen(setMinutes)(Number(e.target.value))}
        />
        <div className="slider-labels">
          <span>5 min</span>
          <span>60 min</span>
        </div>
      </Section>

      <Section label="Display">
        <ChoiceGroup
          options={[
            { id: "both", label: "Area + Roads", disabled: !hasRoads },
            { id: "area", label: "Area" },
            { id: "roads", label: "Roads", disabled: !hasRoads },
          ]}
          value={display}
          onChange={setDisplay}
        />
        {!hasRoads && <p className="ctrl-hint">Roads are only available for travel times up to {MAX_ROAD_MINUTES} minutes.</p>}
      </Section>

      <button
        type="button"
        className="btn-full btn-primary-flat"
        disabled={!points.length || current !== null}
        onClick={run}
      >
        <ClockIcon size={14} />
        <span>{current ? `Calculating point ${current} of ${points.length}…` : "Generate Isochrones"}</span>
      </button>

      {results.length > 0 && current === null && (
        <button type="button" className="btn-full btn-mark btn-download" onClick={download}>
          <DownloadIcon />
          <span>Download KMZ</span>
        </button>
      )}

      {failed.length > 0 && (
        <p className="panel-error" role="alert">
          Could not calculate point {failed.join(", ")}. The server is busy, or there is no road nearby.
        </p>
      )}
    </>
  );
}
