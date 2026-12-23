// The rooms to propose: the areas somebody set up in Home Assistant, by floor.
import { app } from './store.js';
import { tr } from './i18n.js';
import { OUTSIDE, essentials, kindOf, roomKinds } from './suggestions.js';

const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * Groups of rooms that aren't in Dustbunny yet. Without any areas, the usual rooms of a house.
 * For the minimal chores, only rooms that have some are ticked, and the whole house counts as a room.
 */
export function proposals({ minimal = false } = {}) {
  const { rooms, today } = app.s;
  const ticked = (kind, usual) => (minimal ? essentials(kind, today).length > 0 : usual);
  const areas = Object.values(app.areas ?? {});
  if (!areas.length) {
    const usual = roomKinds().filter((k) => k.id !== 'other' && (minimal || k.id !== 'house'));
    return { fromAreas: false, groups: [{ id: '', name: null, rooms: usual.map((kind) => ({ id: kind.id, areaId: null, name: kind.name, kind, usual: ['kitchen', 'bathroom', 'living', 'bedroom', 'house'].includes(kind.id) && ticked(kind, true) })) }] };
  }
  const free = areas.filter((a) => !rooms.some((r) => r.areaId === a.area_id || same(r.name, a.name)));
  const floors = Object.values(app.floors ?? {}).sort((a, b) => (a.level ?? Infinity) - (b.level ?? Infinity) || 0);
  const groups = [...floors.map((f) => ({ id: f.floor_id, name: f.name })), { id: '', name: floors.length ? tr('Other') : null }].map((group) => ({
    ...group,
    rooms: free.filter((a) => (floors.some((f) => f.floor_id === a.floor_id) ? a.floor_id : '') === group.id).map((a) => {
      const kind = kindOf(a.name, a.icon);
      return { id: a.area_id, areaId: a.area_id, name: a.name.trim().slice(0, 40), kind, usual: ticked(kind, !OUTSIDE.has(kind.id)) };
    }),
  }));
  const house = roomKinds().find((k) => k.id === 'house');
  if (minimal && ![...rooms, ...areas].some((r) => kindOf(r.name).id === 'house')) {
    groups.at(-1).rooms.push({ id: 'house', areaId: null, name: house.name, kind: house, usual: true });
  }
  return { fromAreas: true, groups: groups.filter((group) => group.rooms.length) };
}
