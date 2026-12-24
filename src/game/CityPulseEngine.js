/**
 * 网上柳州（LIUZHOU ONLINE）· 全城同频脉冲引擎（CityPulseEngine）
 *
 * - 4 大柳州全城热点严格按墙钟时间每 15 分钟轮换（全服玩家同频看到同一热点与倒计时）
 * - 提供精准柳州片区地理定位 getDistrictNameAt(x, z)，供城内导航与好友实时位置标注
 * - 全文件 0 系统 Emoji
 */

export const PULSE_SLOT_DURATION_MS = 15 * 60 * 1000;

export const CITY_PULSE_EVENTS = Object.freeze([
  Object.freeze({
    id: 'fengqing_night',
    name: '风情港音乐喷泉与夜市黄金时刻',
    area: '风情港',
    badge: '人气飙升',
    subtitle: '江心水舞灯光全开 · 滨江夜市开张',
    bonusMult: 1.6,
    bonusLabel: '摆摊/冲冲冲 ×1.6',
    bonusCategories: Object.freeze(['stall', 'riverrush']),
    x: -460,
    y: -2.2,
    z: 444,
  }),
  Object.freeze({
    id: 'wenhui_fish_tide',
    name: '文惠桥底柳江鱼王潮',
    area: '文惠桥北',
    badge: '鱼王出没',
    subtitle: '桥墩洄水大物翻涌 · 亲水钓台爆护中',
    bonusMult: 1.5,
    bonusLabel: '精钓收益 ×1.5',
    bonusCategories: Object.freeze(['fishing']),
    x: 132,
    y: -2.2,
    z: 335,
  }),
  Object.freeze({
    id: 'bridge_speed_run',
    name: '九桥车友夜跑测速集结',
    area: '文惠大桥',
    badge: '车友集结',
    subtitle: '九号与街头车队刷新沿江测速门榜单',
    bonusMult: 1.5,
    bonusLabel: '测速/漂移 ×1.5',
    bonusCategories: Object.freeze(['speedtrap', 'drift']),
    x: 118,
    y: 2.0,
    z: 302,
  }),
  Object.freeze({
    id: 'yaobu_photo_hour',
    name: '窑埠古镇实景大片黄金光',
    area: '窑埠古镇',
    badge: '出片胜地',
    subtitle: '龙城阁飞檐倒影绝佳光影 · 拍一张江岸日漫大片',
    bonusMult: 1.6,
    bonusLabel: '窑埠航拍/摆摊/探索 ×1.6',
    bonusCategories: Object.freeze(['stall', 'explore', 'photo', 'drone']),
    x: 1062,
    y: -2.2,
    z: -326,
  }),
]);

const DISTRICT_ANCHORS = Object.freeze([
  Object.freeze({ name: '柳江湾景公寓 1802', x: -56, z: 352, r: 42 }),
  Object.freeze({ name: '东门·湾景站', x: -52, z: 402, r: 52 }),
  Object.freeze({ name: '东门城楼', x: 48, z: 224, r: 105 }),
  Object.freeze({ name: '文惠桥滨江', x: 132, z: 330, r: 130 }),
  Object.freeze({ name: '风情港', x: -460, z: 465, r: 190 }),
  Object.freeze({ name: '五星美食街', x: -330, z: 120, r: 150 }),
  Object.freeze({ name: '青云老街', x: -856, z: 224, r: 170 }),
  Object.freeze({ name: '人民广场 · 地王', x: -535, z: -560, r: 290 }),
  Object.freeze({ name: '金沙角', x: 345, z: 25, r: 190 }),
  Object.freeze({ name: '市委东门 · 江心洲', x: 240, z: -1518, r: 240 }),
  Object.freeze({ name: '西来古寺', x: -1350, z: -182, r: 220 }),
  Object.freeze({ name: '窑埠古镇', x: 1080, z: -335, r: 260 }),
  Object.freeze({ name: '柳州工业博物馆', x: 1365, z: -880, r: 260 }),
  Object.freeze({ name: '柳州文庙', x: 626, z: 528, r: 220 }),
  Object.freeze({ name: '马鞍山公园', x: -240, z: 1380, r: 380 }),
  Object.freeze({ name: '广西科大 · 万象城', x: 3360, z: -1120, r: 460 }),
  Object.freeze({ name: '柳宗元雕像广场', x: 3910, z: 90, r: 260 }),
  Object.freeze({ name: '白沙大桥 · 白帆广场', x: 764, z: -3720, r: 340 }),
  Object.freeze({ name: '壶东大桥', x: 340, z: -2395, r: 300 }),
  Object.freeze({ name: '文昌大桥', x: 640, z: -935, r: 280 }),
]);

