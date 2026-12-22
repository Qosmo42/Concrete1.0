import gzip
import json
import math
import os
import struct
import subprocess
import sys
import time
import zipfile
from collections import defaultdict, deque
from datetime import datetime, timezone

import duckdb
import mapbox_earcut as earcut
import numpy as np
import shapely
from pyproj import Transformer
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import linemerge, unary_union
from shapely.strtree import STRtree
import tifffile

# ---------------------------------------------------------------------------
# Constants & Configuration
# ---------------------------------------------------------------------------
ORIGIN_LON = 104.0648
ORIGIN_LAT = 30.6586
PLAIN_DATUM_METERS = 490.0
METRES_PER_UNIT = 100.0
MUNICIPAL_BBOX = (102.98, 30.08, 104.90, 31.45)  # [minLon, minLat, maxLon, maxLat]

PROJ_STR = (
    "+proj=tmerc +lat_0=30.6586 +lon_0=104.0648 +k_0=1 "
    "+x_0=0 +y_0=0 +datum=WGS84 +units=m +no_defs"
)
MOLL_STR = "+proj=moll +lon_0=0 +x_0=0 +y_0=0 +datum=WGS84 +units=m +no_defs"

CACHE_DIR = "scripts/raw_cache"
OUT_DIR = "public/data"
CHUNK_DIR = os.path.join(OUT_DIR, "chunks")
GHSL_ZIP = os.path.join(CACHE_DIR, "ghsl_R6_C28.zip")
GHSL_TIF = os.path.join(
    CACHE_DIR, "GHS_BUILT_H_AGBH_E2018_GLOBE_R2023A_54009_100_V1_0_R6_C28.tif"
)

DISTRICT_SPECS = [
    # core (5)
    ("锦江区", "Jinjiang", "core"),
    ("青羊区", "Qingyang", "core"),
    ("金牛区", "Jinniu", "core"),
    ("武侯区", "Wuhou", "core"),
    ("成华区", "Chenghua", "core"),
    # suburban (7)
    ("龙泉驿区", "Longquanyi", "suburban"),
    ("青白江区", "Qingbaijiang", "suburban"),
    ("新都区", "Xindu", "suburban"),
    ("温江区", "Wenjiang", "suburban"),
    ("双流区", "Shuangliu", "suburban"),
    ("郫都区", "Pidu", "suburban"),
    ("新津区", "Xinjin", "suburban"),
    # outer (8)
    ("简阳市", "Jianyang", "outer"),
    ("都江堰市", "Dujiangyan", "outer"),
    ("彭州市", "Pengzhou", "outer"),
    ("邛崃市", "Qionglai", "outer"),
    ("崇州市", "Chongzhou", "outer"),
    ("金堂县", "Jintang", "outer"),
    ("大邑县", "Dayi", "outer"),
    ("蒲江县", "Pujiang", "outer"),
]
DISTRICTS = [d[0] for d in DISTRICT_SPECS]

HISTORIC_LOWRISE_CENTERS_LONLAT = [
    (104.05079, 30.66592),  # 宽窄巷子
    (104.07018, 30.67784),  # 文殊院
    (104.02619, 30.66261),  # 杜甫草堂
    (104.04518, 30.65007),  # 武侯祠
    (104.04018, 30.66405),  # 青羊宫
    (104.08126, 30.65630),  # 太古里
    (104.01029, 30.68423),  # 金沙遗址
]

METRO_LINE_SPECS = {
    "1": ("成都地铁1号线", "#2f6b8a", True),
    "2": ("成都地铁2号线", "#c46c50", True),
    "3": ("成都地铁3号线", "#b86b86", False),
    "4": ("成都地铁4号线", "#4d8c6a", False),
    "5": ("成都地铁5号线", "#94699e", False),
    "6": ("成都地铁6号线", "#8c744c", False),
    "7": ("成都地铁7号线(环线)", "#4b959e", True),
    "8": ("成都地铁8号线", "#8aa358", False),
    "9": ("成都地铁9号线", "#b88a48", False),
    "10": ("成都地铁10号线", "#4e73a8", False),
    "13": ("成都地铁13号线", "#76909c", False),
    "17": ("成都地铁17号线", "#708a7e", False),
    "18": ("成都地铁18号线", "#3a7d7c", True),
    "19": ("成都地铁19号线", "#587d99", False),
    "27": ("成都地铁27号线", "#7e8fa3", False),
    "30": ("成都地铁30号线", "#a6856c", False),
    "S3": ("成都轨道交通S3线(资阳线)", "#5d917e", True),
    "T2": ("成都有轨电车蓉2号线", "#8f9a6b", False),
    "MTR": ("都江堰M-TR有轨电车", "#688e7c", False),
}

to_local = Transformer.from_crs("EPSG:4326", PROJ_STR, always_xy=True)
to_wgs84 = Transformer.from_crs(PROJ_STR, "EPSG:4326", always_xy=True)
to_moll = Transformer.from_crs("EPSG:4326", MOLL_STR, always_xy=True)


def lonlat_to_xz(lon, lat):
    e, n = to_local.transform(lon, lat)
    return e / METRES_PER_UNIT, -n / METRES_PER_UNIT


def load_landmark_seeds():
    js = """
const esbuild = require('esbuild');
const out = esbuild.buildSync({
  entryPoints: ['src/config/landmarks.ts'],
  bundle: false, write: false, format: 'cjs', platform: 'node'
});
const m = { exports: {} };
new Function('exports', 'module', out.outputFiles[0].text)(m.exports, m);
console.log(JSON.stringify(m.exports.LANDMARK_SEEDS));
"""
    res = subprocess.run(["node", "-e", js], capture_output=True, text=True, check=True)
    return json.loads(res.stdout)


def ensure_overture_cache():
    required = [
        "overture_cd_division.parquet",
        "overture_cd_water.parquet",
        "overture_cd_land_use.parquet",
        "overture_cd_segment.parquet",
        "overture_cd_building_osm.parquet",
        "overture_cd_building_part.parquet",
        "overture_cd_building_zenodo_urban.parquet",
    ]
    missing = [f for f in required if not os.path.exists(os.path.join(CACHE_DIR, f))]
    if missing:
        raise FileNotFoundError(f"Missing cached V2 parquet inputs in {CACHE_DIR}: {missing}")
    return "2026-11-18.0"


def load_cop90_tiles():
    tiles = {}
    for lat0 in (29, 30, 31):
        for lon0 in (101, 102, 103, 104):
            path = os.path.join(CACHE_DIR, f"cop90_N{lat0}_E{lon0}.tif")
            if os.path.exists(path):
                with tifffile.TiffFile(path) as tf:
                    tiles[(lat0, lon0)] = tf.asarray().astype(np.float32)
    return tiles


def sample_cop90_scalar(tiles, lon, lat):
    c_global = lon * 1200.0
    r_global = -lat * 1200.0
    c0 = int(math.floor(c_global))
    r0 = int(math.floor(r_global))
    fc = c_global - c0
    fr = r_global - r0

    def get_px(cg, rg):
        lon0 = cg // 1200
        lat0 = (-rg - 1) // 1200
        arr = tiles.get((lat0, lon0))
        if arr is None:
            return None
        col = cg - lon0 * 1200
        row = rg + (lat0 + 1) * 1200
        if row < 0 or row >= 1200 or col < 0 or col >= 1200:
            return None
        return float(arr[row, col])

    vals = []
    weights = []
    for dc, wc in ((0, 1.0 - fc), (1, fc)):
        for dr, wr in ((0, 1.0 - fr), (1, fr)):
            v = get_px(c0 + dc, r0 + dr)
            if v is not None and not math.isnan(v):
                vals.append(v)
                weights.append(wc * wr)
    if not vals:
        return None
    wsum = sum(weights)
    if wsum <= 1e-9:
        return sum(vals) / len(vals)
    return sum(v * w for v, w in zip(vals, weights)) / wsum


def sample_cop90_array(tiles, lons, lats):
    out = np.full(lons.shape, np.nan, dtype=np.float32)
    lon0_arr = np.floor(lons).astype(np.int32)
    lat0_arr = np.floor(lats).astype(np.int32)
    for (t_lat, t_lon), arr in tiles.items():
        mask = (lon0_arr == t_lon) & (lat0_arr == t_lat)
        if not np.any(mask):
            continue
        col = (lons[mask] - t_lon) * 1200.0
        row = ((t_lat + 1.0) - lats[mask]) * 1200.0
        c0 = np.clip(np.floor(col).astype(np.int32), 0, 1198)
        r0 = np.clip(np.floor(row).astype(np.int32), 0, 1198)
        fc = np.clip(col - c0, 0.0, 1.0)
        fr = np.clip(row - r0, 0.0, 1.0)
        v = (
            arr[r0, c0] * (1.0 - fc) * (1.0 - fr)
            + arr[r0, c0 + 1] * fc * (1.0 - fr)
            + arr[r0 + 1, c0] * (1.0 - fc) * fr
            + arr[r0 + 1, c0 + 1] * fc * fr
        )
        out[mask] = v
    return out


def morphological_filter_2d(grid, radius, mode):
    pad = np.pad(grid, radius, mode="edge")
    h, w = grid.shape
    acc = None
    for dy in range(2 * radius + 1):
        for dx in range(2 * radius + 1):
            sl = pad[dy : dy + h, dx : dx + w]
            if acc is None:
                acc = sl.copy()
            elif mode == "min":
                acc = np.minimum(acc, sl)
            else:
                acc = np.maximum(acc, sl)
    return acc


def box_smooth_2d(grid, radius=1):
    pad = np.pad(grid, radius, mode="edge")
    h, w = grid.shape
    acc = np.zeros_like(grid, dtype=np.float64)
    n = (2 * radius + 1) ** 2
    for dy in range(2 * radius + 1):
        for dx in range(2 * radius + 1):
            acc += pad[dy : dy + h, dx : dx + w]
    return (acc / n).astype(np.float32)


class TerrainModel:
    def __init__(self, cols, rows, min_x, max_x, min_z, max_z, elev_m):
        self.cols = cols
        self.rows = rows
        self.min_x = float(min_x)
        self.max_x = float(max_x)
        self.min_z = float(min_z)
        self.max_z = float(max_z)
        self.elev_m = elev_m.astype(np.float32)
        self.y_grid = (self.elev_m - PLAIN_DATUM_METERS) / METRES_PER_UNIT
        self.dx = (self.max_x - self.min_x) / (self.cols - 1)
        self.dz = (self.max_z - self.min_z) / (self.rows - 1)

    def sample_y(self, x, z):
        fx = (x - self.min_x) / self.dx
        fz = (z - self.min_z) / self.dz
        ix = max(0, min(self.cols - 2, int(math.floor(fx))))
        iz = max(0, min(self.rows - 2, int(math.floor(fz))))
        u = max(0.0, min(1.0, fx - ix))
        v = max(0.0, min(1.0, fz - iz))
        y00 = float(self.y_grid[iz, ix])
        y10 = float(self.y_grid[iz, ix + 1])
        y01 = float(self.y_grid[iz + 1, ix])
        y11 = float(self.y_grid[iz + 1, ix + 1])
        if u + v <= 1.0:
            return (1.0 - u - v) * y00 + v * y01 + u * y10
        return (1.0 - v) * y10 + (1.0 - u) * y01 + (u + v - 1.0) * y11

    def sample_y_vec(self, xs, zs):
        fx = (xs - self.min_x) / self.dx
        fz = (zs - self.min_z) / self.dz
        ix = np.clip(np.floor(fx).astype(np.int32), 0, self.cols - 2)
        iz = np.clip(np.floor(fz).astype(np.int32), 0, self.rows - 2)
        u = np.clip(fx - ix, 0.0, 1.0)
        v = np.clip(fz - iz, 0.0, 1.0)
        y00 = self.y_grid[iz, ix]
        y10 = self.y_grid[iz, ix + 1]
        y01 = self.y_grid[iz + 1, ix]
        y11 = self.y_grid[iz + 1, ix + 1]
        upper = (u + v) <= 1.0
        out = np.empty_like(xs, dtype=np.float32)
        out[upper] = (
            (1.0 - u[upper] - v[upper]) * y00[upper]
            + v[upper] * y01[upper]
            + u[upper] * y10[upper]
        )
        out[~upper] = (
            (1.0 - v[~upper]) * y10[~upper]
            + (1.0 - u[~upper]) * y01[~upper]
            + (u[~upper] + v[~upper] - 1.0) * y11[~upper]
        )
        return out


def signed_area_x_negz(pts):
    x = pts[:, 0]
    nz = -pts[:, 1]
    return 0.5 * float(np.sum(x * np.roll(nz, -1) - np.roll(x, -1) * nz))


def orient_ring_x_negz(ring_xz, want_ccw=True):
    pts = np.asarray(ring_xz, dtype=np.float64)
    if len(pts) > 1 and np.allclose(pts[0], pts[-1], atol=1e-9):
        pts = pts[:-1]
    if len(pts) < 3:
        return None
    area = signed_area_x_negz(pts)
    if abs(area) < 1e-9:
        return None
    if want_ccw and area < 0:
        pts = pts[::-1].copy()
    elif not want_ccw and area > 0:
        pts = pts[::-1].copy()
    return pts


