import { arcadeStreetSave } from './arcade/ArcadePlan.js';
import { clubStreetSave } from '../map/billiards/PoolPlan.js';

// 两种公共场馆都在独立楼层。进度读写和重登共用这一规则，实时同桌位置仍取室内坐标。
export function venueStreetSave(state) {
  return arcadeStreetSave(clubStreetSave(state));
}

