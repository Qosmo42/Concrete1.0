import { Router } from 'express';
import crypto from 'crypto';
import { all, get, run } from '../database/db.ts';
import { AuthenticatedRequest, optionalAuth, requireAuth, requireRole } from '../middleware/auth.ts';

const router = Router();

// --- CAMPAIGNS ---
router.get('/campaigns', requireAuth, requireRole('Admin', 'Admission Officer'), async (_req, res) => {
  try {
    const rows = await all(
      `SELECT c.*, u.full_name as owner_name
       FROM campaigns c
       JOIN users u ON c.created_by = u.id
       ORDER BY c.created_at DESC`
    );
    res.json(rows);
  } catch {
    res.status(500).json({ error: 'Failed to load campaigns.' });
  }
});

router.post('/campaigns', requireAuth, requireRole('Admin', 'Admission Officer'), async (req: AuthenticatedRequest, res) => {
  try {
    const { name, channel, lead_source, budget = 0, target_applicants = 100, start_date, end_date, status = 'Active' } = req.body || {};
    if (!name || !channel || !lead_source || !start_date || !end_date) {
      res.status(400).json({ error: 'Campaign name, channel, lead source, and dates are required.' });
      return;
    }
    const ins = await run(
      `INSERT INTO campaigns (name, channel, lead_source, budget, target_applicants, status, start_date, end_date, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [String(name).trim(), String(channel).trim(), String(lead_source).trim(), Number(budget) || 0, Number(target_applicants) || 100, status, start_date, end_date, req.user!.id]
    );
    const created = await get('SELECT * FROM campaigns WHERE id = ?', [ins.lastID]);
    res.status(201).json(created);
  } catch {
    res.status(500).json({ error: 'Failed to create campaign.' });
  }
});

router.patch('/campaigns/:id', requireAuth, requireRole('Admin', 'Admission Officer'), async (req, res) => {
  try {
    const { status, leads_generated, conversions } = req.body || {};
    await run(
      'UPDATE campaigns SET status = COALESCE(?, status), leads_generated = COALESCE(?, leads_generated), conversions = COALESCE(?, conversions) WHERE id = ?',
      [status || null, leads_generated ?? null, conversions ?? null, Number(req.params.id)]
    );
    const updated = await get('SELECT * FROM campaigns WHERE id = ?', [Number(req.params.id)]);
    res.json(updated);
  } catch {
    res.status(500).json({ error: 'Failed to update campaign.' });
  }
});

// --- PROSPECTIVE LEADS ---
router.get('/leads', requireAuth, requireRole('Admin', 'Admission Officer'), async (_req, res) => {
  try {
    const rows = await all(
      `SELECT l.*, c.name as campaign_name
       FROM prospective_leads l
       LEFT JOIN campaigns c ON l.campaign_id = c.id
       ORDER BY l.created_at DESC`
    );
    res.json(rows);
  } catch {
    res.status(500).json({ error: 'Failed to load prospective leads.' });
  }
});

// Public inquiry/lead capture (also usable from landing page)
router.post('/leads', async (req, res) => {
  try {
    const { full_name, email, phone = '', program_interest = '', lead_source = 'Website Inquiry', campaign_id = null } = req.body || {};
    if (!full_name || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email).trim())) {
      res.status(400).json({ error: 'Valid name and email are required.' });
      return;
    }
    const ins = await run(
      `INSERT INTO prospective_leads (full_name, email, phone, program_interest, lead_source, campaign_id, engagement_score, stage)
       VALUES (?, ?, ?, ?, ?, ?, 60, 'New')`,
      [String(full_name).trim(), String(email).trim().toLowerCase(), String(phone).trim(), String(program_interest).trim(), String(lead_source).trim(), campaign_id ? Number(campaign_id) : null]
    );
    if (campaign_id) {
      await run('UPDATE campaigns SET leads_generated = leads_generated + 1 WHERE id = ?', [Number(campaign_id)]);
    }
    const created = await get('SELECT * FROM prospective_leads WHERE id = ?', [ins.lastID]);
    res.status(201).json(created);
  } catch {
    res.status(500).json({ error: 'Failed to save inquiry.' });
  }
});

router.patch('/leads/:id', requireAuth, requireRole('Admin', 'Admission Officer'), async (req, res) => {
  try {
    const { stage } = req.body || {};
    if (!['New', 'Contacted', 'Event Attended', 'Applied', 'Enrolled'].includes(stage)) {
      res.status(400).json({ error: 'Invalid lead stage.' });
      return;
    }
    await run('UPDATE prospective_leads SET stage = ? WHERE id = ?', [stage, Number(req.params.id)]);
    res.json({ id: Number(req.params.id), stage });
  } catch {
    res.status(500).json({ error: 'Failed to update lead stage.' });
  }
});

// --- EVENTS & REGISTRATIONS ---
router.get('/events', async (_req, res) => {
  try {
    const rows = await all('SELECT * FROM events ORDER BY event_date ASC');
    res.json(rows);
  } catch {
    res.status(500).json({ error: 'Failed to load events.' });
  }
});

router.post('/events', requireAuth, requireRole('Admin', 'Admission Officer'), async (req: AuthenticatedRequest, res) => {
  try {
    const { title, category, description, event_date, location, mode = 'In-Person', capacity = 100, image_url = '' } = req.body || {};
    if (!title || !event_date || !location) {
      res.status(400).json({ error: 'Title, date, and location are required.' });
      return;
    }
    const ins = await run(
      `INSERT INTO events (title, category, description, event_date, location, mode, capacity, image_url, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [String(title).trim(), String(category || 'Open House'), String(description || '').trim(), event_date, String(location).trim(), mode, Number(capacity) || 100, String(image_url || '').trim(), req.user!.id]
    );
    const created = await get('SELECT * FROM events WHERE id = ?', [ins.lastID]);
    res.status(201).json(created);
  } catch {
    res.status(500).json({ error: 'Failed to create event.' });
  }
});

router.post('/events/:id/register', optionalAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const eventId = Number(req.params.id);
    const event = await get<{ id: number; title: string; capacity: number; registration_count: number }>('SELECT * FROM events WHERE id = ?', [eventId]);
    if (!event) {
      res.status(404).json({ error: 'Event not found.' });
      return;
    }
    const attendeeName = String(req.body?.attendee_name || req.user?.full_name || '').trim();
    const attendeeEmail = String(req.body?.attendee_email || req.user?.email || '').trim().toLowerCase();
    if (!attendeeName || !attendeeEmail) {
      res.status(400).json({ error: 'Name and email are required to register.' });
      return;
    }
    const dup = await get('SELECT id FROM event_registrations WHERE event_id = ? AND attendee_email = ?', [eventId, attendeeEmail]);
    if (dup) {
      res.status(409).json({ error: 'You are already registered for this event.' });
      return;
    }

    const code = `EVT-CHK-${crypto.randomInt(1000, 9999)}`;
    const ins = await run(
      `INSERT INTO event_registrations (event_id, user_id, attendee_name, attendee_email, check_in_code, attendance_status)
       VALUES (?, ?, ?, ?, ?, 'Registered')`,
      [eventId, req.user?.id || null, attendeeName, attendeeEmail, code]
    );
    await run('UPDATE events SET registration_count = registration_count + 1 WHERE id = ?', [eventId]);

    const created = await get('SELECT * FROM event_registrations WHERE id = ?', [ins.lastID]);
    res.status(201).json(created);
  } catch {
    res.status(500).json({ error: 'Failed to register for event.' });
  }
});

