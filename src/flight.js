import { damageState, responsible } from './vehicles.js';
const get = (s, re) => s.match(re)?.[1]?.trim() || '';
const join = (...xs) => xs.filter(Boolean).join(' · ');
const why = {
  Combat: '战斗',
  SelfDestruct: '自毁',
  Collision: '碰撞',
  Boundary: '边界',
  BoundaryViolation: '越界',
  Ejection: '弹射',
  Eject: '弹射',
  ShipItemCritical: '组件严重受损',
  OutOfBounds: '越界',
  SelfDestruction: '自毁',
};
const model = (s) => s.replace(/_\d+$/, '');
const display = (s) => model(s).replace(/_/g, ' ');
const known = (id) => id && !/^(0+|unknown|<unknown>|none|null|invalid|-1)$/i.test(id);
function combat(c) {
  const states = new Map(),
    bursts = new Map(),
    victims = new Map();
  const mine = (v) => !!v && (v === c.me || v === c.pid);
  for (const l of c.lines) {
    const { tag, s, n, t } = l;
    if (c.used.has(n)) continue;
    if (/^Vehicle (Destroyed|Destruction)$/.test(tag)) {
      const full = get(s, /Vehicle '([^']+)'/i),
        vehicle = get(s, /class '([^']+)'/) || model(full),
        id = get(s, /Vehicle '[^']+'\s*\[(\d+)\]/i) || get(full, /_(\d+)$/);
      const level = s.match(/(?:destroy )?level\s*\[?(\d+)\]?\s*(?:->|to)\s*\[?(\d+)/i);
      const from = level?.[1],
        to = level?.[2],
        reason = get(s, /reason\s*\[([^\]]+)\]/i),
        owner = get(s, /owner player \[(\d+)/),
        driver = get(s, /driver \[(\d+)/);
      const killer = get(s, /(?:killer|caused by) '([^']+)'/i),
        killerId = get(s, /(?:killer|caused by) '[^']+'\s*\[(\d+)/i),
        area = get(s, /in zone '([^']+)'/);
      const last = states.get(id);
      if (
        known(id) &&
        level &&
        last &&
        last.f.前等级 === from &&
        last.f.后等级 === to &&
        last.f.原因 === reason &&
        last.f.责任来源 === killer &&
        t >= last.t &&
        t - last.t < 2000
      ) {
        c.link(last, l);
        continue;
      }
      const detail = Object.hasOwn(why, reason) ? why[reason] : reason;
      const [state, explanation] = damageState(from, to);
      const e = c.add(
        l,
        'destroy',
        '载具损毁',
        '载具损毁',
        '',
        {
          载具: vehicle,
          实体ID: id,
          区域: area,
          原因: reason,
          原因说明: detail,
          前等级: from,
          后等级: to,
          损毁状态: state,
          损毁说明: explanation,
          所有者ID: owner,
          驾驶员ID: driver,
          责任来源: killer,
          责任人ID: killerId,
          标志: get(s, /flags \[(\d+)/),
          权限: get(s, /authority \[(\d+)/),
        },
        { mine: [killer, killerId, driver, owner].some(mine), label: '载具损毁', unit: '辆' },
      );
      states.set(id, e);
      const attribution = known(killerId) ? killerId : known(killer) ? killer : '';
      if (!attribution || !reason || !known(id)) continue;
      const key = attribution + '|' + reason;
      let b = bursts.get(key);
      if (!b || t - b.first.t > 250 || t < b.first.t || b.seen.has(id)) {
        b = { first: e, seen: new Set(), rows: [] };
        bursts.set(key, b);
      }
      b.rows.push(e);
      b.seen.add(id);
      e.group = `damage:${b.first.n}`;
      const results = [...new Set(b.rows.map((item) => item.f.损毁状态))];
      const outcome =
        results.length === 1
          ? results[0]
          : results.map((key) => `${key} ${b.rows.filter((x) => x.f.损毁状态 === key).length} 辆`).join('，');
      const who = responsible(e.f);
      b.first.summary = join(detail, outcome, who && `来源：${who}`, `${t - b.first.t} 毫秒`);
    } else if (tag === 'FatalCollision' || /Fatal Collision occur?red for vehicle/i.test(s)) {
      const vehicle = get(s, /for vehicle\s+['"]?([^'"\s,\]]+)/i),
        pilot = get(s, /PlayerPilot:\s*(\w+)/i),
        hit = get(s, /hitting entity:\s*([^,\]]+)/i),
        zone = get(s, /Zone:\s*([^,\]]+)/i),
        distance = get(s, /Distance:\s*([\d.-]+)/i);
      c.add(
        l,
        'fatal',
        '致命碰撞',
        '致命碰撞',
        join(display(vehicle), zone, hit),
        {
          载具: vehicle,
          区域: zone,
          玩家驾驶: pilot === '1' ? '是' : pilot === '0' ? '否' : pilot,
          撞击实体: hit,
          距离: distance,
        },
        { bad: true },
      );
    } else if (tag === '[ActorState] Dead' || /Actor Death|Actor Death Event|Actor Killed/i.test(tag)) {
      const victim = get(s, /Actor '([^']+)'/i),
        actorId = get(s, /Actor '[^']+'\s*\[(\d+)/i),
        from = get(s, /(?:from zone|in zone|at location) '([^']+)'/i),
        to = get(s, /to zone '([^']+)'/i);
      const killer = get(s, /(?:killed by|killer|by actor|by) '([^']+)'/i),
        weapon = get(s, /(?:using|weapon) '([^']+)'/i),
        damage = get(s, /damage type '?([^'\s\]]+)/i);
      const suicide = (killer && victim === killer) || /\bsuicide\b/i.test(s);
      const f = {
        受害者: victim,
        玩家ID: actorId,
        凶手: killer,
        武器: weapon,
        伤害类型: damage,
        区域: from,
        目标区域: to,
        自杀: suicide ? '是' : killer ? '否' : '未记录',
      };
      const prev = victims.get(victim);
      if (victim && prev && t - prev.t < 1500 && (!killer || !prev.f.凶手 || killer === prev.f.凶手)) {
        c.link(prev, l);
        Object.assign(prev.f, Object.fromEntries(Object.entries(f).filter(([, v]) => v && v !== '未记录')));
        prev.mine ||= mine(killer);
        prev.text = join(victim, prev.f.凶手 && '来源：' + prev.f.凶手, prev.f.武器, from);
        continue;
      }
      const e = c.add(
        l,
        'death',
        '角色死亡',
        suicide ? '角色自杀' : killer ? '角色击杀' : '角色死亡',
        join(victim, killer && '来源：' + killer, weapon, from),
        f,
        { mine: [victim, actorId, killer].some(mine) },
      );
      victims.set(victim, e);
    } else if (tag === 'Vehicle Control Flow') {
      const vehicle = get(s, /control token for '([^']+)'/i),
        id = get(s, /control token for '[^']+'\s*\[(\d+)/i),
        player = get(s, /node \[(\d+)/);
      const title = /releasing|released|revoke/i.test(s)
        ? '释放控制权'
        : /granted/i.test(s)
          ? '取得控制权'
          : '控制权变化';
      c.add(
        l,
        'control',
        '载具控制',
        title,
        display(vehicle) || s.split('> ').at(-1).split(' [Team')[0],
        { 载具: model(vehicle), 实体ID: id, 玩家ID: player, 动作: title },
        { mine: mine(player) || s.includes('Local client') },
      );
    } else if (tag === 'ActorAction_ResetActionState') {
      const reason = get(s, /Reason: ([^,]+)/),
        player = get(s, /Player: (\S+)/);
      c.add(
        l,
        'actor',
        '角色状态',
        '动作状态重置',
        join(player, reason === 'Lost authority' ? '失去控制权' : reason),
        { 玩家: player, 原因: reason },
        { mine: mine(player) },
      );
    } else if (tag === '[EASpawn] SpawnStateTransition') {
      const player = get(s, /player:(\S+)/),
        before = get(s, /prev:(\w+)/),
        after = get(s, /next:(\w+)/);
      c.add(
        l,
        'respawn',
        ['角色状态', '竞技场'],
        '重生阶段',
        join(player, `${before} → ${after}`),
        { 玩家: player, 阶段: after },
        { mine: mine(player) },
      );
    }
  }
}

