"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import type * as Leaflet from "leaflet";
import { BASEMAPS, INDONESIA } from "@/lib/basemaps";
import { LOCATION_CATEGORIES, type LocationCategory, type ProjectLocation } from "@/lib/content";

type ProjectMapProps = {
  locations: ProjectLocation[];
  /** Khusus pratinjau di admin: lokasi yang keterangannya ikut terbuka, atau -1. */
  selectedIndex?: number;
};

const categoryColors: Record<LocationCategory, string> = {
  energy: "#279a70",
  industry: "#d69a37",
  water: "#3985c8",
  esg: "#9466b5",
};

/** Daftar yang lebih panjang dari ini bisa digulir. */
const LIST_LIMIT = 4;

const CATEGORIES = Object.keys(LOCATION_CATEGORIES) as LocationCategory[];

const createElement = (tag: string, className: string, ...children: (Node | string)[]) => {
  const element = document.createElement(tag);
  element.className = className;
  element.append(...children);
  return element;
};

const createPopupContent = (project: ProjectLocation) =>
  createElement(
    "div",
    "map-popup-content",
    createElement("div", "map-popup-type", LOCATION_CATEGORIES[project.category].toUpperCase()),
    createElement("div", "map-popup-title", project.title),
    createElement(
      "div",
      "map-popup-meta",
      createElement("strong", "", project.location),
      createElement("p", "", project.role),
      createElement("p", "", project.description),
    ),
  );

