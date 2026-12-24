import {
  STALL_VEHICLE_BASE_RATES,
  STALL_UPGRADE_TIERS,
  STALL_RESTOCK_FEE_RATIO,
  STALL_SHOUT_BOOST_MULT,
  STALL_SHOUT_BOOST_SEC,
  STALL_DAILY_PEAK_ROUNDS,
  getStallUpgradeTier,
} from './EconomyCatalog.js';

/**
 * 网上柳州（LIUZHOU ONLINE）· 街头「钱滚钱」摆摊经营引擎（StreetStallBusiness v2.1 长线校准版）
 *
 * 对齐长线经济校准与 docs/ECONOMY_AND_CONSUMPTION_PLAN.md：
 * - Lv.1 基础产速校准（取自 EconomyCatalog.STALL_VEHICLE_BASE_RATES）：
 *     nightvan    谷埠街夜宵摊    ¥35/分
 *     flowertruck 柳江鲜花铺      ¥48/分
 *     yepcamp     窑埠江景咖啡摊  ¥65/分
 * - Lv.1 → Lv.5 设备成长线：
 *     产速加成：+0% / +25% / +55% / +95% / +140%（露营车 Lv.5 满改基础 ¥156/分）
 *     备货容量：+0% / +20% / +40% / +65% / +100%（单轮营业 16~25 分钟）
 * - 备货售罄「大卖结算」与 12% 原料补货机制 + 每日 4 轮黄金客流衰减曲线（1.0/0.9/0.75/0.6 → 0.35）
 * - 反挂机心跳（Anti-AFK Heartbeat）：超过 6 分钟无位移（>1.5m）/吆喝/补货操作时客流放缓至 0.30x
 * - 主动吆喝揽客 / 顾客点单响应 / 真实联机市民光顾 → 触发 60 秒「爆单加倍」(×1.8)
 * - 每 10 秒营业周期固定经验降至 4 XP（客流放缓时 1 XP），杜绝挂机通宵刷等级
 * - 严格遵守 docs/UI_DESIGN_SPEC.md：Anime Neo-Pop、0 系统 Emoji、20x20 线性 SVG、0 动态光源
 */

export const STALL_SPECIALTY_MENUS = Object.freeze({
  nightvan: Object.freeze([
    Object.freeze({ minLevel: 1, name: '原味卤汤螺蛳粉', baseTip: 14, tag: '招牌基础' }),
    Object.freeze({ minLevel: 2, name: '黄金炸蛋双倍酸笋粉', baseTip: 21, tag: 'Lv.2 爆款' }),
    Object.freeze({ minLevel: 3, name: '招牌鸭脚煲拼虎皮猪脚', baseTip: 30, tag: 'Lv.3 堂食硬菜' }),
    Object.freeze({ minLevel: 4, name: '双锅猛火爆炒干捞螺蛳粉', baseTip: 42, tag: 'Lv.4 猛火特调' }),
    Object.freeze({ minLevel: 5, name: '五星主理人龙虾全家福螺蛳粉', baseTip: 58, tag: 'Lv.5 旗舰顶配' }),
  ]),
  flowertruck: Object.freeze([
    Object.freeze({ minLevel: 1, name: '粉白洋紫荆随手花束', baseTip: 16, tag: '招牌基础' }),
    Object.freeze({ minLevel: 2, name: '江风暖阳向日葵礼束', baseTip: 24, tag: 'Lv.2 爆款' }),
    Object.freeze({ minLevel: 3, name: '窑埠古韵青瓷插花礼盒', baseTip: 35, tag: 'Lv.3 雅致桌花' }),
    Object.freeze({ minLevel: 4, name: '冷雾保鲜马卡龙永生花球', baseTip: 48, tag: 'Lv.4 冷雾限定' }),
    Object.freeze({ minLevel: 5, name: '百里柳江告白限定手捧', baseTip: 66, tag: 'Lv.5 旗舰高定' }),
  ]),
  yepcamp: Object.freeze([
    Object.freeze({ minLevel: 1, name: '窑埠江风冷萃冰美式', baseTip: 18, tag: '招牌基础' }),
    Object.freeze({ minLevel: 2, name: '紫荆爆打青柠手摇茶', baseTip: 27, tag: 'Lv.2 爆款' }),
    Object.freeze({ minLevel: 3, name: '三江古法焦糖油茶拿铁', baseTip: 39, tag: 'Lv.3 柳州风味' }),
    Object.freeze({ minLevel: 4, name: 'E61 手冲瑰夏冰滴分享壶', baseTip: 54, tag: 'Lv.4 精品手冲' }),
    Object.freeze({ minLevel: 5, name: '柳江日落主理人限定特调', baseTip: 74, tag: 'Lv.5 旗舰典藏' }),
  ]),
});

const STALL_CUSTOMER_NAMES = Object.freeze([
  '东门老街坊',
  '滨江夜跑友',
  '风情港游客',
  '五星探店博主',
  '下班年轻白领',
  '骑行车友',
  '窑埠摄影师',
]);

export const STALL_BUSINESS_CONFIG = Object.freeze({
  nightvan: Object.freeze({
    vehicleId: 'nightvan',
    stallLabel: '谷埠街夜宵摊',
    goodsLabel: '螺蛳粉夜宵备料',
    ratePerMin: STALL_VEHICLE_BASE_RATES.nightvan, // ¥35/分
    baseStockUnits: 90,
    shoutLines: Object.freeze([
      '正宗谷埠夜宵！加炸蛋加鸭脚热辣出锅！',
      '柳州老街夜宵摊开火啦，先到先嗦！',
      '红油螺蛳汤现熬出锅，街坊快来趁热！',
    ]),
    orderPrompts: Object.freeze([
      '街坊点单：双倍酸笋加炸蛋',
      '夜跑车友点单：微辣干捞螺蛳粉',
      '游客点单：招牌鸭脚煲拼木薯羹',
    ]),
  }),
  flowertruck: Object.freeze({
    vehicleId: 'flowertruck',
    stallLabel: '柳江鲜花铺',
    goodsLabel: '鲜切紫荆花材',
    ratePerMin: STALL_VEHICLE_BASE_RATES.flowertruck, // ¥48/分
    baseStockUnits: 96,
    shoutLines: Object.freeze([
      '四月洋紫荆限定花束，现扎现带走！',
      '百里柳江浪漫鲜花铺，告白打卡必入！',
      '清晨鲜切洋紫荆与马卡龙玫瑰上架啦！',
    ]),
    orderPrompts: Object.freeze([
      '情侣点单：粉白洋紫荆手捧花',
      '摄影师点单：江风复古向日葵束',
      '街坊点单：窗台青瓷插花配枝',
    ]),
  }),
  yepcamp: Object.freeze({
    vehicleId: 'yepcamp',
    stallLabel: '窑埠江景咖啡摊',
    goodsLabel: '手冲精品咖啡豆',
    ratePerMin: STALL_VEHICLE_BASE_RATES.yepcamp, // ¥65/分
    baseStockUnits: 102,
    shoutLines: Object.freeze([
      '窑埠江景手冲冰美式 + 紫荆爆打柠檬茶！',
      '吹柳江晚风喝特调露营咖啡，欢迎落座！',
      '三江古法油茶拿铁限定特调上线啦！',
    ]),
    orderPrompts: Object.freeze([
      '车友点单：冰萃紫荆冷泡美式',
      '街坊点单：招牌爆打青柠茶',
      '游客点单：窑埠特调焦糖拿铁',
    ]),
  }),
});

export const COMMERCIAL_HOTSPOT_DISTRICTS = Object.freeze([
  '风情港',
  '五星美食街',
  '窑埠古镇',
  '青云老街',
  '东门城楼',
  '人民广场 · 地王',
  '金沙角',
]);

export const STALL_TICK_INTERVAL_SEC = 10.0;
export const STALL_XP_PER_TICK = 4;
export const STALL_AFK_IDLE_SEC = 360.0;
export const STALL_AFK_MOVE_RESET_M = 1.5;
export const STALL_AFK_OUTPUT_MULT = 0.30;
export const STALL_AFK_STATUS_LABEL = '客流放缓 · 吆喝或走动恢复';

export const STALL_DAILY_PEAK_CURVE = Object.freeze([
  Object.freeze({ round: 1, mult: 1.0, label: '黄金开张第 1 轮 (100%)' }),
  Object.freeze({ round: 2, mult: 0.9, label: '黄金旺场第 2 轮 (90%)' }),
  Object.freeze({ round: 3, mult: 0.75, label: '黄金余热第 3 轮 (75%)' }),
  Object.freeze({ round: 4, mult: 0.6, label: '黄金末场第 4 轮 (60%)' }),
  Object.freeze({ round: 5, mult: 0.35, label: '常规平峰客流 (35%)' }),
]);

export const STALL_SERVE_KEY = 'Q';
export const STALL_SERVE_KEY_CODE = 'KeyQ';

const STALL_MAX_PLAYER_DIST_M = 45.0;
const STALL_INTERACT_DIST_M = 7.5;
const STALL_ORDER_PROMPT_DIST_M = 18.0;
const PULSE_HOTSPOT_RADIUS_M = 280.0;
const COMMERCIAL_HOTSPOT_MULT = 1.25;
const PULSE_HOTSPOT_MULT = 1.55;
const SHOUT_MANUAL_COOLDOWN_SEC = 90.0;
const ORDER_SPAWN_MIN_SEC = 14.0;
const ORDER_SPAWN_MAX_SEC = 21.0;
const ORDER_PROMPT_TTL_SEC = 15.0;
const ORDER_STOCK_CONSUME = 2.0;
// 现点定制按顾客描述选款。随机菜单只决定档位和基础小费，避免要拿铁却显示成冰美式。
const CUSTOM_PRODUCTS = { nightvan: '谷埠街螺蛳粉', flowertruck: '柳江定制花束', yepcamp: '窑埠特调饮品' };
const DAILY_STORAGE_KEY = 'lz_stall_daily_rounds_v2';
const SETTLEMENT_STYLE_ID = 'lz-stall-settlement-style';
const ORDER_CARD_STYLE_ID = 'lz-stall-order-card-style';

const SVG_ICON = Object.freeze({
  stall: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8.5L4.4 4h11.2L17 8.5"/><path d="M3 8.5a2.3 2.3 0 0 0 4.6 0 2.3 2.3 0 0 0 4.8 0 2.3 2.3 0 0 0 4.6 0"/><path d="M4.5 10.6V16.5h11v-5.9M8 16.5v-3.8h4v3.8"/></svg>`,
  close: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"><path d="M5.5 5.5l9 9M14.5 5.5l-9 9"/></svg>`,
  refresh: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16.2 10a6.2 6.2 0 1 1-1.6-4.2"/><path d="M16.2 3.8v3.4h-3.4"/></svg>`,
  upgrade: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 15.8V4.4M5.4 9L10 4.4 14.6 9"/><path d="M4.5 16.5h11"/></svg>`,
  spark: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M10 2.6l1.8 4.8 4.8 1.8-4.8 1.8L10 15.8l-1.8-4.8-4.8-1.8 4.8-1.8L10 2.6z"/></svg>`,
});

