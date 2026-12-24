import { meetingPlace, meetDestination } from './MeetingPlaces.js';
import { hasMeetupTarget } from '../ui/RouteLegs.js';

const errors = {
  muted: '账号暂时不能发起或接受邀请',
  cooldown: '刚刚约过了，等一会儿再发吧',
  invalid: '请重新选择地点和好友',
  unavailable: '请先确认双方互为好友且都在线',
  offline: '对方暂时无法赴约',
  busy: '已有一场邀约，稍后再约吧',
  stale: '这次相约已结束',
  timeout: '相约已到期',
  version: '好友更新游戏后就能一起出发了',
  declined: '好友这次没空，改天再约',
  cancelled: '本次相约已取消',
  network: '联机连接已中断',
};

export function createWalkInvites({
  authClient,
  multiplayer,
  progressStore,
  notebook,
  hud,
  day1Director,
  missionManager,
  onBadge,
}) {
  let current = null,
    problem = '',
    finished = null,
    sending = false,
    busyTimer;
  const listeners = new Set();
  const owner = () => authClient.getUser()?.id || '';
  const remaining = () => (current ? Math.max(0, Math.ceil((current.until - performance.now()) / 1000)) : 0);
  const incoming = () => Boolean(current && !current.host && current.phase === 'invite');
  const supported = () => {
    const me = multiplayer.getSelf();
    return Boolean(me?.userId && me.userId === owner() && me.cityWalk && !me.guest && multiplayer.isConnected());
  };
  let enabled = supported();

  function changed() {
    onBadge();
    for (const fn of listeners) fn();
  }

  function fail(why) {
    problem = errors[why] || '邀请没有送达，请稍后重试';
    hud.toast(problem, 2700);
    changed();
  }

  function release() {
    clearTimeout(busyTimer);
    sending = false;
  }

  function forget() {
    release();
    if (hasMeetupTarget(hud.waypoint, current?.id)) hud.setWaypoint(null);
    current = finished = null;
    problem = '';
  }

  function sync() {
    if ((current && current.owner !== owner()) || (finished && finished.owner !== owner())) forget();
    const before = enabled;
    enabled = supported();
    if (!enabled && current) {
      forget();
      if (owner()) problem = errors.network;
    }
    if (enabled !== before || !enabled) changed();
  }

  function navigate() {
    if (!current || current.phase !== 'walking' || current.owner !== owner()) return false;
    const target = meetDestination(current.place, current.id);
    if (!target) return false;
    day1Director?.clearNavigationBeacon?.();
    hud.setWaypoint(target);
    return true;
  }

  function receive(msg) {
    if (!supported() || !msg.owner || msg.owner !== owner()) return;
    release();
    if (msg.phase === 'error') {
      if (msg.reason === 'stale') forget();
      fail(msg.reason);
      return;
    }
    const loc = meetingPlace(msg.place);
    if (!loc || !msg.id) return;
    if (msg.phase === 'end') {
      if (msg.id !== current?.id) return;
      forget();
      if (msg.reason === 'met') {
        finished = { place: msg.place, owner: msg.owner, nick: msg.nick, friend: msg.friend };
        const user = authClient.getUser();
        if (user.residentNo && user.residentNo === progressStore.getProfile()?.idCard?.residentNo) {
          if (!notebook.record('together')) hud.toast('在' + loc.spot + '见到朋友了', 3100);
        }
      } else if (msg.reason === 'declined' && !msg.host) {
        hud.toast('已婉拒，改天再约', 2500);
      } else {
        problem = errors[msg.reason] || '这次相约结束了';
        hud.toast(problem, 2600);
      }
      changed();
      return;
    }
    if (msg.phase !== 'invite' && (msg.phase !== 'walking' || msg.id !== current?.id)) return;
    current = { ...msg, until: performance.now() + msg.left };
    finished = null;
    problem = '';
    const place = loc.name + ' · ' + loc.spot;
    if (current.phase === 'walking') {
      const routed = !missionManager?.getActiveMission?.() && !hud.waypoint && navigate();
      hud.toast('相约成功 · ' + place + (routed ? ' · 已导航' : ' · 打开好友页导航'), 4600);
    } else if (incoming()) {
      hud.toast('好友约你去' + loc.name + '，打开「好友」回应', 5200);
    } else {
      hud.toast('已发出邀请 · ' + place, 2600);
    }
    changed();
  }

  function send(op, place, target) {
    if (sending) return;
    if (!supported()) return fail('network');
    const packet = { op, owner: owner(), id: current?.id, place, target };
    if (!multiplayer.sendCityWalk(packet)) return fail('network');
    sending = true;
    problem = '';
    busyTimer = setTimeout(() => {
      sending = false;
      fail('network');
    }, 6000);
    changed();
  }

  const off = [
    multiplayer.on('city_walk', receive),
    multiplayer.on('status', sync),
    multiplayer.on('welcome', sync),
    authClient.onAuthChange(() => {
      if (!owner() || (current?.owner !== owner() && finished?.owner !== owner())) forget();
      sync();
    }),
  ];

  return {
    read: () => ({ current, finished, problem, sending, enabled: supported() }),
    remaining,
    incoming,
    navigate,
    invite: (place, id) => {
      if (!current && meetingPlace(place) && id) send('invite', place, id);
    },
    accept: () => {
      if (incoming()) send('accept');
    },
    cancel: () => {
      if (current) send('cancel');
    },
    dismiss: () => {
      finished = null;
      problem = '';
      changed();
    },
    onChange(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    dispose() {
      forget();
      listeners.clear();
      for (const fn of off) fn?.();
    },
  };
}
