const TAGS = { focal: 0x920a, focal35: 0xa405, planeX: 0xa20e, planeUnit: 0xa210 };
const EXIF_POINTER = 0x8769;
const UNIT_MM = { 2: 25.4, 3: 10, 4: 1 };
const EXIF_HEADER = 0x45786966;

function value(view, start, entry, little) {
  const type = view.getUint16(entry + 2, little);
  if (type === 3) return view.getUint16(entry + 8, little);
  if (type === 4) return view.getUint32(entry + 8, little);
  if (type === 5) {
    const at = start + view.getUint32(entry + 8, little);
    return view.getUint32(at, little) / view.getUint32(at + 4, little);
  }
  return null;
}

function readIfd(view, start, offset, little, found) {
  const count = view.getUint16(start + offset, little);
  for (let i = 0; i < count; i++) {
    const entry = start + offset + 2 + i * 12;
    const tag = view.getUint16(entry, little);
    if (tag === EXIF_POINTER) readIfd(view, start, view.getUint32(entry + 8, little), little, found);
    for (const [name, id] of Object.entries(TAGS)) if (tag === id) found[name] = value(view, start, entry, little);
  }
}

export function lens(buffer) {
  const view = new DataView(buffer);
  if (view.getUint16(0) !== 0xffd8) return null;
  let offset = 2;
  while (offset + 4 < view.byteLength) {
    const marker = view.getUint16(offset);
    const size = view.getUint16(offset + 2);
    if (marker === 0xffe1 && view.getUint32(offset + 4) === EXIF_HEADER) {
      const start = offset + 10;
      const little = view.getUint16(start) === 0x4949;
      const found = {};
      try {
        readIfd(view, start, view.getUint32(start + 4, little), little, found);
      } catch {
        return null;
      }
      if (found.focal && found.planeX) {
        const pitch = (UNIT_MM[found.planeUnit ?? 2] ?? 25.4) / found.planeX;
        return { mm: found.focal, px: found.focal / pitch };
      }
      return found.focal35 ? { mm: found.focal35, px: null } : null;
    }
    if ((marker & 0xff00) !== 0xff00) break;
    offset += 2 + size;
  }
  return null;
}