import { Group } from 'three';

// 只读世界时钟。营业、行人和车流共用同一套分段，不触碰服务器结算和玩家日历。
export const RHYTHMS = Object.freeze(
  [
    { id: 'quiet', name: '凌晨', time: '02:00–06:00', crowd: 0.17, traffic: 0.24, music: false },
    { id: 'breakfast', name: '清晨', time: '06:00–09:00', crowd: 0.77, traffic: 1, music: false },
    { id: 'day', name: '白天', time: '09:00–16:00', crowd: 0.91, traffic: 0.82, music: false },
    { id: 'dusk', name: '傍晚', time: '16:00–18:30', crowd: 1, traffic: 1, music: false },
    { id: 'evening', name: '入夜', time: '18:30–22:00', crowd: 1, traffic: 0.75, music: true },
    { id: 'supper', name: '宵夜', time: '22:00–02:00', crowd: 0.52, traffic: 0.46, music: false },
  ].map(Object.freeze)
);

export function rhythmAt(hours) {
  const h = hours >= 0 && hours < 24 ? hours : ((hours % 24) + 24) % 24;
  return RHYTHMS[h < 2 || h >= 22 ? 5 : h < 6 ? 0 : h < 9 ? 1 : h < 16 ? 2 : h < 18.5 ? 3 : 4];
}

const LIGHTS = new WeakMap();

// 灯具使用同一时钟、同一色调。平滑开关，切换白模、快进世界或切换账户时不遗留补光。
export function streetUniforms(lib) {
  let u = LIGHTS.get(lib);
  if (!u) {
    u = { scheduled: [], outdoors: [], hour: { value: 10.5 }, seconds: { value: 0 }, rain: { value: 0 } };
    LIGHTS.set(lib, u);
  }
  return u;
}

// 用已有窗格哈希控制哪扇窗熄灯。23 点起逐户熄灯，凌晨保留值夜的楼层，清晨逐渐亮起。
export function windowActivity(h) {
  const t = h < 12 ? h + 24 : h;
  const ease = (v) => (v <= 0 ? 0 : v >= 1 ? 1 : v * v * (3 - 2 * v));
  return 1 - 0.792 * ease((t - 22.65) / 3.57) + 0.792 * ease((t - 29.25) / 2.21);
}

export function updateStreetClock(lib, hours, seconds, rain) {
  const u = streetUniforms(lib);
  if (Math.floor(hours * 60) !== Math.floor(u.hour.value * 60)) {
    for (const { node, span, inverse } of u.scheduled) node.visible = onDuty(span, hours) !== inverse;
  }
  if (lib.pbrUniforms?.uOccupiedWindows) lib.pbrUniforms.uOccupiedWindows.value = windowActivity(hours);
  u.hour.value = hours;
  u.seconds.value = seconds;
  if (u.rain.value > 0.15 !== rain > 0.15) {
    for (const node of u.outdoors) node.visible = !(rain > 0.15);
  }
  u.rain.value = rain || 0;
}

export function onDuty({ start, end }, hour) {
  return end > start ? hour >= start && hour < end : hour >= start || hour < end;
}

export function showDuring(lib, node, span, inverse = false) {
  const state = streetUniforms(lib);
  // 有独立作息的物件不能并入静态几何，否则首次加载时的开关状态会固化。
  // 远景裁剪独立控制子网格。用父节点承接营业开关，防止从远景返回时误亮。
  const gate = new Group();
  gate.name = node.name + 'Hours';
  gate.userData.noMerge = true;
  node.parent.add(gate);
  gate.add(node);
  state.scheduled.push({ node: gate, span, inverse });
  gate.visible = onDuty(span, state.hour.value) !== inverse;
  return node;
}

export function trafficTarget(rhythm, kind, cap) {
  // 午后和早高峰沿用原车池上限。夜间出租车和电动车占比提高，凌晨公交收车。
  const factor =
    rhythm.id === 'quiet' && kind === 'cityBus'
      ? 0
      : kind === 'liuzhouTaxi' && (rhythm.id === 'supper' || rhythm.id === 'quiet')
        ? rhythm.traffic + 0.25
        : kind === 'ebikeRider' && (rhythm.id === 'supper' || rhythm.id === 'evening')
          ? rhythm.traffic + 0.19
          : rhythm.traffic;
  return Math.round(Math.min(1, factor) * cap);
}
