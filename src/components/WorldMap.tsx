import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { geoGraticule10, geoNaturalEarth1, geoPath } from 'd3-geo';
import { select } from 'd3-selection';
import 'd3-transition';
import { zoom, zoomIdentity, type ZoomBehavior } from 'd3-zoom';
import { feature } from 'topojson-client';
import type { Feature, FeatureCollection, Geometry } from 'geojson';
import worldTopology from 'world-atlas/countries-50m.json';
import { Plus, Minus, LocateFixed, RotateCcw } from 'lucide-react';
import type { MasteryStage, Place, QuizContinent } from '../types';
import { PLACE_BY_ISO_NUMERIC, PLACE_BY_TOPO_NAME, PLACES } from '../data/places';
import { MASTERY_STAGE_META } from '../lib/fsrsEngine';

const MAP_WIDTH = 1200;
const MAP_HEIGHT = 600;

interface MapFeatureItem {
  key: string;
  d: string;
  place: Place | null;
  topoName: string;
}

interface MarkerItem {
  place: Place;
  x: number;
  y: number;
}

export interface WorldMapProps {
  mode: 'quiz-read' | 'quiz-name' | 'mastery';
  /** Currently tapped/selected place ID (yellow highlight in Read & Tap) */
  selectedId?: string | null;
  /** Place ID to highlight as the mystery target in Name It mode */
  promptTargetId?: string | null;
  /** Place ID to highlight in green (correct answer / actual target after feedback) */
  correctId?: string | null;
  /** Place ID to highlight in red (wrong tapped answer) */
  wrongId?: string | null;
  /** Mastery stage per place ID for mastery map mode */
  masteryMap?: Record<string, MasteryStage>;
  /** Filter mastery map to highlight only one stage (optional) */
  highlightStage?: MasteryStage | null;
  /** Show clickable dot markers for microstates & small territories */
  showMicrostateDots?: boolean;
  /** Disable clicking countries (e.g. during feedback or Name It) */
  interactive?: boolean;
  /** Auto-focus camera on this place ID when it changes */
  focusPlaceId?: string | null;
  /** Increment to force re-focus even if same place ID */
  focusTrigger?: number;
  /** Whether auto-focus should use a wider regional zoom (good for Name It so neighbors stay visible) */
  regionalFocus?: boolean;
  /** Reset camera to full world view when this counter increments */
  resetTrigger?: number;
  /** Continent to subtly spotlight in continent drill mode */
  activeContinent?: QuizContinent | null;
  /** Increment to smoothly frame activeContinent */
  continentFocusTrigger?: number;
  /** Show subtle hover tooltips (always true in mastery mode; false in quiz before answer!) */
  showHoverTooltip?: boolean;
  /** Callback when a place polygon or dot marker is tapped/clicked */
  onPlaceClick?: (place: Place) => void;
  /** Callback when a place is hovered (for mastery dashboard preview) */
  onPlaceHover?: (place: Place | null) => void;
  /** Optional override for positioning zoom controls on mobile when bottom panels are visible */
  controlsAtTopRight?: boolean;
  className?: string;
}

interface PrecomputedMapData {
  features: MapFeatureItem[];
  markers: MarkerItem[];
  graticulePath: string;
  projectionCoords: Record<string, [number, number]>;
  boundsByPlaceId: Record<string, [[number, number], [number, number]]>;
  placeIdsWithPolygon: Set<string>;
  projectLonLat: (coords: [number, number]) => [number, number] | null;
}

let cachedMapData: PrecomputedMapData | null = null;

