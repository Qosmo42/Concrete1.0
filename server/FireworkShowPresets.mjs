/**
 * 《网上柳州 · 城主烟花导演台》数据驱动剧本契约、内置模板与参数校验器
 *
 * 所有演出参数完全数据驱动，后台可任意增删改剧本、定时排期与实时点放，零代码发版。
 */

export const VALID_SHELL_TYPES = Object.freeze([
  'chrysanthemum',
  'willow',
  'dahlia_strobe',
  'heart',
  'fan_sweep',
  'crossette',
  'ring',
  'spiral',
]);

export const VALID_MUSIC_MOODS = Object.freeze([
  'off',
  'ambient',
  'festive',
  'carnival',
  'emotional',
  'epic',
]);

export const VALID_SKY_ICONS = Object.freeze([
  'none',
  'star_ring',
  'luosifen_bowl',
  'bauhinia',
  'double_heart',
]);

export const DEFAULT_FIREWORK_ANCHORS = Object.freeze([
  Object.freeze({ id: 'fengqing_river', name: '风情港江心主阵地', x: -420, y: -4.4, z: 650, enabled: true }),
  Object.freeze({ id: 'wenhui_bay', name: '文惠桥柳江湾阵地', x: -90, y: -4.4, z: 640, enabled: true }),
  Object.freeze({ id: 'yaobu_bend', name: '窑埠江湾远景阵地', x: 760, y: -4.4, z: 150, enabled: true }),
  Object.freeze({ id: 'dongmen_river', name: '东门城楼江面阵地', x: 48, y: -4.4, z: 340, enabled: false }),
  Object.freeze({ id: 'baisha_bend', name: '白沙大桥远景阵地', x: -920, y: -4.4, z: -160, enabled: false }),
]);

export const DEFAULT_WORD_CENTER = Object.freeze({
  x: -255,
  y: 142,
  z: 645,
  widthM: 96,
});

export const TONIGHT_2100_MS = Date.parse('2026-12-06T21:00:00+08:00');

export const DEFAULT_FIREWORK_RUNTIME = Object.freeze({
  activeShowId: 'show_milestone_1000',
  mode: 'scheduled', // 'scheduled' | 'force_play' | 'paused' | 'force_off'
  playbackStartMs: 0,
  playbackOffsetSec: 0,
  pausedAtSec: 0,
  updatedAt: 0,
  updatedBy: 'system',
});