export default function ProjectMap({ locations, selectedIndex }: ProjectMapProps) {
  const isPreview = selectedIndex !== undefined;
  const containerRef = useRef<HTMLDivElement>(null);
  /** Urutannya sama dengan `locations`. */
  const markersRef = useRef<Leaflet.Marker[]>([]);
  const [view, setView] = useState<{ L: typeof Leaflet; map: Leaflet.Map } | null>(null);
  const [hidden, setHidden] = useState<ReadonlySet<LocationCategory>>(new Set());
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const listEndRef = useRef<HTMLSpanElement>(null);
  const [hasMore, setHasMore] = useState(false);

  const fitLocations = useEffectEvent((L: typeof Leaflet, map: Leaflet.Map) => {
    if (!locations.length) {
      map.setView(INDONESIA, 4);
      return;
    }
    map.fitBounds(L.latLngBounds(locations.map((project) => project.coordinates)), {
      padding: [70, 70],
      maxZoom: 5.2,
      animate: false,
    });
  });

  // Leaflet and its tiles are only downloaded once the map is about to scroll into view.
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let cancelled = false;
    let map: Leaflet.Map | undefined;

    const createMap = async () => {
      const { default: L } = await import("leaflet");
      if (cancelled) return;

      map = L.map(container, {
        minZoom: 3,
        maxZoom: 14,
        zoomSnap: 0.1,
        zoomControl: false,
        // Di admin, keterangan dibuat ulang di setiap ketikan dan tidak boleh berkedip.
        fadeAnimation: !isPreview,
      });
      fitLocations(L, map);
      L.tileLayer(BASEMAPS.street.url, { attribution: BASEMAPS.street.attribution, maxZoom: BASEMAPS.street.maxZoom }).addTo(map);
      L.control.zoom({ position: "topright" }).addTo(map);
      setView({ L, map });
    };

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        observer.disconnect();
        void createMap();
      },
      { rootMargin: "400px" },
    );
    observer.observe(container);

    return () => {
      cancelled = true;
      observer.disconnect();
      map?.remove();
      // Next keeps the page state after navigating away, so a removed map must not be reused.
      setView(null);
    };
  }, [isPreview]);

  useEffect(() => {
    if (!view) return;
    const markers = locations.map((project, index) => {
      const dot = createElement("span", "map-marker");
      dot.style.backgroundColor = categoryColors[project.category];

      return view.L.marker(project.coordinates, {
        icon: view.L.divIcon({ className: "map-marker-icon", html: dot, iconSize: [17, 17] }),
        title: project.title,
      })
        .bindPopup(createPopupContent(project), { offset: [0, -6], maxWidth: 320, closeOnClick: false })
        .on("popupopen", () => setActiveIndex(index))
        .on("popupclose", () => setActiveIndex(null));
    });
    markersRef.current = markers;
    return () => markers.forEach((marker) => marker.remove());
  }, [view, locations]);

  useEffect(() => {
    if (!view) return;
    markersRef.current.forEach((marker, index) => {
      if (hidden.has(locations[index].category)) marker.remove();
      else marker.addTo(view.map);
    });
  }, [view, hidden, locations]);

  useEffect(() => {
    if (!view || selectedIndex === undefined) return;
    view.map.closePopup();
    markersRef.current[selectedIndex]?.openPopup();
  }, [view, locations, selectedIndex]);

  useEffect(() => {
    if (!listEndRef.current) return;
    const observer = new IntersectionObserver(([entry]) => setHasMore(!entry.isIntersecting), {
      root: listRef.current,
      rootMargin: "0px 0px 8px",
    });
    observer.observe(listEndRef.current);
    return () => observer.disconnect();
  }, []);

  // scrollIntoView juga menggulir halaman, jadi daftarnya digulir sendiri.
  useEffect(() => {
    const list = listRef.current;
    const active = list?.querySelector<HTMLElement>(".active");
    if (list && active) list.scrollTop = active.offsetTop - (list.clientHeight - active.offsetHeight) / 2;
  }, [activeIndex]);

  const toggleCategory = (category: LocationCategory) => {
    const next = new Set(hidden);
    if (!next.delete(category)) next.add(category);
    setHidden(next);
  };

  const showProject = (index: number) => {
    if (!view) return;
    const marker = markersRef.current[index];
    view.map.flyTo(locations[index].coordinates, 8, { duration: 1.2 });
    marker.openPopup();
    // Updating the popup after the flight brings a cut-off one back into view. Its own auto-pan fires "moveend" too early.
    view.map.once("zoomend", () => marker.getPopup()?.update());
  };

  const visibleCount = locations.filter((project) => !hidden.has(project.category)).length;
  const scrollable = visibleCount > LIST_LIMIT;

  return (
    <div className="map-layout">
      <div className="map-panel">
        <div
          ref={containerRef}
          id="project-map-canvas"
          role="application"
          aria-label="Interactive map showing selected project locations"
        />
      </div>

      <aside className="map-sidebar">
        <div className="map-sidebar-head">
          <span>PROJECT FILTERS</span>
          <span>{visibleCount} LOCATIONS</span>
        </div>

        {CATEGORIES.map((category) => (
          <label className="map-filter" key={category}>
            <input type="checkbox" checked={!hidden.has(category)} onChange={() => toggleCategory(category)} />
            <span className={`legend-dot ${category}`} />
            {LOCATION_CATEGORIES[category]}
          </label>
        ))}

        <div className="map-divider" />

        <p className="map-sidebar-title">SELECTED PROJECTS</p>

        <div ref={listRef} className={`project-map-list ${scrollable ? "scrollable" : ""} ${hasMore ? "has-more" : ""}`}>
          {locations.map(
            (project, index) =>
              !hidden.has(project.category) && (
                <button
                  key={index}
                  type="button"
                  className={`map-project-button ${activeIndex === index ? "active" : ""}`}
                  onClick={() => showProject(index)}
                >
                  <span className={`legend-dot ${project.category}`} />
                  <span>
                    <strong>{project.title}</strong>
                    <small>{project.location}</small>
                  </span>
                </button>
              ),
          )}
          <span ref={listEndRef} className="project-map-end" />
        </div>
        {scrollable && (
          <p className={`project-map-more ${hasMore ? "" : "at-end"}`} aria-hidden="true">
            Scroll for more ↓
          </p>
        )}

        <p className="map-disclaimer">
          Locations are indicative project-area coordinates for portfolio presentation and may not represent an exact
          facility boundary.
        </p>
      </aside>
    </div>
  );
}
