"use client";

import { useEffect, useEffectEvent, useId, useState, type ReactNode } from "react";
import L from "leaflet";
import { parseCoordinates } from "@/lib/content";
import type { LatLng } from "@/lib/geo";
import type { TravelMode } from "@/lib/valhalla";
import { BikeIcon, CarIcon, CloseIcon, CrosshairIcon, WalkIcon } from "./icons";

export type PickOwner = "measure" | "route" | "buffer" | "isochrone" | "forest" | "climate";

export type PanelProps = {
  map: L.Map;
  /** Panel ini sedang dibuka. */
  active: boolean;
  /** Panel yang sedang menerima klik peta. */
  pickOwner: PickOwner | null;
  setPickOwner: (owner: PickOwner | null) => void;
};

export function useLayerGroup(map: L.Map) {
  const [group] = useState(() => L.layerGroup());
  useEffect(() => {
    group.addTo(map);
    return () => {
      group.clearLayers().remove();
    };
  }, [map, group]);
  return group;
}

/**
 * Titik sumber sebuah panel, beserta penanda bernomornya di peta selama panelnya dibuka.
 * Dengan `onDrag`, penandanya bisa digeser.
 */
export function useSourcePoints({ map, active }: PanelProps, color: string, onDrag?: (points: LatLng[]) => void) {
  const layer = useLayerGroup(map);
  const [points, setPoints] = useState<LatLng[]>([]);
  const draggable = onDrag !== undefined;
  const movePoint = useEffectEvent((index: number, to: LatLng) => {
    const next = points.with(index, to);
    setPoints(next);
    onDrag?.(next);
  });

  useEffect(() => {
    layer.clearLayers();
    if (!active) return;
    points.forEach((point, index) => {
      const dot = document.createElement("span");
      dot.textContent = String(index + 1);
      dot.style.borderColor = color;
      const icon = L.divIcon({ className: "source-marker", html: dot, iconSize: [26, 26] });
      const marker = L.marker(point, { icon, interactive: draggable, draggable, keyboard: false }).addTo(layer);
      marker.on("dragend", () => {
        const { lat, lng } = marker.getLatLng().wrap();
        movePoint(index, { lat, lng });
      });
    });
  }, [layer, points, color, active, draggable]);

  return [points, setPoints] as const;
}

/** Lebar peta yang tertutup menu. Di HP menunya berada di bawah peta, jadi tidak menutupi. Sama dengan di globals.css. */
export const menuWidth = () => (matchMedia("(max-width: 720px)").matches ? 0 : 420);

/** Leaflet mengabaikan perpindahan selagi petanya masih beranimasi zoom, jadi ditunggu sampai selesai. */
export function whenStill(map: L.Map, move: () => void) {
  if ((map as L.Map & { _animatingZoom?: boolean })._animatingZoom) map.once("zoomend", move);
  else move();
}

/** `covered` adalah lebar sisi kiri peta yang tertutup menu. */
export function fitResult(map: L.Map, bounds: L.LatLngBounds, covered = menuWidth()) {
  whenStill(map, () => map.fitBounds(bounds, { paddingTopLeft: [covered + 30, 30], paddingBottomRight: [30, 30] }));
}

export function downloadFile(file: Blob, name: string) {
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  // Dilepas belakangan, karena sebagian browser baru membaca berkasnya setelah klik selesai.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function Section({ label, value, children }: { label: ReactNode; value?: ReactNode; children: ReactNode }) {
  return (
    <div className="ctrl-section">
      <div className="ctrl-label">
        {label}
        {value !== undefined && <span className="ctrl-value">{value}</span>}
      </div>
      {children}
    </div>
  );
}

export function PanelHeader({ title, description }: { title: string; description: string }) {
  return (
    <div className="panel-header">
      <h2 className="panel-title">{title}</h2>
      <p className="panel-desc">{description}</p>
    </div>
  );
}

type SourcePickerProps = PanelProps & {
  owner: PickOwner;
  max?: number;
  points: LatLng[];
  onChange: (points: LatLng[]) => void;
};

