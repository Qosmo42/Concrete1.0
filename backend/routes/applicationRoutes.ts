import { Router } from 'express';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { all, get, run } from '../database/db.ts';
import { AuthenticatedRequest, requireAuth, requireRole } from '../middleware/auth.ts';
import { uploadDocument } from '../middleware/upload.ts';
import { UPLOADS_DIR } from '../config/env.ts';

const router = Router();

async function getOrCreateApplicant(userId: number): Promise<{ id: number; user_id: number }> {
  let row = await get<{ id: number; user_id: number }>('SELECT id, user_id FROM applicants WHERE user_id = ?', [userId]);
  if (!row) {
    const ins = await run('INSERT INTO applicants (user_id, graduation_year) VALUES (?, ?)', [userId, 2026]);
    row = { id: ins.lastID, user_id: userId };
  }
  return row;
}

// Get current applicant's profile
router.get('/applicants/me', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const applicant = await getOrCreateApplicant(req.user!.id);
    const profile = await get(
      `SELECT a.*, u.full_name, u.email, u.phone, u.avatar_initials
       FROM applicants a
       JOIN users u ON a.user_id = u.id
       WHERE a.id = ?`,
      [applicant.id]
    );
    res.json(profile);
  } catch {
    res.status(500).json({ error: 'Failed to load applicant profile.' });
  }
});

router.put('/applicants/me', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const applicant = await getOrCreateApplicant(req.user!.id);
    const {
      date_of_birth, gender, nationality, address, city, state, postal_code,
      high_school, graduation_year, gpa, test_score_type, test_score, emergency_contact, bio,
      full_name, phone,
    } = req.body || {};

    if (gpa !== undefined && gpa !== '' && gpa !== null) {
      const numericGpa = Number(gpa);
      if (Number.isNaN(numericGpa) || numericGpa < 0 || numericGpa > 4.0) {
        res.status(400).json({ error: 'GPA must be between 0.0 and 4.0.' });
        return;
      }
    }

    await run(
      `UPDATE applicants
       SET date_of_birth = ?, gender = ?, nationality = ?, address = ?, city = ?, state = ?,
           postal_code = ?, high_school = ?, graduation_year = ?, gpa = ?, test_score_type = ?,
           test_score = ?, emergency_contact = ?, bio = ?
       WHERE id = ?`,
      [
        String(date_of_birth || '').trim(),
        String(gender || '').trim(),
        String(nationality || '').trim(),
        String(address || '').trim(),
        String(city || '').trim(),
        String(state || '').trim(),
        String(postal_code || '').trim(),
        String(high_school || '').trim(),
        graduation_year ? Number(graduation_year) : null,
        gpa !== undefined && gpa !== '' && gpa !== null ? Number(gpa) : null,
        String(test_score_type || 'SAT').trim(),
        String(test_score || '').trim(),
        String(emergency_contact || '').trim(),
        String(bio || '').trim(),
        applicant.id,
      ]
    );

    if (full_name && String(full_name).trim().length >= 2) {
      await run('UPDATE users SET full_name = ?, phone = ? WHERE id = ?', [
        String(full_name).trim(),
        String(phone || '').trim(),
        req.user!.id,
      ]);
    }

    // Mark profile checklist complete on active applications
    await run(
      `UPDATE application_checklists
       SET is_completed = 1, completed_at = CURRENT_TIMESTAMP
       WHERE item_key = 'profile' AND application_id IN (SELECT id FROM applications WHERE applicant_id = ?)`,
      [applicant.id]
    );

    const updated = await get(
      `SELECT a.*, u.full_name, u.email, u.phone, u.avatar_initials
       FROM applicants a
       JOIN users u ON a.user_id = u.id
       WHERE a.id = ?`,
      [applicant.id]
    );
    res.json(updated);
  } catch {
    res.status(500).json({ error: 'Failed to update applicant profile.' });
  }
});