function formatMMSS(ms) {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function createCityPulseEngine({
  progressStore = null,
  worldClock = null,
} = {}) {
  const listeners = new Set();
  let disposed = false;
  let tickAcc = 0;
  let lastSlotIndex = -1;
  let lastSecKey = '';
  let serverPulseOverride = null;

  function emitListeners(pulse, rotated = false) {
    for (const fn of listeners) {
      try {
        fn({ pulse, rotated });
      } catch (err) {
        console.warn('[CityPulseEngine] listener error:', err);
      }
    }
  }

  function normalizeServerPulseOverride(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const now = Date.now();
    const rawEndsAt = Number(raw.endsAtMs ?? raw.endsAt ?? raw.ends_at ?? 0);
    const durationMin = Number(raw.durationMin ?? raw.durationMinutes ?? 0);
    const endsAtMs =
      Number.isFinite(rawEndsAt) && rawEndsAt > 0
        ? Math.floor(rawEndsAt)
        : Number.isFinite(durationMin) && durationMin > 0
          ? now + Math.round(durationMin * 60 * 1000)
          : 0;
    if (endsAtMs > 0 && endsAtMs <= now) return null;

    const presetKey = String(raw.presetId || raw.preset_id || raw.id || '').trim();
    const presetIdx = presetKey ? CITY_PULSE_EVENTS.findIndex((e) => e.id === presetKey) : -1;
    const preset = presetIdx >= 0 ? CITY_PULSE_EVENTS[presetIdx] : null;

    if (preset) {
      const mult = Number(raw.bonusMult ?? raw.bonus_mult);
      const cats = Array.isArray(raw.bonusCategories)
        ? raw.bonusCategories.map((c) => String(c || '').trim().toLowerCase()).filter(Boolean)
        : preset.bonusCategories;
      return {
        ...preset,
        name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : preset.name,
        area: typeof raw.area === 'string' && raw.area.trim() ? raw.area.trim() : preset.area,
        badge: typeof raw.badge === 'string' && raw.badge.trim() ? raw.badge.trim() : preset.badge,
        subtitle: typeof raw.subtitle === 'string' && raw.subtitle.trim() ? raw.subtitle.trim() : preset.subtitle,
        bonusMult: Number.isFinite(mult) && mult > 0 ? mult : preset.bonusMult,
        bonusLabel:
          typeof raw.bonusLabel === 'string' && raw.bonusLabel.trim()
            ? raw.bonusLabel.trim()
            : Number.isFinite(mult) && mult > 0
              ? `${preset.area}收益 ×${mult}`
              : preset.bonusLabel,
        bonusCategories: cats.length ? cats : preset.bonusCategories,
        x: Number.isFinite(Number(raw.x)) ? Number(raw.x) : preset.x,
        y: Number.isFinite(Number(raw.y)) ? Number(raw.y) : preset.y,
        z: Number.isFinite(Number(raw.z)) ? Number(raw.z) : preset.z,
        slotIndex: presetIdx,
        endsAtMs,
        isServerOverride: true,
      };
    }

    const customName = String(raw.name || raw.title || '').trim();
    if (!customName) return null;
    const customMult = Number(raw.bonusMult ?? raw.bonus_mult ?? 1.5);
    const mult = Number.isFinite(customMult) && customMult > 0 ? customMult : 1.5;
    const area = String(raw.area || raw.district || '百里柳江').trim() || '百里柳江';
    const rawCats = Array.isArray(raw.bonusCategories)
      ? raw.bonusCategories
      : typeof raw.bonusCategories === 'string'
        ? raw.bonusCategories.split(',')
        : null;
    const bonusCategories =
      rawCats && rawCats.length
        ? rawCats.map((c) => String(c || '').trim().toLowerCase()).filter(Boolean)
        : ['stall', 'fishing', 'ringtoss', 'riverrush', 'speedtrap', 'drift', 'explore', 'photo', 'drone', 'boardgames'];

    return {
      id: String(raw.id || `server_pulse_${now.toString(36)}`).trim(),
      name: customName,
      area,
      badge: String(raw.badge || '全服热潮').trim() || '全服热潮',
      subtitle: String(raw.subtitle || '全城限时运营热潮火热进行中').trim(),
      bonusMult: mult,
      bonusLabel: String(raw.bonusLabel || `活动收益 ×${mult}`).trim(),
      bonusCategories,
      x: Number.isFinite(Number(raw.x)) ? Number(raw.x) : -460,
      y: Number.isFinite(Number(raw.y)) ? Number(raw.y) : -2.2,
      z: Number.isFinite(Number(raw.z)) ? Number(raw.z) : 444,
      slotIndex: -1,
      endsAtMs,
      isServerOverride: true,
    };
  }

  function setServerPulseOverride(override = null) {
    const next = normalizeServerPulseOverride(override);
    serverPulseOverride = next;
    const pulse = getCurrentPulse();
    lastSlotIndex = pulse.slotIndex;
    lastSecKey = `${pulse.isServerOverride ? `ov:${pulse.id}` : pulse.slotIndex}:${pulse.countdownText}`;
    emitListeners(pulse, true);
    return serverPulseOverride;
  }

  function getServerPulseOverride() {
    if (serverPulseOverride && serverPulseOverride.endsAtMs > 0 && Date.now() >= serverPulseOverride.endsAtMs) {
      serverPulseOverride = null;
    }
    return serverPulseOverride;
  }

  function computePulse(now = Date.now()) {
    const slotNum = Math.floor(now / PULSE_SLOT_DURATION_MS);
    const slotIndex = ((slotNum % CITY_PULSE_EVENTS.length) + CITY_PULSE_EVENTS.length) % CITY_PULSE_EVENTS.length;
    const nextEvent = CITY_PULSE_EVENTS[(slotIndex + 1) % CITY_PULSE_EVENTS.length];

    if (serverPulseOverride) {
      if (serverPulseOverride.endsAtMs > 0 && now >= serverPulseOverride.endsAtMs) {
        serverPulseOverride = null;
      } else {
        const remainingMs = serverPulseOverride.endsAtMs > 0 ? Math.max(0, serverPulseOverride.endsAtMs - now) : 0;
        return {
          ...serverPulseOverride,
          remainingMs,
          remainingSec: remainingMs > 0 ? Math.ceil(remainingMs / 1000) : 0,
          countdownText: serverPulseOverride.endsAtMs > 0 ? formatMMSS(remainingMs) : '全服活动中',
          nextEvent,
        };
      }
    }

    const elapsedInSlot = now % PULSE_SLOT_DURATION_MS;
    const remainingMs = Math.max(0, PULSE_SLOT_DURATION_MS - elapsedInSlot);
    const ev = CITY_PULSE_EVENTS[slotIndex];
    return {
      ...ev,
      slotIndex,
      remainingMs,
      remainingSec: Math.ceil(remainingMs / 1000),
      countdownText: formatMMSS(remainingMs),
      nextEvent,
      isServerOverride: false,
    };
  }

  function getCurrentPulse() {
    return computePulse(Date.now());
  }

  function getAllPulses() {
    const cur = getCurrentPulse();
    const list = CITY_PULSE_EVENTS.map((ev, idx) => ({
      ...ev,
      isActive: cur.slotIndex === idx && (!cur.isServerOverride || cur.id === ev.id),
      countdownText: cur.slotIndex === idx && (!cur.isServerOverride || cur.id === ev.id) ? cur.countdownText : '即将轮换',
    }));
    if (cur.isServerOverride && cur.slotIndex === -1) {
      list.unshift({
        ...cur,
        isActive: true,
      });
    }
    return list;
  }

  function getActiveBonusFor(category, pos = null) {
    const pulse = getCurrentPulse();
    const cat = String(category || '').trim().toLowerCase();
    const cats = Array.isArray(pulse.bonusCategories) ? pulse.bonusCategories : [];
    const matched = Boolean(cat && (cats.includes('*') || cats.includes('all') || cats.includes(cat)));
    if (!matched) {
      return {
        mult: 1,
        isHotspot: false,
        inWrongDistrict: false,
        distanceM: null,
        pulse,
        label: '',
        hint: '',
      };
    }

    const activeMult = Number(pulse.bonusMult) > 1 ? Number(pulse.bonusMult) : 1;
    const isCityWideOverride = Boolean(
      pulse.isServerOverride && pulse.slotIndex === -1 && (!pulse.area || pulse.area === '百里柳江')
    );

    const hasPos = Boolean(pos && Number.isFinite(Number(pos.x)) && Number.isFinite(Number(pos.z)));
    if (hasPos) {
      const px = Number(pos.x);
      const pz = Number(pos.z);
      const dist = Math.hypot(px - pulse.x, pz - pulse.z);
      const district = getDistrictNameAt(px, pz);
      const inArea = Boolean(
        pulse.area && district && (district.includes(pulse.area) || pulse.area.includes(district))
      );
      const isHotspot = isCityWideOverride || dist <= 280 || inArea;
      if (!isHotspot) {
        return {
          mult: 1,
          isHotspot: false,
          inWrongDistrict: true,
          distanceM: Math.round(dist),
          pulse,
          label: '',
          hint: `前往【${pulse.area}】享 ${pulse.bonusLabel || `×${activeMult}`}`,
        };
      }
      return {
        mult: activeMult,
        isHotspot: true,
        inWrongDistrict: false,
        distanceM: Math.round(dist),
        pulse,
        label: pulse.bonusLabel || pulse.badge || '',
        hint: '',
      };
    }

    // 未传入坐标时（如 HUD 预告展示）返回当前全城脉冲元数据
    return {
      mult: activeMult,
      isHotspot: isCityWideOverride,
      inWrongDistrict: false,
      distanceM: null,
      pulse,
      label: pulse.bonusLabel || pulse.badge || '',
      hint: '',
    };
  }

  function getDistrictNameAt(x, z) {
    const px = Number(x);
    const pz = Number(z);
    if (!Number.isFinite(px) || !Number.isFinite(pz)) return '百里柳江';

    let bestName = '';
    let bestScore = Infinity;
    for (let i = 0; i < DISTRICT_ANCHORS.length; i++) {
      const a = DISTRICT_ANCHORS[i];
      const d = Math.hypot(px - a.x, pz - a.z);
      if (d <= a.r) {
        const score = d / a.r;
        if (score < bestScore) {
          bestScore = score;
          bestName = a.name;
        }
      }
    }
    if (bestName) return bestName;

    if (px > 1800) return '河东文昌片区';
    if (px < -1050) return '柳江西岸';
    if (pz < -1200) return '柳北滨江';
    if (pz > 820) return '鱼峰南岸';
    return '城中半岛 · 百里柳江';
  }

  function onChange(fn) {
    if (typeof fn !== 'function') return () => {};
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  function update(dt) {
    if (disposed) return;
    tickAcc += Math.max(0, Number(dt) || 0);
    if (tickAcc < 1.0) return;
    tickAcc = 0;

    const pulse = getCurrentPulse();
    const secKey = `${pulse.isServerOverride ? `ov:${pulse.id}` : pulse.slotIndex}:${pulse.countdownText}`;
    if (secKey === lastSecKey) return;
    const rotated = lastSlotIndex !== -1 && lastSlotIndex !== pulse.slotIndex;
    lastSlotIndex = pulse.slotIndex;
    lastSecKey = secKey;

    emitListeners(pulse, rotated);
  }

  function dispose() {
    disposed = true;
    listeners.clear();
  }

  return {
    events: CITY_PULSE_EVENTS,
    getCurrentPulse,
    getCurrentEvent: getCurrentPulse,
    setServerPulseOverride,
    getServerPulseOverride,
    getAllPulses,
    getActiveBonusFor,
    getDistrictNameAt,
    update,
    onChange,
    dispose,
  };
}
