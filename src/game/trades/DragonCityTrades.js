import { createTradeSession } from './TradeSession.js';
import { createTradeDesk } from '../../ui/trades/TradeDesk.js';
import { activeRush, JOB_NAMES, BY_STOP, PEOPLE, SPECIALS, SECOND_CHANCES, near, PARKED_MPS, hostFor, greetingFor } from './TradeCatalog.js';
import { aboveDepot, cargo, currentStop, departureHeading, stallParking, workParking, legOf, sceneStop, usableVehicle, pickupError } from './RoadOrders.js';
import { shiftsLeft, stallOrder, cityReward, hostAdvice, nextRole } from './TradeBook.js';
import { openingPhoto } from './OpeningPhoto.js';

export function createDragonCityTrades(options) {
  const { player, pose, hud, sound, progressStore, npcSystem, stallBusiness, weather, stallEnabled,
    lock, canOpen, canPlay, isIndoors } = options;
  let taxiLoan = false, assisting = false, navKey = '', lastView = false, previousWaypoint = null;
  let previousCity = 0, wasDone = false, rushActive = false, checkAt = 0;
  const session = createTradeSession({ ...options, onChange });
  const desk = createTradeDesk({ snapshot, act, canOpen, sound, lock });
  const toast = (label, ms = 3200) => desk.isOpen() ? desk.notice(label) : hud.toast(label, ms);
  const available = id => progressStore.isVehicleUnlocked(id);
  const touch = () => document.body.classList.contains('lz-touch-active');

  function snapshot(full = false) {
    const s = session.state();
    const out = { ...s, time: session.now(), player, position: player.position, assisting };
    if (full) {
      const photos = s.book.friends[0].mask === 7 ? progressStore.getSavedPhotos() : [];
      Object.assign(out, {
        weather: weather(), stall: stallBusiness.getState(), owned: Object.keys(SPECIALS).filter(available),
        stallEnabled: stallEnabled(), photo: photos.find(p => p.id === 'trade-luzi'), albumFull: photos.length >= 8,
      });
    }
    return out;
  }

  function releaseLoan(vid) {
    if (!available(vid) && player.getVehicleStatus(vid).deployed) player.recallVehicle(vid, { silent: true });
    if (vid === 'miniev') taxiLoan = false;
    if (vid === 'nightvan') assisting = false;
  }

  function releaseAll() {
    if (taxiLoan) releaseLoan('miniev');
    if (assisting) releaseLoan('nightvan');
  }

  function navigate(run) {
    if (!run || run.interrupted) return;
    const view = sceneStop(run);
    const stop = view || currentStop(run);
    lastView = !!view;
    if (!navKey) previousWaypoint = hud.waypoint;
    navKey = run.id + ':' + run.stage + ':' + stop.id;
    const label = view ? '慢行取景' : run.stage < 0 ? run.role === 'delivery' ? '取餐' : '接人' : run.role === 'delivery' ? '送达' : '下客';
    hud.setWaypoint({ x: stop.x, y: stop.y, z: stop.z, name: label + ' · ' + stop.name, trade: navKey });
  }

  function clearNavigation() {
    if (navKey && hud.waypoint?.trade === navKey) hud.setWaypoint(previousWaypoint);
    previousWaypoint = null;
    navKey = '';
  }

  function prepareCar(run) {
    if (!run || isIndoors()) return false;
    const role = run.role;
    if (assisting) releaseLoan('nightvan');
    const current = player.activeVehicle;
    const owned = progressStore.getOwnedVehicleIds().find(id => usableVehicle(role, id));
    const chosen = run.vehicle || (usableVehicle(role, current) ? current : owned) || (role === 'ride' ? 'miniev' : 'ninebot');
    const loan = chosen === 'miniev' && !available(chosen);
    const parking = workParking(run, player.position);
    if (!player.enterVehicle(chosen, { bypassUnlock: loan, silent: true, seatIndex: 0, ...parking })) {
      toast('这里放不下车。去空旷处点“回到工作车”，订单会保留。');
      return false;
    }
    taxiLoan = loan;
    return true;
  }

  function openShop(vid) {
    const loan = vid === 'nightvan' && !available(vid);
    if (loan && session.state().book.shiftUntil <= session.now()) return;
    desk.close();
    if (assisting && vid !== 'nightvan') releaseLoan('nightvan');
    if (stallBusiness.getState().vehicleId === vid && stallBusiness.getState().open) return;
    const parking = stallParking(player.position);
    if (!player.enterVehicle(vid, { bypassUnlock: loan, silent: true, ...parking })) {
      toast('附近空间不足。到开阔路面再试，已开始的班次可以继续。');
      return;
    }
    assisting = loan;
    if (!loan) {
      toast('到客流旺的街口停稳，按 E 下车，站在车旁按 G 开摊。');
      return;
    }
    player.dismount({ silent: true });
    if (!player.getActiveStallStatus().active) player.triggerParkedAccessory();
    toast(player.getActiveStallStatus().active ? touch() ? '开摊啦，照街坊的口味点选配料。' : '摊位已开，按 1 / 2 / 3 配料，或按 Q 普通出餐。' : '靠近夜宵车开摊。');
  }

  function updateEvent(state, quiet) {
    const e = state.event;
    const done = e.points >= e.goal;
    const rush = activeRush(e, session.now());
    if (previousCity && previousCity !== e.id && !quiet) {
      toast('全城快讯 · ' + BY_STOP[e.stop].name + '，' + e.title + '。打开龙城百业赶场！', 5600);
      sound?.playUiClick?.();
    } else if (!quiet && !wasDone && done && previousCity === e.id) {
      toast(e.ending + (cityReward(state.book, e) ? '！到龙城百业领谢礼。' : '！'), 4800);
      sound?.playQuestStepDone?.();
    }
    if (rush && !quiet && !rushActive && previousCity === e.id) {
      toast(BY_STOP[e.stop].name + ' · ' + rush.title + '！' + JOB_NAMES[rush.role] + '赶场每单再加 ¥18。', 5600);
      sound?.playQuestStepDone?.();
    }
    if (!previousCity || previousCity !== e.id || wasDone !== done || rushActive !== !!rush) {
      const p = BY_STOP[e.stop].curb;
      npcSystem.setAttractionPoint('trade-crowd', { ...p, active: true, type: e.stop === 'stage' && !e.wet ? 'busking' : 'stall', radius: 39, maxCrowd: rush ? 6 : done ? 2 : 4 });
    }
    rushActive = !!rush;
    wasDone = done;
    previousCity = e.id;
  }

  function onChange(s, result) {
    if (result.reset) {
      stallBusiness.releaseTradeOrder();
      desk.reset();
      clearNavigation();
      releaseAll();
      previousCity = 0;
      return;
    }
    // 即使定制单退回普通餐，已经交付的小费单也记一次经验和悬赏。迟到的回执无票据，不再记第二遍。
    const sale = result.op === 'serve' ? result.context : null;
    if (sale) sale.onServed();
    if (result.error) {
      if (result.op === 'queue') stallBusiness.releaseTradeOrder();
      toast(sale ? '普通出餐 +¥' + sale.tip + ' · ' + result.error : result.error);
      desk.refresh();
      return;
    }
    if (result.invited !== undefined) {
      if (result.invited < 0) desk.notice('已取消约单');
      else {
        const friend = s.book.friends[result.invited];
        const next = nextRole(friend) || 'stall';
        const selling = stallBusiness.getState().open;
        const tab = selling && !friend.miss ? 'stall' : next;
        if (selling && tab === 'stall') stallBusiness.inviteTradeCustomer((session.now() - s.book.lastServe) / 1000);
        if (desk.isOpen()) desk.open(tab);
        desk.notice(PEOPLE[result.invited].name + ' · ' + (SECOND_CHANCES[friend.miss]?.line ||
          (tab === 'stall' ? '说好了，开摊我来捧场！' : '第一张单留给你了。')));
      }
    }
    if (result.accepted) {
      desk.close();
      // 只响应刚刚点过的「下楼接单」，不跟随同步包或普通接单改变位置。
      if (result.context === 'stairs' && s.run.stage < 0 && !isIndoors() && aboveDepot(player, s.run.from)) {
        const p = BY_STOP[s.run.from];
        player.teleport(p.x, p.z, p.y, { yaw: departureHeading(s.run, p) });
      }
      if (player.getActiveStallStatus().active) player.triggerParkedAccessory();
      navigate(s.run);
      if (prepareCar(s.run)) {
        const p = PEOPLE[legOf(s.run).index];
        toast((taxiLoan ? '临时五菱已到 · ' : '') + (s.run.role === 'delivery' ? s.run.group ? '到' + BY_STOP[s.run.from].name + '取团单' : '先到' + BY_STOP[s.run.from].kitchen + '取餐' :
          p.name + (s.book.friends[legOf(s.run).index].visits ? '认出了你，在路边等你' : '在路边等车')) + (touch() ? '，停稳点交接按钮' : '，停稳按 F'));
      }
    }
    if (result.stacked) {
      navigate(s.run);
      toast('已带上第二份，先送' + PEOPLE[legOf(s.run).index].name + '。热度从取餐算起。');
      sound?.playUiClick?.();
    }
    if (result.picked) {
      navigate(s.run);
      const p = PEOPLE[legOf(s.run).index];
      const repeat = s.book.friends[legOf(s.run).index];
      const greeting = !repeat.visits ? '' : repeat.group ? '六份团购都分好啦！' : repeat.last === 'delivery' ? '上回是你来送的餐呀！' :
        repeat.last === 'ride' ? '上次坐过你的车！' : '还记得我吗？去过你的摊！';
      const again = SECOND_CHANCES[repeat.miss];
      const request = s.run.group ? '六份都在这里了，' + cargo(s.run, legOf(s.run)) + '。' :
        again?.role === s.run.role ? again.line : greeting + (s.run.role === 'delivery' ? p.ask : p.trip);
      toast(p.name + ' · ' + request, 4400);
      sound?.playQuestStepDone?.();
    }
    if (result.interrupted || result.expired || result.cancelled || (result.receipt && !s.run)) {
      clearNavigation();
      if (taxiLoan) releaseLoan('miniev');
      if (result.cancelled) { desk.close(); toast('已撤单，没扣钱。'); }
      if (result.expired) toast('这一趟已过期，可以重新接单。');
      if (result.interrupted) toast('行程中断，撤单后可以重接。');
    }
    if (result.queued) stallBusiness.syncTradeOrder(s.queue);
    if (result.receipt) {
      const receipt = result.receipt;
      if (receipt.role === 'stall') {
        stallBusiness.recordTradeBonus(receipt);
        receipt.tip = sale?.tip || 0;
      }
      if (receipt.index === 0 && s.book.friends[0].mask === 7) {
        const photos = progressStore.getSavedPhotos();
        if (!photos.some(p => p.id === 'trade-luzi')) {
          if (photos.length >= 8) receipt.gift = '相册已满，腾出空间再约鹿子';
          else if (receipt.role === 'stall' && openingPhoto(options)) receipt.gift = '开摊照已挂回家';
          else if (receipt.role === 'stall') receipt.gift = '靠近摊车，找空位再约鹿子拍照';
          else if (receipt.gift) receipt.gift = '邀鹿子到摊前拍照';
        }
      }
      if (s.run) navigate(s.run);
      sound?.playCoinChime?.();
      if (receipt.gift === '开摊照已挂回家') sound?.playCameraShutter?.();
      desk.showReceipt(receipt, s.book);
    }
    if (result.shift) openShop('nightvan');
    if (result.grant) {
      toast('街坊谢礼 +¥' + result.grant + '，谢谢你帮忙！');
      sound?.playQuestStepDone?.();
    }
    updateEvent(s, result.op === 'sync');
    // 别人交单只会改变活动进度。保留当前控件，避免选站、翻相册或按接单时焦点被抢走。
    if (result.city && result.previous.id === s.event.id && result.previous.rush?.until === s.event.rush?.until) {
      desk.refreshCity();
    } else desk.refresh();
  }

  function interact() {
    const { run } = session.state();
    if (!run || !canPlay() || run.interrupted || desk.isOpen()) return false;
    const p = pose();
    if (!usableVehicle(run.role, p.veh) || (run.vehicle && run.vehicle !== p.veh)) return prepareCar(run);
    const error = pickupError(run, p);
    if (error) { toast(error); return true; }
    return session.request('step', { id: run.id, stage: run.stage });
  }

  function prompt() {
    const run = session.state().run;
    if (!run || run.interrupted || !near(player.position, currentStop(run))) return null;
    const food = run.role === 'delivery', who = PEOPLE[legOf(run).index].name;
    let label = run.stage < 0 ? food ? '取餐' + (run.legs.length === 2 ? ' · 两份' : ' · ' + who) : '接' + who + '上车' :
      food ? '把餐交给' + who : '请' + who + '下车';
    if (!usableVehicle(run.role, player.activeVehicle)) label = '返回工作车';
    else if (player.speed > PARKED_MPS) label = '停稳后' + label;
    return { id: 'trade', key: 'F', label, execute: interact };
  }

  function hostPrompt() {
    const { run, queue, ready, event, book } = session.state();
    if (!ready || run || queue || player.mode !== 'foot' || !near(player.position, npcSystem.getTradeHostPosition(), 4.2)) return null;
    const who = PEOPLE[hostFor(event)];
    const { role, label, line } = hostAdvice(book, event, session.now());
    return {
      id: 'trade-host', key: 'F', label: who.name + ' · ' + label,
      execute() {
        if (!desk.open(role)) return false;
        const greeting = greetingFor(book, who.key);
        desk.notice(who.name + ' · ' + (greeting || line));
        return true;
      },
    };
  }

  function act(verb, { tab, from, van }) {
    const { book, event, run } = session.state();
    if (verb.startsWith('invite-')) return session.request('invite', { index: Number(verb.slice(7)) });
    if (verb === 'claim') return session.request('claim', { city: event.id });
    if (verb === 'event' && !run) {
      const stop = BY_STOP[event.stop];
      desk.close();
      hud.setWaypoint({ x: stop.x, y: stop.y, z: stop.z, name: '赶场 · ' + stop.name });
      return toast('现场在' + stop.name + '。活动单和摊位都能贡献。');
    }
    if (verb === 'garage') { desk.close(); return options.openGarage(); }
    if (verb.startsWith('price-')) return session.request('price', { vehicle: van, plan: Number(verb.slice(6)) });
    if (verb.startsWith('mix-')) return session.request('pack', { vehicle: van, mix: Number(verb.slice(4)) });
    if (verb === 'cancel' && run) return session.request('cancel', { id: run.id });
    if (isIndoors()) return toast('出门后就能开工，先去看看街上的路况吧。');
    if (verb === 'stack' && run) return session.request('stack', { id: run.id, stage: run.stage });
    if (verb === 'step') return interact();
    if (verb === 'resume' && run) { desk.close(); navigate(run); return; }
    if (verb === 'vehicle' && run) { desk.close(); return prepareCar(run); }
    if (verb.startsWith('accept-') || verb.startsWith('stairs-')) {
      const stall = stallBusiness.getState();
      const stairs = verb.startsWith('stairs-');
      if (stairs && (stall.open || !aboveDepot(player, from))) return desk.refresh();
      if (stall.open && (!stall.nearStall || player.mode !== 'foot')) return toast('先回到摊车旁，再收摊接单。');
      return session.request('accept', { role: tab, variant: Number(verb.slice(7)), from, city: event.id }, stairs ? 'stairs' : undefined);
    }
    if (verb === 'open-stall' && !run && stallEnabled()) {
      if (available(van)) return openShop(van);
      if (van !== 'nightvan') return;
      if (book.shiftUntil > session.now()) return openShop(van);
      if (!shiftsLeft(book)) return desk.open('delivery');
      return session.request('shift');
    }
  }

  stallBusiness.bindTrades({
    isBorrowed: vid => assisting && vid === 'nightvan' && !available(vid),
    lastServeAgoSec: () => (session.now() - session.state().book.lastServe) / 1000,
    hasReservation: () => session.state().book.invited >= 0 || session.state().book.regular >= 0,
    queueCustomer(vehicle) {
      const { ready, run, book, event } = session.state();
      if (!ready || run || !session.request('queue', { vehicle })) return null;
      return stallOrder(book, event, vehicle, player.getActiveStallStatus());
    },
    serveCustomer(order, slot, tip, onServed) {
      session.request('serve', { turn: order.turn, slot }, { tip, onServed });
    },
    dismissCustomer() { session.request('dismiss'); },
  });

  function update(show) {
    session.tick();
    const s = session.state();
    if (s.run && lastView && !sceneStop(s.run) && hud.waypoint?.trade === navKey) navigate(s.run);
    if (s.run?.role === 'ride' && s.run.stage >= 0 && player.vehicleInfo.seatIndex === 1) player.switchSeat(0);
    const time = session.now();
    if (time >= checkAt) {
      checkAt = time + 500;
      if (s.ready && (!previousCity || rushActive !== !!activeRush(s.event, time))) {
        updateEvent(s, true);
        desk.refresh();
      }
      if (assisting && (s.book.shiftUntil <= time || !stallEnabled())) {
        releaseLoan('nightvan');
        desk.refresh();
        toast('这班帮摊结束了。跑完一单又能帮一班。');
      }
      if (assisting && !player.getVehicleStatus('nightvan').deployed) assisting = false;
    }
    desk.update(show);
  }
  return {
    open: desk.open, close: desk.close, isOpen: desk.isOpen, prompt, hostPrompt, update,
    getState: () => {
      const { book, run, queue, event, ready, local } = session.state();
      return structuredClone({ book, run, queue, event, ready, local, assisting, taxiLoan, customers: npcSystem.getTradeCustomers() });
    },
    leave() {
      if (session.state().run) session.request('cancel', { id: session.state().run.id });
      desk.reset();
      releaseAll();
      clearNavigation();
    },
    dispose() {
      npcSystem.setAttractionPoint('trade-crowd', { active: false });
      stallBusiness.bindTrades(null);
      releaseAll();
      session.dispose();
      desk.dispose();
    },
  };
}
