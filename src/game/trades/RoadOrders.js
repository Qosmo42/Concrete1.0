import { getVehicleDef, isTwoWheelerVehicle } from '../../player/VehicleRegistry.js';
import { NET_FLAG_CRASHED, NET_FLAG_DRIFTING, NET_FLAG_WHEELIE } from '../../net/NetSyncFlags.js';
import { STOPS, BY_STOP, PEOPLE, SPECIALS, SECOND_CHANCES, PARKED_MPS, badWeather, distance, near } from './TradeCatalog.js';
import { customerFor, skilled, reward } from './TradeBook.js';

export function nearestStop(pos) {
  return STOPS.reduce((best, p) => distance(p, pos) < distance(best, pos) ? p : best);
}

// 风情港上层花树步道与下穿柳江路在地图上重叠。仅步行选楼下的本站时提供下楼取车。
export function aboveDepot(player, from) {
  if (player?.mode !== 'foot' || (from !== 'port' && from !== 'stage')) return false;
  const p = player.position;
  return p.x > -565 && p.x < -290 && p.z >= 418 && p.z <= 475 &&
    Math.abs(p.y - 7.6) < 0.75 && distance(p, BY_STOP[from]) < 74;
}

// 站点与路沿的连线垂直于车道。只在交接点召车时沿去程摆车，保留已有车位和其他地点的默认摆向。
export function departureHeading(run, position) {
  const start = BY_STOP[run.from];
  if (run.stage !== -1 || !near(position, start)) return;
  const sign = Math.sign(BY_STOP[run.legs[0].to].x - start.x);
  return Math.atan2(sign * (start.z - start.curb.z), sign * (start.curb.x - start.x));
}

// 七个交接点的道路宽度均为 10 米。从百业派单台新叫的摊车顺着路沿停，优先让驾驶员从靠人行道一侧下车。
// 这里只给候选位置，车辆、路面高度与障碍净空仍由原有召车流程检查。
function parkingAt(stop, pos, parkingHeading, stall) {
  const fx = Math.sin(parkingHeading), fz = Math.cos(parkingHeading);
  const along = Math.max(-6, Math.min(6, (pos.x - stop.x) * fx + (pos.z - stop.z) * fz));
  const parkingCandidates = [];
  for (const side of stall ? [4, 3.5] : [-1.55, -2.6]) {
    for (const delta of stall ? [0, 3.8, -3.8] : [2.7, 0, -2.7]) {
      const x = stop.x + (along + delta) * fx + side * fz;
      const z = stop.z + (along + delta) * fz - side * fx;
      if (Math.hypot(x - pos.x, z - pos.z) <= 9) parkingCandidates.push([x, z]);
    }
  }
  return { parkingHeading, parkingCandidates };
}

export function stallParking(pos) {
  const stop = nearestStop(pos);
  if (!near(pos, stop, 10)) return;
  const dx = stop.curb.x - stop.x, dz = stop.curb.z - stop.z;
  const otherSide = (pos.x - stop.x) * dx + (pos.z - stop.z) * dz < -2 * Math.hypot(dx, dz);
  return parkingAt(stop, pos, otherSide ? Math.atan2(dz, -dx) : Math.atan2(-dz, dx), true);
}

export function workParking(run, pos) {
  const heading = departureHeading(run, pos);
  if (!Number.isFinite(heading)) return;
  return parkingAt(BY_STOP[run.from], pos, heading, false);
}

export function usableVehicle(role, id) {
  const def = getVehicleDef(id);
  return !!def && (role === 'delivery' ? isTwoWheelerVehicle(id) : !isTwoWheelerVehicle(id) && def.seats > 1);
}

export function routeLength(a, b) {
  const i = STOPS.indexOf(a), j = STOPS.indexOf(b);
  let metres = 0;
  for (let k = Math.min(i, j); k < Math.max(i, j); k++) metres += distance(STOPS[k], STOPS[k + 1]);
  return Math.round(metres);
}

// 团购收货人会就地约车。已经到了常去的地方就改走第二个去处，沿途取景至少留一站。
function afterGroup(book, index, from) {
  const f = book.friends[index];
  if (!f.group || f.stop !== from || f.miss || book.last !== index || (book.invited >= 0 && book.invited !== index)) return null;
  const who = PEOPLE[index];
  const start = STOPS.indexOf(BY_STOP[from]);
  const minStops = who.ride === 'view' ? 2 : 1;
  const outing = who.outings.find(([id]) => Math.abs(STOPS.indexOf(BY_STOP[id]) - start) >= minStops);
  return outing ? { to: outing[0], line: outing[1] } : null;
}

