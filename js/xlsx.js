// Reads the D365 access control workbook (.xlsx) in the browser. No outside library:
// an .xlsx file is a zip of XML files, unpacked here with the browser's DecompressionStream.

// ------------------------------------------------------------------ zip
async function inflateRaw(bytes) {
  const ds = new DecompressionStream("deflate-raw");
  const stream = new Blob([bytes]).stream().pipeThrough(ds);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function unzip(buf) {
  const u8 = new Uint8Array(buf);
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  let eocd = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 70000); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error("This file isn't an Excel workbook (.xlsx).");
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const entries = new Map();
  const dec = new TextDecoder();
  for (let n = 0; n < count; n++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const flags = dv.getUint16(p + 8, true);
    const method = dv.getUint16(p + 10, true);
    const time = dv.getUint16(p + 12, true), date = dv.getUint16(p + 14, true);
    const crc = dv.getUint32(p + 16, true);
    const csize = dv.getUint32(p + 20, true);
    const usize = dv.getUint32(p + 24, true);
    const nameLen = dv.getUint16(p + 28, true), extraLen = dv.getUint16(p + 30, true), cmtLen = dv.getUint16(p + 32, true);
    const local = dv.getUint32(p + 42, true);
    const name = dec.decode(u8.subarray(p + 46, p + 46 + nameLen));
    entries.set(name, { name, flags, method, time, date, crc, csize, usize, local });
    p += 46 + nameLen + extraLen + cmtLen;
  }
  const rawOf = (e) => {
    const lnl = dv.getUint16(e.local + 26, true), lel = dv.getUint16(e.local + 28, true);
    const start = e.local + 30 + lnl + lel;
    return u8.subarray(start, start + e.csize);
  };
  return {
    has: (name) => entries.has(name),
    entries: () => [...entries.values()],
    raw: (name) => rawOf(entries.get(name)),
    async text(name) {
      const e = entries.get(name);
      if (!e) return null;
      const raw = rawOf(e);
      const data = e.method === 0 ? raw : e.method === 8 ? await inflateRaw(raw) : null;
      if (!data) throw new Error("This workbook uses a compression the website can't read. Save it again in Excel and retry.");
      return dec.decode(data);
    },
  };
}

// ------------------------------------------------------------------ xml helpers
const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
export function unxml(s) {
  return s.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (m, e) =>
    e[0] === "#" ? String.fromCodePoint(e[1] === "x" ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : ENT[e]);
}
function attr(attrs, name) {
  const m = new RegExp(`\\b${name}="([^"]*)"`).exec(attrs);
  return m ? unxml(m[1]) : null;
}
function texts(inner) {
  let out = "";
  const re = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
  let m;
  while ((m = re.exec(inner))) out += m[1];
  return unxml(out);
}
export function colIndex(letters) {
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n;
}

