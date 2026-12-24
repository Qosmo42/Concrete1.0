import { inLiudong, LD_STOP, PORT_LANDING } from '../map/landmarks/liudong/LiudongPlan.js';

// 一次只把眼前能到的入口交给寻路。目的地留在本地，换乘时继续；手动取消后不再自动出现。
const routeOf = (target) => target?.itinerary || target;

export function nextLeg(destination, p, hill) {
  const target = routeOf(destination);
  if (!target || target.localTrip) return target;
  if (inLiudong(p.x, p.z)) {
    if (inLiudong(target.x, target.z)) return { ...target, localTrip: true };
    return { name: '南站返程 · ' + target.name, x: LD_STOP.x, z: LD_STOP.z, localTrip: true, afterTrip: target };
  }
  const journal = Boolean(target.note || target.meet || target.visit);
  const top = journal && hill?.isOnMaanshanSummit(p);
  const toTop = journal && hill?.isOnMaanshanSummit(target);
  if (top || toTop) {
    if (top && toTop) return { ...target, onSummit: true };
    const lift = hill.getElevatorStations();
    if (top)
      return {
        ...lift.summit,
        name: '乘电梯下山 · ' + target.name,
        onSummit: true,
        lift: 'down',
        itinerary: target,
      };
    return { ...lift.northGate, name: '北门电梯上山 · ' + target.name, lift: 'up', itinerary: target };
  }
  if (inLiudong(target.x, target.z)) {
    return {
      name: '柳东专线 · ' + target.name,
      x: PORT_LANDING.x,
      z: PORT_LANDING.z,
      afterTrip: { ...target, localTrip: true },
    };
  }
  return target;
}

// 走楼梯或坐缆车也能继续。电梯动画过程中不重算，避免在半空切换导航。
export function levelChanged(wp, p, hill) {
  return Boolean(
    hill &&
    (wp?.lift ||
      wp?.note ||
      wp?.meet ||
      wp?.visit ||
      wp?.afterTrip?.note ||
      wp?.afterTrip?.meet ||
      wp?.afterTrip?.visit) &&
    !wp.localTrip &&
    !hill.isActive() &&
    Boolean(wp.onSummit) !== hill.isOnMaanshanSummit(p)
  );
}

export function nextLevel(wp, p, hill) {
  return nextLeg(wp.afterTrip ? { ...wp.afterTrip, localTrip: false } : wp, p, hill);
}

export function nextStop(wp, p, hill, toEast, atStation) {
  if (wp?.lift || wp?.onSummit) return nextLeg(routeOf(wp), p, hill);
  return toEast || atStation ? nextLeg(wp?.afterTrip || null, p, hill) : null;
}

export function hasMeetupTarget(wp, id) {
  return Boolean(id && (wp?.meet === id || wp?.itinerary?.meet === id || wp?.afterTrip?.meet === id));
}
