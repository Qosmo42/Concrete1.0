import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { all, get, run } from '../database/db.ts';
import { AuthenticatedRequest, requireAuth, requireRole, signToken } from '../middleware/auth.ts';

const router = Router();

function computeInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

router.get('/roles', async (_req, res) => {
  try {
    const roles = await all('SELECT id, name, description FROM roles ORDER BY id');
    res.json(roles);
  } catch {
    res.status(500).json({ error: 'Failed to load roles' });
  }
});

router.post('/register', async (req, res) => {
  try {
    const { full_name, email, password, phone = '', role_name = 'Student / Applicant', department = '' } = req.body || {};

    if (!full_name || String(full_name).trim().length < 2) {
      res.status(400).json({ error: 'Full name must be at least 2 characters.' });
      return;
    }
    const emailClean = String(email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailClean)) {
      res.status(400).json({ error: 'Please provide a valid email address.' });
      return;
    }
    if (!password || String(password).length < 6) {
      res.status(400).json({ error: 'Password must be at least 6 characters.' });
      return;
    }

    const existing = await get('SELECT id FROM users WHERE email = ?', [emailClean]);
    if (existing) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    // Security: self-registration allows Student / Applicant role; other roles require Admin provisioning
    // Except if role_name explicitly requested in demo registration portal? Better to lock Admin/Officer elevation!
    // Allow Student / Applicant self-signup safely; inform clearly if privileged role is requested.
    const allowedSelfRoles = new Set(['Student / Applicant']);
    const chosenRole = allowedSelfRoles.has(String(role_name)) ? String(role_name) : 'Student / Applicant';

    const roleRow = await get<{ id: number; name: string }>('SELECT id, name FROM roles WHERE name = ?', [chosenRole]);
    if (!roleRow) {
      res.status(400).json({ error: 'Invalid role selected.' });
      return;
    }

    const hash = await bcrypt.hash(String(password), 10);
    const initials = computeInitials(String(full_name));

    const result = await run(
      `INSERT INTO users (role_id, full_name, email, password_hash, phone, department, avatar_initials)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [roleRow.id, String(full_name).trim(), emailClean, hash, String(phone).trim(), String(department || 'Prospective Student').trim(), initials]
    );

    // Automatically create an applicant profile row for Student / Applicant
    await run(
      'INSERT INTO applicants (user_id, nationality, graduation_year) VALUES (?, ?, ?)',
      [result.lastID, '', 2026]
    );

    await run(
      'INSERT INTO notifications (user_id, title, message, category, link) VALUES (?, ?, ?, ?, ?)',
      [result.lastID, 'Welcome to Nexgile-EduSage', 'Complete your applicant profile and browse programs to start your application.', 'info', '/profile']
    );

    const authUser = {
      id: result.lastID,
      email: emailClean,
      full_name: String(full_name).trim(),
      role: roleRow.name,
      role_id: roleRow.id,
    };

    const token = signToken(authUser);
    res.status(201).json({
      token,
      user: {
        ...authUser,
        phone: String(phone).trim(),
        department: String(department || 'Prospective Student').trim(),
        avatar_initials: initials,
      },
    });
  } catch (err) {
    console.error('Register error:', err);
    res.status(500).json({ error: 'Registration failed. Please try again.' });
  }
});

router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body || {};
    const emailClean = String(email || '').trim().toLowerCase();
    if (!emailClean || !password) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }

    const user = await get<{
      id: number;
      role_id: number;
      role_name: string;
      full_name: string;
      email: string;
      password_hash: string;
      phone: string;
      department: string;
      avatar_initials: string;
      status: string;
    }>(
      `SELECT u.id, u.role_id, r.name as role_name, u.full_name, u.email, u.password_hash, u.phone, u.department, u.avatar_initials, u.status
       FROM users u
       JOIN roles r ON u.role_id = r.id
       WHERE u.email = ?`,
      [emailClean]
    );

    if (!user) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }
    if (user.status !== 'Active') {
      res.status(403).json({ error: 'This account is inactive. Please contact an administrator.' });
      return;
    }

    const valid = await bcrypt.compare(String(password), user.password_hash);
    if (!valid) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const authUser = {
      id: user.id,
      email: user.email,
      full_name: user.full_name,
      role: user.role_name,
      role_id: user.role_id,
    };
    const token = signToken(authUser);

    res.json({
      token,
      user: {
        ...authUser,
        phone: user.phone,
        department: user.department,
        avatar_initials: user.avatar_initials,
      },
    });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Login failed. Please try again.' });
  }
});

router.get('/me', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const user = await get(
      `SELECT u.id, u.role_id, r.name as role, u.full_name, u.email, u.phone, u.department, u.avatar_initials, u.status, u.created_at
       FROM users u
       JOIN roles r ON u.role_id = r.id
       WHERE u.id = ?`,
      [req.user!.id]
    );
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    res.json(user);
  } catch {
    res.status(500).json({ error: 'Failed to load profile.' });
  }
});

router.put('/profile', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const { full_name, phone, department } = req.body || {};
    if (!full_name || String(full_name).trim().length < 2) {
      res.status(400).json({ error: 'Full name must be at least 2 characters.' });
      return;
    }
    const cleanName = String(full_name).trim();
    const initials = computeInitials(cleanName);
    await run(
      'UPDATE users SET full_name = ?, phone = ?, department = ?, avatar_initials = ? WHERE id = ?',
      [cleanName, String(phone || '').trim(), String(department || '').trim(), initials, req.user!.id]
    );
    const updated = await get(
      `SELECT u.id, u.role_id, r.name as role, u.full_name, u.email, u.phone, u.department, u.avatar_initials, u.status
       FROM users u
       JOIN roles r ON u.role_id = r.id
       WHERE u.id = ?`,
      [req.user!.id]
    );
    res.json(updated);
  } catch {
    res.status(500).json({ error: 'Failed to update profile.' });
  }
});

router.put('/password', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const { currentPassword, newPassword } = req.body || {};
    if (!currentPassword || !newPassword || String(newPassword).length < 6) {
      res.status(400).json({ error: 'New password must be at least 6 characters.' });
      return;
    }
    const row = await get<{ password_hash: string }>('SELECT password_hash FROM users WHERE id = ?', [req.user!.id]);
    if (!row) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }
    const valid = await bcrypt.compare(String(currentPassword), row.password_hash);
    if (!valid) {
      res.status(401).json({ error: 'Current password is incorrect.' });
      return;
    }
    const newHash = await bcrypt.hash(String(newPassword), 10);
    await run('UPDATE users SET password_hash = ? WHERE id = ?', [newHash, req.user!.id]);
    res.json({ message: 'Password updated successfully.' });
  } catch {
    res.status(500).json({ error: 'Failed to change password.' });
  }
});

// Admin user creation endpoint for provisioning staff accounts securely
router.post('/users', requireAuth, requireRole('Admin'), async (req, res) => {
  try {
    const { full_name, email, password, role_name, phone = '', department = '' } = req.body || {};
    if (!full_name || !email || !password || !role_name) {
      res.status(400).json({ error: 'Full name, email, password, and role are required.' });
      return;
    }
    if (String(password).length < 6) {
      res.status(400).json({ error: 'Password must be at least 6 characters.' });
      return;
    }
    const emailClean = String(email).trim().toLowerCase();
    const roleRow = await get<{ id: number; name: string }>('SELECT id, name FROM roles WHERE name = ?', [String(role_name)]);
    if (!roleRow) {
      res.status(400).json({ error: 'Invalid role.' });
      return;
    }
    const exists = await get('SELECT id FROM users WHERE email = ?', [emailClean]);
    if (exists) {
      res.status(409).json({ error: 'Email already registered.' });
      return;
    }
    const hash = await bcrypt.hash(String(password), 10);
    const initials = computeInitials(String(full_name));
    const inserted = await run(
      `INSERT INTO users (role_id, full_name, email, password_hash, phone, department, avatar_initials)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [roleRow.id, String(full_name).trim(), emailClean, hash, String(phone).trim(), String(department).trim(), initials]
    );
    if (roleRow.name === 'Student / Applicant') {
      await run('INSERT INTO applicants (user_id, graduation_year) VALUES (?, ?)', [inserted.lastID, 2026]);
    }
    if (roleRow.name === 'Reviewer / Faculty') {
      await run('INSERT INTO reviewers (user_id, specialty, faculty_title) VALUES (?, ?, ?)', [inserted.lastID, String(department || 'General Studies'), 'Faculty Reviewer']);
    }
    res.status(201).json({ id: inserted.lastID, full_name: String(full_name).trim(), email: emailClean, role: roleRow.name });
  } catch {
    res.status(500).json({ error: 'Failed to create user.' });
  }
});

