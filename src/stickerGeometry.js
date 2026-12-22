export function stickerSize(value) {
 return Number.isFinite(value) ? Math.max(32, Math.min(160, value)) : 48;
}
export function stickerStyle(sticker) {
 const size = stickerSize(sticker.size);
 const edge = size / 2 - 24;
 return {
  left: `clamp(${edge}px, ${sticker.x}%, calc(100% - ${edge}px))`,
  top: `clamp(${edge}px, ${sticker.y}%, calc(100% - ${edge}px))`,
  width: `${size}px`, height: `${size}px`, fontSize: `${size * .79}px`,
 };
}
