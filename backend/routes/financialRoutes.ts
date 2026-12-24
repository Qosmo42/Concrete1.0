import { Router } from 'express';
import crypto from 'crypto';
import { all, get, run } from '../database/db.ts';
import { AuthenticatedRequest, requireAuth, requireRole } from '../middleware/auth.ts';

const router = Router();

// Scholarships catalog
router.get('/scholarships', async (_req, res) => {
  try {
    const rows = await all(
      `SELECT s.*,
        (SELECT COUNT(*) FROM financial_aid fa WHERE fa.scholarship_id = s.id AND fa.award_status IN ('Approved', 'Disbursed')) as awarded_count
       FROM scholarships s
       ORDER BY s.amount DESC`
    );
    res.json(rows);
  } catch {
    res.status(500).json({ error: 'Failed to fetch scholarships.' });
  }
});

router.post('/scholarships', requireAuth, requireRole('Admin', 'Financial Aid Officer'), async (req, res) => {
  try {
    const { name, code, description, amount, eligibility_criteria, max_recipients = 10, deadline } = req.body || {};
    if (!name || !code || !amount || !deadline) {
      res.status(400).json({ error: 'Name, code, amount, and deadline are required.' });
      return;
    }
    const ins = await run(
      `INSERT INTO scholarships (name, code, description, amount, eligibility_criteria, max_recipients, deadline)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        String(name).trim(),
        String(code).trim().toUpperCase(),
        String(description || '').trim(),
        Number(amount),
        String(eligibility_criteria || '').trim(),
        Number(max_recipients) || 10,
        String(deadline).trim(),
      ]
    );
    const created = await get('SELECT * FROM scholarships WHERE id = ?', [ins.lastID]);
    res.status(201).json(created);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : '';
    if (msg.includes('UNIQUE')) {
      res.status(409).json({ error: 'Scholarship name or code already exists.' });
      return;
    }
    res.status(500).json({ error: 'Failed to create scholarship.' });
  }
});

router.delete('/scholarships/:id', requireAuth, requireRole('Admin', 'Financial Aid Officer'), async (req, res) => {
  try {
    await run('DELETE FROM scholarships WHERE id = ?', [Number(req.params.id)]);
    res.json({ deleted: true });
  } catch {
    res.status(500).json({ error: 'Failed to delete scholarship.' });
  }
});

// Financial Aid applications
router.get('/aid', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const isStaff = ['Admin', 'Financial Aid Officer', 'Admission Officer'].includes(req.user!.role);
    const params: unknown[] = [];
    let where = '';
    if (!isStaff) {
      where = 'WHERE ap.user_id = ?';
      params.push(req.user!.id);
    }
    const rows = await all(
      `SELECT fa.*,
        app.application_number, app.status as application_status,
        u.full_name as applicant_name, u.email as applicant_email, ap.gpa,
        p.name as program_name,
        s.name as scholarship_name, s.code as scholarship_code, s.amount as scholarship_max
       FROM financial_aid fa
       JOIN applications app ON fa.application_id = app.id
       JOIN applicants ap ON fa.applicant_id = ap.id
       JOIN users u ON ap.user_id = u.id
       JOIN programs p ON app.program_id = p.id
       LEFT JOIN scholarships s ON fa.scholarship_id = s.id
       ${where}
       ORDER BY fa.created_at DESC`,
      params
    );
    res.json(rows);
  } catch {
    res.status(500).json({ error: 'Failed to load financial aid records.' });
  }
});

router.post('/aid', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const { application_id, scholarship_id, household_income = 0, need_level = 'Medium', requested_amount = 0 } = req.body || {};
    if (!application_id || !scholarship_id) {
      res.status(400).json({ error: 'Application and scholarship are required.' });
      return;
    }

    const app = await get<{ id: number; applicant_id: number; user_id: number }>(
      'SELECT a.id, a.applicant_id, ap.user_id FROM applications a JOIN applicants ap ON a.applicant_id = ap.id WHERE a.id = ?',
      [Number(application_id)]
    );
    if (!app) {
      res.status(404).json({ error: 'Application not found.' });
      return;
    }
    if (req.user!.role === 'Student / Applicant' && app.user_id !== req.user!.id) {
      res.status(403).json({ error: 'Forbidden.' });
      return;
    }

    const sch = await get<{ id: number; amount: number; name: string }>('SELECT id, amount, name FROM scholarships WHERE id = ?', [Number(scholarship_id)]);
    if (!sch) {
      res.status(404).json({ error: 'Scholarship not found.' });
      return;
    }

    // Simple rule-based initial eligibility check
    const inc = Number(household_income) || 0;
    const autoEligibility = inc <= 75000 ? 'Eligible' : inc <= 120000 ? 'Partially Eligible' : 'Pending Review';

    const ins = await run(
      `INSERT INTO financial_aid (application_id, applicant_id, scholarship_id, household_income, need_level, eligibility_status, requested_amount, awarded_amount, award_status)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0, 'Pending')`,
      [app.id, app.applicant_id, sch.id, inc, need_level, autoEligibility, Number(requested_amount) || sch.amount]
    );
    const created = await get('SELECT * FROM financial_aid WHERE id = ?', [ins.lastID]);
    res.status(201).json(created);
  } catch {
    res.status(500).json({ error: 'Failed to submit scholarship application.' });
  }
});

router.patch('/aid/:id', requireAuth, requireRole('Admin', 'Financial Aid Officer'), async (req: AuthenticatedRequest, res) => {
  try {
    const id = Number(req.params.id);
    const { eligibility_status, award_status, awarded_amount, officer_notes = '' } = req.body || {};
    const aid = await get<{ id: number; user_id: number; application_number: string }>(
      `SELECT fa.id, ap.user_id, a.application_number
       FROM financial_aid fa
       JOIN applicants ap ON fa.applicant_id = ap.id
       JOIN applications a ON fa.application_id = a.id
       WHERE fa.id = ?`,
      [id]
    );
    if (!aid) {
      res.status(404).json({ error: 'Financial aid record not found.' });
      return;
    }

    await run(
      `UPDATE financial_aid
       SET eligibility_status = ?, award_status = ?, awarded_amount = ?, officer_notes = ?, reviewed_by = ?, updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [eligibility_status, award_status, Number(awarded_amount) || 0, String(officer_notes).trim(), req.user!.id, id]
    );

    await run('INSERT INTO notifications (user_id, title, message, category, link) VALUES (?, ?, ?, ?, ?)', [
      aid.user_id,
      `Financial aid ${String(award_status).toLowerCase()}`,
      `Your aid application for ${aid.application_number} is marked ${award_status}${Number(awarded_amount) > 0 ? ` ($${Number(awarded_amount).toLocaleString()})` : ''}.`,
      award_status === 'Approved' || award_status === 'Disbursed' ? 'success' : 'info',
      '/scholarships',
    ]);

    const updated = await get('SELECT * FROM financial_aid WHERE id = ?', [id]);
    res.json(updated);
  } catch {
    res.status(500).json({ error: 'Failed to update financial aid record.' });
  }
});