export const STARTER_FIREWORK_SHOWS = Object.freeze([
  Object.freeze({
    id: 'show_milestone_1000',
    name: '千人龙城夜 · 开服破千烟花盛典',
    subtitle: '庆祝《网上柳州》注册市民突破 1,000 人 · 百里柳江四幕视听大秀',
    enabled: true,
    scheduleMode: 'once',
    startAt: TONIGHT_2100_MS,
    dailyTime: '21:00',
    weekdays: [],
    isActiveSlot: true,
    script: {
      countdownSec: 10,
      preshowLeadMin: 15,
      autoNight: true,
      autoOtherworld: true,
      showBarges: true,
      bridgeWaterfall: true,
      bpm: 120,
      intensity: 1.35,
      scale: 1.32,
      heightMin: 92,
      heightMax: 192,
      soundEnabled: true,
      anchors: DEFAULT_FIREWORK_ANCHORS.map((a) => ({ ...a })),
      wordCenter: { ...DEFAULT_WORD_CENTER },
      giftPromo: {
        enabled: true,
        buttonLabel: '领千人庆典礼',
        claimedLabel: '已领 · 龙城千人见证官',
      },
      acts: [
        {
          id: 'act_1',
          title: '第一幕 · 紫荆满城',
          subtitle: '洋紫荆粉与翡翠柳江三阵交错 · 文惠桥熔金瀑布初绽',
          durationSec: 120,
          palette: ['#ff3698', '#2e8cff', '#00f59b', '#ffe48f', '#ff2255', '#22e8ff'],
          shellTypes: ['chrysanthemum', 'fan_sweep', 'ring', 'crossette', 'dahlia_strobe'],
          density: 1.15,
          waterfall: true,
          waterfallDelaySec: 26,
          triggerOtherworld: false,
          musicMood: 'festive',
          skyCues: [],
        },
        {
          id: 'act_2',
          title: '第二幕 · 千人共创狂欢',
          subtitle: '变色牡丹、漫天双心与子母连环爆交织百里柳江夜空',
          durationSec: 150,
          palette: ['#ffe48f', '#ff3698', '#2e8cff', '#00f59b', '#ff2255', '#d0ff2e'],
          shellTypes: ['chrysanthemum', 'willow', 'heart', 'fan_sweep', 'spiral', 'crossette', 'dahlia_strobe'],
          density: 1.4,
          waterfall: false,
          waterfallDelaySec: 0,
          triggerOtherworld: false,
          musicMood: 'carnival',
          skyCues: [],
        },
        {
          id: 'act_3',
          title: '第三幕 · 龙城高空字阵',
          subtitle: '南北两岸正向清晰 · 柳州专属点阵烟花与螺蛳粉图腾连发',
          durationSec: 120,
          palette: ['#ffe48f', '#ff3698', '#d0ff2e', '#00f59b', '#22e8ff'],
          shellTypes: ['chrysanthemum', 'ring', 'heart', 'crossette'],
          density: 0.95,
          waterfall: false,
          waterfallDelaySec: 0,
          triggerOtherworld: false,
          musicMood: 'emotional',
          skyCues: [
            { atSec: 5, text: '1000+', icon: 'star_ring', holdSec: 13, color: '#ccf73a', accentColor: '#ffd86b', scale: 1.12 },
            { atSec: 24, text: '嗦粉!', icon: 'luosifen_bowl', holdSec: 14, color: '#ffd86b', accentColor: '#ff5e6c', scale: 1.1 },
            { atSec: 44, text: '柳州', icon: 'bauhinia', holdSec: 14, color: '#ff8ec4', accentColor: '#52e5c2', scale: 1.14 },
            { atSec: 64, text: '谢谢你', icon: 'double_heart', holdSec: 14, color: '#ff8ec4', accentColor: '#ffd86b', scale: 1.1 },
            { atSec: 84, text: '今晚不睡', icon: 'star_ring', holdSec: 13, color: '#7fe6ff', accentColor: '#ccf73a', scale: 1.06 },
            { atSec: 102, text: '网上柳州', icon: 'bauhinia', holdSec: 15, color: '#ccf73a', accentColor: '#ff8ec4', scale: 1.16 },
          ],
        },
        {
          id: 'act_4',
          title: '终幕 · 里世界降临 × 巨鲸跃火海',
          subtitle: '极光苍穹 · 600 盏天灯 · 120 米星海灵体巨鲸穿过漫天金色烟花雨',
          durationSec: 210,
          palette: ['#ffd86b', '#ffe58f', '#ff8ec4', '#7fe6ff', '#ccf73a'],
          shellTypes: ['willow', 'chrysanthemum', 'fan_sweep', 'crossette', 'spiral'],
          density: 1.6,
          waterfall: true,
          waterfallDelaySec: 8,
          triggerOtherworld: true,
          musicMood: 'epic',
          skyCues: [
            { atSec: 156, text: '1000+', icon: 'star_ring', holdSec: 16, color: '#ffd86b', accentColor: '#ccf73a', scale: 1.18 },
            { atSec: 178, text: '网上柳州', icon: 'double_heart', holdSec: 24, color: '#ccf73a', accentColor: '#ff8ec4', scale: 1.24 },
          ],
        },
      ],
    },
  }),
  Object.freeze({
    id: 'show_romantic_night',
    name: '紫荆浪漫夜 · 爱心表白专场',
    subtitle: '粉金星雨、洋紫荆与双爱心字阵 · 随时改字用于表白/纪念日包场',
    enabled: true,
    scheduleMode: 'manual',
    startAt: 0,
    dailyTime: '20:30',
    weekdays: [5, 6],
    isActiveSlot: false,
    script: {
      countdownSec: 10,
      preshowLeadMin: 10,
      autoNight: true,
      autoOtherworld: true,
      showBarges: true,
      bridgeWaterfall: true,
      bpm: 104,
      intensity: 0.95,
      scale: 1.05,
      heightMin: 70,
      heightMax: 138,
      soundEnabled: true,
      anchors: DEFAULT_FIREWORK_ANCHORS.map((a) => ({ ...a })),
      wordCenter: { ...DEFAULT_WORD_CENTER },
      giftPromo: {
        enabled: false,
        buttonLabel: '领取纪念礼',
        claimedLabel: '已领取',
      },
      acts: [
        {
          id: 'rom_1',
          title: '第一幕 · 粉雪紫荆雨',
          subtitle: '漫天洋紫荆粉与香槟金星雨洒满柳江夜空',
          durationSec: 100,
          palette: ['#ff8ec4', '#ffb7d9', '#ffd86b', '#fff0c2', '#c8a2ff'],
          shellTypes: ['willow', 'chrysanthemum', 'ring'],
          density: 0.9,
          waterfall: true,
          waterfallDelaySec: 20,
          triggerOtherworld: false,
          musicMood: 'emotional',
          skyCues: [
            { atSec: 45, text: '520', icon: 'double_heart', holdSec: 16, color: '#ff8ec4', accentColor: '#ffd86b', scale: 1.15 },
          ],
        },
        {
          id: 'rom_2',
          title: '第二幕 · 柳江告白时刻',
          subtitle: '马鞍山爱心框绝佳打卡机位',
          durationSec: 120,
          palette: ['#ff8ec4', '#ffd86b', '#ff5e6c', '#ffe4ec'],
          shellTypes: ['chrysanthemum', 'spiral', 'crossette'],
          density: 1.05,
          waterfall: false,
          waterfallDelaySec: 0,
          triggerOtherworld: false,
          musicMood: 'emotional',
          skyCues: [
            { atSec: 15, text: '遇见你', icon: 'bauhinia', holdSec: 16, color: '#ff8ec4', accentColor: '#ffd86b', scale: 1.12 },
            { atSec: 55, text: '我爱你', icon: 'double_heart', holdSec: 18, color: '#ff5e6c', accentColor: '#ffd86b', scale: 1.18 },
            { atSec: 92, text: '柳江见证', icon: 'star_ring', holdSec: 18, color: '#ffd86b', accentColor: '#ff8ec4', scale: 1.1 },
          ],
        },
        {
          id: 'rom_3',
          title: '终幕 · 极光与漫天天灯',
          subtitle: '600 盏祈福天灯与巨鲸共舞',
          durationSec: 140,
          palette: ['#ffd86b', '#ff8ec4', '#7fe6ff', '#fff0c2'],
          shellTypes: ['willow', 'fan_sweep', 'chrysanthemum'],
          density: 1.35,
          waterfall: true,
          waterfallDelaySec: 5,
          triggerOtherworld: true,
          musicMood: 'epic',
          skyCues: [
            { atSec: 95, text: '永远热恋', icon: 'double_heart', holdSec: 24, color: '#ff8ec4', accentColor: '#ffd86b', scale: 1.18 },
          ],
        },
      ],
    },
  }),
  Object.freeze({
    id: 'show_festival_gala',
    name: '龙城赤金盛典 · 节庆/跨年通用版',
    subtitle: '赤金中国红、双瀑布齐射与高燃跨年字阵 · 节日一键启用',
    enabled: true,
    scheduleMode: 'manual',
    startAt: 0,
    dailyTime: '20:00',
    weekdays: [6],
    isActiveSlot: false,
    script: {
      countdownSec: 10,
      preshowLeadMin: 15,
      autoNight: true,
      autoOtherworld: true,
      showBarges: true,
      bridgeWaterfall: true,
      bpm: 128,
      intensity: 1.2,
      scale: 1.1,
      heightMin: 74,
      heightMax: 152,
      soundEnabled: true,
      anchors: DEFAULT_FIREWORK_ANCHORS.map((a) => ({ ...a, enabled: a.id !== 'baisha_bend' })),
      wordCenter: { ...DEFAULT_WORD_CENTER },
      giftPromo: {
        enabled: false,
        buttonLabel: '领取节日福袋',
        claimedLabel: '已领取福袋',
      },
      acts: [
        {
          id: 'fest_1',
          title: '第一幕 · 龙城红火开场',
          subtitle: '赤金礼炮四阵齐发 · 恭贺佳节',
          durationSec: 140,
          palette: ['#ff4d5a', '#ffd86b', '#ff9f1c', '#fff0b8', '#ccf73a'],
          shellTypes: ['chrysanthemum', 'fan_sweep', 'crossette'],
          density: 1.25,
          waterfall: true,
          waterfallDelaySec: 25,
          triggerOtherworld: false,
          musicMood: 'festive',
          skyCues: [
            { atSec: 50, text: '桂B大吉', icon: 'star_ring', holdSec: 16, color: '#ffd86b', accentColor: '#ff4d5a', scale: 1.16 },
          ],
        },
        {
          id: 'fest_2',
          title: '第二幕 · 万家灯火贺岁字阵',
          subtitle: '柳江夜空点亮新年祝福',
          durationSec: 150,
          palette: ['#ffd86b', '#ff4d5a', '#ff8ec4', '#52e5c2'],
          shellTypes: ['willow', 'ring', 'spiral', 'chrysanthemum'],
          density: 1.1,
          waterfall: false,
          waterfallDelaySec: 0,
          triggerOtherworld: false,
          musicMood: 'carnival',
          skyCues: [
            { atSec: 18, text: '新年快乐', icon: 'star_ring', holdSec: 18, color: '#ff4d5a', accentColor: '#ffd86b', scale: 1.16 },
            { atSec: 65, text: '嗦粉自由', icon: 'luosifen_bowl', holdSec: 18, color: '#ffd86b', accentColor: '#ff5e6c', scale: 1.12 },
            { atSec: 110, text: '万事胜意', icon: 'bauhinia', holdSec: 18, color: '#ffd86b', accentColor: '#ff8ec4', scale: 1.14 },
          ],
        },
        {
          id: 'fest_3',
          title: '终幕 · 满江黄金雨 × 灵鲸贺岁',
          subtitle: '金色柳垂瀑布铺满百里柳江',
          durationSec: 190,
          palette: ['#ffd86b', '#ffe58f', '#ff4d5a', '#ff9f1c', '#ccf73a'],
          shellTypes: ['willow', 'chrysanthemum', 'fan_sweep', 'crossette'],
          density: 1.7,
          waterfall: true,
          waterfallDelaySec: 5,
          triggerOtherworld: true,
          musicMood: 'epic',
          skyCues: [
            { atSec: 140, text: '网上柳州', icon: 'star_ring', holdSec: 26, color: '#ffd86b', accentColor: '#ff4d5a', scale: 1.24 },
          ],
        },
      ],
    },
  }),
]);

