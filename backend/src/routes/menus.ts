import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { authenticate, authorize } from '../middleware/auth';
import { logAudit } from '../lib/audit';

const router = Router();
router.use(authenticate);

// Current logged-in user's permitted menus + CRUD/Approve flags
router.get('/my', async (req, res) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user!.id },
      select: { roleId: true, role: { select: { name: true } } },
    });
    if (!user) return res.status(404).json({ error: 'User not found' });

    const allMenus = await prisma.menu.findMany({
      where: { isActive: true },
      orderBy: { sortOrder: 'asc' },
    });

    // SUPER_ADMIN always gets full access
    if (user.role.name === 'SUPER_ADMIN') {
      return res.json(
        allMenus.map((m) => ({
          id: m.id,
          key: m.key,
          label: m.label,
          icon: m.icon,
          sortOrder: m.sortOrder,
          canView: true,
          canCreate: true,
          canUpdate: true,
          canDelete: true,
          canApprove: true,
        }))
      );
    }

    const perms = await prisma.roleMenu.findMany({
      where: { roleId: user.roleId, canView: true },
      include: { menu: true },
    });

    const result = perms
      .filter((p) => p.menu.isActive)
      .sort((a, b) => a.menu.sortOrder - b.menu.sortOrder)
      .map((p) => ({
        id: p.menu.id,
        key: p.menu.key,
        label: p.menu.label,
        icon: p.menu.icon,
        sortOrder: p.menu.sortOrder,
        canView: p.canView,
        canCreate: p.canCreate,
        canUpdate: p.canUpdate,
        canDelete: p.canDelete,
        canApprove: p.canApprove,
      }));

    res.json(result);
  } catch (err) {
    console.error('Get my menus error:', err);
    res.status(500).json({ error: 'Failed to load menus' });
  }
});

// List all menus
router.get('/', authorize('SUPER_ADMIN', 'ADMIN'), async (_req, res) => {
  const menus = await prisma.menu.findMany({ orderBy: { sortOrder: 'asc' } });
  res.json(menus);
});

// Create a new Role
router.post('/roles', authorize('SUPER_ADMIN', 'ADMIN'), async (req, res) => {
  try {
    const schema = z.object({
      name: z.string().trim().min(2).max(50),
      description: z.string().trim().max(200).optional().nullable(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Valid role name is required (min 2 chars)' });
    }

    const normalizedName = parsed.data.name.toUpperCase().replace(/\s+/g, '_');
    const existing = await prisma.role.findUnique({ where: { name: normalizedName } });
    if (existing) {
      return res.status(409).json({ error: `Role "${normalizedName}" already exists` });
    }

    const role = await prisma.role.create({
      data: {
        name: normalizedName,
        description: parsed.data.description ?? null,
      },
    });

    await logAudit({
      userId: req.user!.id,
      action: 'CREATE_ROLE',
      entityType: 'ROLE',
      entityId: role.id,
      details: { name: role.name },
    });

    res.status(201).json(role);
  } catch (err) {
    console.error('Create role error:', err);
    res.status(500).json({ error: 'Failed to create role' });
  }
});

// Delete a custom Role
router.delete('/roles/:id', authorize('SUPER_ADMIN', 'ADMIN'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const role = await prisma.role.findUnique({ where: { id }, include: { _count: { select: { users: true } } } });
    if (!role) return res.status(404).json({ error: 'Role not found' });
    if (['SUPER_ADMIN', 'ADMIN', 'STUDENT'].includes(role.name)) {
      return res.status(400).json({ error: `System role "${role.name}" cannot be deleted` });
    }
    if (role._count.users > 0) {
      return res.status(400).json({ error: `Cannot delete role with ${role._count.users} assigned user(s)` });
    }
    await prisma.role.delete({ where: { id } });
    res.json({ message: 'Role deleted' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete role' });
  }
});

// Full Role x Menu permissions matrix
router.get('/role-matrix', authorize('SUPER_ADMIN', 'ADMIN'), async (_req, res) => {
  try {
    const [roles, menus, roleMenus] = await Promise.all([
      prisma.role.findMany({ orderBy: { id: 'asc' } }),
      prisma.menu.findMany({ where: { isActive: true }, orderBy: { sortOrder: 'asc' } }),
      prisma.roleMenu.findMany(),
    ]);

    res.json({ roles, menus, roleMenus });
  } catch (err) {
    console.error('Get role matrix error:', err);
    res.status(500).json({ error: 'Failed to load role menu matrix' });
  }
});

// Save/update CRUD + Approve permissions for a role
router.put('/role-matrix', authorize('SUPER_ADMIN', 'ADMIN'), async (req, res) => {
  try {
    const schema = z.object({
      roleId: z.number().int().positive(),
      permissions: z.array(
        z.object({
          menuId: z.number().int().positive(),
          canView: z.boolean(),
          canCreate: z.boolean(),
          canUpdate: z.boolean(),
          canDelete: z.boolean(),
          canApprove: z.boolean(),
        })
      ),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid role menu permissions payload' });
    }

    const { roleId, permissions } = parsed.data;

    await prisma.$transaction(async (tx) => {
      for (const p of permissions) {
        await tx.roleMenu.upsert({
          where: { roleId_menuId: { roleId, menuId: p.menuId } },
          update: {
            canView: p.canView,
            canCreate: p.canCreate,
            canUpdate: p.canUpdate,
            canDelete: p.canDelete,
            canApprove: p.canApprove,
          },
          create: {
            roleId,
            menuId: p.menuId,
            canView: p.canView,
            canCreate: p.canCreate,
            canUpdate: p.canUpdate,
            canDelete: p.canDelete,
            canApprove: p.canApprove,
          },
        });
      }
    });

    await logAudit({
      userId: req.user!.id,
      action: 'UPDATE_ROLE_MENU_PERMISSIONS',
      entityType: 'ROLE',
      entityId: roleId,
      details: { count: permissions.length },
    });

    res.json({ message: 'Role menu permissions updated successfully' });
  } catch (err) {
    console.error('Update role matrix error:', err);
    res.status(500).json({ error: 'Failed to update role menu permissions' });
  }
});

// Audit Logs (Who, Where, When, Uploaded/Updated, What)
router.get('/audit-logs', authorize('SUPER_ADMIN', 'ADMIN'), async (req, res) => {
  try {
    const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 100));
    const logs = await prisma.auditLog.findMany({
      include: {
        user: { select: { id: true, name: true, email: true, role: { select: { name: true } } } },
      },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
    res.json(logs);
  } catch (err) {
    console.error('Audit logs error:', err);
    res.status(500).json({ error: 'Failed to load audit logs' });
  }
});

export default router;