// Directory of users for messaging & administration
router.get('/users', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const isStaff = ['Admin', 'Admission Officer', 'Reviewer / Faculty', 'Financial Aid Officer'].includes(req.user!.role);
    if (isStaff) {
      const users = await all(
        `SELECT u.id, u.full_name, u.email, r.name as role, u.phone, u.department, u.avatar_initials, u.status, u.created_at
         FROM users u
         JOIN roles r ON u.role_id = r.id
         ORDER BY r.id, u.full_name`
      );
      res.json(users);
      return;
    }
    // Applicants only see admissions & financial aid staff contacts for messaging
    const contacts = await all(
      `SELECT u.id, u.full_name, u.email, r.name as role, u.department, u.avatar_initials
       FROM users u
       JOIN roles r ON u.role_id = r.id
       WHERE r.name IN ('Admission Officer', 'Financial Aid Officer', 'Admin')
       ORDER BY r.id, u.full_name`
    );
    res.json(contacts);
  } catch {
    res.status(500).json({ error: 'Failed to load users.' });
  }
});

router.patch('/users/:id/status', requireAuth, requireRole('Admin'), async (req, res) => {
  try {
    const targetId = Number(req.params.id);
    const { status } = req.body || {};
    if (!['Active', 'Inactive'].includes(status)) {
      res.status(400).json({ error: 'Invalid status.' });
      return;
    }
    await run('UPDATE users SET status = ? WHERE id = ?', [status, targetId]);
    res.json({ id: targetId, status });
  } catch {
    res.status(500).json({ error: 'Failed to update user status.' });
  }
});

export default router;
