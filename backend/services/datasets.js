import { unzipSync, strFromU8 } from 'fflate';
import { genId } from '../lib/db.js';
import { HYDERABAD_WARDS, resolveAuthorityChain } from '../lib/hyderabad.js';

export function ingestUploadedDataset(db, { name, version = 'v1', buffer, extension }) {
  const ts = new Date().toISOString();
  const datasetId = genId('dst');
  let rows = [];
  let status = 'Ready';
  const errors = [];
  let generated = { wards: 0, roads: 0 };

  try {
    rows = parseTabular(buffer, extension);
    for (const row of rows) {
      const wardName = String(row.ward || row.locality || row.Ward || row.Locality || '').trim();
      const roadName = String(row.road || row.road_name || row.Road || row['Road Name'] || '').trim();
      const score = Number(row.health_score ?? row.score ?? row.Health ?? row['Health Score']);
      const zoneName = String(row.zone || row.Zone || '').trim();

      if (wardName && Number.isFinite(score)) {
        const clamped = Math.max(0, Math.min(100, Math.round(score)));
        const existingWard = db.prepare('SELECT id FROM wards WHERE LOWER(name) = LOWER(?)').get(wardName);
        if (existingWard) {
          db.prepare('UPDATE wards SET health_score = ?, updated_at = ? WHERE id = ?').run(clamped, ts, existingWard.id);
        } else {
          const refWard = HYDERABAD_WARDS[0];
          db.prepare(`
            INSERT INTO wards (id, name, zone, district, state, country, lat, lng, length_km, health_score, footpath_coverage_percent, ward_office, department, created_at, updated_at)
            VALUES (?, ?, ?, 'Hyderabad', 'Telangana', 'India', ?, ?, 15.0, ?, 55, ?, 'GHMC Engineering (Roads & Maintenance) Department', ?, ?)
          `).run(
            genId('ward'),
            wardName,
            zoneName || refWard.zone,
            refWard.lat + (Math.random() - 0.5) * 0.04,
            refWard.lng + (Math.random() - 0.5) * 0.04,
            clamped,
            `GHMC ${wardName} Circle Office`,
            ts,
            ts
          );
          generated.wards += 1;
        }
      }

      if (roadName && Number.isFinite(score)) {
        const clamped = Math.max(0, Math.min(100, Math.round(score)));
        const existingRoad = db.prepare('SELECT id FROM roads WHERE LOWER(name) = LOWER(?)').get(roadName);
        if (existingRoad) {
          const st = clamped >= 80 ? 'Excellent' : clamped >= 60 ? 'Good' : clamped >= 40 ? 'Moderate' : 'Critical';
          db.prepare('UPDATE roads SET health_score = ?, status = ?, updated_at = ? WHERE id = ?').run(clamped, st, ts, existingRoad.id);
        } else {
          const w = HYDERABAD_WARDS.find((x) => x.name.toLowerCase() === wardName.toLowerCase()) || HYDERABAD_WARDS[0];
          const chain = resolveAuthorityChain({ ward: w.name, category: 'Pothole', road: { name: roadName, owner_type: 'GHMC' } });
          const st = clamped >= 80 ? 'Excellent' : clamped >= 60 ? 'Good' : clamped >= 40 ? 'Moderate' : 'Critical';
          db.prepare(`
            INSERT INTO roads (id, name, road_code, road_type, owner_type, ward, zone, district, state, country, authority_name, status, length_km, health_score, coordinates_json, created_at, updated_at)
            VALUES (?, ?, ?, 'Urban Street', 'GHMC', ?, ?, ?, 'Telangana', 'India', ?, ?, 2.0, ?, ?, ?, ?)
          `).run(
            genId('road'),
            roadName,
            `GHMC-IMP-${Math.floor(100 + Math.random() * 899)}`,
            w.name,
            zoneName || w.zone,
            w.district,
            chain.primaryAuthority,
            st,
            clamped,
            JSON.stringify([[w.lat, w.lng], [w.lat + 0.004, w.lng + 0.004]]),
            ts,
            ts
          );
          generated.roads += 1;
        }
      }
    }
  } catch (err) {
    status = 'Failed';
    errors.push(err.message);
  }

  const columns = rows.length ? Object.keys(rows[0]) : [];
  db.prepare(`
    INSERT INTO datasets (id, name, file_name, version, status, city, rows_processed, generated_json, detected_columns_json, dataset_type, errors_json, upload_date, updated_date)
    VALUES (?, ?, ?, ?, ?, 'Hyderabad', ?, ?, ?, 'ward_road_health', ?, ?, ?)
  `).run(
    datasetId,
    name || 'Hyderabad Dataset',
    name || 'dataset.csv',
    version,
    status,
    rows.length,
    JSON.stringify(generated),
    JSON.stringify(columns),
    JSON.stringify(errors),
    ts,
    ts
  );

  return db.prepare('SELECT * FROM datasets WHERE id = ?').get(datasetId);
}