def geom_wkb_to_local_polys(wkb_bytes, simplify_m=0.0):
    geom = shapely.from_wkb(wkb_bytes)
    if geom is None or geom.is_empty:
        return []
    if not geom.is_valid:
        geom = shapely.make_valid(geom)

    def tf_coords(coords):
        arr = np.asarray(coords, dtype=np.float64)
        e, n = to_local.transform(arr[:, 0], arr[:, 1])
        return np.column_stack([e / METRES_PER_UNIT, -n / METRES_PER_UNIT])

    polys = []
    parts = [geom] if geom.geom_type == "Polygon" else (list(geom.geoms) if hasattr(geom, "geoms") else [])
    for g in parts:
        if g.geom_type != "Polygon" or g.is_empty:
            continue
        ext = tf_coords(g.exterior.coords)
        holes = [tf_coords(r.coords) for r in g.interiors if len(r.coords) >= 4]
        lp = Polygon(ext, holes)
        if not lp.is_valid:
            lp = lp.buffer(0)
        if lp.is_empty:
            continue
        if simplify_m > 0:
            lp = lp.simplify(simplify_m / METRES_PER_UNIT, preserve_topology=True)
        if lp.geom_type == "Polygon":
            polys.append(lp)
        elif lp.geom_type == "MultiPolygon":
            polys.extend(list(lp.geoms))
    return polys


def project_geom_to_xz(geom):
    if not geom.is_valid:
        geom = shapely.make_valid(geom)

    def _tf(xy):
        e, n = to_local.transform(xy[:, 0], xy[:, 1])
        return np.column_stack([e / METRES_PER_UNIT, -n / METRES_PER_UNIT])

    out = shapely.transform(geom, _tf)
    if not out.is_valid:
        out = out.buffer(0)
    return out


def triangulate_polygon_xz(poly):
    ext = orient_ring_x_negz(poly.exterior.coords, want_ccw=True)
    if ext is None:
        return None, None
    rings_list = [ext]
    ring_ends = [len(ext)]
    for hole in poly.interiors:
        hr = orient_ring_x_negz(hole.coords, want_ccw=False)
        if hr is not None:
            rings_list.append(hr)
            ring_ends.append(ring_ends[-1] + len(hr))
    verts_xz = np.vstack(rings_list)
    verts_ear = np.column_stack([verts_xz[:, 0], -verts_xz[:, 1]]).astype(np.float64)
    tris = earcut.triangulate_float64(verts_ear, np.array(ring_ends, dtype=np.uint32))
    if len(tris) < 3:
        return None, None
    tris_2d = tris.reshape(-1, 3).copy()
    verts_f32 = verts_xz.astype(np.float32)
    p0 = verts_f32[tris_2d[:, 0]]
    p1 = verts_f32[tris_2d[:, 1]]
    p2 = verts_f32[tris_2d[:, 2]]
    ny = (p1[:, 1] - p0[:, 1]) * (p2[:, 0] - p0[:, 0]) - (p1[:, 0] - p0[:, 0]) * (p2[:, 1] - p0[:, 1])
    keep = np.abs(ny) > 1e-9
    tris_2d = tris_2d[keep]
    ny = ny[keep]
    if len(tris_2d) == 0:
        return None, None
    flip = ny < 0.0
    if np.any(flip):
        tris_2d[flip, 1], tris_2d[flip, 2] = tris_2d[flip, 2].copy(), tris_2d[flip, 1].copy()
    return verts_f32, tris_2d.ravel().astype(np.uint32)


def build_ribbon_mesh(polylines_xz, half_width, max_seg_len, terrain, y_offset):
    all_pos = []
    all_idx = []
    v_off = 0
    for pts in polylines_xz:
        if len(pts) < 2:
            continue
        sub = [pts[0]]
        for i in range(1, len(pts)):
            p0 = pts[i - 1]
            p1 = pts[i]
            d = math.hypot(p1[0] - p0[0], p1[1] - p0[1])
            if d < 1e-6:
                continue
            steps = max(1, int(math.ceil(d / max_seg_len)))
            for s in range(1, steps + 1):
                t = s / steps
                sub.append((p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t))
        if len(sub) < 2:
            continue
        arr = np.asarray(sub, dtype=np.float64)
        npts = len(arr)
        tangents = np.zeros_like(arr)
        tangents[1:-1] = arr[2:] - arr[:-2]
        tangents[0] = arr[1] - arr[0]
        tangents[-1] = arr[-1] - arr[-2]
        tlen = np.hypot(tangents[:, 0], tangents[:, 1])
        tlen = np.where(tlen < 1e-8, 1.0, tlen)
        tx = tangents[:, 0] / tlen
        tz = tangents[:, 1] / tlen
        nx = -tz * half_width
        nz = tx * half_width

        lx = arr[:, 0] - nx
        lz = arr[:, 1] - nz
        rx = arr[:, 0] + nx
        rz = arr[:, 1] + nz
        ly = terrain.sample_y_vec(lx, lz) + y_offset
        ry = terrain.sample_y_vec(rx, rz) + y_offset

        verts = np.empty((npts * 2, 3), dtype=np.float32)
        verts[0::2, 0] = lx
        verts[0::2, 1] = ly
        verts[0::2, 2] = lz
        verts[1::2, 0] = rx
        verts[1::2, 1] = ry
        verts[1::2, 2] = rz
        all_pos.append(verts)

        i_idx = np.arange(npts - 1, dtype=np.uint32)
        a = v_off + i_idx * 2
        b = a + 1
        c = a + 2
        d = a + 3
        tris_2d = np.column_stack([a, b, c, b, d, c]).reshape(-1, 3)
        # Ensure every ribbon triangle has upward (+Y) normal even at sharp hairpins
        local_t = tris_2d - v_off
        p0 = verts[local_t[:, 0]]
        p1 = verts[local_t[:, 1]]
        p2 = verts[local_t[:, 2]]
        ny = (p1[:, 2] - p0[:, 2]) * (p2[:, 0] - p0[:, 0]) - (p1[:, 0] - p0[:, 0]) * (p2[:, 2] - p0[:, 2])
        flip = ny < 0.0
        if np.any(flip):
            tris_2d[flip, 1], tris_2d[flip, 2] = tris_2d[flip, 2].copy(), tris_2d[flip, 1].copy()
        tris = tris_2d.ravel()
        all_idx.append(tris)
        v_off += npts * 2

    if not all_pos:
        return np.zeros((0, 3), dtype=np.float32), np.zeros((0,), dtype=np.uint32)
    return np.vstack(all_pos).astype(np.float32), np.concatenate(all_idx).astype(np.uint32)


def merge_simplify_lines(lines_xz, simp_m, min_len_u=0.40):
    if not lines_xz:
        return []
    mls = shapely.multilinestrings([LineString(ln) for ln in lines_xz if len(ln) >= 2])
    merged = shapely.line_merge(mls)
    parts = [merged] if merged.geom_type == "LineString" else (list(merged.geoms) if hasattr(merged, "geoms") else [])
    tol = simp_m / METRES_PER_UNIT
    out = []
    for g in parts:
        sg = g.simplify(tol, preserve_topology=False) if tol > 0 else g
        coords = list(sg.coords)
        if len(coords) >= 2 and sg.length > min_len_u:
            out.append([(float(p[0]), float(p[1])) for p in coords])
    return out