// Payments & Receipts
router.get('/payments', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const isStaff = ['Admin', 'Financial Aid Officer', 'Admission Officer'].includes(req.user!.role);
    const params: unknown[] = [];
    let where = '';
    if (!isStaff) {
      where = 'WHERE ap.user_id = ?';
      params.push(req.user!.id);
    }
    const rows = await all(
      `SELECT pay.*, app.application_number, u.full_name as applicant_name, p.name as program_name
       FROM payments pay
       JOIN applications app ON pay.application_id = app.id
       JOIN applicants ap ON pay.applicant_id = ap.id
       JOIN users u ON ap.user_id = u.id
       JOIN programs p ON app.program_id = p.id
       ${where}
       ORDER BY pay.paid_at DESC`,
      params
    );
    res.json(rows);
  } catch {
    res.status(500).json({ error: 'Failed to load payment records.' });
  }
});

router.post('/payments', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const { application_id, payment_type = 'Application Fee', method = 'Card', amount } = req.body || {};
    const app = await get<{ id: number; applicant_id: number; user_id: number; application_fee: number; application_number: string }>(
      `SELECT a.id, a.applicant_id, ap.user_id, p.application_fee, a.application_number
       FROM applications a
       JOIN applicants ap ON a.applicant_id = ap.id
       JOIN programs p ON a.program_id = p.id
       WHERE a.id = ?`,
      [Number(application_id)]
    );
    if (!app) {
      res.status(404).json({ error: 'Application not found.' });
      return;
    }
    const isStaff = ['Admin', 'Financial Aid Officer', 'Admission Officer'].includes(req.user!.role);
    if (!isStaff && app.user_id !== req.user!.id) {
      res.status(403).json({ error: 'Forbidden.' });
      return;
    }

    const chargeAmount = payment_type === 'Application Fee' ? app.application_fee : payment_type === 'Enrollment Deposit' ? 500 : Number(amount) || 0;
    const receipt = `RCP-2026-${crypto.randomInt(1000, 9999)}`;

    const ins = await run(
      `INSERT INTO payments (application_id, applicant_id, payment_type, amount, method, receipt_number, status)
       VALUES (?, ?, ?, ?, ?, ?, 'Completed')`,
      [app.id, app.applicant_id, payment_type, chargeAmount, String(method || 'Card'), receipt]
    );

    if (payment_type === 'Application Fee') {
      await run("UPDATE applications SET fee_status = 'Paid', updated_at = CURRENT_TIMESTAMP WHERE id = ?", [app.id]);
      await run("UPDATE application_checklists SET is_completed = 1, completed_at = CURRENT_TIMESTAMP WHERE application_id = ? AND item_key = 'fee'", [app.id]);
    } else if (payment_type === 'Enrollment Deposit') {
      await run("UPDATE enrollments SET deposit_paid = 1, enrollment_status = 'Enrolled' WHERE application_id = ?", [app.id]);
      await run("UPDATE applications SET status = 'Enrolled', updated_at = CURRENT_TIMESTAMP WHERE id = ?", [app.id]);
    }

    const created = await get('SELECT * FROM payments WHERE id = ?', [ins.lastID]);
    res.status(201).json(created);
  } catch {
    res.status(500).json({ error: 'Failed to process payment.' });
  }
});

export default router;