router.get('/events/:id/registrations', requireAuth, requireRole('Admin', 'Admission Officer'), async (req, res) => {
  try {
    const rows = await all(
      'SELECT * FROM event_registrations WHERE event_id = ? ORDER BY registered_at DESC',
      [Number(req.params.id)]
    );
    res.json(rows);
  } catch {
    res.status(500).json({ error: 'Failed to fetch registrations.' });
  }
});

router.post('/events/check-in', requireAuth, requireRole('Admin', 'Admission Officer'), async (req, res) => {
  try {
    const code = String(req.body?.check_in_code || '').trim().toUpperCase();
    const reg = await get<{ id: number; attendee_name: string; attendance_status: string }>('SELECT id, attendee_name, attendance_status FROM event_registrations WHERE UPPER(check_in_code) = ?', [code]);
    if (!reg) {
      res.status(404).json({ error: 'Check-in code not found.' });
      return;
    }
    await run("UPDATE event_registrations SET attendance_status = 'Checked In', checked_in_at = CURRENT_TIMESTAMP WHERE id = ?", [reg.id]);
    res.json({ checked_in: true, attendee_name: reg.attendee_name, check_in_code: code });
  } catch {
    res.status(500).json({ error: 'Failed to check in attendee.' });
  }
});

// My event registrations
router.get('/my-registrations', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const rows = await all(
      `SELECT er.*, e.title, e.event_date, e.location, e.mode
       FROM event_registrations er
       JOIN events e ON er.event_id = e.id
       WHERE er.user_id = ? OR LOWER(er.attendee_email) = LOWER(?)
       ORDER BY e.event_date ASC`,
      [req.user!.id, req.user!.email]
    );
    res.json(rows);
  } catch {
    res.status(500).json({ error: 'Failed to load your event registrations.' });
  }
});

