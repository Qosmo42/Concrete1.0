import { LIUZHOU_PUBLIC_SCHOOLS } from '../map/schools/LiuzhouSchoolsCatalog.js';
import {
  WARDROBE_CATALOG as ECONOMY_WARDROBE_ITEMS,
  getWardrobeItem as getEconomyWardrobeItem,
} from '../game/EconomyCatalog.js';

/**
 * 网上柳州 · 万象城·五星高定潮牌 3D 视觉与社交皮肤目录（WardrobeCatalog）
 *
 * 与 `src/game/EconomyCatalog.js` 单一真源 100% ID & 价格对齐：
 * - 扩展每个单品的 3D 程序化色板、29 所柳州母校校服动态主题、头顶称号框 / 聊天气泡 / 好友名片 CSS 皮肤参数；
 * - 供 `StreetAvatar.js`、`Emotes.js`、`FashionStoreModal.js`、`FriendsModal.js`、`RemotePlayerManager.js` 直接读取；
 * - 全文件 0 系统 Emoji，0 动态光源。
 */

function hexStrToInt(hexStr, fallback = 0x264e78) {
  if (typeof hexStr === 'number' && Number.isFinite(hexStr)) return hexStr >>> 0;
  const clean = String(hexStr || '').trim().replace(/^#/, '');
  if (/^[0-9a-f]{6}$/i.test(clean)) return parseInt(clean, 16);
  return fallback;
}

const DEFAULT_SCHOOL_THEME = Object.freeze({
  id: 'liutie-yizhong',
  shortName: '柳州铁一中',
  fullName: '柳州铁一中学(城站校区)',
  motto: '团结进取，求实创新',
  primaryHex: '#eef2f6',
  secondaryHex: '#23598c',
  accentHex: '#e2b94b',
  plaqueBgHex: '#1f4268',
  plaqueTextHex: '#f7e6a8',
  primaryInt: 0xeef2f6,
  secondaryInt: 0x23598c,
  accentInt: 0xe2b94b,
});

const EXTRA_SCHOOL_THEMES = Object.freeze([
  Object.freeze({
    id: 'liuzhou-gaozhong',
    shortName: '柳州高中',
    fullName: '柳州高级中学',
    motto: '求真务实，追求卓越',
    primaryHex: '#f1f4f8',
    secondaryHex: '#1e4b85',
    accentHex: '#e0b443',
    plaqueBgHex: '#183d6e',
    plaqueTextHex: '#ffe596',
    primaryInt: 0xf1f4f8,
    secondaryInt: 0x1e4b85,
    accentInt: 0xe0b443,
  }),
]);

export const SCHOOL_UNIFORM_THEMES = Object.freeze([
  ...LIUZHOU_PUBLIC_SCHOOLS.map((s) => {
    const p = s.palette || {};
    const primaryHex = p.primary || '#eef2f6';
    const secondaryHex = p.secondary || '#23598c';
    const accentHex = p.accent || '#e2b94b';
    const plaqueBgHex = p.plaqueBg || secondaryHex;
    const plaqueTextHex = p.plaqueText || '#fff4d2';
    return Object.freeze({
      id: s.id,
      shortName: s.shortName || s.name,
      fullName: s.name || s.shortName,
      motto: s.motto || '勤学笃行',
      primaryHex,
      secondaryHex,
      accentHex,
      plaqueBgHex,
      plaqueTextHex,
      primaryInt: hexStrToInt(primaryHex, 0xeef2f6),
      secondaryInt: hexStrToInt(secondaryHex, 0x23598c),
      accentInt: hexStrToInt(accentHex, 0xe2b94b),
    });
  }),
  ...EXTRA_SCHOOL_THEMES,
]);

/**
 * 按玩家档案中的 homeSchool 自动匹配柳州 29 所公办母校配色与校徽简称
 * @param {string} [homeSchool]
 */
export function resolveSchoolUniformTheme(homeSchool = '') {
  const q = String(homeSchool || '').trim();
  if (!q) return DEFAULT_SCHOOL_THEME;
  const low = q.toLowerCase();
  for (let i = 0; i < SCHOOL_UNIFORM_THEMES.length; i++) {
    const t = SCHOOL_UNIFORM_THEMES[i];
    if (t.id.toLowerCase() === low || t.shortName === q || t.fullName === q) return t;
  }
  for (let i = 0; i < SCHOOL_UNIFORM_THEMES.length; i++) {
    const t = SCHOOL_UNIFORM_THEMES[i];
    if (t.fullName.includes(q) || q.includes(t.shortName) || t.shortName.includes(q)) return t;
  }
  return Object.freeze({
    ...DEFAULT_SCHOOL_THEME,
    id: `custom_${q.slice(0, 12)}`,
    shortName: q.slice(0, 6),
    fullName: q.slice(0, 18),
  });
}

// ---------- 3D 外观与社交样式补充元信息（按 EconomyCatalog ID 绑定） ----------
const VISUAL_META_BY_ID = Object.freeze({
  // 高定套装
  outfit_school_retro: Object.freeze({
    en: 'LIUZHOU RETRO UNIFORM',
    brand: '龙城青春档案 · 29校联动',
    tier: '限定',
    swatch: '#eef2f6',
    dynamicSchoolPrint: true,
    tags: Object.freeze(['29校自动印名', '青春限定', '男女同款']),
    palette: Object.freeze({
      body: 0xf1f4f8,
      trim: 0x23598c,
      stripe: 0xe2b94b,
      pants: 0x1d2b44,
      shoe: 0xffffff,
      shoeAccent: 0x23598c,
    }),
  }),
  outfit_carbon_biker: Object.freeze({
    en: 'CARBON BIKER & HELMET',
    brand: '文惠桥机车俱乐部',
    tier: '稀有',
    swatch: '#181b22',
    hasHelmet: true,
    tags: Object.freeze(['附带全盔', '重机护肩', '青柠反光边']),
    palette: Object.freeze({
      body: 0x181b22,
      trim: 0xccf73a,
      stripe: 0xff4d5a,
      pants: 0x1e222b,
      shoe: 0x15181f,
      shoeAccent: 0xccf73a,
    }),
  }),
  outfit_yaobu_hanfu: Object.freeze({
    en: 'YAOBU NEW CHINESE',
    brand: '窑埠古镇 · 织锦高定',
    tier: '稀有',
    swatch: '#235952',
    tags: Object.freeze(['新中式立领', '玉佩腰带', '窑埠限定']),
    palette: Object.freeze({
      body: 0x235952,
      trim: 0xe7c16c,
      stripe: 0x38d9c0,
      pants: 0x1f2833,
      shoe: 0xf8f3eb,
      shoeAccent: 0x235952,
    }),
  }),
  outfit_bauhinia_mamian: Object.freeze({
    en: 'BAUHINIA MAMIANQUN',
    brand: '四月洋紫荆 · 国风礼服',
    tier: '史诗',
    swatch: '#f472b6',
    forceSkirt: true,
    tags: Object.freeze(['洋紫荆织金', '立体马面裙', '江畔出片']),
    palette: Object.freeze({
      body: 0xfbf6f2,
      trim: 0xd86b94,
      stripe: 0xf4d27a,
      pants: 0xd86b94,
      femalePanel: 0xf4d27a,
      shoe: 0xfaf5ef,
      shoeAccent: 0xd86b94,
    }),
  }),
  outfit_mixc_street: Object.freeze({
    en: 'MIXC TECHWEAR COUTURE',
    brand: '万象城 · 潮牌买手馆',
    tier: '史诗',
    swatch: '#1c232d',
    tags: Object.freeze(['多袋机能风', '青柠飘带', '广场焦点']),
    palette: Object.freeze({
      body: 0x1c232d,
      trim: 0xccf73a,
      stripe: 0x00b894,
      pants: 0x161b23,
      shoe: 0x20252e,
      shoeAccent: 0xccf73a,
    }),
  }),
  outfit_cyber_trench: Object.freeze({
    en: 'CYBER FLOW TRENCHCOAT',
    brand: '万象城 · 未来高定室',
    tier: '典藏',
    swatch: '#14181f',
    tags: Object.freeze(['立领长风衣', '霓虹导光边', '顶奢高定']),
    palette: Object.freeze({
      body: 0x151922,
      trim: 0x22d3ee,
      stripe: 0xccf73a,
      pants: 0x12161e,
      shoe: 0x181c24,
      shoeAccent: 0x22d3ee,
    }),
  }),

  // 背饰
  back_skateboard: Object.freeze({ en: 'STREET SKATEBOARD', swatch: '#ccf73a' }),
  back_luosifen_pack: Object.freeze({ en: 'LUOSIFEN COLLAB PACK', swatch: '#ff5c35' }),
  back_electric_guitar: Object.freeze({ en: 'NEON ELECTRIC GUITAR', swatch: '#f59e0b' }),
  back_pixel_wings: Object.freeze({ en: 'STARLIGHT PIXEL WINGS', swatch: '#22d3ee' }),

  // 手持件
  hand_lemon_tea: Object.freeze({ en: 'BAUHINIA LEMON TEA', swatch: '#ffe066' }),
  hand_oil_tea: Object.freeze({ en: 'SANJIANG OIL TEA', swatch: '#c89b54' }),
  hand_film_camera: Object.freeze({ en: 'VINTAGE FILM CAMERA', swatch: '#22262e' }),
  hand_neon_mic: Object.freeze({ en: 'NEON STAGE MIC', swatch: '#ec4899' }),

  // 进阶动作
  emote_street_highfive: Object.freeze({ en: 'STREET FISTBUMP & HIGH-FIVE', emoteId: 'emote_street_highfive', swatch: '#ccf73a' }),
  emote_dual_heart: Object.freeze({ en: 'DUAL HEART POSE', emoteId: 'emote_dual_heart', swatch: '#ff6b9d' }),
  emote_bball_spin: Object.freeze({ en: 'FINGERTIP BASKETBALL SPIN', emoteId: 'emote_bball_spin', swatch: '#f97316' }),
  emote_skate_trick: Object.freeze({ en: 'SKATEBOARD OLLIE FLIP', emoteId: 'emote_skate_trick', swatch: '#ccf73a' }),
  emote_partner_dance: Object.freeze({ en: 'RIVERSIDE PARTNER DANCE', emoteId: 'emote_partner_dance', swatch: '#22d3ee' }),
  emote_guitar_riff: Object.freeze({ en: 'ELECTRIC GUITAR SOLO', emoteId: 'emote_guitar_riff', swatch: '#ff4d5a' }),

  // 召唤特效
  vfx_bauhinia_whirl: Object.freeze({ en: 'BAUHINIA PETAL VORTEX', swatch: '#f472b6', colorHex: '#f472b6' }),
  vfx_lime_beam: Object.freeze({ en: 'ELECTRIC LIME BEAM', swatch: '#ccf73a', colorHex: '#ccf73a' }),
  vfx_golden_spark: Object.freeze({ en: 'WENHUI GOLDEN SPARK', swatch: '#f59e0b', colorHex: '#f59e0b' }),

  // 头顶称号框样式
  frame_lime_pop: Object.freeze({ en: 'NEO-POP LIME', bg: '#ccf73a', border: '#14181f', text: '#14181f', accent: '#14181f' }),
  frame_bauhinia_silk: Object.freeze({ en: 'BAUHINIA SILK', bg: '#fff0f6', border: '#d6336c', text: '#7a163b', accent: '#f472b6' }),
  frame_milestone_1000: Object.freeze({ en: '1000-CITIZEN STAR', bg: '#102438', border: '#22d3ee', text: '#e0faff', accent: '#ccf73a' }),
  frame_gold_crest: Object.freeze({ en: 'GILDED CROWN', bg: '#14181f', border: '#f59e0b', text: '#fde68a', accent: '#f59e0b' }),

  // 聊天气泡皮肤样式
  bubble_lime_comic: Object.freeze({ en: 'LIME COMIC', bg: '#ccf73a', border: '#14181f', text: '#14181f', shadow: '#14181f' }),
  bubble_bauhinia: Object.freeze({ en: 'BAUHINIA PINK', bg: '#fff0f6', border: '#d6336c', text: '#6b1233', shadow: '#f472b6' }),
  bubble_gold_vip: Object.freeze({ en: 'GILDED VIP', bg: '#14181f', border: '#f59e0b', text: '#fde68a', shadow: '#f59e0b' }),

  // 好友名片主题皮肤样式
  card_liujiang_wave: Object.freeze({
    en: 'LIUJIANG EMERALD',
    bg: 'linear-gradient(135deg,#e6faf4 0%,#ccf0e6 100%)',
    border: '#00b894',
    accent: '#00b894',
    text: '#0c6b58',
  }),
  card_mixc_neon: Object.freeze({
    en: 'MIXC NEO-LIME',
    bg: 'linear-gradient(135deg,#f7fee0 0%,#ccf73a 100%)',
    border: '#14181f',
    accent: '#14181f',
    text: '#14181f',
  }),
  card_diwang_gold: Object.freeze({
    en: 'DIWANG 303M GOLD',
    bg: 'linear-gradient(135deg,#1a1814 0%,#332712 100%)',
    border: '#f59e0b',
    accent: '#fde68a',
    text: '#fef3c7',
  }),
});

function enrichItems(slot, defaultEntry) {
  const paid = ECONOMY_WARDROBE_ITEMS
    .filter((it) => it.slot === slot)
    .map((it) => Object.freeze({
      ...it,
      ...(VISUAL_META_BY_ID[it.id] || {}),
    }));
  return Object.freeze(defaultEntry ? [Object.freeze(defaultEntry), ...paid] : paid);
}

export const OUTFIT_CATALOG = enrichItems('outfit', {
  id: '',
  slot: 'outfit',
  name: '日常自搭穿搭',
  en: 'CASUAL CUSTOM',
  brand: '柳州日常衣柜',
  tier: '基础',
  rarity: 1,
  price: 0,
  free: true,
  swatch: '#f4f6f9',
  accent: '#ccf73a',
  desc: '展示你在公寓穿衣镜自由搭配的基础服饰与配色。',
  tags: Object.freeze(['自由换色', '公寓衣柜']),
});

export const BACKPACK_CATALOG = enrichItems('backpack', {
  id: '',
  slot: 'backpack',
  name: '无背饰',
  en: 'NONE',
  rarity: 1,
  price: 0,
  free: true,
  swatch: '#eef2f7',
  accent: '#677384',
  desc: '保持清爽背部轮廓。',
});

export const HANDHELD_CATALOG = enrichItems('handheld', {
  id: '',
  slot: 'handheld',
  name: '空手漫步',
  en: 'NONE',
  rarity: 1,
  price: 0,
  free: true,
  swatch: '#eef2f7',
  accent: '#677384',
  desc: '不携带常驻手持道具。',
});

export const PRO_EMOTE_CATALOG = enrichItems('emote', null);

export const SUMMON_VFX_CATALOG = enrichItems('summonVfx', {
  id: '',
  slot: 'summonVfx',
  name: '标准瞬移登场',
  en: 'STANDARD SUMMON',
  rarity: 1,
  price: 0,
  free: true,
  swatch: '#eef2f7',
  accent: '#14181f',
  colorHex: '#ccf73a',
  desc: '干净利落的默认车库召唤落位效果。',
});

export const TITLE_FRAME_CATALOG = enrichItems('titleFrame', {
  id: '',
  slot: 'titleFrame',
  name: '经典白底炭黑框',
  en: 'CLASSIC INK',
  rarity: 1,
  price: 0,
  free: true,
  bg: '#ffffff',
  border: '#14181f',
  text: '#14181f',
  accent: '#ccf73a',
  desc: '默认清爽漫画名牌框。',
});

export const CHAT_BUBBLE_CATALOG = enrichItems('chatBubble', {
  id: '',
  slot: 'chatBubble',
  name: '云白默认气泡',
  en: 'CLOUD WHITE',
  rarity: 1,
  price: 0,
  free: true,
  bg: '#ffffff',
  border: '#14181f',
  text: '#14181f',
  shadow: '#14181f',
  desc: '干净耐看的云白漫画对话气泡。',
});

export const FRIEND_CARD_CATALOG = enrichItems('friendCard', {
  id: '',
  slot: 'friendCard',
  name: '标准市民名片',
  en: 'STANDARD CARD',
  rarity: 1,
  price: 0,
  free: true,
  bg: '#ffffff',
  border: '#14181f',
  accent: '#ccf73a',
  text: '#14181f',
  desc: '好友列表与 1v1 私聊窗口中的默认清爽卡片样式。',
});

export const WARDROBE_CATALOG = Object.freeze({
  outfits: OUTFIT_CATALOG,
  backpacks: BACKPACK_CATALOG,
  handhelds: HANDHELD_CATALOG,
  emotes: PRO_EMOTE_CATALOG,
  summonVfx: SUMMON_VFX_CATALOG,
  titleFrames: TITLE_FRAME_CATALOG,
  chatBubbles: CHAT_BUBBLE_CATALOG,
  friendCards: FRIEND_CARD_CATALOG,
});

export const ALL_WARDROBE_ITEMS = Object.freeze([
  ...OUTFIT_CATALOG,
  ...BACKPACK_CATALOG,
  ...HANDHELD_CATALOG,
  ...PRO_EMOTE_CATALOG,
  ...SUMMON_VFX_CATALOG,
  ...TITLE_FRAME_CATALOG,
  ...CHAT_BUBBLE_CATALOG,
  ...FRIEND_CARD_CATALOG,
]);

const ITEM_MAP = new Map(ALL_WARDROBE_ITEMS.filter((it) => it.id).map((it) => [it.id, it]));
const OUTFIT_MAP = new Map(OUTFIT_CATALOG.map((it) => [it.id, it]));
const BACKPACK_MAP = new Map(BACKPACK_CATALOG.map((it) => [it.id, it]));
const HANDHELD_MAP = new Map(HANDHELD_CATALOG.map((it) => [it.id, it]));
const VFX_MAP = new Map(SUMMON_VFX_CATALOG.map((it) => [it.id, it]));
const FRAME_MAP = new Map(TITLE_FRAME_CATALOG.map((it) => [it.id, it]));
const BUBBLE_MAP = new Map(CHAT_BUBBLE_CATALOG.map((it) => [it.id, it]));
const CARD_MAP = new Map(FRIEND_CARD_CATALOG.map((it) => [it.id, it]));

const LEGACY_ID_ALIASES = Object.freeze({
  outfit_none: '',
  back_none: '',
  hand_none: '',
  vfx_default: '',
  frame_default: '',
  bubble_default: '',
  card_default: '',
  outfit_school_uniform: 'outfit_school_retro',
  back_guitar: 'back_electric_guitar',
  hand_neon_baton: 'hand_neon_mic',
  vfx_bauhinia_vortex: 'vfx_bauhinia_whirl',
  vfx_golden_halo: 'vfx_golden_spark',
});

export function normalizeCosmeticId(id) {
  const raw = typeof id === 'string' ? id.trim() : '';
  if (!raw) return '';
  return Object.hasOwn(LEGACY_ID_ALIASES, raw) ? LEGACY_ID_ALIASES[raw] : raw;
}

export function getWardrobeItem(id) {
  const key = normalizeCosmeticId(id);
  if (!key) return null;
  return ITEM_MAP.get(key) || getEconomyWardrobeItem(key) || null;
}
export function getOutfitDef(id) {
  return OUTFIT_MAP.get(normalizeCosmeticId(id)) || OUTFIT_CATALOG[0];
}
export function getBackpackDef(id) {
  return BACKPACK_MAP.get(normalizeCosmeticId(id)) || BACKPACK_CATALOG[0];
}
export function getHandheldDef(id) {
  return HANDHELD_MAP.get(normalizeCosmeticId(id)) || HANDHELD_CATALOG[0];
}
export function getSummonVfxDef(id) {
  return VFX_MAP.get(normalizeCosmeticId(id)) || SUMMON_VFX_CATALOG[0];
}
export function getTitleFrameDef(id) {
  return FRAME_MAP.get(normalizeCosmeticId(id)) || TITLE_FRAME_CATALOG[0];
}
export function getChatBubbleDef(id) {
  return BUBBLE_MAP.get(normalizeCosmeticId(id)) || CHAT_BUBBLE_CATALOG[0];
}
export function getFriendCardDef(id) {
  return CARD_MAP.get(normalizeCosmeticId(id)) || FRIEND_CARD_CATALOG[0];
}

export const DEFAULT_EQUIPPED_COSMETICS = Object.freeze({
  outfit: '',
  backpack: '',
  handheld: '',
  summonVfx: '',
  titleFrame: '',
  chatBubble: '',
  friendCard: '',
});
