import { onDuty } from '../../game/CityRhythm.js';
import { NOTE_LABELS } from '../../game/NotesTitles.js';
import { NOTES_TARGETS } from '../../game/NotesWalk.js';
import { DISTRICTS, pageKeys } from '../../game/CityNotes.js';
import { LETTERS } from './Letters.js';

// 纸船全天可寻。街坊、演奏、晨练和摊主按柳州游戏时钟出现。距离只用于排序，不误报跨区里程。
export const HINTS = {
  breeze: ['沿上层江堤走 27 米，别急着下楼。'],
  hello: ['找江边的街坊打个招呼。', 6, 2],
  taste: ['在两道扶梯中间，和一位摊主聊聊。', 6, 2],
  concert: ['红星旁有位弹吉他的阿越，找他听首歌。', 18.5, 22, true],
  lotus: ['到荷池中央的石桥上，沿桥走 12 米。'],
  taichi: ['在北边晨练场和大家一起练一遍。', 6, 9, true],
  tower: ['从西面石阶上去，沿高台走向龙城阁。'],
  shadow: ['在灯影戏社的白幕旁找阿桂师傅。', 18.5, 2, true],
  ride: ['在院子南边面向公寓召唤九号，再向西骑 18 米。'],
  chess: ['老罗和黄伯常在树下聊天，去问问今天的鱼情。', 7, 19.5, true],
  snack: ['从大拱门往东，去飞鹅路边的摊车点小吃。', 6, 2],
  song: ['找挂着灯串的小舞台，听阿宽唱歌。', 18.5, 22, true],
  arcade: ['沿光明路西侧、东风商场外的骑楼步行 30 米。'],
  local: ['走进东风商场的小街，和街坊打招呼。', 9, 21.5],
  scope: ['乘北门电梯上山，在望远镜里对准一个地标。'],
  postcard: ['登上山顶，在双心框旁拍照并保存。'],
  expo: ['穿过两道台地，去会展中心正门的屋檐下。'],
  octave: ['从西向东踩一遍广场上的八个白键。'],
};

const pad = (n) => String(n).padStart(2, '0');
const clock = (hour) => pad(Math.floor(hour)) + ':' + pad(Math.round((hour % 1) * 60));

export function readWalkGuide(place, hour, wet, owned) {
  return pageKeys(place).map((id) => {
    const def = HINTS[id];
    const [hint, start, end, dry] = def || [LETTERS[place].clue];
    const scheduled = start !== undefined,
      closed = scheduled && !onDuty({ start, end }, hour);
    const rainy = dry && wet,
      ready = !(closed || rainy);
    const done = owned.has(id);
    const when = scheduled ? clock(start) + '–' + clock(end) : '全天';
    const warning = closed ? '未到时间' : rainy ? '等雨停' : '';
    return {
      id,
      letter: !def,
      title: def ? NOTE_LABELS[id] : done ? LETTERS[place].title : '寻找纸船',
      hint,
      when,
      warning,
      ready,
      done,
      dry: !!dry,
    };
  });
}

export function destination(place, id) {
  if (!DISTRICTS.includes(place) || !pageKeys(place).includes(id)) return null;
  const { x, y, z } = NOTES_TARGETS[id];
  return { x, y, z, name: LETTERS[place].name + ' · ' + (NOTE_LABELS[id] || '找纸船'), note: id };
}

export function recommendPage(pos, hour, wet, owned) {
  let best = Infinity,
    place = DISTRICTS[0];
  for (const area of DISTRICTS) {
    for (const item of readWalkGuide(area, hour, wet, owned)) {
      const p = NOTES_TARGETS[item.id];
      const distance = Math.hypot(pos.x - p.x, pos.z - p.z);
      const score = distance + (item.ready ? 0 : 435) + (item.done ? 10000 : 0) + (item.letter ? 41 : 0);
      if (score < best) {
        best = score;
        place = area;
      }
    }
  }
  return place;
}
