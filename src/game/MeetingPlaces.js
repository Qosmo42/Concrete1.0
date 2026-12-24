import { DISTRICT_NAMES } from './CityNotes.js';
import { NOTES_TARGETS } from './NotesWalk.js';
import { LD_KEYS } from '../map/landmarks/liudong/LiudongPlan.js';

// 约在公开地点。邀请里只传地点代码，坐标由客户端和服务端共用；不把好友的位置另发一遍。
const { song, concert, lotus, tower } = NOTES_TARGETS;
function place(name, spot, x, y, z, idea) {
  return Object.freeze({ name, spot, x, y, z, idea });
}
export const MEETING_PLACES = Object.freeze({
  port: place(DISTRICT_NAMES.port, '江堤花树下', -482, 7.6, 448.7, '沿江堤散步，天黑后去看水边的灯。'),
  star: place(DISTRICT_NAMES.star, '红星广场', concert.x, concert.y, concert.z, '听一首街头弹唱，再逛一路小摊。'),
  park: place(DISTRICT_NAMES.park, '荷塘石桥', lotus.x, lotus.y, lotus.z, '绕着荷塘散步，早上去看晨练。'),
  old: place(DISTRICT_NAMES.old, '龙城阁前', tower.x, tower.y, tower.z, '看江景，等灯笼亮起去看一出皮影戏。'),
  bay: place(DISTRICT_NAMES.bay, '一楼门前', -57.1, -2.2, 365.08, '在树下聊天，或者邀请好友来家里坐坐。'),
  food: place(DISTRICT_NAMES.food, '街头小舞台', song.x, song.y, song.z, '听完歌，去隔壁摊位挑一份夜宵。'),
  lane: place(DISTRICT_NAMES.lane, '骑楼长廊', -439, 1.28, 1134, '从老店门口出发，沿着骑楼找纸船。'),
  hill: place(DISTRICT_NAMES.hill, '山顶观景台', -283, 178.6, 1427.4, '到双心框看日落，给今天留一张明信片。'),
  east: place(DISTRICT_NAMES.east, '声光广场', LD_KEYS.x, LD_KEYS.y, LD_KEYS.z, '同时站在不同的白键上，合奏一曲。'),
});

export function meetingPlace(key) {
  return typeof key === 'string' && Object.prototype.hasOwnProperty.call(MEETING_PLACES, key)
    ? MEETING_PLACES[key]
    : null;
}

export function meetDestination(place, id) {
  const dest = meetingPlace(place);
  if (!dest || !id) return null;
  const { name, spot, x, y, z } = dest;
  return { name: name + ' · ' + spot, meet: id, x, y, z };
}

export function togetherHere(place, p, q) {
  const site = meetingPlace(place);
  if (!site || !p || !q || p.ind || q.ind) return false;
  return isHere(p, site) && isHere(q, site) && (p.x - q.x) ** 2 + (p.z - q.z) ** 2 <= 36 && Math.abs(p.y - q.y) < 2.3;
}

function isHere(p, site) {
  return Math.abs(p.y - site.y) <= 2.2 && (p.x - site.x) ** 2 + (p.z - site.z) ** 2 <= 25;
}
