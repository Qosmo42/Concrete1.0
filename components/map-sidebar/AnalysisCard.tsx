"use client";

import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import type L from "leaflet";
import { CloseIcon } from "./icons";

export const Stat = ({ label, children }: { label: string; children: ReactNode }) => (
  <div>
    <dt>{label}</dt>
    <dd>{children}</dd>
  </div>
);

type AnalysisCardProps = {
  map: L.Map;
  title: string;
  subtitle: string;
  busy: boolean;
  /** Pilihan di kepala kartu. */
  controls?: ReactNode;
  onClose: () => void;
  children: ReactNode;
};

/** Kartu hasil di samping peta, atau di bawahnya di layar sempit. Dipasang di luar menu agar petanya ikut menyempit. */
export default function AnalysisCard({ map, title, subtitle, busy, controls, onClose, children }: AnalysisCardProps) {
  return createPortal(
    <aside className="analysis-panel" aria-label={title} aria-busy={busy}>
      <header>
        <div>
          <h2>{title}</h2>
          <p>{subtitle}</p>
        </div>
        {controls}
        <button type="button" className="analysis-close" aria-label="Close analysis" onClick={onClose}>
          <CloseIcon />
        </button>
      </header>
      {children}
    </aside>,
    map.getContainer().closest(".open-map-body")!,
  );
}