function clampNum(val, min, max, fallback) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function cleanStr(val, maxLen = 64, fallback = '') {
  if (typeof val !== 'string') return fallback;
  const s = val.replace(/[\u0000-\u001f\u007f]/g, '').trim();
  return s ? s.slice(0, maxLen) : fallback;
}

function cleanHex(val, fallback = '#ffd86b') {
  if (typeof val !== 'string') return fallback;
  const s = val.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(s)) return s.toLowerCase();
  if (/^#[0-9a-fA-F]{3}$/.test(s)) {
    return `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`.toLowerCase();
  }
  return fallback;
}

export function sanitizeFireworkScript(raw, fallbackScript = STARTER_FIREWORK_SHOWS[0].script) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const fb = fallbackScript && typeof fallbackScript === 'object' ? fallbackScript : STARTER_FIREWORK_SHOWS[0].script;

  const rawAnchors = Array.isArray(src.anchors) && src.anchors.length > 0 ? src.anchors : fb.anchors;
  const anchors = [];
  const seenIds = new Set();
  for (let i = 0; i < Math.min(rawAnchors.length, 10); i++) {
    const a = rawAnchors[i];
    if (!a || typeof a !== 'object') continue;
    let id = cleanStr(a.id, 32, `anchor_${i + 1}`).replace(/[^a-zA-Z0-9_-]/g, '_');
    if (!id) id = `anchor_${i + 1}`;
    if (seenIds.has(id)) id = `${id}_${i + 1}`;
    seenIds.add(id);
    anchors.push({
      id,
      name: cleanStr(a.name, 32, `发射阵地 ${i + 1}`),
      x: Math.round(clampNum(a.x, -3000, 4200, -440) * 10) / 10,
      y: Math.round(clampNum(a.y, -6, 220, -4.4) * 10) / 10,
      z: Math.round(clampNum(a.z, -2400, 2400, 560) * 10) / 10,
      enabled: a.enabled !== false,
    });
  }
  if (!anchors.length) {
    anchors.push(...DEFAULT_FIREWORK_ANCHORS.map((a) => ({ ...a })));
  }

  const rawWc = src.wordCenter && typeof src.wordCenter === 'object' ? src.wordCenter : fb.wordCenter || DEFAULT_WORD_CENTER;
  const wordCenter = {
    x: Math.round(clampNum(rawWc.x, -3000, 4200, DEFAULT_WORD_CENTER.x) * 10) / 10,
    y: Math.round(clampNum(rawWc.y, 60, 300, DEFAULT_WORD_CENTER.y) * 10) / 10,
    z: Math.round(clampNum(rawWc.z, -2400, 2400, DEFAULT_WORD_CENTER.z) * 10) / 10,
    widthM: Math.round(clampNum(rawWc.widthM, 36, 180, DEFAULT_WORD_CENTER.widthM)),
  };

  const rawGift = src.giftPromo && typeof src.giftPromo === 'object' ? src.giftPromo : fb.giftPromo || {};
  const giftPromo = {
    enabled: Boolean(rawGift.enabled),
    buttonLabel: cleanStr(rawGift.buttonLabel, 24, '领取千人庆典礼'),
    claimedLabel: cleanStr(rawGift.claimedLabel, 28, '已领 · 龙城千人见证官'),
  };

  const rawActs = Array.isArray(src.acts) && src.acts.length > 0 ? src.acts : fb.acts;
  const acts = [];
  for (let i = 0; i < Math.min(rawActs.length, 12); i++) {
    const a = rawActs[i];
    if (!a || typeof a !== 'object') continue;
    const durationSec = Math.round(clampNum(a.durationSec, 15, 1200, 120));
    const palette = Array.isArray(a.palette) && a.palette.length > 0
      ? a.palette.slice(0, 8).map((c) => cleanHex(c, '#ffd86b'))
      : ['#ff8ec4', '#ffd86b', '#ccf73a', '#52e5c2'];
    const shellTypes = Array.isArray(a.shellTypes) && a.shellTypes.length > 0
      ? a.shellTypes.filter((s) => VALID_SHELL_TYPES.includes(s)).slice(0, 6)
      : ['chrysanthemum', 'willow'];
    if (!shellTypes.length) shellTypes.push('chrysanthemum');

    const musicMood = VALID_MUSIC_MOODS.includes(a.musicMood) ? a.musicMood : 'festive';
    const rawCues = Array.isArray(a.skyCues) ? a.skyCues : [];
    const skyCues = [];
    for (let j = 0; j < Math.min(rawCues.length, 24); j++) {
      const c = rawCues[j];
      if (!c || typeof c !== 'object') continue;
      const text = cleanStr(c.text, 14, '');
      const icon = VALID_SKY_ICONS.includes(c.icon) ? c.icon : 'none';
      if (!text && icon === 'none') continue;
      skyCues.push({
        atSec: Math.round(clampNum(c.atSec, 0, Math.max(0, durationSec - 2), 5)),
        text,
        icon,
        holdSec: Math.round(clampNum(c.holdSec, 4, 45, 14)),
        color: cleanHex(c.color, '#ffd86b'),
        accentColor: cleanHex(c.accentColor, '#ff8ec4'),
        scale: Math.round(clampNum(c.scale, 0.5, 2.0, 1.1) * 100) / 100,
      });
    }
    skyCues.sort((x, y) => x.atSec - y.atSec);

    acts.push({
      id: cleanStr(a.id, 32, `act_${i + 1}`).replace(/[^a-zA-Z0-9_-]/g, '_') || `act_${i + 1}`,
      title: cleanStr(a.title, 48, `第 ${i + 1} 幕`),
      subtitle: cleanStr(a.subtitle, 80, ''),
      durationSec,
      palette,
      shellTypes,
      density: Math.round(clampNum(a.density, 0.25, 2.5, 1.0) * 100) / 100,
      waterfall: Boolean(a.waterfall),
      waterfallDelaySec: Math.round(clampNum(a.waterfallDelaySec, 0, Math.max(0, durationSec - 5), 0)),
      triggerOtherworld: Boolean(a.triggerOtherworld),
      musicMood,
      skyCues,
    });
  }
  if (!acts.length) {
    acts.push(...STARTER_FIREWORK_SHOWS[0].script.acts.map((a) => ({ ...a })));
  }

  const heightMin = Math.round(clampNum(src.heightMin, 45, 220, fb.heightMin ?? 122));
  const heightMax = Math.round(clampNum(src.heightMax, Math.max(heightMin + 20, 75), 320, fb.heightMax ?? 235));

  return {
    countdownSec: Math.round(clampNum(src.countdownSec, 0, 30, fb.countdownSec ?? 10)),
    preshowLeadMin: Math.round(clampNum(src.preshowLeadMin, 0, 120, fb.preshowLeadMin ?? 15)),
    autoNight: src.autoNight !== undefined ? Boolean(src.autoNight) : Boolean(fb.autoNight ?? true),
    autoOtherworld: src.autoOtherworld !== undefined ? Boolean(src.autoOtherworld) : Boolean(fb.autoOtherworld ?? true),
    showBarges: src.showBarges !== undefined ? Boolean(src.showBarges) : Boolean(fb.showBarges ?? true),
    bridgeWaterfall: src.bridgeWaterfall !== undefined ? Boolean(src.bridgeWaterfall) : Boolean(fb.bridgeWaterfall ?? true),
    bpm: Math.round(clampNum(src.bpm, 70, 160, fb.bpm ?? 120)),
    intensity: Math.round(clampNum(src.intensity, 0.35, 2.2, fb.intensity ?? 1.0) * 100) / 100,
    scale: Math.round(clampNum(src.scale, 0.55, 1.8, fb.scale ?? 1.0) * 100) / 100,
    heightMin,
    heightMax,
    soundEnabled: src.soundEnabled !== undefined ? Boolean(src.soundEnabled) : Boolean(fb.soundEnabled ?? true),
    anchors,
    wordCenter,
    giftPromo,
    acts,
  };
}