// List applicants (staff only)
router.get('/applicants', requireAuth, requireRole('Admin', 'Admission Officer', 'Reviewer / Faculty', 'Financial Aid Officer'), async (_req, res) => {
  try {
    const rows = await all(
      `SELECT a.*, u.full_name, u.email, u.phone, u.avatar_initials,
        (SELECT COUNT(*) FROM applications app WHERE app.applicant_id = a.id) as application_count
       FROM applicants a
       JOIN users u ON a.user_id = u.id
       ORDER BY u.full_name ASC`
    );
    res.json(rows);
  } catch {
    res.status(500).json({ error: 'Failed to fetch applicants.' });
  }
});

// List applications (role-scoped)
router.get('/', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const status = String(req.query.status || '').trim();
    const programId = req.query.program_id ? Number(req.query.program_id) : null;
    const search = String(req.query.search || '').trim();

    const conditions: string[] = [];
    const params: unknown[] = [];

    if (req.user!.role === 'Student / Applicant') {
      const applicant = await getOrCreateApplicant(req.user!.id);
      conditions.push('app.applicant_id = ?');
      params.push(applicant.id);
    } else if (req.user!.role === 'Reviewer / Faculty') {
      const rev = await get<{ id: number }>('SELECT id FROM reviewers WHERE user_id = ?', [req.user!.id]);
      if (rev) {
        conditions.push('app.id IN (SELECT application_id FROM reviewer_assignments WHERE reviewer_id = ?)');
        params.push(rev.id);
      } else {
        res.json([]);
        return;
      }
    }

    if (status && status !== 'All') {
      conditions.push('app.status = ?');
      params.push(status);
    }
    if (programId) {
      conditions.push('app.program_id = ?');
      params.push(programId);
    }
    if (search) {
      conditions.push('(app.application_number LIKE ? OR u.full_name LIKE ? OR u.email LIKE ? OR p.name LIKE ?)');
      const q = `%${search}%`;
      params.push(q, q, q, q);
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const rows = await all(
      `SELECT app.*,
        u.full_name as applicant_name, u.email as applicant_email, u.id as applicant_user_id,
        ap.gpa, ap.high_school, ap.test_score_type, ap.test_score, ap.nationality,
        p.name as program_name, p.code as program_code, p.department as program_department, p.application_fee, p.degree_level,
        (SELECT COUNT(*) FROM documents d WHERE d.application_id = app.id) as document_count,
        (SELECT COUNT(*) FROM documents d WHERE d.application_id = app.id AND d.verification_status = 'Missing') as missing_doc_count,
        (SELECT COUNT(*) FROM application_checklists c WHERE c.application_id = app.id AND c.is_completed = 1) as checklist_done,
        (SELECT COUNT(*) FROM application_checklists c WHERE c.application_id = app.id) as checklist_total,
        (SELECT AVG(r.total_score) FROM reviews r WHERE r.application_id = app.id) as avg_review_score,
        dec.decision, dec.offer_letter_code, dec.appeal_status
       FROM applications app
       JOIN applicants ap ON app.applicant_id = ap.id
       JOIN users u ON ap.user_id = u.id
       JOIN programs p ON app.program_id = p.id
       LEFT JOIN admission_decisions dec ON dec.application_id = app.id
       ${where}
       ORDER BY app.submitted_at DESC`,
      params
    );
    res.json(rows);
  } catch (err) {
    console.error('Load applications error:', err);
    res.status(500).json({ error: 'Failed to load applications.' });
  }
});

