import * as XLSX from "xlsx";
import JSZip from "jszip";

/**
 * Extracts all valid spreadsheet files (.xlsx, .xls, .csv) from a ZIP archive,
 * ignoring macOS metadata and hidden files.
 */
export async function extractSpreadsheetsFromZip(zipFile: File): Promise<File[]> {
  const zip = new JSZip();
  const loaded = await zip.loadAsync(zipFile);
  const files: File[] = [];

  for (const [relativePath, entry] of Object.entries(loaded.files)) {
    if (entry.dir) continue;
    const lower = relativePath.toLowerCase();
    if (lower.includes("__macosx") || lower.startsWith(".") || lower.includes("/.")) {
      continue;
    }
    // Exclude "Estructura" catalog from monthly payroll list if present in zip
    if (lower.includes("estructura")) {
      continue;
    }
    if (lower.endsWith(".xlsx") || lower.endsWith(".xls") || lower.endsWith(".csv")) {
      const blob = await entry.async("blob");
      const baseName = relativePath.split("/").pop() || relativePath;
      files.push(new File([blob], baseName, { type: blob.type }));
    }
  }

  files.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }));
  return files;
}

/**
 * Searches a ZIP archive for an Estructura Ítems file (e.g. containing 'estructura').
 */
export async function extractEstructuraFromZip(zipFile: File): Promise<File | null> {
  const zip = new JSZip();
  const loaded = await zip.loadAsync(zipFile);
  for (const [relativePath, entry] of Object.entries(loaded.files)) {
    if (entry.dir) continue;
    const lower = relativePath.toLowerCase();
    if (lower.includes("__macosx") || lower.startsWith(".") || lower.includes("/.")) continue;
    if (lower.includes("estructura") && (lower.endsWith(".xlsx") || lower.endsWith(".xls") || lower.endsWith(".csv"))) {
      const blob = await entry.async("blob");
      const baseName = relativePath.split("/").pop() || relativePath;
      return new File([blob], baseName, { type: blob.type });
    }
  }
  return null;
}

/**
 * Parses a CSV string into a 2D array of values, supporting both ';' and ',' delimiters
 * as well as quoted fields.
 */
function parseCsvToMatrix(text: string): any[][] {
  const lines = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
  // Remove trailing empty lines
  while (lines.length > 0 && lines[lines.length - 1].trim() === "") {
    lines.pop();
  }
  if (lines.length === 0) return [];

  // Detect delimiter from first 5 non-empty lines
  const sampleLines = lines.filter((l) => l.trim().length > 0).slice(0, 5);
  let semiCount = 0;
  let commaCount = 0;
  for (const l of sampleLines) {
    semiCount += (l.match(/;/g) || []).length;
    commaCount += (l.match(/,/g) || []).length;
  }
  const delimiter = semiCount >= commaCount && semiCount > 0 ? ";" : ",";

  const matrix: any[][] = [];
  for (const line of lines) {
    const row: any[] = [];
    let current = "";
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === delimiter && !inQuotes) {
        row.push(current.trim());
        current = "";
      } else {
        current += ch;
      }
    }
    row.push(current.trim());
    matrix.push(row);
  }
  return matrix;
}

/**
 * Reads an uploaded Excel (.xlsx, .xls) or CSV (.csv) file into a raw 2D matrix (any[][]),
 * preserving UTF-8 / Latin-1 accents and handling semicolon-delimited Chilean CSVs.
 */
export async function readFileToRawMatrix(file: File): Promise<any[][]> {
  const buffer = await file.arrayBuffer();
  const isCsv = file.name.toLowerCase().endsWith(".csv");

  if (isCsv) {
    const uint8 = new Uint8Array(buffer);
    let text = new TextDecoder("utf-8", { fatal: false }).decode(uint8);
    if (text.includes("\uFFFD")) {
      text = new TextDecoder("iso-8859-1").decode(uint8);
    }
    // Strip UTF-8 BOM if present
    if (text.charCodeAt(0) === 0xfeff) {
      text = text.slice(1);
    }
    return parseCsvToMatrix(text);
  }

  const workbook = XLSX.read(buffer, { type: "array", raw: true });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) return [];
  const worksheet = workbook.Sheets[firstSheetName];
  return XLSX.utils.sheet_to_json(worksheet, {
    header: 1,
    defval: null,
    raw: true,
  }) as any[][];
}

/**
 * Reads an uploaded Excel (.xlsx, .xls) or CSV (.csv) file into an array of row objects
 * (Record<string, any>[]) using the first non-empty row as headers.
 */
export async function readFileToRowObjects(
  file: File
): Promise<Record<string, any>[]> {
  const matrix = await readFileToRawMatrix(file);
  if (matrix.length < 2) return [];

  // Find first row with at least 2 non-empty values
  let headerIdx = 0;
  for (let i = 0; i < Math.min(10, matrix.length); i++) {
    const nonEmpty = (matrix[i] || []).filter(
      (c) => c !== null && c !== undefined && String(c).trim() !== ""
    );
    if (nonEmpty.length >= 2) {
      headerIdx = i;
      break;
    }
  }

  const headers = (matrix[headerIdx] || []).map((h, idx) =>
    h !== null && h !== undefined && String(h).trim() !== ""
      ? String(h).trim()
      : `Col_${idx}`
  );

  const result: Record<string, any>[] = [];
  for (let r = headerIdx + 1; r < matrix.length; r++) {
    const rowArr = matrix[r] || [];
    const nonEmpty = rowArr.some(
      (c) => c !== null && c !== undefined && String(c).trim() !== ""
    );
    if (!nonEmpty) continue;
    const obj: Record<string, any> = {};
    for (let c = 0; c < headers.length; c++) {
      obj[headers[c]] = rowArr[c] !== undefined ? rowArr[c] : null;
    }
    result.push(obj);
  }
  return result;
}
