"use client";

import { useEffect, useState } from "react";
import L from "leaflet";
import { circleAround, formatDistance } from "@/lib/geo";
import { BufferIcon } from "./icons";
import { fitResult, PanelHeader, Section, SourcePicker, useLayerGroup, useSourcePoints, type PanelProps } from "./shared";

const BUFFER_COLOR = "#7d914f";

export default function BufferPanel(panel: PanelProps) {
  const { map } = panel;
  const layer = useLayerGroup(map);
  const [points, setPoints] = useSourcePoints(panel, BUFFER_COLOR, () => {});
  const [radius, setRadius] = useState(2000);

  // Lingkarannya selalu mengikuti titik dan radius yang sedang dipilih.
  useEffect(() => {
    layer.clearLayers();
    for (const point of points) {
      L.polygon(circleAround(point, radius), {
        color: BUFFER_COLOR,
        weight: 2,
        fillColor: BUFFER_COLOR,
        fillOpacity: 0.1,
        interactive: false,
      }).addTo(layer);
    }
  }, [layer, points, radius]);

  const showAll = () => {
    const bounds = L.latLngBounds([]);
    for (const point of points) bounds.extend(L.latLngBounds(circleAround(point, radius)));
    fitResult(map, bounds);
  };

  return (
    <>
      <PanelHeader title="Buffer Analysis" description="Draw the area within a set radius of one to five points." />

      <SourcePicker {...panel} owner="buffer" points={points} onChange={setPoints} />

      <Section label="Buffer Radius" value={formatDistance(radius)}>
        <input
          type="range"
          className="slider"
          min={200}
          max={10000}
          step={100}
          value={radius}
          onChange={(e) => setRadius(Number(e.target.value))}
        />
        <div className="slider-labels">
          <span>200 m</span>
          <span>10 km</span>
        </div>
      </Section>

      <button type="button" className="btn-full btn-primary-flat" disabled={!points.length} onClick={showAll}>
        <BufferIcon />
        <span>Zoom to Buffers</span>
      </button>
    </>
  );
}
