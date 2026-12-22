import express, { type Express } from 'express';
import cors from 'cors';
import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import {
  DEFAULT_SETTINGS,
  getNextNumericLeadId,
  type ActivityRecord,
  type AppSettings,
  type AttendanceRecord,
  type AttendanceStatus,
  type ClientPaymentRecord,
  type CourseLessonRecord,
  type CourseModuleRecord,
  type CourseRecord,
  type EmployeePayoutRecord,
  type EmployeeRecord,
  type EmployeeSaleRecord,
  type LeadRecord,
  type PaidClientRecord,
} from './db.js';
import {
  VALID_ACTIVITY_TYPES,
  VALID_PRIORITIES,
  VALID_STATUSES,
  cleanString,
  parseCoordinate,
  validateLeadCreate,
} from './validation.js';
import {
  scheduleBackgroundSync,
  syncWithGoogleSheet,
} from './sheetsSync.js';
import {
  checkFirebaseConnection,
  syncAllToFirebase,
} from './firebaseSync.js';
import {
  autoResumeWhatsAppIfPaired,
  disconnectWhatsApp,
  getWhatsAppStatus,
  sendWhatsAppDirect,
  startWhatsAppConnection,
} from './whatsappClient.js';

export function createApp(db: DatabaseSync): Express {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '5mb' }));
  autoResumeWhatsAppIfPaired();

  const uploadsDir = path.resolve(process.cwd(), 'public', 'uploads');
  const videosDir = path.resolve(uploadsDir, 'videos');
  fs.mkdirSync(uploadsDir, { recursive: true });
  fs.mkdirSync(videosDir, { recursive: true });

  const storage = multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, uploadsDir),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname || '').toLowerCase() || '.png';
      const safeExt = ['.png', '.jpg', '.jpeg', '.webp', '.svg'].includes(ext)
        ? ext
        : '.png';
      cb(null, `brand-logo-${Date.now()}${safeExt}`);
    },
  });

  const upload = multer({
    storage,
    limits: { fileSize: 5 * 1024 * 1024 },
    fileFilter: (_req, file, cb) => {
      if (file.mimetype.startsWith('image/')) {
        cb(null, true);
      } else {
        cb(new Error('Only image files are allowed for the app logo.'));
      }
    },
  });

  const videoStorage = multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, videosDir),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname || '').toLowerCase() || '.mp4';
      const safeExt = ['.mp4', '.webm', '.mov', '.m4v', '.mkv'].includes(ext)
        ? ext
        : '.mp4';
      cb(null, `class-${Date.now()}${safeExt}`);
    },
  });

  const uploadVideo = multer({
    storage: videoStorage,
    limits: { fileSize: 250 * 1024 * 1024 },
    fileFilter: (_req, file, cb) => {
      if (file.mimetype.startsWith('video/')) {
        cb(null, true);
      } else {
        cb(new Error('Only video files (MP4, WebM, MOV) are allowed.'));
      }
    },
  });

  app.use('/uploads', express.static(uploadsDir));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'Big Boss Digital Marketing Lead CRM' });
  });

  app.get('/api/leads', (req, res) => {
    const q = cleanString(req.query.q).toLowerCase();
    const status = cleanString(req.query.status);
    const priority = cleanString(req.query.priority);
    const source = cleanString(req.query.source);
    const hasLocation = cleanString(req.query.hasLocation);

    const conditions: string[] = [];
    const params: (string | number)[] = [];

    if (status && status !== 'All') {
      conditions.push('status = ?');
      params.push(status);
    }
    if (priority && priority !== 'All') {
      conditions.push('priority = ?');
      params.push(priority);
    }
    if (source && source !== 'All') {
      conditions.push('source = ?');
      params.push(source);
    }
    if (hasLocation === 'true') {
      conditions.push('lat IS NOT NULL AND lng IS NOT NULL');
    }
    if (q) {
      conditions.push(
        '(LOWER(name) LIKE ? OR LOWER(company) LIKE ? OR LOWER(phone) LIKE ? OR LOWER(city) LIKE ? OR LOWER(address) LIKE ? OR LOWER(serviceInterest) LIKE ?)'
      );
      const pattern = `%${q}%`;
      params.push(pattern, pattern, pattern, pattern, pattern, pattern);
    }

    const whereClause =
      conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const rows = db
      .prepare(
        `SELECT * FROM leads ${whereClause} ORDER BY datetime(updatedAt) DESC`
      )
      .all(...params) as unknown as LeadRecord[];

    res.json({ leads: rows });
  });

  app.get('/api/leads/:id', (req, res) => {
    const lead = db
      .prepare('SELECT * FROM leads WHERE id = ?')
      .get(req.params.id) as unknown as LeadRecord | undefined;

    if (!lead) {
      res.status(404).json({ error: 'Lead not found.' });
      return;
    }

    const activities = db
      .prepare(
        'SELECT * FROM activities WHERE leadId = ? ORDER BY datetime(createdAt) DESC'
      )
      .all(req.params.id) as unknown as ActivityRecord[];

    res.json({ lead, activities });
  });

  app.post('/api/leads', (req, res) => {
    const validated = validateLeadCreate(req.body ?? {});
    if (validated.error || !validated.data) {
      res.status(400).json({ error: validated.error });
      return;
    }

    const d = validated.data;
    const id = getNextNumericLeadId(db);
    const now = new Date().toISOString();

    db.prepare(
      `INSERT INTO leads (
        id, name, company, phone, whatsapp, email, address, city, lat, lng,
        status, priority, source, serviceInterest, estimatedValue, notes,
        nextFollowUp, lastContactedAt, googleMapsUrl, preparedWebsiteUrl, createdAt, updatedAt
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      d.name,
      d.company,
      d.phone,
      d.whatsapp,
      d.email,
      d.address,
      d.city,
      d.lat,
      d.lng,
      d.status,
      d.priority,
      d.source,
      d.serviceInterest,
      d.estimatedValue,
      d.notes,
      d.nextFollowUp,
      '',
      d.googleMapsUrl,
      d.preparedWebsiteUrl,
      now,
      now
    );

    db.prepare(
      'INSERT INTO activities (id, leadId, type, summary, details, createdAt) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(
      crypto.randomUUID(),
      id,
      'created',
      'Lead created',
      `Status: ${d.status} • Priority: ${d.priority}`,
      now
    );

    const created = db
      .prepare('SELECT * FROM leads WHERE id = ?')
      .get(id) as unknown as LeadRecord;

    scheduleBackgroundSync(db);
    res.status(201).json({ lead: created });
  });

  app.patch('/api/leads/:id', (req, res) => {
    const existing = db
      .prepare('SELECT * FROM leads WHERE id = ?')
      .get(req.params.id) as unknown as LeadRecord | undefined;

    if (!existing) {
      res.status(404).json({ error: 'Lead not found.' });
      return;
    }

    const body = req.body ?? {};
    const name =
      body.name !== undefined ? cleanString(body.name) : existing.name;
    const phone =
      body.phone !== undefined ? cleanString(body.phone) : existing.phone;

    if (!name) {
      res.status(400).json({ error: 'Lead name cannot be empty.' });
      return;
    }
    if (!phone) {
      res.status(400).json({ error: 'Phone number cannot be empty.' });
      return;
    }

    const status =
      body.status !== undefined
        ? (cleanString(body.status) as LeadRecord['status'])
        : existing.status;
    if (!VALID_STATUSES.includes(status)) {
      res.status(400).json({ error: 'Invalid status value.' });
      return;
    }

    const priority =
      body.priority !== undefined
        ? (cleanString(body.priority) as LeadRecord['priority'])
        : existing.priority;
    if (!VALID_PRIORITIES.includes(priority)) {
      res.status(400).json({ error: 'Invalid priority value.' });
      return;
    }

    const lat =
      body.lat !== undefined ? parseCoordinate(body.lat) : existing.lat;
    const lng =
      body.lng !== undefined ? parseCoordinate(body.lng) : existing.lng;
    if (lat !== null && (lat < -90 || lat > 90)) {
      res.status(400).json({ error: 'Latitude must be between -90 and 90.' });
      return;
    }
    if (lng !== null && (lng < -180 || lng > 180)) {
      res.status(400).json({ error: 'Longitude must be between -180 and 180.' });
      return;
    }

    const estimatedValue =
      body.estimatedValue !== undefined
        ? Math.max(0, Number(body.estimatedValue) || 0)
        : existing.estimatedValue;

    const updatedAt = new Date().toISOString();

    db.prepare(
      `UPDATE leads SET
        name = ?, company = ?, phone = ?, whatsapp = ?, email = ?,
        address = ?, city = ?, lat = ?, lng = ?,
        status = ?, priority = ?, source = ?, serviceInterest = ?,
        estimatedValue = ?, notes = ?, nextFollowUp = ?,
        googleMapsUrl = ?, preparedWebsiteUrl = ?, updatedAt = ?
      WHERE id = ?`
    ).run(
      name,
      body.company !== undefined
        ? cleanString(body.company)
        : existing.company,
      phone,
      body.whatsapp !== undefined
        ? cleanString(body.whatsapp) || phone
        : existing.whatsapp,
      body.email !== undefined ? cleanString(body.email) : existing.email,
      body.address !== undefined
        ? cleanString(body.address)
        : existing.address,
      body.city !== undefined ? cleanString(body.city) : existing.city,
      lat,
      lng,
      status,
      priority,
      body.source !== undefined ? cleanString(body.source) : existing.source,
      body.serviceInterest !== undefined
        ? cleanString(body.serviceInterest)
        : existing.serviceInterest,
      estimatedValue,
      body.notes !== undefined ? cleanString(body.notes) : existing.notes,
      body.nextFollowUp !== undefined
        ? cleanString(body.nextFollowUp)
        : existing.nextFollowUp,
      body.googleMapsUrl !== undefined
        ? cleanString(body.googleMapsUrl)
        : existing.googleMapsUrl,
      body.preparedWebsiteUrl !== undefined
        ? cleanString(body.preparedWebsiteUrl)
        : existing.preparedWebsiteUrl,
      updatedAt,
      req.params.id
    );

    if (status !== existing.status) {
      db.prepare(
        'INSERT INTO activities (id, leadId, type, summary, details, createdAt) VALUES (?, ?, ?, ?, ?, ?)'
      ).run(
        crypto.randomUUID(),
        req.params.id,
        'status_change',
        `Status changed from ${existing.status} to ${status}`,
        '',
        updatedAt
      );
    }

    const updated = db
      .prepare('SELECT * FROM leads WHERE id = ?')
      .get(req.params.id) as unknown as LeadRecord;

    scheduleBackgroundSync(db);
    res.json({ lead: updated });
  });

  app.delete('/api/leads/:id', (req, res) => {
    const result = db
      .prepare('DELETE FROM leads WHERE id = ?')
      .run(req.params.id);

    if (result.changes === 0) {
      res.status(404).json({ error: 'Lead not found.' });
      return;
    }

    scheduleBackgroundSync(db);
    res.json({ ok: true });
  });

  app.get('/api/leads/:id/activities', (req, res) => {
    const activities = db
      .prepare(
        'SELECT * FROM activities WHERE leadId = ? ORDER BY datetime(createdAt) DESC'
      )
      .all(req.params.id) as unknown as ActivityRecord[];
    res.json({ activities });
  });

  app.post('/api/leads/:id/activities', (req, res) => {
    const lead = db
      .prepare('SELECT * FROM leads WHERE id = ?')
      .get(req.params.id) as unknown as LeadRecord | undefined;

    if (!lead) {
      res.status(404).json({ error: 'Lead not found.' });
      return;
    }

    const type = cleanString(
      req.body?.type,
      'note'
    ) as ActivityRecord['type'];
    if (!VALID_ACTIVITY_TYPES.includes(type)) {
      res.status(400).json({ error: 'Invalid activity type.' });
      return;
    }

    const summary = cleanString(req.body?.summary);
    if (!summary) {
      res.status(400).json({ error: 'Activity summary is required.' });
      return;
    }

    const details = cleanString(req.body?.details);
    const now = new Date().toISOString();
    const id = crypto.randomUUID();

    db.prepare(
      'INSERT INTO activities (id, leadId, type, summary, details, createdAt) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(id, req.params.id, type, summary, details, now);

    if (type === 'call' || type === 'whatsapp' || type === 'meeting') {
      db.prepare(
        'UPDATE leads SET lastContactedAt = ?, updatedAt = ? WHERE id = ?'
      ).run(now, now, req.params.id);
    } else {
      db.prepare('UPDATE leads SET updatedAt = ? WHERE id = ?').run(
        now,
        req.params.id
      );
    }

    const activity = db
      .prepare('SELECT * FROM activities WHERE id = ?')
      .get(id) as unknown as ActivityRecord;

    res.status(201).json({ activity });
  });

  app.get('/api/stats', (_req, res) => {
    const allLeads = db
      .prepare('SELECT * FROM leads')
      .all() as unknown as LeadRecord[];

    const today = new Date().toISOString().slice(0, 10);

    const byStatus: Record<string, number> = {};
    for (const s of VALID_STATUSES) byStatus[s] = 0;

    const byPriority: Record<string, number> = { Hot: 0, Warm: 0, Cold: 0 };

    let totalPipelineValue = 0;
    let wonValue = 0;
    let mappedCount = 0;
    let followUpsDue = 0;
    let preparedWebsitesCount = 0;

    for (const lead of allLeads) {
      byStatus[lead.status] = (byStatus[lead.status] || 0) + 1;
      byPriority[lead.priority] = (byPriority[lead.priority] || 0) + 1;
      if (lead.status !== 'Lost') {
        totalPipelineValue += Number(lead.estimatedValue || 0);
      }
      if (lead.status === 'Won') {
        wonValue += Number(lead.estimatedValue || 0);
      }
      if (lead.lat !== null && lead.lng !== null) {
        mappedCount++;
      }
      if (lead.preparedWebsiteUrl && lead.preparedWebsiteUrl.trim()) {
        preparedWebsitesCount++;
      }
      if (
        lead.nextFollowUp &&
        lead.nextFollowUp <= today &&
        lead.status !== 'Won' &&
        lead.status !== 'Lost'
      ) {
        followUpsDue++;
      }
    }

    const recentActivities = db
      .prepare(
        `SELECT a.*, l.name as leadName, l.company as leadCompany
         FROM activities a
         JOIN leads l ON l.id = a.leadId
         ORDER BY datetime(a.createdAt) DESC
         LIMIT 10`
      )
      .all();

    res.json({
      totalLeads: allLeads.length,
      hotLeads: byPriority.Hot || 0,
      wonLeads: byStatus.Won || 0,
      mappedCount,
      preparedWebsitesCount,
      followUpsDue,
      totalPipelineValue,
      wonValue,
      conversionRate:
        allLeads.length > 0
          ? Math.round(((byStatus.Won || 0) / allLeads.length) * 100)
          : 0,
      byStatus,
      byPriority,
      recentActivities,
    });
  });

  app.get('/api/settings', (_req, res) => {
    const rows = db.prepare('SELECT key, value FROM settings').all() as {
      key: string;
      value: string;
    }[];
    const settings: AppSettings = { ...DEFAULT_SETTINGS };
    for (const row of rows) {
      if (row.key in settings) {
        (settings as unknown as Record<string, string>)[row.key] = row.value;
      }
    }
    res.json({ settings });
  });

  app.put('/api/settings', (req, res) => {
    const body = req.body ?? {};
    const upsert = db.prepare(
      'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
    );

    const allowedKeys: (keyof AppSettings)[] = [
      'agencyName',
      'logoUrl',
      'googleMapsApiKey',
      'whatsappTemplate',
      'defaultCountryCode',
      'googleSheetId',
      'googleSheetAutoSync',
      'adminPin',
      'googleClientId',
      'helplineNumber',
      'whatsappPhoneNumberId',
      'whatsappAccessToken',
      'adminEmails',
    ];

    for (const key of allowedKeys) {
      if (body[key] !== undefined && typeof body[key] === 'string') {
        upsert.run(key, body[key].trim());
      }
    }

    const rows = db.prepare('SELECT key, value FROM settings').all() as {
      key: string;
      value: string;
    }[];
    const settings: AppSettings = { ...DEFAULT_SETTINGS };
    for (const row of rows) {
      if (row.key in settings) {
        (settings as unknown as Record<string, string>)[row.key] = row.value;
      }
    }
    res.json({ settings });
  });

  app.post('/api/upload-logo', upload.single('logo'), (req, res) => {
    if (!req.file) {
      res.status(400).json({ error: 'No logo file uploaded.' });
      return;
    }

    const logoUrl = `/uploads/${req.file.filename}`;
    db.prepare(
      'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
    ).run('logoUrl', logoUrl);

    res.json({ logoUrl });
  });

  app.post('/api/sheets/sync', async (req, res) => {
    const overrideId =
      typeof req.body?.sheetId === 'string' ? req.body.sheetId : undefined;
    const result = await syncWithGoogleSheet(db, overrideId);
    res.status(result.ok ? 200 : 500).json(result);
  });

  app.get('/api/firebase/status', async (_req, res) => {
    const status = await checkFirebaseConnection();
    res.json(status);
  });

  app.post('/api/firebase/sync', async (_req, res) => {
    const result = await syncAllToFirebase(db);
    res.status(result.ok ? 200 : 500).json(result);
  });

  // Attendance Endpoints
  const VALID_ATTENDANCE_STATUSES: AttendanceStatus[] = [
    'Present',
    'WFH',
    'Half Day',
    'Leave',
    'Absent',
  ];

  app.get('/api/attendance', (req, res) => {
    const month = cleanString(req.query.month); // YYYY-MM
    const employeeName = cleanString(req.query.employeeName);
    const conditions: string[] = [];
    const params: string[] = [];

    if (month) {
      conditions.push('date LIKE ?');
      params.push(`${month}%`);
    }
    if (employeeName) {
      conditions.push('LOWER(employeeName) = LOWER(?)');
      params.push(employeeName);
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const records = db
      .prepare(
        `SELECT * FROM attendance ${where} ORDER BY date DESC, datetime(updatedAt) DESC`
      )
      .all(...params) as unknown as AttendanceRecord[];

    res.json({ records });
  });

  app.post('/api/attendance/upload-selfie', upload.single('selfie'), (req, res) => {
    if (!req.file) {
      res.status(400).json({ error: 'No selfie image uploaded.' });
      return;
    }
    res.json({ selfieUrl: `/uploads/${req.file.filename}` });
  });

  app.post('/api/attendance/check-in', (req, res) => {
    const employeeName = cleanString(req.body?.employeeName);
    if (!employeeName) {
      res.status(400).json({ error: 'Name is required to mark attendance.' });
      return;
    }

    const now = new Date();
    const date = cleanString(req.body?.date) || now.toISOString().slice(0, 10);
    const status = cleanString(
      req.body?.status,
      'Present'
    ) as AttendanceStatus;
    if (!VALID_ATTENDANCE_STATUSES.includes(status)) {
      res.status(400).json({ error: 'Invalid attendance status.' });
      return;
    }

    const checkInTime =
      cleanString(req.body?.checkInTime) ||
      now.toLocaleTimeString('en-IN', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      });
    const notes = cleanString(req.body?.notes);
    const location = cleanString(req.body?.location);
    const lat = parseCoordinate(req.body?.lat);
    const lng = parseCoordinate(req.body?.lng);
    const selfieUrl = cleanString(req.body?.selfieUrl);
    const shopId = cleanString(req.body?.shopId);
    const employeeId = cleanString(req.body?.employeeId);
    const visitEarning = shopId ? 100 : 0;
    let shopName = cleanString(req.body?.shopName);
    let distanceMeters: number | null =
      req.body?.distanceMeters !== undefined && req.body?.distanceMeters !== null
        ? Math.round(Number(req.body.distanceMeters))
        : null;

    if (shopId) {
      const shop = db
        .prepare('SELECT id, name, lat, lng FROM leads WHERE id = ?')
        .get(shopId) as
        | { id: string; name: string; lat: number | null; lng: number | null }
        | undefined;
      if (shop) {
        if (!shopName) shopName = shop.name;
        if (
          distanceMeters === null &&
          lat !== null &&
          lng !== null &&
          shop.lat !== null &&
          shop.lng !== null
        ) {
          const R = 6371000;
          const toRad = (d: number) => (d * Math.PI) / 180;
          const dLat = toRad(shop.lat - lat);
          const dLon = toRad(shop.lng - lng);
          const a =
            Math.sin(dLat / 2) ** 2 +
            Math.cos(toRad(lat)) *
              Math.cos(toRad(shop.lat)) *
              Math.sin(dLon / 2) ** 2;
          distanceMeters = Math.round(
            2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
          );
        }
      }
    }

    const nowIso = now.toISOString();

    const existing = db
      .prepare(
        'SELECT * FROM attendance WHERE LOWER(employeeName) = LOWER(?) AND date = ? AND shopId = ?'
      )
      .get(employeeName, date, shopId) as unknown as AttendanceRecord | undefined;

    if (existing) {
      db.prepare(
        `UPDATE attendance SET status = ?, notes = ?, location = ?, lat = COALESCE(?, lat), lng = COALESCE(?, lng), selfieUrl = CASE WHEN ? != '' THEN ? ELSE selfieUrl END, shopName = ?, distanceMeters = COALESCE(?, distanceMeters), updatedAt = ? WHERE id = ?`
      ).run(
        status,
        notes || existing.notes,
        location || existing.location,
        lat,
        lng,
        selfieUrl,
        selfieUrl,
        shopName || existing.shopName,
        distanceMeters,
        nowIso,
        existing.id
      );
      const updated = db
        .prepare('SELECT * FROM attendance WHERE id = ?')
        .get(existing.id) as unknown as AttendanceRecord;
      scheduleBackgroundSync(db);
      res.json({ record: updated });
      return;
    }

    const id = crypto.randomUUID();
    db.prepare(
      `INSERT INTO attendance (id, employeeName, date, status, checkInTime, checkOutTime, notes, location, lat, lng, selfieUrl, shopId, shopName, distanceMeters, employeeId, visitEarning, createdAt, updatedAt)
       VALUES (?, ?, ?, ?, ?, '', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      employeeName,
      date,
      status,
      checkInTime,
      notes,
      location,
      lat,
      lng,
      selfieUrl,
      shopId,
      shopName,
      distanceMeters,
      employeeId,
      visitEarning,
      nowIso,
      nowIso
    );

    const created = db
      .prepare('SELECT * FROM attendance WHERE id = ?')
      .get(id) as unknown as AttendanceRecord;
    scheduleBackgroundSync(db);
    res.status(201).json({ record: created });
  });

  app.post('/api/attendance/check-out', (req, res) => {
    const employeeName = cleanString(req.body?.employeeName);
    const now = new Date();
    const date = cleanString(req.body?.date) || now.toISOString().slice(0, 10);

    if (!employeeName) {
      res.status(400).json({ error: 'Name is required to check out.' });
      return;
    }

    const existing = db
      .prepare(
        'SELECT * FROM attendance WHERE LOWER(employeeName) = LOWER(?) AND date = ?'
      )
      .get(employeeName, date) as unknown as AttendanceRecord | undefined;

    if (!existing) {
      res.status(404).json({ error: 'No check-in record found for today.' });
      return;
    }

    const checkOutTime =
      cleanString(req.body?.checkOutTime) ||
      now.toLocaleTimeString('en-IN', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      });
    const nowIso = now.toISOString();

    db.prepare(
      'UPDATE attendance SET checkOutTime = ?, updatedAt = ? WHERE id = ?'
    ).run(checkOutTime, nowIso, existing.id);

    const updated = db
      .prepare('SELECT * FROM attendance WHERE id = ?')
      .get(existing.id) as unknown as AttendanceRecord;
    scheduleBackgroundSync(db);
    res.json({ record: updated });
  });

  app.patch('/api/attendance/:id', (req, res) => {
    const existing = db
      .prepare('SELECT * FROM attendance WHERE id = ?')
      .get(req.params.id) as unknown as AttendanceRecord | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Attendance record not found.' });
      return;
    }

    const notes =
      req.body?.notes !== undefined
        ? cleanString(req.body.notes)
        : existing.notes;
    const status =
      req.body?.status !== undefined &&
      VALID_ATTENDANCE_STATUSES.includes(req.body.status)
        ? (req.body.status as AttendanceStatus)
        : existing.status;
    const nowIso = new Date().toISOString();

    db.prepare(
      'UPDATE attendance SET notes = ?, status = ?, updatedAt = ? WHERE id = ?'
    ).run(notes, status, nowIso, req.params.id);

    const updated = db
      .prepare('SELECT * FROM attendance WHERE id = ?')
      .get(req.params.id) as unknown as AttendanceRecord;
    scheduleBackgroundSync(db);
    res.json({ record: updated });
  });

  app.delete('/api/attendance/:id', (req, res) => {
    const result = db
      .prepare('DELETE FROM attendance WHERE id = ?')
      .run(req.params.id);
    if (result.changes === 0) {
      res.status(404).json({ error: 'Attendance record not found.' });
      return;
    }
    scheduleBackgroundSync(db);
    res.json({ ok: true });
  });

  // Courses, Modules, Lessons & Video Upload Endpoints
  app.get('/api/courses', (_req, res) => {
    const courses = db
      .prepare('SELECT * FROM courses ORDER BY datetime(createdAt) ASC')
      .all() as unknown as CourseRecord[];
    const modules = db
      .prepare(
        'SELECT * FROM course_modules ORDER BY sortOrder ASC, datetime(createdAt) ASC'
      )
      .all() as unknown as CourseModuleRecord[];
    const lessons = db
      .prepare(
        'SELECT * FROM course_lessons ORDER BY sortOrder ASC, datetime(createdAt) ASC'
      )
      .all() as unknown as CourseLessonRecord[];
    const progressRows = db
      .prepare('SELECT lessonId FROM lesson_progress')
      .all() as { lessonId: string }[];

    const lessonsByModule = new Map<string, CourseLessonRecord[]>();
    for (const l of lessons) {
      const arr = lessonsByModule.get(l.moduleId) || [];
      arr.push(l);
      lessonsByModule.set(l.moduleId, arr);
    }

    const modulesByCourse = new Map<
      string,
      (CourseModuleRecord & { lessons: CourseLessonRecord[] })[]
    >();
    for (const m of modules) {
      const arr = modulesByCourse.get(m.courseId) || [];
      arr.push({ ...m, lessons: lessonsByModule.get(m.id) || [] });
      modulesByCourse.set(m.courseId, arr);
    }

    const fullCourses = courses.map((c) => ({
      ...c,
      published: Boolean(c.published),
      modules: modulesByCourse.get(c.id) || [],
    }));

    res.json({
      courses: fullCourses,
      completedLessonIds: progressRows.map((p) => p.lessonId),
    });
  });

  app.post('/api/courses', (req, res) => {
    const title = cleanString(req.body?.title);
    const category = cleanString(req.body?.category, 'Web Design');
    if (!title) {
      res.status(400).json({ error: 'Course title is required.' });
      return;
    }
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO courses (id, title, category, description, instructor, level, published, createdAt, updatedAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      title,
      category,
      cleanString(req.body?.description),
      cleanString(req.body?.instructor, 'Big Boss Academy'),
      cleanString(req.body?.level, 'Beginner to Pro'),
      req.body?.published === false ? 0 : 1,
      now,
      now
    );
    const course = db
      .prepare('SELECT * FROM courses WHERE id = ?')
      .get(id) as unknown as CourseRecord;
    res.status(201).json({ course });
  });

  app.patch('/api/courses/:id', (req, res) => {
    const existing = db
      .prepare('SELECT * FROM courses WHERE id = ?')
      .get(req.params.id) as unknown as CourseRecord | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Course not found.' });
      return;
    }
    const now = new Date().toISOString();
    db.prepare(
      `UPDATE courses SET title = ?, category = ?, description = ?, instructor = ?, level = ?, published = ?, updatedAt = ? WHERE id = ?`
    ).run(
      req.body?.title !== undefined
        ? cleanString(req.body.title) || existing.title
        : existing.title,
      req.body?.category !== undefined
        ? cleanString(req.body.category) || existing.category
        : existing.category,
      req.body?.description !== undefined
        ? cleanString(req.body.description)
        : existing.description,
      req.body?.instructor !== undefined
        ? cleanString(req.body.instructor)
        : existing.instructor,
      req.body?.level !== undefined
        ? cleanString(req.body.level)
        : existing.level,
      req.body?.published !== undefined
        ? req.body.published
          ? 1
          : 0
        : existing.published,
      now,
      req.params.id
    );
    const updated = db
      .prepare('SELECT * FROM courses WHERE id = ?')
      .get(req.params.id) as unknown as CourseRecord;
    res.json({ course: updated });
  });

  app.delete('/api/courses/:id', (req, res) => {
    const result = db
      .prepare('DELETE FROM courses WHERE id = ?')
      .run(req.params.id);
    if (result.changes === 0) {
      res.status(404).json({ error: 'Course not found.' });
      return;
    }
    res.json({ ok: true });
  });

  app.post('/api/courses/:courseId/modules', (req, res) => {
    const course = db
      .prepare('SELECT id FROM courses WHERE id = ?')
      .get(req.params.courseId);
    if (!course) {
      res.status(404).json({ error: 'Course not found.' });
      return;
    }
    const title = cleanString(req.body?.title);
    if (!title) {
      res.status(400).json({ error: 'Module title is required.' });
      return;
    }
    const maxOrder = db
      .prepare(
        'SELECT COALESCE(MAX(sortOrder), 0) as maxOrder FROM course_modules WHERE courseId = ?'
      )
      .get(req.params.courseId) as { maxOrder: number };
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO course_modules (id, courseId, title, sortOrder, createdAt)
       VALUES (?, ?, ?, ?, ?)`
    ).run(id, req.params.courseId, title, (maxOrder?.maxOrder || 0) + 1, now);
    const mod = db
      .prepare('SELECT * FROM course_modules WHERE id = ?')
      .get(id) as unknown as CourseModuleRecord;
    res.status(201).json({ module: mod });
  });

  app.delete('/api/modules/:id', (req, res) => {
    const result = db
      .prepare('DELETE FROM course_modules WHERE id = ?')
      .run(req.params.id);
    if (result.changes === 0) {
      res.status(404).json({ error: 'Module not found.' });
      return;
    }
    res.json({ ok: true });
  });

  app.post('/api/courses/upload-video', uploadVideo.single('video'), (req, res) => {
    if (!req.file) {
      res.status(400).json({ error: 'No video file uploaded.' });
      return;
    }
    res.json({ videoUrl: `/uploads/videos/${req.file.filename}` });
  });

  app.post('/api/modules/:moduleId/lessons', (req, res) => {
    const mod = db
      .prepare('SELECT id, courseId FROM course_modules WHERE id = ?')
      .get(req.params.moduleId) as { id: string; courseId: string } | undefined;
    if (!mod) {
      res.status(404).json({ error: 'Module not found.' });
      return;
    }
    const title = cleanString(req.body?.title);
    if (!title) {
      res.status(400).json({ error: 'Lesson title is required.' });
      return;
    }
    const maxOrder = db
      .prepare(
        'SELECT COALESCE(MAX(sortOrder), 0) as maxOrder FROM course_lessons WHERE moduleId = ?'
      )
      .get(req.params.moduleId) as { maxOrder: number };
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO course_lessons (id, moduleId, courseId, title, description, videoUrl, duration, sortOrder, createdAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      mod.id,
      mod.courseId,
      title,
      cleanString(req.body?.description),
      cleanString(req.body?.videoUrl),
      cleanString(req.body?.duration, '15:00'),
      (maxOrder?.maxOrder || 0) + 1,
      now
    );
    const lesson = db
      .prepare('SELECT * FROM course_lessons WHERE id = ?')
      .get(id) as unknown as CourseLessonRecord;
    res.status(201).json({ lesson });
  });

  app.patch('/api/lessons/:id', (req, res) => {
    const existing = db
      .prepare('SELECT * FROM course_lessons WHERE id = ?')
      .get(req.params.id) as unknown as CourseLessonRecord | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Lesson not found.' });
      return;
    }
    db.prepare(
      `UPDATE course_lessons SET title = ?, description = ?, videoUrl = ?, duration = ? WHERE id = ?`
    ).run(
      req.body?.title !== undefined
        ? cleanString(req.body.title) || existing.title
        : existing.title,
      req.body?.description !== undefined
        ? cleanString(req.body.description)
        : existing.description,
      req.body?.videoUrl !== undefined
        ? cleanString(req.body.videoUrl)
        : existing.videoUrl,
      req.body?.duration !== undefined
        ? cleanString(req.body.duration)
        : existing.duration,
      req.params.id
    );
    const updated = db
      .prepare('SELECT * FROM course_lessons WHERE id = ?')
      .get(req.params.id) as unknown as CourseLessonRecord;
    res.json({ lesson: updated });
  });

  app.delete('/api/lessons/:id', (req, res) => {
    const result = db
      .prepare('DELETE FROM course_lessons WHERE id = ?')
      .run(req.params.id);
    if (result.changes === 0) {
      res.status(404).json({ error: 'Lesson not found.' });
      return;
    }
    res.json({ ok: true });
  });

  app.post('/api/lessons/:id/complete', (req, res) => {
    const lesson = db
      .prepare('SELECT id FROM course_lessons WHERE id = ?')
      .get(req.params.id);
    if (!lesson) {
      res.status(404).json({ error: 'Lesson not found.' });
      return;
    }
    const existing = db
      .prepare('SELECT lessonId FROM lesson_progress WHERE lessonId = ?')
      .get(req.params.id);
    if (existing) {
      db.prepare('DELETE FROM lesson_progress WHERE lessonId = ?').run(
        req.params.id
      );
      res.json({ completed: false });
    } else {
      db.prepare(
        'INSERT INTO lesson_progress (lessonId, completedAt) VALUES (?, ?)'
      ).run(req.params.id, new Date().toISOString());
      res.json({ completed: true });
    }
  });

  // Paid Clients & Monthly Payments Endpoints
  app.get('/api/paid-clients', (req, res) => {
    const currentMonth =
      cleanString(req.query.month) || new Date().toISOString().slice(0, 7);

    const clients = db
      .prepare(
        'SELECT * FROM paid_clients ORDER BY CAST(id AS INTEGER) ASC, datetime(createdAt) ASC'
      )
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

    const enrichedClients = clients.map((c) => {
      const clientPayments = payments.filter((p) => p.clientId === c.id);
      const totalPaid = clientPayments.reduce((s, p) => s + Number(p.amount), 0);
      const paidThisMonth = clientPayments
        .filter((p) => p.paymentMonth === currentMonth)
        .reduce((s, p) => s + Number(p.amount), 0);
      const lastPaymentDate = clientPayments[0]?.paymentDate || '';
      return {
        ...c,
        totalPaid,
        paidThisMonth,
        lastPaymentDate,
      };
    });

    const totalCollectedAllTime = payments.reduce(
      (s, p) => s + Number(p.amount),
      0
    );
    const collectedThisMonth = payments
      .filter((p) => p.paymentMonth === currentMonth)
      .reduce((s, p) => s + Number(p.amount), 0);
    const activeClients = enrichedClients.filter(
      (c) => c.status === 'Active'
    ).length;
    const pendingThisMonthCount = enrichedClients.filter(
      (c) => c.status === 'Active' && c.paidThisMonth < c.monthlyFee
    ).length;

    res.json({
      clients: enrichedClients,
      payments,
      summary: {
        currentMonth,
        totalCollectedAllTime,
        collectedThisMonth,
        activeClients,
        pendingThisMonthCount,
      },
    });
  });

  app.post('/api/paid-clients', (req, res) => {
    const businessName = cleanString(req.body?.businessName);
    const phone = cleanString(req.body?.phone);
    if (!businessName || !phone) {
      res.status(400).json({ error: 'Business name and phone are required.' });
      return;
    }

    const row = db
      .prepare(
        "SELECT COALESCE(MAX(CAST(id AS INTEGER)), 0) + 1 AS nextId FROM paid_clients WHERE id GLOB '[0-9]*'"
      )
      .get() as { nextId: number } | undefined;
    const id = String(row?.nextId || 1);
    const now = new Date().toISOString();
    const monthlyFee = Math.max(0, Number(req.body?.monthlyFee ?? 2500) || 2500);

    db.prepare(
      `INSERT INTO paid_clients (
        id, sourceRow, businessName, contactName, phone, whatsapp, websiteUrl,
        monthlyFee, billingDay, status, notes, createdAt, updatedAt
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      req.body?.sourceRow ? Number(req.body.sourceRow) : null,
      businessName,
      cleanString(req.body?.contactName),
      phone,
      cleanString(req.body?.whatsapp) || phone,
      cleanString(req.body?.websiteUrl),
      monthlyFee,
      Math.min(28, Math.max(1, Number(req.body?.billingDay ?? 1) || 1)),
      cleanString(req.body?.status, 'Active') === 'Paused' ? 'Paused' : 'Active',
      cleanString(req.body?.notes),
      now,
      now
    );

    const client = db
      .prepare('SELECT * FROM paid_clients WHERE id = ?')
      .get(id) as unknown as PaidClientRecord;
    scheduleBackgroundSync(db);
    res.status(201).json({ client });
  });

  app.patch('/api/paid-clients/:id', (req, res) => {
    const existing = db
      .prepare('SELECT * FROM paid_clients WHERE id = ?')
      .get(req.params.id) as unknown as PaidClientRecord | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Paid client not found.' });
      return;
    }
    const now = new Date().toISOString();
    db.prepare(
      `UPDATE paid_clients SET
        businessName = ?, contactName = ?, phone = ?, whatsapp = ?, websiteUrl = ?,
        monthlyFee = ?, billingDay = ?, status = ?, notes = ?, updatedAt = ?
       WHERE id = ?`
    ).run(
      req.body?.businessName !== undefined
        ? cleanString(req.body.businessName) || existing.businessName
        : existing.businessName,
      req.body?.contactName !== undefined
        ? cleanString(req.body.contactName)
        : existing.contactName,
      req.body?.phone !== undefined
        ? cleanString(req.body.phone) || existing.phone
        : existing.phone,
      req.body?.whatsapp !== undefined
        ? cleanString(req.body.whatsapp)
        : existing.whatsapp,
      req.body?.websiteUrl !== undefined
        ? cleanString(req.body.websiteUrl)
        : existing.websiteUrl,
      req.body?.monthlyFee !== undefined
        ? Math.max(0, Number(req.body.monthlyFee) || 0)
        : existing.monthlyFee,
      req.body?.billingDay !== undefined
        ? Math.min(28, Math.max(1, Number(req.body.billingDay) || 1))
        : existing.billingDay,
      req.body?.status === 'Paused'
        ? 'Paused'
        : req.body?.status === 'Active'
          ? 'Active'
          : existing.status,
      req.body?.notes !== undefined
        ? cleanString(req.body.notes)
        : existing.notes,
      now,
      req.params.id
    );
    const updated = db
      .prepare('SELECT * FROM paid_clients WHERE id = ?')
      .get(req.params.id) as unknown as PaidClientRecord;
    scheduleBackgroundSync(db);
    res.json({ client: updated });
  });

  app.delete('/api/paid-clients/:id', (req, res) => {
    const result = db
      .prepare('DELETE FROM paid_clients WHERE id = ?')
      .run(req.params.id);
    if (result.changes === 0) {
      res.status(404).json({ error: 'Paid client not found.' });
      return;
    }
    scheduleBackgroundSync(db);
    res.json({ ok: true });
  });

  app.post('/api/paid-clients/:id/payments', (req, res) => {
    const client = db
      .prepare('SELECT * FROM paid_clients WHERE id = ?')
      .get(req.params.id) as unknown as PaidClientRecord | undefined;
    if (!client) {
      res.status(404).json({ error: 'Paid client not found.' });
      return;
    }

    const amount = Number(req.body?.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      res.status(400).json({ error: 'Enter a valid payment amount (> 0).' });
      return;
    }

    const now = new Date();
    const paymentDate =
      cleanString(req.body?.paymentDate) || now.toISOString().slice(0, 10);
    const paymentMonth =
      cleanString(req.body?.paymentMonth) || paymentDate.slice(0, 7);
    const paymentMode = cleanString(req.body?.paymentMode, 'UPI');
    const notes = cleanString(req.body?.notes);
    const id = crypto.randomUUID();
    const nowIso = now.toISOString();

    db.prepare(
      `INSERT INTO client_payments (id, clientId, amount, paymentDate, paymentMonth, paymentMode, notes, createdAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      req.params.id,
      amount,
      paymentDate,
      paymentMonth,
      paymentMode,
      notes,
      nowIso
    );

    const payment = db
      .prepare('SELECT * FROM client_payments WHERE id = ?')
      .get(id) as unknown as ClientPaymentRecord;
    scheduleBackgroundSync(db);
    res.status(201).json({ payment });
  });

  app.delete('/api/payments/:id', (req, res) => {
    const result = db
      .prepare('DELETE FROM client_payments WHERE id = ?')
      .run(req.params.id);
    if (result.changes === 0) {
      res.status(404).json({ error: 'Payment not found.' });
      return;
    }
    scheduleBackgroundSync(db);
    res.json({ ok: true });
  });

  // Employee Google Auth, Earnings (₹100/visit, ₹500/sale) & Payouts
  app.post('/api/auth/google', (req, res) => {
    let name = cleanString(req.body?.name);
    let email = cleanString(req.body?.email).toLowerCase();
    let avatarUrl = cleanString(req.body?.avatarUrl);
    let googleSub = cleanString(req.body?.googleSub);

    // If a Google Identity Services JWT credential is provided, decode its payload
    const credential = cleanString(req.body?.credential);
    if (credential && credential.split('.').length === 3) {
      try {
        const payloadJson = Buffer.from(
          credential.split('.')[1],
          'base64url'
        ).toString('utf8');
        const payload = JSON.parse(payloadJson);
        if (payload.email) email = String(payload.email).toLowerCase();
        if (payload.name) name = String(payload.name);
        if (payload.picture) avatarUrl = String(payload.picture);
        if (payload.sub) googleSub = String(payload.sub);
      } catch {
        res.status(400).json({ error: 'Invalid Google credential token.' });
        return;
      }
    }

    if (!email || !email.includes('@')) {
      res.status(400).json({ error: 'Valid Google email is required.' });
      return;
    }
    if (!name) {
      name = email.split('@')[0];
    }

    const adminEmailsRow = db
      .prepare('SELECT value FROM settings WHERE key = ?')
      .get('adminEmails') as { value: string } | undefined;
    const adminPinRow = db
      .prepare('SELECT value FROM settings WHERE key = ?')
      .get('adminPin') as { value: string } | undefined;
    const adminList = (
      adminEmailsRow?.value || 'bigbossdigitalbusiness@gmail.com'
    )
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    const requestedRole = cleanString(req.body?.role);
    const providedPin = cleanString(req.body?.adminPin);
    const expectedPin = (adminPinRow?.value || '1234').trim();

    let resolvedRole: 'admin' | 'employee' = adminList.includes(email)
      ? 'admin'
      : 'employee';

    if (requestedRole === 'admin') {
      if (adminList.includes(email) || (providedPin && providedPin === expectedPin)) {
        resolvedRole = 'admin';
      } else {
        res.status(403).json({
          error:
            'Admin access requires an authorized Admin Gmail or valid Admin PIN.',
        });
        return;
      }
    }

    const existing = db
      .prepare('SELECT * FROM employees WHERE LOWER(email) = LOWER(?)')
      .get(email) as unknown as EmployeeRecord | undefined;

    if (existing) {
      const nextRole =
        requestedRole === 'employee'
          ? 'employee'
          : resolvedRole === 'admin'
            ? 'admin'
            : existing.role;
      db.prepare(
        "UPDATE employees SET name = ?, role = ?, avatarUrl = COALESCE(NULLIF(?, ''), avatarUrl), googleSub = COALESCE(NULLIF(?, ''), googleSub) WHERE id = ?"
      ).run(name, nextRole, avatarUrl, googleSub, existing.id);
      const updated = db
        .prepare('SELECT * FROM employees WHERE id = ?')
        .get(existing.id) as unknown as EmployeeRecord;
      res.json({ employee: updated });
      return;
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO employees (id, name, email, avatarUrl, role, googleSub, createdAt)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(id, name, email, avatarUrl, resolvedRole, googleSub, now);

    const created = db
      .prepare('SELECT * FROM employees WHERE id = ?')
      .get(id) as unknown as EmployeeRecord;
    scheduleBackgroundSync(db);
    res.status(201).json({ employee: created });
  });

  app.patch('/api/employees/:id/role', (req, res) => {
    const role = req.body?.role === 'admin' ? 'admin' : 'employee';
    const existing = db
      .prepare('SELECT * FROM employees WHERE id = ?')
      .get(req.params.id) as unknown as EmployeeRecord | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Employee not found.' });
      return;
    }
    db.prepare('UPDATE employees SET role = ? WHERE id = ?').run(
      role,
      req.params.id
    );
    const updated = db
      .prepare('SELECT * FROM employees WHERE id = ?')
      .get(req.params.id) as unknown as EmployeeRecord;
    res.json({ employee: updated });
  });

  app.get('/api/employees', (_req, res) => {
    const employees = db
      .prepare('SELECT * FROM employees ORDER BY datetime(createdAt) ASC')
      .all() as unknown as EmployeeRecord[];
    const attendanceRows = db
      .prepare("SELECT * FROM attendance WHERE shopId != ''")
      .all() as unknown as AttendanceRecord[];
    const sales = db
      .prepare(
        'SELECT * FROM employee_sales ORDER BY saleDate DESC, datetime(createdAt) DESC'
      )
      .all() as unknown as EmployeeSaleRecord[];
    const payouts = db
      .prepare(
        'SELECT * FROM employee_payouts ORDER BY paidDate DESC, datetime(createdAt) DESC'
      )
      .all() as unknown as EmployeePayoutRecord[];

    const enriched = employees.map((emp) => {
      const empVisits = attendanceRows.filter(
        (a) =>
          (a.employeeId && a.employeeId === emp.id) ||
          a.employeeName.toLowerCase() === emp.name.toLowerCase()
      );
      const visitsCount = empVisits.length;
      const visitEarnings = visitsCount * 100;

      const empSales = sales.filter(
        (s) =>
          s.employeeId === emp.id ||
          s.employeeName.toLowerCase() === emp.name.toLowerCase()
      );
      const salesCount = empSales.length;
      const salesEarnings = empSales.reduce(
        (sum, s) => sum + Number(s.commissionAmount || 500),
        0
      );

      const empPayouts = payouts.filter((p) => p.employeeId === emp.id);
      const totalPaidOut = empPayouts.reduce(
        (sum, p) => sum + Number(p.amount),
        0
      );
      const totalEarned = visitEarnings + salesEarnings;

      return {
        ...emp,
        visitsCount,
        visitEarnings,
        salesCount,
        salesEarnings,
        totalEarned,
        totalPaidOut,
        balanceDue: Math.max(0, totalEarned - totalPaidOut),
      };
    });

    res.json({ employees: enriched, sales, payouts });
  });

  app.post('/api/sales', (req, res) => {
    const employeeId = cleanString(req.body?.employeeId);
    const employeeName = cleanString(req.body?.employeeName);
    const leadId = cleanString(req.body?.leadId);
    let shopName = cleanString(req.body?.shopName);

    if (!employeeName) {
      res.status(400).json({ error: 'Employee name is required.' });
      return;
    }

    if (leadId && !shopName) {
      const lead = db
        .prepare('SELECT name FROM leads WHERE id = ?')
        .get(leadId) as { name: string } | undefined;
      if (lead) shopName = lead.name;
    }
    if (!shopName) {
      res.status(400).json({ error: 'Shop / Client name is required.' });
      return;
    }

    const packageName = cleanString(
      req.body?.packageName,
      'Website + GMB Profile'
    );
    const saleAmount = Number(req.body?.saleAmount ?? 5000) || 5000;
    const commissionAmount = Number(req.body?.commissionAmount ?? 500) || 500;
    const saleDate =
      cleanString(req.body?.saleDate) || new Date().toISOString().slice(0, 10);
    const notes = cleanString(req.body?.notes);
    const id = crypto.randomUUID();
    const now = new Date().toISOString();

    db.prepare(
      `INSERT INTO employee_sales (id, employeeId, employeeName, leadId, shopName, packageName, saleAmount, commissionAmount, saleDate, notes, createdAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      employeeId,
      employeeName,
      leadId,
      shopName,
      packageName,
      saleAmount,
      commissionAmount,
      saleDate,
      notes,
      now
    );

    if (leadId) {
      db.prepare('UPDATE leads SET status = ?, updatedAt = ? WHERE id = ?').run(
        'Won',
        now,
        leadId
      );
    }

    const sale = db
      .prepare('SELECT * FROM employee_sales WHERE id = ?')
      .get(id) as unknown as EmployeeSaleRecord;
    scheduleBackgroundSync(db);
    res.status(201).json({ sale });
  });

  app.delete('/api/sales/:id', (req, res) => {
    const result = db
      .prepare('DELETE FROM employee_sales WHERE id = ?')
      .run(req.params.id);
    if (result.changes === 0) {
      res.status(404).json({ error: 'Sale not found.' });
      return;
    }
    scheduleBackgroundSync(db);
    res.json({ ok: true });
  });

  app.post('/api/employees/:id/payout', (req, res) => {
    const emp = db
      .prepare('SELECT * FROM employees WHERE id = ?')
      .get(req.params.id) as unknown as EmployeeRecord | undefined;
    if (!emp) {
      res.status(404).json({ error: 'Employee not found.' });
      return;
    }
    const amount = Number(req.body?.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      res.status(400).json({ error: 'Valid payout amount is required.' });
      return;
    }
    const id = crypto.randomUUID();
    const paidDate =
      cleanString(req.body?.paidDate) || new Date().toISOString().slice(0, 10);
    const notes = cleanString(req.body?.notes);
    const now = new Date().toISOString();

    db.prepare(
      `INSERT INTO employee_payouts (id, employeeId, employeeName, amount, paidDate, notes, createdAt)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(id, emp.id, emp.name, amount, paidDate, notes, now);

    const payout = db
      .prepare('SELECT * FROM employee_payouts WHERE id = ?')
      .get(id) as unknown as EmployeePayoutRecord;
    scheduleBackgroundSync(db);
    res.status(201).json({ payout });
  });

  app.get('/api/whatsapp/status', (_req, res) => {
    res.json(getWhatsAppStatus());
  });

  app.post('/api/whatsapp/connect', async (_req, res) => {
    const status = await startWhatsAppConnection();
    res.json(status);
  });

  app.post('/api/whatsapp/disconnect', async (_req, res) => {
    const status = await disconnectWhatsApp();
    res.json(status);
  });

  app.post('/api/whatsapp/send', async (req, res) => {
    const rawPhone = cleanString(req.body?.phone) || '+91 9477436206';
    const message =
      cleanString(req.body?.message) ||
      'Big Boss Digital Marketing Live App Links:\nDesktop: http://localhost:4050\nMobile Wi-Fi: http://192.168.31.156:4050';

    const digits = rawPhone.replace(/\D/g, '');
    const to =
      digits.length === 10 ? `91${digits}` : digits || '919477436206';
    const waUrl = `https://wa.me/${to}?text=${encodeURIComponent(message)}`;

    // 1. Try connected QR-paired WhatsApp session first
    const waStatus = getWhatsAppStatus();
    if (waStatus.status === 'connected') {
      const direct = await sendWhatsAppDirect(to, message);
      if (direct.ok) {
        res.json({ ok: true, sentViaWhatsApp: true, waUrl });
        return;
      }
    }

    const phoneIdRow = db
      .prepare('SELECT value FROM settings WHERE key = ?')
      .get('whatsappPhoneNumberId') as { value: string } | undefined;
    const tokenRow = db
      .prepare('SELECT value FROM settings WHERE key = ?')
      .get('whatsappAccessToken') as { value: string } | undefined;

    if (phoneIdRow?.value && tokenRow?.value) {
      try {
        const apiRes = await fetch(
          `https://graph.facebook.com/v21.0/${phoneIdRow.value}/messages`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${tokenRow.value}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              messaging_product: 'whatsapp',
              to,
              type: 'text',
              text: { body: message },
            }),
          }
        );
        const data = await apiRes.json();
        if (apiRes.ok) {
          res.json({ ok: true, sentViaApi: true, data, waUrl });
          return;
        }
        res.status(400).json({ ok: false, error: data?.error?.message, waUrl });
        return;
      } catch (err: any) {
        res.status(500).json({ ok: false, error: err?.message, waUrl });
        return;
      }
    }

    res.json({ ok: true, sentViaApi: false, waUrl });
  });

  // Serve built frontend in production
  const downloadDir = path.resolve(process.cwd(), 'public', 'download');
  if (fs.existsSync(downloadDir)) {
    app.use('/download', express.static(downloadDir));
  }
  const distDir = path.resolve(process.cwd(), 'dist');
  if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.use((_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  return app;
}
