import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { scheduleFirebaseSync } from './firebaseSync.js';
import {
  getNextNumericLeadId,
  type AttendanceRecord,
  type ClientPaymentRecord,
  type EmployeePayoutRecord,
  type EmployeeRecord,
  type EmployeeSaleRecord,
  type LeadPriority,
  type LeadRecord,
  type LeadStatus,
  type PaidClientRecord,
} from './db.js';
import { VALID_PRIORITIES, VALID_STATUSES } from './validation.js';

const execFileAsync = promisify(execFile);

export const SHEET_HEADERS = [
  'ID',
  'Name',
  'Company',
  'Phone',
  'WhatsApp',
  'Email',
  'Address',
  'City',
  'Lat',
  'Lng',
  'Status',
  'Priority',
  'Source',
  'Service Interest',
  'Estimated Value',
  'Next Follow-Up',
  'Notes',
  'Shop Map Link',
  'Prepared Website',
  'Updated At',
];

export interface SyncResult {
  ok: boolean;
  sheetId: string;
  sheetUrl: string;
  pushed: number;
  pulled: number;
  createdFromSheet: number;
  deletedFromSheet: number;
  lastSyncedAt: string;
  error?: string;
}

let activeSyncPromise: Promise<SyncResult> | null = null;
let debounceTimer: NodeJS.Timeout | null = null;

function resolveGsheetsBin(): string {
  if (process.platform === 'win32') {
    const homeBin = path.join(
      os.homedir(),
      '.gemini',
      'antigravity',
      'bin',
      'gsheets.cmd'
    );
    if (fs.existsSync(homeBin)) return homeBin;
    return 'gsheets.cmd';
  }
  return 'gsheets';
}

async function runGsheets(args: string[]): Promise<string> {
  const bin = resolveGsheetsBin();
  const { stdout } = await execFileAsync(bin, args, {
    timeout: 30_000,
    windowsHide: true,
    shell: process.platform === 'win32',
  });
  return stdout;
}

function escapeSheetFormula(val: string): string {
  const s = (val || '').trim();
  if (!s) return '';
  if (s.startsWith('+') || s.startsWith('=')) {
    return `'${s}`;
  }
  return s;
}

function leadToRow(lead: LeadRecord): string[] {
  return [
    lead.id,
    lead.name,
    lead.company || '',
    escapeSheetFormula(lead.phone),
    escapeSheetFormula(lead.whatsapp || lead.phone),
    lead.email || '',
    lead.address || '',
    lead.city || '',
    lead.lat !== null && lead.lat !== undefined ? String(lead.lat) : '',
    lead.lng !== null && lead.lng !== undefined ? String(lead.lng) : '',
    lead.status,
    lead.priority,
    lead.source || 'Website',
    lead.serviceInterest || 'Full Digital Marketing',
    String(lead.estimatedValue ?? 0),
    lead.nextFollowUp || '',
    lead.notes || '',
    lead.googleMapsUrl || '',
    lead.preparedWebsiteUrl || '',
    lead.updatedAt || '',
  ];
}

function normalizeRowCells(raw: unknown[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < SHEET_HEADERS.length; i++) {
    const v = raw[i];
    out.push(v === null || v === undefined ? '' : String(v).trim());
  }
  return out;
}

function computeContentHash(cells: string[]): string {
  // Hash columns 0..18 (exclude Updated At col 19 so manual sheet edits without timestamp still register cleanly)
  const payload = cells.slice(0, 19).join('\u241f');
  return crypto.createHash('sha256').update(payload).digest('hex');
}

