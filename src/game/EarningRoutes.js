import { ARCADE } from './arcade/ArcadePlan.js';
import { inLiudong, PORT_LANDING } from '../map/landmarks/liudong/LiudongPlan.js';
import { NOTES_TARGETS } from './NotesWalk.js';
import { PIER_CFG } from './river-rush/RiverRushConfig.js';
import { STALL_VEHICLE_BASE_RATES } from './EconomyCatalog.js';

export const EARNING_SITES = {
  fishing: { name: '江边野钓', feature: 'fishing' },
  speed_trap: { name: '沿江测速', feature: 'speed_traps' },
  water_race: { name: '柳江冲冲冲', feature: 'river_rush' },
  minigame: { name: ARCADE.name, feature: 'street_games' },
  drone_photo: { name: '明信片摄影' },
  stall: { name: '流动摆摊', feature: 'stall' },
};

export function earningRoute(category, ctx, backup) {
  const entry = EARNING_SITES[category];
  if (!entry) return null;
  const { player, fishing, progressStore: store, speedTraps, opsManager } = ctx;
  if (entry.feature && opsManager?.isFeatureEnabled(entry.feature) === false) {
    return { locked: true, caption: '维护中', name: entry.name };
  }
  const pos = player.position;
  const home = inLiudong(pos.x, pos.z) ? PORT_LANDING : pos;
  const distance = (p) => Math.hypot(p.x - home.x, p.z - home.z);
  const walk = (p, name = entry.name) =>
    p && Number.isFinite(p.x) && Number.isFinite(p.z) ? { target: { x: p.x, y: p.y, z: p.z, name }, name } : null;
  switch (category) {
    case 'fishing': {
      const spot = fishing
        ?.getSpots?.()
        .filter((p) => p.free)
        .sort((a, b) => distance(a) - distance(b))[0];
      return spot ? walk(spot, spot.shortName || spot.name) : null;
    }
    case 'speed_trap': {
      const p = speedTraps?.getNearestSite?.(home)?.site;
      return walk(p, p?.name);
    }
    case 'water_race':
      return walk({ x: PIER_CFG.x, y: PIER_CFG.topY, z: PIER_CFG.zStart }, '风情港 · 水上冲关入口');
    case 'minigame':
      return walk(ARCADE.street);
    case 'drone_photo':
      if (store.getProfile().scenicStamps.shots.length < 3) {
        return walk(NOTES_TARGETS.postcard, '马鞍山 · 双心框旁拍摄新机位');
      }
      return walk(backup, backup?.name);
    case 'stall': {
      const vehicle = Object.keys(STALL_VEHICLE_BASE_RATES).find((id) => store.getVehicleAccess(id).available);
      return { vehicle: vehicle || 'nightvan', name: vehicle ? '使用摆摊车' : '查看摆摊车' };
    }
    default:
      return null;
  }
}