function getMapData(): PrecomputedMapData {
  if (cachedMapData) return cachedMapData;

  const fc = feature(
    worldTopology as unknown as Parameters<typeof feature>[0],
    worldTopology.objects.countries as unknown as Parameters<typeof feature>[1]
  ) as unknown as FeatureCollection<Geometry, { name: string }>;

  // Exclude Antarctica (010) to give maximum clarity to all 247 inhabited places
  const nonAntarcticaFeatures = fc.features.filter((f) => String(f.id ?? '') !== '010');
  const fitCollection: FeatureCollection<Geometry> = {
    type: 'FeatureCollection',
    features: nonAntarcticaFeatures,
  };

  const projection = geoNaturalEarth1().fitExtent(
    [
      [14, 14],
      [MAP_WIDTH - 14, MAP_HEIGHT - 14],
    ],
    fitCollection
  );

  const pathGenerator = geoPath(projection);
  const graticulePath = pathGenerator(geoGraticule10()) ?? '';

  const features: MapFeatureItem[] = [];
  const boundsByPlaceId: Record<string, [[number, number], [number, number]]> = {};
  const placeIdsWithPolygon = new Set<string>();

  nonAntarcticaFeatures.forEach((f: Feature<Geometry, { name: string }>, idx: number) => {
    const idStr = f.id !== undefined ? String(f.id) : '';
    const topoName = f.properties?.name ?? '';

    const place =
      (idStr && PLACE_BY_ISO_NUMERIC[idStr]) ||
      (topoName && PLACE_BY_TOPO_NAME[topoName.toLowerCase()]) ||
      null;

    const d = pathGenerator(f) ?? '';
    if (!d) return;

    features.push({
      key: `${idStr || topoName || 'f'}-${idx}`,
      d,
      place,
      topoName,
    });

    if (place) {
      placeIdsWithPolygon.add(place.id);
      // Use the main polygon bounds (ignore tiny Ashmore & Cartier duplicate for Australia)
      if (!boundsByPlaceId[place.id] || (place.id === 'AU' && topoName === 'Australia')) {
        const b = pathGenerator.bounds(f);
        if (Number.isFinite(b[0][0]) && Number.isFinite(b[1][0])) {
          boundsByPlaceId[place.id] = b;
        }
      }
    }
  });

  const projectionCoords: Record<string, [number, number]> = {};
  const markers: MarkerItem[] = [];

  for (const place of PLACES) {
    const projected = projection(place.coords);
    if (!projected) continue;
    projectionCoords[place.id] = projected;

    // Always create a clickable dot marker for microstates OR places without their own TopoJSON polygon
    if (place.isMicrostate || !placeIdsWithPolygon.has(place.id)) {
      markers.push({
        place,
        x: projected[0],
        y: projected[1],
      });
    }
  }

  cachedMapData = {
    features,
    markers,
    graticulePath,
    projectionCoords,
    boundsByPlaceId,
    placeIdsWithPolygon,
    projectLonLat: (coords) => projection(coords),
  };

  return cachedMapData;
}

const CONTINENT_CAMERA: Record<QuizContinent, { center: [number, number]; scale: number }> = {
  Africa: { center: [19, 2], scale: 2.2 },
  Asia: { center: [92, 34], scale: 1.8 },
  Europe: { center: [15, 53], scale: 3.4 },
  'North America': { center: [-92, 38], scale: 1.85 },
  'South America': { center: [-60, -21], scale: 2.2 },
  Oceania: { center: [156, -18], scale: 2.0 },
};

