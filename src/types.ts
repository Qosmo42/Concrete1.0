export type RegionId =
  | "shaocheng"
  | "jinjiang"
  | "tianfu"
  | "scitech"
  | "westmount"
  | "eastgate";
export type LandmarkCategory = "historic" | "modern" | "ecological";
export type HeightTier = 0 | 1 | 2 | 3; // 0=height(OSM), 1=levels(OSM), 2=satellite(GHSL/Zenodo), 3=estimated(12m)
export type ObservationLens = "sandtable" | "axis" | "provenance" | "metro" | "greenway" | "geomorph";
export type LightPreset = "dawn" | "day" | "sunset" | "night" | "live";

export interface LandmarkSeed {
  id: string;
  index: number;
  name: string;
  en: string;
  region: RegionId;
  regionLabel: string;
  districtName?: string;
  category: LandmarkCategory;
  coordinates: [number, number]; // [lon, lat] WGS84
  height: number; // meters
  footprintSize: [number, number]; // [widthM, depthM]
  rotation?: number; // radians
  excludeRadiusM: number; // clip generic buildings inside this radius
  distance: number; // framing camera distance in scene units (1 unit = 100m)
  description: string;
  architect?: string;
  sourceLabel: string;
  sourceUrl: string;
  osmUrl?: string;
  skylineCompare?: boolean;
  skylineWidthM?: number;
  skylineNote?: string;
  nightAccent?: boolean;
  macroPriority?: boolean; // show even at 14,335 km² municipal overview
  onCentralAxis?: boolean; // part of Chengdu's 150km North-South Central Axis
  axisKm?: number; // signed km from Tianfu Square (negative=North, 0=Tianfu Square, positive=South)
}

export interface LandmarkManifest extends LandmarkSeed {
  position: [number, number]; // [x, z] in scene units
  groundY: number; // DEM elevation in scene units relative to plainDatumMeters
  minFootprintY: number; // lowest DEM point under footprint for zero-floating skirt
}

export interface MountainPeak {
  id: string;
  name: string;
  en: string;
  elevM: number;
  distKm: number;
  azimuthDeg: number;
  apparentAngleDeg: number;
  worldPos: [number, number, number];
  kind: "snow" | "east";
  insideChengdu?: boolean;
}

export interface DistrictSummary {
  id: number;
  name: string;
  en: string;
  areaKm2: number;
  center: [number, number]; // [x, z]
  groundY: number;
  bounds: [number, number, number, number]; // [minX, minZ, maxX, maxZ]
  rings: [number, number][][]; // simplified outline polygons in scene [x, z] for interactive 20-district mini-map
  tier: "core" | "suburban" | "outer";
}

export interface CoreMeshEntry {
  name:
    | "terrain"
    | "water"
    | "park"
    | "roads_ring"
    | "roads_arterial"
    | "roads_street"
    | "greenway"
    | "district_borders"
    | "horizon";
  offset: number;
  vertices: number;
  indices: number;
  format: "xyz" | "terrain" | "horizon";
}

export interface ChunkEntry {
  id: string;
  gx: number;
  gz: number;
  file: string;
  gzBytes: number;
  rawBytes: number;
  buildingCount: number;
  vertexCount: number;
  indexCount: number;
  bounds: [number, number, number, number]; // [minX, minZ, maxX, maxZ]
  maxY: number;
  pinned?: boolean; // core urban chunks pinned in GPU memory
}

export interface MetroLineData {
  id: string;
  name: string;
  color: string;
  isKey: boolean;
  segments: [number, number, number][][];
}

export interface MetroPayload {
  lines: MetroLineData[];
  totalSegments: number;
}

export interface SeismicFaultLine {
  name: string;
  note: string;
  points: [number, number, number][];
}

export interface AxisMilestone {
  id: string;
  label: string;
  km: number; // signed km from Tianfu Square (negative=North, 0=Origin, positive=South)
  worldPos: [number, number, number];
  note?: string;
}

export interface CentralAxisData {
  totalMetroKm: number; // ~150 km Deyang - Chengdu - Meishan/Renshou
  chengduSegmentKm: number; // ~82 km inside Chengdu Municipality
  originPos: [number, number, number]; // Tianfu Square 0 km
  points: [number, number, number, number][]; // [x, y, z, signedKm] ordered North -> South
  milestones: AxisMilestone[];
}

export interface CityManifest {
  version: number;
  generatedAt: string;
  overtureRelease: string;
  projection: string;
  originLonLat: [number, number];
  plainDatumMeters: number;
  metresPerUnit: number;
  bbox: [number, number, number, number];
  bounds: [number, number, number, number];
  municipalAreaKm2: number;
  fourthRingAreaKm2: number;
  bboxAreaKm2: number;
  districts: string[];
  districtPolygons: DistrictSummary[];
  counts: {
    total: number;
    insideFourthRing: number;
    osmBuildings: number;
    satelliteInfillBuildings: number;
    height: number;
    levels: number;
    satellite: number;
    estimated: number;
    water: number;
    park: number;
    roadSegments: number;
    metroSegments: number;
  };
  terrain: {
    cols: number;
    rows: number;
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
    minElevM: number;
    maxElevM: number;
  };
  miniMap: {
    chengduBoundary: [number, number][][];
    fourthRing: [number, number][];
    thirdRing: [number, number][];
    secondOuterRing: [number, number][][];
    jinjiang: [number, number][][];
    tianfuAxis: [number, number][];
  };
  core: {
    file: string;
    rawBytes: number;
    gzBytes: number;
    meshes: CoreMeshEntry[];
  };
  metroFile: string;
  chunks: ChunkEntry[];
  peaks: MountainPeak[];
  landmarks: LandmarkManifest[];
  seismicFaults: SeismicFaultLine[];
  centralAxis?: CentralAxisData;
}

export interface PickedBuilding {
  chunkId: string;
  buildingIndex: number;
  triStart: number;
  triCount: number;
  cx: number;
  cz: number;
  baseY: number;
  heightM: number;
  tier: HeightTier;
  district: string;
  name: string | null;
  lonLat: [number, number];
}

export interface LiveWeatherState {
  status: "loading" | "live" | "degraded";
  fetchedAt?: string;
  temperatureC: number;
  relativeHumidity: number;
  visibilityKm: number;
  cloudCover: number;
  cloudLow: number;
  cloudMid: number;
  pm25: number;
  aqi: number;
  aod: number;
  weatherCode: number;
  weatherLabel: string;
  snowScore: number;
  snowVerdict: string;
}

export interface SeismicEvent {
  id: string;
  place: string;
  magnitude: number;
  depthKm: number;
  time: string;
  distKm: number;
  azimuthDeg: number;
  directionLabel: string;
  lon: number;
  lat: number;
}

export interface RegionPreset {
  id: RegionId | "all" | "core" | "snow-telephoto" | "axis-corridor";
  name: string;
  subtitle: string;
  target: [number, number, number];
  cameraOffset: [number, number, number];
  hint?: string;
}