const SETTLEMENT_CSS = `
#lz-stall-settlement{
  position:fixed;inset:0;z-index:var(--lz-z-result,57);
  display:grid;place-items:center;padding:12px;overflow-y:auto;
  font-family:var(--font-ui,-apple-system,"PingFang SC","Microsoft YaHei",sans-serif);
  color:var(--lz-ink,#14181f);user-select:none;
}
#lz-stall-settlement[hidden]{display:none!important}
.stb-settle-backdrop{
  position:absolute;inset:0;
  background:var(--lz-backdrop,rgba(16,22,32,.44));
  backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);
}
.stb-settle-card{
  position:relative;z-index:1;width:min(460px,93vw);
  max-height:calc(100dvh - 16px);
  display:flex;flex-direction:column;
  border-radius:var(--lz-r-xl,20px);overflow:hidden;
  background:radial-gradient(ellipse 68% 42% at 55% 0%,rgba(204,247,58,.24),transparent 65%),var(--lz-bg,#f4f6f9);
  border:2.5px solid var(--lz-ink,#14181f);
  box-shadow:var(--lz-shadow-lg,8px 8px 0 rgba(20,24,31,.20),0 24px 56px rgba(15,22,34,.20));
  animation:stbSettlePop .18s var(--lz-ease,cubic-bezier(.2,.8,.2,1));
}
@keyframes stbSettlePop{from{opacity:0;transform:scale(.97) translateY(8px)}to{opacity:1;transform:none}}
.stb-settle-hd{
  flex:none;
  display:flex;align-items:center;justify-content:space-between;gap:10px;
  padding:14px 18px;background:var(--lz-white,#ffffff);
  border-bottom:2px solid var(--lz-ink,#14181f);
}
.stb-settle-hd-l{display:flex;align-items:center;gap:10px;min-width:0}
.stb-settle-ico{
  width:36px;height:36px;border-radius:10px;flex:none;
  display:grid;place-items:center;
  background:var(--lz-lime,#ccf73a);color:var(--lz-ink,#14181f);
  border:2px solid var(--lz-ink,#14181f);box-shadow:2px 2px 0 var(--lz-ink,#14181f);
}
.stb-settle-ico svg{width:19px;height:19px}
.stb-settle-kicker{font:900 10.5px/1 var(--font-display);letter-spacing:.12em;color:var(--lz-sub,#5b6675);text-transform:uppercase}
.stb-settle-title{margin-top:2px;font:900 18px/1.15 var(--font-ui);color:var(--lz-ink,#14181f)}
.stb-settle-body{flex:1 1 auto;min-height:0;overflow-y:auto;padding:16px 18px;display:flex;flex-direction:column;gap:12px}
.stb-settle-banner{
  padding:12px 14px;border-radius:14px;
  background:var(--lz-white,#ffffff);border:2px solid var(--lz-ink,#14181f);
  box-shadow:3px 3px 0 rgba(20,24,31,.14);
  display:flex;align-items:center;justify-content:space-between;gap:12px;
}
.stb-settle-rev-lbl{font:800 11.5px/1.2 var(--font-ui);color:var(--lz-sub,#5b6675)}
.stb-settle-rev-val{
  margin-top:4px;font:900 30px/1 var(--font-display,var(--font-ui));
  color:var(--lz-ink,#14181f);font-variant-numeric:tabular-nums;
}
.stb-settle-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px}
.stb-settle-stat{
  padding:10px 12px;border-radius:12px;background:var(--lz-white,#ffffff);
  border:1.8px solid var(--lz-ink,#14181f);
}
.stb-settle-stat-k{font:700 11px/1.2 var(--font-ui);color:var(--lz-sub,#5b6675)}
.stb-settle-stat-v{
  margin-top:4px;font:900 15px/1.2 var(--font-ui);
  color:var(--lz-ink,#14181f);font-variant-numeric:tabular-nums;
}
.stb-settle-curve{
  padding:9px 12px;border-radius:10px;
  background:var(--lz-gold-bg,#fff8e6);border:1.8px solid var(--lz-gold,#f59e0b);
  font:700 12px/1.45 var(--font-ui);color:var(--lz-ink,#14181f);
}
.stb-settle-foot{
  flex:none;
  display:flex;align-items:center;justify-content:flex-end;gap:9px;flex-wrap:wrap;
  padding:12px 18px 14px;background:var(--lz-white,#ffffff);
  border-top:2px solid var(--lz-ink,#14181f);
}
.stb-settle-foot .lz-btn svg{width:15px;height:15px;flex:none}
@media (max-height: 520px){
  #lz-stall-settlement{padding:6px}
  .stb-settle-card{max-height:calc(100dvh - 12px);border-radius:14px}
  .stb-settle-hd{padding:8px 12px}
  .stb-settle-ico{width:28px;height:28px}
  .stb-settle-title{font-size:15px}
  .stb-settle-body{padding:10px 12px;gap:8px}
  .stb-settle-banner{padding:8px 10px}
  .stb-settle-rev-val{font-size:22px}
  .stb-settle-stat{padding:7px 9px}
  .stb-settle-stat-v{font-size:13px}
  .stb-settle-curve{padding:6px 9px;font-size:11px}
  .stb-settle-foot{padding:8px 12px}
}
`;

const ORDER_CARD_CSS = `
#lz-stall-order-card{
  position:fixed;right:18px;bottom:86px;z-index:var(--lz-z-hud,24);
  width:min(296px,calc(100vw - 36px));
  background:var(--lz-white,#ffffff);color:var(--lz-ink,#14181f);
  border:2.5px solid var(--lz-ink,#14181f);border-radius:15px;
  box-shadow:5px 5px 0 var(--lz-ink,#14181f);
  font-family:var(--font-ui,-apple-system,"PingFang SC","Microsoft YaHei",sans-serif);
  overflow:hidden;user-select:none;
  animation:stbSettlePop .18s var(--lz-ease,cubic-bezier(.2,.8,.2,1));
}
#lz-stall-order-card[hidden]{display:none!important}
.stb-ord-hd{
  display:flex;align-items:center;justify-content:space-between;gap:8px;
  padding:8px 11px;background:var(--lz-lime,#ccf73a);
  border-bottom:2px solid var(--lz-ink,#14181f);
}
.stb-ord-title{
  display:inline-flex;align-items:center;gap:6px;
  font:900 12px/1 var(--font-ui);color:var(--lz-ink,#14181f);
}
.stb-ord-title svg{width:15px;height:15px;flex:none}
.stb-ord-combo{
  padding:2px 7px;border-radius:999px;background:var(--lz-ink,#14181f);color:var(--lz-lime,#ccf73a);
  font:900 10.5px/1.1 var(--font-display,var(--font-ui));font-variant-numeric:tabular-nums;
}
.stb-ord-body{padding:10px 11px;display:flex;flex-direction:column;gap:7px}
.stb-ord-cust{font:800 11px/1.2 var(--font-ui);color:var(--lz-sub,#5b6675)}
.stb-ord-dish{font:900 14.5px/1.25 var(--font-ui);color:var(--lz-ink,#14181f)}
.stb-prep{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:4px}
.stb-prep[hidden]{display:none}
.stb-prep p{grid-column:1/-1;font:800 12px/1.5 var(--font-ui);margin:0;color:var(--lz-jade-ink)}
.stb-prep button{padding:7px 0;cursor:pointer;border:1.5px solid var(--lz-ink);background:var(--lz-white);box-shadow:var(--lz-shadow-xs);color:var(--lz-ink);font:800 12px/1.25 var(--font-ui);border-radius:var(--lz-r-sm)}
.stb-prep button:hover,.stb-prep button:focus-visible{background:var(--lz-lime)}
.stb-prep button:disabled{background:var(--lz-surface-soft);color:var(--lz-muted);border-color:var(--lz-border-soft);box-shadow:none}
.stb-prep small{display:block;margin-top:3px;font-size:10px}
.stb-ord-meta{display:flex;align-items:center;justify-content:space-between;gap:8px}
.stb-ord-tip{
  padding:3px 8px;border-radius:8px;background:var(--lz-jade-bg,#e6faf4);
  border:1.5px solid var(--lz-jade,#00b894);color:var(--lz-jade-ink,#0c6b58);
  font:900 12px/1 var(--font-display,var(--font-ui));font-variant-numeric:tabular-nums;
}
.stb-ord-btn{
  appearance:none;cursor:pointer;display:inline-flex;align-items:center;gap:5px;
  padding:6px 11px;border-radius:9px;border:2px solid var(--lz-ink,#14181f);
  background:var(--lz-ink,#14181f);color:var(--lz-lime,#ccf73a);
  font:900 12px/1 var(--font-ui);box-shadow:2px 2px 0 rgba(20,24,31,.25);
}
.stb-ord-btn:hover{background:var(--lz-lime,#ccf73a);color:var(--lz-ink,#14181f)}
.stb-ord-btn.waiting{background:var(--lz-bg,#f4f6f9);color:var(--lz-sub,#5b6675);border-color:var(--lz-sub,#5b6675);box-shadow:none}
.stb-ord-btn.waiting:hover{background:var(--lz-gold-bg,#fff8e6);color:var(--lz-ink,#14181f);border-color:var(--lz-ink,#14181f)}
.stb-ord-bar{height:5px;background:#e2e8f0;width:100%}
.stb-ord-bar-fill{height:100%;background:#00b894;transition:width .25s linear}
.stb-ord-bar-fill.urgent{background:#ff4d5a}
/* 点单卡本身保留普通款和配料按钮。触屏收起重复的出餐、吆喝提示。 */
body.lz-trade-serving #lz-stall-prompt,
body.lz-trade-serving #lz-stall-badge [data-stb-serve],
body.lz-touch-active.lz-trade-serving #lz-interact-prompt.stall-action,
body.lz-touch-active .stb-kbd{display:none!important}
body.lz-touch-active #lz-stall-badge{max-width:min(240px,calc(50vw - 166px));min-width:165px}
body.lz-touch-active:has(#lz-day1-card:not([hidden])) #lz-stall-badge{top:calc(124px + env(safe-area-inset-top,0px) + var(--lz-tc-top-extra,0px))}
body.lz-touch-active #lz-stall-badge .stb-btn{font-size:11px;padding:6px}
body.lz-touch-active #lz-stall-badge .stb-name{max-width:94px}
body.lz-touch-active.lz-trade-serving #lz-stall-order-card{z-index:var(--lz-z-topbar,35)}
@media (max-width:735px){
  body.lz-touch-active #lz-stall-badge .stb-name,
  body.lz-touch-active #lz-stall-badge .stb-dot{display:none}
  body.lz-touch-active #lz-stall-badge .stb-btn{padding:5px}
}
@media(max-width:560px){
  body.lz-touch-active.lz-trade-serving #lz-stall-badge{display:none}
}
body.lz-touch-active #lz-stall-order-card{
  right:auto;bottom:auto;
  left:calc(50% - 14px);transform:translateX(-50%);
  top:calc(50px + env(safe-area-inset-top,0px) + var(--lz-tc-top-extra,0px));
  width:min(260px,calc(100vw - 456px));
  min-width:216px;max-width:calc(100vw - 24px);
  z-index:30;border-radius:12px;
  box-shadow:3px 3px 0 var(--lz-ink,#14181f);
}
body.lz-touch-active #lz-stall-order-card .stb-ord-hd{padding:5px 9px}
body.lz-touch-active #lz-stall-order-card .stb-ord-title{font-size:11px}
body.lz-touch-active #lz-stall-order-card .stb-ord-body{padding:6px 9px;gap:4px}
body.lz-touch-active #lz-stall-order-card .stb-ord-cust{display:none}
body.lz-touch-active #lz-stall-order-card .stb-ord-dish{font-size:12.5px}
body.lz-touch-active #lz-stall-order-card .stb-ord-btn{padding:5px 9px;font-size:11px}
@media (max-width: 560px){
  body.lz-touch-active #lz-stall-order-card{
    left:50%;
    top:calc(154px + env(safe-area-inset-top,0px) + var(--lz-tc-top-extra,0px));
    width:min(316px,calc(100vw - 24px));
    min-width:0;
  }
}
`;

