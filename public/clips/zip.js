// Store compressed video bytes without an extra compression pass.
const table = Array.from({ length: 256 }, (_, i) => {
  for (let j = 0; j < 8; j++) i = i & 1 ? 0xedb88320 ^ (i >>> 1) : i >>> 1;
  return i >>> 0;
});
export function zipClips() {
  const blocks = [],
    central = [];
  let offset = 0,
    count = 0,
    size = 0;
  const record = (n, fields) => {
    const bytes = new Uint8Array(n),
      view = new DataView(bytes.buffer);
    for (const [key, value, wide] of fields)
      if (wide) view.setUint32(key, value, true);
      else view.setUint16(key, value, true);
    return bytes;
  };
  return {
    async add(blob, filename) {
      const name = new TextEncoder().encode(filename);
      if (blob.size + offset > 3900000000) throw Error("Archive too large");
      let crc = -1;
      for (let pos = 0; pos < blob.size; pos += 1048576) {
        const bytes = new Uint8Array(
          await blob.slice(pos, pos + 1048576).arrayBuffer(),
        );
        for (const b of bytes) crc = table[(crc ^ b) & 255] ^ (crc >>> 8);
      }
      const common = [
        [4, 20],
        [12, 33],
        [14, (crc ^ -1) >>> 0, true],
        [18, blob.size, true],
        [22, blob.size, true],
        [26, name.length],
      ];
      const local = record(30, [[0, 0x04034b50, true], ...common]);
      const dir = record(46, [
        [0, 0x02014b50, true],
        [4, 20],
        ...common.map(([k, v, x]) => [k + 2, v, x]),
        [42, offset, true],
      ]);
      blocks.push(local, name, blob);
      central.push(dir, name);
      size += 46 + name.length;
      offset += 30 + name.length + blob.size;
      count++;
    },
    finish() {
      return new Blob(
        [
          ...blocks,
          ...central,
          record(22, [
            [0, 0x06054b50, true],
            [8, count],
            [10, count],
            [12, size, true],
            [16, offset, true],
          ]),
        ],
        { type: "application/zip" },
      );
    },
  };
}
