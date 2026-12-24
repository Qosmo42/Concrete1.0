import { describe, it, expect } from 'vitest';
import { NAV_GROUPS, groupNavigation, initialsOf, isActivePath } from '../../components/shell/sidebarConfig';
import { NAVIGATION } from '../../constants';

const items = (paths: string[]) => paths.map((p) => ({ name: p, path: p }));

describe('groupNavigation', () => {
  it('groups in the configured order and keeps item order inside a group', () => {
    const g = groupNavigation(items(['#/finance', '#/', '#/reports', '#/hospitals']));
    expect(g.map((x) => x.id)).toEqual(['overview', 'network', 'finance']);
    expect(g[0].items.map((i) => i.path)).toEqual(['#/', '#/reports']);
  });
  it('drops empty groups (permission filtering can hide a whole group)', () => {
    expect(groupNavigation(items(['#/doctors'])).map((x) => x.id)).toEqual(['network']);
  });
  it('never loses an item: unknown paths land in "More"', () => {
    const g = groupNavigation(items(['#/', '#/brand-new-module']));
    expect(g.at(-1)).toMatchObject({ id: 'more', label: 'More' });
    expect(g.flatMap((x) => x.items).length).toBe(2);
  });
  it('every real NAVIGATION entry appears exactly once (no module dropped or duplicated)', () => {
    const visible = NAVIGATION.map((n) => ({ name: n.name, path: n.path }));
    const flat = groupNavigation(visible).flatMap((g) => g.items.map((i) => i.path));
    expect([...flat].sort()).toEqual(visible.map((v) => v.path).sort());
    expect(new Set(flat).size).toBe(flat.length);
  });
  it('no path is claimed by two groups', () => {
    const all = NAV_GROUPS.flatMap((g) => g.paths);
    expect(new Set(all).size).toBe(all.length);
  });
});

describe('helpers', () => {
  it('treats the empty hash as the dashboard', () => {
    expect(isActivePath('', '#/')).toBe(true);
    expect(isActivePath('#/signudoc', '#/signudoc')).toBe(true);
    expect(isActivePath('#/signudoc', '#/')).toBe(false);
  });
  it('builds initials', () => {
    expect(initialsOf('Asha Rao')).toBe('AR');
    expect(initialsOf('Madonna')).toBe('MA');
    expect(initialsOf('  ')).toBe('?');
    expect(initialsOf('Mary Jane Watson')).toBe('MW');
  });
});