def main():
    t_start = time.time()
    os.makedirs(OUT_DIR, exist_ok=True)
    os.makedirs(CHUNK_DIR, exist_ok=True)

    if not os.path.exists(GHSL_TIF):
        with zipfile.ZipFile(GHSL_ZIP) as zf:
            for name in zf.namelist():
                if name.endswith(".tif"):
                    zf.extract(name, CACHE_DIR)

    release = ensure_overture_cache()
    landmarks_seed = load_landmark_seeds()
    cop_tiles = load_cop90_tiles()

    con = duckdb.connect()
    con.execute("INSTALL spatial; LOAD spatial;")

    # 1. Municipal Boundary & 20 District Polygons
    div_rows = con.execute(
        f"""
        SELECT subtype, name, ST_AsWKB(geometry)
        FROM '{os.path.join(CACHE_DIR, "overture_cd_division.parquet")}'
        """
    ).fetchall()

    cd_poly_xz = None
    district_polys_xz = {}
    for stype, dname, wkb in div_rows:
        g = shapely.from_wkb(wkb)
        g_xz = project_geom_to_xz(g)
        if stype == "county":
            cd_poly_xz = g_xz
        elif stype == "localadmin" and dname in DISTRICTS:
            district_polys_xz[dname] = g_xz

    assert cd_poly_xz is not None, "Missing 成都市 county polygon"
    assert len(district_polys_xz) == 20, f"Expected 20 districts, got {len(district_polys_xz)}"

    cd_carve_xz = cd_poly_xz.buffer(0.6)
    municipal_area_km2 = round(cd_poly_xz.area * (METRES_PER_UNIT ** 2) / 1e6, 2)
    cd_min_x, cd_min_z, cd_max_x, cd_max_z = cd_poly_xz.bounds
    pad_u = 2.0
    min_x = cd_min_x - pad_u
    max_x = cd_max_x + pad_u
    min_z = cd_min_z - pad_u
    max_z = cd_max_z + pad_u
    bbox_area_km2 = ((max_x - min_x) * METRES_PER_UNIT / 1000.0) * (
        (max_z - min_z) * METRES_PER_UNIT / 1000.0
    )

    # 2. Carved Municipal Terrain DEM (340 x 280)
    cols, rows = 340, 280
    xs_grid = np.linspace(min_x, max_x, cols)
    zs_grid = np.linspace(min_z, max_z, rows)
    gx_m, gz_m = np.meshgrid(xs_grid, zs_grid)
    lons_g, lats_g = to_wgs84.transform(gx_m * METRES_PER_UNIT, -gz_m * METRES_PER_UNIT)
    raw_elev = sample_cop90_array(cop_tiles, lons_g, lats_g)
    raw_elev = np.where(np.isnan(raw_elev), PLAIN_DATUM_METERS, raw_elev).astype(np.float32)

    opened = morphological_filter_2d(morphological_filter_2d(raw_elev, 2, "min"), 2, "max")
    opened_smooth = box_smooth_2d(opened, 1)
    blend_t = np.clip((raw_elev - 570.0) / 50.0, 0.0, 1.0)
    clean_elev = (opened_smooth * (1.0 - blend_t) + raw_elev * blend_t).astype(np.float32)

    # Anchor Xiling Snow Mountain Daxuetang (5364m) inside Dayi County on nearest carved grid vertex
    xiling_lon, xiling_lat = 102.9975, 30.7742
    xiling_x, xiling_z = lonlat_to_xz(xiling_lon, xiling_lat)
    in_cd_mask = shapely.contains_xy(cd_carve_xz, gx_m.ravel(), gz_m.ravel()).reshape((rows, cols))
    d2_xiling = np.where(in_cd_mask, (gx_m - xiling_x) ** 2 + (gz_m - xiling_z) ** 2, 1e18)
    xi_r, xi_c = np.unravel_index(int(np.argmin(d2_xiling)), d2_xiling.shape)
    clean_elev[xi_r, xi_c] = max(float(clean_elev[xi_r, xi_c]), 5364.0)
    xiling_peak_x = float(gx_m[xi_r, xi_c])
    xiling_peak_z = float(gz_m[xi_r, xi_c])

    water_rows = con.execute(
        f"""
        SELECT name, subtype, class, ST_AsWKB(geometry)
        FROM '{os.path.join(CACHE_DIR, "overture_cd_water.parquet")}'
    """
    ).fetchall()

    water_polys = []
    water_rivers = []
    major_lakes = []
    core_box_165 = Polygon([(-165, -165), (165, -165), (165, 165), (-165, 165)])
    core_box_260 = Polygon([(-260, -260), (260, -260), (260, 260), (-260, 260)])
    major_river_names = (
        "锦江", "府河", "南河", "沙河", "清水河", "摸底河", "磨底河",
        "东风渠", "毗河", "杨柳河", "走马河", "江安河", "金马河", "鹿溪河",
        "岷江", "沱江", "青白江", "白沫江", "斜江河", "绛溪河", "蒲江", "鸭子河",
    )

    for wname, subtype, wclass, wkb in water_rows:
        geom = shapely.from_wkb(wkb)
        if geom is None or geom.is_empty:
            continue
        if geom.geom_type in ("Polygon", "MultiPolygon"):
            lps = geom_wkb_to_local_polys(wkb, simplify_m=0.0)
            for lp in lps:
                in_core = core_box_165.intersects(lp)
                simp_m = 2.5 if in_core else 22.0
                lp = lp.simplify(simp_m / METRES_PER_UNIT, preserve_topology=True)
                if lp.is_empty:
                    continue
                parts = [lp] if lp.geom_type == "Polygon" else (list(lp.geoms) if hasattr(lp, "geoms") else [])
                for sp in parts:
                    if sp.geom_type != "Polygon" or sp.is_empty:
                        continue
                    area_km2 = sp.area * (METRES_PER_UNIT ** 2) / 1e6
                    min_km2 = 0.00025 if in_core else (0.0012 if wname else 0.0030)
                    if area_km2 < min_km2:
                        continue
                    is_lake = False
                    if area_km2 > 0.15 and subtype != "river":
                        perim_u = sp.length
                        compactness = (4.0 * math.pi * sp.area) / max(perim_u * perim_u, 1e-6)
                        if (
                            subtype in ("lake", "reservoir")
                            or (wname and ("湖" in wname or "水库" in wname or ("江" not in wname and "河" not in wname)))
                            or compactness > 0.12
                        ):
                            is_lake = True
                    if is_lake:
                        bminx, bminz, bmaxx, bmaxz = sp.bounds
                        sx = np.linspace(bminx, bmaxx, 12)
                        sz = np.linspace(bminz, bmaxz, 12)
                        sxx, szz = np.meshgrid(sx, sz)
                        mask_in = shapely.contains_xy(sp, sxx.ravel(), szz.ravel())
                        if np.any(mask_in):
                            fx = np.clip(
                                ((sxx.ravel()[mask_in] - min_x) / (max_x - min_x)) * (cols - 1),
                                0,
                                cols - 1,
                            )
                            fz = np.clip(
                                ((szz.ravel()[mask_in] - min_z) / (max_z - min_z)) * (rows - 1),
                                0,
                                rows - 1,
                            )
                            vals = clean_elev[np.round(fz).astype(int), np.round(fx).astype(int)]
                            lake_elev = float(np.percentile(vals, 25))
                        else:
                            cx_l, cz_l = sp.centroid.x, sp.centroid.y
                            ix = int(np.clip(round(((cx_l - min_x) / (max_x - min_x)) * (cols - 1)), 0, cols - 1))
                            iz = int(np.clip(round(((cz_l - min_z) / (max_z - min_z)) * (rows - 1)), 0, rows - 1))
                            lake_elev = float(clean_elev[iz, ix])
                        major_lakes.append((sp, lake_elev))
                        water_polys.append((sp, lake_elev))
                    else:
                        water_polys.append((sp, None))
        elif geom.geom_type in ("LineString", "MultiLineString"):
            is_major_stream = False
            half_w_m = 6.0
            if subtype == "river":
                is_major_stream = True
                half_w_m = 16.0
            elif wname and any(k in wname for k in major_river_names):
                is_major_stream = True
                half_w_m = 8.0 if "河" in wname or "渠" in wname else 13.0
            if is_major_stream:
                lines = [geom] if geom.geom_type == "LineString" else list(geom.geoms)
                for ln in lines:
                    arr = np.asarray(ln.coords, dtype=np.float64)
                    e, n = to_local.transform(arr[:, 0], arr[:, 1])
                    xz = np.column_stack([e / METRES_PER_UNIT, -n / METRES_PER_UNIT])
                    in_core = core_box_165.intersects(LineString(xz))
                    ll = LineString(xz).simplify((4.0 if in_core else 24.0) / METRES_PER_UNIT)
                    if ll.length > (0.5 if in_core else 1.5):
                        buf = ll.buffer(half_w_m / METRES_PER_UNIT, cap_style=2, join_style=2)
                        if buf.geom_type == "Polygon":
                            water_rivers.append((buf, None))
                        elif buf.geom_type == "MultiPolygon":
                            for bp in buf.geoms:
                                water_rivers.append((bp, None))

    if major_lakes:
        lake_geoms = [lk[0] for lk in major_lakes]
        lake_tree = STRtree(lake_geoms)
        grid_pts = shapely.points(gx_m.ravel(), gz_m.ravel())
        hits = lake_tree.query(grid_pts, predicate="within")
        flat_elev = clean_elev.ravel()
        for p_idx, l_idx in zip(hits[0], hits[1]):
            flat_elev[p_idx] = major_lakes[l_idx][1] - 1.5
        clean_elev = flat_elev.reshape((rows, cols))

    terrain = TerrainModel(cols, rows, min_x, max_x, min_z, max_z, clean_elev)

    # Carve strictly to 成都市 polygon (+0.6 units buffer)
    full_pos = np.empty((rows * cols, 3), dtype=np.float32)
    full_pos[:, 0] = gx_m.ravel()
    full_pos[:, 1] = terrain.y_grid.ravel()
    full_pos[:, 2] = gz_m.ravel()
    full_elev = clean_elev.ravel().astype(np.float32)

    ix_g, iz_g = np.meshgrid(
        np.arange(cols - 1, dtype=np.uint32), np.arange(rows - 1, dtype=np.uint32)
    )
    v00 = (iz_g * cols + ix_g).ravel()
    v10 = v00 + 1
    v01 = v00 + cols
    v11 = v01 + 1
    all_top_tris = np.column_stack([v00, v01, v10, v10, v01, v11]).reshape(-1, 3)
    tri_cx = (full_pos[all_top_tris[:, 0], 0] + full_pos[all_top_tris[:, 1], 0] + full_pos[all_top_tris[:, 2], 0]) / 3.0
    tri_cz = (full_pos[all_top_tris[:, 0], 2] + full_pos[all_top_tris[:, 1], 2] + full_pos[all_top_tris[:, 2], 2]) / 3.0
    keep_tri_mask = shapely.contains_xy(cd_carve_xz, tri_cx, tri_cz)
    kept_tris = all_top_tris[keep_tri_mask]

    used_v, inverse_idx = np.unique(kept_tris.ravel(), return_inverse=True)
    t_pos = full_pos[used_v]
    t_elev = full_elev[used_v]
    t_idx_top = inverse_idx.astype(np.uint32)

    terrain_min_elev = float(t_elev.min())
    terrain_max_elev = float(t_elev.max())
    print(
        f"Carved Terrain {cols}x{rows}: V_top={len(t_pos)}, T_top={len(kept_tris)}, "
        f"elev [{terrain_min_elev:.1f}m .. {terrain_max_elev:.1f}m], lakes={len(major_lakes)}"
    )

    # Vertical museum plinth skirt along simplified outer 成都市 boundary ring (tolerance=1.2, y=-2.2)
    main_cd_poly = max(cd_poly_xz.geoms, key=lambda g: g.area) if cd_poly_xz.geom_type == "MultiPolygon" else cd_poly_xz
    simp_cd_poly = main_cd_poly.simplify(1.2, preserve_topology=True)
    if simp_cd_poly.geom_type == "MultiPolygon":
        simp_cd_poly = max(simp_cd_poly.geoms, key=lambda g: g.area)
    skirt_ring_raw = orient_ring_x_negz(simp_cd_poly.exterior.coords, want_ccw=True)

    skirt_ring_sub = []
    m_raw = len(skirt_ring_raw)
    for i in range(m_raw):
        p0 = skirt_ring_raw[i]
        p1 = skirt_ring_raw[(i + 1) % m_raw]
        skirt_ring_sub.append((float(p0[0]), float(p0[1])))
        d = math.hypot(p1[0] - p0[0], p1[1] - p0[1])
        steps = max(1, int(math.ceil(d / 5.0)))
        for s in range(1, steps):
            t = s / steps
            skirt_ring_sub.append((float(p0[0] + (p1[0] - p0[0]) * t), float(p0[1] + (p1[1] - p0[1]) * t)))

    skirt_y = -2.2
    skirt_elev = PLAIN_DATUM_METERS + skirt_y * METRES_PER_UNIT
    ms = len(skirt_ring_sub)
    sk_arr = np.asarray(skirt_ring_sub, dtype=np.float64)
    sk_top_y = terrain.sample_y_vec(sk_arr[:, 0], sk_arr[:, 1])
    sk_top_pos = np.column_stack([sk_arr[:, 0], sk_top_y, sk_arr[:, 1]]).astype(np.float32)
    sk_bot_pos = np.column_stack([sk_arr[:, 0], np.full((ms,), skirt_y), sk_arr[:, 1]]).astype(np.float32)
    sk_top_elev = (PLAIN_DATUM_METERS + sk_top_y * METRES_PER_UNIT).astype(np.float32)
    sk_bot_elev = np.full((ms,), skirt_elev, dtype=np.float32)

    sv_top_off = len(t_pos)
    sv_bot_off = sv_top_off + ms
    k = np.arange(ms, dtype=np.uint32)
    k_next = (k + 1) % ms
    ti0 = sv_top_off + k
    ti1 = sv_top_off + k_next
    bi0 = sv_bot_off + k
    bi1 = sv_bot_off + k_next
    skirt_idx = np.column_stack([ti0, bi0, ti1, ti1, bi0, bi1]).ravel().astype(np.uint32)

    terrain_pos = np.vstack([t_pos, sk_top_pos, sk_bot_pos]).astype(np.float32)
    terrain_elev = np.concatenate([t_elev, sk_top_elev, sk_bot_elev]).astype(np.float32)
    terrain_idx = np.concatenate([t_idx_top, skirt_idx]).astype(np.uint32)

    # Build districtPolygons summary & miniMap.chengduBoundary
    district_summaries = []
    district_poly_list = []
    for did, (dname, den, dtier) in enumerate(DISTRICT_SPECS):
        dp = district_polys_xz[dname]
        district_poly_list.append(dp)
        d_area = round(dp.area * (METRES_PER_UNIT ** 2) / 1e6, 2)
        rep = dp.representative_point() if not dp.contains(dp.centroid) else dp.centroid
        dcx, dcz = float(rep.x), float(rep.y)
        dgy = terrain.sample_y(dcx, dcz)
        b0, b1, b2, b3 = dp.bounds
        dp_simp = dp.simplify(1.8, preserve_topology=True)
        parts = [dp_simp] if dp_simp.geom_type == "Polygon" else (list(dp_simp.geoms) if hasattr(dp_simp, "geoms") else [])
        rings_out = []
        for part in parts:
            if part.geom_type != "Polygon" or part.area * (METRES_PER_UNIT ** 2) / 1e6 < 0.1:
                continue
            coords = [[round(float(p[0]), 2), round(float(p[1]), 2)] for p in part.exterior.coords]
            if len(coords) >= 4:
                rings_out.append(coords)
        district_summaries.append({
            "id": did,
            "name": dname,
            "en": den,
            "areaKm2": d_area,
            "center": [round(dcx, 2), round(dcz, 2)],
            "groundY": round(float(dgy), 3),
            "bounds": [round(b0, 2), round(b1, 2), round(b2, 2), round(b3, 2)],
            "rings": rings_out,
            "tier": dtier,
        })

    cd_minimap_simp = main_cd_poly.simplify(1.8, preserve_topology=True)
    cd_minimap_parts = [cd_minimap_simp] if cd_minimap_simp.geom_type == "Polygon" else list(cd_minimap_simp.geoms)
    chengdu_boundary_minimap = [
        [[round(float(p[0]), 2), round(float(p[1]), 2)] for p in g.exterior.coords]
        for g in cd_minimap_parts
        if g.geom_type == "Polygon" and len(g.exterior.coords) >= 4
    ]

    # District Borders Mesh (deduplicated shared internal edges, width=0.45, <=60m, y+0.032)
    border_lines = []
    for dp in district_poly_list:
        b = dp.boundary
        if b.geom_type == "LineString":
            border_lines.append(b)
        elif hasattr(b, "geoms"):
            border_lines.extend([g for g in b.geoms if g.geom_type == "LineString"])
    dedup_merged = shapely.line_merge(shapely.unary_union(border_lines))
    dedup_parts = [dedup_merged] if dedup_merged.geom_type == "LineString" else (list(dedup_merged.geoms) if hasattr(dedup_merged, "geoms") else [])
    border_polylines = []
    for g in dedup_parts:
        sg = g.simplify(0.60, preserve_topology=False)
        if len(sg.coords) >= 2 and sg.length > 0.3:
            border_polylines.append([(float(p[0]), float(p[1])) for p in sg.coords])
    district_borders_pos, district_borders_idx = build_ribbon_mesh(
        border_polylines, 0.225, 0.60, terrain, 0.032
    )

    # 3. Water Mesh (clipped to carved Chengdu)
    all_water_items = water_polys + water_rivers
    w_pos_list = []
    w_idx_list = []
    wv_off = 0
    water_count = 0
    for lp, flat_elev in all_water_items:
        if not cd_carve_xz.contains(lp):
            lp = lp.intersection(cd_carve_xz)
            if lp.is_empty:
                continue
        sub_lps = [lp] if lp.geom_type == "Polygon" else (list(lp.geoms) if hasattr(lp, "geoms") else [])
        for slp in sub_lps:
            in_core = core_box_165.intersects(slp)
            min_a_m2 = 2500.0 if in_core else 25000.0
            if slp.geom_type != "Polygon" or slp.area * (METRES_PER_UNIT ** 2) < min_a_m2:
                continue
            v_xz, tris = triangulate_polygon_xz(slp)
            if v_xz is None:
                continue
            if flat_elev is not None:
                wy = np.full(
                    (len(v_xz),),
                    (flat_elev - PLAIN_DATUM_METERS) / METRES_PER_UNIT + 0.008,
                    dtype=np.float32,
                )
            else:
                wy = terrain.sample_y_vec(v_xz[:, 0], v_xz[:, 1]) + 0.008
            pos3 = np.column_stack([v_xz[:, 0], wy, v_xz[:, 1]]).astype(np.float32)
            w_pos_list.append(pos3)
            w_idx_list.append(tris + wv_off)
            wv_off += len(v_xz)
            water_count += 1
    water_pos = np.vstack(w_pos_list) if w_pos_list else np.zeros((0, 3), dtype=np.float32)
    water_idx = np.concatenate(w_idx_list) if w_idx_list else np.zeros((0,), dtype=np.uint32)

    # 4. Park Mesh
    park_lu_rows = con.execute(
        f"""
        SELECT ST_AsWKB(geometry)
        FROM '{os.path.join(CACHE_DIR, "overture_cd_land_use.parquet")}'
        WHERE subtype IN ('park', 'recreation', 'horticulture', 'golf')
           OR class IN ('park', 'garden', 'golf_course', 'grass', 'recreation_ground')
    """
    ).fetchall()
    park_lc_rows = []

    p_pos_list = []
    p_idx_list = []
    pv_off = 0
    park_count = 0
    park_inputs = [(wkb, False) for (wkb,) in park_lu_rows] + [(wkb, True) for (wkb,) in park_lc_rows]
    for wkb, is_lc in park_inputs:
        for raw_lp in geom_wkb_to_local_polys(wkb, simplify_m=0.0):
            if not cd_carve_xz.intersects(raw_lp):
                continue
            if not cd_carve_xz.contains(raw_lp):
                raw_lp = raw_lp.intersection(cd_carve_xz)
                if raw_lp.is_empty:
                    continue
            in_core = core_box_260.intersects(raw_lp)
            if is_lc:
                simp_m = 45.0 if in_core else 70.0
                min_area_m2 = 60000.0 if in_core else 110000.0
            else:
                simp_m = 9.0 if in_core else 28.0
                min_area_m2 = 7500.0 if in_core else 50000.0
            lp = raw_lp.simplify(simp_m / METRES_PER_UNIT, preserve_topology=True)
            sub_lps = [lp] if lp.geom_type == "Polygon" else (list(lp.geoms) if hasattr(lp, "geoms") else [])
            for slp in sub_lps:
                area_m2 = slp.area * (METRES_PER_UNIT ** 2)
                if slp.geom_type != "Polygon" or area_m2 < min_area_m2 or area_m2 > 3_500_000.0:
                    continue
                v_xz, tris = triangulate_polygon_xz(slp)
                if v_xz is None:
                    continue
                py = terrain.sample_y_vec(v_xz[:, 0], v_xz[:, 1]) + 0.004
                if float(py.max() - py.min()) > 0.25 or float(py.max()) > 2.2:
                    continue
                p_pos_list.append(np.column_stack([v_xz[:, 0], py, v_xz[:, 1]]).astype(np.float32))
                p_idx_list.append(tris + pv_off)
                pv_off += len(v_xz)
                park_count += 1
    park_pos = np.vstack(p_pos_list) if p_pos_list else np.zeros((0, 3), dtype=np.float32)
    park_idx = np.concatenate(p_idx_list) if p_idx_list else np.zeros((0,), dtype=np.uint32)

    # 5. Roads, Greenway, MiniMap, Metro
    seg_rows = con.execute(
        f"""
        SELECT subtype, class, name,
               list_transform(connectors, lambda c: c.connector_id),
               ST_AsWKB(geometry)
        FROM '{os.path.join(CACHE_DIR, "overture_cd_segment.parquet")}'
        WHERE subtype IN ('road', 'rail')
    """
    ).fetchall()

    fourth_ring_lines = []
    third_ring_lines = []
    second_outer_ring_lines = []
    central_axis_road_segs_xz = []
    roads_ring_core_lines = []
    roads_ring_outer_lines = []
    roads_art_core_lines = []
    roads_art_outer_lines = []
    roads_street_core_lines = []
    roads_street_outer_lines = []
    greenway_lines = []
    subway_raw = []

    def wkb_line_to_xz(wkb, simp_m=2.0):
        g = shapely.from_wkb(wkb)
        if g is None or g.is_empty:
            return []
        lines = [g] if g.geom_type == "LineString" else (list(g.geoms) if hasattr(g, "geoms") else [])
        out = []
        for ln in lines:
            arr = np.asarray(ln.coords, dtype=np.float64)
            e, n = to_local.transform(arr[:, 0], arr[:, 1])
            xz = np.column_stack([e / METRES_PER_UNIT, -n / METRES_PER_UNIT])
            geom_ln = LineString(xz)
            if simp_m > 0:
                geom_ln = geom_ln.simplify(simp_m / METRES_PER_UNIT)
            if not cd_carve_xz.contains(geom_ln):
                geom_ln = geom_ln.intersection(cd_carve_xz)
                if geom_ln.is_empty:
                    continue
            sub_lns = [geom_ln] if geom_ln.geom_type == "LineString" else (list(geom_ln.geoms) if hasattr(geom_ln, "geoms") else [])
            for sln in sub_lns:
                if sln.geom_type != "LineString":
                    continue
                pts = list(sln.coords)
                if len(pts) >= 2:
                    out.append([(float(p[0]), float(p[1])) for p in pts])
        return out

    road_seg_count = 0
    for subtype, sclass, sname, cids, wkb in seg_rows:
        if subtype == "rail":
            if sclass in ("subway", "tram"):
                lines = wkb_line_to_xz(wkb, simp_m=5.0)
                subway_raw.append((sname, cids or [], lines, sclass))
            continue

        if (
            subtype == "road"
            and sname
            and "辅" not in sname
            and sname in (
                "成德大道", "北星大道", "北星大道一段",
                "人民北路", "人民中路三段", "人民中路二段", "人民中路一段",
                "人民南路一段", "人民南路二段", "人民南路三段", "人民南路四段",
                "人民南路四段 - Renminnanlu 4 Duan",
                "天府大道北段", "天府大道中段", "天府大道南段",
                "天府大道南一段", "天府大道南二段", "天府大道南三段", "天府大道南四段",
            )
        ):
            for ln in wkb_line_to_xz(wkb, simp_m=2.0):
                ls = LineString(ln)
                c = ls.centroid
                if -5.0 <= c.x <= 110.0 and not ("天府大道北段" in sname and c.y < -150.0):
                    central_axis_road_segs_xz.append(ls)

        if sclass in ("motorway", "trunk"):
            raw_lines = wkb_line_to_xz(wkb, simp_m=5.0)
            for ln in raw_lines:
                cx_l, cz_l = ln[len(ln) // 2]
                if abs(cx_l) <= 180 and abs(cz_l) <= 180:
                    roads_ring_core_lines.append(ln)
                else:
                    roads_ring_outer_lines.append(ln)
                road_seg_count += 1
            if sname and ("四环" in sname or "绕城" in sname) and sclass == "motorway":
                fourth_ring_lines.extend(raw_lines)
            if sname and "三环" in sname and sclass == "trunk" and "辅" not in sname:
                third_ring_lines.extend(raw_lines)
            if sname and "六环" in sname and sclass == "motorway":
                second_outer_ring_lines.extend(raw_lines)
        elif sclass in ("primary", "secondary"):
            raw_lines = wkb_line_to_xz(wkb, simp_m=8.0)
            for ln in raw_lines:
                cx_l, cz_l = ln[len(ln) // 2]
                if abs(cx_l) <= 260 and abs(cz_l) <= 260:
                    roads_art_core_lines.append(ln)
                else:
                    roads_art_outer_lines.append(ln)
                road_seg_count += 1
        elif sclass == "tertiary":
            raw_lines = wkb_line_to_xz(wkb, simp_m=18.0)
            for ln in raw_lines:
                cx_l, cz_l = ln[len(ln) // 2]
                if abs(cx_l) <= 260 and abs(cz_l) <= 260:
                    roads_street_core_lines.append(ln)
                else:
                    roads_street_outer_lines.append(ln)
                road_seg_count += 1
        elif sclass == "residential":
            raw_lines = wkb_line_to_xz(wkb, simp_m=18.0)
            for ln in raw_lines:
                cx_l, cz_l = ln[len(ln) // 2]
                if abs(cx_l) <= 260 and abs(cz_l) <= 260:
                    roads_street_core_lines.append(ln)
                    road_seg_count += 1

        if sname and "绿道" in sname:
            greenway_lines.extend(wkb_line_to_xz(wkb, simp_m=5.0))

    def build_radial_ring(lines_list, num_bins=180):
        if not lines_list:
            return []
        bins = defaultdict(list)
        for ln in lines_list:
            for px, pz in ln:
                ang = (math.degrees(math.atan2(pz, px)) + 360.0) % 360.0
                b = int(ang / (360.0 / num_bins)) % num_bins
                bins[b].append((px, pz))
        ring = []
        for b in range(num_bins):
            if bins[b]:
                ax = sum(p[0] for p in bins[b]) / len(bins[b])
                az = sum(p[1] for p in bins[b]) / len(bins[b])
                ring.append((round(ax, 2), round(az, 2)))
        if len(ring) >= 12:
            ring.append(ring[0])
            return ring
        return []

    fourth_ring_poly_pts = build_radial_ring(fourth_ring_lines, 180)
    fourth_ring_area_km2 = round(Polygon(fourth_ring_poly_pts).area * (METRES_PER_UNIT ** 2) / 1e6, 2) if fourth_ring_poly_pts else 0.0
    if fourth_ring_poly_pts:
        greenway_lines.append(fourth_ring_poly_pts)
        ring_buf = LineString(fourth_ring_poly_pts).buffer(6.0)
        for subtype, sclass, sname, cids, wkb in seg_rows:
            if subtype == "road" and sclass == "cycleway":
                for ln in wkb_line_to_xz(wkb, simp_m=5.0):
                    if ring_buf.intersects(Point(ln[0])):
                        greenway_lines.append(ln)

    third_ring_pts = build_radial_ring(third_ring_lines, 120)
    second_outer_ring_pts = build_radial_ring(second_outer_ring_lines, 144)

    jinjiang_minimap = []
    for wname, subtype, wclass, wkb in water_rows:
        if wname and any(k in wname for k in ("锦江", "府河", "南河", "岷江", "金马河", "沱江")):
            g = shapely.from_wkb(wkb)
            if g and g.geom_type in ("LineString", "MultiLineString"):
                for ln in wkb_line_to_xz(wkb, simp_m=30.0):
                    jinjiang_minimap.append([[round(p[0], 2), round(p[1], 2)] for p in ln])
                    if any(k in wname for k in ("锦江", "府河", "南河")):
                        greenway_lines.append(ln)

    lq_greenway_lonlat = [
        (104.34, 30.82), (104.33, 30.72), (104.32, 30.63), (104.316, 30.578),
        (104.289, 30.501), (104.270, 30.425), (104.253, 30.354), (104.265, 30.295),
    ]
    greenway_lines.append([lonlat_to_xz(lo, la) for lo, la in lq_greenway_lonlat])

    # Authentic 3D North-South Central Axis (~82-85 km inside Chengdu, 150 km Metro Axis)
    axis_anchors_ll = [
        (104.1560, 31.0050),  # 北延至德阳界外延 (for clean municipal clip)
        (104.1480, 30.9850),  # 德阳界附近 (成德大道)
        (104.1365, 30.9200),  # 成德大道新都段
        (104.0880, 30.8400),  # 成德大道/北星大道衔接
        (104.0733, 30.7690),  # 凤凰山 (北星大道轴线)
        (104.0730, 30.7280),  # 露天音乐公园 (北星大道轴线)
        (104.0714, 30.6980),  # 成都站
        (104.0660, 30.6780),  # 人民北路/人民中路
        (104.0633, 30.6598),  # 天府广场 0 km 原点
        (104.0636, 30.6519),  # 锦江宾馆
        (104.0640, 30.6442),  # 华西坝
        (104.0655, 30.6083),  # 成都南站
        (104.0665, 30.5818),  # 金融城天府双塔
        (104.0666, 30.5714),  # 环球中心/SKP
        (104.0667, 30.5586),  # 世纪城
        (104.0670, 30.5495),  # 欧洲中心
        (104.0690, 30.4567),  # 麓湖
        (104.0698, 30.4299),  # 天府之檐/西博城
        (104.0698, 30.3910),  # 兴隆湖
        (104.0698, 30.2540),  # 眉山仁寿界
        (104.0698, 30.2400),  # 南界外延 (for clean municipal clip)
    ]
    axis_anchors_xz = [lonlat_to_xz(lo, la) for lo, la in axis_anchors_ll]
    axis_origin_xz = lonlat_to_xz(104.0633, 30.6598)
    anchor_line = LineString(axis_anchors_xz)
    n_raw_axis = max(10, int(math.ceil(anchor_line.length / 2.0)))
    raw_axis_pts = [anchor_line.interpolate(d) for d in np.linspace(0.0, anchor_line.length, n_raw_axis + 1)]
    axis_seg_tree = STRtree(central_axis_road_segs_xz) if central_axis_road_segs_xz else None
    snapped_axis = []
    for i_ax, pt in enumerate(raw_axis_pts):
        if math.hypot(pt.x - axis_origin_xz[0], pt.y - axis_origin_xz[1]) < 0.8:
            snapped_axis.append(axis_origin_xz)
            continue
        p_prev = raw_axis_pts[max(0, i_ax - 1)]
        p_next = raw_axis_pts[min(len(raw_axis_pts) - 1, i_ax + 1)]
        tx, tz = p_next.x - p_prev.x, p_next.y - p_prev.y
        tlen = math.hypot(tx, tz) or 1.0
        tx, tz = tx / tlen, tz / tlen
        cands = []
        if axis_seg_tree is not None:
            for h_idx in axis_seg_tree.query(pt.buffer(3.5), predicate="intersects"):
                seg = central_axis_road_segs_xz[h_idx]
                np_pt = seg.interpolate(seg.project(pt))
                dist = pt.distance(np_pt)
                if dist <= 3.5:
                    c0, c1 = seg.coords[0], seg.coords[-1]
                    sx, sz = c1[0] - c0[0], c1[1] - c0[1]
                    slen = math.hypot(sx, sz)
                    if slen > 1e-4 and abs((sx * tx + sz * tz) / slen) >= 0.7:
                        cands.append((dist, np_pt.x, np_pt.y))
        if cands:
            cands.sort()
            min_d = cands[0][0]
            near = [c for c in cands if c[0] <= min_d + 0.35]
            snapped_axis.append((sum(c[1] for c in near) / len(near), sum(c[2] for c in near) / len(near)))
        else:
            snapped_axis.append((pt.x, pt.y))

    axis_arr = np.array(snapped_axis, dtype=np.float64)
    for _ in range(3):
        nxt = axis_arr.copy()
        for i_ax in range(1, len(axis_arr) - 1):
            if math.hypot(axis_arr[i_ax, 0] - axis_origin_xz[0], axis_arr[i_ax, 1] - axis_origin_xz[1]) < 0.8:
                continue
            nxt[i_ax] = 0.25 * axis_arr[i_ax - 1] + 0.5 * axis_arr[i_ax] + 0.25 * axis_arr[i_ax + 1]
        axis_arr = nxt

    clipped_axis = LineString([tuple(p) for p in axis_arr]).intersection(cd_poly_xz)
    if clipped_axis.geom_type == "MultiLineString":
        clipped_axis = max(clipped_axis.geoms, key=lambda g: g.length)
    axis_total_len_u = clipped_axis.length
    origin_d_u = clipped_axis.project(Point(axis_origin_xz))
    n_north = max(1, int(round(origin_d_u / 2.0)))
    n_south = max(1, int(round((axis_total_len_u - origin_d_u) / 2.0)))
    sample_ds = list(np.linspace(0.0, origin_d_u, n_north + 1)) + list(
        np.linspace(origin_d_u, axis_total_len_u, n_south + 1)[1:]
    )
    central_axis_points = []
    for d_u in sample_ds:
        spt = clipped_axis.interpolate(float(d_u))
        sy = terrain.sample_y(spt.x, spt.y) + 0.06
        skm = (float(d_u) - origin_d_u) * (METRES_PER_UNIT / 1000.0)
        central_axis_points.append([round(spt.x, 2), round(sy, 3), round(spt.y, 2), round(skm, 2)])

    o_pt = clipped_axis.interpolate(origin_d_u)
    o_y = terrain.sample_y(o_pt.x, o_pt.y) + 0.06
    origin_pos_3d = [round(o_pt.x, 2), round(o_y, 3), round(o_pt.y, 2)]

    milestone_defs = [
        ("deyang-border", "↑ 北延至德阳 · 德阳界", "north", "北延线直抵德阳 · 全轴 150 km"),
        ("phoenix-mile", "凤凰山体育公园", (104.07588, 30.76913), None),
        ("music-park-mile", "成都露天音乐公园", (104.07617, 30.72853), None),
        ("north-station-mile", "成都站 · 北门户", (104.07141, 30.69804), None),
        ("origin-tianfu", "天府广场 · 0 km 原点", (104.0633, 30.6598), "千年城心 · 全球最长城市中轴零点"),
        ("south-station-mile", "成都南站", (104.06604, 30.60827), None),
        ("financial-city-mile", "金融城天府双塔", (104.0674, 30.5818), None),
        ("global-skp-mile", "环球中心 · SKP", (104.0666, 30.5714), None),
        ("luhu-mile", "麓湖生态城", (104.06521, 30.45666), None),
        ("eaves-wciec-mile", "天府之檐 · 西博城", (104.0757, 30.42987), None),
        ("xinglong-mile", "兴隆湖科学城", (104.10656, 30.38837), None),
        ("meishan-border", "↓ 南延至眉山仁寿 · 眉山界", "south", "南延线直抵眉山/仁寿 · 全轴 150 km"),
    ]
    axis_milestones = []
    for mid, mlabel, mloc, mnote in milestone_defs:
        if mloc == "north":
            md = 0.0
        elif mloc == "south":
            md = axis_total_len_u
        else:
            mx, mz = lonlat_to_xz(mloc[0], mloc[1])
            md = clipped_axis.project(Point(mx, mz))
        mpt = clipped_axis.interpolate(md)
        my = terrain.sample_y(mpt.x, mpt.y) + 0.06
        mkm = round((md - origin_d_u) * (METRES_PER_UNIT / 1000.0), 2)
        m_item = {
            "id": mid,
            "label": mlabel,
            "km": 0.0 if mid == "origin-tianfu" else mkm,
            "worldPos": [round(mpt.x, 2), round(my, 3), round(mpt.y, 2)],
        }
        if mnote:
            m_item["note"] = mnote
        axis_milestones.append(m_item)

    central_axis_data = {
        "totalMetroKm": 150,
        "chengduSegmentKm": round(axis_total_len_u * (METRES_PER_UNIT / 1000.0), 2),
        "originPos": origin_pos_3d,
        "points": central_axis_points,
        "milestones": axis_milestones,
    }
    mini_indices = np.linspace(0, len(central_axis_points) - 1, min(61, len(central_axis_points)), dtype=int)
    tianfu_axis_pts = [
        [central_axis_points[idx_m][0], central_axis_points[idx_m][2]]
        for idx_m in mini_indices
    ]

    def concat_meshes(pair_a, pair_b):
        pa, ia = pair_a
        pb, ib = pair_b
        if len(pa) == 0:
            return pb, ib
        if len(pb) == 0:
            return pa, ia
        return np.vstack([pa, pb]).astype(np.float32), np.concatenate([ia, ib + len(pa)]).astype(np.uint32)

    roads_ring_core = merge_simplify_lines(roads_ring_core_lines, 12.0, 0.4)
    roads_ring_outer = merge_simplify_lines(roads_ring_outer_lines, 24.0, 0.8)
    roads_ring_pos, roads_ring_idx = concat_meshes(
        build_ribbon_mesh(roads_ring_core, 0.17, 6.00, terrain, 0.022),
        build_ribbon_mesh(roads_ring_outer, 0.21, 10.00, terrain, 0.022),
    )

    roads_art_core = merge_simplify_lines(roads_art_core_lines, 26.0, 0.8)
    roads_art_outer = merge_simplify_lines(roads_art_outer_lines, 50.0, 1.5)
    roads_art_pos, roads_art_idx = concat_meshes(
        build_ribbon_mesh(roads_art_core, 0.085, 12.00, terrain, 0.016),
        build_ribbon_mesh(roads_art_outer, 0.095, 14.00, terrain, 0.016),
    )

    roads_st_core = merge_simplify_lines(roads_street_core_lines, 36.0, 1.2)
    roads_st_outer = merge_simplify_lines(roads_street_outer_lines, 75.0, 2.0)
    roads_st_pos, roads_st_idx = concat_meshes(
        build_ribbon_mesh(roads_st_core, 0.0375, 16.00, terrain, 0.010),
        build_ribbon_mesh(roads_st_outer, 0.045, 18.00, terrain, 0.010),
    )

    greenway_merged = merge_simplify_lines(greenway_lines, 10.0)
    greenway_pos, greenway_idx = build_ribbon_mesh(greenway_merged, 0.21, 2.00, terrain, 0.024)

    def parse_line_key(name, sclass):
        if not name:
            return None
        if "资阳线" in name or "S3" in name:
            return "S3"
        if "蓉2" in name:
            return "T2"
        if "M-TR" in name:
            return "MTR"
        for k in sorted(METRO_LINE_SPECS.keys(), key=lambda s: -len(s)):
            if f"{k}号线" in name or f"Line {k}" in name:
                return k
        return None

    conn_to_segs = defaultdict(list)
    seg_keys = []
    for idx_s, (sname, cids, lines, sclass) in enumerate(subway_raw):
        lk = parse_line_key(sname, sclass)
        seg_keys.append(lk)
        for cid in cids:
            conn_to_segs[cid].append(idx_s)

    q = deque(i for i, k in enumerate(seg_keys) if k is not None)
    while q:
        cur = q.popleft()
        lk = seg_keys[cur]
        for cid in subway_raw[cur][1]:
            for nb in conn_to_segs[cid]:
                if seg_keys[nb] is None:
                    seg_keys[nb] = lk
                    q.append(nb)

    line_groups = defaultdict(list)
    for idx_s, (_, _, lines, _) in enumerate(subway_raw):
        lk = seg_keys[idx_s] or "other"
        for ln in lines:
            line_groups[lk].append(LineString(ln))

    metro_lines_out = []
    total_metro_segs = 0
    ordered_keys = [k for k in METRO_LINE_SPECS.keys() if k in line_groups]
    if "other" in line_groups:
        ordered_keys.append("other")

    for lk in ordered_keys:
        if lk in METRO_LINE_SPECS:
            lname, color, is_key = METRO_LINE_SPECS[lk]
            lid = f"line-{lk.lower()}"
        else:
            lname, color, is_key = "其余线路 / 在建延伸", "#7a8584", False
            lid = "line-other"
        merged = linemerge(unary_union(line_groups[lk]))
        mls = (
            [merged]
            if merged.geom_type == "LineString"
            else (list(merged.geoms) if hasattr(merged, "geoms") else [])
        )
        segs_3d = []
        for ml in mls:
            simp = ml.simplify(10.0 / METRES_PER_UNIT)
            coords = list(simp.coords)
            if len(coords) < 2:
                continue
            sub = [coords[0]]
            for i in range(1, len(coords)):
                p0, p1 = coords[i - 1], coords[i]
                d = math.hypot(p1[0] - p0[0], p1[1] - p0[1])
                steps = max(1, int(math.ceil(d / 0.8)))
                for s in range(1, steps + 1):
                    t = s / steps
                    sub.append((p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t))
            pts3 = [
                [round(px, 3), round(terrain.sample_y(px, pz) + 0.028, 3), round(pz, 3)]
                for px, pz in sub
            ]
            segs_3d.append(pts3)
            total_metro_segs += 1
        if segs_3d:
            metro_lines_out.append(
                {
                    "id": lid,
                    "name": lname,
                    "color": color,
                    "isKey": is_key,
                    "segments": segs_3d,
                }
            )

    metro_payload = {"lines": metro_lines_out, "totalSegments": total_metro_segs}
    metro_gz_bytes = gzip.compress(
        json.dumps(metro_payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8"),
        compresslevel=9,
    )
    with open(os.path.join(OUT_DIR, "metro.json.gz"), "wb") as f:
        f.write(metro_gz_bytes)

    # 6. Distant Western Sichuan Horizon Mesh (ZERO overlap with Dayi/Pengzhou)
    angle_steps = 256
    radial_steps = 52
    az_degs = np.linspace(218.0, 354.0, angle_steps)
    r_ms = np.geomspace(55000.0, 265000.0, radial_steps)

    az_grid, r_grid = np.meshgrid(az_degs, r_ms, indexing="ij")
    az_rad = np.radians(az_grid)
    h_east_m = r_grid * np.sin(az_rad)
    h_north_m = r_grid * np.cos(az_rad)
    h_lons, h_lats = to_wgs84.transform(h_east_m, h_north_m)

    h_elev = sample_cop90_array(cop_tiles, h_lons, h_lats)
    for dlon in (-0.003, 0.003):
        for dlat in (-0.003, 0.003):
            nb = sample_cop90_array(cop_tiles, h_lons + dlon, h_lats + dlat)
            h_elev = np.where(
                (~np.isnan(nb)) & (np.isnan(h_elev) | (nb > 2200.0)),
                np.fmax(np.nan_to_num(h_elev, nan=490.0), nb),
                h_elev,
            )
    h_elev = np.where(np.isnan(h_elev), PLAIN_DATUM_METERS, h_elev).astype(np.float32)

    h_x = (h_east_m / METRES_PER_UNIT).astype(np.float32)
    h_z = (-h_north_m / METRES_PER_UNIT).astype(np.float32)
    h_dist_m = np.hypot(h_east_m, h_north_m)
    h_drop_m = 0.86 * (h_dist_m ** 2) / 12742018.0
    h_y_raw = ((h_elev - PLAIN_DATUM_METERS - h_drop_m) / METRES_PER_UNIT).astype(np.float32)

    cd_buf_4 = cd_poly_xz.buffer(40.0)
    cd_buf_12 = cd_poly_xz.buffer(120.0)
    h_x_flat = h_x.ravel()
    h_z_flat = h_z.ravel()
    in_12 = shapely.contains_xy(cd_buf_12, h_x_flat, h_z_flat)
    h_y_flat = h_y_raw.ravel().copy()
    for idx_v in np.where(in_12)[0]:
        d_u = cd_poly_xz.distance(Point(float(h_x_flat[idx_v]), float(h_z_flat[idx_v])))
        t = max(0.0, min(1.0, (d_u - 40.0) / 80.0))
        t_sm = t * t * (3.0 - 2.0 * t)
        h_y_flat[idx_v] = -2.2 * (1.0 - t_sm) + h_y_flat[idx_v] * t_sm
    h_y = h_y_flat.reshape(h_x.shape)

    ext_peaks_def = [
        ("gongga", "贡嘎雪山 · 主峰", "MT. GONGGA", 101.8791, 29.5959, 7556.0, "snow"),
        ("siguniang", "四姑娘山 · 幺妹峰", "MT. SIGUNIANG", 102.9020, 31.1064, 6250.0, "snow"),
        ("jiuding", "九顶山 · 狮子王峰", "MT. JIUDING", 103.8450, 31.5330, 4989.0, "snow"),
    ]
    peaks_manifest = []
    for pid, pname, pen, plon, plat, pelev, pkind in ext_peaks_def:
        pe, pn = to_local.transform(plon, plat)
        pd_m = math.hypot(pe, pn)
        paz = (math.degrees(math.atan2(pe, pn)) + 360.0) % 360.0
        drop_m = 0.86 * (pd_m ** 2) / 12742018.0
        px = pe / METRES_PER_UNIT
        pz = -pn / METRES_PER_UNIT
        py = (pelev - PLAIN_DATUM_METERS - drop_m) / METRES_PER_UNIT
        app_deg = math.degrees(math.atan2(pelev - PLAIN_DATUM_METERS - drop_m, pd_m))

        ai = int(np.argmin(np.abs(az_degs - paz)))
        ri = int(np.argmin(np.abs(r_ms - pd_m)))
        h_x[ai, ri] = px
        h_z[ai, ri] = pz
        h_y[ai, ri] = py
        h_dist_m[ai, ri] = pd_m
        h_elev[ai, ri] = pelev

        peaks_manifest.append(
            {
                "id": pid,
                "name": pname,
                "en": pen,
                "elevM": pelev,
                "distKm": round(pd_m / 1000.0, 2),
                "azimuthDeg": round(paz, 2),
                "apparentAngleDeg": round(app_deg, 3),
                "worldPos": [round(px, 3), round(py, 3), round(pz, 3)],
                "kind": pkind,
                "insideChengdu": False,
            }
        )

    xl_e = xiling_peak_x * METRES_PER_UNIT
    xl_n = -xiling_peak_z * METRES_PER_UNIT
    xl_d_m = math.hypot(xl_e, xl_n)
    xl_az = (math.degrees(math.atan2(xl_e, xl_n)) + 360.0) % 360.0
    xl_drop_m = 0.86 * (xl_d_m ** 2) / 12742018.0
    xl_y = (5364.0 - PLAIN_DATUM_METERS) / METRES_PER_UNIT
    peaks_manifest.insert(
        1,
        {
            "id": "xiling",
            "name": "西岭雪山 · 大雪塘",
            "en": "XILING DAXUETANG",
            "elevM": 5364.0,
            "distKm": round(xl_d_m / 1000.0, 2),
            "azimuthDeg": round(xl_az, 2),
            "apparentAngleDeg": round(math.degrees(math.atan2(5364.0 - PLAIN_DATUM_METERS - xl_drop_m, xl_d_m)), 3),
            "worldPos": [round(xiling_peak_x, 3), round(xl_y, 3), round(xiling_peak_z, 3)],
            "kind": "snow",
            "insideChengdu": True,
        },
    )

    lq_lon, lq_lat = 104.2892, 30.5008
    lq_elev = float(sample_cop90_scalar(cop_tiles, lq_lon, lq_lat) or 1041.0)
    lq_e, lq_n = to_local.transform(lq_lon, lq_lat)
    lq_d = math.hypot(lq_e, lq_n)
    lq_az = (math.degrees(math.atan2(lq_e, lq_n)) + 360.0) % 360.0
    lq_drop = 0.86 * (lq_d ** 2) / 12742018.0
    lq_x, lq_z = lq_e / METRES_PER_UNIT, -lq_n / METRES_PER_UNIT
    lq_y = terrain.sample_y(lq_x, lq_z)
    peaks_manifest.append(
        {
            "id": "longquan-crest",
            "name": "龙泉山 · 主脊",
            "en": "LONGQUANSHAN CREST",
            "elevM": round(lq_elev, 1),
            "distKm": round(lq_d / 1000.0, 2),
            "azimuthDeg": round(lq_az, 2),
            "apparentAngleDeg": round(
                math.degrees(math.atan2(lq_elev - PLAIN_DATUM_METERS - lq_drop, lq_d)), 3
            ),
            "worldPos": [round(lq_x, 3), round(lq_y, 3), round(lq_z, 3)],
            "kind": "east",
            "insideChengdu": True,
        }
    )

    h_dist_km = (h_dist_m / 1000.0).astype(np.float32)
    h_pos_all = np.column_stack([h_x.ravel(), h_y.ravel(), h_z.ravel()]).astype(np.float32)
    h_elev_all = h_elev.ravel().astype(np.float32)
    h_dist_all = h_dist_km.ravel().astype(np.float32)

    ai_g, ri_g = np.meshgrid(
        np.arange(angle_steps - 1, dtype=np.uint32),
        np.arange(radial_steps - 1, dtype=np.uint32),
        indexing="ij",
    )
    hv00 = (ai_g * radial_steps + ri_g).ravel()
    hv10 = hv00 + radial_steps
    hv01 = hv00 + 1
    hv11 = hv10 + 1
    h_tris_all = np.column_stack([hv00, hv10, hv01, hv10, hv11, hv01]).reshape(-1, 3)
    ht_cx = (h_pos_all[h_tris_all[:, 0], 0] + h_pos_all[h_tris_all[:, 1], 0] + h_pos_all[h_tris_all[:, 2], 0]) / 3.0
    ht_cz = (h_pos_all[h_tris_all[:, 0], 2] + h_pos_all[h_tris_all[:, 1], 2] + h_pos_all[h_tris_all[:, 2], 2]) / 3.0
    h_keep = ~shapely.contains_xy(cd_buf_4, ht_cx, ht_cz)
    h_tris_kept = h_tris_all[h_keep]

    hp0 = h_pos_all[h_tris_kept[:, 0]]
    hp1 = h_pos_all[h_tris_kept[:, 1]]
    hp2 = h_pos_all[h_tris_kept[:, 2]]
    h_ny = (hp1[:, 2] - hp0[:, 2]) * (hp2[:, 0] - hp0[:, 0]) - (hp1[:, 0] - hp0[:, 0]) * (hp2[:, 2] - hp0[:, 2])
    h_flip = h_ny < 0.0
    if np.any(h_flip):
        h_tris_kept[h_flip, 1], h_tris_kept[h_flip, 2] = h_tris_kept[h_flip, 2].copy(), h_tris_kept[h_flip, 1].copy()

    h_used_v, h_inv = np.unique(h_tris_kept.ravel(), return_inverse=True)
    h_pos = h_pos_all[h_used_v]
    h_elev_flat = h_elev_all[h_used_v]
    h_dist_flat = h_dist_all[h_used_v]
    h_idx = h_inv.astype(np.uint32)

    # 6. Pack core.bin.gz
    core_buffers = []
    core_meshes_meta = []
    cur_off = 0

    def append_core(name, fmt, pos, idx, elev=None, dist=None):
        nonlocal cur_off
        v_cnt = int(len(pos))
        i_cnt = int(len(idx))
        pos_q = pos.astype(np.float32).copy()
        idx_q = idx.astype(np.uint32).copy()
        if v_cnt > 0:
            pos_q[:, 0] = np.round(pos_q[:, 0] * 512.0) / 512.0
            pos_q[:, 2] = np.round(pos_q[:, 2] * 512.0) / 512.0
            if fmt in ("terrain", "horizon"):
                pos_q[:, 1] = np.round(pos_q[:, 1] * 512.0) / 512.0
            if i_cnt >= 3 and name != "terrain":
                tris_q = idx_q.reshape(-1, 3)
                p0 = pos_q[tris_q[:, 0]]
                p1 = pos_q[tris_q[:, 1]]
                p2 = pos_q[tris_q[:, 2]]
                ny = (p1[:, 2] - p0[:, 2]) * (p2[:, 0] - p0[:, 0]) - (p1[:, 0] - p0[:, 0]) * (p2[:, 2] - p0[:, 2])
                flip = ny < 0.0
                if np.any(flip):
                    tris_q[flip, 1], tris_q[flip, 2] = tris_q[flip, 2].copy(), tris_q[flip, 1].copy()
                    idx_q = tris_q.ravel()
        chunks = [pos_q.tobytes()]
        if fmt in ("terrain", "horizon"):
            chunks.append(elev.astype(np.float32).tobytes())
        if fmt == "horizon":
            chunks.append(dist.astype(np.float32).tobytes())
        chunks.append(idx_q.tobytes())
        blob = b"".join(chunks)
        core_meshes_meta.append(
            {
                "name": name,
                "offset": cur_off,
                "vertices": v_cnt,
                "indices": i_cnt,
                "format": fmt,
            }
        )
        core_buffers.append(blob)
        cur_off += len(blob)
        print(f"  Core mesh {name}: V={v_cnt}, I={i_cnt}, raw={len(blob)/1e6:.2f} MB")

    append_core("terrain", "terrain", terrain_pos, terrain_idx, elev=terrain_elev)
    append_core("water", "xyz", water_pos, water_idx)
    append_core("park", "xyz", park_pos, park_idx)
    append_core("roads_ring", "xyz", roads_ring_pos, roads_ring_idx)
    append_core("roads_arterial", "xyz", roads_art_pos, roads_art_idx)
    append_core("roads_street", "xyz", roads_st_pos, roads_st_idx)
    append_core("greenway", "xyz", greenway_pos, greenway_idx)
    append_core("district_borders", "xyz", district_borders_pos, district_borders_idx)
    append_core("horizon", "horizon", h_pos, h_idx, elev=h_elev_flat, dist=h_dist_flat)

    core_raw = b"".join(core_buffers)
    core_gz = gzip.compress(core_raw, compresslevel=9)
    with open(os.path.join(OUT_DIR, "core.bin.gz"), "wb") as f:
        f.write(core_gz)
    print(f"core.bin.gz written: raw={len(core_raw)/1e6:.2f} MB, gz={len(core_gz)/1e6:.2f} MB")

    if "--core-only" in sys.argv:
        m_path = os.path.join(OUT_DIR, "manifest.json")
        with open(m_path, "r", encoding="utf-8") as mf:
            m_old = json.load(mf)
        m_old["core"] = {
            "file": "core.bin.gz",
            "rawBytes": len(core_raw),
            "gzBytes": len(core_gz),
            "meshes": core_meshes_meta,
        }
        m_old["counts"]["park"] = park_count
        m_old["counts"]["roadSegments"] = road_seg_count
        with open(m_path, "w", encoding="utf-8") as mf:
            json.dump(m_old, mf, ensure_ascii=False, separators=(",", ":"))
        print(f"CORE-ONLY updated manifest.json (park={park_count}, roads={road_seg_count})")
        return

    # 7. Seismic Fault Lines
    longmen_lonlat = [
        (102.88, 30.25),
        (103.10, 30.48),
        (103.32, 30.72),
        (103.52, 30.95),
        (103.68, 31.18),
        (103.92, 31.42),
    ]
    longmen_pts = []
    for flon, flat in longmen_lonlat:
        fe, fn = to_local.transform(flon, flat)
        fx, fz = fe / METRES_PER_UNIT, -fn / METRES_PER_UNIT
        if cd_poly_xz.buffer(5.0).contains(Point(fx, fz)):
            fy = terrain.sample_y(fx, fz) + 0.25
        else:
            fd = math.hypot(fe, fn)
            felev = float(sample_cop90_scalar(cop_tiles, flon, flat) or 1500.0)
            fdrop = 0.86 * (fd ** 2) / 12742018.0
            fy = (felev - PLAIN_DATUM_METERS - fdrop) / METRES_PER_UNIT + 0.35
        longmen_pts.append([round(fx, 2), round(fy, 2), round(fz, 2)])

    longquan_fault_lonlat = [
        (104.24, 30.38),
        (104.27, 30.48),
        (104.29, 30.58),
        (104.32, 30.68),
        (104.34, 30.80),
    ]
    longquan_pts = []
    for flon, flat in longquan_fault_lonlat:
        fx, fz = lonlat_to_xz(flon, flat)
        fy = terrain.sample_y(fx, fz) + 0.08
        longquan_pts.append([round(fx, 2), round(fy, 2), round(fz, 2)])

    seismic_faults = [
        {
            "name": "龙门山断裂带",
            "note": "川西高原与成都平原分界逆冲断裂",
            "points": longmen_pts,
        },
        {
            "name": "龙泉山断裂带",
            "note": "成都平原东缘隆起构造带",
            "points": longquan_pts,
        },
    ]

    # 8. Landmarks Manifest
    landmarks_manifest = []
    lm_exclude_xz = []
    for lm in landmarks_seed:
        lx, lz = lonlat_to_xz(lm["coordinates"][0], lm["coordinates"][1])
        gy = terrain.sample_y(lx, lz)
        w_u = (lm["footprintSize"][0] * 0.5) / METRES_PER_UNIT
        d_u = (lm["footprintSize"][1] * 0.5) / METRES_PER_UNIT
        rot = lm.get("rotation", 0.0) or 0.0
        cr, sr = math.cos(rot), math.sin(rot)
        sample_ys = [gy]
        for sx in (-w_u, 0.0, w_u):
            for sz in (-d_u, 0.0, d_u):
                px = lx + sx * cr - sz * sr
                pz = lz + sx * sr + sz * cr
                sample_ys.append(terrain.sample_y(px, pz))
        min_fy = min(sample_ys)
        lm_out = dict(lm)
        lm_out["position"] = [round(lx, 4), round(lz, 4)]
        lm_out["groundY"] = round(gy, 4)
        lm_out["minFootprintY"] = round(min_fy, 4)
        landmarks_manifest.append(lm_out)
        lm_exclude_xz.append((lx, lz, (lm["excludeRadiusM"] / METRES_PER_UNIT) ** 2))

    # 9. Buildings: OSM + Curated Outer Zenodo Infill -> 10 x 8 Spatial Grid
    with tifffile.TiffFile(GHSL_TIF) as tf:
        ghsl_arr = tf.asarray()

    historic_centers_xz = [
        lonlat_to_xz(lon, lat) for lon, lat in HISTORIC_LOWRISE_CENTERS_LONLAT
    ]
    fourth_ring_geom = Polygon(fourth_ring_poly_pts) if fourth_ring_poly_pts else None
    district_tree = STRtree(district_poly_list)
    district_centers_xz = np.array([d["center"] for d in district_summaries], dtype=np.float64)

    osm_rows = con.execute(
        f"""
        SELECT name, height, num_floors, ST_AsWKB(geometry)
        FROM '{os.path.join(CACHE_DIR, "overture_cd_building_osm.parquet")}'
        WHERE has_parts IS NOT TRUE
        UNION ALL
        SELECT name, height, num_floors, ST_AsWKB(geometry)
        FROM '{os.path.join(CACHE_DIR, "overture_cd_building_part.parquet")}'
    """
    ).fetchall()

    zen_rows = con.execute(
        f"""
        SELECT approx_m2, ST_X(ST_Centroid(geometry)), ST_Y(ST_Centroid(geometry)), ST_AsWKB(geometry)
        FROM '{os.path.join(CACHE_DIR, "overture_cd_building_zenodo_urban.parquet")}'
        WHERE approx_m2 >= 240.0
        """
    ).fetchall()

    zen_arr = np.array([(r[1], r[2], r[0]) for r in zen_rows], dtype=np.float64)
    z_mx, z_my = to_moll.transform(zen_arr[:, 0], zen_arr[:, 1])
    z_gc = np.floor((z_mx - 8959000.0) / 100.0).astype(np.int32)
    z_gr = np.floor((4000000.0 - z_my) / 100.0).astype(np.int32)
    z_valid = (z_gr >= 0) & (z_gr < ghsl_arr.shape[0]) & (z_gc >= 0) & (z_gc < ghsl_arr.shape[1])
    z_gh_pt = np.zeros(len(zen_rows), dtype=np.float32)
    z_gh_pt[z_valid] = ghsl_arr[z_gr[z_valid], z_gc[z_valid]]
    z_gh_3x3 = z_gh_pt.copy()
    for dr in (-1, 0, 1):
        for dc in (-1, 0, 1):
            rr = np.clip(z_gr + dr, 0, ghsl_arr.shape[0] - 1)
            cc = np.clip(z_gc + dc, 0, ghsl_arr.shape[1] - 1)
            z_gh_3x3 = np.maximum(z_gh_3x3, np.where(z_valid, ghsl_arr[rr, cc], 0.0))

    m2_cut = 240.0
    for cand_cut in (240.0, 260.0, 280.0, 320.0):
        cnt_cand = int(np.sum((z_gh_3x3 >= 3.0) & (zen_arr[:, 2] >= cand_cut)))
        m2_cut = cand_cut
        if cnt_cand <= 85000:
            break
    zen_keep_idx = np.where((z_gh_3x3 >= 3.0) & (zen_arr[:, 2] >= m2_cut))[0]
    print(
        f"Processing {len(osm_rows)} OSM + {len(zen_keep_idx)}/{len(zen_rows)} curated Zenodo infill "
        f"(m2>={m2_cut:.0f}, ghsl_3x3>=3.0m)..."
    )

    grid_cols, grid_rows = 10, 8
    chunk_w = (max_x - min_x) / float(grid_cols)
    chunk_h = (max_z - min_z) / float(grid_rows)
    chunks_data = defaultdict(list)

    counts_tier = [0, 0, 0, 0]
    inside_fourth_ring = 0
    osm_count = 0
    infill_count = 0

    def assign_district_id(cx, cz):
        pt = Point(cx, cz)
        hits = district_tree.query(pt, predicate="intersects")
        if len(hits) > 0:
            return int(hits[0])
        d2 = (district_centers_xz[:, 0] - cx) ** 2 + (district_centers_xz[:, 1] - cz) ** 2
        return int(np.argmin(d2))

    def is_excluded_by_landmark(cx, cz):
        for lx, lz, r2 in lm_exclude_xz:
            if (cx - lx) ** 2 + (cz - lz) ** 2 <= r2:
                return True
        return False

    def clamp_anti_needle(poly, area_m2, height_m):
        if area_m2 < 120.0:
            mrr = poly.minimum_rotated_rectangle
            mcoords = list(mrr.exterior.coords)
            if len(mcoords) >= 4:
                s1 = math.hypot(mcoords[1][0] - mcoords[0][0], mcoords[1][1] - mcoords[0][1]) * METRES_PER_UNIT
                s2 = math.hypot(mcoords[2][0] - mcoords[1][0], mcoords[2][1] - mcoords[1][1]) * METRES_PER_UNIT
                min_side = max(2.0, min(s1, s2))
            else:
                min_side = math.sqrt(area_m2)
            height_m = max(6.0, min(height_m, 4.5 * min_side))
        return height_m

    def apply_historic_mask(cx, cz, height_m):
        for hx, hz in historic_centers_xz:
            if (cx - hx) ** 2 + (cz - hz) ** 2 <= 2.5 ** 2:
                return min(height_m, 12.0)
        return height_m

    for bname, h_tag, n_floors, wkb in osm_rows:
        polys = geom_wkb_to_local_polys(wkb, simplify_m=1.8)
        for poly in polys:
            area_m2 = poly.area * (METRES_PER_UNIT ** 2)
            if area_m2 < 12.0:
                continue
            if len(poly.interiors) > 0:
                kept_holes = [
                    h.coords for h in poly.interiors
                    if Polygon(h).area * (METRES_PER_UNIT ** 2) >= 120.0
                ]
                if len(kept_holes) != len(poly.interiors):
                    poly = Polygon(poly.exterior.coords, kept_holes)
            c = poly.centroid
            cx, cz = float(c.x), float(c.y)
            if cx < min_x or cx > max_x or cz < min_z or cz > max_z:
                continue
            if is_excluded_by_landmark(cx, cz):
                continue
            v_xz, roof_tris = triangulate_polygon_xz(poly)
            if v_xz is None:
                continue

            if h_tag is not None and 2.5 < float(h_tag) < 600.0:
                tier = 0
                height_m = float(h_tag)
            elif n_floors is not None and int(n_floors) > 0:
                tier = 1
                height_m = min(float(int(n_floors)) * 3.2, 450.0)
            else:
                blon, blat = to_wgs84.transform(cx * METRES_PER_UNIT, -cz * METRES_PER_UNIT)
                mx, my = to_moll.transform(blon, blat)
                gc = int((mx - 8959000.0) / 100.0)
                gr = int((4000000.0 - my) / 100.0)
                ghsl_h = 0.0
                if 0 <= gr < ghsl_arr.shape[0] and 0 <= gc < ghsl_arr.shape[1]:
                    ghsl_h = float(ghsl_arr[gr, gc])
                if ghsl_h >= 4.0:
                    tier = 2
                    height_m = apply_historic_mask(cx, cz, clamp_anti_needle(poly, area_m2, ghsl_h))
                else:
                    tier = 3
                    height_m = 12.0

            counts_tier[tier] += 1
            osm_count += 1
            if fourth_ring_geom is not None and fourth_ring_geom.contains(c):
                inside_fourth_ring += 1

            district_id = assign_district_id(cx, cz)
            gx = max(0, min(grid_cols - 1, int((cx - min_x) / chunk_w)))
            gz = max(0, min(grid_rows - 1, int((cz - min_z) / chunk_h)))

            chunks_data[(gx, gz)].append(
                {
                    "name": bname.strip() if isinstance(bname, str) and bname.strip() else None,
                    "cx": cx,
                    "cz": cz,
                    "heightM": height_m,
                    "tier": tier,
                    "districtId": district_id,
                    "poly": poly,
                    "roofXZ": v_xz,
                    "roofTris": roof_tris,
                }
            )

    for zi in zen_keep_idx:
        _, _, _, wkb = zen_rows[int(zi)]
        gh_pt = float(z_gh_pt[zi])
        gh_3 = float(z_gh_3x3[zi])
        polys = geom_wkb_to_local_polys(wkb, simplify_m=1.2)
        for poly in polys:
            area_m2 = poly.area * (METRES_PER_UNIT ** 2)
            if area_m2 < 120.0:
                continue
            c = poly.centroid
            cx, cz = float(c.x), float(c.y)
            if cx < min_x or cx > max_x or cz < min_z or cz > max_z:
                continue
            if is_excluded_by_landmark(cx, cz):
                continue
            v_xz, roof_tris = triangulate_polygon_xz(poly)
            if v_xz is None:
                continue
            tier = 2
            raw_h = gh_pt if gh_pt >= 4.0 else max(7.5, gh_3 * 1.35)
            height_m = apply_historic_mask(cx, cz, clamp_anti_needle(poly, area_m2, raw_h))

            counts_tier[tier] += 1
            infill_count += 1
            if fourth_ring_geom is not None and fourth_ring_geom.contains(c):
                inside_fourth_ring += 1

            district_id = assign_district_id(cx, cz)
            gx = max(0, min(grid_cols - 1, int((cx - min_x) / chunk_w)))
            gz = max(0, min(grid_rows - 1, int((cz - min_z) / chunk_h)))
            chunks_data[(gx, gz)].append(
                {
                    "name": None,
                    "cx": cx,
                    "cz": cz,
                    "heightM": height_m,
                    "tier": tier,
                    "districtId": district_id,
                    "poly": poly,
                    "roofXZ": v_xz,
                    "roofTris": roof_tris,
                }
            )

    for old_fn in os.listdir(CHUNK_DIR):
        if old_fn.endswith(".bin.gz"):
            os.remove(os.path.join(CHUNK_DIR, old_fn))

    chunk_coords = [
        (gx, gz)
        for gx in range(grid_cols)
        for gz in range(grid_rows)
        if len(chunks_data[(gx, gz)]) > 0
    ]
    chunk_coords.sort(
        key=lambda g: (min_x + (g[0] + 0.5) * chunk_w) ** 2
        + (min_z + (g[1] + 0.5) * chunk_h) ** 2
    )

    chunks_manifest = []
    for gx, gz in chunk_coords:
        bldgs = chunks_data[(gx, gz)]
        c_min_x = min_x + gx * chunk_w
        c_max_x = min_x + (gx + 1) * chunk_w
        c_min_z = min_z + gz * chunk_h
        c_max_z = min_z + (gz + 1) * chunk_h
        chunk_id = f"b_{gx}_{gz}"
        is_pinned = (
            c_max_x >= -160.0 and c_min_x <= 160.0 and c_max_z >= -160.0 and c_min_z <= 160.0
        )

        name_to_off = {}
        str_buf = bytearray()
        for b in bldgs:
            nm = b["name"]
            if nm and nm not in name_to_off:
                name_to_off[nm] = len(str_buf)
                str_buf.extend(nm.encode("utf-8"))
                str_buf.append(0)
        while len(str_buf) % 4 != 0:
            str_buf.append(0)
        string_table_bytes = len(str_buf)

        pos_list = []
        base_y_list = []
        meta_list = []
        idx_list = []
        tri_start = []
        bldg_meta_buf = bytearray()

        grid_dim = 32
        cell_lists = [[] for _ in range(grid_dim * grid_dim)]
        cell_max_y = np.full((grid_dim * grid_dim,), -1e9, dtype=np.float32)

        v_cursor = 0
        tri_cursor = 0
        chunk_max_y = -1e9

        for b_idx, b in enumerate(bldgs):
            tri_start.append(tri_cursor)
            cx, cz = b["cx"], b["cz"]
            base_y = terrain.sample_y(cx, cz)
            roof_xz = b["roofXZ"]
            roof_ys = terrain.sample_y_vec(roof_xz[:, 0], roof_xz[:, 1])
            skirt_y = float(np.min(roof_ys)) - 0.03
            roof_y = base_y + b["heightM"] / METRES_PER_UNIT
            chunk_max_y = max(chunk_max_y, roof_y)

            tier = b["tier"]
            facade_seed = (((int(abs(cx * 73856093)) ^ int(abs(cz * 19349663))) + b_idx) % 255) + 1

            n_roof_v = len(roof_xz)
            r_pos = np.empty((n_roof_v, 3), dtype=np.float32)
            r_pos[:, 0] = roof_xz[:, 0]
            r_pos[:, 1] = roof_y
            r_pos[:, 2] = roof_xz[:, 1]
            pos_list.append(r_pos)
            base_y_list.append(np.full((n_roof_v,), base_y, dtype=np.float32))
            r_meta = np.empty((n_roof_v, 4), dtype=np.uint8)
            r_meta[:, 0] = 255
            r_meta[:, 1] = 255
            r_meta[:, 2] = tier
            r_meta[:, 3] = 0
            meta_list.append(r_meta)
            idx_list.append(b["roofTris"] + v_cursor)
            v_cursor += n_roof_v
            tri_cursor += len(b["roofTris"]) // 3

            poly = b["poly"]
            rings = [orient_ring_x_negz(poly.exterior.coords, want_ccw=True)]
            for h in poly.interiors:
                hr = orient_ring_x_negz(h.coords, want_ccw=False)
                if hr is not None:
                    rings.append(hr)
            for ring in rings:
                if ring is None or len(ring) < 3:
                    continue
                m = len(ring)
                p0 = ring
                p1 = np.roll(ring, -1, axis=0)
                w_pos = np.empty((m * 4, 3), dtype=np.float32)
                w_pos[0::4, 0] = p0[:, 0]
                w_pos[0::4, 1] = skirt_y
                w_pos[0::4, 2] = p0[:, 1]
                w_pos[1::4, 0] = p1[:, 0]
                w_pos[1::4, 1] = skirt_y
                w_pos[1::4, 2] = p1[:, 1]
                w_pos[2::4, 0] = p1[:, 0]
                w_pos[2::4, 1] = roof_y
                w_pos[2::4, 2] = p1[:, 1]
                w_pos[3::4, 0] = p0[:, 0]
                w_pos[3::4, 1] = roof_y
                w_pos[3::4, 2] = p0[:, 1]
                pos_list.append(w_pos)
                base_y_list.append(np.full((m * 4,), base_y, dtype=np.float32))

                w_meta = np.empty((m * 4, 4), dtype=np.uint8)
                w_meta[0::4] = [0, 135, tier, facade_seed]
                w_meta[1::4] = [0, 135, tier, facade_seed]
                w_meta[2::4] = [255, 245, tier, facade_seed]
                w_meta[3::4] = [255, 245, tier, facade_seed]
                meta_list.append(w_meta)

                q_idx = np.arange(m, dtype=np.uint32) * 4 + v_cursor
                w_tris = np.column_stack(
                    [q_idx, q_idx + 1, q_idx + 2, q_idx, q_idx + 2, q_idx + 3]
                ).ravel()
                idx_list.append(w_tris)
                v_cursor += m * 4
                tri_cursor += m * 2

            nm_off = name_to_off[b["name"]] if b["name"] else 0x1FFFFFF
            packed = (tier & 3) | ((b["districtId"] & 31) << 2) | ((nm_off & 0x1FFFFFF) << 7)
            bldg_meta_buf.extend(
                struct.pack("<ffffI", cx, cz, base_y, b["heightM"], packed)
            )

            b_minx, b_minz, b_maxx, b_maxz = poly.bounds
            c0 = max(0, min(grid_dim - 1, int(((b_minx - c_min_x) / chunk_w) * grid_dim)))
            c1 = max(0, min(grid_dim - 1, int(((b_maxx - c_min_x) / chunk_w) * grid_dim)))
            r0 = max(0, min(grid_dim - 1, int(((b_minz - c_min_z) / chunk_h) * grid_dim)))
            r1 = max(0, min(grid_dim - 1, int(((b_maxz - c_min_z) / chunk_h) * grid_dim)))
            for rr in range(r0, r1 + 1):
                for cc in range(c0, c1 + 1):
                    ci = rr * grid_dim + cc
                    cell_lists[ci].append(b_idx)
                    if roof_y > cell_max_y[ci]:
                        cell_max_y[ci] = roof_y

        tri_start.append(tri_cursor)
        N = len(bldgs)
        V = v_cursor
        I = tri_cursor * 3

        cell_offsets = [0]
        cell_b_indices = []
        for cl in cell_lists:
            cell_b_indices.extend(cl)
            cell_offsets.append(len(cell_b_indices))
        cell_list_len = len(cell_b_indices)

        header = struct.pack(
            "<8I",
            0x43444231,
            V,
            I,
            N,
            grid_dim,
            cell_list_len,
            string_table_bytes,
            0,
        )

        raw_parts = [header]
        if V > 0:
            pos_all_b = np.round(np.vstack(pos_list).astype(np.float32) * 512.0) / 512.0
            base_all_b = np.round(np.concatenate(base_y_list).astype(np.float32) * 512.0) / 512.0
            meta_all_b = np.vstack(meta_list).astype(np.uint8)
            idx_all_b = np.concatenate(idx_list).astype(np.uint32)
            tris_b = idx_all_b.reshape(-1, 3)
            is_roof_b = (
                (meta_all_b[tris_b[:, 0], 0] == 255)
                & (meta_all_b[tris_b[:, 0], 1] == 255)
                & (meta_all_b[tris_b[:, 1], 0] == 255)
                & (meta_all_b[tris_b[:, 2], 0] == 255)
            )
            if np.any(is_roof_b):
                r_tris = tris_b[is_roof_b]
                rp0 = pos_all_b[r_tris[:, 0]]
                rp1 = pos_all_b[r_tris[:, 1]]
                rp2 = pos_all_b[r_tris[:, 2]]
                r_ny = (rp1[:, 2] - rp0[:, 2]) * (rp2[:, 0] - rp0[:, 0]) - (rp1[:, 0] - rp0[:, 0]) * (rp2[:, 2] - rp0[:, 2])
                r_flip = r_ny < 0.0
                if np.any(r_flip):
                    r_tris[r_flip, 1], r_tris[r_flip, 2] = r_tris[r_flip, 2].copy(), r_tris[r_flip, 1].copy()
                    tris_b[is_roof_b] = r_tris
                    idx_all_b = tris_b.ravel()
            raw_parts.append(pos_all_b.tobytes())
            raw_parts.append(base_all_b.tobytes())
            raw_parts.append(meta_all_b.tobytes())
            raw_parts.append(idx_all_b.tobytes())
        raw_parts.append(np.array(tri_start, dtype=np.uint32).tobytes())
        raw_parts.append(bytes(bldg_meta_buf))
        raw_parts.append(cell_max_y.astype(np.float32).tobytes())
        raw_parts.append(np.array(cell_offsets, dtype=np.uint32).tobytes())
        if cell_list_len > 0:
            raw_parts.append(np.array(cell_b_indices, dtype=np.uint32).tobytes())
        raw_parts.append(bytes(str_buf))

        chunk_raw = b"".join(raw_parts)
        chunk_gz = gzip.compress(chunk_raw, compresslevel=9)
        rel_file = f"chunks/{chunk_id}.bin.gz"
        with open(os.path.join(OUT_DIR, rel_file), "wb") as f:
            f.write(chunk_gz)

        chunk_entry = {
            "id": chunk_id,
            "gx": gx,
            "gz": gz,
            "file": rel_file,
            "gzBytes": len(chunk_gz),
            "rawBytes": len(chunk_raw),
            "buildingCount": N,
            "vertexCount": V,
            "indexCount": I,
            "bounds": [
                round(c_min_x, 3),
                round(c_min_z, 3),
                round(c_max_x, 3),
                round(c_max_z, 3),
            ],
            "maxY": round(float(chunk_max_y if chunk_max_y > -1e8 else 0.0), 3),
        }
        if is_pinned:
            chunk_entry["pinned"] = True
        chunks_manifest.append(chunk_entry)
        print(f"  Chunk {chunk_id}: N={N:5d}, V={V:7d}, gz={len(chunk_gz)/1024:7.1f} KB, pinned={is_pinned}")

    manifest = {
        "version": 3,
        "generatedAt": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "overtureRelease": release,
        "projection": PROJ_STR,
        "originLonLat": [ORIGIN_LON, ORIGIN_LAT],
        "plainDatumMeters": PLAIN_DATUM_METERS,
        "metresPerUnit": METRES_PER_UNIT,
        "bbox": list(MUNICIPAL_BBOX),
        "bounds": [round(min_x, 3), round(min_z, 3), round(max_x, 3), round(max_z, 3)],
        "municipalAreaKm2": municipal_area_km2,
        "fourthRingAreaKm2": fourth_ring_area_km2,
        "bboxAreaKm2": round(bbox_area_km2, 2),
        "districts": DISTRICTS,
        "districtPolygons": district_summaries,
        "counts": {
            "total": sum(counts_tier),
            "insideFourthRing": inside_fourth_ring,
            "osmBuildings": osm_count,
            "satelliteInfillBuildings": infill_count,
            "height": counts_tier[0],
            "levels": counts_tier[1],
            "satellite": counts_tier[2],
            "estimated": counts_tier[3],
            "water": water_count,
            "park": park_count,
            "roadSegments": road_seg_count,
            "metroSegments": total_metro_segs,
        },
        "terrain": {
            "cols": cols,
            "rows": rows,
            "minX": round(min_x, 3),
            "maxX": round(max_x, 3),
            "minZ": round(min_z, 3),
            "maxZ": round(max_z, 3),
            "minElevM": round(terrain_min_elev, 2),
            "maxElevM": round(terrain_max_elev, 2),
        },
        "miniMap": {
            "chengduBoundary": chengdu_boundary_minimap,
            "fourthRing": [[round(p[0], 2), round(p[1], 2)] for p in fourth_ring_poly_pts],
            "thirdRing": [[round(p[0], 2), round(p[1], 2)] for p in third_ring_pts],
            "secondOuterRing": [
                [[round(p[0], 2), round(p[1], 2)] for p in second_outer_ring_pts]
            ] if second_outer_ring_pts else [],
            "jinjiang": jinjiang_minimap,
            "tianfuAxis": tianfu_axis_pts,
        },
        "core": {
            "file": "core.bin.gz",
            "rawBytes": len(core_raw),
            "gzBytes": len(core_gz),
            "meshes": core_meshes_meta,
        },
        "metroFile": "metro.json.gz",
        "chunks": chunks_manifest,
        "peaks": peaks_manifest,
        "landmarks": landmarks_manifest,
        "seismicFaults": seismic_faults,
        "centralAxis": central_axis_data,
    }

    with open(os.path.join(OUT_DIR, "manifest.json"), "w", encoding="utf-8") as f:
        json.dump(manifest, f, ensure_ascii=False, separators=(",", ":"))

    print(
        f"Build finished in {time.time() - t_start:.1f}s: "
        f"buildings={sum(counts_tier)} (osm={osm_count}, infill={infill_count}, "
        f"height={counts_tier[0]}, levels={counts_tier[1]}, "
        f"satellite={counts_tier[2]}, estimated={counts_tier[3]}), chunks={len(chunks_manifest)}"
    )


if __name__ == "__main__":
    main()