function parseTabular(buffer, extension) {
  const ext = String(extension || '').toLowerCase();
  if (ext === 'csv') return parseCsv(buffer.toString('utf8'));
  if (ext === 'xlsx') return parseXlsx(buffer);
  throw new Error(`Unsupported file type: .${ext} (use .csv or .xlsx)`);
}

function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let quote = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];
    if (ch === '"' && quote && next === '"') { cell += '"'; i++; continue; }
    if (ch === '"') { quote = !quote; continue; }
    if (ch === ',' && !quote) { row.push(cell.trim()); cell = ''; continue; }
    if ((ch === '\n' || ch === '\r') && !quote) {
      if (ch === '\r' && next === '\n') i++;
      row.push(cell.trim());
      cell = '';
      if (row.some(Boolean)) rows.push(row);
      row = [];
      continue;
    }
    cell += ch;
  }
  row.push(cell.trim());
  if (row.some(Boolean)) rows.push(row);
  return matrixToObjects(rows);
}

function parseXlsx(buffer) {
  const files = unzipSync(new Uint8Array(buffer));
  const sharedXml = files['xl/sharedStrings.xml'] ? strFromU8(files['xl/sharedStrings.xml']) : '';
  const shared = [];
  const siMatches = sharedXml.matchAll(/<si[\s\S]*?<\/si>/g);
  for (const m of siMatches) {
    const texts = [...m[0].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((x) => decodeXml(x[1]));
    shared.push(texts.join(''));
  }

  const sheetKey = Object.keys(files).find((k) => /^xl\/worksheets\/sheet1\.xml$/i.test(k)) ||
    Object.keys(files).find((k) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(k));
  if (!sheetKey) throw new Error('No worksheet found in XLSX');

  const sheetXml = strFromU8(files[sheetKey]);
  const matrix = [];
  for (const rowMatch of sheetXml.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
    const row = [];
    for (const cMatch of rowMatch[1].matchAll(/<c([^>]*)>([\s\S]*?)<\/c>/g)) {
      const attrs = cMatch[1];
      const body = cMatch[2];
      const typeMatch = attrs.match(/t="([^"]+)"/);
      const type = typeMatch ? typeMatch[1] : '';
      const valMatch = body.match(/<v>([\s\S]*?)<\/v>/);
      let val = valMatch ? valMatch[1] : '';
      if (type === 's' && val !== '') val = shared[Number(val)] ?? '';
      row.push(decodeXml(val));
    }
    if (row.some(Boolean)) matrix.push(row);
  }
  return matrixToObjects(matrix);
}

function matrixToObjects(matrix) {
  if (matrix.length < 2) return [];
  const headers = matrix[0].map((h) => String(h || '').trim());
  return matrix.slice(1).map((r) => {
    const obj = {};
    headers.forEach((h, i) => {
      if (h) obj[h] = r[i] ?? '';
    });
    return obj;
  });
}

function decodeXml(str) {
  return String(str || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"');
}
