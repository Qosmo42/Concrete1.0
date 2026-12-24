// Grouping for the sidebar. Pure data + one pure function (unit-tested).
// Items come from NAVIGATION in constants.tsx; anything not listed here lands in "More",
// so a module can never disappear from the menu because of this file.

export interface NavGroupDef {
  id: string;
  label: string;
  paths: string[];
}

export const NAV_GROUPS: NavGroupDef[] = [
  { id: 'overview', label: 'Overview', paths: ['#/', '#/reports', '#/insights'] },
  { id: 'patients', label: 'Patients & Leads', paths: ['#/patient-leads', '#/leads', '#/automation', '#/pipeline', '#/patients', '#/bridge'] },
  { id: 'network', label: 'Network', paths: ['#/hospitals', '#/doctors'] },
  { id: 'documents', label: 'Documents & Agreements', paths: ['#/consent', '#/vault', '#/agreements', '#/signudoc', '#/quotations'] },
  { id: 'finance', label: 'Finance', paths: ['#/finance', '#/disputes'] },
  { id: 'operations', label: 'Operations', paths: ['#/travel-mgmt', '#/logistics', '#/orders', '#/inventory'] },
  { id: 'communication', label: 'Communication', paths: ['#/communications', '#/whatsapp'] },
  { id: 'admin', label: 'Administration', paths: ['#/users', '#/settings', '#/crm-users'] },
];

export interface NavItemLike {
  name: string;
  path: string;
}

export interface NavGroup<T extends NavItemLike> {
  id: string;
  label: string;
  items: T[];
}

/** Distributes visible items into groups (in the configured order). Empty groups are dropped. */
export const groupNavigation = <T extends NavItemLike>(items: T[]): NavGroup<T>[] => {
  const byPath = new Map(items.map((i) => [i.path, i]));
  const used = new Set<string>();
  const groups: NavGroup<T>[] = NAV_GROUPS.map((g) => {
    const list = g.paths.flatMap((p) => {
      const item = byPath.get(p);
      if (!item || used.has(p)) return [];
      used.add(p);
      return [item];
    });
    return { id: g.id, label: g.label, items: list };
  }).filter((g) => g.items.length > 0);
  const rest = items.filter((i) => !used.has(i.path));
  if (rest.length) groups.push({ id: 'more', label: 'More', items: rest });
  return groups;
};

export const isActivePath = (currentPath: string, itemPath: string): boolean =>
  currentPath === itemPath || ((currentPath === '' || currentPath === '#') && itemPath === '#/');

export const initialsOf = (name: string): string => {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  return (parts.length === 1 ? parts[0].slice(0, 2) : parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
};