// 选单时就锁定线路、口味和恶劣天气补贴。接近活动地点时提供疏散单，远处优先向活动送人送餐。
export function makeOffer(book, event, weatherId, from, role, variant) {
  if (!Object.hasOwn(BY_STOP, from) || !['delivery', 'ride'].includes(role) || ![0, 1, 2].includes(variant)) return null;
  const start = STOPS.indexOf(BY_STOP[from]);
  const scene = STOPS.indexOf(BY_STOP[event.stop]);
  const outward = start < STOPS.length / 2 ? 1 : -1;
  const group = role === 'delivery' && variant === 1 && book.group?.from === from ? book.group : null;
  const person = group?.to ?? customerFor(book, role, variant);
  const who = PEOPLE[person];
  const delivery = role === 'delivery';
  const bundle = delivery && variant === 2;
  const view = !delivery && who.ride === 'view';
  const local = Math.abs(start - scene);
  const toward = Math.sign(scene - start) || outward;
  // 初遇鹿子优先给一段可一口气跑完的邀约。湾景与风情港两头都能起步，
  // 送餐后顺着原方向接她沿江看景。第二张票始终保留当场热点的选择。
  const firstPhoto = person === 0 && !variant && !book.friends[0].last && delivery && [0, 3].includes(start);
  const invitation = !delivery && !variant ? afterGroup(book, person, from) : null;
  const chaseLight = person === 0 && !variant && !delivery && !book.friends[0].group && book.friends[0].last === 'delivery' &&
    book.friends[0].stop === from && !(book.friends[0].mask & 2) && [1, 2].includes(start);
  let finish;
  if (invitation) finish = STOPS.indexOf(BY_STOP[invitation.to]);
  else if (firstPhoto) finish = start === 0 ? 1 : 2;
  else if (chaseLight) finish = start === 1 ? 3 : 0;
  else if (variant === 1 && local >= (view ? 2 : 1)) finish = scene;
  else if (variant === 1 && local === 1 && STOPS[start + 2 * toward]) finish = start + 2 * toward;
  else if (variant === 1) finish = start + outward * (view ? 3 : 2);
  else if (variant === 0) {
    // 没有专属邀约时，第一张给一段轻松短线。尽量与赶场的线路错开。
    const steps = view ? 2 : 1;
    const quick = start + steps * outward;
    const reverse = start - steps * outward;
    finish = quick !== scene ? quick : STOPS[reverse] ? reverse : quick + outward;
  } else finish = start + outward * 3;
  const via = start + Math.sign(finish - start) * Math.ceil(Math.abs(finish - start) / 2);
  const wet = badWeather(weatherId);
  const stops = bundle ? [STOPS[via].id, STOPS[finish].id] : [STOPS[finish].id];
  const people = [person];
  if (bundle) {
    const taken = new Set([person, customerFor(book, role), customerFor(book, role, 1), book.group?.to]);
    let partner = (person + 1) % PEOPLE.length;
    while (taken.has(partner)) partner = (partner + 1) % PEOPLE.length;
    people.unshift(partner);
  }
  const legs = stops.map((id, i) => {
    const begin = i ? BY_STOP[stops[i - 1]] : STOPS[start];
    const length = routeLength(begin, BY_STOP[id]);
    const hurry = delivery ? variant === 1 : who.ride === 'hurry';
    const seconds = Math.ceil(length / (hurry ? 9.5 : 7.6) + (hurry ? 13 : 22) + (wet ? 8 : 0));
    const fare = 14 + Math.round(length * (delivery ? 0.068 : 0.079)) + (wet ? 8 : 0);
    const bonus = hurry ? 21 : view ? 20 : 15;
    return { to: id, index: people[i], length, seconds, fare, bonus, hurry,
      helps: id === event.stop || begin.id === event.stop || (view && STOPS[via].id === event.stop) };
  });
  return { from, role, variant, wet, legs, group, invitation: invitation?.line || '',
    story: firstPhoto || chaseLight, via: view ? STOPS[via].id : '', city: event.id };
}

export function cargo(run, leg) {
  const g = run.group;
  return g ? SPECIALS[g.vehicle][g.slot] + ' × 6' : PEOPLE[leg.index].dish;
}

// 商家递来的顺路单仅在店门口有效。中途能停就插在前面，否则沿着原路再跑一站。
export function extraOrder(run) {
  if (!run || run.group || run.role !== 'delivery' || run.legs.length !== 1 || run.stage > 0 || run.interrupted) return null;
  const leg = run.legs[0];
  const start = STOPS.indexOf(BY_STOP[run.from]), end = STOPS.indexOf(BY_STOP[leg.to]);
  const hop = Math.sign(end - start);
  const between = Math.abs(end - start) > 1;
  const dest = STOPS[between ? start + hop : end + hop];
  if (!dest) return null;
  const who = (leg.index + 1) % PEOPLE.length;
  const length = routeLength(between ? STOPS[start] : STOPS[end], dest);
  const fare = 12 + Math.round(length * 0.058) + (run.wet ? 8 : 0);
  const seconds = Math.ceil(10 + length / 9);
  return { index: who, length, fare, seconds, to: dest.id, bonus: 12, hurry: true, between };
}