export const WorldMap: React.FC<WorldMapProps> = ({
  mode,
  selectedId = null,
  promptTargetId = null,
  correctId = null,
  wrongId = null,
  masteryMap,
  highlightStage = null,
  showMicrostateDots = true,
  interactive = true,
  focusPlaceId = null,
  focusTrigger = 0,
  regionalFocus = false,
  resetTrigger = 0,
  activeContinent = null,
  continentFocusTrigger = 0,
  showHoverTooltip = false,
  onPlaceClick,
  onPlaceHover,
  controlsAtTopRight = false,
  className = '',
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const gRef = useRef<SVGGElement | null>(null);
  const zoomBehaviorRef = useRef<ZoomBehavior<SVGSVGElement, unknown> | null>(null);
  const [zoomK, setZoomK] = useState(1);
  const [hoveredPlace, setHoveredPlace] = useState<Place | null>(null);
  const [tooltipPos, setTooltipPos] = useState<{ x: number; y: number } | null>(null);

  const mapData = useMemo(() => getMapData(), []);

  // Initialize d3-zoom once
  useEffect(() => {
    const svgEl = svgRef.current;
    const gEl = gRef.current;
    if (!svgEl || !gEl) return;

    const svgSelection = select(svgEl);
    const gSelection = select(gEl);

    const zoomBehavior = zoom<SVGSVGElement, unknown>()
      .scaleExtent([1, 55])
      .translateExtent([
        [-120, -80],
        [MAP_WIDTH + 120, MAP_HEIGHT + 80],
      ])
      .on('zoom', (event) => {
        const { x, y, k } = event.transform;
        gSelection.attr('transform', `translate(${x},${y}) scale(${k})`);
        setZoomK(k);
      });

    svgSelection.call(zoomBehavior);
    // Prevent double-click zoom stealing rapid taps when selecting
    svgSelection.on('dblclick.zoom', null);
    zoomBehaviorRef.current = zoomBehavior;

    return () => {
      svgSelection.on('.zoom', null);
    };
  }, []);

  const resetView = useCallback((animated = true) => {
    const svgEl = svgRef.current;
    const zb = zoomBehaviorRef.current;
    if (!svgEl || !zb) return;
    const sel = select(svgEl);
    if (animated) {
      sel.transition().duration(480).call(zb.transform as never, zoomIdentity);
    } else {
      sel.call(zb.transform as never, zoomIdentity);
    }
  }, []);

  const focusOnPlace = useCallback(
    (placeId: string, useRegional = false) => {
      const svgEl = svgRef.current;
      const zb = zoomBehaviorRef.current;
      if (!svgEl || !zb) return;

      const place = PLACES.find((p) => p.id === placeId);
      const coord = mapData.projectionCoords[placeId];
      if (!place || !coord) return;

      const bounds = mapData.boundsByPlaceId[placeId];
      let targetK: number;
      let cx = coord[0];
      let cy = coord[1];

      if (bounds && !place.isMicrostate) {
        const dx = bounds[1][0] - bounds[0][0];
        const dy = bounds[1][1] - bounds[0][1];
        // Handle antimeridian wrap (e.g. Russia, Fiji, Kiribati)
        if (dx > 0 && dx < MAP_WIDTH * 0.7 && dy > 0) {
          cx = (bounds[0][0] + bounds[1][0]) / 2;
          cy = (bounds[0][1] + bounds[1][1]) / 2;
          const fitScale = Math.min((MAP_WIDTH * 0.36) / dx, (MAP_HEIGHT * 0.36) / dy);
          targetK = Math.max(1.4, Math.min(useRegional ? 5 : 10, fitScale));
        } else {
          targetK = 1.6;
        }
      } else {
        const desired = place.focusScale ?? 12;
        targetK = useRegional ? Math.min(desired, 5.5) : Math.min(desired, 14);
      }

      const tx = MAP_WIDTH / 2 - cx * targetK;
      const ty = MAP_HEIGHT / 2 - cy * targetK;
      const nextTransform = zoomIdentity.translate(tx, ty).scale(targetK);

      select(svgEl)
        .transition()
        .duration(600)
        .call(zb.transform as never, nextTransform);
    },
    [mapData]
  );

  // Track last handled triggers so prop changes (e.g., new Read & Tap question) NEVER auto-zoom unexpectedly!
  const lastResetTriggerRef = useRef(0);
  useEffect(() => {
    if (resetTrigger > 0 && resetTrigger !== lastResetTriggerRef.current) {
      lastResetTriggerRef.current = resetTrigger;
      resetView(true);
    }
  }, [resetTrigger, resetView]);

  const lastFocusTriggerRef = useRef(0);
  useEffect(() => {
    if (focusTrigger > 0 && focusTrigger !== lastFocusTriggerRef.current) {
      lastFocusTriggerRef.current = focusTrigger;
      if (focusPlaceId) {
        focusOnPlace(focusPlaceId, regionalFocus);
      }
    }
  }, [focusPlaceId, focusTrigger, regionalFocus, focusOnPlace]);

  const focusOnContinent = useCallback(
    (continent: QuizContinent) => {
      const svgEl = svgRef.current;
      const zb = zoomBehaviorRef.current;
      if (!svgEl || !zb) return;
      const cfg = CONTINENT_CAMERA[continent];
      const pt = mapData.projectLonLat(cfg.center);
      if (!pt) return;
      const k = cfg.scale;
      const tx = MAP_WIDTH / 2 - pt[0] * k;
      const ty = MAP_HEIGHT / 2 - pt[1] * k;
      select(svgEl)
        .transition()
        .duration(600)
        .call(zb.transform as never, zoomIdentity.translate(tx, ty).scale(k));
    },
    [mapData]
  );

  const lastContinentTriggerRef = useRef(0);
  useEffect(() => {
    if (continentFocusTrigger > 0 && continentFocusTrigger !== lastContinentTriggerRef.current) {
      lastContinentTriggerRef.current = continentFocusTrigger;
      if (activeContinent) {
        focusOnContinent(activeContinent);
      }
    }
  }, [activeContinent, continentFocusTrigger, focusOnContinent]);

  const handleZoomBy = (factor: number) => {
    const svgEl = svgRef.current;
    const zb = zoomBehaviorRef.current;
    if (!svgEl || !zb) return;
    select(svgEl).transition().duration(250).call(zb.scaleBy as never, factor);
  };

  const getPlaceFill = (place: Place | null): string => {
    if (!place) return '#e5e9f0'; // Neutral landmass (Somaliland, N. Cyprus, Siachen, etc.)

    if (correctId === place.id) return '#22c55e'; // Green
    if (wrongId === place.id) return '#ef4444'; // Red
    if (promptTargetId === place.id) return '#f59e0b'; // Amber highlight for Name It
    if (selectedId === place.id) return '#facc15'; // Yellow selection for Read & Tap

    if (mode === 'mastery' && masteryMap) {
      const stage = masteryMap[place.id] ?? 'unseen';
      if (highlightStage && stage !== highlightStage) {
        return '#e2e8f0';
      }
      return MASTERY_STAGE_META[stage].color;
    }

    // In continent mode, subtly differentiate in-continent places from surrounding context
    if (activeContinent && place.continent !== activeContinent) {
      return '#eef2f6';
    }

    // In quiz modes: crisp, distinct neutral land fill
    return '#dfe7ef';
  };

  const getPlaceOpacity = (place: Place | null): number => {
    if (!place) return 0.72;
    if (correctId === place.id || wrongId === place.id || promptTargetId === place.id || selectedId === place.id) {
      return 1;
    }
    if (mode === 'mastery' && masteryMap && highlightStage) {
      const stage = masteryMap[place.id] ?? 'unseen';
      return stage === highlightStage ? 1 : 0.45;
    }
    if (activeContinent && place.continent !== activeContinent) {
      return 0.6;
    }
    return 1;
  };

  const getPlaceStroke = (place: Place | null): string => {
    if (!place) return '#94a3b8';
    if (correctId === place.id) return '#14532d';
    if (wrongId === place.id) return '#7f1d1d';
    if (promptTargetId === place.id) return '#78350f';
    if (selectedId === place.id) return '#854d0e';
    if (mode === 'mastery') return '#ffffff';
    return '#64748b';
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!showHoverTooltip || !hoveredPlace) return;
    const rect = e.currentTarget.getBoundingClientRect();
    setTooltipPos({ x: e.clientX - rect.left, y: e.clientY - rect.top });
  };

  const handleFeatureClick = (e: React.MouseEvent, place: Place | null) => {
    if (!place || !interactive || !onPlaceClick) return;
    e.stopPropagation();
    onPlaceClick(place);
  };

  const handleEnter = (place: Place | null) => {
    if (!place) return;
    if (showHoverTooltip) {
      setHoveredPlace(place);
    }
    onPlaceHover?.(place);
  };

  const handleLeave = () => {
    if (showHoverTooltip) {
      setHoveredPlace(null);
      setTooltipPos(null);
    }
    onPlaceHover?.(null);
  };

  // Inverse-scaled stroke and marker sizes so they look crisp at any zoom level
  const baseStroke = Math.max(0.04, 0.55 / Math.pow(zoomK, 0.85));
  const highlightStroke = Math.max(0.08, 1.4 / Math.pow(zoomK, 0.85));
  const dotRadius = Math.max(0.28, 3.6 / Math.pow(zoomK, 0.72));
  const hitRadius = Math.max(0.75, 10 / Math.pow(zoomK, 0.78));
  const dotStrokeWidth = Math.max(0.06, 0.95 / Math.pow(zoomK, 0.72));

  // Determine which places should show an extra pulsing indicator ring
  const pulseTargets = useMemo(() => {
    const ids: { placeId: string; color: string }[] = [];
    if (promptTargetId) ids.push({ placeId: promptTargetId, color: '#f59e0b' });
    if (correctId) ids.push({ placeId: correctId, color: '#22c55e' });
    if (wrongId) ids.push({ placeId: wrongId, color: '#ef4444' });
    if (selectedId && !correctId && !wrongId) ids.push({ placeId: selectedId, color: '#eab308' });
    return ids;
  }, [promptTargetId, correctId, wrongId, selectedId]);

  // Never let the floating locate button target an unrevealed Read & Tap answer!
  const activeDotId =
    correctId ||
    wrongId ||
    (mode === 'quiz-name' ? promptTargetId : null) ||
    (mode === 'mastery' ? focusPlaceId || selectedId : null);

  return (
    <div className={`relative w-full h-full overflow-hidden bg-gradient-to-b from-sky-100/80 via-sky-50/70 to-cyan-100/60 select-none ${className}`}>
      <svg
        ref={svgRef}
        viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`}
        preserveAspectRatio="xMidYMid meet"
        className="world-map-svg w-full h-full block"
        onPointerMove={handlePointerMove}
        onPointerLeave={handleLeave}
      >
        <g ref={gRef}>
          {/* Subtle ocean graticule */}
          <path
            d={mapData.graticulePath}
            fill="none"
            stroke="#bae6fd"
            strokeOpacity={0.55}
            strokeWidth={baseStroke * 0.7}
            pointerEvents="none"
          />

          {/* Base polygons */}
          {mapData.features.map((feat) => {
            const isHighlighted =
              feat.place &&
              (feat.place.id === correctId ||
                feat.place.id === wrongId ||
                feat.place.id === promptTargetId ||
                feat.place.id === selectedId);
            return (
              <path
                key={feat.key}
                d={feat.d}
                fill={getPlaceFill(feat.place)}
                fillOpacity={getPlaceOpacity(feat.place)}
                stroke={getPlaceStroke(feat.place)}
                strokeWidth={isHighlighted ? highlightStroke : baseStroke}
                strokeDasharray={!feat.place ? `${baseStroke * 2},${baseStroke * 2}` : undefined}
                strokeLinejoin="round"
                className={feat.place && interactive ? 'map-feature' : undefined}
                onClick={(e) => handleFeatureClick(e, feat.place)}
                onMouseEnter={() => handleEnter(feat.place)}
                onMouseLeave={handleLeave}
              />
            );
          })}

          {/* Microstate & small island dot markers */}
          {mapData.markers.map(({ place, x, y }) => {
            const isSpecial =
              place.id === correctId ||
              place.id === wrongId ||
              place.id === promptTargetId ||
              place.id === selectedId;

            if (!showMicrostateDots && !isSpecial) {
              return null;
            }

            const fill = getPlaceFill(place);
            const opacity = getPlaceOpacity(place);
            const r = isSpecial ? dotRadius * 1.45 : dotRadius;

            let dotFill = fill;
            let dotStroke = '#334155';

            if (place.id === correctId) {
              dotFill = '#22c55e';
              dotStroke = '#14532d';
            } else if (place.id === wrongId) {
              dotFill = '#ef4444';
              dotStroke = '#7f1d1d';
            } else if (place.id === promptTargetId) {
              dotFill = '#f59e0b';
              dotStroke = '#78350f';
            } else if (place.id === selectedId) {
              dotFill = '#facc15';
              dotStroke = '#713f12';
            } else if (mode === 'mastery' && masteryMap) {
              dotFill = MASTERY_STAGE_META[masteryMap[place.id] ?? 'unseen'].color;
              dotStroke = '#0f172a';
            } else {
              // Subtle neutral clickable dot for quiz modes
              dotFill = place.category === 'territory' ? '#94a3b8' : '#64748b';
              dotStroke = '#ffffff';
            }

            return (
              <g
                key={place.id}
                transform={`translate(${x},${y})`}
                className={interactive ? 'map-marker-group' : undefined}
                opacity={opacity}
                onClick={(e) => handleFeatureClick(e, place)}
                onMouseEnter={() => handleEnter(place)}
                onMouseLeave={handleLeave}
              >
                {/* Generous invisible hit area for effortless mobile & desktop tapping */}
                <circle r={hitRadius} fill="transparent" />
                <circle
                  r={r}
                  fill={dotFill}
                  stroke={dotStroke}
                  strokeWidth={isSpecial ? dotStrokeWidth * 1.35 : dotStrokeWidth}
                  className="map-marker-core"
                />
              </g>
            );
          })}

          {/* Animated pulse rings on highlighted targets (works for both polygons and dot markers!) */}
          {pulseTargets.map(({ placeId, color }) => {
            const coord = mapData.projectionCoords[placeId];
            if (!coord) return null;
            const ringR = Math.max(0.6, 8 / Math.pow(zoomK, 0.72));
            return (
              <g
                key={`pulse-${placeId}-${color}`}
                transform={`translate(${coord[0]},${coord[1]})`}
                pointerEvents="none"
              >
                <circle
                  r={ringR}
                  fill="none"
                  stroke={color}
                  strokeWidth={Math.max(0.12, 2.2 / Math.pow(zoomK, 0.75))}
                  className="animate-pulse-ring"
                />
                <circle
                  r={Math.max(0.25, 2.4 / Math.pow(zoomK, 0.72))}
                  fill={color}
                  fillOpacity={0.28}
                  stroke="#ffffff"
                  strokeWidth={Math.max(0.06, 0.7 / Math.pow(zoomK, 0.75))}
                />
              </g>
            );
          })}
        </g>
      </svg>

      {/* Hover Tooltip (Mastery mode or post-answer inspection) */}
      {showHoverTooltip && hoveredPlace && tooltipPos && (
        <div
          className="pointer-events-none absolute z-20 -translate-x-1/2 -translate-y-full rounded-lg bg-slate-900/95 px-2.5 py-1.5 text-xs text-white shadow-lg backdrop-blur-sm"
          style={{
            left: Math.max(64, tooltipPos.x),
            top: Math.max(44, tooltipPos.y - 12),
          }}
        >
          <div className="font-semibold whitespace-nowrap">{hoveredPlace.name}</div>
          {mode === 'mastery' && masteryMap && (
            <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-slate-300">
              <span
                className="inline-block h-2 w-2 rounded-full"
                style={{ backgroundColor: MASTERY_STAGE_META[masteryMap[hoveredPlace.id] ?? 'unseen'].color }}
              />
              <span>{MASTERY_STAGE_META[masteryMap[hoveredPlace.id] ?? 'unseen'].label}</span>
            </div>
          )}
        </div>
      )}

      {/* Zoom & View Controls */}
      <div
        className={`absolute right-3 z-10 flex flex-col gap-1.5 sm:right-4 ${
          controlsAtTopRight ? 'top-28 sm:top-auto sm:bottom-4' : 'bottom-3 sm:bottom-4'
        }`}
      >
        <button
          type="button"
          onClick={() => handleZoomBy(1.65)}
          aria-label="Zoom in"
          title="Zoom in"
          className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200/90 bg-white/90 text-slate-700 shadow-sm backdrop-blur transition hover:bg-white hover:text-slate-900 active:scale-95"
        >
          <Plus className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => handleZoomBy(1 / 1.65)}
          aria-label="Zoom out"
          title="Zoom out"
          className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200/90 bg-white/90 text-slate-700 shadow-sm backdrop-blur transition hover:bg-white hover:text-slate-900 active:scale-95"
        >
          <Minus className="h-4 w-4" />
        </button>
        {activeDotId && (mode !== 'quiz-read' || Boolean(correctId) || Boolean(wrongId)) && (
          <button
            type="button"
            onClick={() => focusOnPlace(activeDotId, mode === 'quiz-name')}
            aria-label="Focus highlighted place"
            title="Focus highlighted place"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-amber-200 bg-amber-50/95 text-amber-700 shadow-sm backdrop-blur transition hover:bg-amber-100 active:scale-95"
          >
            <LocateFixed className="h-4 w-4" />
          </button>
        )}
        {activeContinent && mode !== 'mastery' ? (
          <button
            type="button"
            onClick={() => focusOnContinent(activeContinent)}
            aria-label={`Fit ${activeContinent}`}
            title={`Fit ${activeContinent}`}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-sky-200 bg-sky-50/95 text-sky-700 shadow-sm backdrop-blur transition hover:bg-sky-100 active:scale-95"
          >
            <RotateCcw className="h-4 w-4" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => resetView(true)}
            aria-label="Reset map view"
            title="Reset world view"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200/90 bg-white/90 text-slate-700 shadow-sm backdrop-blur transition hover:bg-white hover:text-slate-900 active:scale-95"
          >
            <RotateCcw className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Subtle zoom scale indicator */}
      {zoomK > 1.05 && (
        <div
          className={`pointer-events-none absolute left-3 z-10 rounded-full bg-slate-900/70 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur-sm sm:left-4 ${
            controlsAtTopRight ? 'top-28 sm:top-auto sm:bottom-4' : 'bottom-3 sm:bottom-4'
          }`}
        >
          {zoomK.toFixed(1)}× zoom
        </div>
      )}
    </div>
  );
};
