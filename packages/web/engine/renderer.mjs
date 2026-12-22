/**
 * Antigravity Pixel Office v0.4 — Compact Sidecar-Optimized Pure Pixel-Art Engine
 * Upgrades:
 * - Zero clipping: multi-tile furniture footprints + strict chair/avatar/desk & sofa/avatar/table depth pairing
 * - 100% two-feet-planted standing idle (including designer headphones groove & mascot_bear — ZERO walk-frame freezes!)
 * - Distinct dev_worker-standard compact Seated Typing (*_sit.png) vs Relaxed Sofa Lounge (*_sofa.png)
 * - Professional English role IDs below characters (tech_lead, pair_executor, pm_monitor, designer, researcher, qa_tester, dev_worker)
 * - Dedicated slacking scenario for every character + vertical bubble anti-overlap + smooth Follow-Active camera!
 */
import { findPath } from './astar.mjs';
import { drawFurnitureItem, drawOfficeShell, getTimeMood, PROP_FILES } from './furniture-draw.mjs';
import { deltaToDirRow, gridToScreen } from './iso.mjs';
import {
  BEAR_WAYPOINTS,
  buildBlockedSet,
  FURNITURE,
  MAP_H,
  MAP_W,
  OFFICE_CAT_POS,
  ROLE_ALLOWED_SLACK_SPOTS,
  ROLE_PREFERRED_SLACK,
  ROLE_TO_STATION,
  SLACK_SPOTS,
  SPARE_STATIONS,
  STATIONS,
} from './map-kairosoft.mjs';
import { SocialDirector } from './social-director.mjs';

const ROLES_WITH_POSES = ['tech_lead', 'pair_executor', 'pm_monitor', 'designer', 'researcher', 'qa_tester', 'dev_worker'];

const SPRITE_FILES = {
  tech_lead_walk: 'tech_lead_walk4.png',
  tech_lead_idle: 'tech_lead_idle.png',
  pair_executor_walk: 'pair_executor_walk4.png',
  pair_executor_idle: 'pair_executor_idle.png',
  pm_monitor_walk: 'pm_monitor_walk4.png',
  pm_monitor_idle: 'pm_monitor_idle.png',
  designer_walk: 'designer_walk4.png',
  designer_idle: 'designer_idle.png',
  designer_headphones: 'designer_headphones.png',
  designer_headphones_stand: 'designer_headphones_stand.png',
  researcher_walk: 'researcher_walk4.png',
  researcher_idle: 'researcher_idle.png',
  qa_tester_walk: 'qa_tester_walk4.png',
  qa_tester_idle: 'qa_tester_idle.png',
  dev_worker_walk: 'dev_worker_walk4.png',
  dev_worker_idle: 'dev_worker_idle.png',
  mascot_bear_walk: 'mascot_bear_walk4.png',
  mascot_bear_idle: 'mascot_bear_idle.png',
  mascot_bear_stand: 'mascot_bear_stand.png',
  tech_lead_coffee: 'tech_lead_coffee.png',
  dev_worker_coffee: 'dev_worker_coffee.png',
  researcher_read: 'researcher_read.png',
  qa_tester_pet: 'qa_tester_pet.png',
  office_cat_sit: 'office_cat_sit.png',
  office_cat_sleep: 'office_cat_sleep.png',
};

for (const role of ROLES_WITH_POSES) {
  SPRITE_FILES[`${role}_stand`] = `${role}_stand.png`;
  SPRITE_FILES[`${role}_sit`] = `${role}_sit.png`;
  SPRITE_FILES[`${role}_sofa`] = `${role}_sofa.png`;
}

const POKE_LINES = {
  pair_executor: ['西装不能乱，全局调度稳得很！', '正准备拆下一个子任务~', '沙发歇会，马上拍板下一版方案！'],
  tech_lead: ['收到，立刻 2 倍速落地！', '这杯手冲喝完立马跑通所有单测！', '白板推演完毕，准备冲刺！'],
  researcher: ['翻到关键源码了！', '这份文档我已经倒背如流。', '老板喝茶，调研报告马上好！'],
  qa_tester: ['正在盯紧每一个按钮！', '放心，一个报错都逃不掉！', '撸完橘猫马上跑回归测试！'],
  designer: ['别催，我在找氛围感 🎵', '极简就是最高级的克制。', '这首 Beat 听完就出神图！'],
  dev_worker: ['老板好！刚刚在看性能监控！(切屏)', '绝对没有玩贪吃蛇！', '这就重构完提 PR！'],
  pm_monitor: ['看板全部绿灯，没人摸鱼！', '进度汇报已经同步好啦~', '这杯奶茶喝完就拉对齐会！'],
  mascot_bear: ['Yo! 全场气氛交给我！🐻', '今天也是满分交付日！🔥', '要不要去跟设计师碰个拳？'],
  office_cat: ['喵~ 这台复古主机暖呼呼的 🧡', '呼噜呼噜... (拒绝加班)', '喵！(蹭了蹭你的裤脚)'],
};

const WHITEBOARD_JOKES = [
  '📅 今日宜：重构代码 · 忌：周五上线',
  '🧠 没写注释的代码都是核心加密资产',
  '💡 能跑的代码千万别手贱乱动!',
  '⚡ 写完这行就下班（第 18 次）',
  '☕ 咖啡因转代码效率：99.8%',
  '🔥 Bug 只要不复现，它就不存在',
];

export class PixelOfficeRenderer {
  constructor(canvas, {
    spriteBaseUrl = '/themes/kairosoft-retro/sprites',
    propsBaseUrl = '/themes/kairosoft-retro/props',
    fetchAsset = null,
    widgetMode = false,
    onSelectActor = null,
    onZoomChange = null,
  } = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.spriteBaseUrl = spriteBaseUrl;
    this.propsBaseUrl = propsBaseUrl;
    this.fetchAsset = fetchAsset;
    this.widgetMode = Boolean(widgetMode);
    this.assetBlobUrls = new Map();
    this.onSelectActor = onSelectActor;
    this.onZoomChange = onZoomChange;

    this.sprites = {};
    this.props = {};
    this.loadedCount = 0;
    this.elasticActive = false;
    this.blocked = buildBlockedSet(false);
    this.social = new SocialDirector();

    this.cam = { x: -54, y: -64, zoom: 0.92, autoFitted: false, baseX: -54, baseY: -64, baseZoom: 0.92 };
    this.followActive = false;
    this.dragging = false;
    this.dragMoved = false;
    this.lastPtr = { x: 0, y: 0 };

    this.avatars = new Map();
    this.stationOwners = new Map();
    this.seenInteractions = new Set();
    this.projectiles = [];
    this.particles = [];
    this.selectedId = null;
    this.hoveredId = null;
    this.timeMoodOverride = 'auto';
    this.snapshot = null;
    this.running = false;
    this.rafId = 0;
    this.lastTs = 0;
    this.lastRenderTs = 0;
    this.needsImmediateRender = true;
    this.elapsed = 0;

    // v0.6 Fun Easter Eggs state (zero extra tokens!)
    this.clockChimeTimer = 0;
    this.lastChimeHour = new Date().getHours();
    this.vinylParty = false;
    this.vinylPartyFxTimer = 0;
    this.coffeeBurstTimer = 0;
    this.caffeineTimer = 0;
    this.whiteboardIdx = 0;
    this.propBubbles = []; // [{ x, y, text, timer, bg, fg }]
    this.bearClicks = [];
    this.catClicks = [];
    this.cacheHitPct = 0;
    this.cacheSavedTokens = 0;
    this.moneyCatFxTimer = 2.0;

    this.initAmbientNpcs();
    this.bindInput();
  }

  initAmbientNpcs() {
    this.bear = {
      id: 'mascot_bear',
      role: 'mascot_bear',
      name: 'Dropout Bear',
      badge: 'Mascot NPC',
      isAmbientNpc: true,
      gx: 8.8,
      gy: 3.7,
      facing: 0,
      path: [],
      frame: 0,
      frameTimer: 0,
      poseFrame: 0,
      poseTimer: 0,
      waitTimer: 2.5,
      wpIdx: 0,
      hypeTimer: 0,
      fistBumpCooldown: 0,
      pokeBubble: null,
      pokeTimer: 0,
      jumpTimer: 0,
      workState: 'idle_roam',
      activity: { icon: '🐻', label: '巡场制造气氛中' },
    };

    this.cat = {
      id: 'office_cat',
      role: 'office_cat',
      name: '机房橘猫',
      badge: '机箱暖炉',
      isAmbientNpc: true,
      gx: OFFICE_CAT_POS.gx,
      gy: OFFICE_CAT_POS.gy,
      sleeping: true,
      sleepToggleTimer: 11,
      zzzTimer: 0,
      pokeBubble: null,
      pokeTimer: 0,
      // #7 Keyboard mischief state machine!
      mischiefState: 'perched', // 'perched' | 'go' | 'type' | 'back'
      mischiefTimer: 75 + Math.random() * 45,
      mischiefProgress: 0,
      mischiefTarget: null,
      mischiefOwnerId: null,
      workState: 'idle_roam',
      activity: { icon: '💤', label: '趴主机顶暖呼呼打盹' },
    };
  }

  getAssetUrl(url) {
    return this.assetBlobUrls.get(url) || url;
  }

  async resolveImageSrc(url) {
    if (this.assetBlobUrls.has(url)) return this.assetBlobUrls.get(url);
    if (typeof this.fetchAsset === 'function') {
      try {
        const res = await this.fetchAsset(url, { method: 'GET' });
        if (res && res.ok) {
          const blob = await res.blob();
          const objUrl = URL.createObjectURL(blob);
          this.assetBlobUrls.set(url, objUrl);
          return objUrl;
        }
      } catch {
        // Fallback to direct URL if fetchAsset is unavailable
      }
    }
    return url;
  }

