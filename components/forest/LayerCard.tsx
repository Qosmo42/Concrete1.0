"use client";

import { useEffect, useId, useState, type ReactNode } from "react";
import type L from "leaflet";
import type { Region } from "@/lib/regions";
import { InfoIcon, OpacityIcon } from "../map-sidebar/icons";
import type PaintedLayer from "./PaintedLayer";

export type CardProps = {
  map: L.Map;
  /** Urutan tumpukan di peta; angka lebih besar berada di atas. */
  zIndex: number;
  region: Region | null;
};

type LayerCardProps = CardProps & {
  title: string;
  years: string;
  info: string;
  layer: PaintedLayer;
  children: ReactNode;
};

/** Satu lapisan di menu: tombol nyala/mati, transparansi, keterangan, dan pengaturannya sendiri. */
export default function LayerCard({ map, zIndex, region, title, years, info, layer, children }: LayerCardProps) {
  const id = useId();
  const [shown, setShown] = useState(false);
  const [failed, setFailed] = useState(false);
  const [opacity, setOpacity] = useState(1);
  const [extra, setExtra] = useState<"opacity" | "info" | null>(null);

  useEffect(() => {
    if (!shown) return;
    const clearFailure = () => setFailed(false);
    const reportFailure = () => setFailed(true);
    layer.on("loading", clearFailure).on("tileerror", reportFailure).addTo(map);
    return () => {
      layer.off("loading", clearFailure).off("tileerror", reportFailure).remove();
    };
  }, [map, layer, shown]);

  useEffect(() => {
    layer.setOpacity(opacity).setZIndex(zIndex);
  }, [layer, opacity, zIndex]);

  useEffect(() => layer.setRegion(region), [layer, region]);

  const toggleExtra = (name: "opacity" | "info") => setExtra(extra === name ? null : name);

  return (
    <section className="layer-card" aria-labelledby={id}>
      <div className="layer-head">
        <h3 id={id}>{title} <span>{years}</span></h3>
        {shown && (
          <>
            <button type="button" aria-label={`${title} opacity`} aria-expanded={extra === "opacity"} onClick={() => toggleExtra("opacity")}>
              <OpacityIcon />
            </button>
            <button type="button" aria-label={`About ${title}`} aria-expanded={extra === "info"} onClick={() => toggleExtra("info")}>
              <InfoIcon />
            </button>
          </>
        )}
        <input type="checkbox" role="switch" aria-labelledby={id} checked={shown} onChange={(e) => setShown(e.target.checked)} />
      </div>

      {shown && (
        <div className="layer-body">
          {extra === "opacity" && (
            <label className="layer-opacity">
              <span>Opacity {Math.round(opacity * 100)}%</span>
              <input type="range" className="slider" min={0.1} max={1} step={0.1} value={opacity} onChange={(e) => setOpacity(Number(e.target.value))} />
            </label>
          )}
          {extra === "info" && <p className="layer-info">{info}</p>}
          {children}
          {failed && <p className="panel-error" role="alert">Some data did not load. <button type="button" onClick={() => layer.redraw()}>Try again</button></p>}
        </div>
      )}
    </section>
  );
}
