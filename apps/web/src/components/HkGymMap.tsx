'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { type Locale } from '@hkbarbell/i18n';
import {
  Crosshair,
  ExternalLink,
  Minus,
  Moon,
  Navigation,
  Plus,
  RotateCcw,
  ShieldCheck,
  Star,
  Sun,
  X,
} from 'lucide-react';
import { CHAIN_LABELS, type HkGym } from '@/data/hkData';
import { formatDistanceWalk, haversineKm } from '@/data/hkMtrGeo';

export interface GymMapPoint {
  gym: HkGym;
  lat: number;
  lng: number;
  ratingAvg: number;
  ratingCount: number;
  distanceKm: number | null;
}

export interface MapAnchor {
  lat: number;
  lng: number;
  labelZh: string;
  labelEn: string;
  kind: 'gps' | 'mtr';
}

interface Props {
  locale: Locale;
  points: GymMapPoint[];
  anchor: MapAnchor | null;
  onSelectGym: (gymId: string) => void;
  onRequestGps: () => void;
  gpsLoading?: boolean;
}

const TILE_SIZE = 256;
const HK_DEFAULT_CENTER = { lat: 22.3193, lng: 114.1694 };
const HK_DEFAULT_ZOOM = 12;
const MIN_ZOOM = 11;
const MAX_ZOOM = 16;

function latLngToWorld(lat: number, lng: number, zoom: number): { x: number; y: number } {
  const scale = TILE_SIZE * Math.pow(2, zoom);
  const x = ((lng + 180) / 360) * scale;
  const sinLat = Math.sin((lat * Math.PI) / 180);
  const clamped = Math.min(Math.max(sinLat, -0.9999), 0.9999);
  const y = (0.5 - Math.log((1 + clamped) / (1 - clamped)) / (4 * Math.PI)) * scale;
  return { x, y };
}

