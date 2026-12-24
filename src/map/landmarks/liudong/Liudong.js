import { cityKeys } from './CityKeys.js';
import { shuttleStop } from './ShuttleStop.js';
import { exhibitionWalk } from './ExhibitionWalk.js';
import { guantangLandscape } from './GuantangLandscape.js';
import { measureAsset } from '../../../player/ProceduralAssetUtils.js';
import { liudongKit } from './LiudongKit.js';
import { expoPaving } from './ExpoCourt.js';
import { conventionCenter } from './ConventionCenter.js';
import { cityLibrary } from './CityLibrary.js';

export function buildLiudong(group, lib, water) {
  const kit = liudongKit(group, lib);
  expoPaving(kit);
  guantangLandscape(kit, water);
  conventionCenter(kit);
  cityLibrary(kit);
  exhibitionWalk(kit);
  const piano = cityKeys(kit);
  kit.install();
  shuttleStop(group, lib, false);
  group.userData.budget = measureAsset(group);
  return piano;
}
