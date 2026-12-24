// 路网缓冲区不交给后台线程。只复制建楼所需的机动车道折线，坐标保留双精度，
// 不传道路材质、网格、采样闭包或其他后续仍需要的游戏对象。
export function packBuildingLayout({ groundRoads, viaductCandidates, creekBridges, approachRuns }) {
  const streets = [];
  let size = 0;
  for (const { pts, id, width, spec } of groundRoads) {
    if (spec.rank < 1 || !pts?.length) continue;
    streets.push([id, width, spec.rank, pts.length]);
    size += pts.length * 2;
  }
  const coordinates = new Float64Array(size);
  let k = 0;
  for (const { pts, spec } of groundRoads) {
    if (spec.rank < 1 || !pts?.length) continue;
    for (let i = 0; i < pts.length; i++) {
      coordinates[k++] = pts[i][0];
      coordinates[k++] = pts[i][1];
    }
  }
  function elevated({ road: { path, kind, width } }) {
    return { road: { path, kind, width } };
  }
  return {
    streets,
    coordinates,
    viaductCandidates: viaductCandidates.map(elevated),
    creekBridges: creekBridges.map(elevated),
    approachRuns: approachRuns.map(({ pts, halfW }) => ({ pts, halfW })),
  };
}

export function unpackStreets({ streets, coordinates }) {
  let k = 0;
  return streets.map(([id, width, rank, count]) => {
    const pts = new Array(count);
    for (let i = 0; i < count; i++) pts[i] = [coordinates[k++], coordinates[k++]];
    return { id, width, spec: { rank }, pts };
  });
}

// 每栋楼只进入一个瓦片。传输的是打包后的独立数组，不包括构建器的暂存区。
export function tileBuffers(tile) {
  const buffers = [];
  for (const batch of Object.values(tile.layers)) {
    for (const value of Object.values(batch)) {
      if (ArrayBuffer.isView(value)) buffers.push(value.buffer);
    }
  }
  return buffers;
}
