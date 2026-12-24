import { Router } from 'express';
import crypto from 'crypto';
import { all, get, run } from '../database/db.ts';
import { AuthenticatedRequest, requireAuth, requireRole } from '../middleware/auth.ts';

const router = Router();

// List reviewers with active workload
router.get('/reviewers', requireAuth, requireRole('Admin', 'Admission Officer', 'Reviewer / Faculty'), async (_req, res) => {
  try {
    const rows = await all(
      `SELECT rv.*, u.full_name, u.email, u.department, u.avatar_initials,
        (SELECT COUNT(*) FROM reviewer_assignments ra WHERE ra.reviewer_id = rv.id) as total_assigned,
        (SELECT COUNT(*) FROM reviewer_assignments ra WHERE ra.reviewer_id = rv.id AND ra.status = 'Completed') as completed_count
       FROM reviewers rv
       JOIN users u ON rv.user_id = u.id
       ORDER BY u.full_name ASC`
    );
    res.json(rows);
  } catch {
    res.status(500).json({ error: 'Failed to load reviewers.' });
  }
});

// List assignments (role-scoped)
router.get('/assignments', requireAuth, requireRole('Admin', 'Admission Officer', 'Reviewer / Faculty'), async (req: AuthenticatedRequest, res) => {
  try {
    const conditions: string[] = [];
    const params: unknown[] = [];

    if (req.user!.role === 'Reviewer / Faculty') {
      const rev = await get<{ id: number }>('SELECT id FROM reviewers WHERE user_id = ?', [req.user!.id]);
      if (!rev) {
        res.json([]);
        return;
      }
      conditions.push('ra.reviewer_id = ?');
      params.push(rev.id);
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const rows = await all(
      `SELECT ra.*,
        app.application_number, app.status as application_status, app.intake_term, app.statement_of_purpose,
        u_app.full_name as applicant_name, ap.gpa, ap.test_score_type, ap.test_score, ap.high_school,
        p.name as program_name, p.code as program_code,
        u_rev.full_name as reviewer_name, rv.specialty,
        rev.academic_score, rev.essay_score, rev.extracurricular_score, rev.fit_score, rev.total_score, rev.recommendation, rev.comments, rev.reviewed_at
       FROM reviewer_assignments ra
       JOIN applications app ON ra.application_id = app.id
       JOIN applicants ap ON app.applicant_id = ap.id
       JOIN users u_app ON ap.user_id = u_app.id
       JOIN programs p ON app.program_id = p.id
       JOIN reviewers rv ON ra.reviewer_id = rv.id
       JOIN users u_rev ON rv.user_id = u_rev.id
       LEFT JOIN reviews rev ON rev.assignment_id = ra.id
       ${where}
       ORDER BY ra.assigned_at DESC`,
      params
    );
    res.json(rows);
  } catch {
    res.status(500).json({ error: 'Failed to fetch reviewer assignments.' });
  }
});

// Assign reviewer to application
router.post('/assignments', requireAuth, requireRole('Admin', 'Admission Officer'), async (req: AuthenticatedRequest, res) => {
  try {
    const { application_id, reviewer_id, due_date = '' } = req.body || {};
    if (!application_id || !reviewer_id) {
      res.status(400).json({ error: 'Application and reviewer are required.' });
      return;
    }

    const app = await get<{ id: number; application_number: string }>('SELECT id, application_number FROM applications WHERE id = ?', [Number(application_id)]);
    const rev = await get<{ id: number; user_id: number }>('SELECT id, user_id FROM reviewers WHERE id = ?', [Number(reviewer_id)]);
    if (!app || !rev) {
      res.status(404).json({ error: 'Application or reviewer not found.' });
      return;
    }

    const inserted = await run(
      `INSERT INTO reviewer_assignments (application_id, reviewer_id, assigned_by, status, due_date)
       VALUES (?, ?, ?, 'Assigned', ?)`,
      [app.id, rev.id, req.user!.id, String(due_date || '2026-06-30').trim()]
    );

    await run(
      "UPDATE applications SET status = 'Under Review', updated_at = CURRENT_TIMESTAMP WHERE id = ? AND status = 'Submitted'",
      [app.id]
    );

    await run(
      'INSERT INTO notifications (user_id, title, message, category, link) VALUES (?, ?, ?, ?, ?)',
      [rev.user_id, 'New application assigned', `You have been assigned to review ${app.application_number}.`, 'info', '/reviewer']
    );

    const created = await get('SELECT * FROM reviewer_assignments WHERE id = ?', [inserted.lastID]);
    res.status(201).json(created);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : '';
    if (msg.includes('UNIQUE')) {
      res.status(409).json({ error: 'This reviewer is already assigned to the selected application.' });
      return;
    }
    res.status(500).json({ error: 'Failed to assign reviewer.' });
  }
});

// Submit or update evaluation review
router.post('/evaluations', requireAuth, requireRole('Admin', 'Admission Officer', 'Reviewer / Faculty'), async (req: AuthenticatedRequest, res) => {
  try {
    const {
      assignment_id, academic_score, essay_score, extracurricular_score, fit_score,
      recommendation, comments,
    } = req.body || {};

    const asgn = await get<{ id: number; application_id: number; reviewer_id: number; reviewer_user_id: number }>(
      `SELECT ra.id, ra.application_id, ra.reviewer_id, rv.user_id as reviewer_user_id
       FROM reviewer_assignments ra
       JOIN reviewers rv ON ra.reviewer_id = rv.id
       WHERE ra.id = ?`,
      [Number(assignment_id)]
    );
    if (!asgn) {
      res.status(404).json({ error: 'Assignment not found.' });
      return;
    }
    if (req.user!.role === 'Reviewer / Faculty' && asgn.reviewer_user_id !== req.user!.id) {
      res.status(403).json({ error: 'You can only evaluate applications assigned to you.' });
      return;
    }

    const aScore = Number(academic_score);
    const eScore = Number(essay_score);
    const xScore = Number(extracurricular_score);
    const fScore = Number(fit_score);
    for (const s of [aScore, eScore, xScore, fScore]) {
      if (Number.isNaN(s) || s < 1 || s > 25) {
        res.status(400).json({ error: 'Each rubric score must be between 1 and 25.' });
        return;
      }
    }
    if (!['Approve', 'Waitlist', 'Defer', 'Reject'].includes(recommendation)) {
      res.status(400).json({ error: 'Valid recommendation is required.' });
      return;
    }
    if (!comments || String(comments).trim().length < 5) {
      res.status(400).json({ error: 'Please include brief reviewer comments.' });
      return;
    }

    const total = aScore + eScore + xScore + fScore;
    const existing = await get<{ id: number }>('SELECT id FROM reviews WHERE assignment_id = ?', [asgn.id]);
    if (existing) {
      await run(
        `UPDATE reviews
         SET academic_score = ?, essay_score = ?, extracurricular_score = ?, fit_score = ?,
             total_score = ?, recommendation = ?, comments = ?, reviewed_at = CURRENT_TIMESTAMP
         WHERE id = ?`,
        [aScore, eScore, xScore, fScore, total, recommendation, String(comments).trim(), existing.id]
      );
    } else {
      await run(
        `INSERT INTO reviews (assignment_id, application_id, reviewer_id, academic_score, essay_score, extracurricular_score, fit_score, total_score, recommendation, comments)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [asgn.id, asgn.application_id, asgn.reviewer_id, aScore, eScore, xScore, fScore, total, recommendation, String(comments).trim()]
      );
    }

    await run("UPDATE reviewer_assignments SET status = 'Completed' WHERE id = ?", [asgn.id]);
    const saved = await get('SELECT * FROM reviews WHERE assignment_id = ?', [asgn.id]);
    res.json(saved);
  } catch {
    res.status(500).json({ error: 'Failed to submit review evaluation.' });
  }
});

// Decisions list
router.get('/decisions', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const isStaff = ['Admin', 'Admission Officer', 'Reviewer / Faculty', 'Financial Aid Officer'].includes(req.user!.role);
    const params: unknown[] = [];
    let where = '';
    if (!isStaff) {
      where = 'WHERE ap.user_id = ?';
      params.push(req.user!.id);
    }
    const rows = await all(
      `SELECT d.*, app.application_number, app.intake_term, app.status as application_status,
        u_app.full_name as applicant_name, u_app.email as applicant_email,
        p.name as program_name, p.code as program_code,
        u_dec.full_name as decided_by_name,
        (SELECT AVG(r.total_score) FROM reviews r WHERE r.application_id = app.id) as avg_review_score
       FROM admission_decisions d
       JOIN applications app ON d.application_id = app.id
       JOIN applicants ap ON app.applicant_id = ap.id
       JOIN users u_app ON ap.user_id = u_app.id
       JOIN programs p ON app.program_id = p.id
       JOIN users u_dec ON d.decided_by = u_dec.id
       ${where}
       ORDER BY d.decision_date DESC`,
      params
    );
    res.json(rows);
  } catch {
    res.status(500).json({ error: 'Failed to load admission decisions.' });
  }
});

// Create or update admission decision
router.post('/decisions', requireAuth, requireRole('Admin', 'Admission Officer'), async (req: AuthenticatedRequest, res) => {
  try {
    const { application_id, decision, decision_reason = '', scholarship_note = '' } = req.body || {};
    if (!application_id || !['Approved', 'Rejected', 'Under Review', 'Waitlisted', 'Deferred'].includes(decision)) {
      res.status(400).json({ error: 'Valid application and decision are required.' });
      return;
    }

    const app = await get<{ id: number; application_number: string; user_id: number; applicant_id: number; program_id: number; intake_term: string }>(
      `SELECT a.id, a.application_number, ap.user_id, a.applicant_id, a.program_id, a.intake_term
       FROM applications a JOIN applicants ap ON a.applicant_id = ap.id WHERE a.id = ?`,
      [Number(application_id)]
    );
    if (!app) {
      res.status(404).json({ error: 'Application not found.' });
      return;
    }

    const existing = await get<{ id: number; offer_letter_code: string | null }>('SELECT id, offer_letter_code FROM admission_decisions WHERE application_id = ?', [app.id]);
    const offerCode = decision === 'Approved' || decision === 'Waitlisted' || decision === 'Deferred'
      ? (existing?.offer_letter_code || `OFR-2026-${crypto.randomInt(1000, 9999)}`)
      : null;

    if (existing) {
      await run(
        `UPDATE admission_decisions
         SET decided_by = ?, decision = ?, offer_letter_code = ?, decision_reason = ?, scholarship_note = ?, decision_date = CURRENT_TIMESTAMP
         WHERE id = ?`,
        [req.user!.id, decision, offerCode, String(decision_reason).trim(), String(scholarship_note).trim(), existing.id]
      );
    } else {
      await run(
        `INSERT INTO admission_decisions (application_id, decided_by, decision, offer_letter_code, decision_reason, scholarship_note)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [app.id, req.user!.id, decision, offerCode, String(decision_reason).trim(), String(scholarship_note).trim()]
      );
    }

    await run('UPDATE applications SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [decision, app.id]);

    await run(
      'INSERT INTO notifications (user_id, title, message, category, link) VALUES (?, ?, ?, ?, ?)',
      [
        app.user_id,
        `Admission decision: ${decision}`,
        `Your application ${app.application_number} has been updated to ${decision}.${offerCode ? ` Offer code: ${offerCode}` : ''}`,
        decision === 'Approved' ? 'success' : decision === 'Rejected' ? 'warning' : 'info',
        '/decisions',
      ]
    );

    const saved = await get('SELECT * FROM admission_decisions WHERE application_id = ?', [app.id]);
    res.json(saved);
  } catch {
    res.status(500).json({ error: 'Failed to save admission decision.' });
  }
});

// Submit appeal (student) or resolve appeal (staff)
router.patch('/decisions/:id/appeal', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const decisionId = Number(req.params.id);
    const { appeal_status, appeal_reason = '' } = req.body || {};

    const dec = await get<{ id: number; application_id: number; user_id: number; application_number: string }>(
      `SELECT d.id, d.application_id, ap.user_id, a.application_number
       FROM admission_decisions d
       JOIN applications a ON d.application_id = a.id
       JOIN applicants ap ON a.applicant_id = ap.id
       WHERE d.id = ?`,
      [decisionId]
    );
    if (!dec) {
      res.status(404).json({ error: 'Decision record not found.' });
      return;
    }

    if (appeal_status === 'Requested') {
      if (req.user!.role === 'Student / Applicant' && dec.user_id !== req.user!.id) {
        res.status(403).json({ error: 'Forbidden.' });
        return;
      }
      await run("UPDATE admission_decisions SET appeal_status = 'Requested', appeal_reason = ? WHERE id = ?", [
        String(appeal_reason).trim(),
        decisionId,
      ]);
      res.json({ appeal_status: 'Requested' });
      return;
    }

    if (!['Admin', 'Admission Officer'].includes(req.user!.role)) {
      res.status(403).json({ error: 'Only staff can resolve appeals.' });
      return;
    }

    if (!['Under Review', 'Upheld', 'Overturned'].includes(appeal_status)) {
      res.status(400).json({ error: 'Invalid appeal status.' });
      return;
    }

    await run('UPDATE admission_decisions SET appeal_status = ? WHERE id = ?', [appeal_status, decisionId]);
    if (appeal_status === 'Overturned') {
      const offerCode = `OFR-2026-${crypto.randomInt(1000, 9999)}`;
      await run("UPDATE admission_decisions SET decision = 'Approved', offer_letter_code = ? WHERE id = ?", [offerCode, decisionId]);
      await run("UPDATE applications SET status = 'Approved', updated_at = CURRENT_TIMESTAMP WHERE id = ?", [dec.application_id]);
    }
    await run('INSERT INTO notifications (user_id, title, message, category, link) VALUES (?, ?, ?, ?, ?)', [
      dec.user_id,
      `Appeal ${appeal_status.toLowerCase()}`,
      `Your appeal for ${dec.application_number} is now marked ${appeal_status}.`,
      appeal_status === 'Overturned' ? 'success' : 'info',
      '/decisions',
    ]);
    res.json({ appeal_status });
  } catch {
    res.status(500).json({ error: 'Failed to update appeal.' });
  }
});