function worldToLatLng(x: number, y: number, zoom: number): { lat: number; lng: number } {
  const scale = TILE_SIZE * Math.pow(2, zoom);
  const lng = (x / scale) * 360 - 180;
  const n = Math.PI - (2 * Math.PI * y) / scale;
  const lat = (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
  return { lat, lng };
}

export default function HkGymMap({
  locale,
  points,
  anchor,
  onSelectGym,
  onRequestGps,
  gpsLoading,
}: Props) {
  const isZh = locale === 'zh-HK';
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState({ width: 640, height: 460 });
  const [center, setCenter] = useState(HK_DEFAULT_CENTER);
  const [zoom, setZoom] = useState(HK_DEFAULT_ZOOM);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [darkMap, setDarkMap] = useState(true);

  // Dragging refs
  const dragRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    startCenterWorld: { x: number; y: number };
    moved: boolean;
  }>({
    active: false,
    startX: 0,
    startY: 0,
    startCenterWorld: { x: 0, y: 0 },
    moved: false,
  });

  // Track container dimensions
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setSize({ width: rect.width, height: rect.height });
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Recenter smoothly when anchor (GPS or MTR station) changes
  useEffect(() => {
    if (anchor) {
      setCenter({ lat: anchor.lat, lng: anchor.lng });
      setZoom(14);
    }
  }, [anchor?.lat, anchor?.lng, anchor?.kind]);

  const centerWorld = useMemo(() => latLngToWorld(center.lat, center.lng, zoom), [center.lat, center.lng, zoom]);

  // Visible official Hong Kong Lands Department (地政總署) keyless XYZ basemap + bilingual label overlay
  const tiles = useMemo(() => {
    const halfW = size.width / 2;
    const halfH = size.height / 2;
    const minTileX = Math.floor((centerWorld.x - halfW) / TILE_SIZE);
    const maxTileX = Math.floor((centerWorld.x + halfW) / TILE_SIZE);
    const minTileY = Math.floor((centerWorld.y - halfH) / TILE_SIZE);
    const maxTileY = Math.floor((centerWorld.y + halfH) / TILE_SIZE);
    const maxIdx = Math.pow(2, zoom);
    const langCode = isZh ? 'tc' : 'en';

    const out: Array<{
      key: string;
      baseUrl: string;
      labelUrl: string;
      fallbackUrl: string;
      left: number;
      top: number;
    }> = [];
    for (let tx = minTileX; tx <= maxTileX; tx++) {
      for (let ty = minTileY; ty <= maxTileY; ty++) {
        if (ty < 0 || ty >= maxIdx) continue;
        const wrappedX = ((tx % maxIdx) + maxIdx) % maxIdx;
        out.push({
          key: `${zoom}-${tx}-${ty}`,
          baseUrl: `https://mapapi.hkmapservice.gov.hk/gs/api/v1.0.0/xyz/basemap/WGS84/${zoom}/${wrappedX}/${ty}.png`,
          labelUrl: `https://mapapi.hkmapservice.gov.hk/gs/api/v1.0.0/xyz/label/hk/${langCode}/WGS84/${zoom}/${wrappedX}/${ty}.png`,
          fallbackUrl: `https://tile.openstreetmap.org/${zoom}/${wrappedX}/${ty}.png`,
          left: tx * TILE_SIZE - centerWorld.x + halfW,
          top: ty * TILE_SIZE - centerWorld.y + halfH,
        });
      }
    }
    return out;
  }, [centerWorld.x, centerWorld.y, size.width, size.height, zoom, isZh]);

  // Project visible gym pins
  const projectedPins = useMemo(() => {
    const halfW = size.width / 2;
    const halfH = size.height / 2;
    const pad = 28;
    const visible: Array<GymMapPoint & { px: number; py: number }> = [];
    for (const p of points) {
      const w = latLngToWorld(p.lat, p.lng, zoom);
      const px = w.x - centerWorld.x + halfW;
      const py = w.y - centerWorld.y + halfH;
      if (px >= -pad && px <= size.width + pad && py >= -pad && py <= size.height + pad) {
        visible.push({ ...p, px, py });
      }
    }
    // Render rated & selected pins on top
    return visible.sort((a, b) => {
      if (a.gym.id === selectedId) return 1;
      if (b.gym.id === selectedId) return -1;
      return a.ratingCount - b.ratingCount;
    });
  }, [points, zoom, centerWorld.x, centerWorld.y, size.width, size.height, selectedId]);

  const anchorScreen = useMemo(() => {
    if (!anchor) return null;
    const w = latLngToWorld(anchor.lat, anchor.lng, zoom);
    return {
      px: w.x - centerWorld.x + size.width / 2,
      py: w.y - centerWorld.y + size.height / 2,
    };
  }, [anchor, zoom, centerWorld.x, centerWorld.y, size.width, size.height]);

  const selectedPoint = useMemo(
    () => (selectedId ? points.find((p) => p.gym.id === selectedId) || null : null),
    [points, selectedId],
  );

  // Pointer drag handlers
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button, a')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      startCenterWorld: { ...centerWorld },
      moved: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) dragRef.current.moved = true;
    const nextWorldX = dragRef.current.startCenterWorld.x - dx;
    const nextWorldY = dragRef.current.startCenterWorld.y - dy;
    const nextLatLng = worldToLatLng(nextWorldX, nextWorldY, zoom);
    // Clamp gently around Hong Kong bounds
    const clampedLat = Math.min(22.58, Math.max(22.14, nextLatLng.lat));
    const clampedLng = Math.min(114.45, Math.max(113.82, nextLatLng.lng));
    setCenter({ lat: clampedLat, lng: clampedLng });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragRef.current.active) {
      dragRef.current.active = false;
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (Math.abs(e.deltaY) < 8) return;
    setZoom((z) => {
      const next = e.deltaY < 0 ? z + 1 : z - 1;
      return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, next));
    });
  };

  const pinColorClasses = (p: GymMapPoint) => {
    if (p.ratingCount > 0 && p.ratingAvg >= 4.0) {
      return 'bg-emerald-500 border-emerald-200 text-black';
    }
    if (p.ratingCount > 0) {
      return 'bg-amber-400 border-amber-100 text-black';
    }
    return 'bg-[#4b5563] border-white/60 text-white';
  };

  return (
    <div className="surface-card overflow-hidden rounded-xl border border-white/12">
      {/* Map Viewport */}
      <div
        ref={containerRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onWheel={handleWheel}
        className="relative h-[430px] w-full cursor-grab select-none overflow-hidden bg-[#0b0e13] touch-none active:cursor-grabbing sm:h-[500px]"
      >
        {/* Official HK LandsD Basemap + Bilingual Label Overlay (Zero API Key) */}
        <div
          className="pointer-events-none absolute inset-0"
          style={
            darkMap
              ? { filter: 'invert(90%) hue-rotate(180deg) brightness(92%) contrast(94%) saturate(85%)' }
              : undefined
          }
        >
          {tiles.map((tile) => (
            <React.Fragment key={tile.key}>
              <img
                src={tile.baseUrl}
                alt=""
                draggable={false}
                onError={(e) => {
                  const img = e.currentTarget;
                  if (img.dataset.fallbackApplied) return;
                  img.dataset.fallbackApplied = '1';
                  img.src = tile.fallbackUrl;
                }}
                style={{
                  position: 'absolute',
                  left: `${tile.left}px`,
                  top: `${tile.top}px`,
                  width: `${TILE_SIZE}px`,
                  height: `${TILE_SIZE}px`,
                }}
              />
              <img
                src={tile.labelUrl}
                alt=""
                draggable={false}
                onError={(e) => {
                  e.currentTarget.style.display = 'none';
                }}
                style={{
                  position: 'absolute',
                  left: `${tile.left}px`,
                  top: `${tile.top}px`,
                  width: `${TILE_SIZE}px`,
                  height: `${TILE_SIZE}px`,
                }}
              />
            </React.Fragment>
          ))}
        </div>

        {/* Anchor Marker (User GPS or Selected MTR Station) */}
        {anchor && anchorScreen && (
          <div
            style={{ left: `${anchorScreen.px}px`, top: `${anchorScreen.py}px` }}
            className="pointer-events-none absolute z-20 -translate-x-1/2 -translate-y-1/2"
          >
            <span className="absolute -inset-4 animate-ping rounded-full bg-sky-500/30" />
            <span className="relative flex h-4 w-4 items-center justify-center rounded-full border-2 border-white bg-sky-500 shadow-[0_0_12px_rgba(56,189,248,0.9)]" />
            <span className="absolute left-1/2 top-5 -translate-x-1/2 whitespace-nowrap rounded-md border border-sky-400/50 bg-[#0d131c]/95 px-2 py-0.5 text-[10px] font-bold text-sky-200 shadow">
              {anchor.kind === 'mtr' ? '🚇 ' : '📍 '}
              {isZh ? anchor.labelZh : anchor.labelEn}
            </span>
          </div>
        )}

        {/* Gym Pins */}
        {projectedPins.map((p) => {
          const isSelected = p.gym.id === selectedId;
          return (
            <button
              key={p.gym.id}
              type="button"
              onClick={() => {
                setSelectedId(p.gym.id);
                setCenter({ lat: p.lat, lng: p.lng });
              }}
              style={{ left: `${p.px}px`, top: `${p.py}px` }}
              title={`${p.gym.nameZh}${p.ratingCount > 0 ? ` (${p.ratingAvg.toFixed(1)}★)` : ''}`}
              className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full border transition-transform ${pinColorClasses(p)} ${
                isSelected
                  ? 'z-30 h-7 min-w-[28px] scale-115 px-1.5 ring-4 ring-red-500/60 shadow-[0_0_16px_rgba(239,68,68,0.85)]'
                  : p.ratingCount > 0
                    ? 'z-10 h-6 min-w-[24px] px-1 hover:scale-125 shadow-md'
                    : 'z-10 h-3.5 w-3.5 hover:scale-150 shadow'
              } flex items-center justify-center text-[10px] font-extrabold`}
            >
              {p.ratingCount > 0 ? (
                <span className="font-mono-num leading-none">{p.ratingAvg.toFixed(1)}</span>
              ) : isSelected ? (
                <span className="h-1.5 w-1.5 rounded-full bg-white" />
              ) : null}
            </button>
          );
        })}

        {/* Top-Left Pin Legend */}
        <div className="pointer-events-none absolute left-3 top-3 z-20 flex flex-wrap items-center gap-2 rounded-lg border border-white/10 bg-[#0d0f12]/88 px-2.5 py-1.5 text-[10px] font-semibold text-[#c7cfdc] backdrop-blur-md">
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
            {isZh ? '4.0★+ 神場' : '4.0★+ Top'}
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
            {isZh ? '已評分' : 'Rated'}
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-[#4b5563] border border-white/50" />
            {isZh ? '未評分' : 'Unrated'}
          </span>
          <span className="font-mono-num text-[#9aa3b2]">
            ({projectedPins.length}/{points.length})
          </span>
        </div>

        {/* Top-Right Map Controls */}
        <div className="absolute right-3 top-3 z-20 flex flex-col gap-1.5">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(MAX_ZOOM, z + 1))}
            aria-label="Zoom in"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-[#12161e]/92 text-white shadow hover:bg-[#1d2330]"
          >
            <Plus className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(MIN_ZOOM, z - 1))}
            aria-label="Zoom out"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-[#12161e]/92 text-white shadow hover:bg-[#1d2330]"
          >
            <Minus className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onRequestGps}
            disabled={gpsLoading}
            title={isZh ? 'GPS 定位到我的位置' : 'Locate Me (GPS)'}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-sky-500/40 bg-sky-500/20 text-sky-300 shadow hover:bg-sky-500/30 disabled:opacity-50"
          >
            <Crosshair className={`h-4 w-4 ${gpsLoading ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={() => setDarkMap((v) => !v)}
            title={isZh ? (darkMap ? '切換日間原色地圖' : '切換深色地圖') : darkMap ? 'Light Map' : 'Dark Map'}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-[#12161e]/92 text-amber-300 shadow hover:bg-[#1d2330]"
          >
            {darkMap ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => {
              setCenter(anchor ? { lat: anchor.lat, lng: anchor.lng } : HK_DEFAULT_CENTER);
              setZoom(anchor ? 14 : HK_DEFAULT_ZOOM);
            }}
            title={isZh ? '重置地圖視角' : 'Reset map view'}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-[#12161e]/92 text-[#9aa3b2] shadow hover:text-white"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Attribution (Required by HK Lands Department Open Data Terms) */}
        <div className="pointer-events-none absolute bottom-1.5 right-2 z-10 rounded bg-black/65 px-2 py-0.5 text-[9px] text-[#c7cfdc]">
          Map from Lands Department · 香港地政總署
        </div>

        {/* Floating Selected Gym Preview Card */}
        {selectedPoint && (
          <div className="absolute bottom-3 left-3 right-3 z-30 mx-auto max-w-md rounded-xl border border-white/15 bg-[#12161e]/96 p-3.5 shadow-2xl backdrop-blur-md">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="mb-1 flex flex-wrap items-center gap-1.5">
                  <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-bold text-white">
                    {isZh
                      ? CHAIN_LABELS[selectedPoint.gym.chain].zh
                      : CHAIN_LABELS[selectedPoint.gym.chain].en}
                  </span>
                  {selectedPoint.gym.verified && (
                    <span className="inline-flex items-center gap-0.5 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-400">
                      <ShieldCheck className="h-3 w-3" />
                      {isZh ? '已認證' : 'Verified'}
                    </span>
                  )}
                  {(selectedPoint.distanceKm != null || anchor) && (
                    <span className="inline-flex items-center gap-0.5 rounded bg-sky-500/20 px-1.5 py-0.5 text-[10px] font-bold text-sky-300">
                      <Navigation className="h-2.5 w-2.5" />
                      {formatDistanceWalk(
                        selectedPoint.distanceKm ??
                          haversineKm(anchor!.lat, anchor!.lng, selectedPoint.lat, selectedPoint.lng),
                        isZh,
                      )}
                    </span>
                  )}
                </div>
                <div className="truncate text-sm font-bold text-white">
                  {isZh ? selectedPoint.gym.nameZh : selectedPoint.gym.nameEn}
                </div>
                <div className="truncate text-[11px] text-[#9aa3b2]">
                  {isZh ? selectedPoint.gym.mtrZh : selectedPoint.gym.mtrEn}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                className="rounded p-1 text-[#9aa3b2] hover:text-white"
                aria-label="Close preview"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-white/10 pt-2.5">
              <div className="flex items-center gap-1 text-xs">
                <Star className="h-3.5 w-3.5 fill-yellow-400 text-yellow-400" />
                {selectedPoint.ratingCount > 0 ? (
                  <span className="font-mono-num font-bold text-yellow-400">
                    {selectedPoint.ratingAvg.toFixed(1)}{' '}
                    <span className="font-normal text-[#9aa3b2]">({selectedPoint.ratingCount})</span>
                  </span>
                ) : (
                  <span className="text-[#9aa3b2]">{isZh ? '尚未評分' : 'No ratings'}</span>
                )}
              </div>
              <div className="flex items-center gap-1.5">
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${selectedPoint.gym.mapsQuery}`}
                  target="_blank"
                  rel="noreferrer"
                  className="btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold"
                >
                  <ExternalLink className="h-3 w-3" />
                  {isZh ? '導航' : 'Maps'}
                </a>
                <button
                  type="button"
                  onClick={() => onSelectGym(selectedPoint.gym.id)}
                  className="btn-primary rounded-lg px-3 py-1.5 text-[11px] font-bold"
                >
                  {isZh ? '評分 / 詳情' : 'Details & Rate'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Hint Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/8 bg-[#11141a] px-3.5 py-2 text-[11px] text-[#9aa3b2]">
        <span>
          {isZh
            ? '👆 拖曳瀏覽全港場地 · 點擊圓點睇評分、步行時間與導航'
            : '👆 Drag to pan across HK · Tap any pin for ratings, walk time & Maps'}
        </span>
        {!selectedPoint && points.length > 0 && (
          <span className="text-[#6b7485]">
            {isZh ? `已顯示 ${points.length} 間符合條件場地` : `${points.length} matching gyms`}
          </span>
        )}
      </div>
    </div>
  );
}
