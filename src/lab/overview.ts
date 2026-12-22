import { defOf, price, sizeText, visibleParts, type Design } from "@/lib/design";
import { money, type Locale } from "@/lib/i18n";
import { labText } from "@/ui/labText";
import type { Views } from "@/lib/store";
/** Eén deelbare PNG met drie aanzichten en alle keuzes. */
export async function overview(d: Design, v: Views, l: Locale): Promise<Blob> {
  const T = labText[l], c = document.createElement("canvas"), W = 1800; c.width = W; c.height = 1200;
  const x = c.getContext("2d")!; x.fillStyle = "#e9e7e0"; x.fillRect(0, 0, W, 1200);
  await Promise.all((["front", "thumb", "back"] as const).map(async (k, i) => { if (!v[k]) return; const im = new Image(); im.src = v[k]!; await im.decode(); x.drawImage(im, i * 600, 110, 600, 600); x.fillStyle = "#555"; x.font = '24px "Inter Variable", sans-serif'; x.fillText((d.product === "gloves" ? T.views : T.views2)[k], i * 600 + 50, 730); }));
  x.fillStyle = "#0b0b0b"; x.font = '72px "Anton", sans-serif'; x.fillText((d.name || "Custom").toUpperCase(), 50, 95);
  x.font = '26px "Inter Variable", sans-serif'; x.fillText(`${defOf(d).one[l]}, ${sizeText(d, l)}, ${defOf(d).materials[d.material][l]}. ${T.priceT}: ${money(price(d), l)}`, 50, 800);
  visibleParts(d).forEach((p, i) => { const X = 50 + (i % 3) * 580, Y = 860 + Math.floor(i / 3) * 78; x.fillStyle = d.parts[p].hex; x.fillRect(X, Y, 54, 54); x.strokeStyle = "#0003"; x.strokeRect(X, Y, 54, 54); x.fillStyle = "#0b0b0b"; x.fillText(`${defOf(d).parts[p][l]}  ${d.parts[p].hex.toUpperCase()}`, X + 72, Y + 36); });
  return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error("png"))), "image/png"));
}