// Single application full detail
router.get('/:id', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const appId = Number(req.params.id);
    const application = await get<Record<string, unknown>>(
      `SELECT app.*,
        u.full_name as applicant_name, u.email as applicant_email, u.phone as applicant_phone, u.id as applicant_user_id,
        ap.date_of_birth, ap.gender, ap.nationality, ap.address, ap.city, ap.state, ap.high_school,
        ap.graduation_year, ap.gpa, ap.test_score_type, ap.test_score, ap.bio,
        p.name as program_name, p.code as program_code, p.department as program_department,
        p.degree_level, p.tuition_per_year, p.application_fee, p.application_deadline, p.requirements
       FROM applications app
       JOIN applicants ap ON app.applicant_id = ap.id
       JOIN users u ON ap.user_id = u.id
       JOIN programs p ON app.program_id = p.id
       WHERE app.id = ?`,
      [appId]
    );
    if (!application) {
      res.status(404).json({ error: 'Application not found.' });
      return;
    }

    if (req.user!.role === 'Student / Applicant' && Number(application.applicant_user_id) !== req.user!.id) {
      res.status(403).json({ error: 'You cannot view another applicant’s record.' });
      return;
    }

    const [checklists, documents, reviews, decision, enrollment, payments] = await Promise.all([
      all('SELECT * FROM application_checklists WHERE application_id = ? ORDER BY id', [appId]),
      all('SELECT id, application_id, doc_type, original_name, mime_type, file_size, verification_status, reviewer_note, uploaded_at FROM documents WHERE application_id = ? ORDER BY uploaded_at DESC', [appId]),
      all(
        `SELECT r.*, u.full_name as reviewer_name, rv.specialty
         FROM reviews r
         JOIN reviewers rv ON r.reviewer_id = rv.id
         JOIN users u ON rv.user_id = u.id
         WHERE r.application_id = ?`,
        [appId]
      ),
      get('SELECT * FROM admission_decisions WHERE application_id = ?', [appId]),
      get('SELECT * FROM enrollments WHERE application_id = ?', [appId]),
      all('SELECT * FROM payments WHERE application_id = ? ORDER BY paid_at DESC', [appId]),
    ]);

    res.json({ ...application, checklists, documents, reviews, decision, enrollment, payments });
  } catch {
    res.status(500).json({ error: 'Failed to load application details.' });
  }
});

