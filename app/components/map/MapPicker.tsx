"use client";

import { useEffect, useRef, useState } from "react";
import type { Map as OlMap } from "@neshan-maps-platform/ol";
import { transform } from "@neshan-maps-platform/ol/proj";
import Feature from "@neshan-maps-platform/ol/Feature";
import Point from "@neshan-maps-platform/ol/geom/Point";
import VectorLayer from "@neshan-maps-platform/ol/layer/Vector";
import VectorSource from "@neshan-maps-platform/ol/source/Vector";
import Style from "@neshan-maps-platform/ol/style/Style";
import CircleStyle from "@neshan-maps-platform/ol/style/Circle";
import Fill from "@neshan-maps-platform/ol/style/Fill";
import Stroke from "@neshan-maps-platform/ol/style/Stroke";
import { LocateFixed, Loader2 } from "lucide-react";
import NeshanMap, {
  type NeshanMapRef,
} from "@neshan-maps-platform/react-openlayers";
import "@neshan-maps-platform/react-openlayers/dist/style.css";
import { mapApikey } from "@/app/utils/config";

export interface LatLng {
  latitude: number;
  longitude: number;
}

type Props = {
  value?: LatLng | null;
  onChange: (coords: LatLng) => void;
  height?: number;
  disabled?: boolean; // ← اضافه شد
};