  makeSharpSprite(img, scale = 3) {
    if (typeof document === 'undefined' || !img || !img.width || !img.height) return img;
    // Sharp-Bilinear pixel-art pre-upscale: 3x pure nearest-neighbor into offscreen canvas,
    // then drawn with high-quality smoothing so pixel blocks stay crisp while outlines stay
    // silky-smooth and 100% uniform at ANY fractional zoom or window size!
    const c = document.createElement('canvas');
    c.width = img.width * scale;
    c.height = img.height * scale;
    const octx = c.getContext('2d');
    if (!octx) return img;
    octx.imageSmoothingEnabled = false;
    octx.drawImage(img, 0, 0, c.width, c.height);
    c._sharpScale = scale;
    return c;
  }

  async loadSprites() {
    const queue = [
      ...Object.entries(SPRITE_FILES).map(([key, file]) => ({ url: `${this.spriteBaseUrl}/${file}`, key, target: this.sprites })),
      ...Object.entries(PROP_FILES).map(([key, file]) => ({ url: `${this.propsBaseUrl}/${file}`, key, target: this.props })),
    ];
    const loadOne = async ({ url, key, target }) => {
      const src = await this.resolveImageSrc(url);
      await new Promise((resolve) => {
        const img = new Image();
        img.onload = () => {
          target[key] = this.makeSharpSprite(img, 3);
          this.loadedCount++;
          this.needsImmediateRender = true;
          resolve();
        };
        img.onerror = () => resolve();
        img.src = src;
      });
    };
    // Batch loads (12 concurrent) to stay friendly to Sidecar IPC & loopback sockets
    const CONCURRENCY = 12;
    let idx = 0;
    const workers = Array.from({ length: Math.min(CONCURRENCY, queue.length) }, async () => {
      while (idx < queue.length) {
        const item = queue[idx++];
        await loadOne(item);
      }
    });
    await Promise.all(workers);
  }

  setFollowActive(enabled) {
    this.followActive = Boolean(enabled);
    if (!this.followActive) this.resetCamera();
  }

