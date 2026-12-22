"use client";

import { useEffect, useState } from "react";
import L from "leaflet";
import { distance, formatArea, formatDistance, polygonArea } from "@/lib/geo";
import { ChoiceGroup, PanelHeader, Section, SourcePicker, useLayerGroup, useSourcePoints, type PanelProps } from "./shared";

const MEASURE_COLOR = "#b3324f";

type Shape = "distance" | "area";

const SHAPES: { id: Shape; label: string }[] = [
  { id: "distance", label: "Distance" },
  { id: "area", label: "Area" },
];

export default function MeasurePanel(panel: PanelProps) {
  const { map } = panel;
  const layer = useLayerGroup(map);
  const [points, setPoints] = useSourcePoints(panel, MEASURE_COLOR, () => {});
  const [shape, setShape] = useState<Shape>("distance");

  useEffect(() => {
    layer.clearLayers();
    const style = { color: MEASURE_COLOR, weight: 3, interactive: false };
    if (shape === "area") L.polygon(points, { ...style, fillOpacity: 0.12 }).addTo(layer);
    else L.polyline(points, style).addTo(layer);
  }, [layer, points, shape]);

  const isArea = shape === "area";
  const length = points.slice(1).reduce((total, point, index) => total + distance(points[index], point), 0);
  const missing = (isArea ? 3 : 2) - points.length;

  return (
    <>
      <PanelHeader title="Measure" description="Measure straight-line distance or area from the points you mark." />

      <Section label="Measurement">
        <ChoiceGroup options={SHAPES} value={shape} onChange={setShape} />
      </Section>

      <SourcePicker {...panel} owner="measure" max={20} points={points} onChange={setPoints} />

      <div className="map-result" aria-live="polite">
        {missing > 0 ? (
          <span>Add {missing} more {missing === 1 ? "point" : "points"}.</span>
        ) : (
          <>
            <span>{isArea ? "Area" : "Total distance"}</span>
            <strong>{isArea ? formatArea(polygonArea(points)) : formatDistance(length)}</strong>
          </>
        )}
      </div>
    </>
  );
}