// Enrollments list
router.get('/enrollments', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const isStaff = ['Admin', 'Admission Officer', 'Financial Aid Officer', 'Reviewer / Faculty'].includes(req.user!.role);
    const params: unknown[] = [];
    let where = '';
    if (!isStaff) {
      where = 'WHERE ap.user_id = ?';
      params.push(req.user!.id);
    }
    const rows = await all(
      `SELECT e.*, app.application_number, u.full_name as applicant_name, u.email as applicant_email,
        p.name as program_name, p.code as program_code, p.tuition_per_year
       FROM enrollments e
       JOIN applications app ON e.application_id = app.id
       JOIN applicants ap ON e.applicant_id = ap.id
       JOIN users u ON ap.user_id = u.id
       JOIN programs p ON e.program_id = p.id
       ${where}
       ORDER BY e.confirmed_at DESC`,
      params
    );
    res.json(rows);
  } catch {
    res.status(500).json({ error: 'Failed to load enrollments.' });
  }
});

// Confirm enrollment from Approved application
router.post('/enrollments', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const { application_id, pay_deposit = true } = req.body || {};
    const app = await get<{
      id: number; applicant_id: number; user_id: number; program_id: number; intake_term: string; status: string; application_number: string;
    }>(
      `SELECT a.id, a.applicant_id, ap.user_id, a.program_id, a.intake_term, a.status, a.application_number
       FROM applications a JOIN applicants ap ON a.applicant_id = ap.id WHERE a.id = ?`,
      [Number(application_id)]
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
    if (!['Approved', 'Enrolled'].includes(app.status)) {
      res.status(400).json({ error: 'Only Approved applications can confirm enrollment.' });
      return;
    }

    const existing = await get('SELECT * FROM enrollments WHERE application_id = ?', [app.id]);
    if (existing) {
      res.json(existing);
      return;
    }

    const studentCode = `STU-2026-${crypto.randomInt(1000, 9999)}`;
    const depositPaid = pay_deposit ? 1 : 0;
    const enrollStatus = pay_deposit ? 'Enrolled' : 'Offer Accepted';

    const ins = await run(
      `INSERT INTO enrollments (application_id, applicant_id, program_id, student_id_code, intake_term, deposit_paid, deposit_amount, enrollment_status)
       VALUES (?, ?, ?, ?, ?, ?, 500, ?)`,
      [app.id, app.applicant_id, app.program_id, studentCode, app.intake_term, depositPaid, enrollStatus]
    );

    if (pay_deposit) {
      await run("UPDATE applications SET status = 'Enrolled', updated_at = CURRENT_TIMESTAMP WHERE id = ?", [app.id]);
      const receipt = `RCP-2026-${crypto.randomInt(1000, 9999)}`;
      await run(
        `INSERT INTO payments (application_id, applicant_id, payment_type, amount, method, receipt_number, status)
         VALUES (?, ?, 'Enrollment Deposit', 500, 'Card', ?, 'Completed')`,
        [app.id, app.applicant_id, receipt]
      );
    }

    await run('INSERT INTO notifications (user_id, title, message, category, link) VALUES (?, ?, ?, ?, ?)', [
      app.user_id,
      'Enrollment confirmed',
      `Welcome! Your student ID is ${studentCode} for ${app.intake_term}.`,
      'success',
      '/enrollments',
    ]);

    const created = await get('SELECT * FROM enrollments WHERE id = ?', [ins.lastID]);
    res.status(201).json(created);
  } catch {
    res.status(500).json({ error: 'Failed to confirm enrollment.' });
  }
});

router.patch('/enrollments/:id', requireAuth, requireRole('Admin', 'Admission Officer', 'Financial Aid Officer'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const { enrollment_status, deposit_paid } = req.body || {};
    const valid = ['Offer Accepted', 'Deposit Paid', 'Enrolled', 'Withdrawn', 'Deferred'];
    if (!valid.includes(enrollment_status)) {
      res.status(400).json({ error: 'Invalid enrollment status.' });
      return;
    }
    await run('UPDATE enrollments SET enrollment_status = ?, deposit_paid = ? WHERE id = ?', [
      enrollment_status,
      deposit_paid ? 1 : 0,
      id,
    ]);
    if (enrollment_status === 'Enrolled') {
      const enr = await get<{ application_id: number }>('SELECT application_id FROM enrollments WHERE id = ?', [id]);
      if (enr) {
        await run("UPDATE applications SET status = 'Enrolled', updated_at = CURRENT_TIMESTAMP WHERE id = ?", [enr.application_id]);
      }
    }
    res.json({ id, enrollment_status, deposit_paid: Boolean(deposit_paid) });
  } catch {
    res.status(500).json({ error: 'Failed to update enrollment.' });
  }
});

export default router;
