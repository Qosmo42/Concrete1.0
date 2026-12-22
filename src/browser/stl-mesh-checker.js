/* ZeroPart Free Online STL Viewer, Volume & Mass Checker — 100% Pure Vanilla ES2020 JS */
(function () {
  'use strict';

  const MATERIALS = [
    { id: 'al6061', name: 'Al 6061-T6', category: 'Aluminum', density: 2.70 },
    { id: 'al7075', name: 'Al 7075-T6', category: 'Aluminum', density: 2.81 },
    { id: 'ss304', name: '304 Stainless Steel', category: 'Steel', density: 8.00 },
    { id: 'ti64', name: 'Ti-6Al-4V Titanium', category: 'Titanium', density: 4.43 },
    { id: 'cfrp', name: 'Carbon Fiber (CFRP)', category: 'Composite', density: 1.55 },
    { id: 'brass360', name: 'Brass C360', category: 'Copper Alloy', density: 8.49 },
    { id: 'copper110', name: 'Copper C110', category: 'Copper', density: 8.96 },
    { id: 'pla', name: 'PLA', category: '3D Print Polymer', density: 1.24 },
    { id: 'petg', name: 'PETG', category: '3D Print Polymer', density: 1.27 },
    { id: 'abs', name: 'ABS', category: '3D Print Polymer', density: 1.04 },
    { id: 'pa12', name: 'Nylon PA12', category: 'Engineering Polymer', density: 1.01 },
    { id: 'pom', name: 'Delrin (POM)', category: 'Machinable Polymer', density: 1.41 }
  ];

  // ---------- Binary STL ArrayBuffer Builder (for built-in watertight samples) ----------
  function encodeBinarySTL(headerText, triangles) {
    const triCount = triangles.length;
    const buffer = new ArrayBuffer(84 + triCount * 50);
    const bytes = new Uint8Array(buffer);
    for (let i = 0; i < Math.min(79, headerText.length); i++) {
      bytes[i] = headerText.charCodeAt(i);
    }
    const view = new DataView(buffer);
    view.setUint32(80, triCount, true);

    let offset = 84;
    for (let i = 0; i < triCount; i++) {
      const t = triangles[i];
      const v0 = t[0], v1 = t[1], v2 = t[2];
      const ax = v1[0] - v0[0], ay = v1[1] - v0[1], az = v1[2] - v0[2];
      const bx = v2[0] - v0[0], by = v2[1] - v0[1], bz = v2[2] - v0[2];
      let nx = ay * bz - az * by;
      let ny = az * bx - ax * bz;
      let nz = ax * by - ay * bx;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len; ny /= len; nz /= len;

      view.setFloat32(offset, nx, true); offset += 4;
      view.setFloat32(offset, ny, true); offset += 4;
      view.setFloat32(offset, nz, true); offset += 4;

      view.setFloat32(offset, v0[0], true); offset += 4;
      view.setFloat32(offset, v0[1], true); offset += 4;
      view.setFloat32(offset, v0[2], true); offset += 4;

      view.setFloat32(offset, v1[0], true); offset += 4;
      view.setFloat32(offset, v1[1], true); offset += 4;
      view.setFloat32(offset, v1[2], true); offset += 4;

      view.setFloat32(offset, v2[0], true); offset += 4;
      view.setFloat32(offset, v2[1], true); offset += 4;
      view.setFloat32(offset, v2[2], true); offset += 4;

      view.setUint16(offset, 0, true); offset += 2;
    }
    return buffer;
  }

  function buildSampleBracketSTL() {
    // Watertight L-Shaped Servo Bracket: 60 mm base x 45 mm upright, 8 mm wall thickness, 30 mm extrusion depth
    // Exact volume = (60*8 + 8*37) * 30 = 776 * 30 = 23,280 mm^3 (23.280 cm^3)
    const poly = [
      [0, 0], [60, 0], [60, 8], [8, 8], [8, 45], [0, 45], [0, 8]
    ];
    const z0 = 0;
    const z1 = 30;
    const p0 = poly.map(function (p) { return [p[0], p[1], z0]; });
    const p1 = poly.map(function (p) { return [p[0], p[1], z1]; });

    const capTris = [
      [0, 1, 2],
      [0, 2, 3],
      [0, 3, 6],
      [6, 3, 4],
      [6, 4, 5]
    ];

    const tris = [];
    // Front cap (+Z)
    for (let i = 0; i < capTris.length; i++) {
      const c = capTris[i];
      tris.push([p1[c[0]], p1[c[1]], p1[c[2]]]);
    }
    // Back cap (-Z)
    for (let i = 0; i < capTris.length; i++) {
      const c = capTris[i];
      tris.push([p0[c[0]], p0[c[2]], p0[c[1]]]);
    }
    // Side walls around perimeter
    const n = poly.length;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      tris.push([p0[i], p0[j], p1[j]]);
      tris.push([p0[i], p1[j], p1[i]]);
    }
    return encodeBinarySTL('ZeroPart Sample: L-Shaped Servo Bracket (mm)', tris);
  }

  function buildSampleFlangeSTL() {
    // Watertight Flanged Cylindrical Hub: 56 mm flange OD x 8 mm, 30 mm boss OD x 24 mm, 14 mm through-bore
    const profile = [
      [7, 0],
      [28, 0],
      [28, 8],
      [15, 8],
      [15, 32],
      [7, 32]
    ];
    const segs = 48;
    const rings = [];
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const ring = [];
      for (let k = 0; k < profile.length; k++) {
        ring.push([profile[k][0] * ca, profile[k][0] * sa, profile[k][1]]);
      }
      rings.push(ring);
    }

    const tris = [];
    const m = profile.length;
    for (let i = 0; i < segs; i++) {
      const ni = (i + 1) % segs;
      for (let k = 0; k < m; k++) {
        const nk = (k + 1) % m;
        const a = rings[i][k];
        const b = rings[ni][k];
        const c = rings[ni][nk];
        const d = rings[i][nk];
        tris.push([a, b, c]);
        tris.push([a, c, d]);
      }
    }
    return encodeBinarySTL('ZeroPart Sample: Flanged Cylindrical Hub (mm)', tris);
  }

  // ---------- Pure-JS Binary + ASCII STL Parser ----------
  function parseSTL(buffer) {
    if (!buffer || buffer.byteLength < 15) {
      throw new Error('File is too small to be a valid STL.');
    }

    // Strict binary check: 80-byte header + 4-byte uint32 count + 50 bytes per triangle
    if (buffer.byteLength >= 84) {
      const view = new DataView(buffer);
      const triCount = view.getUint32(80, true);
      const expectedBytes = 84 + triCount * 50;
      if (triCount > 0 && expectedBytes === buffer.byteLength) {
        return parseBinarySTL(view, triCount);
      }
    }

    // Fallback: ASCII STL
    const decoder = new TextDecoder('utf-8');
    const text = decoder.decode(buffer);
    if (/facet\s+normal/i.test(text) && /vertex/i.test(text)) {
      return parseAsciiSTL(text);
    }
    throw new Error('Unsupported or corrupted STL file.');
  }

  function parseBinarySTL(view, triCount) {
    const verts = new Float32Array(triCount * 9);
    const normals = new Float32Array(triCount * 3);
    let offset = 84;
    for (let i = 0; i < triCount; i++) {
      offset += 12; // skip stored normal; recompute exact geometric normal
      const vBase = i * 9;
      for (let k = 0; k < 9; k++) {
        verts[vBase + k] = view.getFloat32(offset, true);
        offset += 4;
      }
      offset += 2; // attribute byte count

      computeFaceNormal(verts, vBase, normals, i * 3);
    }
    return { format: 'Binary STL', triCount: triCount, verts: verts, normals: normals };
  }

  function parseAsciiSTL(text) {
    const numList = [];
    const lines = text.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (line.length < 7) continue;
      if (line.slice(0, 6).toLowerCase() === 'vertex') {
        const parts = line.split(/\s+/);
        if (parts.length >= 4) {
          const x = parseFloat(parts[1]);
          const y = parseFloat(parts[2]);
          const z = parseFloat(parts[3]);
          if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) {
            numList.push(x, y, z);
          }
        }
      }
    }
    const triCount = Math.floor(numList.length / 9);
    if (triCount === 0) {
      throw new Error('No triangle vertices found in ASCII STL.');
    }
    const verts = new Float32Array(triCount * 9);
    const normals = new Float32Array(triCount * 3);
    for (let i = 0; i < triCount * 9; i++) verts[i] = numList[i];
    for (let i = 0; i < triCount; i++) {
      computeFaceNormal(verts, i * 9, normals, i * 3);
    }
    return { format: 'ASCII STL', triCount: triCount, verts: verts, normals: normals };
  }

  function computeFaceNormal(verts, vBase, normals, nBase) {
    const x0 = verts[vBase], y0 = verts[vBase + 1], z0 = verts[vBase + 2];
    const x1 = verts[vBase + 3], y1 = verts[vBase + 4], z1 = verts[vBase + 5];
    const x2 = verts[vBase + 6], y2 = verts[vBase + 7], z2 = verts[vBase + 8];
    const ax = x1 - x0, ay = y1 - y0, az = z1 - z0;
    const bx = x2 - x0, by = y2 - y0, bz = z2 - z0;
    let nx = ay * bz - az * by;
    let ny = az * bx - ax * bz;
    let nz = ax * by - ay * bx;
    const len = Math.hypot(nx, ny, nz);
    if (len > 1e-12) {
      nx /= len; ny /= len; nz /= len;
    } else {
      nx = 0; ny = 0; nz = 1;
    }
    normals[nBase] = nx;
    normals[nBase + 1] = ny;
    normals[nBase + 2] = nz;
  }

  // ---------- Exact 100%-Triangle Geometry Metrics & Watertightness ----------
  function analyzeMesh(mesh) {
    const verts = mesh.verts;
    const triCount = mesh.triCount;

    let signedVol = 0;
    let surfaceAreaMm2 = 0;
    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;

    // Quantize vertices to 0.001 mm (1 um) to match shared float32 vertices reliably
    const vertMap = new Map();
    let nextVid = 0;
    const edgeCounts = new Map();

    function getVid(x, y, z) {
      const key = Math.round(x * 1000) + ',' + Math.round(y * 1000) + ',' + Math.round(z * 1000);
      let id = vertMap.get(key);
      if (id === undefined) {
        id = nextVid++;
        vertMap.set(key, id);
      }
      return id;
    }

    function addHalfEdge(u, v) {
      if (u === v) return;
      const key = (BigInt(u) << 32n) | BigInt(v);
      edgeCounts.set(key, (edgeCounts.get(key) || 0) + 1);
    }

    for (let i = 0; i < triCount; i++) {
      const b = i * 9;
      const x0 = verts[b], y0 = verts[b + 1], z0 = verts[b + 2];
      const x1 = verts[b + 3], y1 = verts[b + 4], z1 = verts[b + 5];
      const x2 = verts[b + 6], y2 = verts[b + 7], z2 = verts[b + 8];

      // Bounding box
      if (x0 < minX) minX = x0; if (x0 > maxX) maxX = x0;
      if (y0 < minY) minY = y0; if (y0 > maxY) maxY = y0;
      if (z0 < minZ) minZ = z0; if (z0 > maxZ) maxZ = z0;
      if (x1 < minX) minX = x1; if (x1 > maxX) maxX = x1;
      if (y1 < minY) minY = y1; if (y1 > maxY) maxY = y1;
      if (z1 < minZ) minZ = z1; if (z1 > maxZ) maxZ = z1;
      if (x2 < minX) minX = x2; if (x2 > maxX) maxX = x2;
      if (y2 < minY) minY = y2; if (y2 > maxY) maxY = y2;
      if (z2 < minZ) minZ = z2; if (z2 > maxZ) maxZ = z2;

      // Signed tetrahedron volume: v0 . (v1 x v2) / 6
      const cx = y1 * z2 - z1 * y2;
      const cy = z1 * x2 - x1 * z2;
      const cz = x1 * y2 - y1 * x2;
      signedVol += (x0 * cx + y0 * cy + z0 * cz) / 6.0;

      // Triangle area: 0.5 * |(v1 - v0) x (v2 - v0)|
      const ax = x1 - x0, ay = y1 - y0, az = z1 - z0;
      const bx = x2 - x0, by = y2 - y0, bz = z2 - z0;
      const nx = ay * bz - az * by;
      const ny = az * bx - ax * bz;
      const nz = ax * by - ay * bx;
      surfaceAreaMm2 += 0.5 * Math.hypot(nx, ny, nz);

      // Directed half-edges
      const id0 = getVid(x0, y0, z0);
      const id1 = getVid(x1, y1, z1);
      const id2 = getVid(x2, y2, z2);
      addHalfEdge(id0, id1);
      addHalfEdge(id1, id2);
      addHalfEdge(id2, id0);
    }

    // Check every directed half-edge a->b has count === 1 and twin b->a has count === 1
    let badHalfEdges = 0;
    const mask = (1n << 32n) - 1n;
    edgeCounts.forEach(function (count, key) {
      const u = key >> 32n;
      const v = key & mask;
      const twinKey = (v << 32n) | u;
      const twinCount = edgeCounts.get(twinKey) || 0;
      if (count !== 1 || twinCount !== 1) {
        badHalfEdges += 1;
      }
    });

    const volumeMm3 = Math.abs(signedVol);
    const volumeCm3 = volumeMm3 / 1000.0;
    const areaCm2 = surfaceAreaMm2 / 100.0;

    return {
      triCount: triCount,
      format: mesh.format,
      signedVol: signedVol,
      volumeMm3: volumeMm3,
      volumeCm3: volumeCm3,
      surfaceAreaMm2: surfaceAreaMm2,
      surfaceAreaCm2: areaCm2,
      bbox: {
        minX: minX, minY: minY, minZ: minZ,
        maxX: maxX, maxY: maxY, maxZ: maxZ,
        dx: maxX - minX,
        dy: maxY - minY,
        dz: maxZ - minZ,
        cx: (minX + maxX) * 0.5,
        cy: (minY + maxY) * 0.5,
        cz: (minZ + maxZ) * 0.5,
        radius: Math.max(1e-3, Math.hypot(maxX - minX, maxY - minY, maxZ - minZ) * 0.5)
      },
      badEdges: badHalfEdges,
      watertight: triCount >= 4 && badHalfEdges === 0
    };
  }

  // ---------- Pure-JS HTML5 Canvas 3D Orbit Renderer (Painter's Algorithm + Lambert) ----------
  const state = {
    filename: '',
    mesh: null,
    metrics: null,
    selectedMatId: 'al6061',
    wireframe: false,
    yaw: 0.65,
    pitch: -0.45,
    zoom: 1.0,
    dragging: false,
    lastMouse: { x: 0, y: 0 },
    drawIndices: null
  };

  let canvas, ctx;

  function buildDrawIndices(triCount) {
    const MAX_DRAW = 18000;
    if (triCount <= MAX_DRAW) {
      const idx = new Int32Array(triCount);
      for (let i = 0; i < triCount; i++) idx[i] = i;
      return idx;
    }
    const stride = triCount / MAX_DRAW;
    const idx = new Int32Array(MAX_DRAW);
    for (let i = 0; i < MAX_DRAW; i++) {
      idx[i] = Math.min(triCount - 1, Math.floor(i * stride));
    }
    return idx;
  }

  function resizeCanvas() {
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(300, Math.round(rect.width));
    const h = Math.max(300, Math.round(rect.height));
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function render3D() {
    if (!canvas || !ctx) return;
    resizeCanvas();
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(300, rect.width);
    const h = Math.max(300, rect.height);

    // Background gradient
    const bg = ctx.createRadialGradient(w * 0.5, h * 0.42, 10, w * 0.5, h * 0.5, Math.max(w, h) * 0.72);
    bg.addColorStop(0, '#0e1422');
    bg.addColorStop(1, '#07090e');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    if (!state.mesh || !state.metrics || !state.drawIndices) return;

    const verts = state.mesh.verts;
    const normals = state.mesh.normals;
    const b = state.metrics.bbox;
    const cx = b.cx, cy = b.cy, cz = b.cz;
    const invR = 1.0 / b.radius;

    // Rotation matrix: yaw around Z (CAD Z-up), then pitch around X, with screen Y-up
    const cosY = Math.cos(state.yaw);
    const sinY = Math.sin(state.yaw);
    const cosP = Math.cos(state.pitch);
    const sinP = Math.sin(state.pitch);

    // Map CAD (x, y, z) where Z is up -> camera space (rx, ry, rz) where +rz is toward viewer
    // Step 1: yaw around Z: x1 = x*cosY - y*sinY, y1 = x*sinY + y*cosY, z1 = z
    // Step 2: camera looks from -Y toward +Y (so rx = x1, up = z1, depth = -y1), then pitch:
    //   ry = z1*cosP - y1*sinP, rz = -(y1*cosP + z1*sinP)
    const fovScale = Math.min(w, h) * 0.42 * state.zoom;
    const camDist = 3.2;

    // Key light & cool rim light in camera space (normalized)
    const lx = 0.45, ly = 0.65, lz = 0.61;
    const rxL = -0.6, ryL = -0.3, rzL = 0.74;

    const drawIndices = state.drawIndices;
    const count = drawIndices.length;
    const projected = [];

    for (let k = 0; k < count; k++) {
      const i = drawIndices[k];
      const vb = i * 9;
      const nb = i * 3;

      // Rotate normal
      const nx0 = normals[nb], ny0 = normals[nb + 1], nz0 = normals[nb + 2];
      const nx1 = nx0 * cosY - ny0 * sinY;
      const ny1 = nx0 * sinY + ny0 * cosY;
      const nCamX = nx1;
      const nCamY = nz0 * cosP - ny1 * sinP;
      const nCamZ = -(ny1 * cosP + nz0 * sinP);

      // Backface culling in shaded watertight mode for clean depth sorting
      if (!state.wireframe && state.metrics.watertight && nCamZ < -0.15) continue;

      // Transform 3 vertices
      const x0 = (verts[vb] - cx) * invR, y0 = (verts[vb + 1] - cy) * invR, z0 = (verts[vb + 2] - cz) * invR;
      const x1 = (verts[vb + 3] - cx) * invR, y1 = (verts[vb + 4] - cy) * invR, z1 = (verts[vb + 5] - cz) * invR;
      const x2 = (verts[vb + 6] - cx) * invR, y2 = (verts[vb + 7] - cy) * invR, z2 = (verts[vb + 8] - cz) * invR;

      const ax1 = x0 * cosY - y0 * sinY, ay1 = x0 * sinY + y0 * cosY;
      const p0x = ax1, p0y = z0 * cosP - ay1 * sinP, p0z = -(ay1 * cosP + z0 * sinP);

      const bx1 = x1 * cosY - y1 * sinY, by1 = x1 * sinY + y1 * cosY;
      const p1x = bx1, p1y = z1 * cosP - by1 * sinP, p1z = -(by1 * cosP + z1 * sinP);

      const cx1 = x2 * cosY - y2 * sinY, cy1 = x2 * sinY + y2 * cosY;
      const p2x = cx1, p2y = z2 * cosP - cy1 * sinP, p2z = -(cy1 * cosP + z2 * sinP);

      const avgZ = (p0z + p1z + p2z) / 3.0;
      const d0 = camDist - p0z;
      const d1 = camDist - p1z;
      const d2 = camDist - p2z;
      if (d0 <= 0.2 || d1 <= 0.2 || d2 <= 0.2) continue;

      const s0x = w * 0.5 + (p0x / d0) * fovScale * camDist;
      const s0y = h * 0.5 - (p0y / d0) * fovScale * camDist;
      const s1x = w * 0.5 + (p1x / d1) * fovScale * camDist;
      const s1y = h * 0.5 - (p1y / d1) * fovScale * camDist;
      const s2x = w * 0.5 + (p2x / d2) * fovScale * camDist;
      const s2y = h * 0.5 - (p2y / d2) * fovScale * camDist;

      // Two-sided Lambert if non-watertight, single-sided if watertight
      const dot1 = nCamX * lx + nCamY * ly + nCamZ * lz;
      const dot2 = nCamX * rxL + nCamY * ryL + nCamZ * rzL;
      const lambert = state.metrics.watertight
        ? Math.max(0, dot1) * 0.72 + Math.max(0, dot2) * 0.22
        : Math.abs(dot1) * 0.72 + Math.abs(dot2) * 0.22;

      projected.push({
        z: avgZ,
        s0x: s0x, s0y: s0y,
        s1x: s1x, s1y: s1y,
        s2x: s2x, s2y: s2y,
        shade: Math.min(1, 0.16 + lambert)
      });
    }

    // Painter's algorithm: far to near (smallest camZ first, largest camZ last)
    projected.sort(function (a, b) { return a.z - b.z; });

    ctx.lineJoin = 'round';
    if (state.wireframe) {
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.65)';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      for (let i = 0; i < projected.length; i++) {
        const f = projected[i];
        ctx.moveTo(f.s0x, f.s0y);
        ctx.lineTo(f.s1x, f.s1y);
        ctx.lineTo(f.s2x, f.s2y);
        ctx.closePath();
      }
      ctx.stroke();
    } else {
      for (let i = 0; i < projected.length; i++) {
        const f = projected[i];
        const s = f.shade;
        const r = Math.round(32 + s * 138);
        const g = Math.round(64 + s * 155);
        const bl = Math.round(92 + s * 160);
        const color = 'rgb(' + r + ',' + g + ',' + bl + ')';

        ctx.beginPath();
        ctx.moveTo(f.s0x, f.s0y);
        ctx.lineTo(f.s1x, f.s1y);
        ctx.lineTo(f.s2x, f.s2y);
        ctx.closePath();
        ctx.fillStyle = color;
        ctx.fill();
        ctx.strokeStyle = 'rgba(7, 9, 14, 0.18)';
        ctx.lineWidth = 0.5;
        ctx.stroke();
      }
    }

    drawTriad(w, h, cosY, sinY, cosP, sinP);

    if (state.metrics.triCount > 18000) {
      ctx.font = '500 11px "JetBrains Mono", monospace';
      ctx.fillStyle = '#9aa3b8';
      ctx.textAlign = 'right';
      ctx.fillText('Preview strided to 18k tris (metrics = 100% exact)', w - 12, h - 12);
    }
  }

  function drawTriad(w, h, cosY, sinY, cosP, sinP) {
    const ox = 44, oy = h - 42, len = 24;
    const axes = [
      { label: 'X', v: [1, 0, 0], color: '#fb7185' },
      { label: 'Y', v: [0, 1, 0], color: '#34d399' },
      { label: 'Z', v: [0, 0, 1], color: '#38bdf8' }
    ];
    ctx.font = '600 10px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < axes.length; i++) {
      const a = axes[i];
      const x1 = a.v[0] * cosY - a.v[1] * sinY;
      const y1 = a.v[0] * sinY + a.v[1] * cosY;
      const rx = x1;
      const ry = a.v[2] * cosP - y1 * sinP;
      const ex = ox + rx * len;
      const ey = oy - ry * len;
      ctx.strokeStyle = a.color;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(ox, oy);
      ctx.lineTo(ex, ey);
      ctx.stroke();
      ctx.fillStyle = a.color;
      ctx.fillText(a.label, ox + rx * (len + 10), oy - ry * (len + 10));
    }
  }

  // ---------- UI Updates (100% createElement / textContent) ----------
  function populateMaterials() {
    const select = document.getElementById('stl-material');
    if (!select) return;
    while (select.firstChild) select.removeChild(select.firstChild);
    MATERIALS.forEach(function (m) {
      const opt = document.createElement('option');
      opt.value = m.id;
      opt.textContent = m.name + ' (' + m.density.toFixed(2) + ' g/cm³)';
      select.appendChild(opt);
    });
    select.value = state.selectedMatId;
  }

  function getSelectedMaterial() {
    for (let i = 0; i < MATERIALS.length; i++) {
      if (MATERIALS[i].id === state.selectedMatId) return MATERIALS[i];
    }
    return MATERIALS[0];
  }

  function updateMassAndTable() {
    const m = state.metrics;
    if (!m) return;
    const mat = getSelectedMaterial();
    const massG = m.volumeCm3 * mat.density;
    const massKg = massG / 1000.0;

    const badge = document.getElementById('stl-density-badge');
    if (badge) badge.textContent = mat.density.toFixed(2) + ' g/cm³';

    const massEl = document.getElementById('stl-mass');
    const massSub = document.getElementById('stl-mass-sub');
    if (massEl) {
      massEl.textContent = massG >= 1000
        ? massKg.toFixed(3) + ' kg'
        : massG.toFixed(2) + ' g';
    }
    if (massSub) {
      massSub.textContent = massG.toFixed(2) + ' g · ' + massKg.toFixed(4) + ' kg (' + mat.name + ')';
    }

    const tbody = document.getElementById('stl-mass-table-body');
    if (!tbody) return;
    while (tbody.firstChild) tbody.removeChild(tbody.firstChild);

    MATERIALS.forEach(function (item) {
      const tr = document.createElement('tr');
      tr.className = 'clickable' + (item.id === mat.id ? ' selected' : '');
      tr.addEventListener('click', function () {
        state.selectedMatId = item.id;
        const sel = document.getElementById('stl-material');
        if (sel) sel.value = item.id;
        updateMassAndTable();
      });

      const g = m.volumeCm3 * item.density;
      const kg = g / 1000.0;

      const tdName = document.createElement('td');
      tdName.textContent = item.name;
      const tdCat = document.createElement('td');
      tdCat.textContent = item.category;
      const tdDen = document.createElement('td');
      tdDen.className = 'accent';
      tdDen.textContent = item.density.toFixed(2);
      const tdG = document.createElement('td');
      tdG.className = item.id === mat.id ? 'win' : '';
      tdG.textContent = g.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' g';
      const tdKg = document.createElement('td');
      tdKg.textContent = kg.toFixed(4) + ' kg';

      tr.appendChild(tdName);
      tr.appendChild(tdCat);
      tr.appendChild(tdDen);
      tr.appendChild(tdG);
      tr.appendChild(tdKg);
      tbody.appendChild(tr);
    });
  }

  function updateMetricsUI() {
    const m = state.metrics;
    if (!m) return;

    document.getElementById('stl-volume').textContent = m.volumeCm3.toFixed(3) + ' cm³';
    document.getElementById('stl-volume-sub').textContent =
      m.volumeMm3.toLocaleString('en-US', { maximumFractionDigits: 1 }) + ' mm³' +
      (m.signedVol < 0 ? ' (inverted normals)' : '');

    document.getElementById('stl-area').textContent = m.surfaceAreaCm2.toFixed(2) + ' cm²';
    document.getElementById('stl-area-sub').textContent =
      m.surfaceAreaMm2.toLocaleString('en-US', { maximumFractionDigits: 1 }) + ' mm²';

    document.getElementById('stl-bbox').textContent =
      m.bbox.dx.toFixed(2) + ' × ' + m.bbox.dy.toFixed(2) + ' × ' + m.bbox.dz.toFixed(2) + ' mm';

    document.getElementById('stl-tris').textContent = m.triCount.toLocaleString('en-US');
    document.getElementById('stl-format-sub').textContent = m.format + ' · 100% analyzed';

    const wtEl = document.getElementById('stl-watertight');
    const wtSub = document.getElementById('stl-watertight-sub');
    wtEl.classList.remove('emerald', 'warn', 'fail');
    if (m.watertight) {
      wtEl.classList.add('emerald');
      wtEl.textContent = 'Watertight (Manifold)';
      wtSub.textContent = '0 open or non-manifold half-edges ✓';
    } else {
      wtEl.classList.add('warn');
      wtEl.textContent = m.badEdges.toLocaleString('en-US') + ' Open/Non-Manifold Edges';
      wtSub.textContent = 'Mesh has gaps, flipped faces, or shared seams';
    }

    updateMassAndTable();
  }

  function loadSTLBuffer(filename, buffer) {
    try {
      const mesh = parseSTL(buffer);
      const metrics = analyzeMesh(mesh);
      state.filename = filename;
      state.mesh = mesh;
      state.metrics = metrics;
      state.drawIndices = buildDrawIndices(mesh.triCount);
      state.yaw = 0.68;
      state.pitch = -0.44;
      state.zoom = 1.0;

      const label = document.getElementById('stl-file-label');
      if (label) {
        label.textContent = filename + ' · ' + mesh.format + ' (' + mesh.triCount.toLocaleString('en-US') + ' tris)';
      }

      updateMetricsUI();
      render3D();
    } catch (err) {
      const label = document.getElementById('stl-file-label');
      if (label) label.textContent = 'Error: ' + (err && err.message ? err.message : 'Unable to parse STL');
    }
  }

  function setSampleActive(btnId) {
    ['sample-bracket', 'sample-flange'].forEach(function (id) {
      const el = document.getElementById(id);
      if (!el) return;
      el.classList.toggle('btn-accent', id === btnId);
      el.classList.toggle('btn-ghost', id !== btnId);
    });
  }

  // ---------- Initialization ----------
  function init() {
    canvas = document.getElementById('stl-canvas');
    if (!canvas) return;
    ctx = canvas.getContext('2d');

    populateMaterials();

    // Pointer orbit
    canvas.addEventListener('pointerdown', function (e) {
      state.dragging = true;
      state.lastMouse = { x: e.clientX, y: e.clientY };
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', function (e) {
      if (!state.dragging) return;
      const dx = e.clientX - state.lastMouse.x;
      const dy = e.clientY - state.lastMouse.y;
      state.lastMouse = { x: e.clientX, y: e.clientY };
      state.yaw += dx * 0.01;
      state.pitch = Math.max(-Math.PI * 0.48, Math.min(Math.PI * 0.48, state.pitch + dy * 0.01));
      render3D();
    });
    canvas.addEventListener('pointerup', function () { state.dragging = false; });
    canvas.addEventListener('pointercancel', function () { state.dragging = false; });

    canvas.addEventListener('wheel', function (e) {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
      state.zoom = Math.max(0.25, Math.min(5.0, state.zoom * factor));
      render3D();
    }, { passive: false });

    document.getElementById('stl-zoom-in').addEventListener('click', function () {
      state.zoom = Math.min(5.0, state.zoom * 1.2);
      render3D();
    });
    document.getElementById('stl-zoom-out').addEventListener('click', function () {
      state.zoom = Math.max(0.25, state.zoom / 1.2);
      render3D();
    });
    document.getElementById('stl-reset-view').addEventListener('click', function () {
      state.yaw = 0.68;
      state.pitch = -0.44;
      state.zoom = 1.0;
      render3D();
    });

    const wireBtn = document.getElementById('stl-wire-toggle');
    wireBtn.addEventListener('click', function () {
      state.wireframe = !state.wireframe;
      wireBtn.textContent = state.wireframe ? 'Wireframe' : 'Shaded';
      wireBtn.setAttribute('aria-pressed', state.wireframe ? 'true' : 'false');
      render3D();
    });

    document.getElementById('stl-material').addEventListener('change', function (e) {
      state.selectedMatId = e.target.value;
      updateMassAndTable();
    });

    // File input & drag-drop
    const fileInput = document.getElementById('stl-file-input');
    const dropzone = document.getElementById('stl-dropzone');

    function handleFile(file) {
      if (!file) return;
      const reader = new FileReader();
      reader.onload = function () {
        setSampleActive('');
        loadSTLBuffer(file.name, reader.result);
      };
      reader.readAsArrayBuffer(file);
    }

    fileInput.addEventListener('change', function () {
      if (fileInput.files && fileInput.files[0]) handleFile(fileInput.files[0]);
    });
    dropzone.addEventListener('dragover', function (e) {
      e.preventDefault();
      dropzone.classList.add('dragover');
    });
    dropzone.addEventListener('dragleave', function () {
      dropzone.classList.remove('dragover');
    });
    dropzone.addEventListener('drop', function (e) {
      e.preventDefault();
      dropzone.classList.remove('dragover');
      if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]) {
        handleFile(e.dataTransfer.files[0]);
      }
    });

    // Samples
    document.getElementById('sample-bracket').addEventListener('click', function () {
      setSampleActive('sample-bracket');
      loadSTLBuffer('l-shaped-servo-bracket.stl', buildSampleBracketSTL());
    });
    document.getElementById('sample-flange').addEventListener('click', function () {
      setSampleActive('sample-flange');
      loadSTLBuffer('flanged-cylindrical-hub.stl', buildSampleFlangeSTL());
    });

    window.addEventListener('resize', render3D);

    // Auto-load Sample 1 on page load
    setSampleActive('sample-bracket');
    loadSTLBuffer('l-shaped-servo-bracket.stl', buildSampleBracketSTL());
  }

  document.addEventListener('DOMContentLoaded', init);
})();