  bindInput() {
    const c = this.canvas;
    c.addEventListener('pointerdown', (e) => {
      this.dragging = true;
      this.dragMoved = false;
      this.lastPtr = { x: e.clientX, y: e.clientY };
      c.setPointerCapture(e.pointerId);
    });

    c.addEventListener('pointermove', (e) => {
      if (!this.dragging) {
        const hit = this.hitTest(e.clientX, e.clientY);
        const propHit = hit ? null : this.hitTestProp(e.clientX, e.clientY);
        this.hoveredId = hit ? hit.id : null;
        c.style.cursor = (hit || propHit) ? 'pointer' : 'grab';
        return;
      }
      const dx = e.clientX - this.lastPtr.x;
      const dy = e.clientY - this.lastPtr.y;
      if (Math.abs(dx) + Math.abs(dy) > 3) {
        this.dragMoved = true;
        this.followActive = false;
      }
      this.cam.x += dx / this.cam.zoom;
      this.cam.y += dy / this.cam.zoom;
      this.lastPtr = { x: e.clientX, y: e.clientY };
    });

    c.addEventListener('pointerup', (e) => {
      const wasClick = !this.dragMoved;
      this.dragging = false;
      if (wasClick) this.handleClick(e.clientX, e.clientY);
    });

    c.addEventListener('pointercancel', () => {
      this.dragging = false;
    });

    c.addEventListener('wheel', (e) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.12 : 0.89;
      this.zoomBy(factor, e.clientX, e.clientY);
    }, { passive: false });
  }

  notifyZoomChange() {
    if (typeof this.onZoomChange === 'function') {
      const base = this.cam.baseZoom || 1;
      const pct = Math.max(25, Math.min(400, Math.round((this.cam.zoom / base) * 100)));
      this.onZoomChange(pct, this.cam.zoom);
    }
  }

  zoomBy(factor, clientX = null, clientY = null) {
    this.followActive = false;
    const prevZoom = this.cam.zoom || 1;
    const nextZoom = Math.max(0.45, Math.min(3.6, prevZoom * factor));
    if (Math.abs(nextZoom - prevZoom) < 1e-4) return;
    if (clientX !== null && clientY !== null) {
      const rect = this.canvas.getBoundingClientRect();
      const cx = clientX - rect.left - rect.width / 2;
      const cy = clientY - rect.top - rect.height / 2;
      const wx = cx / prevZoom - this.cam.x;
      const wy = cy / prevZoom - this.cam.y;
      this.cam.zoom = nextZoom;
      this.cam.x = cx / nextZoom - wx;
      this.cam.y = cy / nextZoom - wy;
    } else {
      this.cam.zoom = nextZoom;
    }
    this.needsImmediateRender = true;
    this.notifyZoomChange();
  }

  resetCamera() {
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(240, rect.width);
    const h = Math.max(180, rect.height);
    // Compact 12x7 framing: tighter edge-to-edge fit in mini desktop widget mode!
    const fitZoom = this.widgetMode
      ? Math.min(w / 485, h / 270)
      : Math.min(w / 520, h / 300);
    const z = Math.max(0.50, Math.min(2.6, Number(fitZoom.toFixed(2))));
    const baseY = this.widgetMode ? -64 : -68;
    this.cam.zoom = z;
    this.cam.x = -54;
    this.cam.y = baseY;
    this.cam.baseZoom = z;
    this.cam.baseX = -54;
    this.cam.baseY = baseY;
    this.cam.autoFitted = true;
    this.needsImmediateRender = true;
    this.notifyZoomChange();
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetW = Math.round(rect.width * dpr);
    const targetH = Math.round(rect.height * dpr);
    if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
      this.canvas.width = targetW;
      this.canvas.height = targetH;
      this.dpr = dpr;
      this.resetCamera();
    }
  }

  screenToWorld(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const cx = clientX - rect.left - rect.width / 2;
    const cy = clientY - rect.top - rect.height / 2;
    return { wx: cx / this.cam.zoom - this.cam.x, wy: cy / this.cam.zoom - this.cam.y };
  }

  hitTest(clientX, clientY) {
    const { wx, wy } = this.screenToWorld(clientX, clientY);
    const candidates = [...this.avatars.values(), this.bear, this.cat];
    let hit = null;
    let bestDist = 22;
    for (const a of candidates) {
      const p = gridToScreen(a.gx, a.gy);
      const yOffset = a.id === 'office_cat' ? -26 : -18;
      const dist = Math.hypot(wx - p.x, wy - (p.y + yOffset));
      if (dist < bestDist) { bestDist = dist; hit = a; }
    }
    return hit;
  }

  hitTestProp(clientX, clientY) {
    const { wx, wy } = this.screenToWorld(clientX, clientY);
    const esp = gridToScreen(10.05, 0.90);
    // Target the red espresso machine body directly (upper-left of counter) so standing coffee drinkers don't steal clicks!
    if (Math.hypot(wx - (esp.x - 10), wy - (esp.y - 26)) < 24) return { id: 'espresso_bar', x: esp.x - 8, y: esp.y - 48 };
    const vin = gridToScreen(0.85, 5.55);
    if (Math.hypot(wx - vin.x, wy - (vin.y - 14)) < 28) return { id: 'vinyl_console', x: vin.x, y: vin.y - 42 };
    const wb = gridToScreen(1.45, 0);
    if (Math.hypot(wx - wb.x, wy - (wb.y - 36)) < 28) return { id: 'wall_whiteboard', x: wb.x, y: wb.y - 68 };
    const kb = gridToScreen(4.75, 0);
    if (Math.hypot(wx - (kb.x + 17.4), wy - (kb.y - 71.6)) < 15) return { id: 'wall_clock', x: kb.x + 17, y: kb.y - 84 };
    return null;
  }

  addPropBubble(x, y, text, { timer = 3.8, bg = '#fffbeb', fg = '#78350f' } = {}) {
    this.propBubbles = this.propBubbles.filter((b) => Math.hypot(b.x - x, b.y - y) > 16);
    this.propBubbles.push({ x: Math.round(x), y: Math.round(y), text, timer, bg, fg });
  }

  spawnConfettiBurst(count = 55) {
    const colors = ['#facc15', '#34d399', '#38bdf8', '#f472b6', '#fb923c', '#c084fc'];
    for (let i = 0; i < count; i++) {
      this.particles.push({
        kind: 'confetti',
        x: (Math.random() - 0.5) * 400,
        y: -115 - Math.random() * 80,
        vx: (Math.random() - 0.5) * 70,
        vy: 38 + Math.random() * 52,
        color: colors[i % colors.length],
        life: 3.2 + Math.random() * 1.5,
        maxLife: 4.7,
      });
    }
  }

  triggerClockChime(manual = false) {
    this.clockChimeTimer = 3.6;
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    const kb = gridToScreen(4.75, 0);
    const msg = manual
      ? `🕒 ${hh}:${mm} · 老板记得喝口水 💧`
      : `🔔 ${hh}:00 整点啦，起来喝口水 💧`;
    this.addPropBubble(kb.x + 17, kb.y - 86, msg, { timer: 4.5, bg: '#eff6ff', fg: '#1e3a8a' });
  }

  triggerCoffeeTreat(pos) {
    this.coffeeBurstTimer = 4.2;
    this.caffeineTimer = 12.0;
    this.addPropBubble(pos.x, pos.y, '☕ 老板请全员喝咖啡!', { timer: 3.8, bg: '#fef3c7', fg: '#92400e' });
    for (let i = 0; i < 8; i++) {
      this.particles.push({
        kind: 'note',
        glyph: i % 2 === 0 ? '☕' : '✨',
        x: pos.x + (Math.random() - 0.5) * 24,
        y: pos.y + 8,
        vx: (Math.random() - 0.5) * 26,
        vy: -22 - Math.random() * 16,
        life: 1.4 + Math.random() * 0.5,
        maxLife: 1.9,
      });
    }
    const cheers = ['🧡 谢谢老板!', '☕ 满血复活!', '⚡ 咖啡因拉满!', '🧡 老板大气!'];
    let idx = 0;
    for (const av of this.avatars.values()) {
      av.jumpTimer = 0.38;
      if (idx < 3 || av.actor?.workState === 'working') {
        av.pokeBubble = cheers[idx % cheers.length];
        av.pokeTimer = 2.6;
      }
      idx++;
    }
  }

  triggerCatMischief() {
    const cat = this.cat;
    if (cat.mischiefState !== 'perched') return;
    // Prefer a nearby desk that currently has an employee seated at it (or fallback to desk_qa / desk_research)
    const candidates = ['desk_qa', 'desk_research', 'desk_pm', 'desk_dev_1'];
    let chosenDesk = null;
    let ownerAv = null;
    for (const dk of candidates) {
      const av = [...this.avatars.values()].find((a) => a.station?.deskId === dk && this.isSeatedAtDesk(a));
      if (av) {
        chosenDesk = FURNITURE.find((f) => f.id === dk);
        ownerAv = av;
        break;
      }
    }
    if (!chosenDesk) chosenDesk = FURNITURE.find((f) => f.id === 'desk_qa') || FURNITURE.find((f) => f.id === 'desk_research');
    if (!chosenDesk) return;

    cat.sleeping = false;
    cat.mischiefState = 'go';
    cat.mischiefProgress = 0;
    cat.mischiefTarget = { gx: chosenDesk.gx - 0.15, gy: chosenDesk.gy - 0.15 };
    cat.mischiefOwnerId = ownerAv ? ownerAv.id : null;
    cat.pokeBubble = '😼 本喵来帮你敲两行!';
    cat.pokeTimer = 1.6;
    cat.activity = { icon: '🐾', label: '正在别人键盘上踩乱码' };
  }

  handleClick(clientX, clientY) {
    this.needsImmediateRender = true;
    const hit = this.hitTest(clientX, clientY);
    if (hit) {
      this.selectedId = hit.id;
      const nowMs = performance.now();
      // #10 Rapid 5-click on Dropout Bear -> Confetti Rain!
      if (hit.id === 'mascot_bear') {
        this.bearClicks = this.bearClicks.filter((t) => nowMs - t < 4500);
        this.bearClicks.push(nowMs);
        this.bear.jumpTimer = 0.35;
        if (this.bearClicks.length >= 5) {
          this.bearClicks = [];
          this.bear.hypeTimer = 3.8;
          this.bear.pokeBubble = '🎉 熊老板发彩带！全员起飞!!';
          this.bear.pokeTimer = 4.2;
          this.spawnConfettiBurst(68);
        }
      }
      // #7 Rapid 5-click on Office Cat -> Cat gets annoyed and jumps onto a keyboard!
      if (hit.id === 'office_cat') {
        this.catClicks = this.catClicks.filter((t) => nowMs - t < 6000);
        this.catClicks.push(nowMs);
        if (this.catClicks.length >= 5) {
          this.catClicks = [];
          this.triggerCatMischief();
        }
      }
      if (this.onSelectActor) this.onSelectActor(this.getInspectData(hit.id));
      return;
    }

    // #6 / #8 / #10 Interactive Studio Props!
    const propHit = this.hitTestProp(clientX, clientY);
    if (propHit) {
      if (propHit.id === 'espresso_bar') {
        this.triggerCoffeeTreat(propHit);
      } else if (propHit.id === 'wall_whiteboard') {
        const joke = WHITEBOARD_JOKES[this.whiteboardIdx % WHITEBOARD_JOKES.length];
        this.whiteboardIdx++;
        this.addPropBubble(propHit.x, propHit.y, joke, { timer: 4.5, bg: '#fefce8', fg: '#713f12' });
      } else if (propHit.id === 'wall_clock') {
        this.triggerClockChime(true);
      } else if (propHit.id === 'vinyl_console') {
        this.vinylParty = !this.vinylParty;
        this.addPropBubble(
          propHit.x,
          propHit.y,
          this.vinylParty ? '🎧 Lo-Fi 霓虹派对 ON!' : '🔇 恢复安静听黑胶',
          { timer: 3.4, bg: this.vinylParty ? '#1e1b4b' : '#f1f5f9', fg: this.vinylParty ? '#fde047' : '#334155' }
        );
        const des = [...this.avatars.values()].find((a) => a.role === 'designer');
        if (this.vinylParty) {
          if (des) {
            des.pokeBubble = '🎧 808 再重一点!';
            des.pokeTimer = 3.2;
          }
          this.bear.hypeTimer = 3.6;
          for (let i = 0; i < 6; i++) {
            this.particles.push({
              kind: 'note',
              glyph: i % 2 === 0 ? '🎵' : '✨',
              x: propHit.x + (Math.random() - 0.5) * 26,
              y: propHit.y + 10,
              vx: (Math.random() - 0.5) * 22,
              vy: -18 - Math.random() * 14,
              life: 1.6,
              maxLife: 1.6,
            });
          }
        }
      }
      return;
    }

    this.selectedId = null;
    if (this.onSelectActor) this.onSelectActor(null);
  }

  getDisplayActivity(av) {
    if (!av) return null;
    // Physical-location truth check: NEVER show a lounge/bar label while physically seated at a desk!
    if (this.isSeatedAtDesk(av)) {
      if (av.actor?.workState === 'idle_roam' || av.actor?.workState === 'idle_short') {
        if (av.actor?.activity?.activityKind === 'slack_game') {
          return { ...(av.actor.activity || {}), icon: '🎮', label: '工位悄悄切屏摸鱼' };
        }
        return { ...(av.actor.activity || {}), icon: '🥱', label: '工位歇口气' };
      }
      return av.actor?.activity || null;
    }
    if (av.slackSpotId && (av.actor?.workState === 'idle_roam' || av.actor?.workState === 'idle_short')) {
      const spot = SLACK_SPOTS.find((s) => s.id === av.slackSpotId);
      if (spot) {
        const atSpot = av.path.length === 0 && Math.hypot(av.gx - spot.gx, av.gy - spot.gy) < 0.45;
        return atSpot
          ? { ...(av.actor.activity || {}), activityKind: spot.kind, icon: spot.icon || '☕', label: spot.label }
          : { ...(av.actor.activity || {}), activityKind: 'walking', icon: '🚶', label: `去${spot.label}` };
      }
    }
    return av.actor?.activity || null;
  }

  getInspectData(id) {
    if (!id) return null;
    if (id === 'mascot_bear') return { ...this.bear };
    if (id === 'office_cat') {
      return {
        ...this.cat,
        moneyCat: this.cacheHitPct >= 90,
        cacheHitPct: this.cacheHitPct,
        cacheSavedTokens: this.cacheSavedTokens,
      };
    }
    const av = this.avatars.get(id);
    if (!av) return null;
    const dispAct = this.getDisplayActivity(av);
    return { ...av.actor, activity: dispAct || av.actor?.activity, role: av.role, gx: av.gx, gy: av.gy, deskId: av.station?.deskId || null };
  }

  pokeActor(id) {
    const target = id === 'mascot_bear' ? this.bear : id === 'office_cat' ? this.cat : this.avatars.get(id);
    if (!target) return;
    this.needsImmediateRender = true;
    const lines = POKE_LINES[target.role] || POKE_LINES.dev_worker;
    target.pokeBubble = lines[Math.floor(Math.random() * lines.length)];
    target.pokeTimer = 3.6;
    target.jumpTimer = 0.4;
    if (id === 'office_cat') {
      this.cat.sleeping = false;
      this.cat.sleepToggleTimer = 8;
      const p = gridToScreen(this.cat.gx, this.cat.gy);
      this.particles.push({ kind: 'heart', x: p.x, y: p.y - 38, vy: -14, life: 1.5, maxLife: 1.5 });
    } else {
      this.social.triggerBossPoke(target, this.avatars, this.particles);
    }
  }

  assignStation(actorId, role, needsStation = true) {
    if (!needsStation) {
      // Idle employees are slacking, so release any station claim (and never keep the elastic spare desk open while idle!)
      for (const [sKey, owner] of this.stationOwners.entries()) {
        if (owner === actorId) this.stationOwners.delete(sKey);
      }
      const preferred = ROLE_TO_STATION[role];
      return STATIONS[preferred] || STATIONS.desk_dev_1;
    }
    for (const [sKey, owner] of this.stationOwners.entries()) {
      if (owner === actorId) return STATIONS[sKey];
    }
    const preferred = ROLE_TO_STATION[role];
    if (preferred && !this.stationOwners.has(preferred)) {
      this.stationOwners.set(preferred, actorId);
      return STATIONS[preferred];
    }
    for (const key of SPARE_STATIONS) {
      if (!this.stationOwners.has(key)) {
        this.stationOwners.set(key, actorId);
        return STATIONS[key];
      }
    }
    return STATIONS.desk_dev_2;
  }

  pickSlackSpot(av, preferDefault = true) {
    const usedSpots = new Set([...this.avatars.values()].filter((o) => o !== av).map((o) => o.slackSpotId));
    if (av.role === 'designer') {
      return SLACK_SPOTS.find((s) => s.id === 'music_corner') || SLACK_SPOTS[0];
    }
    if (preferDefault) {
      const prefId = ROLE_PREFERRED_SLACK[av.role];
      const prefSpot = SLACK_SPOTS.find((s) => s.id === prefId);
      if (prefSpot && !usedSpots.has(prefSpot.id)) return prefSpot;
    }
    const allowedIds = ROLE_ALLOWED_SLACK_SPOTS[av.role];
    if (allowedIds && allowedIds.length > 0) {
      const allowedFree = SLACK_SPOTS.filter((s) => allowedIds.includes(s.id) && !usedSpots.has(s.id));
      if (allowedFree.length > 0) return allowedFree[Math.floor(Math.random() * allowedFree.length)];
    }
    const free = SLACK_SPOTS.filter((s) => s.id !== 'music_corner' && !usedSpots.has(s.id));
    const pool = free.length > 0 ? free : SLACK_SPOTS.filter((s) => s.id !== 'music_corner');
    return pool[Math.floor(Math.random() * pool.length)];
  }

  setSnapshot(snap) {
    if (!snap) return;
    this.needsImmediateRender = true;
    const prevCelebrate = Boolean(this.snapshot?.celebrate);
    this.snapshot = snap;

    // #3 Track live Prompt Cache hit rate for Money Cat Easter Egg!
    const inp = snap.tokens?.input || 0;
    const cache = snap.tokens?.cacheRead || 0;
    const cacheBase = Math.max(inp, cache);
    this.cacheHitPct = cacheBase > 0 ? Math.min(100, Math.round((cache / (inp + cache)) * 100)) : 0;
    this.cacheSavedTokens = cache;

    const activeIds = new Set((snap.actors || []).map((a) => a.id));

    // Release removed actors & their stations FIRST so mode/session switches never spill onto spare desks!
    // Remember last position by role so when a standby (`resident_<role>`) is replaced by a real working subagent,
    // the employee visibly sprints from their slacking spot to their workstation instead of teleporting!
    const handoffPosByRole = new Map();
    for (const id of [...this.avatars.keys()]) {
      if (!activeIds.has(id)) {
        const oldAv = this.avatars.get(id);
        if (oldAv && !handoffPosByRole.has(oldAv.role)) {
          handoffPosByRole.set(oldAv.role, { gx: oldAv.gx, gy: oldAv.gy, facing: oldAv.facing });
        }
        this.avatars.delete(id);
        for (const [k, v] of this.stationOwners.entries()) {
          if (v === id) this.stationOwners.delete(k);
        }
      }
    }

    for (const actor of snap.actors || []) {
      let av = this.avatars.get(actor.id);
      const needsStation = actor.workState === 'working' || actor.workState === 'error' || actor.workState === 'asking_boss';
      const station = this.assignStation(actor.id, actor.role, needsStation);

      if (!av) {
        const startAtSlack = actor.workState === 'idle_roam';
        const spot = startAtSlack ? this.pickSlackSpot({ role: actor.role }, true) : null;
        const inherited = handoffPosByRole.get(actor.role) || null;
        if (inherited) handoffPosByRole.delete(actor.role);
        const nowWorkingInit = actor.workState === 'working' || actor.workState === 'error' || actor.workState === 'asking_boss';
        const shouldSprintFromSlack = Boolean(inherited && nowWorkingInit && Math.hypot(inherited.gx - station.seatGx, inherited.gy - station.seatGy) > 0.6);
        const initGx = shouldSprintFromSlack ? inherited.gx : (spot ? spot.gx : station.seatGx);
        const initGy = shouldSprintFromSlack ? inherited.gy : (spot ? spot.gy : station.seatGy);
        const initPath = shouldSprintFromSlack
          ? findPath(MAP_W, MAP_H, (x, y) => this.blocked.has(`${x},${y}`), { gx: initGx, gy: initGy }, { gx: station.seatGx, gy: station.seatGy })
          : [];
        av = {
          id: actor.id,
          role: actor.role,
          actor,
          station,
          gx: initGx,
          gy: initGy,
          facing: shouldSprintFromSlack ? inherited.facing : (spot ? spot.facing : station.facing),
          path: initPath,
          sprinting: shouldSprintFromSlack,
          alertTimer: shouldSprintFromSlack ? 1.25 : 0,
          frame: 0,
          frameTimer: 0,
          poseFrame: Math.floor(Math.random() * 4),
          poseTimer: 0,
          roamTimer: 7 + Math.random() * 7,
          slackSpotId: spot ? spot.id : null,
          fxTimer: 0.8 + Math.random() * 1.2,
          pokeBubble: null,
          pokeTimer: 0,
          jumpTimer: 0,
          handoffPauseTimer: 0,
          lastActivityLabel: actor.activity?.label || '',
          taskBubbleTimer: actor.workState === 'working' && actor.activity?.label ? 5.5 : 0,
          prevWorkState: actor.workState,
        };
        this.avatars.set(actor.id, av);
      } else {
        const wasIdle = av.prevWorkState === 'idle_roam' || av.prevWorkState === 'idle_short';
        const nowWorking = actor.workState === 'working' || actor.workState === 'error' || actor.workState === 'asking_boss';
        const newActLabel = actor.activity?.label || '';
        if (nowWorking && newActLabel && newActLabel !== av.lastActivityLabel) {
          av.lastActivityLabel = newActLabel;
          av.taskBubbleTimer = 5.5;
        } else if (!nowWorking) {
          av.lastActivityLabel = '';
        }
        av.actor = actor;
        av.station = station;

        if (wasIdle && nowWorking) {
          av.slackSpotId = null;
          const distToDesk = Math.hypot(av.gx - station.seatGx, av.gy - station.seatGy);
          if (distToDesk > 0.9) {
            av.alertTimer = 1.25;
            av.sprinting = true;
            av.path = findPath(MAP_W, MAP_H, (x, y) => this.blocked.has(`${x},${y}`), { gx: av.gx, gy: av.gy }, { gx: station.seatGx, gy: station.seatGy });
          } else if (distToDesk > 0.08) {
            av.sprinting = false;
            av.path = findPath(MAP_W, MAP_H, (x, y) => this.blocked.has(`${x},${y}`), { gx: av.gx, gy: av.gy }, { gx: station.seatGx, gy: station.seatGy });
          } else {
            av.path = [];
            av.facing = station.facing;
          }
        } else if (nowWorking) {
          av.slackSpotId = null;
          const distToDesk = Math.hypot(av.gx - station.seatGx, av.gy - station.seatGy);
          if (distToDesk > 0.25 && av.path.length === 0) {
            av.sprinting = distToDesk > 2.2;
            av.path = findPath(MAP_W, MAP_H, (x, y) => this.blocked.has(`${x},${y}`), { gx: av.gx, gy: av.gy }, { gx: station.seatGx, gy: station.seatGy });
          }
        } else if (actor.workState === 'idle_short') {
          // Short desk break (e.g. sneaky desk game): always clear slackSpotId and return to desk!
          av.slackSpotId = null;
          av.sprinting = false;
          const distToDesk = Math.hypot(av.gx - station.seatGx, av.gy - station.seatGy);
          if (distToDesk > 0.25 && av.path.length === 0) {
            av.path = findPath(MAP_W, MAP_H, (x, y) => this.blocked.has(`${x},${y}`), { gx: av.gx, gy: av.gy }, { gx: station.seatGx, gy: station.seatGy });
          }
        } else if (actor.workState === 'idle_roam' && (av.prevWorkState !== 'idle_roam' || !av.slackSpotId)) {
          const spot = this.pickSlackSpot(av, true);
          av.slackSpotId = spot.id;
          av.sprinting = false;
          av.path = findPath(MAP_W, MAP_H, (x, y) => this.blocked.has(`${x},${y}`), { gx: av.gx, gy: av.gy }, { gx: spot.gx, gy: spot.gy });
          av.roamTimer = 11 + Math.random() * 9;
        }
        av.prevWorkState = actor.workState;
      }
    }

    // Dynamically toggle elastic Swarm spare desk collision only when actually occupied!
    const needElastic = this.stationOwners.has('desk_dev_2');
    if (needElastic !== this.elasticActive) {
      this.elasticActive = needElastic;
      this.blocked = buildBlockedSet(needElastic);
    }

    // Spawn interaction choreography + flying paper airplanes / blueprints
    for (const ev of snap.interactions || []) {
      if (this.seenInteractions.has(ev.id)) continue;
      this.seenInteractions.add(ev.id);
      if (this.seenInteractions.size > 150) {
        this.seenInteractions.delete(this.seenInteractions.values().next().value);
      }
      const fromAv = this.avatars.get(ev.from);
      const toAv = ev.to === 'all' ? null : this.avatars.get(ev.to);
      if (fromAv && toAv) {
        this.social.triggerInteraction(ev, fromAv, toAv, this.particles);
        if (ev.type === 'handoff') {
          // Natural 2-beat relay handoff choreography:
          // Sender briefly pauses & faces receiver while tossing the blueprint before strolling to lounge;
          // Receiver gives a crisp nod/hop before smoothly jogging to their workstation!
          fromAv.facing = deltaToDirRow(toAv.gx - fromAv.gx, toAv.gy - fromAv.gy, fromAv.facing);
          fromAv.handoffPauseTimer = Math.max(fromAv.handoffPauseTimer || 0, 0.85);
          toAv.facing = deltaToDirRow(fromAv.gx - toAv.gx, fromAv.gy - toAv.gy, toAv.facing);
          toAv.handoffPauseTimer = Math.max(toAv.handoffPauseTimer || 0, 0.35);
          toAv.jumpTimer = Math.max(toAv.jumpTimer || 0, 0.28);
          toAv.alertTimer = Math.min(toAv.alertTimer || 0, 0.45);
          toAv.sprinting = false;
        }
        this.projectiles.push({
          fromX: fromAv.gx, fromY: fromAv.gy,
          toX: toAv.gx, toY: toAv.gy,
          icon: ev.icon || '✈️',
          label: ev.label || '',
          progress: 0,
          duration: ev.type === 'handoff' ? 0.95 : 1.35,
        });
      }
    }

    if (snap.celebrate && !prevCelebrate) {
      const colors = ['#facc15', '#34d399', '#38bdf8', '#f472b6', '#fb923c'];
      for (let i = 0; i < 42; i++) {
        this.particles.push({
          kind: 'confetti',
          x: (Math.random() - 0.5) * 380,
          y: -110 - Math.random() * 70,
          vx: (Math.random() - 0.5) * 55,
          vy: 35 + Math.random() * 45,
          color: colors[i % colors.length],
          life: 3.5 + Math.random() * 1.5,
          maxLife: 5,
        });
      }
    }

    if (this.selectedId && this.onSelectActor) {
      this.onSelectActor(this.getInspectData(this.selectedId));
    }
  }

  isSeatedAtDesk(av) {
    if (!av.station || !av.station.seated || av.path.length > 0 || av.slackSpotId) return false;
    return Math.hypot(av.gx - av.station.seatGx, av.gy - av.station.seatGy) < 0.45;
  }

  isSeatedLounge(av) {
    if (av.path.length > 0 || !av.slackSpotId) return false;
    const spot = SLACK_SPOTS.find((s) => s.id === av.slackSpotId);
    return Boolean(spot?.seated) && Math.hypot(av.gx - spot.gx, av.gy - spot.gy) < 0.45;
  }

  update(dt) {
    this.elapsed += dt;

    // 1. Smooth Follow-Active camera tracking for narrow Sidecar pane!
    if (this.followActive && !this.dragging) {
      const busy = [...this.avatars.values()].find((a) => a.actor?.workState === 'error' || a.actor?.workState === 'working');
      let targetX = this.cam.baseX;
      let targetY = this.cam.baseY;
      let targetZ = this.cam.baseZoom;
      if (busy) {
        const p = gridToScreen(busy.gx, busy.gy);
        targetX = -p.x;
        targetY = -(p.y - 16);
        targetZ = Math.min(2.4, Math.max(this.cam.baseZoom * 1.32, 1.55));
      }
      const ease = Math.min(1, dt * 4.2);
      this.cam.x += (targetX - this.cam.x) * ease;
      this.cam.y += (targetY - this.cam.y) * ease;
      this.cam.zoom += (targetZ - this.cam.zoom) * ease;
    }

    // 2. Update employee avatars + dedicated per-spot slacking micro-particles!
    for (const av of this.avatars.values()) {
      if (av.alertTimer > 0) av.alertTimer = Math.max(0, av.alertTimer - dt);
      if (av.pokeTimer > 0) av.pokeTimer = Math.max(0, av.pokeTimer - dt);
      if (av.jumpTimer > 0) av.jumpTimer = Math.max(0, av.jumpTimer - dt);
      if (av.handoffPauseTimer > 0) av.handoffPauseTimer = Math.max(0, av.handoffPauseTimer - dt);
      if (av.taskBubbleTimer > 0) av.taskBubbleTimer = Math.max(0, av.taskBubbleTimer - dt);

      if (av.path.length > 0 && !(av.handoffPauseTimer > 0)) {
        const next = av.path[0];
        const dx = next.gx - av.gx;
        const dy = next.gy - av.gy;
        const dist = Math.hypot(dx, dy);
        const speed = av.sprinting ? 5.8 : (av.actor?.workState === 'working' ? 3.9 : 2.35);
        av.facing = deltaToDirRow(dx, dy, av.facing);
        if (dist <= speed * dt) {
          av.gx = next.gx;
          av.gy = next.gy;
          av.path.shift();
          if (av.path.length === 0) {
            av.sprinting = false;
            const spot = SLACK_SPOTS.find((s) => s.id === av.slackSpotId);
            av.facing = spot ? spot.facing : av.station.facing;
          }
        } else {
          av.gx += (dx / dist) * speed * dt;
          av.gy += (dy / dist) * speed * dt;
        }
        av.frameTimer += dt;
        const frameDur = av.sprinting ? 0.075 : 0.125;
        if (av.frameTimer >= frameDur) {
          av.frameTimer = 0;
          av.frame = (av.frame + 1) % 8;
        }
      } else {
        av.frame = 0;
        const seatedDesk = this.isSeatedAtDesk(av);
        const isTyping = seatedDesk && av.actor?.workState === 'working';
        const isTurbo = isTyping && av.role === 'pair_executor';
        const isVibing = av.role === 'designer' && (av.actor?.workState === 'idle_roam' || av.actor?.workState === 'idle_short');
        const activeSpot = (av.actor?.workState === 'idle_roam' || av.actor?.workState === 'idle_short')
          ? SLACK_SPOTS.find((s) => s.id === av.slackSpotId)
          : null;
        const speedBoost = this.caffeineTimer > 0 ? 0.70 : 1.0;
        const poseDur = (isTurbo
          ? 0.095
          : isTyping
            ? 0.145
            : isVibing
              ? 0.24
              : activeSpot?.kind === 'cat_watch'
                ? 0.26
                : activeSpot?.kind === 'espresso'
                  ? 0.48
                  : activeSpot?.kind === 'bookshelf'
                    ? 0.56
                    : 0.42) * speedBoost;
        av.poseTimer += dt;
        if (av.poseTimer >= poseDur) {
          av.poseTimer = 0;
          av.poseFrame = (av.poseFrame + 1) % 4;
        }

        // #1 Boss Patrol Scare: dev_worker playing games at desk panics when Black-Suit 研发经理 walks near!
        if (av.role === 'dev_worker' && seatedDesk && av.actor?.activity?.activityKind === 'slack_game') {
          const boss = this.avatars.get('pair_executor');
          if (boss) {
            const dBoss = Math.hypot(boss.gx - av.gx, boss.gy - av.gy);
            if (dBoss < 2.9 && !av.caughtByBoss) {
              av.caughtByBoss = true;
              av.pokeBubble = '💦 秒切 IDE!';
              av.pokeTimer = 2.0;
              av.jumpTimer = 0.32;
            } else if (dBoss > 3.3 && av.caughtByBoss) {
              av.caughtByBoss = false;
              av.pokeBubble = '😮‍💨 险过...';
              av.pokeTimer = 2.2;
            }
          }
        } else if (av.caughtByBoss) {
          av.caughtByBoss = false;
        }

        // Dedicated slacking ambient particles per hangout spot!
        if (av.actor?.workState === 'idle_roam' || av.actor?.workState === 'idle_short') {
          const spot = SLACK_SPOTS.find((s) => s.id === av.slackSpotId);
          av.fxTimer -= dt;
          if (av.fxTimer <= 0) {
            const p = gridToScreen(av.gx, av.gy);
            if (av.role === 'designer') {
              av.fxTimer = 0.85;
              this.particles.push({ kind: 'note', glyph: Math.random() > 0.5 ? '🎵' : '🎶', x: p.x + (Math.random() - 0.5) * 14, y: p.y - 36, vx: (Math.random() - 0.5) * 8, vy: -16, life: 1.7, maxLife: 1.7 });
            } else if (spot?.kind === 'espresso') {
              av.fxTimer = 2.6;
              const isLate = getTimeMood(this.timeMoodOverride) === 'night';
              this.particles.push({
                kind: 'note',
                glyph: isLate && Math.random() < 0.45 ? '☕×2' : '☕',
                x: p.x + 6,
                y: p.y - 36,
                vx: 3,
                vy: -12,
                life: 1.5,
                maxLife: 1.5,
              });
            } else if (spot?.kind === 'bookshelf') {
              av.fxTimer = 3.1;
              this.particles.push({ kind: 'note', glyph: Math.random() > 0.4 ? '📖' : '💡', x: p.x + 4, y: p.y - 38, vx: 2, vy: -12, life: 1.4, maxLife: 1.4 });
            } else if (spot?.kind === 'cat_watch') {
              av.fxTimer = 2.9;
              this.particles.push({ kind: 'heart', x: p.x - 4, y: p.y - 38, vx: -2, vy: -12, life: 1.4, maxLife: 1.4 });
            } else {
              av.fxTimer = 4.0;
            }
          }
        }

        // Gentle occasional stroll between free slacking spots (designer stays at Vinyl Corner!)
        if (av.actor.workState === 'idle_roam' && av.role !== 'designer') {
          av.roamTimer -= dt;
          if (av.roamTimer <= 0) {
            av.roamTimer = 14 + Math.random() * 12;
            const spot = this.pickSlackSpot(av, Math.random() < 0.5);
            if (spot.id !== av.slackSpotId) {
              av.slackSpotId = spot.id;
              av.path = findPath(MAP_W, MAP_H, (x, y) => this.blocked.has(`${x},${y}`), { gx: av.gx, gy: av.gy }, { gx: spot.gx, gy: spot.gy });
            }
          }
        }
      }
    }

    // 3. Mascot Bear autonomous patrol + 2-feet-planted standing idle + Designer fist-bump!
    const b = this.bear;
    if (b.pokeTimer > 0) b.pokeTimer = Math.max(0, b.pokeTimer - dt);
    if (b.jumpTimer > 0) b.jumpTimer = Math.max(0, b.jumpTimer - dt);
    if (b.hypeTimer > 0) b.hypeTimer = Math.max(0, b.hypeTimer - dt);
    if (b.fistBumpCooldown > 0) b.fistBumpCooldown = Math.max(0, b.fistBumpCooldown - dt);

    const desAv = [...this.avatars.values()].find((a) => a.role === 'designer');
    if (desAv && b.fistBumpCooldown <= 0 && Math.hypot(b.gx - desAv.gx, b.gy - desAv.gy) < 2.2) {
      b.hypeTimer = 2.8;
      b.fistBumpCooldown = 24;
      b.path = [];
      b.waitTimer = 3.2;
      this.social.triggerBearDesignerFistBump(b, desAv, this.particles);
    }

    if (b.path.length > 0) {
      const next = b.path[0];
      const dx = next.gx - b.gx;
      const dy = next.gy - b.gy;
      const dist = Math.hypot(dx, dy);
      const speed = 1.65;
      b.facing = deltaToDirRow(dx, dy, b.facing);
      if (dist <= speed * dt) {
        b.gx = next.gx; b.gy = next.gy; b.path.shift();
      } else {
        b.gx += (dx / dist) * speed * dt; b.gy += (dy / dist) * speed * dt;
      }
      b.frameTimer += dt;
      if (b.frameTimer >= 0.14) { b.frameTimer = 0; b.frame = (b.frame + 1) % 8; }
    } else {
      b.frame = 0;
      b.poseTimer += dt;
      if (b.poseTimer >= 0.42) { b.poseTimer = 0; b.poseFrame = (b.poseFrame + 1) % 4; }
      b.waitTimer -= dt;
      if (b.waitTimer <= 0) {
        b.waitTimer = 4.0 + Math.random() * 4;
        b.wpIdx = (b.wpIdx + 1) % BEAR_WAYPOINTS.length;
        const wp = BEAR_WAYPOINTS[b.wpIdx];
        b.path = findPath(MAP_W, MAP_H, (x, y) => this.blocked.has(`${x},${y}`), { gx: b.gx, gy: b.gy }, wp);
      }
    }

    // 4. Office Cat perched on PC tower + #3 Money Cat sparkles + #7 Keyboard Mischief hop!
    const cat = this.cat;
    if (cat.pokeTimer > 0) cat.pokeTimer = Math.max(0, cat.pokeTimer - dt);

    if (cat.mischiefState === 'go' && cat.mischiefTarget) {
      cat.mischiefProgress += dt / 0.72;
      const t = Math.min(1, cat.mischiefProgress);
      cat.gx = OFFICE_CAT_POS.gx + (cat.mischiefTarget.gx - OFFICE_CAT_POS.gx) * t;
      cat.gy = OFFICE_CAT_POS.gy + (cat.mischiefTarget.gy - OFFICE_CAT_POS.gy) * t;
      if (t >= 1) {
        cat.mischiefState = 'type';
        cat.mischiefProgress = 0;
        cat.pokeBubble = '🐾 asdfghjkl;;';
        cat.pokeTimer = 3.4;
        // Make desk owner (or nearest seated coworker) panic!
        const victim = (cat.mischiefOwnerId && this.avatars.get(cat.mischiefOwnerId))
          || [...this.avatars.values()].find((a) => Math.hypot(a.gx - cat.gx, a.gy - cat.gy) < 2.5);
        if (victim) {
          victim.pokeBubble = '🙀 猫主子别按回车!!';
          victim.pokeTimer = 3.2;
          victim.jumpTimer = 0.36;
        }
      }
    } else if (cat.mischiefState === 'type') {
      cat.mischiefProgress += dt;
      if (cat.mischiefProgress >= 3.6) {
        cat.mischiefState = 'back';
        cat.mischiefProgress = 0;
      }
    } else if (cat.mischiefState === 'back' && cat.mischiefTarget) {
      cat.mischiefProgress += dt / 0.72;
      const t = Math.min(1, cat.mischiefProgress);
      cat.gx = cat.mischiefTarget.gx + (OFFICE_CAT_POS.gx - cat.mischiefTarget.gx) * t;
      cat.gy = cat.mischiefTarget.gy + (OFFICE_CAT_POS.gy - cat.mischiefTarget.gy) * t;
      if (t >= 1) {
        cat.gx = OFFICE_CAT_POS.gx;
        cat.gy = OFFICE_CAT_POS.gy;
        cat.mischiefState = 'perched';
        cat.mischiefTimer = 85 + Math.random() * 45;
        cat.pokeBubble = '😸 使命完成~';
        cat.pokeTimer = 1.8;
        cat.activity = { icon: '💤', label: '趴主机顶暖呼呼打盹' };
      }
    } else {
      cat.sleepToggleTimer -= dt;
      if (cat.sleepToggleTimer <= 0) {
        cat.sleeping = !cat.sleeping;
        cat.sleepToggleTimer = cat.sleeping ? (12 + Math.random() * 10) : (5 + Math.random() * 5);
        cat.activity = cat.sleeping
          ? { icon: '💤', label: '趴主机顶暖呼呼打盹' }
          : { icon: '🐱', label: '竖耳朵监工发呆中' };
      }
      if (cat.sleeping) {
        cat.zzzTimer -= dt;
        if (cat.zzzTimer <= 0) {
          cat.zzzTimer = 1.4;
          const cp = gridToScreen(cat.gx, cat.gy);
          this.particles.push({ kind: 'zzz', glyph: 'z', x: cp.x + 6, y: cp.y - 34, vx: 4, vy: -12, life: 1.6, maxLife: 1.6 });
        }
      }
      // Periodic autonomous keyboard mischief!
      cat.mischiefTimer -= dt;
      if (cat.mischiefTimer <= 0) {
        this.triggerCatMischief();
      }
      // #3 High-Cache Money Cat golden sparkle!
      if (this.cacheHitPct >= 90) {
        this.moneyCatFxTimer -= dt;
        if (this.moneyCatFxTimer <= 0) {
          this.moneyCatFxTimer = 2.8 + Math.random() * 1.8;
          const cp = gridToScreen(cat.gx, cat.gy);
          this.particles.push({ kind: 'note', glyph: '✨', x: cp.x + (Math.random() - 0.5) * 18, y: cp.y - 42, vx: (Math.random() - 0.5) * 6, vy: -14, life: 1.4, maxLife: 1.4 });
        }
      }
    }

    // 4b. #6 Clock hourly chime + #8 coffee burst + #10 vinyl party ambient notes + prop bubbles!
    if (this.clockChimeTimer > 0) this.clockChimeTimer = Math.max(0, this.clockChimeTimer - dt);
    if (this.coffeeBurstTimer > 0) this.coffeeBurstTimer = Math.max(0, this.coffeeBurstTimer - dt);
    if (this.caffeineTimer > 0) this.caffeineTimer = Math.max(0, this.caffeineTimer - dt);
    const nowWall = new Date();
    if (nowWall.getMinutes() === 0 && nowWall.getSeconds() < 5 && nowWall.getHours() !== this.lastChimeHour) {
      this.lastChimeHour = nowWall.getHours();
      this.triggerClockChime(false);
    }
    if (this.vinylParty) {
      this.vinylPartyFxTimer -= dt;
      if (this.vinylPartyFxTimer <= 0) {
        this.vinylPartyFxTimer = 0.65;
        const vp = gridToScreen(0.85, 5.55);
        this.particles.push({
          kind: 'note',
          glyph: Math.random() > 0.4 ? '🎵' : '🎶',
          x: vp.x + (Math.random() - 0.5) * 26,
          y: vp.y - 28,
          vx: (Math.random() - 0.5) * 14,
          vy: -18,
          life: 1.6,
          maxLife: 1.6,
        });
      }
    }
    for (let i = this.propBubbles.length - 1; i >= 0; i--) {
      this.propBubbles[i].timer -= dt;
      if (this.propBubbles[i].timer <= 0) this.propBubbles.splice(i, 1);
    }

    // 5. Social director + projectiles + particles
    this.social.update(dt, this.avatars, this.bear, this.particles);
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      this.projectiles[i].progress += dt / this.projectiles[i].duration;
      if (this.projectiles[i].progress >= 1) this.projectiles.splice(i, 1);
    }
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life -= dt;
      pt.x += (pt.vx || 0) * dt;
      pt.y += (pt.vy || 0) * dt;
      if (pt.life <= 0) this.particles.splice(i, 1);
    }
  }

  computeDeskStates() {
    const deskMap = new Map();
    const mgr = this.avatars.get('pair_executor');

    for (const av of this.avatars.values()) {
      const deskId = av.station?.deskId;
      if (!deskId || !this.isSeatedAtDesk(av)) continue;

      let screenMode = 'idle';
      const kind = av.actor.activity?.activityKind;
      if (av.actor.workState === 'error') screenMode = 'error';
      else if (av.actor.workState === 'working') {
        if (kind === 'researching') screenMode = 'researching';
        else if (kind === 'qa') screenMode = 'qa';
        else if (kind === 'designing') screenMode = 'designing';
        else screenMode = 'coding';
      } else if (kind === 'slack_game') {
        const mgrNear = mgr && Math.hypot(mgr.gx - av.gx, mgr.gy - av.gy) < 3.0;
        screenMode = mgrNear ? 'coding' : 'slack_game';
      }
      deskMap.set(deskId, { screenMode });
    }
    return deskMap;
  }

  drawAvatar(ctx, av) {
    const p = gridToScreen(av.gx, av.gy);
    const isMoving = av.path.length > 0 && !(av.handoffPauseTimer > 0);
    const seatedDesk = !av.isAmbientNpc && this.isSeatedAtDesk(av);
    const seatedLounge = !av.isAmbientNpc && this.isSeatedLounge(av);
    const isDesignerMusic = av.role === 'designer' && !isMoving && (av.actor?.workState === 'idle_roam' || av.actor?.workState === 'idle_short');
    const isCelebrate = av.actor?.workState === 'celebrate' || av.hypeTimer > 0;

    if (!seatedLounge) {
      ctx.fillStyle = 'rgba(20, 14, 10, 0.28)';
      ctx.beginPath();
      ctx.ellipse(Math.round(p.x), Math.round(p.y + 1), 10, 4.5, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    if (this.selectedId === av.id || this.hoveredId === av.id) {
      ctx.strokeStyle = this.selectedId === av.id ? '#facc15' : 'rgba(255, 255, 255, 0.75)';
      ctx.lineWidth = this.selectedId === av.id ? 2 : 1.5;
      ctx.beginPath();
      ctx.ellipse(Math.round(p.x), Math.round(p.y + 1), 13, 6, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    let bobY = 0;
    if (av.jumpTimer > 0) bobY = -Math.sin((av.jumpTimer / 0.4) * Math.PI) * 7;
    else if (isCelebrate) bobY = -Math.abs(Math.sin(this.elapsed * 9 + av.gx)) * 6;

    const seatLiftY = seatedDesk ? -3 : seatedLounge ? -5 : 0;
    const drawX = Math.round(p.x - 24);
    const drawY = Math.round(p.y - 40 + bobY + seatLiftY);

    const walkImg = this.sprites[`${av.role}_walk`];
    const standImg = this.sprites[`${av.role}_stand`];
    const sitImg = this.sprites[`${av.role}_sit`];
    const sofaImg = this.sprites[`${av.role}_sofa`] || sitImg;
    const desMusicStand = this.sprites.designer_headphones_stand;
    const activeSlackSpot = (!av.isAmbientNpc && !isMoving && av.slackSpotId && av.actor?.workState === 'idle_roam')
      ? SLACK_SPOTS.find((s) => s.id === av.slackSpotId && Math.hypot(av.gx - s.gx, av.gy - s.gy) < 0.45)
      : null;
    const slackActionImg = activeSlackSpot?.kind === 'espresso'
      ? this.sprites[`${av.role}_coffee`]
      : activeSlackSpot?.kind === 'bookshelf'
        ? this.sprites[`${av.role}_read`]
        : activeSlackSpot?.kind === 'cat_watch'
          ? this.sprites[`${av.role}_pet`]
          : null;
    // Clamp standing/sitting row strictly to SE (0) or SW (1) — NEVER freeze on a mid-stride walk frame!
    const frontRow = (av.facing === 1 || av.facing === 3) ? 1 : 0;

    const drawCell = (sheet, col, row) => {
      const cell = 48 * (sheet._sharpScale || 1);
      ctx.drawImage(sheet, col * cell, row * cell, cell, cell, drawX, drawY, 48, 48);
    };

    if (isMoving && walkImg) {
      drawCell(walkImg, av.frame, av.facing);
    } else if (seatedLounge && sofaImg && !isCelebrate) {
      // Relaxed hands-on-lap sofa sitting — ALWAYS face forward (SE = 0) out of the sofa!
      drawCell(sofaImg, av.poseFrame, 0);
    } else if (seatedDesk && sitImg && !isCelebrate) {
      // Compact dev_worker-standard seated typing at desk!
      const isTyping = av.actor?.workState === 'working' || av.actor?.activity?.activityKind === 'slack_game';
      const sitFrame = isTyping ? av.poseFrame : 0;
      drawCell(sitImg, sitFrame, 0);
    } else if (isDesignerMusic && desMusicStand) {
      // Two-feet-planted 4-frame headphones musical head-nod!
      drawCell(desMusicStand, av.poseFrame, frontRow);
    } else if (slackActionImg && !isCelebrate) {
      // Lock facing strictly to spot.facing (so petting cat ALWAYS reaches toward office_cat!)
      const actionRow = (activeSlackSpot.facing === 1 || activeSlackSpot.facing === 3) ? 1 : 0;
      drawCell(slackActionImg, av.poseFrame, actionRow);
    } else if (standImg) {
      // Two-feet-planted 4-frame standing breathing idle for ALL employees & mascot_bear!
      drawCell(standImg, av.poseFrame, frontRow);
    } else {
      const fallback = this.sprites[`${av.role}_idle`];
      if (fallback) ctx.drawImage(fallback, drawX, drawY, 48, 48);
    }
  }

  drawLabelsPass(ctx) {
    const all = [...this.avatars.values(), this.bear];
    const bubbles = [];

    // 1. Crisp technical monospace English role pills below feet (with vertical anti-overlap!)
    const nameplates = [];
    for (const av of all) {
      const p = gridToScreen(av.gx, av.gy);
      const isMoving = av.path.length > 0 && !(av.handoffPauseTimer > 0);
      const isSelected = this.selectedId === av.id;
      const isDesignerMusic = av.role === 'designer' && !isMoving && (av.actor?.workState === 'idle_roam' || av.actor?.workState === 'idle_short');
      const dispAct = this.getDisplayActivity(av);

      const label = av.actor?.name || av.name || av.role;
      ctx.font = '700 8.5px "Microsoft YaHei", system-ui, sans-serif';
      const tw = ctx.measureText(label).width;
      nameplates.push({
        cx: Math.round(p.x),
        y: Math.round(p.y + 5),
        w: Math.round(tw + 8),
        h: 11,
        label,
        isSelected,
      });

      // Collect speech bubbles / icon badges for anti-overlap pass!
      let fullText = null;
      let iconBadge = null;
      let bubbleBg = 'rgba(255, 255, 255, 0.95)';
      let bubbleFg = '#1e293b';
      const socialSpeech = this.social.getSpeech(av.id);

      if (av.alertTimer > 0) {
        fullText = '❗ 接活狂奔!';
        bubbleBg = '#fef08a'; bubbleFg = '#991b1b';
      } else if (av.pokeTimer > 0 && av.pokeBubble) {
        fullText = av.pokeBubble;
        bubbleBg = '#fef3c7'; bubbleFg = '#78350f';
      } else if (socialSpeech) {
        fullText = socialSpeech.text;
        bubbleBg = socialSpeech.bg; bubbleFg = socialSpeech.fg;
      } else if (av.actor?.workState === 'error') {
        fullText = `${dispAct?.icon || '💥'} ${dispAct?.label || '报错!'}`;
        bubbleBg = '#fee2e2'; bubbleFg = '#991b1b';
      } else if (av.actor?.workState === 'asking_boss') {
        fullText = '🙋 老板拍个板!';
        bubbleBg = '#fde047'; bubbleFg = '#713f12';
      } else if ((isSelected || this.hoveredId === av.id) && dispAct?.label) {
        fullText = `${dispAct.icon || '💻'} ${dispAct.label}`;
      } else if (av.taskBubbleTimer > 0 && av.actor?.workState === 'working' && dispAct?.label) {
        fullText = `${dispAct.icon || '💻'} ${dispAct.label}`;
        bubbleBg = 'rgba(255, 255, 255, 0.96)'; bubbleFg = '#0f172a';
      } else if (av.actor?.workState === 'working' || av.actor?.workState === 'supervising' || av.actor?.workState === 'celebrate') {
        iconBadge = dispAct?.icon || '💻';
      } else if (isDesignerMusic) {
        iconBadge = '🎧';
        bubbleBg = '#18181b'; bubbleFg = '#f4f4f5';
      } else if (this.isSeatedAtDesk(av) && dispAct?.activityKind === 'slack_game') {
        iconBadge = '🎮';
        bubbleBg = '#052e16'; bubbleFg = '#facc15';
      }

      if (fullText || iconBadge) {
        let bw = 18;
        let shown = null;
        if (fullText) {
          ctx.font = '600 8.5px system-ui, "Microsoft YaHei", sans-serif';
          const chars = Array.from(String(fullText));
          shown = chars.length > 22 ? `${chars.slice(0, 21).join('')}…` : chars.join('');
          bw = Math.min(168, Math.round(ctx.measureText(shown).width + 12));
        } else {
          bw = iconBadge.length > 2 ? 22 : 16;
        }
        bubbles.push({
          cx: Math.round(p.x),
          y: Math.round(p.y - 54),
          w: bw,
          h: 14,
          shown,
          iconBadge,
          bg: bubbleBg,
          fg: bubbleFg,
          priority: fullText ? 2 : 1,
        });
      }
    }

    // Draw anti-overlapping role nameplates!
    nameplates.sort((a, b) => a.y - b.y);
    const placedNames = [];
    ctx.font = '700 8.5px "Microsoft YaHei", system-ui, sans-serif';
    ctx.textAlign = 'center';
    for (const np of nameplates) {
      let guard = 0;
      while (guard < 3) {
        const hit = placedNames.some((o) => Math.abs(np.cx - o.cx) < (np.w + o.w) / 2 + 2 && Math.abs(np.y - o.y) < 12);
        if (!hit) break;
        np.y += 12;
        guard++;
      }
      placedNames.push(np);
      const bx = Math.round(np.cx - np.w / 2);
      ctx.fillStyle = np.isSelected ? 'rgba(245, 158, 11, 0.94)' : 'rgba(15, 20, 30, 0.78)';
      ctx.fillRect(bx, np.y, np.w, np.h);
      ctx.fillStyle = np.isSelected ? '#111827' : '#e2e8f0';
      ctx.fillText(np.label, np.cx, np.y + 8);
    }

    // Include Office Cat's bubble in the unified anti-overlap pass so it NEVER collides with desk owner's panic bubble!
    if (this.cat.pokeTimer > 0 && this.cat.pokeBubble) {
      const cp = gridToScreen(this.cat.gx, this.cat.gy);
      ctx.font = '600 8.5px system-ui, "Microsoft YaHei", sans-serif';
      const bw = Math.min(168, Math.round(ctx.measureText(this.cat.pokeBubble).width + 12));
      bubbles.push({
        cx: Math.round(cp.x),
        y: Math.round(cp.y - (this.cat.mischiefState !== 'perched' ? 42 : 56)),
        w: bw,
        h: 14,
        shown: this.cat.pokeBubble,
        iconBadge: null,
        bg: '#fff7ed',
        fg: '#9a3412',
        priority: 3,
      });
    }

    // 2. Vertical Bubble Anti-Overlap Pass: gently lift colliding bubbles by 16px so ZERO text ever overlaps!
    bubbles.sort((a, b) => a.y - b.y || b.priority - a.priority);
    const placed = [];
    for (const b of bubbles) {
      let guard = 0;
      while (guard < 4) {
        const hit = placed.some((o) => Math.abs(b.cx - o.cx) < (b.w + o.w) / 2 + 3 && Math.abs(b.y - o.y) < 16);
        if (!hit) break;
        b.y -= 16;
        guard++;
      }
      placed.push(b);
    }

    for (const b of placed) {
      this.drawSpeechBubble(ctx, b);
    }

    // 3. Interactive Prop Bubbles (Clock chime, Coffee treat, Whiteboard jokes, Vinyl party!)
    for (const pb of this.propBubbles) {
      ctx.font = '600 8.5px system-ui, "Microsoft YaHei", sans-serif';
      const w = Math.min(184, Math.round(ctx.measureText(pb.text).width + 12));
      this.drawSpeechBubble(ctx, { cx: pb.x, y: pb.y, w, h: 15, shown: pb.text, bg: pb.bg, fg: pb.fg });
    }
  }

  drawSpeechBubble(ctx, b) {
    const rx = Math.round(b.cx - b.w / 2);
    ctx.fillStyle = b.bg;
    ctx.strokeStyle = '#2a1d19';
    ctx.lineWidth = 1;
    ctx.fillRect(rx, b.y, b.w, b.h);
    ctx.strokeRect(rx + 0.5, b.y + 0.5, b.w, b.h);

    if (b.shown) {
      ctx.fillStyle = b.bg;
      ctx.beginPath();
      ctx.moveTo(b.cx - 3, b.y + b.h);
      ctx.lineTo(b.cx + 3, b.y + b.h);
      ctx.lineTo(b.cx, b.y + b.h + 4);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#2a1d19';
      ctx.beginPath();
      ctx.moveTo(b.cx - 3, b.y + b.h + 0.5);
      ctx.lineTo(b.cx, b.y + b.h + 4);
      ctx.lineTo(b.cx + 3, b.y + b.h + 0.5);
      ctx.stroke();

      ctx.fillStyle = b.fg;
      ctx.font = '600 8.5px system-ui, "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(b.shown, b.cx, b.y + 10);
    } else {
      ctx.fillStyle = b.fg;
      ctx.font = 'bold 8.5px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(b.iconBadge, b.cx, b.y + 10);
    }
  }

  drawCat(ctx) {
    const cat = this.cat;
    const p = gridToScreen(cat.gx, cat.gy);
    const inMischief = cat.mischiefState !== 'perched';
    const beingPetted = !inMischief && [...this.avatars.values()].some(
      (a) => a.slackSpotId === 'cat_watch' && a.path.length === 0 && (a.actor?.workState === 'idle_roam' || a.actor?.workState === 'idle_short')
    );
    const img = (!inMischief && !beingPetted && cat.sleeping) ? this.sprites.office_cat_sleep : this.sprites.office_cat_sit;
    if (!img) return;

    // Parabolic hop arc when jumping down to / back from a desk keyboard!
    let arcY = 0;
    let baseOffsetY = -59;
    let wiggleX = 0;
    if (cat.mischiefState === 'go' || cat.mischiefState === 'back') {
      const t = Math.max(0, Math.min(1, cat.mischiefProgress));
      arcY = -Math.sin(t * Math.PI) * 26;
      baseOffsetY = cat.mischiefState === 'go' ? (-59 + t * 14) : (-45 - t * 14);
    } else if (cat.mischiefState === 'type') {
      baseOffsetY = -45;
      wiggleX = Math.round(Math.sin(this.elapsed * 26) * 1.5);
    }

    const breath = beingPetted
      ? (Math.sin(this.elapsed * 6.5) > 0.2 ? -1 : 0)
      : (!inMischief && cat.sleeping ? (Math.sin(this.elapsed * 2.4) > 0.5 ? -0.5 : 0) : 0);
    const drawX = Math.round(p.x - 24 + wiggleX);
    const drawY = Math.round(p.y + baseOffsetY + arcY + breath);

    // #3 High-Cache Money Cat subtle golden halo shimmer!
    if (this.cacheHitPct >= 90 && !inMischief) {
      const glow = 0.16 + 0.08 * Math.sin(this.elapsed * 4.0);
      ctx.fillStyle = `rgba(250, 204, 21, ${glow.toFixed(2)})`;
      ctx.beginPath();
      ctx.ellipse(Math.round(p.x), Math.round(p.y - 34), 13, 9, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.drawImage(img, drawX, drawY, 48, 48);
  }

  render() {
    if (this.canvas.width < 10 || this.canvas.height < 10) {
      this.resize();
      if (this.canvas.width < 10 || this.canvas.height < 10) return;
    }
    const ctx = this.ctx;
    const W = this.canvas.width;
    const H = this.canvas.height;
    const dpr = this.dpr || 1;
    const cssW = W / dpr;
    const cssH = H / dpr;

    ctx.save();
    ctx.scale(dpr, dpr);
    // Sharp-Bilinear smoothing: 3x crisp-upscaled sprites + 1:1 DPI vector shell = smooth uniform lines at every size!
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    const mood = getTimeMood(this.timeMoodOverride);

    ctx.fillStyle = mood === 'night' ? '#111521' : (mood === 'sunset' ? '#241c24' : '#1f2532');
    ctx.fillRect(0, 0, cssW, cssH);

    ctx.translate(cssW / 2, cssH / 2);
    ctx.scale(this.cam.zoom, this.cam.zoom);
    ctx.translate(this.cam.x, this.cam.y);

    const mgrAv = this.avatars.get('tech_lead');
    const managerPlanning = Boolean(mgrAv && mgrAv.actor?.workState === 'working');
    const ambientTint = drawOfficeShell(ctx, this.elapsed, mood, this.props, {
      managerPlanning,
      clockChimeTimer: this.clockChimeTimer,
      vinylParty: this.vinylParty,
    });

    const deskStates = this.computeDeskStates();
    const desAv = [...this.avatars.values()].find((a) => a.role === 'designer');
    const designerVibing = Boolean(
      desAv && desAv.path.length === 0 && (desAv.actor?.workState === 'idle_roam' || desAv.actor?.workState === 'idle_short')
    );

    const renderables = [];
    for (const f of FURNITURE) {
      if (f.elastic && !this.elasticActive) continue;
      if (f.type === 'desk') {
        const chairItem = { type: 'chair', gx: f.gx - 0.68, gy: f.gy - 0.08 };
        renderables.push({
          depth: f.gx + f.gy - 0.85,
          draw: () => drawFurnitureItem(ctx, chairItem, { timeSec: this.elapsed, mood, designerVibing, vinylParty: this.vinylParty, coffeeBurstTimer: this.coffeeBurstTimer, props: this.props }),
        });
      }
      renderables.push({
        depth: f.gx + f.gy + (f.type.startsWith('glass') ? 0.38 : f.type === 'desk' ? 0.15 : 0.05),
        draw: () => drawFurnitureItem(ctx, f, { timeSec: this.elapsed, mood, deskState: deskStates.get(f.id), designerVibing, vinylParty: this.vinylParty, coffeeBurstTimer: this.coffeeBurstTimer, props: this.props }),
      });
    }

    for (const av of this.avatars.values()) {
      let depth = av.gx + av.gy + 0.25;
      if (this.isSeatedAtDesk(av)) {
        depth = av.station.gx + av.station.gy - 0.25;
      } else if (this.isSeatedLounge(av)) {
        // Strictly IN FRONT of sofa_main (9.85 + 4.05 + 0.05 = 13.95) & BEHIND coffee_table (10.65 + 5.15 + 0.05 = 15.85)!
        depth = 14.55 + (av.slackSpotId === 'sofa_left' ? 0.08 : 0);
      }
      renderables.push({ depth, draw: () => this.drawAvatar(ctx, av) });
    }

    renderables.push({ depth: this.bear.gx + this.bear.gy + 0.25, draw: () => this.drawAvatar(ctx, this.bear) });
    renderables.push({
      depth: this.cat.gx + this.cat.gy + (this.cat.mischiefState !== 'perched' ? 0.90 : 0.45),
      draw: () => this.drawCat(ctx),
    });

    renderables.sort((a, b) => a.depth - b.depth);
    for (const r of renderables) r.draw();

    this.social.drawChatLinks(ctx, this.avatars, this.bear, this.elapsed);
    this.drawLabelsPass(ctx);

    for (const pr of this.projectiles) {
      const a = gridToScreen(pr.fromX, pr.fromY);
      const b = gridToScreen(pr.toX, pr.toY);
      const t = pr.progress;
      const x = a.x + (b.x - a.x) * t;
      const y = a.y + (b.y - a.y) * t - 26 - Math.sin(t * Math.PI) * 40;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y - 24);
      ctx.quadraticCurveTo((a.x + b.x) / 2, (a.y + b.y) / 2 - 64, b.x, b.y - 24);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.font = '14px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(pr.icon, Math.round(x), Math.round(y));
    }

    for (const pt of this.particles) {
      const alpha = Math.max(0, Math.min(1, pt.life / pt.maxLife));
      ctx.globalAlpha = alpha;
      if (pt.kind === 'confetti') {
        ctx.fillStyle = pt.color;
        ctx.fillRect(Math.round(pt.x), Math.round(pt.y), 4, 4);
      } else if (pt.kind === 'zzz') {
        ctx.fillStyle = '#e0f2fe';
        ctx.font = 'bold 10px monospace';
        ctx.fillText('Z', Math.round(pt.x), Math.round(pt.y));
      } else if (pt.kind === 'heart') {
        ctx.font = '12px sans-serif';
        ctx.fillText('🧡', Math.round(pt.x), Math.round(pt.y));
      } else {
        ctx.font = '12px sans-serif';
        ctx.fillText(pt.glyph || '🎵', Math.round(pt.x), Math.round(pt.y));
      }
      ctx.globalAlpha = 1;
    }

    if (ambientTint) {
      ctx.restore();
      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.fillStyle = ambientTint;
      ctx.fillRect(0, 0, cssW, cssH);
    }

    ctx.restore();
  }

  isHighMotion() {
    if (this.dragging || this.followActive) return true;
    if (this.projectiles.length > 0 || this.particles.length > 0) return true;
    if (this.cat.mischiefState !== 'perched') return true;
    if (this.bear.path.length > 0 || this.bear.jumpTimer > 0) return true;
    if (this.clockChimeTimer > 0 || this.vinylParty || this.coffeeBurstTimer > 0) return true;
    for (const av of this.avatars.values()) {
      if (av.path.length > 0 || av.jumpTimer > 0) return true;
    }
    return false;
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.lastTs = performance.now();
    this.lastRenderTs = 0;
    this.needsImmediateRender = true;
    const loop = (ts) => {
      if (!this.running) return;
      const highMotion = this.isHighMotion();
      // Adaptive frame pacing: 60 FPS during walks/projectiles/drag/particles, 20 FPS when everyone is stationary (~67% GPU/CPU savings!)
      const minIntervalMs = highMotion ? 0 : 48;
      if (this.needsImmediateRender || (ts - this.lastRenderTs) >= minIntervalMs) {
        const dt = Math.min(0.1, Math.max(0, (ts - this.lastTs) / 1000));
        this.lastTs = ts;
        this.lastRenderTs = ts;
        this.needsImmediateRender = false;
        this.update(dt);
        this.render();
      }
      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  stop() {
    this.running = false;
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.rafId = 0;
  }
}