export function computeScriptDurationSec(script) {
  if (!script || !Array.isArray(script.acts) || !script.acts.length) return 600;
  let sum = 0;
  for (let i = 0; i < script.acts.length; i++) {
    sum += Math.max(15, Math.round(Number(script.acts[i]?.durationSec) || 60));
  }
  return Math.max(30, Math.min(7200, sum));
}

export function sanitizeDailyTime(raw, fallback = '21:00') {
  if (typeof raw !== 'string') return fallback;
  const m = /^(\d{1,2}):(\d{2})$/.exec(raw.trim());
  if (!m) return fallback;
  const hh = Math.max(0, Math.min(23, Number(m[1])));
  const mm = Math.max(0, Math.min(59, Number(m[2])));
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function sanitizeWeekdays(raw) {
  if (!Array.isArray(raw)) return [];
  const out = new Set();
  for (const v of raw) {
    const n = Math.floor(Number(v));
    if (Number.isFinite(n) && n >= 0 && n <= 6) out.add(n);
  }
  return [...out].sort((a, b) => a - b);
}

export function sanitizeFireworkRuntime(raw, prev = DEFAULT_FIREWORK_RUNTIME) {
  const base = prev && typeof prev === 'object' ? prev : DEFAULT_FIREWORK_RUNTIME;
  const src = raw && typeof raw === 'object' ? raw : {};
  const validModes = new Set(['scheduled', 'force_play', 'paused', 'force_off']);
  const mode = validModes.has(src.mode) ? src.mode : (validModes.has(base.mode) ? base.mode : 'scheduled');
  return {
    activeShowId: cleanStr(src.activeShowId ?? base.activeShowId, 64, 'show_milestone_1000'),
    mode,
    playbackStartMs: Math.max(0, Math.floor(Number(src.playbackStartMs ?? base.playbackStartMs) || 0)),
    playbackOffsetSec: Math.round(clampNum(src.playbackOffsetSec ?? base.playbackOffsetSec, -60, 7200, 0) * 10) / 10,
    pausedAtSec: Math.round(clampNum(src.pausedAtSec ?? base.pausedAtSec, -60, 7200, 0) * 10) / 10,
    updatedAt: Math.max(0, Math.floor(Number(src.updatedAt ?? base.updatedAt) || 0)),
    updatedBy: cleanStr(src.updatedBy ?? base.updatedBy, 64, 'system'),
  };
}

/**
 * 按中国标准时间（UTC+8）解析定时排期对应的当前/下一次开演时间戳（ms）。
 * 如果当前正处于某次定时窗口内（startMs - 15min .. startMs + durationSec + 60s），保持锁定该场次。
 */
export function resolveEffectiveStartAtMs(show, nowMs = Date.now()) {
  if (!show || !show.enabled) return 0;
  const sched = show.scheduleMode || 'once';
  const durationMs = Math.max(30, Number(show.durationSec) || 600) * 1000;

  if (sched === 'manual') return 0;
  if (sched === 'once') {
    const ts = Number(show.startAt) || 0;
    return ts > 0 ? ts : 0;
  }

  // daily 或 weekly：在 UTC+8 日历空间计算最近匹配场次
  const CST_OFFSET_MS = 8 * 3600 * 1000;
  const [hh, mm] = sanitizeDailyTime(show.dailyTime, '21:00').split(':').map(Number);
  const weekdays = sched === 'weekly' ? sanitizeWeekdays(show.weekdays) : [0, 1, 2, 3, 4, 5, 6];
  if (sched === 'weekly' && !weekdays.length) return 0;

  const cstNow = new Date(nowMs + CST_OFFSET_MS);
  const baseDayUtcMs = Date.UTC(cstNow.getUTCFullYear(), cstNow.getUTCMonth(), cstNow.getUTCDate()) - CST_OFFSET_MS;

  for (let deltaDay = -1; deltaDay <= 8; deltaDay++) {
    const candidateMs = baseDayUtcMs + deltaDay * 86400000 + (hh * 60 + mm) * 60000;
    const candCst = new Date(candidateMs + CST_OFFSET_MS);
    const dow = candCst.getUTCDay();
    if (!weekdays.includes(dow)) continue;
    // 只要该场次尚未彻底结束（留 60s 余韵），即选为当前/下一场
    if (nowMs <= candidateMs + durationMs + 60000) {
      return candidateMs;
    }
  }
  return 0;
}

export function sanitizeLiveCue(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const validKinds = new Set(['sky_word', 'salvo', 'waterfall', 'grand_burst', 'otherworld_pulse']);
  const kind = validKinds.has(src.kind) ? src.kind : 'salvo';

  if (kind === 'sky_word') {
    const text = cleanStr(src.text, 16, '网上柳州');
    const icon = VALID_SKY_ICONS.includes(src.icon) ? src.icon : 'star_ring';
    return {
      id: `cue_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      kind,
      text,
      icon,
      color: cleanHex(src.color, '#ccf73a'),
      accentColor: cleanHex(src.accentColor, '#ff8ec4'),
      holdSec: Math.round(clampNum(src.holdSec, 4, 40, 14)),
      scale: Math.round(clampNum(src.scale, 0.5, 2.0, 1.15) * 100) / 100,
      x: Number.isFinite(Number(src.x)) ? clampNum(src.x, -3000, 4200, DEFAULT_WORD_CENTER.x) : DEFAULT_WORD_CENTER.x,
      y: Number.isFinite(Number(src.y)) ? clampNum(src.y, 45, 250, DEFAULT_WORD_CENTER.y) : DEFAULT_WORD_CENTER.y,
      z: Number.isFinite(Number(src.z)) ? clampNum(src.z, -2400, 2400, DEFAULT_WORD_CENTER.z) : DEFAULT_WORD_CENTER.z,
    };
  }

  if (kind === 'waterfall') {
    const palette = Array.isArray(src.palette) && src.palette.length
      ? src.palette.slice(0, 6).map((c) => cleanHex(c, '#ffd86b'))
      : ['#ffd86b', '#ffe8a3', '#ff9f1c'];
    return {
      id: `cue_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      kind,
      durationSec: Math.round(clampNum(src.durationSec, 5, 180, 25)),
      palette,
    };
  }

  if (kind === 'otherworld_pulse') {
    return {
      id: `cue_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      kind,
      enabled: src.enabled !== false,
      durationSec: Math.round(clampNum(src.durationSec, 10, 300, 60)),
    };
  }

  if (kind === 'grand_burst') {
    const shellType = VALID_SHELL_TYPES.includes(src.shellType) ? src.shellType : 'chrysanthemum';
    return {
      id: `cue_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      kind,
      shellType,
      x: clampNum(src.x, -3000, 4200, -440),
      y: clampNum(src.y, 35, 220, 115),
      z: clampNum(src.z, -2400, 2400, 560),
      color: cleanHex(src.color, '#ff8ec4'),
      accentColor: cleanHex(src.accentColor, '#ffd86b'),
      scale: Math.round(clampNum(src.scale, 0.6, 2.0, 1.3) * 100) / 100,
    };
  }

  // salvo
  const shellType = VALID_SHELL_TYPES.includes(src.shellType) ? src.shellType : 'chrysanthemum';
  const palette = Array.isArray(src.palette) && src.palette.length
    ? src.palette.slice(0, 8).map((c) => cleanHex(c, '#ffd86b'))
    : ['#ff8ec4', '#ffd86b', '#ccf73a', '#52e5c2', '#7fe6ff'];
  const anchorIds = Array.isArray(src.anchorIds)
    ? src.anchorIds.map((id) => cleanStr(id, 32, '')).filter(Boolean).slice(0, 8)
    : [];
  return {
    id: `cue_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    kind: 'salvo',
    shellType,
    count: Math.round(clampNum(src.count, 1, 24, 9)),
    palette,
    anchorIds,
    heightMin: Math.round(clampNum(src.heightMin, 45, 170, 75)),
    heightMax: Math.round(clampNum(src.heightMax, 65, 220, 145)),
    scale: Math.round(clampNum(src.scale, 0.6, 1.8, 1.15) * 100) / 100,
  };
}
