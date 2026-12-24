import { Router } from 'express';
import { all, get } from '../database/db.ts';
import { requireAuth, requireRole } from '../middleware/auth.ts';

const router = Router();

function csvEscape(value: unknown): string {
  const str = String(value ?? '');
  // Mitigate CSV formula injection
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
}

router.get('/overview', requireAuth, requireRole('Admin', 'Admission Officer', 'Financial Aid Officer', 'Reviewer / Faculty'), async (req, res) => {
  try {
    const startDate = String(req.query.start_date || '').trim();
    const endDate = String(req.query.end_date || '').trim();
    const programId = req.query.program_id ? Number(req.query.program_id) : null;

    const appConditions: string[] = [];
    const appParams: unknown[] = [];
    if (startDate) {
      appConditions.push('date(app.submitted_at) >= date(?)');
      appParams.push(startDate);
    }
    if (endDate) {
      appConditions.push('date(app.submitted_at) <= date(?)');
      appParams.push(endDate);
    }
    if (programId) {
      appConditions.push('app.program_id = ?');
      appParams.push(programId);
    }
    const appWhere = appConditions.length > 0 ? `WHERE ${appConditions.join(' AND ')}` : '';

    const kpis = await get<{
      total_applicants: number;
      total_applications: number;
      approved_applications: number;
      rejected_applications: number;
      pending_applications: number;
      waitlisted_applications: number;
      deferred_applications: number;
      enrolled_students: number;
    }>(
      `SELECT
        (SELECT COUNT(*) FROM applicants) as total_applicants,
        COUNT(*) as total_applications,
        SUM(CASE WHEN app.status IN ('Approved', 'Enrolled') THEN 1 ELSE 0 END) as approved_applications,
        SUM(CASE WHEN app.status = 'Rejected' THEN 1 ELSE 0 END) as rejected_applications,
        SUM(CASE WHEN app.status IN ('Submitted', 'Under Review') THEN 1 ELSE 0 END) as pending_applications,
        SUM(CASE WHEN app.status = 'Waitlisted' THEN 1 ELSE 0 END) as waitlisted_applications,
        SUM(CASE WHEN app.status = 'Deferred' THEN 1 ELSE 0 END) as deferred_applications,
        SUM(CASE WHEN app.status = 'Enrolled' THEN 1 ELSE 0 END) as enrolled_students
       FROM applications app
       ${appWhere}`,
      appParams
    );

    const scholarshipStats = await get<{
      total_scholarships: number;
      total_awarded: number;
      approved_awards: number;
      pending_awards: number;
    }>(
      `SELECT
        (SELECT COUNT(*) FROM scholarships WHERE is_active = 1) as total_scholarships,
        COALESCE(SUM(awarded_amount), 0) as total_awarded,
        SUM(CASE WHEN award_status IN ('Approved', 'Disbursed') THEN 1 ELSE 0 END) as approved_awards,
        SUM(CASE WHEN award_status = 'Pending' THEN 1 ELSE 0 END) as pending_awards
       FROM financial_aid`
    );

    const paymentStats = await get<{ total_collected: number; total_deposits: number }>(
      `SELECT
        COALESCE(SUM(CASE WHEN status = 'Completed' THEN amount ELSE 0 END), 0) as total_collected,
        COALESCE(SUM(CASE WHEN payment_type = 'Enrollment Deposit' AND status = 'Completed' THEN amount ELSE 0 END), 0) as total_deposits
       FROM payments`
    );

    const monthlyTrends = await all<{ month: string; applications: number; approved: number; enrolled: number }>(
      `SELECT strftime('%Y-%m', app.submitted_at) as month,
        COUNT(*) as applications,
        SUM(CASE WHEN app.status IN ('Approved', 'Enrolled') THEN 1 ELSE 0 END) as approved,
        SUM(CASE WHEN app.status = 'Enrolled' THEN 1 ELSE 0 END) as enrolled
       FROM applications app
       ${appWhere}
       GROUP BY strftime('%Y-%m', app.submitted_at)
       ORDER BY month ASC`,
      appParams
    );

    const programStats = await all<{
      id: number;
      code: string;
      name: string;
      seat_capacity: number;
      applications: number;
      approved: number;
      enrolled: number;
    }>(
      `SELECT p.id, p.code, p.name, p.seat_capacity,
        COUNT(app.id) as applications,
        SUM(CASE WHEN app.status IN ('Approved', 'Enrolled') THEN 1 ELSE 0 END) as approved,
        SUM(CASE WHEN app.status = 'Enrolled' THEN 1 ELSE 0 END) as enrolled
       FROM programs p
       LEFT JOIN applications app ON app.program_id = p.id
       GROUP BY p.id
       ORDER BY applications DESC`
    );

    const demographics = await all<{ nationality: string; count: number }>(
      `SELECT COALESCE(NULLIF(nationality, ''), 'Unspecified') as nationality, COUNT(*) as count
       FROM applicants
       GROUP BY COALESCE(NULLIF(nationality, ''), 'Unspecified')
       ORDER BY count DESC`
    );

    const leadSources = await all<{ lead_source: string; leads: number; conversions: number }>(
      `SELECT lead_source, SUM(leads_generated) as leads, SUM(conversions) as conversions
       FROM campaigns
       GROUP BY lead_source
       ORDER BY leads DESC`
    );

    const totalApps = kpis?.total_applications || 0;
    const enrolled = kpis?.enrolled_students || 0;
    const approved = kpis?.approved_applications || 0;
    const conversionRate = totalApps > 0 ? Number(((enrolled / totalApps) * 100).toFixed(1)) : 0;
    const yieldRate = approved > 0 ? Number(((enrolled / approved) * 100).toFixed(1)) : 0;

    // Simple admission forecast based on current pipeline conversion rate
    const pendingCount = (kpis?.pending_applications || 0) + (kpis?.waitlisted_applications || 0);
    const projectedAdditionalEnrollments = Math.round(pendingCount * Math.max(0.25, conversionRate / 100));

    res.json({
      kpis: {
        total_applicants: kpis?.total_applicants || 0,
        total_applications: totalApps,
        approved_applications: approved,
        rejected_applications: kpis?.rejected_applications || 0,
        pending_applications: kpis?.pending_applications || 0,
        waitlisted_applications: kpis?.waitlisted_applications || 0,
        deferred_applications: kpis?.deferred_applications || 0,
        enrolled_students: enrolled,
        conversion_rate: conversionRate,
        yield_rate: yieldRate,
        projected_enrollments: enrolled + projectedAdditionalEnrollments,
      },
      scholarships: scholarshipStats,
      payments: paymentStats,
      monthlyTrends,
      programStats,
      demographics,
      leadSources,
    });
  } catch (err) {
    console.error('Analytics error:', err);
    res.status(500).json({ error: 'Failed to generate analytics.' });
  }
});

