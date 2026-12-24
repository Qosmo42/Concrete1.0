import { candidateInput } from "./music";
export function parseMusicCsv(text: string) {
  if (text.length > 200000) throw new Error("Import up to 200 KB at a time.");
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      if (quoted && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = !quoted;
    } else if (c === "," && !quoted) {
      row.push(cell);
      cell = "";
    } else if (c === "\n" && !quoted) {
      row.push(cell.replace(/\r$/, ""));
      rows.push(row);
      row = [];
      cell = "";
    } else cell += c;
  }
  if (quoted) throw new Error("CSV has an unfinished quoted field.");
  if (cell || row.length) {
    row.push(cell.replace(/\r$/, ""));
    rows.push(row);
  }
  const header =
    rows.shift()?.map((v) =>
      v
        .trim()
        .replace(/^\uFEFF/, "")
        .toLowerCase(),
    ) ?? [];
  const artist = header.indexOf("artist"),
    title = header.indexOf("title");
  if (artist < 0 || title < 0) throw new Error("CSV needs artist and title columns.");
  const result = rows
    .filter((r) => r.some((c) => c.trim()))
    .map((r) =>
      candidateInput.parse({
        artist: r[artist],
        title: r[title],
        category: "familiar",
        source: "csv_import",
      }),
    );
  if (result.length > 300) throw new Error("Import up to 300 songs at a time.");
  return result;
}
export function downloadMusicExport(data: unknown) {
  const blob = new Blob([JSON.stringify(data, null, 2)], {
    type: "application/json;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "mickeyradio-independent-music.json";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
