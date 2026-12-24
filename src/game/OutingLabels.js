import { GALLERY_ANCHOR } from '../map/landmarks/diwang-wuxing/BridgePavilions.js';
import { MEETING_PLACES } from './MeetingPlaces.js';
import { NOTES_TARGETS } from './NotesWalk.js';
import { liudongPlace } from '../map/landmarks/liudong/LiudongPlan.js';

// 给小地图、好友和相机使用。保留 CityPulseEngine 原有的热点和经营区判定。
// 半径有交叠的地方（例如公寓门口和树荫）显示最近的，步行时按所在楼层过滤。
const places = Object.values(MEETING_PLACES).map((p) => ({ ...p, radius: 13 }));
function point(area, key, spot, radius) {
  places.push({ name: MEETING_PLACES[area].name, ...NOTES_TARGETS[key], spot, radius });
}
point('port', 'port-boat', '下层亲水步道', 32);
point('star', 'taste', '双扶梯食街', 19);
point('park', 'taichi', '晨练广场', 20);
point('old', 'shadow', '江畔皮影戏台', 14);
point('bay', 'chess', '树下闲聊', 6);
point('food', 'snack', '飞鹅路夜市', 19);
point('food', 'food-boat', '谷埠街拱门', 16);
point('lane', 'local', '东风商场', 18);
point('hill', 'hill-boat', '凌云阁', 9);

const gallery = { name: '人民广场', spot: GALLERY_ANCHOR.name };

export function outingAt(x, z, y) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return null;
  // 跟着跨路天桥的边界和高度走，桥下广场路行车继续显示原来的路名。
  if (
    Math.abs(x - GALLERY_ANCHOR.x) < 16 &&
    z >= -756 &&
    z <= -708.5 &&
    (!Number.isFinite(y) || Math.abs(y - GALLERY_ANCHOR.y) < 2.18)
  )
    return gallery;
  let nearest = null,
    best = Infinity;
  for (const place of places) {
    if (Number.isFinite(y) && Math.abs(y - place.y) > 2.65) continue;
    const d = (place.x - x) ** 2 + (place.z - z) ** 2;
    if (d <= place.radius * place.radius && d < best) {
      nearest = place;
      best = d;
    }
  }
  return nearest;
}

export function outingLabel(x, z, y) {
  const east = liudongPlace(x, z);
  if (east) return '柳东新区 · ' + east;
  const place = outingAt(x, z, y);
  return place ? place.name + ' · ' + place.spot : '';
}
