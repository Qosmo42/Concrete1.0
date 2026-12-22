import {
  METRES_PER_UNIT,
  ORIGIN_LAT,
  ORIGIN_LON,
  PLAIN_DATUM_METERS,
  REGION_META
} from "../config/landmarks";
import type { CityManifest, LandmarkManifest, RegionId, RegionPreset } from "../types";

const DEG2RAD = Math.PI / 180;
const EARTH_R_M = 6378137;

export interface GeoTransform {
  originLon: number;
  originLat: number;
  metresPerUnit: number;
  plainDatumMeters: number;
  unitsPerDegLon: number;
  unitsPerDegLat: number;
}

export function createGeoTransform(manifest?: CityManifest): GeoTransform {
  const originLon = manifest?.originLonLat?.[0] ?? ORIGIN_LON;
  const originLat = manifest?.originLonLat?.[1] ?? ORIGIN_LAT;
  const metresPerUnit = manifest?.metresPerUnit ?? METRES_PER_UNIT;
  const plainDatumMeters = manifest?.plainDatumMeters ?? PLAIN_DATUM_METERS;

  let unitsPerDegLon = (DEG2RAD * EARTH_R_M * Math.cos(originLat * DEG2RAD)) / metresPerUnit;
  let unitsPerDegLat = (DEG2RAD * EARTH_R_M) / metresPerUnit;

  // Calibrate exact scale from manifest landmarks if available so inverse WGS84 matches pipeline 1:1
  if (manifest && manifest.landmarks.length > 0) {
    let sumLonU = 0;
    let sumLonD = 0;
    let sumLatU = 0;
    let sumLatD = 0;
    for (const lm of manifest.landmarks) {
      const dLon = lm.coordinates[0] - originLon;
      const dLat = lm.coordinates[1] - originLat;
      if (Math.abs(dLon) > 0.02) {
        sumLonU += Math.abs(lm.position[0]);
        sumLonD += Math.abs(dLon);
      }
      if (Math.abs(dLat) > 0.02) {
        sumLatU += Math.abs(lm.position[1]);
        sumLatD += Math.abs(dLat);
      }
    }
    if (sumLonD > 0.1) unitsPerDegLon = sumLonU / sumLonD;
    if (sumLatD > 0.1) unitsPerDegLat = sumLatU / sumLatD;
  }

  return {
    originLon,
    originLat,
    metresPerUnit,
    plainDatumMeters,
    unitsPerDegLon,
    unitsPerDegLat
  };
}

export function lonLatToSceneXZ(lon: number, lat: number, geo: GeoTransform): [number, number] {
  const x = (lon - geo.originLon) * geo.unitsPerDegLon;
  const z = -(lat - geo.originLat) * geo.unitsPerDegLat;
  return [x, z];
}

export function sceneXZToLonLat(x: number, z: number, geo: GeoTransform): [number, number] {
  const lat = geo.originLat - z / geo.unitsPerDegLat;
  const latCosRatio = Math.cos((lat * Math.PI) / 180) / Math.max(0.1, Math.cos((geo.originLat * Math.PI) / 180));
  const lon = geo.originLon + x / (geo.unitsPerDegLon * latCosRatio);
  return [
    Math.round(lon * 100000) / 100000,
    Math.round(lat * 100000) / 100000
  ];
}

