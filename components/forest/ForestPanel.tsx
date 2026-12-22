"use client";

import { useEffect, useEffectEvent, useState } from "react";
import type L from "leaflet";
import { INDONESIA } from "@/lib/basemaps";
import {
  COVER_COLOR,
  COVER_URLS,
  coverColor,
  DEFAULT_DENSITY,
  DENSITIES,
  FOREST_ATTRIBUTION,
  GAIN_COLOR,
  GAIN_URL,
  GAIN_YEARS,
  gainColor,
  LOSS_GRADIENT,
  LOSS_YEARS,
  lossColor,
  lossUrl,
  type Rgb,
  type YearRange,
} from "@/lib/forest";
import type { Region } from "@/lib/regions";
import { ChartIcon } from "../map-sidebar/icons";
import { ChoiceGroup, fitResult, menuWidth, Section, whenStill, type PanelProps } from "../map-sidebar/shared";
import Sortable from "../Sortable";
import AnalysisPanel from "./AnalysisPanel";
import LayerCard, { type CardProps } from "./LayerCard";
import PaintedLayer from "./PaintedLayer";
import { AreaFilter, PolygonFilter, regionBounds, useRegionOutline } from "./RegionFilter";
import { YearRangeSlider, YearSlider } from "./YearSlider";

const TILE_OPTIONS: L.GridLayerOptions = {
  attribution: FOREST_ATTRIBUTION,
  maxNativeZoom: 12,
  maxZoom: 19,
  bounds: [[-60, -180], [80, 180]],
};

const Legend = ({ color, label }: { color: Rgb; label: string }) => (
  <p className="layer-legend"><span style={{ background: `rgb(${color})` }} />{label}</p>
);

const DensitySelect = ({ value, onChange }: { value: number; onChange: (density: number) => void }) => (
  <label className="layer-choice">
    <span>Canopy density</span>
    <select value={value} onChange={(e) => onChange(Number(e.target.value))}>
      {DENSITIES.map((density) => <option key={density} value={density}>&gt;{density}%</option>)}
    </select>
  </label>
);

function GainCard(props: CardProps) {
  const [from, setFrom] = useState(GAIN_YEARS.from);
  const [layer] = useState(() => new PaintedLayer(GAIN_URL, gainColor(from), TILE_OPTIONS));

  return (
    <LayerCard
      {...props}
      layer={layer}
      title="Tree cover gain"
      years="2000–2020"
      info="Areas where trees grew to 5 meters or taller, per five-year period. May be natural forest or plantations."
    >
      <Legend color={GAIN_COLOR} label={`Gained since ${from}`} />
      <YearSlider
        label="First year of gain"
        bounds={GAIN_YEARS}
        value={from}
        background={`rgb(${GAIN_COLOR})`}
        onChange={(year) => {
          setFrom(year);
          layer.setColor(gainColor(year));
        }}
      />
    </LayerCard>
  );
}

function LossCard(props: CardProps) {
  const [density, setDensity] = useState(DEFAULT_DENSITY);
  const [range, setRange] = useState<YearRange>(LOSS_YEARS);
  const [layer] = useState(
    () =>
      new PaintedLayer(lossUrl(density), lossColor(range), {
        ...TILE_OPTIONS,
        // Tile servernya 512 px, jadi nomor zoom-nya satu di bawah zoom peta.
        tileSize: 512,
        zoomOffset: -1,
        minZoom: 1,
        maxNativeZoom: 13,
      }),
  );

  return (
    <LayerCard
      {...props}
      layer={layer}
      title="Tree cover loss"
      years="2001–2025"
      info="Hansen Global Forest Change v1.13. It records loss of tree cover, including timber plantation harvests and fires. Do not use it to calculate exact areas."
    >
      <p className="layer-range">Lost in <strong>{range.from === range.to ? range.from : `${range.from}–${range.to}`}</strong></p>
      <YearRangeSlider
        bounds={LOSS_YEARS}
        value={range}
        tick={4}
        background={LOSS_GRADIENT}
        onChange={(next) => {
          setRange(next);
          layer.setColor(lossColor(next));
        }}
      />
      <DensitySelect
        value={density}
        onChange={(next) => {
          setDensity(next);
          layer.setUrl(lossUrl(next));
        }}
      />
      <p className="layer-note">Tree cover loss does not always mean deforestation.</p>
    </LayerCard>
  );
}

function CoverCard(props: CardProps) {
  const [density, setDensity] = useState(DEFAULT_DENSITY);
  const [year, setYear] = useState<keyof typeof COVER_URLS>(2010);
  const [layers] = useState(() => ({
    2000: new PaintedLayer(COVER_URLS[2000](density), coverColor, { ...TILE_OPTIONS, solid: true }),
    2010: new PaintedLayer(COVER_URLS[2010](density), coverColor, TILE_OPTIONS),
  }));

  return (
    <LayerCard
      {...props}
      layer={layers[year]}
      title="Tree cover"
      years={String(year)}
      info="All vegetation 5 meters or taller, including plantations such as oil palm and rubber, not only natural forest."
    >
      <Legend color={COVER_COLOR} label="Tree cover" />
      <DensitySelect
        value={density}
        onChange={(next) => {
          setDensity(next);
          layers[2000].setUrl(COVER_URLS[2000](next));
          layers[2010].setUrl(COVER_URLS[2010](next));
        }}
      />
      <label className="layer-choice">
        <span>Data year</span>
        <select value={year} onChange={(e) => setYear(e.target.value === "2000" ? 2000 : 2010)}>
          <option>2000</option>
          <option>2010</option>
        </select>
      </label>
    </LayerCard>
  );
}