export function MapPicker({
  value,
  onChange,
  height = 400,
  disabled = false,
}: Props) {
  const mapRef = useRef<NeshanMapRef | null>(null);
  const mapInstanceRef = useRef<OlMap | null>(null);
  const vectorSourceRef = useRef<VectorSource | null>(null);
  const markerFeatureRef = useRef<Feature<Point> | null>(null);
  const disabledRef = useRef(disabled); // برای استفاده در onInit

  useEffect(() => {
    disabledRef.current = disabled;
  }, [disabled]);

  const [locating, setLocating] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);

  const createMarkerStyle = () =>
    new Style({
      image: new CircleStyle({
        radius: 8,
        fill: new Fill({ color: disabled ? "#94a3b8" : "#43b07c" }),
        stroke: new Stroke({ color: "#ffffff", width: 3 }),
      }),
    });

  const setMarkerAt = (coord: [number, number]) => {
    const vectorSource = vectorSourceRef.current;
    if (!vectorSource) return;

    if (markerFeatureRef.current) {
      markerFeatureRef.current.getGeometry()?.setCoordinates(coord);
      markerFeatureRef.current.setStyle(createMarkerStyle());
    } else {
      const feature = new Feature({ geometry: new Point(coord) });
      feature.setStyle(createMarkerStyle());
      vectorSource.addFeature(feature);
      markerFeatureRef.current = feature;
    }
  };

  const onInit = (map: OlMap) => {
    mapInstanceRef.current = map;

    const vectorSource = new VectorSource();
    vectorSourceRef.current = vectorSource;

    const vectorLayer = new VectorLayer({
      source: vectorSource,
      zIndex: 1000,
    });
    map.addLayer(vectorLayer);

    // کلیک روی نقشه → فقط اگر غیرفعال نباشد
    map.on("singleclick", (evt) => {
      if (disabledRef.current) return; // ← جلوگیری از تغییر

      setMarkerAt(evt.coordinate as [number, number]);

      const [longitude, latitude] = transform(
        evt.coordinate,
        map.getView().getProjection(),
        "EPSG:4326",
      ) as [number, number];

      onChange({
        latitude: Number(latitude.toFixed(6)),
        longitude: Number(longitude.toFixed(6)),
      });
    });

    if (value) {
      const [x, y] = transform(
        [value.longitude, value.latitude],
        "EPSG:4326",
        map.getView().getProjection(),
      ) as [number, number];
      setMarkerAt([x, y]);
    }
  };

  useEffect(() => {
    const map = mapInstanceRef.current;
    const vectorSource = vectorSourceRef.current;
    if (!map || !vectorSource) return;

    if (markerFeatureRef.current) {
      vectorSource.removeFeature(markerFeatureRef.current);
      markerFeatureRef.current = null;
    }

    if (!value) return;

    const [x, y] = transform(
      [value.longitude, value.latitude],
      "EPSG:4326",
      map.getView().getProjection(),
    ) as [number, number];

    setMarkerAt([x, y]);
    map.getView().animate({ center: [x, y], duration: 300 });
  }, [value]);

  // اگر disabled تغییر کرد، استایل مارکر را به‌روزرسانی کن
  useEffect(() => {
    if (markerFeatureRef.current) {
      markerFeatureRef.current.setStyle(createMarkerStyle());
    }
  }, [disabled]);

  const handleLocateMe = () => {
    if (disabled) return;
    setGeoError(null);

    if (!("geolocation" in navigator)) {
      setGeoError("مرورگر شما از موقعیت‌یابی پشتیبانی نمی‌کند");
      return;
    }

    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        const { latitude, longitude } = pos.coords;

        const map = mapInstanceRef.current;
        if (map) {
          const [x, y] = transform(
            [longitude, latitude],
            "EPSG:4326",
            map.getView().getProjection(),
          ) as [number, number];
          setMarkerAt([x, y]);
          map.getView().animate({
            center: [x, y],
            zoom: Math.max(map.getView().getZoom() ?? 14, 16),
            duration: 500,
          });
        }

        onChange({
          latitude: Number(latitude.toFixed(6)),
          longitude: Number(longitude.toFixed(6)),
        });
      },
      (err) => {
        setLocating(false);
        switch (err.code) {
          case err.PERMISSION_DENIED:
            setGeoError("دسترسی به موقعیت رد شد. لطفاً از تنظیمات مرورگر اجازه دهید.");
            break;
          case err.POSITION_UNAVAILABLE:
            setGeoError("موقعیت فعلی در دسترس نیست.");
            break;
          case err.TIMEOUT:
            setGeoError("زمان دریافت موقعیت به پایان رسید.");
            break;
          default:
            setGeoError("خطا در دریافت موقعیت.");
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 },
    );
  };

  if (!mapApikey) return null;

  return (
    <div className="space-y-2">
      <div
        className={`relative w-full rounded-lg overflow-hidden border border-ink-200 ${
          disabled ? "opacity-75 pointer-events-none" : ""
        }`}
        style={{ height }}
      >
        <NeshanMap
          ref={mapRef}
          mapKey={mapApikey}
          center={
            value
              ? { latitude: value.latitude, longitude: value.longitude }
              : { latitude: 35.6892, longitude: 51.389 }
          }
          zoom={14}
          style={{ width: "100%", height: "100%" }}
          onInit={onInit}
        />

        {/* دکمه‌ی موقعیت فعلی من — فقط اگر غیرفعال نباشد */}
        {!disabled && (
          <button
            type="button"
            onClick={handleLocateMe}
            disabled={locating}
            className="absolute top-3 right-3 z-10 inline-flex items-center gap-1.5 rounded-md bg-surface/95 backdrop-blur px-3 py-2 text-xs font-bold text-ink-900 border border-ink-200 shadow-sm hover:bg-surface transition-colors disabled:opacity-60"
            title="موقعیت فعلی من"
          >
            {locating ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <LocateFixed className="size-4 text-brand-600" />
            )}
            {locating ? "در حال یافتن..." : "موقعیت من"}
          </button>
        )}

        {/* نشانگر قفل در حالت غیرفعال */}
        {disabled && (
          <div className="absolute inset-0 z-10 flex items-center justify-center bg-ink-900/10 pointer-events-none">
            <span className="rounded-md bg-surface/90 backdrop-blur px-3 py-1.5 text-xs font-bold text-ink-700 border border-ink-200 shadow-sm">
              موقعیت ساختمان قفل شده است
            </span>
          </div>
        )}
      </div>

      {geoError && <p className="text-xs text-red-600">{geoError}</p>}
    </div>
  );
}