// ------------------------------------------------------------------ workbook
export async function readWorkbook(buf) {
  const zip = buf && buf.entries ? buf : await unzip(buf);
  const wbXml = await zip.text("xl/workbook.xml");
  if (!wbXml) throw new Error("This file isn't an Excel workbook (.xlsx).");
  const relsXml = (await zip.text("xl/_rels/workbook.xml.rels")) || "";
  const rels = {};
  for (const m of relsXml.matchAll(/<Relationship\b([^>]*)\/?>/g)) rels[attr(m[1], "Id")] = attr(m[1], "Target");
  const sheets = {};
  for (const m of wbXml.matchAll(/<sheet\b([^>]*)\/?>/g)) {
    const name = attr(m[1], "name");
    const rid = attr(m[1], "r:id") || attr(m[1], "id");
    let target = rels[rid] || "";
    target = target.startsWith("/") ? target.slice(1) : "xl/" + target.replace(/^\.\//, "");
    sheets[name] = target;
  }
  let shared = [];
  const ssXml = await zip.text("xl/sharedStrings.xml");
  if (ssXml) shared = [...ssXml.matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => texts(m[1]));
  return {
    zip,
    sheetPaths: sheets,
    sheetNames: Object.keys(sheets),
    // rows: Map(rowNumber -> Map(colNumber -> {v, f})) ; v is string | number | boolean | ""
    async sheet(name) {
      const path = sheets[name];
      if (!path) return null;
      const xml = await zip.text(path);
      if (xml == null) return null;
      return parseSheet(xml, shared);
    },
  };
}

export function parseSheet(xml, shared = []) {
  const rows = new Map();
  const re = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
  let m;
  while ((m = re.exec(xml))) {
    const attrs = m[1], inner = m[2] || "";
    const ref = attr(attrs, "r");
    if (!ref) continue;
    const rm = /^([A-Z]+)(\d+)$/.exec(ref);
    if (!rm) continue;
    const t = attr(attrs, "t") || "n";
    const hasF = inner.includes("<f");
    const vm = /<v>([\s\S]*?)<\/v>/.exec(inner);
    let v = "";
    if (t === "s") v = vm ? shared[Number(vm[1])] ?? "" : "";
    else if (t === "inlineStr") v = texts(inner);
    else if (t === "str") v = vm ? unxml(vm[1]) : "";
    else if (t === "b") v = vm ? vm[1] === "1" : "";
    else if (t === "e") v = "";
    else v = vm ? Number(vm[1]) : "";
    if (v === "" && !hasF) continue;
    const r = Number(rm[2]);
    if (!rows.has(r)) rows.set(r, new Map());
    rows.get(r).set(colIndex(rm[1]), { v, f: hasF });
  }
  return rows;
}

// ------------------------------------------------------------------ values
export function excelDate(v) {
  if (typeof v === "number" && v > 20000 && v < 80000) {
    const d = new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86400000);
    return d.toISOString().slice(0, 10);
  }
  if (typeof v !== "string") return "";
  const s = v.trim();
  let m = /(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);
  if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  const MON = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
  m = /(\d{1,2})[-\s/]([A-Za-z]{3})[A-Za-z]*[-\s/,]+(\d{4})/.exec(s);
  if (m && MON.includes(m[2].toLowerCase())) return `${m[3]}-${String(MON.indexOf(m[2].toLowerCase()) + 1).padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  m = /(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(s); // day/month/year, as used in Saudi Arabia
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return "";
}

// ------------------------------------------------------------------ zip writing
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
export function crc32(u8) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < u8.length; i++) c = CRC_TABLE[(c ^ u8[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}
async function deflateRaw(bytes) {
  const cs = new CompressionStream("deflate-raw");
  const stream = new Blob([bytes]).stream().pipeThrough(cs);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

// Rebuilds the zip: entries named in `changed` (name -> text) are compressed again, the rest are copied as they are.
export async function rezip(zip, changed) {
  const enc = new TextEncoder();
  const parts = [];
  const central = [];
  let offset = 0;
  for (const e of zip.entries()) {
    let { method, crc, csize, usize, time, date } = e;
    let data;
    if (changed.has(e.name)) {
      const plain = enc.encode(changed.get(e.name));
      crc = crc32(plain); usize = plain.length;
      data = await deflateRaw(plain); csize = data.length; method = 8;
    } else data = zip.raw(e.name);
    const nameBytes = enc.encode(e.name);
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, method, true);
    lh.setUint16(10, time, true); lh.setUint16(12, date, true); lh.setUint32(14, crc, true);
    lh.setUint32(18, csize, true); lh.setUint32(22, usize, true); lh.setUint16(26, nameBytes.length, true); lh.setUint16(28, 0, true);
    parts.push(new Uint8Array(lh.buffer), nameBytes, data);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true);
    ch.setUint16(10, method, true); ch.setUint16(12, time, true); ch.setUint16(14, date, true); ch.setUint32(16, crc, true);
    ch.setUint32(20, csize, true); ch.setUint32(24, usize, true); ch.setUint16(28, nameBytes.length, true);
    ch.setUint32(42, offset, true);
    central.push(new Uint8Array(ch.buffer), nameBytes);
    offset += 30 + nameBytes.length + data.length;
  }
  const cdSize = central.reduce((a, b) => a + b.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, zip.entries().length, true); end.setUint16(10, zip.entries().length, true);
  end.setUint32(12, cdSize, true); end.setUint32(16, offset, true);
  return new Blob([...parts, ...central, new Uint8Array(end.buffer)], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}

export function colLetter(n) {
  let s = "";
  while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); }
  return s;
}
export function xmlEsc(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]))
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "");
}
export function isoToSerial(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 86400000);
}

// A new zip from scratch: files = [{ name, text }]
export async function makeZip(files) {
  const enc = new TextEncoder();
  const now = new Date();
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  const entries = [];
  const raws = new Map();
  for (const f of files) {
    const plain = enc.encode(f.text);
    const data = await deflateRaw(plain);
    entries.push({ name: f.name, method: 8, crc: crc32(plain), csize: data.length, usize: plain.length, time, date });
    raws.set(f.name, data);
  }
  return rezip({ entries: () => entries, raw: (n) => raws.get(n) }, new Map());
}

// One-sheet Excel file for a list on the website. cols: [{ en, ar, width }], rows: arrays of values.
// Values: number -> number cell, "YYYY-MM-DD" -> date cell, anything else -> text.
export async function tableToXlsx(sheetName, cols, rows, { title = "" } = {}) {
  const esc = xmlEsc;
  const isIso = (v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
  const width = cols.map((c, i) => Math.min(60, Math.max(10, (c.en || "").length + 2, (c.ar || "").length + 2,
    ...rows.slice(0, 500).map((r) => (r[i] == null ? 0 : String(r[i]).length + 2)))));
  const startRow = title ? 3 : 1;
  const cell = (ref, v, style) => {
    if (v == null || v === "") return "";
    if (typeof v === "number" && isFinite(v)) return `<c r="${ref}" s="${style}"><v>${v}</v></c>`;
    if (isIso(v)) return `<c r="${ref}" s="3"><v>${isoToSerial(v)}</v></c>`;
    return `<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
  };
  let sheetRows = "";
  if (title) sheetRows += `<row r="1" ht="24" customHeight="1">${cell("A1", title, 4)}</row>`;
  sheetRows += `<row r="${startRow}" ht="34" customHeight="1">${cols.map((c, i) =>
    cell(colLetter(i + 1) + startRow, c.ar ? `${c.en}\n${c.ar}` : c.en, 1)).join("")}</row>`;
  rows.forEach((r, k) => {
    const rn = startRow + 1 + k;
    sheetRows += `<row r="${rn}">${r.map((v, i) => cell(colLetter(i + 1) + rn, v, 2)).join("")}</row>`;
  });
  const last = colLetter(cols.length) + (startRow + rows.length);
  const sheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheetViews><sheetView workbookViewId="0"><pane ySplit="${startRow}" topLeftCell="A${startRow + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
