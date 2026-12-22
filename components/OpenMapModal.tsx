"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import L from "leaflet";
import { BASEMAPS, type BasemapId } from "@/lib/basemaps";
import BasemapSwitch from "./BasemapSwitch";
import { CloseIcon } from "./map-sidebar/icons";
import MapSidebar from "./map-sidebar/MapSidebar";
import type { PickOwner } from "./map-sidebar/shared";

const SURABAYA_CENTER: L.LatLngTuple = [-7.27, 112.74];

export default function OpenMapModal({ onClose }: { onClose: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const mapContainer = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<L.Map | null>(null);
  const [basemapId, setBasemapId] = useState<BasemapId>("street");
  const [pickOwner, setPickOwner] = useState<PickOwner | null>(null);

  // Layout effect: cleanup harus jalan sebelum dialog dilepas dari DOM agar fokus kembali ke tombol pembuka.
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  useEffect(() => {
    const container = mapContainer.current;
    if (!container) return;

    const instance = L.map(container, { center: SURABAYA_CENTER, zoom: 12, preferCanvas: true, zoomControl: false });
    L.control.zoom({ position: "topright" }).addTo(instance);
    L.control.scale({ imperial: false, position: "bottomright" }).addTo(instance);
    setMap(instance);

    const resizeObserver = new ResizeObserver(() => instance.invalidateSize());
    resizeObserver.observe(container);

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      document.body.style.overflow = previousOverflow;
      resizeObserver.disconnect();
      instance.remove();
      setMap(null);
    };
  }, []);

  // Saat memilih titik, Escape hanya berhenti memilih. Harus lewat keydown: event cancel milik
  // dialog tidak selalu bisa dicegah oleh browser.
  useEffect(() => {
    if (!pickOwner) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      setPickOwner(null);
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [pickOwner]);

  useEffect(() => {
    if (!map) return;
    map.getContainer().classList.toggle("map-picking", pickOwner !== null);
  }, [map, pickOwner]);

  useEffect(() => {
    if (!map) return;
    const basemap = BASEMAPS[basemapId];
    const tiles = L.tileLayer(basemap.url, { attribution: basemap.attribution, maxZoom: basemap.maxZoom }).addTo(map);
    return () => {
      tiles.remove();
    };
  }, [map, basemapId]);

  return (
    <dialog ref={dialogRef} className="open-map-modal" aria-label="Map" onCancel={onClose}>
      <div className="open-map-body">
        <button type="button" className="open-map-close" onClick={onClose} aria-label="Close map">
          <CloseIcon />
        </button>
        <div className="open-map-view">
          <div ref={mapContainer} className="open-map-canvas" />
          <BasemapSwitch value={basemapId} onChange={setBasemapId} />
        </div>
        {map && <MapSidebar map={map} pickOwner={pickOwner} setPickOwner={setPickOwner} />}
      </div>
    </dialog>
  );
}