export function addOrder(run, input, pos, now, event) {
  const extra = extraOrder(run);
  if (!extra || input.id !== run.id || input.stage !== run.stage || !near(pos, BY_STOP[run.from]) ||
      (run.stage === 0 && (run.travelled > 25 || now > run.picked + 15000))) {
    return { error: '顺路单只在取餐点等候' };
  }
  const leg = run.legs[0];
  extra.helps = run.city === event.id && (extra.to === event.stop || (extra.between ? run.from : leg.to) === event.stop);
  if (extra.between) {
    const length = routeLength(BY_STOP[extra.to], BY_STOP[leg.to]);
    // 保留主单原报价。插入停靠增加装卸宽限，保温时间仍从整趟取餐算起。
    run.legs = [extra, { ...leg, length, seconds: Math.ceil(length / 8) + 16,
      helps: leg.helps || (run.city === event.id && extra.to === event.stop) }];
    if (run.stage === 0) {
      run.deadline = run.picked + (extra.seconds + 5) * 1000;
      run.expires = run.deadline + 180000;
    }
  } else run.legs.push(extra);
  return { stacked: true };
}

export function startRun(offer, now, id) {
  return { ...offer, id, stage: -1, deadline: 0, expires: now + 360000, vehicle: '',
    condition: 100, viewed: 0, travelled: 0, lastHit: 0, prev: null };
}

export const legOf = run => run.legs[Math.max(0, run.stage)];
export const currentStop = run => BY_STOP[run.stage < 0 ? run.from : legOf(run).to];
export const sceneStop = run => run.stage >= 0 && run.via && run.viewed < 2 ? BY_STOP[run.via] : null;

export function pickupError(run, pos) {
  if (!near(pos, currentStop(run))) return '请到路面交接点';
  if (pos.spd > PARKED_MPS) return '先停稳再交接';
  if (pos.seat || !usableVehicle(run.role, pos.veh)) return run.role === 'delivery' ? '请骑两轮车取送' : '请坐到汽车主驾';
  if (run.stage >= 0 && pos.veh !== run.vehicle) return '请用原来的车完成这趟订单';
  if (pos.occupied) return '请先让同行乘客下车，留出副驾';
  return '';
}

function startLeg(run, pos, now) {
  run.stage++;
  run.vehicle = pos.veh;
  run.deadline = now + legOf(run).seconds * 1000;
  run.expires = run.deadline + 180000;
  run.travelled = 0;
  run.started = now;
  run.prev = null;
  run.smooth = null;
  sampleDrive(run, pos, now);
}

// 以服务端已经接收的连续驾驶样本核算里程。交接报文不接受客户端报价、星级、速度或坐标。
export function sampleDrive(run, pos, now) {
  if (!run || run.stage < 0 || run.interrupted) return;
  const p = run.prev;
  const valid = !pos.ind && !pos.wc && !pos.riding && !pos.seat && pos.veh === run.vehicle;
  if (p) {
    const dt = Math.max(0, (now - p.time) / 1000);
    const d = distance(pos, p);
    if (d > Math.max(18, Math.min(80, 55 * dt + 9)) || pos.ind || pos.wc || pos.riding) {
      run.interrupted = true;
      return;
    }
    if (valid && p.valid && dt <= 2.5) {
      run.travelled += d;
      const turn = Math.abs(Math.atan2(Math.sin(pos.yaw - p.yaw), Math.cos(pos.yaw - p.yaw)));
      const bump = pos.f & (NET_FLAG_CRASHED | NET_FLAG_DRIFTING | NET_FLAG_WHEELIE);
      // 键盘点按方向键后，车头会先偏转再回正。沿江实驶约 0.42 秒能覆盖一次这样的纠偏。
      // 瞬时撞击单独判定，断包后不跨间隔累加角度或减速。
      if (!run.smooth || now - run.smooth.at > 750 || now - run.smooth.at < 0) {
        run.smooth = { spd: p.spd, yaw: p.yaw, at: p.time };
      }
      const window = (now - run.smooth.at) / 1000;
      const diff = pos.yaw - run.smooth.yaw;
      const lateral = Math.abs(Math.atan2(Math.sin(diff), Math.cos(diff))) * pos.spd;
      const track = window >= 0.42 && window <= 0.75 && run.smooth.spd > 7;
      const brake = (p.spd > 6 && p.spd - pos.spd > 3.4 + dt * 15) ||
        (track && run.smooth.spd - pos.spd > 12.5 * window);
      const sharp = (p.spd > 6 && turn > 0.24 + dt * 1.95) || (track && lateral > 12.5 * window);
      if (window >= 0.42) run.smooth = null;
      if ((bump || brake || sharp) && now - run.lastHit > 1300) {
        run.lastHit = now;
        run.cause = bump & NET_FLAG_CRASHED ? '碰撞' : bump & NET_FLAG_WHEELIE ? '翘头' : bump ? '漂移' : brake ? '急刹' : '急转';
        run.condition = Math.max(0, run.condition - (bump ? 18 : 12));
      }
      if (sceneStop(run) && near(pos, BY_STOP[run.via], 27) && pos.spd <= 30 / 3.6) {
        run.viewed = Math.min(2, run.viewed + Math.min(0.5, dt));
      }
    }
  }
  run.prev = { x: pos.x, z: pos.z, yaw: pos.yaw, spd: pos.spd, time: now, valid };
}

