import L from "leaflet";
import type { Position } from "geojson";
import { fetchTile, paintTile, type ColorOf } from "@/lib/forest";
import { toWorld, type Region } from "@/lib/regions";

type PaintedLayerOptions = L.GridLayerOptions & {
  /** Selisih nomor zoom tile dengan zoom peta. */
  zoomOffset?: number;
  /** Semua piksel berkode ditampilkan penuh, karena tilenya tidak menyimpan kepadatan. */
  solid?: boolean;
};

type TileId = { x: number; y: number; z: number };

type Source = { original: Uint8ClampedArray; visible: Uint8ClampedArray; tile: TileId };

/** Tile yang diwarnai di browser. Data aslinya disimpan, agar mengganti warna tidak mengunduh lagi. */
export default class PaintedLayer extends L.GridLayer {
  private sources = new Map<HTMLElement, Source>();
  private downloads = new WeakMap<HTMLElement, AbortController>();
  private url: string;
  private colorOf: ColorOf;
  private zoomOffset: number;
  private solid: boolean;
  /** Batas daerah di peta Mercator 0–1; null berarti tanpa batas. */
  private clip: Position[][] | null = null;

  constructor(url: string, colorOf: ColorOf, { zoomOffset = 0, solid = false, ...options }: PaintedLayerOptions) {
    super(options);
    this.url = url;
    this.colorOf = colorOf;
    this.zoomOffset = zoomOffset;
    this.solid = solid;
    this.on("tileunload", ({ tile }: L.TileEvent) => {
      this.sources.delete(tile);
      this.downloads.get(tile)?.abort();
    });
  }

  createTile({ x, y, z }: L.Coords, done: L.DoneCallback) {
    const canvas = document.createElement("canvas");
    // Unduhan tile yang tergeser keluar peta dihentikan, agar antreannya untuk yang terlihat.
    const download = new AbortController();
    this.downloads.set(canvas, download);
    this.load(canvas, { x, y, z: z + this.zoomOffset }, download.signal).then(
      () => done(undefined, canvas),
      (error) => {
        if (!download.signal.aborted) done(error, canvas);
      },
    );
    return canvas;
  }

  setColor(colorOf: ColorOf) {
    this.colorOf = colorOf;
    this.repaint();
  }

  setRegion(region: Region | null) {
    this.clip = region && region.rings.map((ring) => ring.map(toWorld));
    for (const [canvas, source] of this.sources) {
      source.visible = this.clipped(source.original, (canvas as HTMLCanvasElement).width, source.tile);
    }
    this.repaint();
  }

  setUrl(url: string) {
    this.url = url;
    return this.redraw();
  }

  private async load(canvas: HTMLCanvasElement, tile: TileId, signal: AbortSignal) {
    const blob = await fetchTile(L.Util.template(this.url, tile), signal);
    if (!blob) return;
    const image = await createImageBitmap(blob);
    signal.throwIfAborted();

    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext("2d", { willReadFrequently: true })!;
    context.drawImage(image, 0, 0);
    const original = context.getImageData(0, 0, image.width, image.height).data;
    this.sources.set(canvas, { original, visible: this.clipped(original, image.width, tile), tile });
    this.paint(canvas);
  }

  private repaint() {
    for (const canvas of this.sources.keys()) this.paint(canvas as HTMLCanvasElement);
  }

  private paint(canvas: HTMLCanvasElement) {
    const { visible, tile } = this.sources.get(canvas)!;
    const painted = paintTile(visible, tile.z, this.colorOf, this.solid);
    canvas.getContext("2d")!.putImageData(new ImageData(painted, canvas.width), 0, 0);
  }

  /** Piksel tile dengan kode di luar daerah dikosongkan. Cukup sekali per daerah, jadi menggeser tahun tetap ringan. */
  private clipped(original: Uint8ClampedArray, width: number, tile: TileId) {
    if (!this.clip) return original;
    const height = original.length / 4 / width;
    const context = new OffscreenCanvas(width, height).getContext("2d", { willReadFrequently: true })!;
    const scale = 2 ** tile.z;
    for (const ring of this.clip) {
      for (const [u, v] of ring) context.lineTo((u * scale - tile.x) * width, (v * scale - tile.y) * height);
      context.closePath();
    }
    context.fill("evenodd");
    const inside = context.getImageData(0, 0, width, height).data;
    const visible = original.slice();
    for (let i = 0; i < visible.length; i += 4) if (inside[i + 3] < 128) visible[i + 2] = 0;
    return visible;
  }
}
