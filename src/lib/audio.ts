export function wavDuration(bytes: ArrayBuffer): number {
  const data = new DataView(bytes);
  if (bytes.byteLength < 44) return 0;
  const text = (offset: number, n: number) =>
    String.fromCharCode(...new Uint8Array(bytes, offset, n));
  if (text(0, 4) !== "RIFF" || text(8, 4) !== "WAVE") return 0;
  let rate = 0;
  let size = 0;
  for (let offset = 12; offset + 8 <= bytes.byteLength;) {
    const kind = text(offset, 4);
    const length = data.getUint32(offset + 4, true);
    if (kind === "fmt " && length >= 16 && offset + 24 <= bytes.byteLength)
      rate = data.getUint32(offset + 16, true);
    if (kind === "data") {
      size = Math.min(length, bytes.byteLength - offset - 8);
      break;
    }
    offset += 8 + length + (length % 2);
  }
  return rate > 0 ? size / rate : 0;
}