function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getTodayDateKey() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function readDailyRecord() {
  const today = getTodayDateKey();
  try {
    if (typeof globalThis.localStorage === 'undefined') {
      return { date: today, completedRounds: 0 };
    }
    const raw = globalThis.localStorage.getItem(DAILY_STORAGE_KEY);
    if (!raw) return { date: today, completedRounds: 0 };
    const parsed = JSON.parse(raw);
    if (parsed && parsed.date === today && Number.isFinite(Number(parsed.completedRounds))) {
      return { date: today, completedRounds: Math.max(0, Math.floor(Number(parsed.completedRounds))) };
    }
  } catch {
    /* ignore */
  }
  return { date: today, completedRounds: 0 };
}

function writeDailyRecord(rec) {
  try {
    if (typeof globalThis.localStorage === 'undefined') return;
    globalThis.localStorage.setItem(DAILY_STORAGE_KEY, JSON.stringify(rec));
  } catch {
    /* ignore */
  }
}

export function getDailyPeakCurveInfo(roundIndex) {
  const r = Math.max(1, Math.floor(Number(roundIndex) || 1));
  if (r <= STALL_DAILY_PEAK_ROUNDS) {
    return STALL_DAILY_PEAK_CURVE[r - 1] || STALL_DAILY_PEAK_CURVE[0];
  }
  return STALL_DAILY_PEAK_CURVE[STALL_DAILY_PEAK_CURVE.length - 1];
}

function isCommercialDistrict(districtName) {
  const name = String(districtName || '').trim();
  if (!name) return false;
  for (let i = 0; i < COMMERCIAL_HOTSPOT_DISTRICTS.length; i++) {
    const h = COMMERCIAL_HOTSPOT_DISTRICTS[i];
    if (name === h || name.includes(h) || h.includes(name)) return true;
  }
  return false;
}