function parseNumOrNull(val: string): number | null {
  if (!val) return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

function validStatus(val: string): LeadStatus {
  return VALID_STATUSES.includes(val as LeadStatus)
    ? (val as LeadStatus)
    : 'New';
}

function validPriority(val: string): LeadPriority {
  return VALID_PRIORITIES.includes(val as LeadPriority)
    ? (val as LeadPriority)
    : 'Warm';
}

export async function formatLeadSheet(sheetId: string): Promise<void> {
  try {
    await runGsheets([
      'mutate',
      'format',
      sheetId,
      '--sheet-id',
      '0',
      '--start-row',
      '0',
      '--end-row',
      '1',
      '--start-col',
      '0',
      '--end-col',
      String(SHEET_HEADERS.length),
      '--bold',
      '--bg-color',
      '#0B2545',
      '--fg-color',
      '#FFFFFF',
    ]);
    await runGsheets([
      'mutate',
      'freeze',
      sheetId,
      '--sheet-id',
      '0',
      '--rows',
      '1',
      '--cols',
      '2',
    ]);
    await runGsheets([
      'mutate',
      'data-validation',
      sheetId,
      'Leads!K2:K500',
      '--values',
      VALID_STATUSES.join(','),
    ]);
    await runGsheets([
      'mutate',
      'data-validation',
      sheetId,
      'Leads!L2:L500',
      '--values',
      VALID_PRIORITIES.join(','),
    ]);
  } catch (err) {
    console.warn('Sheet formatting warning (non-fatal):', err);
  }
}

async function writeFullSheet(
  sheetId: string,
  leads: LeadRecord[]
): Promise<void> {
  const rows = [SHEET_HEADERS, ...leads.map(leadToRow)];
  const tmpFile = path.join(
    os.tmpdir(),
    `bigboss-sheet-batch-${Date.now()}.json`
  );
  const ops = [
    { op: 'clear', range: 'Leads!A1:T1000' },
    { op: 'write', range: 'Leads!A1', data: rows },
  ];
  fs.writeFileSync(tmpFile, JSON.stringify(ops), 'utf8');
  try {
    await runGsheets(['mutate', 'batch', sheetId, '-f', tmpFile]);
  } finally {
    fs.rmSync(tmpFile, { force: true });
  }
}

export async function syncWithGoogleSheet(
  db: DatabaseSync,
  overrideSheetId?: string
): Promise<SyncResult> {
  if (activeSyncPromise) {
    return activeSyncPromise;
  }

  activeSyncPromise = (async (): Promise<SyncResult> => {
    const settingRow = db
      .prepare('SELECT value FROM settings WHERE key = ?')
      .get('googleSheetId') as { value: string } | undefined;
    const sheetId = (overrideSheetId || settingRow?.value || '').trim();
    const sheetUrl = sheetId
      ? `https://docs.google.com/spreadsheets/d/${sheetId}/edit`
      : '';

    if (!sheetId) {
      return {
        ok: false,
        sheetId: '',
        sheetUrl: '',
        pushed: 0,
        pulled: 0,
        createdFromSheet: 0,
        deletedFromSheet: 0,
        lastSyncedAt: '',
        error: 'No Google Sheet ID configured.',
      };
    }

    const now = new Date().toISOString();
    let pushed = 0;
    let pulled = 0;
    let createdFromSheet = 0;
    let deletedFromSheet = 0;

    // 1. Read current Sheet rows
    let rawOutput = '';
    try {
      rawOutput = await runGsheets([
        'readonly',
        'read',
        sheetId,
        'Leads!A1:T1000',
        '--json',
      ]);
    } catch (err: any) {
      return {
        ok: false,
        sheetId,
        sheetUrl,
        pushed: 0,
        pulled: 0,
        createdFromSheet: 0,
        deletedFromSheet: 0,
        lastSyncedAt: '',
        error: err?.message || 'Failed to read Google Sheet',
      };
    }

    const parsed = rawOutput.trim() ? JSON.parse(rawOutput) : null;
    const sheetMatrix: unknown[][] = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.values)
        ? parsed.values
        : [];

    const dbLeads = db
      .prepare('SELECT * FROM leads ORDER BY CAST(id AS INTEGER) ASC, datetime(createdAt) ASC')
      .all() as unknown as LeadRecord[];
    const dbById = new Map<string, LeadRecord>(dbLeads.map((l) => [l.id, l]));

    const snapshotRows = db
      .prepare('SELECT leadId, rowHash FROM sheet_sync_snapshot')
      .all() as { leadId: string; rowHash: string }[];
    const snapshotById = new Map<string, string>(
      snapshotRows.map((s) => [s.leadId, s.rowHash])
    );

    // If sheet is completely empty (brand new), initialize & push all DB leads
    if (sheetMatrix.length === 0) {
      await writeFullSheet(sheetId, dbLeads);
      await formatLeadSheet(sheetId);

      const upsertSnap = db.prepare(
        'INSERT INTO sheet_sync_snapshot (leadId, rowHash, syncedAt) VALUES (?, ?, ?) ON CONFLICT(leadId) DO UPDATE SET rowHash = excluded.rowHash, syncedAt = excluded.syncedAt'
      );
      for (const lead of dbLeads) {
        upsertSnap.run(lead.id, computeContentHash(leadToRow(lead)), now);
      }
      db.prepare(
        'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
      ).run('lastSheetSyncAt', now);

      return {
        ok: true,
        sheetId,
        sheetUrl,
        pushed: dbLeads.length,
        pulled: 0,
        createdFromSheet: 0,
        deletedFromSheet: 0,
        lastSyncedAt: now,
      };
    }

    // Parse data rows (skip header row 0)
    const dataRows = sheetMatrix.slice(1).map(normalizeRowCells);
    const seenSheetIds = new Set<string>();
    let needsSheetWrite = false;

    // Check if header row needs repair
    const headerRow = normalizeRowCells(sheetMatrix[0] || []);
    if (headerRow[0] !== 'ID' || headerRow[1] !== 'Name') {
      needsSheetWrite = true;
    }

    for (const cells of dataRows) {
      const rowId = cells[0];
      const name = cells[1];
      const phone = cells[3];

      // Skip blank rows
      if (!name && !phone && !rowId) continue;

      if (rowId) seenSheetIds.add(rowId);

      const sheetHash = computeContentHash(cells);

      if (!rowId || (!dbById.has(rowId) && !snapshotById.has(rowId))) {
        // New lead added directly in Google Sheet!
        if (!name || !phone) continue;
        const newId = rowId || getNextNumericLeadId(db);
        seenSheetIds.add(newId);

        const lat = parseNumOrNull(cells[8]);
        const lng = parseNumOrNull(cells[9]);
        const estVal = Math.max(0, Number(cells[14]) || 0);
        const status = validStatus(cells[10]);
        const priority = validPriority(cells[11]);

        db.prepare(
          `INSERT INTO leads (
            id, name, company, phone, whatsapp, email, address, city, lat, lng,
            status, priority, source, serviceInterest, estimatedValue, notes,
            nextFollowUp, lastContactedAt, googleMapsUrl, preparedWebsiteUrl, createdAt, updatedAt
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          newId,
          name,
          cells[2],
          phone,
          cells[4] || phone,
          cells[5],
          cells[6],
          cells[7],
          lat,
          lng,
          status,
          priority,
          cells[12] || 'Google Sheet',
          cells[13] || 'Full Digital Marketing',
          estVal,
          cells[16],
          cells[15],
          '',
          cells[17],
          cells[18],
          now,
          now
        );

        db.prepare(
          'INSERT INTO activities (id, leadId, type, summary, details, createdAt) VALUES (?, ?, ?, ?, ?, ?)'
        ).run(
          crypto.randomUUID(),
          newId,
          'created',
          'Lead imported from Google Sheet',
          `Status: ${status} • Priority: ${priority}`,
          now
        );

        createdFromSheet++;
        needsSheetWrite = true;
        continue;
      }

      const dbLead = dbById.get(rowId);
      const snapHash = snapshotById.get(rowId);

      if (!dbLead && snapHash) {
        // Deleted in App since last sync -> Sheet should remove it
        needsSheetWrite = true;
        continue;
      }

      if (dbLead) {
        const dbHash = computeContentHash(leadToRow(dbLead));
        const appChanged = snapHash !== dbHash;
        const sheetChanged = snapHash !== sheetHash;

        if (sheetChanged && !appChanged) {
          // Edited in Google Sheet -> Pull into SQLite
          const newStatus = validStatus(cells[10]);
          const newPriority = validPriority(cells[11]);
          const lat = parseNumOrNull(cells[8]);
          const lng = parseNumOrNull(cells[9]);
          const estVal = Math.max(0, Number(cells[14]) || 0);
          const safePhone =
            phone && !phone.startsWith('#') ? phone : dbLead.phone;
          const safeWhatsapp =
            cells[4] && !cells[4].startsWith('#')
              ? cells[4]
              : safePhone;

          db.prepare(
            `UPDATE leads SET
              name = ?, company = ?, phone = ?, whatsapp = ?, email = ?,
              address = ?, city = ?, lat = ?, lng = ?,
              status = ?, priority = ?, source = ?, serviceInterest = ?,
              estimatedValue = ?, nextFollowUp = ?, notes = ?,
              googleMapsUrl = ?, preparedWebsiteUrl = ?, updatedAt = ?
            WHERE id = ?`
          ).run(
            name || dbLead.name,
            cells[2],
            safePhone,
            safeWhatsapp,
            cells[5],
            cells[6],
            cells[7],
            lat,
            lng,
            newStatus,
            newPriority,
            cells[12] || dbLead.source,
            cells[13] || dbLead.serviceInterest,
            estVal,
            cells[15],
            cells[16],
            cells[17],
            cells[18],
            now,
            rowId
          );

          if (newStatus !== dbLead.status) {
            db.prepare(
              'INSERT INTO activities (id, leadId, type, summary, details, createdAt) VALUES (?, ?, ?, ?, ?, ?)'
            ).run(
              crypto.randomUUID(),
              rowId,
              'status_change',
              `Status changed from ${dbLead.status} to ${newStatus} (via Google Sheet)`,
              '',
              now
            );
          }

          pulled++;
        } else if (appChanged) {
          // Edited in App -> Push to Sheet
          pushed++;
          needsSheetWrite = true;
        }
      }
    }

    // Check for leads created in App that aren't in Sheet yet, or leads deleted in Sheet
    for (const lead of dbLeads) {
      if (!seenSheetIds.has(lead.id)) {
        const snapHash = snapshotById.get(lead.id);
        const dbHash = computeContentHash(leadToRow(lead));
        if (snapHash && snapHash === dbHash) {
          // Was previously synced, unmodified in App, and removed from Sheet -> delete from App
          db.prepare('DELETE FROM leads WHERE id = ?').run(lead.id);
          deletedFromSheet++;
        } else {
          // Newly created in App -> push to Sheet
          pushed++;
          needsSheetWrite = true;
        }
      }
    }

    const finalLeads = db
      .prepare('SELECT * FROM leads ORDER BY CAST(id AS INTEGER) ASC, datetime(createdAt) ASC')
      .all() as unknown as LeadRecord[];

    if (needsSheetWrite) {
      await writeFullSheet(sheetId, finalLeads);
    }

    // Refresh snapshots for all current leads
    db.exec('DELETE FROM sheet_sync_snapshot;');
    const insertSnap = db.prepare(
      'INSERT INTO sheet_sync_snapshot (leadId, rowHash, syncedAt) VALUES (?, ?, ?)'
    );
    for (const lead of finalLeads) {
      insertSnap.run(lead.id, computeContentHash(leadToRow(lead)), now);
    }

    db.prepare(
      'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
    ).run('lastSheetSyncAt', now);

    await syncAttendanceTab(db, sheetId);
    await syncPaidClientsAndPaymentsTabs(db, sheetId);
    await syncEmployeeEarningsTab(db, sheetId);

    return {
      ok: true,
      sheetId,
      sheetUrl,
      pushed,
      pulled,
      createdFromSheet,
      deletedFromSheet,
      lastSyncedAt: now,
    };
  })().finally(() => {
    activeSyncPromise = null;
  });

  return activeSyncPromise;
}

export function scheduleBackgroundSync(db: DatabaseSync): void {
  if (process.env.VITEST) return;

  scheduleFirebaseSync(db);

  const autoSyncRow = db
    .prepare('SELECT value FROM settings WHERE key = ?')
    .get('googleSheetAutoSync') as { value: string } | undefined;

  if (autoSyncRow?.value !== 'true') return;

  if (debounceTimer) clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => {
    syncWithGoogleSheet(db).catch((err) =>
      console.warn('Background Google Sheet sync failed:', err)
    );
  }, 800);
}

const ATTENDANCE_HEADERS = [
  'Date',
  'Name',
  'Status',
  'Shop Visited',
  'Distance (m)',
  'Check-In',
  'Check-Out',
  'Location',
  'GPS Map Link',
  'Selfie URL',
  'Notes',
  'Updated At',
];

async function syncAttendanceTab(
  db: DatabaseSync,
  sheetId: string
): Promise<void> {
  try {
    const records = db
      .prepare(
        'SELECT * FROM attendance ORDER BY date DESC, datetime(updatedAt) DESC'
      )
      .all() as unknown as AttendanceRecord[];

    // Ensure Attendance sheet tab exists
    const sheetsJson = await runGsheets([
      'readonly',
      'list-sheets',
      sheetId,
      '--json',
    ]);
    const sheets = JSON.parse(sheetsJson || '[]') as { title: string }[];
    if (!sheets.some((s) => s.title === 'Attendance')) {
      await runGsheets([
        'mutate',
        'add-sheet',
        sheetId,
        '--title',
        'Attendance',
      ]);
    }

    const rows = [
      ATTENDANCE_HEADERS,
      ...records.map((r) => [
        r.date,
        r.employeeName,
        r.status,
        r.shopName || 'Office / General',
        r.distanceMeters !== null && r.distanceMeters !== undefined
          ? String(r.distanceMeters)
          : '',
        r.checkInTime || '',
        r.checkOutTime || '',
        r.location || '',
        r.lat !== null && r.lng !== null
          ? `https://www.google.com/maps?q=${r.lat},${r.lng}`
          : '',
        r.selfieUrl || '',
        r.notes || '',
        r.updatedAt || '',
      ]),
    ];

    const tmpFile = path.join(
      os.tmpdir(),
      `bigboss-attendance-batch-${Date.now()}.json`
    );
    fs.writeFileSync(
      tmpFile,
      JSON.stringify([
        { op: 'clear', range: 'Attendance!A1:L1000' },
        { op: 'write', range: 'Attendance!A1', data: rows },
      ]),
      'utf8'
    );
    try {
      await runGsheets(['mutate', 'batch', sheetId, '-f', tmpFile]);
    } finally {
      fs.rmSync(tmpFile, { force: true });
    }
  } catch (err) {
    console.warn('Attendance Google Sheet sync warning:', err);
  }
}

async function ensureSheetTab(
  sheetId: string,
  title: string
): Promise<void> {
  const sheetsJson = await runGsheets([
    'readonly',
    'list-sheets',
    sheetId,
    '--json',
  ]);
  const sheets = JSON.parse(sheetsJson || '[]') as { title: string }[];
  if (!sheets.some((s) => s.title === title)) {
    await runGsheets(['mutate', 'add-sheet', sheetId, '--title', title]);
  }
}

async function syncPaidClientsAndPaymentsTabs(
  db: DatabaseSync,
  sheetId: string
): Promise<void> {
  try {
    const clients = db
      .prepare('SELECT * FROM paid_clients ORDER BY CAST(id AS INTEGER) ASC')
      .all() as unknown as PaidClientRecord[];
    const payments = db
      .prepare(
        `SELECT p.*, c.businessName, c.phone
         FROM client_payments p
         JOIN paid_clients c ON c.id = p.clientId
         ORDER BY p.paymentDate DESC, datetime(p.createdAt) DESC`
      )
      .all() as unknown as (ClientPaymentRecord & {
      businessName: string;
      phone: string;
    })[];

    const currentMonth = new Date().toISOString().slice(0, 7);

    await ensureSheetTab(sheetId, 'Paid Clients');
    await ensureSheetTab(sheetId, 'Monthly Payments');

    const clientRows = [
      [
        'ID',
        'Source Row',
        'Business Name',
        'Contact Name',
        'Phone',
        'Website URL',
        'Monthly Fee (₹)',
        'Paid This Month (₹)',
        'Total Paid (₹)',
        'Status',
        'Notes',
        'Updated At',
      ],
      ...clients.map((c) => {
        const cPay = payments.filter((p) => p.clientId === c.id);
        const totalPaid = cPay.reduce((s, p) => s + Number(p.amount), 0);
        const paidThisMonth = cPay
          .filter((p) => p.paymentMonth === currentMonth)
          .reduce((s, p) => s + Number(p.amount), 0);
        return [
          c.id,
          c.sourceRow ? String(c.sourceRow) : '',
          c.businessName,
          c.contactName || '',
          escapeSheetFormula(c.phone),
          c.websiteUrl || '',
          String(c.monthlyFee),
          String(paidThisMonth),
          String(totalPaid),
          c.status,
          c.notes || '',
          c.updatedAt || '',
        ];
      }),
    ];

    const paymentRows = [
      [
        'Payment ID',
        'Date',
        'Month',
        'Business Name',
        'Phone',
        'Amount (₹)',
        'Mode',
        'Notes',
        'Recorded At',
      ],
      ...payments.map((p) => [
        p.id,
        p.paymentDate,
        p.paymentMonth,
        p.businessName,
        escapeSheetFormula(p.phone),
        String(p.amount),
        p.paymentMode,
        p.notes || '',
        p.createdAt,
      ]),
    ];

    const tmpFile = path.join(
      os.tmpdir(),
      `bigboss-payments-batch-${Date.now()}.json`
    );
    fs.writeFileSync(
      tmpFile,
      JSON.stringify([
        { op: 'clear', range: "'Paid Clients'!A1:L500" },
        { op: 'write', range: "'Paid Clients'!A1", data: clientRows },
        { op: 'clear', range: "'Monthly Payments'!A1:I1000" },
        { op: 'write', range: "'Monthly Payments'!A1", data: paymentRows },
      ]),
      'utf8'
    );
    try {
      await runGsheets(['mutate', 'batch', sheetId, '-f', tmpFile]);
    } finally {
      fs.rmSync(tmpFile, { force: true });
    }
  } catch (err) {
    console.warn('Paid Clients Google Sheet sync warning:', err);
  }
}

async function syncEmployeeEarningsTab(
  db: DatabaseSync,
  sheetId: string
): Promise<void> {
  try {
    const employees = db
      .prepare('SELECT * FROM employees ORDER BY datetime(createdAt) ASC')
      .all() as unknown as EmployeeRecord[];
    const attendanceRows = db
      .prepare("SELECT * FROM attendance WHERE shopId != ''")
      .all() as unknown as AttendanceRecord[];
    const sales = db
      .prepare('SELECT * FROM employee_sales ORDER BY saleDate DESC')
      .all() as unknown as EmployeeSaleRecord[];
    const payouts = db
      .prepare('SELECT * FROM employee_payouts')
      .all() as unknown as EmployeePayoutRecord[];

    await ensureSheetTab(sheetId, 'Employee Earnings');

    const rows = [
      [
        'Employee Name',
        'Google Email',
        'Shop Visits',
        'Visit Earnings (₹100/visit)',
        'Website+GMB Sales (₹5000)',
        'Sales Commission (₹500/sale)',
        'Total Earned (₹)',
        'Paid Out (₹)',
        'Balance Due (₹)',
      ],
      ...employees.map((emp) => {
        const visits = attendanceRows.filter(
          (a) =>
            (a.employeeId && a.employeeId === emp.id) ||
            a.employeeName.toLowerCase() === emp.name.toLowerCase()
        ).length;
        const visitEarn = visits * 100;
        const empSales = sales.filter(
          (s) =>
            s.employeeId === emp.id ||
            s.employeeName.toLowerCase() === emp.name.toLowerCase()
        );
        const salesEarn = empSales.reduce(
          (sum, s) => sum + Number(s.commissionAmount || 500),
          0
        );
        const paidOut = payouts
          .filter((p) => p.employeeId === emp.id)
          .reduce((sum, p) => sum + Number(p.amount), 0);
        const total = visitEarn + salesEarn;
        return [
          emp.name,
          emp.email,
          String(visits),
          String(visitEarn),
          String(empSales.length),
          String(salesEarn),
          String(total),
          String(paidOut),
          String(Math.max(0, total - paidOut)),
        ];
      }),
    ];

    const tmpFile = path.join(
      os.tmpdir(),
      `bigboss-earnings-batch-${Date.now()}.json`
    );
    fs.writeFileSync(
      tmpFile,
      JSON.stringify([
        { op: 'clear', range: "'Employee Earnings'!A1:I500" },
        { op: 'write', range: "'Employee Earnings'!A1", data: rows },
      ]),
      'utf8'
    );
    try {
      await runGsheets(['mutate', 'batch', sheetId, '-f', tmpFile]);
    } finally {
      fs.rmSync(tmpFile, { force: true });
    }
  } catch (err) {
    console.warn('Employee Earnings Google Sheet sync warning:', err);
  }
}