const CARDS = { gain: GainCard, loss: LossCard, cover: CoverCard };

type FilterMode = "all" | "area" | "polygon";

const FILTER_MODES: { id: FilterMode; label: string }[] = [
  { id: "all", label: "All" },
  { id: "area", label: "Region" },
  { id: "polygon", label: "Polygon" },
];

// Di bawah lebar ini kartu analisis menggantikan menunya. Sama dengan di globals.css.
const STACKED = "(max-width: 1000px)";

const POPUP_WIDTH = 300;

/** Menu lapisan hutan. Lapisan yang lebih atas di daftar juga lebih atas di peta. */
export default function ForestPanel(props: PanelProps) {
  const { map, active, setPickOwner } = props;
  const [order, setOrder] = useState<(keyof typeof CARDS)[]>(["gain", "loss", "cover"]);
  const [mode, setMode] = useState<FilterMode>("all");
  const [popupOpen, setPopupOpen] = useState(false);
  // Pilihan tiap cara diingat, jadi bisa berpindah tanpa mengulang.
  const [regions, setRegions] = useState<Record<FilterMode, Region | null>>({ all: null, area: null, polygon: null });
  const region = regions[mode];
  const [analysisChosen, setAnalysisChosen] = useState(false);
  // Setiap menu hanya menampilkan kartunya sendiri.
  const analysisOpen = active && analysisChosen;
  useRegionOutline(map, region);

  const fit = (target: Region) => {
    let covered = menuWidth();
    if (analysisOpen && matchMedia(STACKED).matches) covered = 0;
    else if (!analysisOpen && map.getSize().x > 1100) covered += POPUP_WIDTH;
    fitResult(map, regionBounds(target), covered);
  };

  // Kartu analisis mempersempit peta; daerahnya dipaskan lagi setelah ukuran petanya berubah.
  const refit = useEffectEvent(() => {
    if (region) fit(region);
  });
  useEffect(() => {
    if (!analysisOpen) return;
    const handleResize = () => refit();
    map.once("resize", handleResize);
    return () => {
      map.off("resize", handleResize);
    };
  }, [map, analysisOpen]);

  const changeMode = (next: FilterMode) => {
    setMode(next);
    setPopupOpen(next !== "all");
    setPickOwner(next === "polygon" && !regions.polygon ? "forest" : null);
    if (regions[next]) fit(regions[next]);
  };

  const changeArea = (area: Region | null) => {
    setRegions({ ...regions, area });
    if (area) fit(area);
  };

  const closePopup = () => {
    setPopupOpen(false);
    setPickOwner(null);
  };

  const openAnalysis = () => {
    closePopup();
    setAnalysisChosen(true);
  };

  return (
    <>
      <div className={`forest-menu ${popupOpen ? "popup-open" : ""}`} hidden={!active}>
        <section className="forest-panel" aria-label="Map layers">
          <header>
            <h2>Forest change</h2>
            <button type="button" onClick={() => whenStill(map, () => map.setView(INDONESIA, 5))}>Zoom to Indonesia</button>
          </header>
          <div className="region-filter">
            <Section label="Area of Interest">
              <ChoiceGroup options={FILTER_MODES} value={mode} onChange={changeMode} />
            </Section>
            {region && (
              <p className="region-active" aria-live="polite">
                Active layers are only shown in <strong>{region.name}</strong>.
              </p>
            )}
            {region && !analysisOpen && (
              <button type="button" className="btn-full btn-primary-flat" onClick={openAnalysis}>
                <ChartIcon />
                <span>Analyze Forest</span>
              </button>
            )}
          </div>
          <Sortable
            className="layer-list"
            handleOnly
            onMove={(from, to) => setOrder(order.toSpliced(from, 1).toSpliced(to, 0, order[from]))}
          >
            {order.map((id, index) => {
              const Card = CARDS[id];
              // Basemap memakai zIndex 1.
              return <Card key={id} map={map} region={region} zIndex={1 + order.length - index} />;
            })}
          </Sortable>
        </section>
        <AreaFilter open={popupOpen && mode === "area"} onClose={closePopup} onChange={changeArea} />
        <PolygonFilter
          {...props}
          active={active && mode === "polygon"}
          open={popupOpen && mode === "polygon"}
          onClose={closePopup}
          onChange={(polygon) => setRegions({ ...regions, polygon })}
        />
      </div>
      {analysisOpen && <AnalysisPanel map={map} region={region} onClose={() => setAnalysisChosen(false)} />}
    </>
  );
}
