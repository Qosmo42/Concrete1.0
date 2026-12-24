import { Router } from 'express';
import { all, get, run } from '../database/db.ts';
import { requireAuth, requireRole } from '../middleware/auth.ts';

const router = Router();

router.get('/', async (req, res) => {
  try {
    const search = String(req.query.search || '').trim();
    const degree = String(req.query.degree || '').trim();
    const department = String(req.query.department || '').trim();

    const conditions: string[] = [];
    const params: unknown[] = [];

    if (search) {
      conditions.push('(p.name LIKE ? OR p.code LIKE ? OR p.department LIKE ?)');
      const q = `%${search}%`;
      params.push(q, q, q);
    }
    if (degree && degree !== 'All') {
      conditions.push('p.degree_level = ?');
      params.push(degree);
    }
    if (department && department !== 'All') {
      conditions.push('p.department = ?');
      params.push(department);
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const rows = await all(
      `SELECT p.*,
        (SELECT COUNT(*) FROM applications a WHERE a.program_id = p.id) as application_count,
        (SELECT COUNT(*) FROM enrollments e WHERE e.program_id = p.id AND e.enrollment_status = 'Enrolled') as enrolled_count
       FROM programs p
       ${where}
       ORDER BY p.is_active DESC, p.name ASC`,
      params
    );
    res.json(rows);
  } catch {
    res.status(500).json({ error: 'Failed to fetch academic programs.' });
  }
});

router.get('/:id', async (req, res) => {
  try {
    const program = await get(
      `SELECT p.*,
        (SELECT COUNT(*) FROM applications a WHERE a.program_id = p.id) as application_count,
        (SELECT COUNT(*) FROM enrollments e WHERE e.program_id = p.id AND e.enrollment_status = 'Enrolled') as enrolled_count
       FROM programs p WHERE p.id = ?`,
      [Number(req.params.id)]
    );
    if (!program) {
      res.status(404).json({ error: 'Program not found.' });
      return;
    }
    res.json(program);
  } catch {
    res.status(500).json({ error: 'Failed to load program.' });
  }
});

router.post('/', requireAuth, requireRole('Admin', 'Admission Officer'), async (req, res) => {
  try {
    const {
      code, name, department, degree_level, duration_years,
      tuition_per_year, application_fee = 75, seat_capacity = 60,
      application_deadline, requirements, description, image_url = '',
    } = req.body || {};

    if (!code || !name || !department || !degree_level || !application_deadline) {
      res.status(400).json({ error: 'Code, name, department, degree level, and deadline are required.' });
      return;
    }

    const result = await run(
      `INSERT INTO programs (code, name, department, degree_level, duration_years, tuition_per_year, application_fee, seat_capacity, application_deadline, requirements, description, image_url)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        String(code).trim().toUpperCase(),
        String(name).trim(),
        String(department).trim(),
        String(degree_level).trim(),
        Number(duration_years) || 4,
        Number(tuition_per_year) || 0,
        Number(application_fee) || 0,
        Number(seat_capacity) || 50,
        String(application_deadline).trim(),
        String(requirements || '').trim(),
        String(description || '').trim(),
        String(image_url || '').trim(),
      ]
    );
    const created = await get('SELECT * FROM programs WHERE id = ?', [result.lastID]);
    res.status(201).json(created);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : '';
    if (msg.includes('UNIQUE')) {
      res.status(409).json({ error: 'A program with this code already exists.' });
      return;
    }
    res.status(500).json({ error: 'Failed to create program.' });
  }
});

router.put('/:id', requireAuth, requireRole('Admin', 'Admission Officer'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const existing = await get('SELECT * FROM programs WHERE id = ?', [id]);
    if (!existing) {
      res.status(404).json({ error: 'Program not found.' });
      return;
    }
    const {
      code, name, department, degree_level, duration_years,
      tuition_per_year, application_fee, seat_capacity,
      application_deadline, requirements, description, is_active = 1, image_url,
    } = req.body || {};

    await run(
      `UPDATE programs
       SET code = ?, name = ?, department = ?, degree_level = ?, duration_years = ?,
           tuition_per_year = ?, application_fee = ?, seat_capacity = ?, application_deadline = ?,
           requirements = ?, description = ?, is_active = ?, image_url = ?
       WHERE id = ?`,
      [
        String(code ?? existing.code).trim().toUpperCase(),
        String(name ?? existing.name).trim(),
        String(department ?? existing.department).trim(),
        String(degree_level ?? existing.degree_level).trim(),
        Number(duration_years ?? existing.duration_years),
        Number(tuition_per_year ?? existing.tuition_per_year),
        Number(application_fee ?? existing.application_fee),
        Number(seat_capacity ?? existing.seat_capacity),
        String(application_deadline ?? existing.application_deadline).trim(),
        String(requirements ?? existing.requirements).trim(),
        String(description ?? existing.description).trim(),
        is_active ? 1 : 0,
        String(image_url ?? existing.image_url ?? '').trim(),
        id,
      ]
    );
    const updated = await get('SELECT * FROM programs WHERE id = ?', [id]);
    res.json(updated);
  } catch {
    res.status(500).json({ error: 'Failed to update program.' });
  }
});

router.delete('/:id', requireAuth, requireRole('Admin'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const refs = await get<{ count: number }>('SELECT COUNT(*) as count FROM applications WHERE program_id = ?', [id]);
    if (refs && refs.count > 0) {
      res.status(409).json({ error: 'Cannot delete a program that has existing applications. Mark it inactive instead.' });
      return;
    }
    const result = await run('DELETE FROM programs WHERE id = ?', [id]);
    if (result.changes === 0) {
      res.status(404).json({ error: 'Program not found.' });
      return;
    }
    res.json({ deleted: true, id });
  } catch {
    res.status(500).json({ error: 'Failed to delete program.' });
  }
});

export default router;