export function buildRegionPresets(landmarks: LandmarkManifest[], manifest?: CityManifest): RegionPreset[] {
  const byId = new Map<string, LandmarkManifest>();
  const byRegion = new Map<RegionId, LandmarkManifest[]>();
  for (const lm of landmarks) {
    byId.set(lm.id, lm);
    const arr = byRegion.get(lm.region) ?? [];
    arr.push(lm);
    byRegion.set(lm.region, arr);
  }

  const centerOf = (ids: string[], fallback: [number, number, number]): [number, number, number] => {
    const pts = ids.map((id) => byId.get(id)).filter((x): x is LandmarkManifest => Boolean(x));
    if (pts.length === 0) return fallback;
    let sx = 0;
    let sy = 0;
    let sz = 0;
    for (const p of pts) {
      sx += p.position[0];
      sy += p.groundY;
      sz += p.position[1];
    }
    return [sx / pts.length, sy / pts.length + 0.3, sz / pts.length];
  };

  let allTarget: [number, number, number] = [-45, 3, -45];
  let allOffset: [number, number, number] = [260, 1080, 1260];
  if (manifest?.bounds) {
    const [minX, minZ, maxX, maxZ] = manifest.bounds;
    const cx = (minX + maxX) * 0.5;
    const cz = (minZ + maxZ) * 0.5;
    const span = Math.max(maxX - minX, maxZ - minZ);
    if (span > 700) {
      const scale = Math.max(0.95, span / 1840);
      allTarget = [cx - 25, 6, cz - 10];
      allOffset = [95 * scale, 1420 * scale, 1580 * scale];
    } else {
      allTarget = [cx, 0.5, cz];
      allOffset = [140, 220, 360];
    }
  }

  const longquan = byId.get("longquan-ridge");
  const xiling = byId.get("xiling-snow");
  const snowTarget: [number, number, number] = xiling ? [-65, 4.2, -16] : [-45, 2.8, -14];
  const snowCamOffset: [number, number, number] = longquan
    ? [
        longquan.position[0] - snowTarget[0] + 12,
        Math.max(12.5, longquan.groundY + 11.5 - snowTarget[1]),
        longquan.position[1] - snowTarget[2] + 18
      ]
    : [295, 16.5, 95];

  return [
    {
      id: "all",
      name: "大成都全域",
      subtitle: "14,335 km² 二十区市县全景",
      target: allTarget,
      cameraOffset: allOffset,
      hint: "成都市域全景 · 左键/双指平移 · 右键/Shift旋转 · 捏合/滚轮缩放"
    },
    {
      id: "core",
      name: "主城中心",
      subtitle: "绕城之内 · 锦城核心",
      target: [0, 0.4, 8],
      cameraOffset: [42, 62, 108],
      hint: "主城中心 · 左键/双指平移 · 右键/Shift旋转 · 点击任意建筑或地标查看信息"
    },
    {
      id: "shaocheng",
      name: REGION_META.shaocheng.label,
      subtitle: REGION_META.shaocheng.subtitle,
      target: centerOf(["tianfu-square", "kuanzhai", "wuhou-shrine", "dufu-cottage"], [-16, 0.3, -2]),
      cameraOffset: [16, 18, 28],
      hint: "千年少城 · 少城街巷肌理与古蜀遗址群落"
    },
    {
      id: "jinjiang",
      name: REGION_META.jinjiang.label,
      subtitle: REGION_META.jinjiang.subtitle,
      target: centerOf(["ifs-chengdu", "taikoo-li", "panda-tower-339", "anshun-bridge"], [16, 0.4, 5]),
      cameraOffset: [18, 16, 26],
      hint: "锦江烟火 · 春熙太古里至安顺廊桥沿江一线"
    },
    {
      id: "tianfu",
      name: REGION_META.tianfu.label,
      subtitle: REGION_META.tianfu.subtitle,
      target: centerOf(["twin-towers", "jiaozi-ring", "global-center", "tianfu-ifc"], [2, 0.5, 92]),
      cameraOffset: [28, 22, 34],
      hint: "天府中轴 · 金融城交子商圈与城市南延线"
    },
    {
      id: "scitech",
      name: REGION_META.scitech.label,
      subtitle: REGION_META.scitech.subtitle,
      target: centerOf(["wciec", "xinglong-supercompute"], [8, 0.5, 250]),
      cameraOffset: [48, 34, 58],
      hint: "科创未来 · 天府科学城、西博城与大运赛会地标"
    },
    {
      id: "westmount",
      name: REGION_META.westmount.label,
      subtitle: REGION_META.westmount.subtitle,
      target: centerOf(["dujiangyan", "qingcheng-laojun", "xiling-snow"], [-560, 12, -240]),
      cameraOffset: [260, 185, 310],
      hint: "雪山岷水 · 都江堰水利枢纽、青城幽境与西岭雪山大雪塘"
    },
    {
      id: "eastgate",
      name: REGION_META.eastgate.label,
      subtitle: REGION_META.eastgate.subtitle,
      target: centerOf(["danjing-terrace", "sancha-lake", "tianfu-airport"], [310, 2, 370]),
      cameraOffset: [210, 155, 260],
      hint: "东进空港 · 龙泉山丹景台、三岔湖与成都天府国际机场"
    },
    {
      id: "snow-telephoto",
      name: "雪山眺望",
      subtitle: "东望西岭长焦机位",
      target: snowTarget,
      cameraOffset: snowCamOffset,
      hint: "长焦东望西岭雪山 · 拖动「天光气象 → 晴空预览」或切换晨曦观山"
    },
    {
      id: "axis-corridor",
      name: "百里天府中轴",
      subtitle: "全球最长 150km · 市域 84.9km",
      target: [1.5, 1.2, 65],
      cameraOffset: [42, 135, 315],
      hint: "全球最长城市中轴线 · 兴隆湖—天府之檐—金融城双塔—天府广场 0km—凤凰山一线贯通"
    }
  ];
}