<sheetFormatPr defaultRowHeight="15"/>
<cols>${width.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols>
<sheetData>${sheetRows}</sheetData>
${rows.length ? `<autoFilter ref="A${startRow}:${last}"/>` : ""}
<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/>
<pageSetup paperSize="9" orientation="landscape" fitToHeight="0"/>
</worksheet>`;
  const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="1"><numFmt numFmtId="164" formatCode="dd\\-mmm\\-yyyy"/></numFmts>
<fonts count="4"><font><sz val="11"/><name val="Aptos"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Aptos"/></font>
<font><b/><sz val="14"/><color rgb="FF13426B"/><name val="Aptos"/></font><font><sz val="11"/><name val="Calibri"/></font></fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FF13426B"/><bgColor rgb="FF13426B"/></patternFill></fill></fills>
<borders count="2"><border/><border><left style="thin"><color rgb="FFD0D7E2"/></left><right style="thin"><color rgb="FFD0D7E2"/></right><top style="thin"><color rgb="FFD0D7E2"/></top><bottom style="thin"><color rgb="FFD0D7E2"/></bottom></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="5"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="top"/></xf>
<xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="top"/></xf>
<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;
  const name = esc(sheetName.replace(/[\\/?*[\]:]/g, " ").slice(0, 31));
  const files = [
    { name: "[Content_Types].xml", text: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>` },
    { name: "_rels/.rels", text: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>` },
    { name: "xl/workbook.xml", text: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${name}" sheetId="1" r:id="rId1"/></sheets>
${rows.length ? `<definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">'${name.replace(/'/g, "''")}'!$A$${startRow}:$${colLetter(cols.length)}$${startRow + rows.length}</definedName></definedNames>` : ""}</workbook>` },
    { name: "xl/_rels/workbook.xml.rels", text: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>` },
    { name: "xl/styles.xml", text: styles },
    { name: "xl/worksheets/sheet1.xml", text: sheet },
  ];
  return makeZip(files);
}