// --- MESSAGE TEMPLATES & MESSAGES ---
router.get('/templates', requireAuth, async (_req, res) => {
  try {
    const rows = await all('SELECT * FROM message_templates ORDER BY name ASC');
    res.json(rows);
  } catch {
    res.status(500).json({ error: 'Failed to load templates.' });
  }
});

router.get('/messages', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const rows = await all(
      `SELECT m.*,
        s.full_name as sender_name, rs.name as sender_role,
        r.full_name as recipient_name, rr.name as recipient_role
       FROM messages m
       JOIN users s ON m.sender_id = s.id
       JOIN roles rs ON s.role_id = rs.id
       JOIN users r ON m.recipient_id = r.id
       JOIN roles rr ON r.role_id = rr.id
       WHERE m.sender_id = ? OR m.recipient_id = ?
       ORDER BY m.sent_at DESC`,
      [req.user!.id, req.user!.id]
    );
    res.json(rows);
  } catch {
    res.status(500).json({ error: 'Failed to load messages.' });
  }
});

router.post('/messages', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const { recipient_id, application_id = null, subject, body, template_used = '' } = req.body || {};
    if (!recipient_id || !subject || !body) {
      res.status(400).json({ error: 'Recipient, subject, and message body are required.' });
      return;
    }
    const ins = await run(
      `INSERT INTO messages (sender_id, recipient_id, application_id, subject, body, template_used)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [req.user!.id, Number(recipient_id), application_id ? Number(application_id) : null, String(subject).trim(), String(body).trim(), String(template_used || '').trim()]
    );
    await run('INSERT INTO notifications (user_id, title, message, category, link) VALUES (?, ?, ?, ?, ?)', [
      Number(recipient_id),
      'New message received',
      `${req.user!.full_name}: ${String(subject).trim()}`,
      'info',
      '/communications',
    ]);
    const created = await get('SELECT * FROM messages WHERE id = ?', [ins.lastID]);
    res.status(201).json(created);
  } catch {
    res.status(500).json({ error: 'Failed to send message.' });
  }
});

router.patch('/messages/:id/read', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    await run('UPDATE messages SET is_read = 1 WHERE id = ? AND recipient_id = ?', [Number(req.params.id), req.user!.id]);
    res.json({ read: true });
  } catch {
    res.status(500).json({ error: 'Failed to update message.' });
  }
});

// --- NOTIFICATIONS ---
router.get('/notifications', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const rows = await all(
      'SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 30',
      [req.user!.id]
    );
    res.json(rows);
  } catch {
    res.status(500).json({ error: 'Failed to load notifications.' });
  }
});

router.patch('/notifications/:id/read', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    await run('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?', [Number(req.params.id), req.user!.id]);
    res.json({ read: true });
  } catch {
    res.status(500).json({ error: 'Failed to mark notification read.' });
  }
});

router.post('/notifications/mark-all-read', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    await run('UPDATE notifications SET is_read = 1 WHERE user_id = ?', [req.user!.id]);
    res.json({ ok: true });
  } catch {
    res.status(500).json({ error: 'Failed to mark notifications read.' });
  }
});

// --- APPOINTMENTS ---
router.get('/appointments', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const isStaff = ['Admin', 'Admission Officer', 'Financial Aid Officer'].includes(req.user!.role);
    const params: unknown[] = [];
    let where = '';
    if (!isStaff) {
      where = 'WHERE ap.user_id = ?';
      params.push(req.user!.id);
    }
    const rows = await all(
      `SELECT a.*, u_app.full_name as applicant_name, u_off.full_name as officer_name
       FROM appointments a
       JOIN applicants ap ON a.applicant_id = ap.id
       JOIN users u_app ON ap.user_id = u_app.id
       JOIN users u_off ON a.officer_id = u_off.id
       ${where}
       ORDER BY a.appointment_date ASC`,
      params
    );
    res.json(rows);
  } catch {
    res.status(500).json({ error: 'Failed to load appointments.' });
  }
});

router.post('/appointments', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const { appointment_date, topic, meeting_mode = 'Video Call', officer_id, applicant_id, notes = '' } = req.body || {};
    if (!appointment_date || !topic) {
      res.status(400).json({ error: 'Date/time and topic are required.' });
      return;
    }
    let resolvedApplicantId = applicant_id ? Number(applicant_id) : null;
    if (!resolvedApplicantId) {
      let ap = await get<{ id: number }>('SELECT id FROM applicants WHERE user_id = ?', [req.user!.id]);
      if (!ap) {
        const insAp = await run('INSERT INTO applicants (user_id, graduation_year) VALUES (?, ?)', [req.user!.id, 2026]);
        ap = { id: insAp.lastID };
      }
      resolvedApplicantId = ap.id;
    }

    let resolvedOfficerId = officer_id ? Number(officer_id) : null;
    if (!resolvedOfficerId) {
      const off = await get<{ id: number }>(
        "SELECT u.id FROM users u JOIN roles r ON u.role_id = r.id WHERE r.name = 'Admission Officer' LIMIT 1"
      );
      resolvedOfficerId = off?.id || req.user!.id;
    }

    const ins = await run(
      `INSERT INTO appointments (applicant_id, officer_id, appointment_date, topic, meeting_mode, status, notes)
       VALUES (?, ?, ?, ?, ?, 'Scheduled', ?)`,
      [resolvedApplicantId, resolvedOfficerId, appointment_date, String(topic).trim(), meeting_mode, String(notes).trim()]
    );
    const created = await get('SELECT * FROM appointments WHERE id = ?', [ins.lastID]);
    res.status(201).json(created);
  } catch {
    res.status(500).json({ error: 'Failed to schedule appointment.' });
  }
});

router.patch('/appointments/:id', requireAuth, async (req, res) => {
  try {
    const { status } = req.body || {};
    if (!['Scheduled', 'Completed', 'Cancelled'].includes(status)) {
      res.status(400).json({ error: 'Invalid appointment status.' });
      return;
    }
    await run('UPDATE appointments SET status = ? WHERE id = ?', [status, Number(req.params.id)]);
    res.json({ id: Number(req.params.id), status });
  } catch {
    res.status(500).json({ error: 'Failed to update appointment.' });
  }
});

// --- FAQ CHATBOT (DB-backed) ---
router.get('/chatbot/history', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const rows = await all(
      'SELECT * FROM chatbot_messages WHERE user_id = ? ORDER BY created_at ASC LIMIT 60',
      [req.user!.id]
    );
    res.json(rows);
  } catch {
    res.status(500).json({ error: 'Failed to load chat history.' });
  }
});

router.post('/chatbot/ask', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const userMsg = String(req.body?.message || '').trim();
    const sessionId = String(req.body?.session_id || `session-${req.user!.id}`);
    if (!userMsg) {
      res.status(400).json({ error: 'Please enter a question.' });
      return;
    }

    await run(
      `INSERT INTO chatbot_messages (user_id, session_id, sender, message, intent, escalated)
       VALUES (?, ?, 'user', ?, 'query', 0)`,
      [req.user!.id, sessionId, userMsg]
    );

    const q = userMsg.toLowerCase();
    let reply = '';
    let intent = 'general';
    let escalated = 0;

    if (q.includes('human') || q.includes('advisor') || q.includes('escalate') || q.includes('speak') || q.includes('agent')) {
      intent = 'escalation';
      escalated = 1;
      const officer = await get<{ id: number; full_name: string }>(
        "SELECT u.id, u.full_name FROM users u JOIN roles r ON u.role_id = r.id WHERE r.name = 'Admission Officer' LIMIT 1"
      );
      if (officer) {
        await run(
          'INSERT INTO notifications (user_id, title, message, category, link) VALUES (?, ?, ?, ?, ?)',
          [officer.id, 'Support escalation requested', `${req.user!.full_name} asked for human advisor assistance via the portal assistant: "${userMsg.slice(0, 120)}"`, 'alert', '/communications']
        );
        await run(
          `INSERT INTO messages (sender_id, recipient_id, subject, body, template_used)
           VALUES (?, ?, 'FAQ Assistant Escalation Request', ?, 'Support Escalation')`,
          [req.user!.id, officer.id, userMsg]
        );
      }
      reply = `Your request has been escalated to our Admissions Office (${officer?.full_name || 'Admissions Advisor'}). A ticket and notification have been sent. You can also schedule a 1-on-1 advising slot under Communication Center.`;
    } else if (q.includes('status') || q.includes('my application') || q.includes('track')) {
      intent = 'status';
      const myApps = await all<{ application_number: string; program_name: string; status: string; fee_status: string }>(
        `SELECT a.application_number, p.name as program_name, a.status, a.fee_status
         FROM applications a
         JOIN applicants ap ON a.applicant_id = ap.id
         JOIN programs p ON a.program_id = p.id
         WHERE ap.user_id = ?`,
        [req.user!.id]
      );
      if (myApps.length === 0) {
        reply = 'You have not submitted an application yet. Visit Application Form in the sidebar to select a program and apply for Fall 2026 or Spring 2027.';
      } else {
        const list = myApps.map((a) => `${a.application_number} (${a.program_name}): Status ${a.status}, Fee ${a.fee_status}`).join('; ');
        reply = `Here is your current application status from the database: ${list}. Visit Application Tracking to view checklists and offer letters.`;
      }
    } else if (q.includes('deadline') || q.includes('when') || q.includes('due')) {
      intent = 'deadlines';
      const progs = await all<{ name: string; application_deadline: string }>(
        'SELECT name, application_deadline FROM programs WHERE is_active = 1 ORDER BY application_deadline ASC LIMIT 6'
      );
      reply = 'Upcoming program application deadlines: ' + progs.map((p) => `${p.name} (${p.application_deadline})`).join(' · ') + '.';
    } else if (q.includes('scholarship') || q.includes('aid') || q.includes('waiver') || q.includes('tuition') || q.includes('cost')) {
      intent = 'financial_aid';
      const sch = await all<{ name: string; amount: number; deadline: string }>(
        'SELECT name, amount, deadline FROM scholarships WHERE is_active = 1 ORDER BY amount DESC LIMIT 4'
      );
      reply = 'Active scholarships: ' + sch.map((s) => `${s.name} (up to $${s.amount.toLocaleString()}, deadline ${s.deadline})`).join(' · ') + '. Fee waivers can be requested directly inside your Application Form or Tracking page.';
    } else if (q.includes('program') || q.includes('degree') || q.includes('course') || q.includes('major')) {
      intent = 'programs';
      const progs = await all<{ code: string; name: string; degree_level: string; tuition_per_year: number }>(
        'SELECT code, name, degree_level, tuition_per_year FROM programs WHERE is_active = 1 ORDER BY name ASC'
      );
      reply = 'We currently offer: ' + progs.map((p) => `${p.name} [${p.degree_level}, $${p.tuition_per_year.toLocaleString()}/yr]`).join(' · ') + '.';
    } else if (q.includes('require') || q.includes('document') || q.includes('transcript') || q.includes('sat') || q.includes('gpa')) {
      intent = 'requirements';
      const progs = await all<{ name: string; requirements: string }>('SELECT name, requirements FROM programs WHERE is_active = 1 LIMIT 3');
      reply = 'General admission requirements include an official academic transcript, government ID, statement of purpose, recommendation letters, and fee/waiver approval. Examples: ' + progs.map((p) => `${p.name}: ${p.requirements}`).join(' | ');
    } else {
      intent = 'fallback';
      reply = 'I can help with program details, admission requirements, application deadlines, scholarships, fee waivers, and checking your live application status. Would you like to ask one of those, or type "speak to human advisor" to escalate?';
    }

    const ins = await run(
      `INSERT INTO chatbot_messages (user_id, session_id, sender, message, intent, escalated)
       VALUES (?, ?, 'assistant', ?, ?, ?)`,
      [req.user!.id, sessionId, reply, intent, escalated]
    );
    const savedReply = await get('SELECT * FROM chatbot_messages WHERE id = ?', [ins.lastID]);
    res.json({ reply: savedReply });
  } catch {
    res.status(500).json({ error: 'Chatbot assistant could not process your question.' });
  }
});

export default router;
