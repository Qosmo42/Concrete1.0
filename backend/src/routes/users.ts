import { Router } from 'express';
import bcrypt from 'bcryptjs';
import multer from 'multer';
import * as XLSX from 'xlsx';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { authenticate, authorize } from '../middleware/auth';
import { logAudit } from '../lib/audit';

const router = Router();
const upload = multer({ storage: multer.memoryStorage() });

router.use(authenticate);

// List all roles
router.get('/roles', authorize('SUPER_ADMIN', 'ADMIN'), async (_req, res) => {
  const roles = await prisma.role.findMany({ orderBy: { id: 'asc' } });
  res.json(roles);
});

// List users with filters & pagination
router.get('/', authorize('SUPER_ADMIN', 'ADMIN', 'ASSESSMENT_MANAGER', 'EVALUATOR'), async (req, res) => {
  try {
    const search = (req.query.search as string) || '';
    const role = (req.query.role as string) || '';
    const isActiveParam = req.query.isActive as string | undefined;
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));

    const where: Record<string, unknown> = { deletedAt: null };
    if (search) {
      where.OR = [
        { name: { contains: search } },
        { email: { contains: search } },
        { rollNumber: { contains: search } },
      ];
    }
    if (role) {
      where.role = { name: role };
    }
    if (isActiveParam === 'true' || isActiveParam === 'false') {
      where.isActive = isActiveParam === 'true';
    }

    const [total, users] = await Promise.all([
      prisma.user.count({ where }),
      prisma.user.findMany({
        where,
        include: {
          role: true,
          enrollments: { include: { course: { select: { id: true, code: true, name: true } } } },
          _count: { select: { attempts: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    res.json({
      data: users.map((u) => ({
        id: u.id,
        name: u.name,
        email: u.email,
        phone: u.phone,
        department: u.department,
        rollNumber: u.rollNumber,
        institutionType: (u as any).institutionType,
        institutionName: (u as any).institutionName,
        studentClass: (u as any).studentClass,
        section: (u as any).section,
        semester: (u as any).semester,
        academicYear: (u as any).academicYear,
        guardianName: (u as any).guardianName,
        guardianPhone: (u as any).guardianPhone,
        dateOfBirth: (u as any).dateOfBirth,
        address: (u as any).address,
        role: u.role.name,
        roleId: u.roleId,
        isActive: u.isActive,
        lastLoginAt: u.lastLoginAt,
        createdAt: u.createdAt,
        enrollments: u.enrollments.map((e) => e.course),
        attemptsCount: u._count.attempts,
      })),
      total,
      page,
      limit,
    });
  } catch (err) {
    console.error('List users error:', err);
    res.status(500).json({ error: 'Failed to list users' });
  }
});

// Create user
router.post('/', authorize('SUPER_ADMIN', 'ADMIN'), async (req, res) => {
  try {
    const schema = z.object({
      name: z.string().min(1),
      email: z.string().email(),
      password: z.string().min(6).default('Student@123'),
      roleName: z.string().min(1),
      phone: z.string().optional().nullable(),
      department: z.string().optional().nullable(),
      rollNumber: z.string().optional().nullable(),
      institutionType: z.string().optional().nullable(),
      institutionName: z.string().optional().nullable(),
      studentClass: z.string().optional().nullable(),
      section: z.string().optional().nullable(),
      semester: z.string().optional().nullable(),
      academicYear: z.string().optional().nullable(),
      guardianName: z.string().optional().nullable(),
      guardianPhone: z.string().optional().nullable(),
      dateOfBirth: z.string().optional().nullable(),
      address: z.string().optional().nullable(),
      courseIds: z.array(z.number()).optional(),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid user data', details: parsed.error.flatten() });
    }

    const existing = await prisma.user.findUnique({ where: { email: parsed.data.email.toLowerCase() } });
    if (existing) {
      return res.status(409).json({ error: 'Email already exists' });
    }

    const role = await prisma.role.findUnique({ where: { name: parsed.data.roleName } });
    if (!role) return res.status(400).json({ error: 'Invalid role' });

    const passwordHash = await bcrypt.hash(parsed.data.password, 10);

    const user = await prisma.user.create({
      data: {
        name: parsed.data.name,
        email: parsed.data.email.toLowerCase(),
        passwordHash,
        roleId: role.id,
        phone: parsed.data.phone ?? null,
        department: parsed.data.department ?? null,
        rollNumber: parsed.data.rollNumber ?? null,
        institutionType: parsed.data.institutionType ?? null,
        institutionName: parsed.data.institutionName ?? null,
        studentClass: parsed.data.studentClass ?? null,
        section: parsed.data.section ?? null,
        semester: parsed.data.semester ?? null,
        academicYear: parsed.data.academicYear ?? null,
        guardianName: parsed.data.guardianName ?? null,
        guardianPhone: parsed.data.guardianPhone ?? null,
        dateOfBirth: parsed.data.dateOfBirth ?? null,
        address: parsed.data.address ?? null,
        createdBy: req.user!.id,
      },
      include: { role: true },
    });

    if (parsed.data.courseIds?.length) {
      for (const courseId of parsed.data.courseIds) {
        await prisma.courseEnrollment.upsert({
          where: { courseId_studentId: { courseId, studentId: user.id } },
          update: { status: 'ACTIVE' },
          create: { courseId, studentId: user.id, createdBy: req.user!.id },
        });
      }
    }

    await logAudit({
      userId: req.user!.id,
      action: 'CREATE_USER',
      entityType: 'USER',
      entityId: user.id,
      details: { email: user.email, role: user.role.name },
    });

    res.status(201).json({
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role.name,
      isActive: user.isActive,
    });
  } catch (err: any) {
    console.error('Create user error:', err);
    if (err?.code === 'P2002') {
      return res.status(409).json({ error: 'A user with this email already exists.' });
    }
    const raw = String(err?.message || '');
    if (raw.includes('Unknown argument')) {
      return res.status(500).json({
        error: 'Database client is outdated. Please restart the backend server with: npx prisma generate && npm run dev',
      });
    }
    res.status(500).json({ error: 'Could not create user. Please check the entered details and try again.' });
  }
});

// Update user
router.put('/:id', authorize('SUPER_ADMIN', 'ADMIN'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const schema = z.object({
      name: z.string().min(1).optional(),
      email: z.string().email().optional(),
      password: z.string().min(6).optional(),
      phone: z.string().optional().nullable(),
      department: z.string().optional().nullable(),
      rollNumber: z.string().optional().nullable(),
      institutionType: z.string().optional().nullable(),
      institutionName: z.string().optional().nullable(),
      studentClass: z.string().optional().nullable(),
      section: z.string().optional().nullable(),
      semester: z.string().optional().nullable(),
      academicYear: z.string().optional().nullable(),
      guardianName: z.string().optional().nullable(),
      guardianPhone: z.string().optional().nullable(),
      dateOfBirth: z.string().optional().nullable(),
      address: z.string().optional().nullable(),
      roleName: z.string().min(1).optional(),
      isActive: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid user update payload' });
    }

    let roleId: number | undefined;
    if (parsed.data.roleName) {
      const role = await prisma.role.findUnique({ where: { name: parsed.data.roleName } });
      if (!role) return res.status(400).json({ error: 'Invalid role' });
      roleId = role.id;
    }

    let passwordHash: string | undefined;
    if (parsed.data.password && parsed.data.password.trim().length > 0) {
      passwordHash = await bcrypt.hash(parsed.data.password.trim(), 10);
    }

    const updated = await prisma.user.update({
      where: { id },
      data: {
        name: parsed.data.name,
        ...(parsed.data.email ? { email: parsed.data.email.toLowerCase() } : {}),
        ...(passwordHash ? { passwordHash } : {}),
        phone: parsed.data.phone,
        department: parsed.data.department,
        rollNumber: parsed.data.rollNumber,
        institutionType: parsed.data.institutionType,
        institutionName: parsed.data.institutionName,
        studentClass: parsed.data.studentClass,
        section: parsed.data.section,
        semester: parsed.data.semester,
        academicYear: parsed.data.academicYear,
        guardianName: parsed.data.guardianName,
        guardianPhone: parsed.data.guardianPhone,
        dateOfBirth: parsed.data.dateOfBirth,
        address: parsed.data.address,
        isActive: parsed.data.isActive,
        ...(roleId ? { roleId } : {}),
        updatedBy: req.user!.id,
      },
      include: { role: true },
    });

    res.json({
      id: updated.id,
      name: updated.name,
      email: updated.email,
      phone: updated.phone,
      department: updated.department,
      rollNumber: updated.rollNumber,
      role: updated.role.name,
      isActive: updated.isActive,
    });
  } catch (err) {
    console.error('Update user error:', err);
    res.status(500).json({ error: 'Failed to update user' });
  }
});

// Soft delete user (sets deletedAt & blocks login via isActive = false)
router.delete('/:id', authorize('SUPER_ADMIN', 'ADMIN'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (id === req.user!.id) {
      return res.status(400).json({ error: 'You cannot delete your own account' });
    }
    await prisma.user.update({
      where: { id },
      data: { deletedAt: new Date(), isActive: false, updatedBy: req.user!.id },
    });
    await logAudit({
      userId: req.user!.id,
      action: 'SOFT_DELETE_USER',
      entityType: 'USER',
      entityId: id,
    });
    res.json({ message: 'User soft deleted and login disabled' });
  } catch (err) {
    console.error('Soft delete user error:', err);
    res.status(500).json({ error: 'Failed to delete user' });
  }
});

// Assign courses to user
router.post('/:id/courses', authorize('SUPER_ADMIN', 'ADMIN'), async (req, res) => {
  try {
    const studentId = Number(req.params.id);
    const schema = z.object({ courseIds: z.array(z.number()) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'courseIds array is required' });

    await prisma.courseEnrollment.deleteMany({ where: { studentId } });
    for (const courseId of parsed.data.courseIds) {
      await prisma.courseEnrollment.create({
        data: { courseId, studentId, createdBy: req.user!.id },
      });
    }

    res.json({ message: 'Course enrollments updated', courseIds: parsed.data.courseIds });
  } catch (err) {
    console.error('Assign courses error:', err);
    res.status(500).json({ error: 'Failed to assign courses' });
  }
});

// View user assessment history
router.get('/:id/assessments', authorize('SUPER_ADMIN', 'ADMIN', 'ASSESSMENT_MANAGER', 'EVALUATOR'), async (req, res) => {
  try {
    const studentId = Number(req.params.id);
    const attempts = await prisma.assessmentAttempt.findMany({
      where: { studentId },
      include: {
        assessment: { include: { course: { select: { id: true, code: true, name: true } } } },
        result: true,
      },
      orderBy: { startedAt: 'desc' },
    });
    res.json(attempts);
  } catch (err) {
    console.error('User assessment history error:', err);
    res.status(500).json({ error: 'Failed to fetch user assessment history' });
  }
});

// Bulk user import (CSV/XLSX)
router.post('/bulk-import', authorize('SUPER_ADMIN', 'ADMIN'), upload.single('file'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'File is required' });

    const wb = XLSX.read(req.file.buffer, { type: 'buffer' });
    const sheet = wb.Sheets[wb.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet);

    const allRoles = await prisma.role.findMany();
    const roleMap = new Map(allRoles.map((r) => [r.name.toUpperCase(), r.id]));

    let imported = 0;
    const errors: { row: number; email?: string; error: string }[] = [];

    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const name = String(r.name || r.Name || '').trim();
      const email = String(r.email || r.Email || '').trim().toLowerCase();
      const roleName = String(r.role || r.Role || 'STUDENT').trim().toUpperCase();
      const password = String(r.password || r.Password || 'Student@123').trim();
      const department = r.department || r.Department ? String(r.department || r.Department).trim() : null;
      const rollNumber = r.rollNumber || r.RollNumber ? String(r.rollNumber || r.RollNumber).trim() : null;

      if (!name || !email) {
        errors.push({ row: i + 2, email, error: 'Name and Email are required' });
        continue;
      }

      const roleId = roleMap.get(roleName);
      if (!roleId) {
        errors.push({ row: i + 2, email, error: `Unknown role: ${roleName}` });
        continue;
      }

      const existing = await prisma.user.findUnique({ where: { email } });
      if (existing) {
        errors.push({ row: i + 2, email, error: 'Email already exists' });
        continue;
      }

      const passwordHash = await bcrypt.hash(password, 10);
      await prisma.user.create({
        data: {
          name,
          email,
          passwordHash,
          roleId,
          department,
          rollNumber,
          createdBy: req.user!.id,
        },
      });
      imported++;
    }

    res.json({ totalRows: rows.length, imported, errors });
  } catch (err) {
    console.error('Bulk user import error:', err);
    res.status(500).json({ error: 'Failed to import users' });
  }
});

export default router;