export function flight(c) {
  combat(c);
  const planning = new Map(),
    journeys = new Map(),
    aborts = new Map();
  let lastRoute, carriage;
  for (const l of c.lines) {
    if (c.used.has(l.n)) continue;
    const { s, tag, n, t } = l;
    if (
      !/Quantum|Routing|Route|^QT |Carriage|carriage|DockingTube|DockingAnimator|VehicleLandingGear/.test(tag)
    )
      continue;
    const ship = s.match(/\|\s*([\w-]+)\[(\d+)\]\|/),
      id = ship?.[2] || get(s, /Vehicle: (\d+)/),
      vehicle = model(ship?.[1] || '');
    const desc = s.split('|').at(-1).split(' [Team')[0];
    const route = (kind, title, text, f = {}, options = {}) => {
      const e = c.add(
        l,
        kind,
        '量子航行',
        title,
        text,
        { 载具: vehicle, 实体ID: id, ...f },
        { label: '量子航行', unit: '项', ...options },
      );
      const k = e.f.实体ID,
        p = journeys.get(k);
      if (k && p && t - p.t < 120000 && p.kind !== 'arrive') e.group = p.group ??= `trip:${p.n}`;
      if (k) journeys.set(k, e);
      return e;
    };
    if (
      /^(Calculate Route!?|Found Obstruction while Routing.*|Player Selected Quantum Target.*|Player Requested Fuel to Quantum Target.*)$/.test(
        tag,
      )
    ) {
      const projected = get(desc, /Projected Start Location is (.+?) for route/),
        dest = get(desc, /(?:destination |selected point |route to )(\d+)/),
        fuel = get(desc, /fuel estimate ([\d.]+)/);
      let e = planning.get(id);
      if (
        !e ||
        t - e.t > 3000 ||
        e.f.燃料估算 ||
        (projected && e.f.起点) ||
        (dest && e.f.目标ID && e.f.目标ID !== dest)
      ) {
        e = route(
          'route',
          '航线规划',
          '计算中',
          { 目标ID: dest, 量子状态: '规划中' },
          { steps: [], mine: /Player Selected|Player Requested/.test(tag) },
        );
        planning.set(id, e);
        lastRoute = e;
      }
      c.link(e, l);
      e.f.目标ID ||= dest;
      if (projected) e.f.起点 = projected;
      if (tag.includes('Obstruction')) {
        const obstruction = desc.match(
          /routing from (.+?) to (.+?) (?:Routing around )?Obstructing Entity (\d+)/i,
        );
        if (obstruction) {
          e.f.目标 = obstruction[2];
          e.f.阻挡实体 = obstruction[3];
          if (e.f.起点 !== obstruction[1]) e.f.绕行 = obstruction[1];
        }
      }
      if (fuel) {
        e.f.燃料估算 = String(+fuel);
        e.f.量子状态 = '规划完成';
      }
      e.text =
        join(
          [e.f.起点, e.f.目标 || e.f.目标ID].filter(Boolean).join(' → '),
          e.f.绕行 && '经 ' + e.f.绕行,
          e.f.燃料估算 && '燃料估算 ' + e.f.燃料估算,
        ) || display(vehicle);
      e.steps.push({
        n,
        title: projected ? '起点' : fuel ? '估算' : tag.includes('Obstruction') ? '阻挡与绕行' : '航点',
        text: desc,
      });
    } else if (tag.endsWith('CancelQuantumRoute')) {
      const prev = lastRoute && t - lastRoute.t < 120000 ? lastRoute : null;
      route(
        'cancelroute',
        '请求取消航线',
        prev?.f.目标 || prev?.f.目标ID || '星图',
        { 量子状态: '请求取消', 实体ID: prev?.f.实体ID, 载具: prev?.f.载具, 关联: prev ? '时间相邻' : '' },
        { mine: true },
      );
      lastRoute = null;
      planning.clear();
    } else if (tag.startsWith('Quantum Drive Arrived')) {
      const source = c.events
        .filter((x) => x.kind === 'control' && x.f.实体ID === id && x.n < n && x.mine)
        .at(-1);
      const who = source?.title === '取得控制权' ? '本人控制' : '未确认';
      route(
        'arrive',
        '量子到达',
        join(display(vehicle), who),
        { 量子状态: '到达', 归属: who },
        { mine: who === '本人控制' },
      );
    } else if (tag.startsWith('QT Abort') || tag === 'QT Replica Abort In Flight') {
      const reason = /No Target/.test(tag)
        ? '缺失校准目标'
        : /Spool Changed/.test(tag)
          ? '充能状态变化'
          : get(s, /LastExitReason: (\w+)/) || '同步中止';
      let e = aborts.get(id);
      if (!e || t - e.t > 500 || tag !== 'QT Replica Abort In Flight' || e.f.同步标志) {
        e = route(
          'abort',
          '量子中止',
          join(reason, id),
          {
            原因: reason,
            驱动器ID: get(s, /Drive: (\d+)/),
            阶段: get(s, /state: (\w+)/i),
            前状态: get(s, /Previous: (\w+)/),
            后状态: get(s, /New: (\w+)/),
          },
          { bad: true },
        );
        aborts.set(id, e);
      }
      c.link(e, l);
      if (tag.startsWith('QT Replica')) {
        e.f.同步标志 = get(s, /ArrivalFailureFlags: (\d+)/);
        e.f.充能状态 = get(s, /SpoolStatus: (\w+)/);
      }
    } else if (tag === 'QT Target Has No Quantum Data')
      route('qtdata', '量子目标异常', '缺失星图数据', { 目标ID: get(s, /Target (\d+)/) }, { bad: true });
    else if (/^Player (entered|exited) carriage/.test(tag)) {
      const name = get(s, /Player ([^\[]+)\[/),
        who = get(s, /Player [^\[]+\[(\d+)/);
      c.add(
        l,
        'carriage',
        ['交通与停靠', '玩家关联'],
        tag.includes('entered') ? '进入载厢' : '离开载厢',
        name,
        { 玩家: name, 玩家ID: who },
        { mine: name === c.me || who === c.pid },
      );
    } else if (/^Carriage .*state changing/.test(tag) && /Journey complete/.test(s)) {
      if (!carriage || t - carriage.t > 1000 || carriage.f.来源状态 === tag || carriage.lines.length > 1)
        carriage = c.add(
          l,
          'station',
          '交通与停靠',
          '载厢到站',
          '行程完成',
          { 来源状态: tag, 对象: '载厢' },
          { steps: [] },
        );
      carriage.steps.push({ n, title: '状态变化', text: get(s, /from (.+?) for reason/) });
      c.link(carriage, l);
    } else if (tag.endsWith('OnSetTubeState')) {
      const reason = get(s, /- Tube \w+: (.*?)(?: - | \[Team|$)/),
        tube = get(s, /> (\S+)/),
        bad = /no valid reserved vehicle/i.test(reason);
      c.add(
        l,
        'dock',
        '交通与停靠',
        /opened/.test(s) ? '对接管打开' : '对接管状态',
        join(display(tube), bad ? '无有效预留载具' : reason),
        { 对接管: tube, 预留载具: get(s, /reserved vehicle \[(\d+)/), 原因: reason },
        { bad },
      );
    } else if (tag.includes('VehicleLandingGear') && s.includes('Failed to detach')) {
      c.add(
        l,
        'undock',
        ['交通与停靠', '载具控制'],
        '脱离失败',
        '未取得载具控制权',
        { 原因: 'control token not granted' },
        { bad: true },
      );
    }
  }
}
