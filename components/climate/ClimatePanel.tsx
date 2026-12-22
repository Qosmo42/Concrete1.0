"use client";

import { useEffect, useState } from "react";
import L from "leaflet";
import { localCell } from "@/lib/climate";
import { ChartIcon } from "../map-sidebar/icons";
import { PanelHeader, SourcePicker, useLayerGroup, useSourcePoints, type PanelProps } from "../map-sidebar/shared";
import ClimateAnalysis from "./ClimateAnalysis";

const CLIMATE_COLOR = "#3b78b8";
/** Di zoom ini petak 1 km-nya terlihat jelas. */
const POINT_ZOOM = 13;

export default function ClimatePanel(panel: PanelProps) {
  const { map, active, setPickOwner } = panel;
  const layer = useLayerGroup(map);
  const [points, setPoints] = useSourcePoints(panel, CLIMATE_COLOR, () => {});
  const [open, setOpen] = useState(false);
  const point = points.at(0);

  // Petak 1 km yang nilainya dipakai.
  useEffect(() => {
    layer.clearLayers();
    const cell = active && point && localCell(point);
    if (!cell) return;
    L.rectangle(L.latLngBounds(cell.northWest, cell.southEast), {
      color: CLIMATE_COLOR,
      weight: 2,
      dashArray: "6 6",
      fillOpacity: 0.06,
      interactive: false,
    }).addTo(layer);
  }, [layer, active, point]);

  const openAnalysis = () => {
    setPickOwner(null);
    setOpen(true);
    // Menunggu kartunya mempersempit peta, agar titiknya berada di tengah bagian yang masih terlihat.
    if (point) map.once("resize", () => map.setView(point, Math.max(map.getZoom(), POINT_ZOOM)));
  };

  return (
    <>
      <PanelHeader title="Climate Analysis" description="Temperature, precipitation, wind, and humidity since 1981 at one point." />

      <SourcePicker {...panel} owner="climate" max={1} points={points} onChange={setPoints} />

      <button type="button" className="btn-full btn-primary-flat" disabled={!point || open} onClick={openAnalysis}>
        <ChartIcon />
        <span>Analyze Climate</span>
      </button>

      {active && open && point && <ClimateAnalysis map={map} point={point} onClose={() => setOpen(false)} />}
    </>
  );
}
