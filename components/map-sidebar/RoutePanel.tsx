"use client";

import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import { formatDistance, formatDuration, type LatLng } from "@/lib/geo";
import { fetchRoute, type Route, type TravelMode } from "@/lib/valhalla";
import { RouteIcon } from "./icons";
import {
  ChoiceGroup,
  fitResult,
  MODE_OPTIONS,
  PanelHeader,
  Section,
  SourcePicker,
  useLayerGroup,
  useSourcePoints,
  type PanelProps,
} from "./shared";

const ROUTE_COLOR = "#7b3fb0";

export default function RoutePanel(panel: PanelProps) {
  const { map } = panel;
  const layer = useLayerGroup(map);
  const abortRef = useRef<AbortController | null>(null);
  const [mode, setMode] = useState<TravelMode>("auto");
  const [route, setRoute] = useState<Route | null>(null);
  const [status, setStatus] = useState<"idle" | "loading" | "error">("idle");

  useEffect(() => () => abortRef.current?.abort(), []);

  const reset = () => {
    abortRef.current?.abort();
    layer.clearLayers();
    setRoute(null);
    setStatus("idle");
  };

  const [points, setPoints] = useSourcePoints(panel, ROUTE_COLOR, reset);

  const changePoints = (next: LatLng[]) => {
    reset();
    setPoints(next);
  };

  const changeMode = (next: TravelMode) => {
    reset();
    setMode(next);
  };

  const run = async () => {
    reset();
    const controller = new AbortController();
    abortRef.current = controller;
    setStatus("loading");
    try {
      const found = await fetchRoute(points, mode, controller.signal);
      const line = L.polyline(found.line, { color: ROUTE_COLOR, weight: 5, opacity: 0.85, interactive: false }).addTo(layer);
      fitResult(map, line.getBounds());
      setRoute(found);
      setStatus("idle");
    } catch (err) {
      if (controller.signal.aborted) return;
      console.error(err);
      setStatus("error");
    }
  };

  return (
    <>
      <PanelHeader title="Directions" description="Get a route by road through your points, in order." />

      <SourcePicker {...panel} owner="route" points={points} onChange={changePoints} />

      <Section label="Travel Mode">
        <ChoiceGroup options={MODE_OPTIONS} value={mode} onChange={changeMode} />
      </Section>

      <button
        type="button"
        className="btn-full btn-primary-flat"
        disabled={points.length < 2 || status === "loading"}
        onClick={run}
      >
        <RouteIcon />
        <span>{status === "loading" ? "Finding route…" : "Get Directions"}</span>
      </button>

      {route && (
        <div className="map-result" aria-live="polite">
          <span>{formatDistance(route.meters)}</span>
          <strong>{formatDuration(route.seconds)}</strong>
        </div>
      )}

      {status === "error" && (
        <p className="panel-error" role="alert">
          Route not found. The server is busy, or a point is too far from a road.
        </p>
      )}
    </>
  );
}