// Submit new application
router.post('/', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const applicant = await getOrCreateApplicant(req.user!.id);
    const {
      program_id, intake_term = 'Fall 2026', statement_of_purpose = '',
      extracurriculars = '', academic_highlights = '',
      fee_waiver_requested = false, fee_waiver_reason = '',
    } = req.body || {};

    if (!program_id) {
      res.status(400).json({ error: 'Please select an academic program.' });
      return;
    }
    const program = await get<{ id: number; name: string; application_fee: number }>('SELECT id, name, application_fee FROM programs WHERE id = ? AND is_active = 1', [Number(program_id)]);
    if (!program) {
      res.status(404).json({ error: 'Selected program is unavailable.' });
      return;
    }
    if (String(statement_of_purpose).trim().length < 20) {
      res.status(400).json({ error: 'Statement of purpose must be at least 20 characters.' });
      return;
    }

    const appNumber = `APP-2026-${Math.floor(1000 + Math.random() * 8999)}`;
    const feeStatus = fee_waiver_requested ? 'Waiver Requested' : 'Unpaid';

    const inserted = await run(
      `INSERT INTO applications (application_number, applicant_id, program_id, intake_term, status, statement_of_purpose, extracurriculars, academic_highlights, fee_status, fee_waiver_requested, fee_waiver_reason)
       VALUES (?, ?, ?, ?, 'Submitted', ?, ?, ?, ?, ?, ?)`,
      [
        appNumber,
        applicant.id,
        program.id,
        String(intake_term).trim(),
        String(statement_of_purpose).trim(),
        String(extracurriculars).trim(),
        String(academic_highlights).trim(),
        feeStatus,
        fee_waiver_requested ? 1 : 0,
        String(fee_waiver_reason || '').trim(),
      ]
    );

    // Create checklist
    const checklistItems = [
      ['profile', 'Complete applicant profile', 1, 1],
      ['transcript', 'Official academic transcript', 1, 0],
      ['id_proof', 'Government ID / Passport copy', 1, 0],
      ['sop', 'Statement of purpose', 1, 1],
      ['recommendation', 'Recommendation letter', 1, 0],
      ['fee', 'Application fee or waiver approval', 1, 0],
    ] as const;

    for (const [key, label, isReq, isDone] of checklistItems) {
      await run(
        `INSERT INTO application_checklists (application_id, item_key, item_label, is_required, is_completed, completed_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [inserted.lastID, key, label, isReq, isDone, isDone ? new Date().toISOString() : null]
      );
    }

    await run(
      'INSERT INTO notifications (user_id, title, message, category, link) VALUES (?, ?, ?, ?, ?)',
      [req.user!.id, 'Application submitted', `Your application ${appNumber} for ${program.name} has been received.`, 'success', '/applications']
    );

    const created = await get('SELECT * FROM applications WHERE id = ?', [inserted.lastID]);
    res.status(201).json(created);
  } catch (err) {
    console.error('Create application error:', err);
    res.status(500).json({ error: 'Failed to submit application.' });
  }
});

// Toggle checklist item
router.patch('/:id/checklist/:itemId', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const appId = Number(req.params.id);
    const itemId = Number(req.params.itemId);
    const { is_completed } = req.body || {};

    const app = await get<{ applicant_id: number; user_id: number }>(
      'SELECT a.applicant_id, ap.user_id FROM applications a JOIN applicants ap ON a.applicant_id = ap.id WHERE a.id = ?',
      [appId]
    );
    if (!app) {
      res.status(404).json({ error: 'Application not found.' });
      return;
    }
    const isStaff = ['Admin', 'Admission Officer'].includes(req.user!.role);
    if (!isStaff && app.user_id !== req.user!.id) {
      res.status(403).json({ error: 'Forbidden.' });
      return;
    }

    await run(
      'UPDATE application_checklists SET is_completed = ?, completed_at = ? WHERE id = ? AND application_id = ?',
      [is_completed ? 1 : 0, is_completed ? new Date().toISOString() : null, itemId, appId]
    );
    res.json({ updated: true, is_completed: Boolean(is_completed) });
  } catch {
    res.status(500).json({ error: 'Failed to update checklist item.' });
  }
});

// Update fee waiver or fee status
router.patch('/:id/fee-waiver', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const appId = Number(req.params.id);
    const { action, reason = '' } = req.body || {};
    const app = await get<{ id: number; applicant_id: number; user_id: number; application_number: string }>(
      'SELECT a.id, a.applicant_id, ap.user_id, a.application_number FROM applications a JOIN applicants ap ON a.applicant_id = ap.id WHERE a.id = ?',
      [appId]
    );
    if (!app) {
      res.status(404).json({ error: 'Application not found.' });
      return;
    }

    if (action === 'request') {
      if (req.user!.role === 'Student / Applicant' && app.user_id !== req.user!.id) {
        res.status(403).json({ error: 'Forbidden.' });
        return;
      }
      await run(
        "UPDATE applications SET fee_waiver_requested = 1, fee_waiver_reason = ?, fee_status = 'Waiver Requested', updated_at = CURRENT_TIMESTAMP WHERE id = ?",
        [String(reason).trim(), appId]
      );
      res.json({ fee_status: 'Waiver Requested' });
      return;
    }

    if (!['Admin', 'Admission Officer', 'Financial Aid Officer'].includes(req.user!.role)) {
      res.status(403).json({ error: 'Only staff can approve or deny fee waivers.' });
      return;
    }

    if (action === 'approve') {
      await run("UPDATE applications SET fee_status = 'Waived', updated_at = CURRENT_TIMESTAMP WHERE id = ?", [appId]);
      await run("UPDATE application_checklists SET is_completed = 1, completed_at = CURRENT_TIMESTAMP WHERE application_id = ? AND item_key = 'fee'", [appId]);
      const receipt = `RCP-2026-${crypto.randomInt(1000, 9999)}`;
      await run(
        `INSERT INTO payments (application_id, applicant_id, payment_type, amount, method, receipt_number, status)
         VALUES (?, ?, 'Application Fee', 0, 'Fee Waiver', ?, 'Waived')`,
        [appId, app.applicant_id, receipt]
      );
      await run('INSERT INTO notifications (user_id, title, message, category, link) VALUES (?, ?, ?, ?, ?)', [
        app.user_id, 'Fee waiver approved', `Your fee waiver for ${app.application_number} has been approved.`, 'success', '/applications',
      ]);
      res.json({ fee_status: 'Waived', receipt_number: receipt });
      return;
    }

    await run("UPDATE applications SET fee_status = 'Unpaid', updated_at = CURRENT_TIMESTAMP WHERE id = ?", [appId]);
    res.json({ fee_status: 'Unpaid' });
  } catch {
    res.status(500).json({ error: 'Failed to process fee waiver.' });
  }
});

// Delete draft/own application (Admin or owner if Draft/Submitted)
router.delete('/:id', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const appId = Number(req.params.id);
    const app = await get<{ id: number; user_id: number }>('SELECT a.id, ap.user_id FROM applications a JOIN applicants ap ON a.applicant_id = ap.id WHERE a.id = ?', [appId]);
    if (!app) {
      res.status(404).json({ error: 'Application not found.' });
      return;
    }
    if (req.user!.role !== 'Admin' && app.user_id !== req.user!.id) {
      res.status(403).json({ error: 'Forbidden.' });
      return;
    }
    await run('DELETE FROM applications WHERE id = ?', [appId]);
    res.json({ deleted: true });
  } catch {
    res.status(500).json({ error: 'Failed to delete application.' });
  }
});

// Documents: list all visible documents
router.get('/docs/all', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const isStaff = ['Admin', 'Admission Officer', 'Reviewer / Faculty', 'Financial Aid Officer'].includes(req.user!.role);
    let rows;
    if (isStaff) {
      rows = await all(
        `SELECT d.id, d.application_id, d.doc_type, d.original_name, d.mime_type, d.file_size, d.verification_status, d.reviewer_note, d.uploaded_at,
                app.application_number, u.full_name as applicant_name, p.name as program_name
         FROM documents d
         JOIN applications app ON d.application_id = app.id
         JOIN applicants ap ON d.applicant_id = ap.id
         JOIN users u ON ap.user_id = u.id
         JOIN programs p ON app.program_id = p.id
         ORDER BY d.uploaded_at DESC`
      );
    } else {
      const applicant = await getOrCreateApplicant(req.user!.id);
      rows = await all(
        `SELECT d.id, d.application_id, d.doc_type, d.original_name, d.mime_type, d.file_size, d.verification_status, d.reviewer_note, d.uploaded_at,
                app.application_number, p.name as program_name
         FROM documents d
         JOIN applications app ON d.application_id = app.id
         JOIN programs p ON app.program_id = p.id
         WHERE d.applicant_id = ?
         ORDER BY d.uploaded_at DESC`,
        [applicant.id]
      );
    }
    res.json(rows);
  } catch {
    res.status(500).json({ error: 'Failed to load documents.' });
  }
});

// Upload document
router.post('/:id/documents', requireAuth, (req: AuthenticatedRequest, res) => {
  uploadDocument.single('file')(req, res, async (err: unknown) => {
    if (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'File upload failed.' });
      return;
    }
    try {
      const appId = Number(req.params.id);
      const docType = String(req.body?.doc_type || 'Transcript').trim();
      if (!req.file) {
        res.status(400).json({ error: 'Please select a file to upload.' });
        return;
      }

      const app = await get<{ id: number; applicant_id: number; user_id: number }>(
        'SELECT a.id, a.applicant_id, ap.user_id FROM applications a JOIN applicants ap ON a.applicant_id = ap.id WHERE a.id = ?',
        [appId]
      );
      if (!app) {
        fs.unlink(req.file.path, () => {});
        res.status(404).json({ error: 'Application not found.' });
        return;
      }
      const isStaff = ['Admin', 'Admission Officer'].includes(req.user!.role);
      if (!isStaff && app.user_id !== req.user!.id) {
        fs.unlink(req.file.path, () => {});
        res.status(403).json({ error: 'Forbidden.' });
        return;
      }

      const inserted = await run(
        `INSERT INTO documents (application_id, applicant_id, doc_type, original_name, stored_filename, mime_type, file_size, verification_status)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'Pending')`,
        [appId, app.applicant_id, docType, req.file.originalname, req.file.filename, req.file.mimetype, req.file.size]
      );

      // Update corresponding checklist item automatically
      const keyMap: Record<string, string> = {
        Transcript: 'transcript',
        'ID Proof': 'id_proof',
        'Recommendation Letter': 'recommendation',
        'Statement of Purpose': 'sop',
      };
      const checkKey = keyMap[docType];
      if (checkKey) {
        await run(
          'UPDATE application_checklists SET is_completed = 1, completed_at = CURRENT_TIMESTAMP WHERE application_id = ? AND item_key = ?',
          [appId, checkKey]
        );
      }

      const created = await get(
        'SELECT id, application_id, doc_type, original_name, mime_type, file_size, verification_status, reviewer_note, uploaded_at FROM documents WHERE id = ?',
        [inserted.lastID]
      );
      res.status(201).json(created);
    } catch {
      res.status(500).json({ error: 'Failed to save document metadata.' });
    }
  });
});

// Download document safely with path confinement check
router.get('/documents/:docId/download', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const doc = await get<{
      id: number;
      original_name: string;
      stored_filename: string;
      mime_type: string;
      user_id: number;
    }>(
      `SELECT d.id, d.original_name, d.stored_filename, d.mime_type, ap.user_id
       FROM documents d
       JOIN applicants ap ON d.applicant_id = ap.id
       WHERE d.id = ?`,
      [Number(req.params.docId)]
    );
    if (!doc) {
      res.status(404).json({ error: 'Document not found.' });
      return;
    }

    const isStaff = ['Admin', 'Admission Officer', 'Reviewer / Faculty', 'Financial Aid Officer'].includes(req.user!.role);
    if (!isStaff && doc.user_id !== req.user!.id) {
      res.status(403).json({ error: 'Forbidden.' });
      return;
    }

    const baseDir = path.resolve(UPLOADS_DIR);
    const resolvedPath = path.resolve(baseDir, path.basename(doc.stored_filename));
    if (!resolvedPath.startsWith(baseDir + path.sep) || !fs.existsSync(resolvedPath)) {
      res.status(404).json({ error: 'Stored file not found on server.' });
      return;
    }

    res.setHeader('Content-Type', doc.mime_type || 'application/octet-stream');
    res.setHeader('Content-Disposition', `attachment; filename="${doc.original_name.replace(/[^a-zA-Z0-9._-]/g, '_')}"`);
    res.sendFile(resolvedPath);
  } catch {
    res.status(500).json({ error: 'Failed to download file.' });
  }
});

// Verify / flag document (staff)
router.patch('/documents/:docId/verify', requireAuth, requireRole('Admin', 'Admission Officer', 'Reviewer / Faculty'), async (req, res) => {
  try {
    const docId = Number(req.params.docId);
    const { verification_status, reviewer_note = '' } = req.body || {};
    if (!['Pending', 'Verified', 'Missing', 'Rejected'].includes(verification_status)) {
      res.status(400).json({ error: 'Invalid verification status.' });
      return;
    }

    const doc = await get<{ id: number; original_name: string; user_id: number; application_number: string }>(
      `SELECT d.id, d.original_name, ap.user_id, a.application_number
       FROM documents d
       JOIN applicants ap ON d.applicant_id = ap.id
       JOIN applications a ON d.application_id = a.id
       WHERE d.id = ?`,
      [docId]
    );
    if (!doc) {
      res.status(404).json({ error: 'Document not found.' });
      return;
    }

    await run('UPDATE documents SET verification_status = ?, reviewer_note = ? WHERE id = ?', [
      verification_status,
      String(reviewer_note).trim(),
      docId,
    ]);

    if (verification_status === 'Missing' || verification_status === 'Rejected') {
      await run('INSERT INTO notifications (user_id, title, message, category, link) VALUES (?, ?, ?, ?, ?)', [
        doc.user_id,
        `Document ${verification_status.toLowerCase()}`,
        `${doc.original_name} for ${doc.application_number} was marked ${verification_status}. ${reviewer_note}`,
        'warning',
        '/documents',
      ]);
    }
    res.json({ id: docId, verification_status, reviewer_note });
  } catch {
    res.status(500).json({ error: 'Failed to verify document.' });
  }
});

export default router;