export function createStreetStallBusiness({
  player = null,
  progressStore = null,
  cityPulse = null,
  hud = null,
  sound = null,
  streetProps = null,
  npcSystem = null,
  getLuckBuffMult = null,
  canShowOrderCard = null,
  autoShowSettlementCard = true,
  onUpgrade = null,
  onSoldOut = null,
  onModalOpenChange = null,
} = {}) {
  let trades = null;
  let npcRef = npcSystem || null;
  let disposed = false;
  let wasOpen = false;
  let lastVehicleId = null;
  let tickAccum = 0;
  let totalEarnedSession = 0;
  let awayWarned = false;
  let attractActive = false;
  let lastAttractX = NaN;
  let lastAttractZ = NaN;
  let lastAttractLv = 0;
  let crowdCount = 0;
  let prevCrowdCount = 0;
  let orderSeq = 0;
  let serveCombo = 0;
  let bestServeCombo = 0;
  let ordersServedRound = 0;
  let orderCardEl = null;
  let orderCardRefs = null;
  let lastOrderCardStateSig = '';

  // 反挂机心跳追踪（6 分钟无位移 >1.5m 或无吆喝/补货/交互 → 客流放缓至 0.30x）
  let simSec = 0;
  let lastActiveSec = 0;
  let hasMoveAnchor = false;
  let lastMoveX = 0;
  let lastMoveZ = 0;
  let wasAfkSlowdown = false;

  function markPlayerActivity({ silentRecover = false } = {}) {
    lastActiveSec = simSec;
    const pPos = player?.position || null;
    if (pPos && Number.isFinite(Number(pPos.x)) && Number.isFinite(Number(pPos.z))) {
      lastMoveX = Number(pPos.x);
      lastMoveZ = Number(pPos.z);
      hasMoveAnchor = true;
    }
    if (wasAfkSlowdown) {
      wasAfkSlowdown = false;
      if (!silentRecover) {
        const label = lastVehicleId ? STALL_BUSINESS_CONFIG[lastVehicleId]?.stallLabel || '摆摊车' : '摆摊车';
        hud?.toast?.(`${label}人气回暖，已恢复正常营业效率！`, 2600);
      }
      emitStateListeners();
    }
  }

  // 每台摆摊车独立的本轮备货与营收状态（收车再开保留当前未售罄库存）
  const stallInventoryByVehicle = new Map();
  let dailyRec = readDailyRecord();

  // 主动吆喝 / 顾客实时现做点单连击 / 60s 爆单翻倍状态
  let rushBoostSec = 0;
  let rushSource = ''; // 'shout' | 'customer_order' | 'visitor'
  let shoutCooldownSec = 0;
  let orderPromptTimerSec = 9.0;
  let activeCustomerPrompt = null; // { id, text, dishName, customerName, tipCoins, tierTag, tierLevel, expiresInSec, totalSec, vehicleId }
  let activeSettlement = null;

  function ensureOrderCardStyles() {
    if (typeof document === 'undefined' || document.getElementById(ORDER_CARD_STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = ORDER_CARD_STYLE_ID;
    style.textContent = ORDER_CARD_CSS;
    document.head.appendChild(style);
  }

  function hideOrderCard() {
    if (orderCardEl && !orderCardEl.hidden) {
      orderCardEl.hidden = true;
      document.body.classList.remove('lz-trade-serving');
    }
    lastOrderCardStateSig = '';
  }

  function getDistToActiveStallFast() {
    const raw = player?.getActiveStallStatus?.() || null;
    if (!raw || raw.active !== true) return Infinity;
    const sx = Number(raw.x);
    const sz = Number(raw.z);
    const pPos = player?.position || null;
    if (!Number.isFinite(sx) || !Number.isFinite(sz) || !pPos) return 0;
    const px = Number(pPos.x);
    const pz = Number(pPos.z);
    if (!Number.isFinite(px) || !Number.isFinite(pz)) return 0;
    return Math.hypot(px - sx, pz - sz);
  }

  function ensureOrderCardDom() {
    if (orderCardEl && orderCardRefs) return;
    ensureOrderCardStyles();
    orderCardEl = document.createElement('div');
    orderCardEl.id = 'lz-stall-order-card';
    orderCardEl.hidden = true;
    orderCardEl.innerHTML = `
      <div class="stb-ord-hd">
        <span class="stb-ord-title">${SVG_ICON.stall}<span data-stb-ord-title></span></span>
        <span class="stb-ord-combo" data-stb-ord-combo></span>
      </div>
      <div class="stb-ord-body">
        <div class="stb-ord-cust" data-stb-ord-cust></div>
        <div class="stb-ord-dish" data-stb-ord-dish></div>
        <div class="stb-prep" hidden></div>
        <div class="stb-ord-meta">
          <span class="stb-ord-tip" data-stb-ord-tip></span>
          <button type="button" class="stb-ord-btn" data-stb-serve>现做上餐<span class="stb-kbd"> [${STALL_SERVE_KEY}]</span></button>
        </div>
      </div>
      <div class="stb-ord-bar"><div class="stb-ord-bar-fill" data-stb-ord-fill></div></div>
    `;
    orderCardRefs = {
      titleTextEl: orderCardEl.querySelector('[data-stb-ord-title]'),
      comboEl: orderCardEl.querySelector('[data-stb-ord-combo]'),
      custEl: orderCardEl.querySelector('[data-stb-ord-cust]'),
      dishEl: orderCardEl.querySelector('[data-stb-ord-dish]'),
      tipEl: orderCardEl.querySelector('[data-stb-ord-tip]'),
      prep: orderCardEl.querySelector('.stb-prep'),
      serveBtnEl: orderCardEl.querySelector('[data-stb-serve]'),
      barFillEl: orderCardEl.querySelector('[data-stb-ord-fill]'),
    };
    orderCardRefs.serveBtnEl?.addEventListener('click', (e) => {
      e.stopPropagation();
      serveOrder();
    });
    orderCardRefs.prep.addEventListener('click', e => {
      const btn = e.target.closest('[data-recipe]');
      if (btn) serveOrder(Number(btn.dataset.recipe));
    });
    document.body.appendChild(orderCardEl);
  }

  function syncOrderCardDom() {
    if (typeof document === 'undefined' || !document.body) return;
    if (!activeCustomerPrompt || disposed) {
      hideOrderCard();
      return;
    }
    if (typeof canShowOrderCard === 'function' && !canShowOrderCard()) {
      hideOrderCard();
      return;
    }
    const distToStall = getDistToActiveStallFast();
    if (!Number.isFinite(distToStall) || distToStall > STALL_MAX_PLAYER_DIST_M) {
      hideOrderCard();
      return;
    }
    ensureOrderCardDom();
    const o = activeCustomerPrompt;
    const remSec = Math.max(1, Math.ceil(o.expiresInSec));
    const pct = Math.max(0, Math.min(100, Math.round((o.expiresInSec / Math.max(1, o.totalSec)) * 100)));
    const urgent = o.expiresInSec <= 5.0;
    const inServeRange = distToStall <= STALL_ORDER_PROMPT_DIST_M;
    const comboText = serveCombo > 0 ? `连击 ×${serveCombo}` : o.tierTag || `Lv.${o.tierLevel}`;
    const stateSig = `${o.id}|${remSec}|${comboText}|${inServeRange ? 1 : 0}|${urgent ? 1 : 0}`;
    if (lastOrderCardStateSig !== stateSig) {
      lastOrderCardStateSig = stateSig;
      const prep = orderCardRefs.prep;
      prep.hidden = !o.trade;
      if (o.trade && prep.dataset.order !== o.id) {
        const t = o.trade;
        prep.dataset.order = o.id;
        const offer = t.stock[t.wanted] ? ' 选对 +¥' + t.extra : ' 售罄，普通款可清 1 份余料';
        prep.innerHTML = '<p>' + escapeHtml(o.customerName + ' · ' + t.request + offer) + '</p>' +
          t.names.map((name, i) => `<button type="button" data-recipe="${i}" ${t.stock[i] ? '' : 'disabled'}>
            ${escapeHtml(name)}<small><span class="stb-kbd">${i + 1} · </span>${t.stock[i] ? '余 ' + t.stock[i] : '售罄'}</small></button>`).join('');
      }
      if (orderCardRefs.titleTextEl) {
        orderCardRefs.titleTextEl.textContent = `${o.trade?.plan.label || '街坊现点急单'} · ${remSec}s`;
      }
      if (orderCardRefs.comboEl) {
        orderCardRefs.comboEl.textContent = comboText;
      }
      if (orderCardRefs.custEl) {
        orderCardRefs.custEl.textContent = o.trade
          ? (o.trade.regular ? '熟客回访' : '新客到摊') + ' · 畅销款 ' + o.trade.names[o.trade.trend]
          : `${o.customerName} 正在摊前排队下单`;
      }
      if (orderCardRefs.dishEl) {
        orderCardRefs.dishEl.textContent = o.dishName;
      }
      if (orderCardRefs.tipEl) {
        orderCardRefs.tipEl.textContent = `现做小费 +¥${o.tipCoins}`;
      }
      if (orderCardRefs.serveBtnEl) {
        orderCardRefs.serveBtnEl.innerHTML = inServeRange
          ? `${o.trade ? '普通款' : '现做上餐'}<span class="stb-kbd"> [${STALL_SERVE_KEY}]</span>`
          : `靠近摊位上餐<span class="stb-kbd"> [${STALL_SERVE_KEY}]</span>`;
        orderCardRefs.serveBtnEl.classList.toggle('waiting', !inServeRange);
      }
      if (orderCardRefs.barFillEl) {
        orderCardRefs.barFillEl.classList.toggle('urgent', urgent);
      }
    }
    if (orderCardRefs.barFillEl) {
      orderCardRefs.barFillEl.style.width = `${pct}%`;
    }
    if (orderCardEl.hidden) {
      orderCardEl.hidden = false;
      document.body.classList.toggle('lz-trade-serving', Boolean(o.trade));
    }
  }

  function syncNpcStallAttraction(open, sx, sz, level) {
    if (!npcRef || typeof npcRef.setAttractionPoint !== 'function') return;
    if (!open || !Number.isFinite(sx) || !Number.isFinite(sz)) {
      if (attractActive) {
        attractActive = false;
        lastAttractX = NaN;
        lastAttractZ = NaN;
        lastAttractLv = 0;
        crowdCount = 0;
        prevCrowdCount = 0;
        npcRef.setAttractionPoint('player_stall', { active: false });
      }
      return;
    }
    const moved = !Number.isFinite(lastAttractX) || Math.hypot(sx - lastAttractX, sz - lastAttractZ) > 2.5;
    if (!attractActive || moved || lastAttractLv !== level) {
      attractActive = true;
      lastAttractX = sx;
      lastAttractZ = sz;
      lastAttractLv = level;
      npcRef.setAttractionPoint('player_stall', {
        x: sx,
        z: sz,
        type: 'stall',
        radius: 22 + level * 3,
        maxCrowd: Math.min(14, 4 + level * 2),
        active: true,
      });
    }
    if (typeof npcRef.getCrowdCountAt === 'function') {
      prevCrowdCount = crowdCount;
      crowdCount = Math.max(0, Math.floor(Number(npcRef.getCrowdCountAt({ x: sx, z: sz }, 9.5)) || 0));
    }
  }

  function getUnlockedMenu(vehicleId, level) {
    const all = STALL_SPECIALTY_MENUS[vehicleId] || STALL_SPECIALTY_MENUS.nightvan;
    return all.filter((item) => item.minLevel <= Math.max(1, level));
  }

  function spawnCustomerOrder(ctx) {
    const menu = getUnlockedMenu(ctx.vehicleId, ctx.level);
    // 优先抽取高阶解锁菜品，让 Lv.1~5 升级在点单玩法中有直观回报
    const weighted = [];
    for (let i = 0; i < menu.length; i++) {
      const copies = menu[i].minLevel === ctx.level ? 3 : menu[i].minLevel >= ctx.level - 1 ? 2 : 1;
      for (let c = 0; c < copies; c++) weighted.push(menu[i]);
    }
    const dish = weighted[Math.floor(Math.random() * weighted.length)] || menu[0];
    const trade = trades?.queueCustomer(ctx.vehicleId);
    const dishName = trade ? CUSTOM_PRODUCTS[ctx.vehicleId] : dish.name;
    const customerName = trade?.customerName || STALL_CUSTOMER_NAMES[Math.floor(Math.random() * STALL_CUSTOMER_NAMES.length)];
    const comboMult = 1 + Math.min(1.5, serveCombo * 0.2);
    const baseTip = dish.baseTip * comboMult * ctx.locationMult * ctx.earningsMult * ctx.luckBuffMult;
    const tipCoins = Math.max(8, Math.round(baseTip * (trade?.plan.tip || 1)));
    orderSeq += 1;
    activeCustomerPrompt = {
      id: `stb_ord_${orderSeq}`,
      trade, baseTip,
      text: `${customerName}点单：${dishName}（+¥${tipCoins}）`,
      dishName,
      customerName,
      tipCoins,
      tierTag: dish.tag,
      tierLevel: dish.minLevel,
      expiresInSec: trade?.plan.ttl || ORDER_PROMPT_TTL_SEC,
      totalSec: trade?.plan.ttl || ORDER_PROMPT_TTL_SEC,
      vehicleId: ctx.vehicleId,
    };
    sound?.playUiClick?.();
    syncOrderCardDom();
    emitStateListeners();
  }

  const payoutListeners = new Set();
  const stateListeners = new Set();

  // 轻量 Neo-Pop 「大卖结算卡」 DOM（按需懒挂载）
  let settleRoot = null;

  function ensureDailyFresh() {
    const today = getTodayDateKey();
    if (dailyRec.date !== today) {
      dailyRec = { date: today, completedRounds: 0 };
      writeDailyRecord(dailyRec);
    }
  }

  function getCurrentDailyRoundIndex() {
    ensureDailyFresh();
    return dailyRec.completedRounds + 1;
  }

  function getStallLevel(vehicleId) {
    const lv = Number(progressStore?.getStallLevel?.(vehicleId));
    if (Number.isFinite(lv) && lv >= 1) return Math.min(5, Math.floor(lv));
    return 1;
  }

  function computeStockCapacity(vehicleId, level) {
    const cfg = STALL_BUSINESS_CONFIG[vehicleId];
    const tier = getStallUpgradeTier(level);
    const baseUnits = cfg ? cfg.baseStockUnits : 90;
    return Math.max(10, Math.round(baseUnits * tier.stockMult));
  }

  function getOrInitStallStock(vehicleId) {
    const lv = getStallLevel(vehicleId);
    const cap = computeStockCapacity(vehicleId, lv);
    let rec = stallInventoryByVehicle.get(vehicleId);
    if (!rec) {
      rec = {
        vehicleId,
        level: lv,
        stockCapacity: cap,
        stockRemaining: cap,
        roundEarned: 0,
        roundBonus: 0,
        servingsSold: 0,
        soldOut: false,
      };
      stallInventoryByVehicle.set(vehicleId, rec);
      return rec;
    }
    // 若升级了设备，按新增容量等量补足新增仓位
    if (rec.level !== lv || rec.stockCapacity !== cap) {
      const deltaCap = Math.max(0, cap - rec.stockCapacity);
      rec.level = lv;
      rec.stockCapacity = cap;
      if (!rec.soldOut) {
        rec.stockRemaining = Math.min(cap, rec.stockRemaining + deltaCap);
      }
    }
    return rec;
  }

  function computeRestockFee(vehicleId, rec, ratePerMin) {
    const lv = getStallLevel(vehicleId);
    const tier = getStallUpgradeTier(lv);
    const expectedRoundGross = Math.max(120, Math.round(ratePerMin * tier.stockMinutes));
    const basis = rec.roundEarned > 0 ? rec.roundEarned : expectedRoundGross;
    const missingRatio = rec.stockCapacity > 0
      ? Math.max(0.15, Math.min(1, (rec.stockCapacity - rec.stockRemaining) / rec.stockCapacity))
      : 1;
    const rawBasis = rec.soldOut ? basis : Math.round(basis * missingRatio);
    return Math.max(12, Math.round(rawBasis * STALL_RESTOCK_FEE_RATIO));
  }

  function emitStateListeners() {
    if (stateListeners.size === 0) return;
    const snap = getState();
    for (const fn of stateListeners) {
      try {
        fn(snap);
      } catch (err) {
        console.warn('[StreetStallBusiness] state listener error:', err);
      }
    }
  }

  function ensureSettlementStyles() {
    if (typeof document === 'undefined' || document.getElementById(SETTLEMENT_STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = SETTLEMENT_STYLE_ID;
    style.textContent = SETTLEMENT_CSS;
    document.head.appendChild(style);
  }

  function hideSettlementModal() {
    if (settleRoot && !settleRoot.hidden) {
      settleRoot.hidden = true;
      onModalOpenChange?.(false);
    }
  }

  function renderSettlementModal(card) {
    if (!autoShowSettlementCard || typeof document === 'undefined' || !card) return;
    ensureSettlementStyles();
    if (!settleRoot) {
      settleRoot = document.createElement('div');
      settleRoot.id = 'lz-stall-settlement';
      settleRoot.hidden = true;
      document.body.appendChild(settleRoot);
    }
    const nextTier = !card.borrowed && card.level < 5 ? getStallUpgradeTier(card.level + 1) : null;
    const coins = Number(progressStore?.getCoins?.()) || 0;
    const infinite = Boolean(progressStore?.isInfiniteCoins?.());
    const canAffordRestock = infinite || coins >= card.restockFee;
    const canAffordUpgrade = nextTier && (infinite || coins >= nextTier.price);

    settleRoot.innerHTML = `
      <div class="stb-settle-backdrop" data-act="close"></div>
      <div class="stb-settle-card" role="dialog" aria-modal="true" aria-label="摆摊大卖结算卡">
        <div class="stb-settle-hd">
          <div class="stb-settle-hd-l">
            <div class="stb-settle-ico">${SVG_ICON.stall}</div>
            <div>
              <div class="stb-settle-kicker">SOLD OUT SETTLEMENT</div>
              <div class="stb-settle-title">${escapeHtml(card.stallLabel)} · 大卖结算</div>
            </div>
          </div>
          <button type="button" class="lz-close" data-act="close" aria-label="关闭">${SVG_ICON.close}</button>
        </div>
        <div class="stb-settle-body">
          <div class="stb-settle-banner">
            <div>
              <div class="stb-settle-rev-lbl">本轮营业总流水（${escapeHtml(card.districtName)}）</div>
              <div class="stb-settle-rev-val">¥${card.roundEarned.toLocaleString()}</div>
              ${card.roundBonus ? `<div class="stb-settle-rev-lbl">含百业奖励 ¥${card.roundBonus} · 奖励免收原料费</div>` : ''}
            </div>
            <span class="lz-badge lz-badge-lime">Lv.${card.level} · 第 ${card.roundIndex} 轮</span>
          </div>
          <div class="stb-settle-grid">
            <div class="stb-settle-stat">
              <div class="stb-settle-stat-k">售出备货总量</div>
              <div class="stb-settle-stat-v">${card.servingsSold} 份（已售罄）</div>
            </div>
            <div class="stb-settle-stat">
              <div class="stb-settle-stat-k">一键补货原料费 (12%)</div>
              <div class="stb-settle-stat-v">¥${card.restockFee.toLocaleString()}</div>
            </div>
            <div class="stb-settle-stat">
              <div class="stb-settle-stat-k">本轮预估净收益</div>
              <div class="stb-settle-stat-v">¥${card.netProfit.toLocaleString()}</div>
            </div>
            <div class="stb-settle-stat">
              <div class="stb-settle-stat-k">当前设备档位</div>
              <div class="stb-settle-stat-v">${escapeHtml(card.levelName)}</div>
            </div>
          </div>
          <div class="stb-settle-curve">
            下轮客流预测：<strong>${escapeHtml(card.nextPeakLabel)}</strong>。主动吆喝揽客或邀请市民光顾可触发 60 秒「爆单翻倍」!
          </div>
        </div>
        <div class="stb-settle-foot">
          ${
            nextTier
              ? `<button type="button" class="lz-btn lz-btn-ghost" data-act="upgrade" ${canAffordUpgrade ? '' : 'disabled'}>
                  ${SVG_ICON.upgrade} 升至 Lv.${nextTier.level} (¥${nextTier.price.toLocaleString()})
                </button>`
              : ''
          }
          <button type="button" class="lz-btn lz-btn-primary" data-act="restock" ${canAffordRestock ? '' : 'disabled'}>
            ${SVG_ICON.refresh} 支付 ¥${card.restockFee.toLocaleString()} 一键补货开张
          </button>
        </div>
      </div>
    `;

    settleRoot.onclick = (e) => {
      const btn = e.target?.closest?.('[data-act]');
      if (!btn) return;
      const act = btn.getAttribute('data-act');
      if (act === 'close') {
        dismissSettlement();
      } else if (act === 'restock') {
        const res = restock(card.vehicleId);
        if (res.ok) hideSettlementModal();
      } else if (act === 'upgrade') {
        const res = upgradeStall(card.vehicleId);
        if (res.ok && activeSettlement) {
          activeSettlement = {
            ...activeSettlement,
            level: res.stallLevel,
            levelName: res.tier.name,
          };
          renderSettlementModal(activeSettlement);
        }
      }
    };

    if (settleRoot.hidden) {
      settleRoot.hidden = false;
      onModalOpenChange?.(true);
    }
  }

  function evaluateCurrentContext() {
    const raw = player?.getActiveStallStatus?.() || null;
    const vehicleId = typeof raw?.vehicleId === 'string' ? raw.vehicleId : null;
    const cfg = vehicleId ? STALL_BUSINESS_CONFIG[vehicleId] || null : null;
    const open = Boolean(raw && raw.active === true && cfg);

    if (!open || !cfg) {
      return {
        open: false,
        vehicleId: null,
        stallLabel: '',
        goodsLabel: '',
        districtName: '',
        level: 1,
        levelName: STALL_UPGRADE_TIERS[0].name,
        levelIncomeMult: 1,
        levelStockMult: 1,
        ratePerMin: 0,
        baseRatePerMin: 0,
        mult: 1,
        locationMult: 1,
        dailyRoundIndex: getCurrentDailyRoundIndex(),
        dailyCurveMult: 1,
        dailyCurveLabel: getDailyPeakCurveInfo(getCurrentDailyRoundIndex()).label,
        earningsMult: 1,
        buffMult: 1,
        luckBuffMult: 1,
        rushMult: 1,
        rushActive: false,
        rushBoostSec: 0,
        isAfkSlowdown: false,
        afkMult: 1,
        afkIdleSec: 0,
        afkStatusLabel: '',
        hasSpeedBuff: false,
        isPulseHotspot: false,
        isCommercialHotspot: false,
        pulseArea: '',
        inRange: false,
        nearStall: false,
        distToStall: 0,
        stockRemaining: 0,
        stockCapacity: 0,
        stockPct: 0,
        soldOut: false,
        roundEarned: 0,
        restockFee: 0,
      };
    }

    const level = getStallLevel(cfg.vehicleId);
    const tier = getStallUpgradeTier(level);
    const inv = getOrInitStallStock(cfg.vehicleId);

    const sx = Number(raw.x);
    const sz = Number(raw.z);
    const hasStallPos = Number.isFinite(sx) && Number.isFinite(sz);
    const pPos = player?.position || null;
    const hasPlayerPos = Boolean(pPos && Number.isFinite(Number(pPos.x)) && Number.isFinite(Number(pPos.z)));
    const distToStall =
      hasStallPos && hasPlayerPos
        ? Math.hypot(Number(pPos.x) - sx, Number(pPos.z) - sz)
        : 0;
    const inRange = distToStall <= STALL_MAX_PLAYER_DIST_M;
    const nearStall = distToStall <= STALL_INTERACT_DIST_M;

    const sampleX = hasStallPos ? sx : hasPlayerPos ? Number(pPos.x) : 0;
    const sampleZ = hasStallPos ? sz : hasPlayerPos ? Number(pPos.z) : 0;
    const districtName = cityPulse?.getDistrictNameAt?.(sampleX, sampleZ) || '百里柳江';

    const isCommercialHotspot = isCommercialDistrict(districtName);
    let locationMult = isCommercialHotspot ? COMMERCIAL_HOTSPOT_MULT : 1.0;

    let isPulseHotspot = false;
    let pulseArea = '';
    const pulseBonus = cityPulse?.getActiveBonusFor?.('stall', { x: sampleX, z: sampleZ }) || null;
    if (pulseBonus && Number(pulseBonus.mult) > 1 && pulseBonus.pulse) {
      const pulse = pulseBonus.pulse;
      const distPulse = Math.hypot(sampleX - Number(pulse.x || 0), sampleZ - Number(pulse.z || 0));
      const inPulseArea = Boolean(
        pulse.area &&
          districtName &&
          (districtName.includes(pulse.area) || pulse.area.includes(districtName))
      );
      if (pulseBonus.isHotspot || distPulse <= PULSE_HOTSPOT_RADIUS_M || inPulseArea) {
        isPulseHotspot = true;
        pulseArea = pulse.area || districtName;
        locationMult = PULSE_HOTSPOT_MULT;
      }
    }

    const dailyRoundIndex = getCurrentDailyRoundIndex();
    const peakInfo = getDailyPeakCurveInfo(dailyRoundIndex);
    const dailyCurveMult = peakInfo.mult;

    const earningsMult = Number(progressStore?.getEarningsMultiplier?.()) || 1;
    const hasSpeedBuff = Number(streetProps?.getActiveBuffs?.()?.speedBoostSec || 0) > 0;
    const speedBuffMult = hasSpeedBuff ? 1.15 : 1.0;
    const rawLuck = typeof getLuckBuffMult === 'function' ? Number(getLuckBuffMult()) : 1;
    const luckBuffMult = Number.isFinite(rawLuck) && rawLuck > 1 ? Math.min(1.35, rawLuck) : 1.0;
    const buffMult = Number((speedBuffMult * luckBuffMult).toFixed(3));
    const rushActive = rushBoostSec > 0.05;
    const rushMult = rushActive ? STALL_SHOUT_BOOST_MULT : 1.0;

    const afkIdleSec = wasOpen ? Math.max(0, simSec - lastActiveSec) : 0;
    const isAfkSlowdown = !inv.soldOut && afkIdleSec > STALL_AFK_IDLE_SEC;
    const afkMult = isAfkSlowdown ? STALL_AFK_OUTPUT_MULT : 1.0;

    const upgradedBaseRate = cfg.ratePerMin * tier.incomeMult;
    const crowdMult = 1 + Math.min(0.28, crowdCount * 0.04);
    const mult = Number((locationMult * dailyCurveMult * earningsMult * buffMult * rushMult * afkMult * crowdMult).toFixed(2));
    const ratePerMin = inv.soldOut ? 0 : Math.max(1, Math.round(upgradedBaseRate * mult));
    const restockFee = computeRestockFee(cfg.vehicleId, inv, Math.max(1, Math.round(upgradedBaseRate * locationMult * dailyCurveMult)));

    const stockPct = inv.stockCapacity > 0
      ? Math.max(0, Math.min(100, Math.round((inv.stockRemaining / inv.stockCapacity) * 100)))
      : 0;

    return {
      open: true,
      vehicleId: cfg.vehicleId,
      stallLabel: cfg.stallLabel,
      goodsLabel: cfg.goodsLabel,
      districtName,
      level,
      levelName: tier.name,
      levelIncomeMult: tier.incomeMult,
      levelStockMult: tier.stockMult,
      stockMinutes: tier.stockMinutes,
      ratePerMin,
      baseRatePerMin: Math.round(upgradedBaseRate),
      rawLv1RatePerMin: cfg.ratePerMin,
      mult,
      locationMult,
      dailyRoundIndex,
      dailyCurveMult,
      dailyCurveLabel: peakInfo.label,
      earningsMult,
      buffMult,
      luckBuffMult,
      rushMult,
      rushActive,
      rushBoostSec: Number(Math.max(0, rushBoostSec).toFixed(1)),
      isAfkSlowdown,
      afkMult,
      afkIdleSec: Math.floor(afkIdleSec),
      afkStatusLabel: isAfkSlowdown ? STALL_AFK_STATUS_LABEL : '',
      hasSpeedBuff,
      isPulseHotspot,
      isCommercialHotspot,
      pulseArea,
      inRange,
      nearStall,
      distToStall,
      stockRemaining: Math.max(0, Math.ceil(inv.stockRemaining)),
      stockCapacity: inv.stockCapacity,
      stockPct,
      soldOut: inv.soldOut,
      roundEarned: inv.roundEarned,
      roundBonus: inv.roundBonus,
      restockFee,
      stallX: sampleX,
      stallZ: sampleZ,
      crowdCount,
    };
  }

  function triggerSoldOutSettlement(ctx, inv) {
    inv.stockRemaining = 0;
    inv.soldOut = true;
    activeCustomerPrompt = null;
    hideOrderCard();
    syncNpcStallAttraction(false, NaN, NaN, 0);
    const nextRoundIdx = ctx.dailyRoundIndex + 1;
    const nextPeak = getDailyPeakCurveInfo(nextRoundIdx);
    const restockFee = computeRestockFee(ctx.vehicleId, inv, ctx.ratePerMin || ctx.baseRatePerMin);
    const card = {
      vehicleId: ctx.vehicleId,
      borrowed: Boolean(trades?.isBorrowed(ctx.vehicleId)),
      stallLabel: ctx.stallLabel,
      level: ctx.level,
      levelName: ctx.levelName,
      districtName: ctx.districtName,
      roundIndex: ctx.dailyRoundIndex,
      roundEarned: inv.roundEarned + inv.roundBonus,
      roundBonus: inv.roundBonus,
      servingsSold: inv.stockCapacity,
      ordersServed: ordersServedRound,
      bestServeCombo,
      restockFee,
      netProfit: Math.max(0, inv.roundEarned + inv.roundBonus - restockFee),
      nextRoundIndex: nextRoundIdx,
      nextPeakMult: nextPeak.mult,
      nextPeakLabel: nextPeak.label,
      timestamp: Date.now(),
    };
    activeSettlement = card;
    sound?.playQuestStepDone?.();
    hud?.toast?.(`${ctx.stallLabel}本轮备货售罄大卖！总流水 ¥${card.roundEarned}（现做 ${ordersServedRound} 单），补货费 ¥${restockFee}`, 4200);
    try {
      onSoldOut?.(card);
    } catch (err) {
      console.warn('[StreetStallBusiness] onSoldOut callback error:', err);
    }
    renderSettlementModal(card);
    emitStateListeners();
  }

  function recordServingProgress() {
    progressStore?.addXp?.(6, 'stall_order');
    progressStore?.recordDailyBountyProgress?.('stall', 1);
  }

  function serveOrder(slot = -1) {
    if (disposed) return { ok: false, error: '摆摊系统未启用' };
    const ctx = evaluateCurrentContext();
    if (!ctx.open || !ctx.vehicleId || ctx.soldOut) {
      return { ok: false, error: '当前摊位未营业或已售罄' };
    }
    if (!activeCustomerPrompt || activeCustomerPrompt.vehicleId !== ctx.vehicleId) {
      return { ok: false, error: '暂无待出餐的街坊急单' };
    }
    if (ctx.distToStall > STALL_ORDER_PROMPT_DIST_M) {
      hud?.toast?.('请靠近摊位后再现做上餐！', 2200);
      return { ok: false, error: '距离摊位过远' };
    }

    const ord = activeCustomerPrompt;
    if (slot !== -1 && !ord.trade?.stock[slot]) return { ok: false, error: '该配料已用完' };
    activeCustomerPrompt = null;
    hideOrderCard();
    markPlayerActivity({ silentRecover: true });

    serveCombo += 1;
    if (serveCombo > bestServeCombo) bestServeCombo = serveCombo;
    ordersServedRound += 1;

    const inv = getOrInitStallStock(ctx.vehicleId);
    const tip = Math.max(8, Math.round(Number(ord.tipCoins) || 14));
    inv.stockRemaining = Math.max(0, inv.stockRemaining - (ord.trade?.plan.units || ORDER_STOCK_CONSUME));
    inv.roundEarned += tip;
    inv.servingsSold = Math.min(inv.stockCapacity, Math.round(inv.stockCapacity - inv.stockRemaining));
    totalEarnedSession += tip;

    progressStore?.addCoins?.(tip, `stall_order:${ctx.vehicleId}`);
    // 完成每日悬赏会立即上传档案。定制单先等钱包回执，避免用上一版余额抢先存档。
    if (ord.trade && trades) trades.serveCustomer(ord.trade, slot, tip, recordServingProgress);
    else recordServingProgress();

    if (player?.mode === 'foot') {
      try {
        player.playEmote?.('wave');
      } catch {
        /* ignore */
      }
    }

    const triggeredRush = serveCombo === 1 || serveCombo % 3 === 0;
    if (triggeredRush) {
      rushBoostSec = STALL_SHOUT_BOOST_SEC;
      rushSource = 'customer_order';
      sound?.playQuestStepDone?.();
    } else {
      sound?.playCoinChime?.();
    }

    const comboTag = serveCombo >= 2 ? ` · ${serveCombo}连击` : '';
    const rushNote = triggeredRush ? ` · 触发 60 秒爆单 ×${STALL_SHOUT_BOOST_MULT.toFixed(1)}！` : '';
    if (!ord.trade) hud?.toast?.(`已上餐「${ord.dishName}」给${ord.customerName}！小费 +¥${tip}${comboTag}${rushNote}`, 3000);

    // 下一单间隔随人流/爆单加快，保持紧凑节奏
    const paceFactor = ord.trade?.busy ? 0.52 : crowdCount >= 2 || rushBoostSec > 0 ? 0.72 : 1.0;
    const interval = ORDER_SPAWN_MIN_SEC + Math.random() * (ORDER_SPAWN_MAX_SEC - ORDER_SPAWN_MIN_SEC);
    orderPromptTimerSec = Math.max(6, interval * paceFactor * (ord.trade?.plan.interval || 1));

    if (inv.stockRemaining <= 0.01) {
      triggerSoldOutSettlement(ctx, inv);
    } else {
      emitStateListeners();
    }
    return {
      ok: true,
      tipCoins: tip,
      serveCombo,
      dishName: ord.dishName,
      triggeredRush,
    };
  }

  function triggerShoutBoost({ source = 'shout', visitorName = '' } = {}) {
    if (disposed) return { ok: false, error: '摆摊系统未启用' };
    const ctx = evaluateCurrentContext();
    if (!ctx.open || !ctx.vehicleId) {
      return { ok: false, error: '请先展开创业摆摊车再吆喝揽客' };
    }
    if (ctx.soldOut) {
      return { ok: false, error: '当前备货已售罄，请先补货再吆喝' };
    }
    const isVisitor = source === 'visitor';
    const isOrder = source === 'customer_order' && activeCustomerPrompt && activeCustomerPrompt.vehicleId === ctx.vehicleId;
    if (!isVisitor && !isOrder) {
      if (!ctx.inRange) {
        return { ok: false, error: '请回到摊位附近再吆喝揽客' };
      }
      if (shoutCooldownSec > 0.5) {
        const waitSec = Math.ceil(shoutCooldownSec);
        hud?.toast?.(`嗓子休息中，${waitSec} 秒后可再次吆喝揽客`, 2200);
        return { ok: false, error: `${waitSec} 秒后可再次吆喝`, cooldownSec: waitSec };
      }
      shoutCooldownSec = SHOUT_MANUAL_COOLDOWN_SEC;
    }

    markPlayerActivity({ silentRecover: true });
    rushBoostSec = STALL_SHOUT_BOOST_SEC;
    rushSource = isVisitor ? 'visitor' : isOrder ? 'customer_order' : 'shout';
    if (isOrder) {
      activeCustomerPrompt = null;
      hideOrderCard();
      orderPromptTimerSec = ORDER_SPAWN_MIN_SEC;
    }

    sound?.playQuestStepDone?.();
    const cfg = STALL_BUSINESS_CONFIG[ctx.vehicleId];
    const multTag = `×${STALL_SHOUT_BOOST_MULT.toFixed(1)}`;
    if (isVisitor) {
      const guest = String(visitorName || '热心市民').trim();
      hud?.toast?.(`市民「${guest}」光顾了${ctx.stallLabel}！触发 60 秒「爆单加倍」${multTag}`, 3200);
    } else if (isOrder) {
      hud?.toast?.(`响应街坊点单成功！${ctx.stallLabel}进入 60 秒「爆单加倍」${multTag}`, 3000);
    } else {
      const lines = cfg?.shoutLines || ['开张大吉，欢迎光临！'];
      const line = lines[Math.floor(Math.random() * lines.length)];
      hud?.toast?.(`「${line}」触发 60 秒「爆单加倍」${multTag}！`, 3200);
    }
    emitStateListeners();
    return { ok: true, rushBoostSec, mult: STALL_SHOUT_BOOST_MULT, source: rushSource };
  }

  function notifyCustomerVisit({ visitorId = '', visitorName = '热心市民' } = {}) {
    return triggerShoutBoost({ source: 'visitor', visitorId, visitorName });
  }

  function restock(vehicleIdArg = null) {
    if (disposed) return { ok: false, error: '摆摊系统未启用' };
    const ctx = evaluateCurrentContext();
    const vid = vehicleIdArg || ctx.vehicleId || lastVehicleId;
    if (!vid || !STALL_BUSINESS_CONFIG[vid]) {
      return { ok: false, error: '未找到可补货的摆摊车' };
    }
    const inv = getOrInitStallStock(vid);
    if (!inv.soldOut && inv.stockRemaining >= inv.stockCapacity * 0.85) {
      return { ok: false, error: '当前备货充足，无需补货' };
    }

    const lv = getStallLevel(vid);
    const tier = getStallUpgradeTier(lv);
    const cfg = STALL_BUSINESS_CONFIG[vid];
    const estRate = Math.round(cfg.ratePerMin * tier.incomeMult * (ctx.open ? ctx.locationMult * ctx.dailyCurveMult : 1));
    const fee = computeRestockFee(vid, inv, estRate);

    const infinite = Boolean(progressStore?.isInfiniteCoins?.());
    if (!infinite && progressStore?.spendCoins) {
      const spent = progressStore.spendCoins(fee, `stall_restock:${vid}`);
      if (!spent?.ok) {
        const msg = spent?.error || `柳币不足，补货需 ¥${fee}`;
        hud?.toast?.(msg, 2600);
        return { ok: false, error: msg, restockFee: fee };
      }
    }

    if (inv.soldOut) {
      ensureDailyFresh();
      dailyRec.completedRounds += 1;
      writeDailyRecord(dailyRec);
    }

    inv.stockCapacity = computeStockCapacity(vid, lv);
    inv.stockRemaining = inv.stockCapacity;
    inv.roundEarned = 0;
    inv.roundBonus = 0;
    inv.servingsSold = 0;
    inv.soldOut = false;
    ordersServedRound = 0;
    serveCombo = 0;
    activeSettlement = null;
    hideSettlementModal();
    markPlayerActivity({ silentRecover: true });

    sound?.playCoinChime?.();
    const nextRound = getCurrentDailyRoundIndex();
    const nextCurve = getDailyPeakCurveInfo(nextRound);
    hud?.toast?.(`${cfg.stallLabel}补货完成（原料费 ¥${fee}）· ${nextCurve.label}`, 3000);
    emitStateListeners();
    return {
      ok: true,
      vehicleId: vid,
      restockFee: fee,
      stockCapacity: inv.stockCapacity,
      dailyRoundIndex: nextRound,
      dailyCurveMult: nextCurve.mult,
    };
  }

  function upgradeStall(vehicleIdArg = null) {
    if (disposed) return { ok: false, error: '摆摊系统未启用' };
    const ctx = evaluateCurrentContext();
    const vid = vehicleIdArg || ctx.vehicleId || lastVehicleId;
    if (!vid || !STALL_BUSINESS_CONFIG[vid]) {
      return { ok: false, error: '请选择创业摆摊车进行升级' };
    }
    if (trades?.isBorrowed(vid)) return { ok: false, error: '帮摊期间不能升级借用的设备' };
    if (!progressStore?.upgradeStallLevel) {
      return { ok: false, error: '档案模块不支持摆摊升级' };
    }
    const res = progressStore.upgradeStallLevel(vid);
    if (!res?.ok) {
      if (res?.error) hud?.toast?.(res.error, 2600);
      return res;
    }
    const inv = getOrInitStallStock(vid);
    markPlayerActivity({ silentRecover: true });
    sound?.playQuestStepDone?.();
    hud?.toast?.(
      `${STALL_BUSINESS_CONFIG[vid].stallLabel}已升至 ${res.tier.name}！产速 +${Math.round((res.tier.incomeMult - 1) * 100)}% · 备货 +${Math.round((res.tier.stockMult - 1) * 100)}%`,
      3400
    );
    try {
      onUpgrade?.({ vehicleId: vid, stallLevel: res.stallLevel, tier: res.tier, stockCapacity: inv.stockCapacity });
    } catch (err) {
      console.warn('[StreetStallBusiness] onUpgrade callback error:', err);
    }
    emitStateListeners();
    return res;
  }

  function dismissSettlement() {
    hideSettlementModal();
  }

  function openSettlementCard() {
    if (activeSettlement) {
      renderSettlementModal(activeSettlement);
      return true;
    }
    return false;
  }

  // 独立 [Q] 键摆摊手动上餐提示（完全独立于 [F] 钓鱼/申请上车/NPC对话，且与 18m 急单半径 100% 对齐）
  function getServePrompt() {
    if (disposed) return null;
    const ctx = evaluateCurrentContext();
    if (!ctx.open || ctx.soldOut || !ctx.inRange) return null;
    if (!activeCustomerPrompt || activeCustomerPrompt.vehicleId !== ctx.vehicleId) return null;
    const inServeRange = ctx.distToStall <= STALL_ORDER_PROMPT_DIST_M;
    const remSec = Math.max(1, Math.ceil(activeCustomerPrompt.expiresInSec));
    if (!inServeRange) {
      return {
        key: STALL_SERVE_KEY,
        ready: false,
        outOfRange: true,
        orderId: activeCustomerPrompt.id,
        dishName: activeCustomerPrompt.dishName,
        customerName: activeCustomerPrompt.customerName,
        tipCoins: activeCustomerPrompt.tipCoins,
        expiresInSec: remSec,
        label: `靠近摊位上餐：${activeCustomerPrompt.dishName}（距摊 ${Math.ceil(ctx.distToStall)}m）`,
        sub:
          typeof document !== 'undefined' && document.body?.classList?.contains('lz-touch-active')
            ? `回到摊位 ${STALL_ORDER_PROMPT_DIST_M}m 内点击上餐 · 剩余 ${remSec}s`
            : `回到摊位 ${STALL_ORDER_PROMPT_DIST_M}m 内按 ${STALL_SERVE_KEY} 现做上餐 · 剩余 ${remSec}s`,
      };
    }
    return {
      key: STALL_SERVE_KEY,
      ready: true,
      outOfRange: false,
      orderId: activeCustomerPrompt.id,
      dishName: activeCustomerPrompt.dishName,
      customerName: activeCustomerPrompt.customerName,
      tipCoins: activeCustomerPrompt.tipCoins,
      expiresInSec: remSec,
      label: `现做上餐：${activeCustomerPrompt.dishName}（+¥${activeCustomerPrompt.tipCoins} · ${remSec}s）`,
      sub: `${activeCustomerPrompt.customerName}等待中 · 剩余 ${remSec}s${serveCombo > 0 ? ` · ${serveCombo}连击` : ''}`,
    };
  }

  function handleServeInteract() {
    if (disposed) return false;
    return Boolean(serveOrder()?.ok);
  }

  // 主 [F] 键仅处理摊位大卖补货与热情吆喝；手动上餐已完全拆分为独立 [Q] 键
  function getInteractPrompt() {
    if (disposed) return null;
    const ctx = evaluateCurrentContext();
    if (!ctx.open || !ctx.nearStall) return null;
    if (ctx.soldOut) {
      return {
        key: 'F',
        label: `大卖补货（¥${ctx.restockFee}）`,
        sub: `${ctx.stallLabel}备货已售罄 · 一键补货开下一轮`,
      };
    }
    if (shoutCooldownSec <= 0.5 && !ctx.rushActive) {
      return {
        key: 'F',
        label: '热情吆喝 · 60秒爆单翻倍',
        sub: `${ctx.stallLabel} Lv.${ctx.level} · 余货 ${ctx.stockPct}%`,
      };
    }
    return null;
  }

  function handleInteract() {
    if (disposed) return false;
    const ctx = evaluateCurrentContext();
    if (!ctx.open || !ctx.nearStall) return false;
    if (ctx.isAfkSlowdown) {
      markPlayerActivity();
    }
    if (ctx.soldOut) {
      if (activeSettlement) {
        renderSettlementModal(activeSettlement);
      } else {
        restock(ctx.vehicleId);
      }
      return true;
    }
    if (shoutCooldownSec <= 0.5 && !ctx.rushActive) {
      return triggerShoutBoost({ source: 'shout' }).ok;
    }
    return false;
  }

  function getUpgradeInfo(vehicleIdArg = null) {
    const ctx = evaluateCurrentContext();
    const vid = vehicleIdArg || ctx.vehicleId || 'nightvan';
    const curLv = getStallLevel(vid);
    const curTier = getStallUpgradeTier(curLv);
    const nextTier = curLv < 5 ? getStallUpgradeTier(curLv + 1) : null;
    return {
      vehicleId: vid,
      level: curLv,
      maxLevel: 5,
      currentTier: curTier,
      nextTier,
      tiers: STALL_UPGRADE_TIERS,
    };
  }

  let pollAccum = 0;
  const STALL_POLL_INTERVAL_SEC = 0.35; // ~3Hz 节流

  function update(dt) {
    if (disposed) return;
    const step = Math.min(0.25, Math.max(0, Number(dt) || 0));
    simSec += step;

    if (rushBoostSec > 0) {
      rushBoostSec = Math.max(0, rushBoostSec - step);
      if (rushBoostSec <= 0) rushSource = '';
    }
    if (shoutCooldownSec > 0) {
      shoutCooldownSec = Math.max(0, shoutCooldownSec - step);
    }
    if (activeCustomerPrompt) {
      activeCustomerPrompt.expiresInSec -= step;
      if (activeCustomerPrompt.expiresInSec <= 0) {
        if (activeCustomerPrompt.trade) trades?.dismissCustomer();
        orderPromptTimerSec = ORDER_SPAWN_MIN_SEC;
        const missedDish = activeCustomerPrompt.dishName || '急单';
        activeCustomerPrompt = null;
        hideOrderCard();
        if (serveCombo > 0) {
          serveCombo = 0;
          hud?.toast?.(`街坊等不及「${missedDish}」走啦，出餐连击已归零`, 2400);
        }
        emitStateListeners();
      } else {
        syncOrderCardDom();
      }
    }

    pollAccum += step;
    if (pollAccum < STALL_POLL_INTERVAL_SEC) return;
    const elapsedStep = pollAccum;
    pollAccum = 0;

    // 先采样玩家位移心跳（移动 > 1.5m 立即刷新活跃时间并恢复客流）
    const pPosNow = player?.position || null;
    if (pPosNow && Number.isFinite(Number(pPosNow.x)) && Number.isFinite(Number(pPosNow.z))) {
      const px = Number(pPosNow.x);
      const pz = Number(pPosNow.z);
      if (!hasMoveAnchor) {
        lastMoveX = px;
        lastMoveZ = pz;
        hasMoveAnchor = true;
      } else if (Math.hypot(px - lastMoveX, pz - lastMoveZ) > STALL_AFK_MOVE_RESET_M) {
        markPlayerActivity();
      }
    }

    const ctx = evaluateCurrentContext();

    if (!ctx.open) {
      if (wasOpen) {
        if (activeCustomerPrompt?.trade) trades?.dismissCustomer();
        wasOpen = false;
        lastVehicleId = null;
        tickAccum = 0;
        awayWarned = false;
        wasAfkSlowdown = false;
        hasMoveAnchor = false;
        activeCustomerPrompt = null;
        serveCombo = 0;
        hideOrderCard();
        hideSettlementModal();
        syncNpcStallAttraction(false, NaN, NaN, 0);
        emitStateListeners();
      }
      return;
    }

    const inv = getOrInitStallStock(ctx.vehicleId);
    syncNpcStallAttraction(!inv.soldOut, ctx.stallX, ctx.stallZ, ctx.level);

    if (!wasOpen || lastVehicleId !== ctx.vehicleId) {
      wasOpen = true;
      lastVehicleId = ctx.vehicleId;
      tickAccum = 0;
      awayWarned = false;
      wasAfkSlowdown = false;
      markPlayerActivity({ silentRecover: true });
      orderPromptTimerSec = trades?.hasReservation() ? Math.max(2.75, 6 - trades.lastServeAgoSec()) : 6.0;
      activeCustomerPrompt = null;
      serveCombo = 0;
      hideOrderCard();
      if (inv.soldOut) {
        hud?.toast?.(`${ctx.stallLabel}备货已售罄，请支付 ¥${ctx.restockFee} 一键补货开张`, 3200);
      } else {
        const zoneCue = ctx.isPulseHotspot
          ? `命中「${ctx.pulseArea || ctx.districtName}」全城摆摊热点 ×${PULSE_HOTSPOT_MULT.toFixed(2)}`
          : ctx.isCommercialHotspot
            ? `「${ctx.districtName}」旺铺热区 ×${COMMERCIAL_HOTSPOT_MULT.toFixed(2)}`
            : `当前片区「${ctx.districtName}」`;
        hud?.toast?.(
          `${ctx.stallLabel} Lv.${ctx.level} 已开张！${zoneCue} · 预计 ¥${ctx.ratePerMin}/分（余货 ${ctx.stockPct}%）`,
          3400
        );
      }
      emitStateListeners();
    }

    if (inv.soldOut) {
      return;
    }

    if (ctx.isAfkSlowdown && !wasAfkSlowdown) {
      wasAfkSlowdown = true;
      hud?.toast?.(`${ctx.stallLabel}${STALL_AFK_STATUS_LABEL}（当前效率 ×${STALL_AFK_OUTPUT_MULT.toFixed(2)}）`, 3600);
      emitStateListeners();
    }

    if (!ctx.inRange) {
      if (!awayWarned) {
        awayWarned = true;
        hud?.toast?.(`离开${ctx.stallLabel}超过 45 米，请回到摊位附近继续收款`, 2600);
      }
      return;
    }
    awayWarned = false;

    // 玩家留在摊位 18m 内时周期触发街坊实时现做急单（独立按 Q 或点击上餐赚小费+连击+爆单，绝不与 F 键冲突）
    if (ctx.distToStall <= STALL_ORDER_PROMPT_DIST_M && !activeCustomerPrompt) {
      orderPromptTimerSec -= elapsedStep;
      if (orderPromptTimerSec <= 0) {
        spawnCustomerOrder(ctx);
      }
    }

    tickAccum += elapsedStep;
    while (tickAccum >= STALL_TICK_INTERVAL_SEC) {
      tickAccum -= STALL_TICK_INTERVAL_SEC;
      if (inv.soldOut) break;

      const earned = Math.max(1, Math.round((ctx.baseRatePerMin / 6) * ctx.mult));
      const ticksPerRound = Math.max(1, Math.round((ctx.stockMinutes || 16) * (60 / STALL_TICK_INTERVAL_SEC)));
      const consumeUnits = inv.stockCapacity / ticksPerRound;

      inv.stockRemaining = Math.max(0, inv.stockRemaining - consumeUnits);
      inv.roundEarned += earned;
      inv.servingsSold = Math.min(inv.stockCapacity, Math.round(inv.stockCapacity - inv.stockRemaining));
      totalEarnedSession += earned;

      progressStore?.addCoins?.(earned, `stall:${ctx.vehicleId}`);
      progressStore?.addXp?.(ctx.isAfkSlowdown ? 1 : STALL_XP_PER_TICK);
      sound?.playCoinChime?.();

      const locBadge = ctx.isPulseHotspot
        ? `${ctx.pulseArea || ctx.districtName}热点`
        : ctx.isCommercialHotspot
          ? `${ctx.districtName}热区`
          : ctx.districtName;
      const rushTag = ctx.rushActive ? ` · 爆单 ×${STALL_SHOUT_BOOST_MULT.toFixed(1)}` : '';
      const afkTag = ctx.isAfkSlowdown ? ' · 客流放缓' : '';
      const buffNote = ctx.hasSpeedBuff ? ' · 能量饮' : '';
      const remPct = Math.max(0, Math.round((inv.stockRemaining / inv.stockCapacity) * 100));
      hud?.toast?.(`${ctx.stallLabel}收款 +¥${earned}（${locBadge}${rushTag}${afkTag}${buffNote} · 余货 ${remPct}%）`, 2300);

      const evt = {
        vehicleId: ctx.vehicleId,
        stallLabel: ctx.stallLabel,
        level: ctx.level,
        districtName: ctx.districtName,
        earned,
        mult: ctx.mult,
        locationMult: ctx.locationMult,
        dailyCurveMult: ctx.dailyCurveMult,
        rushActive: ctx.rushActive,
        isAfkSlowdown: ctx.isAfkSlowdown,
        afkMult: ctx.afkMult,
        ratePerMin: ctx.ratePerMin,
        stockRemaining: Math.ceil(inv.stockRemaining),
        stockCapacity: inv.stockCapacity,
        stockPct: remPct,
        roundEarned: inv.roundEarned,
        totalEarnedSession,
        timestamp: Date.now(),
      };
      for (const fn of payoutListeners) {
        try {
          fn(evt);
        } catch (err) {
          console.warn('[StreetStallBusiness] payout listener error:', err);
        }
      }

      // 检测本轮备货是否售罄 → 弹出「大卖结算卡」
      if (inv.stockRemaining <= 0.01) {
        triggerSoldOutSettlement(ctx, inv);
        break;
      }
    }
  }

  function getState() {
    const ctx = evaluateCurrentContext();
    return {
      open: ctx.open,
      borrowed: Boolean(trades?.isBorrowed(ctx.vehicleId)),
      vehicleId: ctx.vehicleId,
      stallLabel: ctx.stallLabel,
      goodsLabel: ctx.goodsLabel,
      districtName: ctx.districtName,
      level: ctx.level,
      levelName: ctx.levelName,
      levelIncomeMult: ctx.levelIncomeMult,
      levelStockMult: ctx.levelStockMult,
      ratePerMin: ctx.ratePerMin,
      baseRatePerMin: ctx.baseRatePerMin,
      mult: ctx.mult,
      locationMult: ctx.locationMult,
      dailyRoundIndex: ctx.dailyRoundIndex,
      dailyCurveMult: ctx.dailyCurveMult,
      dailyCurveLabel: ctx.dailyCurveLabel,
      rushActive: ctx.rushActive,
      rushBoostSec: ctx.rushBoostSec,
      shoutBoostSec: ctx.rushBoostSec,
      isAfkSlowdown: ctx.isAfkSlowdown,
      afkMult: ctx.afkMult,
      afkIdleSec: ctx.afkIdleSec,
      afkStatusLabel: ctx.afkStatusLabel,
      shoutCooldownSec: Math.ceil(shoutCooldownSec),
      canShout: Boolean(ctx.open && !ctx.soldOut && ctx.inRange && shoutCooldownSec <= 0.5),
      customerPrompt: activeCustomerPrompt ? { ...activeCustomerPrompt } : null,
      activeOrder: activeCustomerPrompt ? { ...activeCustomerPrompt } : null,
      serveCombo,
      bestServeCombo,
      ordersServedRound,
      crowdCount,
      specialtyMenu: ctx.vehicleId ? getUnlockedMenu(ctx.vehicleId, ctx.level) : [],
      stockRemaining: ctx.stockRemaining,
      stockCapacity: ctx.stockCapacity,
      stockPct: ctx.stockPct,
      soldOut: ctx.soldOut,
      roundEarned: ctx.roundEarned + (ctx.roundBonus || 0),
      roundBonus: ctx.roundBonus || 0,
      restockFee: ctx.restockFee,
      restockCost: ctx.restockFee,
      settlementCard: activeSettlement ? { ...activeSettlement } : null,
      inRange: ctx.inRange,
      nearStall: ctx.nearStall,
      totalEarnedSession,
      nextTickSec: ctx.open && !ctx.soldOut ? Number(Math.max(0, STALL_TICK_INTERVAL_SEC - tickAccum).toFixed(1)) : 0,
    };
  }

  function onPayout(fn) {
    if (typeof fn !== 'function') return () => {};
    payoutListeners.add(fn);
    return () => payoutListeners.delete(fn);
  }

  function onStateChange(fn) {
    if (typeof fn !== 'function') return () => {};
    stateListeners.add(fn);
    return () => stateListeners.delete(fn);
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    wasOpen = false;
    lastVehicleId = null;
    tickAccum = 0;
    activeCustomerPrompt = null;
    activeSettlement = null;
    syncNpcStallAttraction(false, NaN, NaN, 0);
    if (orderCardEl) {
      hideOrderCard();
      orderCardEl.remove();
      orderCardEl = null;
      orderCardRefs = null;
      lastOrderCardStateSig = '';
    }
    if (settleRoot) {
      settleRoot.remove();
      settleRoot = null;
    }
    payoutListeners.clear();
    stateListeners.clear();
  }

  return {
    config: STALL_BUSINESS_CONFIG,
    specialtyMenus: STALL_SPECIALTY_MENUS,
    serveKey: STALL_SERVE_KEY,
    serveKeyCode: STALL_SERVE_KEY_CODE,
    update,
    getState,
    getUpgradeInfo,
    getServePrompt,
    handleServeInteract,
    getInteractPrompt,
    handleInteract,
    serveOrder,
    triggerShoutBoost,
    notifyCustomerVisit,
    bindTrades(api) { trades = api; },
    inviteTradeCustomer(lastServeAgoSec) {
      if (wasOpen && !activeCustomerPrompt) {
        orderPromptTimerSec = Math.min(orderPromptTimerSec, Math.max(2.75, 6 - lastServeAgoSec));
      }
    },
    releaseTradeOrder() {
      if (!activeCustomerPrompt?.trade) return;
      activeCustomerPrompt.trade = null;
      lastOrderCardStateSig = '';
      hideOrderCard();
    },
    syncTradeOrder(queue) {
      const prompt = activeCustomerPrompt;
      const order = queue?.order;
      if (!prompt?.trade || prompt.vehicleId !== queue?.vehicle || !order || prompt.trade.turn !== order.turn) return;
      // 调价与换场可能刚好赶在顾客到店前，报价和配料以到店时服务端记录为准。
      const previous = prompt.trade;
      if (previous.index === order.index && previous.plan.label === order.plan.label && previous.wanted === order.wanted &&
          previous.extra === order.extra && previous.trend === order.trend && previous.request === order.request &&
          previous.stock.every((v, i) => v === order.stock[i])) return;
      prompt.trade = order;
      prompt.customerName = order.customerName;
      prompt.tipCoins = Math.max(8, Math.round(prompt.baseTip * order.plan.tip));
      prompt.expiresInSec = Math.min(order.plan.ttl, prompt.expiresInSec + order.plan.ttl - prompt.totalSec);
      prompt.totalSec = order.plan.ttl;
      if (orderCardRefs) delete orderCardRefs.prep.dataset.order;
      lastOrderCardStateSig = '';
      syncOrderCardDom();
    },
    // 柳币已经随回执入账，这里只对齐营业报表，不重复入账，也不把街坊谢礼计入原料成本。
    recordTradeBonus({ vehicle, coins }) {
      const inv = stallInventoryByVehicle.get(vehicle);
      if (!inv || !coins) return;
      inv.roundBonus += coins;
      totalEarnedSession += coins;
      if (inv.soldOut && activeSettlement?.vehicleId === vehicle) {
        activeSettlement.roundBonus += coins;
        activeSettlement.roundEarned += coins;
        activeSettlement.netProfit = Math.max(0, activeSettlement.roundEarned - activeSettlement.restockFee);
        if (settleRoot && !settleRoot.hidden) renderSettlementModal(activeSettlement);
      }
      emitStateListeners();
    },
    setNpcSystem(sys) {
      npcRef = sys || null;
    },
    restock,
    upgradeStall,
    openSettlementCard,
    dismissSettlement,
    onPayout,
    onStateChange,
    dispose,
  };
}
