import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const DEFAULT_MENUS = [
  { key: 'dashboard', label: 'Dashboard', icon: 'LayoutDashboard', sortOrder: 1 },
  { key: 'courses', label: 'Courses', icon: 'BookOpen', sortOrder: 2 },
  { key: 'questions', label: 'Question Bank', icon: 'HelpCircle', sortOrder: 3 },
  { key: 'bulk-import', label: 'Bulk Import', icon: 'Upload', sortOrder: 4 },
  { key: 'assessments', label: 'Assessments', icon: 'ClipboardCheck', sortOrder: 5 },
  { key: 'evaluation', label: 'Evaluation', icon: 'CheckSquare', sortOrder: 6 },
  { key: 'students', label: 'Students', icon: 'Users', sortOrder: 7 },
  { key: 'analytics', label: 'Analytics', icon: 'BarChart3', sortOrder: 8 },
  { key: 'settings', label: 'Settings', icon: 'Settings', sortOrder: 9 },
];

type Perm = { canView: boolean; canCreate: boolean; canUpdate: boolean; canDelete: boolean; canApprove: boolean };
const FULL: Perm = { canView: true, canCreate: true, canUpdate: true, canDelete: true, canApprove: true };
const NONE: Perm = { canView: false, canCreate: false, canUpdate: false, canDelete: false, canApprove: false };
const VIEW: Perm = { canView: true, canCreate: false, canUpdate: false, canDelete: false, canApprove: false };
const CRUD: Perm = { canView: true, canCreate: true, canUpdate: true, canDelete: true, canApprove: false };

const ROLE_DEFAULTS: Record<string, Record<string, Perm>> = {
  SUPER_ADMIN: Object.fromEntries(DEFAULT_MENUS.map((m) => [m.key, FULL])),
  ADMIN: Object.fromEntries(DEFAULT_MENUS.map((m) => [m.key, FULL])),
  CONTENT_MANAGER: {
    dashboard: VIEW,
    courses: CRUD,
    questions: CRUD,
    'bulk-import': CRUD,
    assessments: VIEW,
    evaluation: NONE,
    students: NONE,
    analytics: VIEW,
    settings: VIEW,
  },
  ASSESSMENT_MANAGER: {
    dashboard: VIEW,
    courses: VIEW,
    questions: VIEW,
    'bulk-import': NONE,
    assessments: FULL,
    evaluation: VIEW,
    students: VIEW,
    analytics: VIEW,
    settings: VIEW,
  },
  EVALUATOR: {
    dashboard: VIEW,
    courses: VIEW,
    questions: VIEW,
    'bulk-import': NONE,
    assessments: VIEW,
    evaluation: { canView: true, canCreate: true, canUpdate: true, canDelete: false, canApprove: true },
    students: VIEW,
    analytics: VIEW,
    settings: VIEW,
  },
  STUDENT: Object.fromEntries(DEFAULT_MENUS.map((m) => [m.key, NONE])),
};

async function main() {
  console.log('Seeding menus and role_menus...');
  const menuMap = new Map<string, number>();
  for (const m of DEFAULT_MENUS) {
    const saved = await prisma.menu.upsert({
      where: { key: m.key },
      update: { label: m.label, icon: m.icon, sortOrder: m.sortOrder },
      create: m,
    });
    menuMap.set(m.key, saved.id);
  }

  const roles = await prisma.role.findMany();
  for (const role of roles) {
    const perms = ROLE_DEFAULTS[role.name] || {};
    for (const [menuKey, menuId] of menuMap.entries()) {
      const p = perms[menuKey] || NONE;
      await prisma.roleMenu.upsert({
        where: { roleId_menuId: { roleId: role.id, menuId } },
        update: {},
        create: { roleId: role.id, menuId, ...p },
      });
    }
  }
  console.log('Seeded menus and role_menus successfully.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