export function SourcePicker({ owner, map, pickOwner, setPickOwner, max = 5, points, onChange }: SourcePickerProps) {
  const id = useId();
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const picking = pickOwner === owner;
  // Bila hanya satu titik yang diperlukan, titik baru menggantikan yang lama.
  const full = max > 1 && points.length >= max;

  const add = ({ lat, lng }: LatLng) => {
    if (points.some((point) => point.lat === lat && point.lng === lng)) return false;
    const next = max === 1 ? [{ lat, lng }] : [...points, { lat, lng }];
    onChange(next);
    if (next.length === max) setPickOwner(null);
    return true;
  };

  const pickPoint = useEffectEvent((event: L.LeafletMouseEvent) => add(event.latlng.wrap()));

  useEffect(() => {
    if (!picking) return;
    const handleClick = (event: L.LeafletMouseEvent) => pickPoint(event);
    map.on("click", handleClick);
    return () => {
      map.off("click", handleClick);
    };
  }, [map, picking]);

  const addTyped = () => {
    const [lat, lng] = parseCoordinates(text);
    if (Number.isNaN(lat)) {
      setError("Enter latitude, then longitude, for example: -7.27, 112.74");
      return;
    }
    if (!add({ lat, lng })) {
      setError("That point is already on the list.");
      return;
    }
    setText("");
    setError("");
    map.panTo([lat, lng]);
  };

  return (
    <Section label={max === 1 ? "Point" : "Points"} value={`${points.length} of ${max}`}>
      <button
        type="button"
        className={`btn-mark ${picking ? "active" : ""}`}
        aria-pressed={picking}
        disabled={full}
        onClick={() => setPickOwner(picking ? null : owner)}
      >
        <CrosshairIcon />
        <span>{picking ? "Click the map… (done)" : `Add ${max === 1 ? "Point" : "Points"} on Map`}</span>
      </button>

      <form
        className="source-form"
        onSubmit={(e) => {
          e.preventDefault();
          addTyped();
        }}
      >
        <input
          type="text"
          aria-label="Point coordinates: latitude, longitude"
          aria-describedby={error ? id : undefined}
          aria-invalid={error !== ""}
          placeholder="Coordinates: -7.27, 112.74"
          value={text}
          disabled={full}
          onChange={(e) => {
            setText(e.target.value);
            setError("");
          }}
        />
        <button type="submit" disabled={full || !text.trim()}>Add</button>
      </form>
      {error && <p id={id} className="panel-error" role="alert">{error}</p>}
      {full && <p className="ctrl-hint">You have reached {max} points. Remove one to add another.</p>}

      {points.length > 0 && (
        <ol className="source-list">
          {points.map((point, index) => (
            <li key={`${point.lat},${point.lng}`} className="source-chip">
              <span className="source-chip-number">{index + 1}</span>
              <span className="source-chip-text">
                {point.lat.toFixed(5)}, {point.lng.toFixed(5)}
              </span>
              <button
                type="button"
                className="source-chip-close"
                aria-label={`Remove point ${index + 1}`}
                onClick={() => onChange(points.toSpliced(index, 1))}
              >
                <CloseIcon />
              </button>
            </li>
          ))}
        </ol>
      )}
      {points.length > 1 && (
        <button type="button" className="source-clear" onClick={() => onChange([])}>
          Clear all
        </button>
      )}
    </Section>
  );
}

export const MODE_OPTIONS: { id: TravelMode; label: string; icon: ReactNode }[] = [
  { id: "pedestrian", label: "Walking", icon: <WalkIcon /> },
  { id: "bicycle", label: "Cycling", icon: <BikeIcon /> },
  { id: "auto", label: "Driving", icon: <CarIcon /> },
];

type ChoiceGroupProps<T extends string> = {
  options: { id: T; label: string; icon?: ReactNode; disabled?: boolean }[];
  value: T;
  onChange: (value: T) => void;
};

export function ChoiceGroup<T extends string>({ options, value, onChange }: ChoiceGroupProps<T>) {
  return (
    <div className="moda-group">
      {options.map(({ id, label, icon, disabled }) => (
        <button
          key={id}
          type="button"
          className={`moda-btn ${value === id ? "active" : ""}`}
          aria-pressed={value === id}
          disabled={disabled}
          onClick={() => onChange(id)}
        >
          {icon}
          <span>{label}</span>
        </button>
      ))}
    </div>
  );
}