// CSV export
router.get('/export-csv', requireAuth, requireRole('Admin', 'Admission Officer', 'Financial Aid Officer'), async (_req, res) => {
  try {
    const rows = await all<Record<string, unknown>>(
      `SELECT app.application_number, u.full_name as applicant_name, u.email, ap.gpa, ap.nationality,
              p.code as program_code, p.name as program_name, app.intake_term, app.status, app.fee_status,
              dec.offer_letter_code, COALESCE(fa.awarded_amount, 0) as scholarship_awarded, app.submitted_at
       FROM applications app
       JOIN applicants ap ON app.applicant_id = ap.id
       JOIN users u ON ap.user_id = u.id
       JOIN programs p ON app.program_id = p.id
       LEFT JOIN admission_decisions dec ON dec.application_id = app.id
       LEFT JOIN financial_aid fa ON fa.application_id = app.id
       ORDER BY app.submitted_at DESC`
    );

    const headers = [
      'Application Number', 'Applicant Name', 'Email', 'GPA', 'Nationality',
      'Program Code', 'Program Name', 'Intake Term', 'Status', 'Fee Status',
      'Offer Code', 'Scholarship Awarded (USD)', 'Submitted At',
    ];
    const lines = [headers.map(csvEscape).join(',')];
    for (const r of rows) {
      lines.push([
        r.application_number, r.applicant_name, r.email, r.gpa ?? '', r.nationality ?? '',
        r.program_code, r.program_name, r.intake_term, r.status, r.fee_status,
        r.offer_letter_code ?? '', r.scholarship_awarded ?? 0, r.submitted_at,
      ].map(csvEscape).join(','));
    }

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="edusage-admissions-report.csv"');
    res.send(lines.join('\n'));
  } catch {
    res.status(500).json({ error: 'Failed to export CSV report.' });
  }
});

export default router;
