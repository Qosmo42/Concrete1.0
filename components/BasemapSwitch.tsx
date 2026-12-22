import { BASEMAPS, type BasemapId } from "@/lib/basemaps";

/** Potongan peta Surabaya sebagai gambar tombol. */
const previewUrl = (id: BasemapId) => BASEMAPS[id].url.replace("{z}", "12").replace("{x}", "3330").replace("{y}", "2130");

/** Tombol di pojok peta yang bergambar tampilan lainnya, dan menggantinya saat diklik. */
export default function BasemapSwitch({ value, onChange }: { value: BasemapId; onChange: (id: BasemapId) => void }) {
  const other = value === "street" ? "satellite" : "street";
  const { label } = BASEMAPS[other];
  return (
    <button
      type="button"
      className="basemap-switch"
      aria-label={`Switch map view to ${label}`}
      style={{ backgroundImage: `url("${previewUrl(other)}")` }}
      onClick={() => onChange(other)}
    >
      <span>{label}</span>
    </button>
  );
}
