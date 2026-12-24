// Run the same check on the source groups in Node and via page.evaluate on
// the final island in the browser, including its rebaked static geometry.
export function inspectIslandSurfaces(root) {
  root ??= window.__MAP_STUDIO__.luobozhouSunsetBar.group.getObjectByName('LuobozhouSunsetIsland');
  root.updateWorldMatrix(true, true);
  const inverse = root.matrixWorld.clone().invert();
  const transform = inverse.clone();
  const v = root.position.clone();
  const planes = new Map();
  let count = 0;
  let area = 0;
  const cross = (a, b, p) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);

  root.traverse((mesh) => {
    if (!mesh.isMesh || mesh.isInstancedMesh) return;
    const geo = mesh.geometry;
    const walk = mesh.userData.walkable === true;
    const name = mesh.name || geo.name || mesh.parent.name;
    transform.multiplyMatrices(inverse, mesh.matrixWorld);
    const index = geo.index?.array;
    const pos = geo.getAttribute('position');
    const end = index?.length ?? pos.count;
    function point(i) {
      v.fromBufferAttribute(pos, index ? index[i] : i).applyMatrix4(transform);
      return [v.x, v.z, v.y];
    }
    for (let j = 0; j < end; j += 3) {
      const a = point(j),
        b = point(j + 1),
        c = point(j + 2);
      // Upward-facing horizontal faces at player levels, in island metres.
      if (a[2] < -1.6 || a[2] > 5 || Math.abs(a[2] - b[2]) + Math.abs(b[2] - c[2]) > 0.00005) continue;
      const signed = cross(a, b, c);
      if (signed >= -1e-8) continue;
      const height = +a[2].toFixed(4);
      if (!planes.has(height)) planes.set(height, []);
      planes
        .get(height)
        .push({
          walk,
          name,
          vertices: [a, b, c],
          x0: Math.min(a[0], b[0], c[0]),
          x1: Math.max(a[0], b[0], c[0]),
          z0: Math.min(a[1], b[1], c[1]),
          z1: Math.max(a[1], b[1], c[1]),
        });
      if (walk) {
        count++;
        if (name === 'ZijingGallery_Alloy' && height === 4.22) area -= signed / 2;
      }
    }
  });

  // Clip the first triangle by the second. Sharing an edge is expected.
  function overlap(poly, clip) {
    for (let i = 0; i < 3 && poly.length >= 3; i++) {
      const a = clip[i],
        b = clip[(i + 1) % 3],
        step = [];
      let p = poly[poly.length - 1],
        u = cross(a, b, p);
      for (const q of poly) {
        const w = cross(a, b, q);
        if (u <= 0 !== w <= 0) {
          const t = u / (u - w);
          step.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
        }
        if (w <= 0) step.push(q);
        p = q;
        u = w;
      }
      poly = step;
    }
    let sum = 0;
    for (let j = 2; j < poly.length; j++) sum += Math.abs(cross(poly[0], poly[j - 1], poly[j])) * 0.5;
    return sum;
  }

  const conflicts = [];
  for (const [height, faces] of planes) {
    if (!faces.some((f) => f.walk)) continue;
    faces.sort((a, b) => a.x0 - b.x0);
    for (let i = 0; i < faces.length; i++) {
      const a = faces[i];
      for (let j = i + 1; j < faces.length; j++) {
        const b = faces[j];
        if (a.x1 - b.x0 < 0.00005) break;
        if (!a.walk && !b.walk) continue;
        if (Math.min(a.z1, b.z1) - Math.max(a.z0, b.z0) < 0.00005) continue;
        const size = overlap(a.vertices, b.vertices);
        // One square millimetre tolerance for Float32 geometry.
        if (size > 1e-6) conflicts.push({ height, size, a: a.name, b: b.name, x: b.x0, z: Math.max(a.z0, b.z0) });
      }
    }
  }
  return { count, area, conflicts };
}
