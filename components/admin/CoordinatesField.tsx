"use client";

import { useEffect, useId, useRef, useState } from "react";
import type * as Leaflet from "leaflet";
import { BASEMAPS, INDONESIA } from "@/lib/basemaps";
import { type Coordinates, isCoordinates, parseCoordinates } from "@/lib/content";
import { Field } from "./shared";

export default function CoordinatesField({ value, onChange }: { value: Coordinates; onChange: (value: Coordinates) => void }) {
  const id = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const [initialValue] = useState(value);
  const [text, setText] = useState(isCoordinates(value) ? value.join(", ") : "");
  const [view, setView] = useState<{ map: Leaflet.Map; marker: Leaflet.Marker } | null>(null);
  const [lat, lng] = value;

  useEffect(() => {
    let cancelled = false;
    let map: Leaflet.Map | undefined;

    const createMap = async () => {
      const { default: L } = await import("leaflet");
      if (cancelled || !containerRef.current) return;

      map = L.map(containerRef.current, { minZoom: 3, scrollWheelZoom: false });
      if (isCoordinates(initialValue)) map.setView(initialValue, 8);
      else map.setView(INDONESIA, 4);
      // Roda mouse baru memperbesar peta setelah peta diklik, supaya halaman tetap bisa digulir.
      map.on("focus", () => map?.scrollWheelZoom.enable()).on("blur", () => map?.scrollWheelZoom.disable());
      const { url, attribution, maxZoom } = BASEMAPS.street;
      L.tileLayer(url, { attribution, maxZoom }).addTo(map);

      const dot = document.createElement("span");
      dot.className = "map-marker";
      dot.style.backgroundColor = "var(--ink)";
      const marker = L.marker(INDONESIA, {
        icon: L.divIcon({ className: "map-marker-icon", html: dot, iconSize: [17, 17] }),
        interactive: false,
      });
      setView({ map, marker });
    };
    void createMap();

    return () => {
      cancelled = true;
      map?.remove();
      setView(null);
    };
  }, [initialValue]);

  useEffect(() => {
    if (!view) return;
    if (!isCoordinates([lat, lng])) {
      view.marker.remove();
      return;
    }
    view.marker.setLatLng([lat, lng]).addTo(view.map);
    if (!view.map.getBounds().contains([lat, lng])) view.map.setView([lat, lng]);
  }, [view, lat, lng]);

  useEffect(() => {
    if (!view) return;
    const pick = (event: Leaflet.LeafletMouseEvent) => {
      const point = event.latlng.wrap();
      // Lima angka desimal setara ketelitian sekitar 1 meter.
      const next: Coordinates = [Number(point.lat.toFixed(5)), Number(point.lng.toFixed(5))];
      setText(next.join(", "));
      onChange(next);
    };
    view.map.on("click", pick);
    return () => {
      view.map.off("click", pick);
    };
  }, [view, onChange]);

  return (
    <Field id={id} label="Titik di peta" hint="Klik peta, atau tempel koordinat dari Google Maps.">
      <input
        id={id}
        type="text"
        value={text}
        placeholder="-6.47, 106.27"
        required
        aria-describedby={`${id}-hint`}
        onChange={(e) => {
          setText(e.target.value);
          onChange(parseCoordinates(e.target.value));
        }}
      />
      {text.trim() && !isCoordinates(value) && (
        <p className="admin-error">Tulis lintang lalu bujur, misalnya: -6.47, 106.27</p>
      )}
      <div ref={containerRef} className="admin-map" role="application" aria-label="Peta untuk memilih titik lokasi" />
    </Field>
  );
}