export function qualityOf(book, run, now) {
  const leg = legOf(run);
  const margin = run.deadline ? (run.deadline - now) / 1000 : leg.seconds;
  const delivery = run.role === 'delivery';
  const insulated = skilled(book, 'delivery');
  const cushion = skilled(book, 'ride');
  const elapsed = Math.max(0, (now - (run.picked || now)) / 1000 - (insulated ? 18 : 0));
  const condition = Math.round(100 - (100 - run.condition) * (!delivery && cushion ? 0.7 : 1));
  const heat = Math.max(0, Math.round(100 - elapsed * (run.wet ? 0.47 : 0.36)));
  const succeeded = delivery ? condition >= 75 && heat >= 60 : run.via ? run.viewed >= 2 : leg.hurry || condition >= 85;
  const stars = Math.max(1, 5 - (margin < 0 ? 1 : 0) - (margin < -30 ? 1 : 0) - (succeeded ? 0 : 1) - (condition < 55 ? 1 : 0));
  const bonus = stars === 5 ? leg.bonus : stars >= 4 ? Math.floor(leg.bonus / 3) : 0;
  return { heat, condition, margin, stars, bonus, succeeded };
}

export function advanceOrder(state, pos, now) {
  const { run, book, event } = state;
  if (run.interrupted) return { error: '这趟路线中断了，请重新接单' };
  const error = pickupError(run, pos);
  if (error) return { error };
  if (run.stage < 0) {
    run.picked = now;
    startLeg(run, pos, now);
    return { picked: true };
  }
  const leg = legOf(run);
  if (run.travelled < leg.length * 0.64 || now - run.started < leg.length * 18) {
    return { error: '有效驾驶里程不足，请沿路开到交接点' };
  }
  const q = qualityOf(book, run, now);
  const miss = run.role === 'delivery'
    ? q.condition < 75 ? 'box' : q.heat < 60 ? 'meal' : q.margin < -30 ? 'wait' : ''
    : run.via && run.viewed < 2 ? 'view' : q.condition < 55 || (!leg.hurry && !run.via && q.condition < 85) ? 'bumpy' :
      q.margin < (leg.hurry ? 0 : -30) ? 'late' : '';
  const viaOnly = run.via && run.via === event.stop;
  const receipt = reward(book, event, { role: run.role, index: leg.index, fare: leg.fare, bonus: q.bonus, stars: q.stars,
    stop: leg.to, helps: event.id === run.city && leg.helps && (!viaOnly || run.viewed >= 2),
    group: !!run.group, now, tipLabel: '服务', miss });
  if (miss) receipt.reply = SECOND_CHANCES[miss].short.replace('上回', '这次') + '，下次还约你。';
  else if (receipt.recovered) receipt.reply = run.role === 'delivery' ? '这趟送得好！下次还找你。' : '今天这一路真不错，下次还坐你的车！';
  else if (run.group) {
    const invitation = afterGroup(book, leg.index, leg.to);
    receipt.rideInvite = !!invitation;
    receipt.reply = PEOPLE[run.group.via].name + '介绍的六份收齐啦！' + (invitation?.line || '谢谢！');
  }
  const issues = [];
  if (q.margin < 0) issues.push('迟到 ' + Math.ceil(-q.margin) + ' 秒');
  if (run.role === 'delivery') {
    const otherGoods = run.group && run.group.vehicle !== 'nightvan';
    if (q.heat < 60) issues.push(otherGoods ? '新鲜度不足' : '热度不足');
    if (q.condition < 75) issues.push(otherGoods ? '包装颠簸' : '餐盒颠簸');
  } else {
    if (run.via && run.viewed < 2) issues.push('错过取景');
    if (q.condition < 55 || (!run.via && !leg.hurry && q.condition < 85)) issues.push('急刹或急转');
  }
  receipt.issues = issues;
  if (run.stage + 1 === run.legs.length) state.run = null;
  else startLeg(run, pos, now);
  return { receipt };
}
