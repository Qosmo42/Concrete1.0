import { randomInt } from 'node:crypto';
import { ARCADE, TABLES, inArcade, atStation, stationById } from '../src/game/arcade/ArcadePlan.js';
import { newBoard, visibleBoard, movePiece } from '../src/game/arcade/BoardRules.js';

export const TURN_MS = 45_000;
const WAIT_MS = 120_000;
const here = peer => peer.ind && peer.homeKey === ARCADE.key && !peer.cleanedUp && !peer.replaced && inArcade(peer);
const at = (s, p) => here(p) && atStation(s, p, 0.38);

export function inShootingLane(client, id) {
  const station = stationById(id);
  return station?.kind === 'hoops' && at(station, client);
}

// 免费切磋，房间只在实际棋桌两侧存在。所有落子由服务端依序检查，不收客户端上报的盘面或胜负。
export function createArcadeRooms({ send, enabled, peers = () => [] }) {
  const rooms = new Map(), byPlayer = new Map();
  let serial = 0, changed = false;
  function listing() {
    const counts = {};
    for (const r of rooms.values()) counts[r.table.id] = r.seats.length;
    return { op:'list', counts };
  }
  function tell(p, data) { send(p, { t:'arcade', ...data }); }
  function emit(room, now) {
    const { seats, board, table, id, expires } = room;
    const data = { op:'table', id, table:table.id, names:seats.map(p => p.nick || '柳州市民'),
      board:board && visibleBoard(board), ms:Math.max(0, expires - now) };
    seats.forEach((peer, index) => tell(peer, { ...data, index }));
  }
  function remove(room) {
    rooms.delete(room.table.id);
    changed = true;
    for (const p of room.seats) byPlayer.delete(p);
  }
  function end(room, winner, reason, now) {
    if (room.board) {
      room.board.end = { winner, reason };
      emit(room, now);
    } else tell(room.seats[0], { op:'closed', id:room.id, reason });
    remove(room);
  }
  function drop(client, now = Date.now(), reason = '离开棋桌') {
    const room = byPlayer.get(client);
    if (room) end(room, room.board ? 1 - room.seats.indexOf(client) : null, reason, now);
  }
  function check(room, now) {
    if (!enabled()) { end(room, null, '对弈区维护中', now); return false; }
    for (const p of room.seats) if (!at(room.table, p)) { drop(p, now); return false; }
    if (now < room.expires) return true;
    if (room.board) end(room, 1 - room.board.turn, '落子超时', now);
    else end(room, null, '等候已结束，可重新入座', now);
    return false;
  }
  function receive(peer, m, now) {
    const error = reason => tell(peer, { op:'error', reason, table:m.table });
    let room = byPlayer.get(peer);
    if (m.op === 'leave') {
      if (room && m.id === room.id) drop(peer, now, room.board ? '认输离席' : '已离席');
      return;
    }
    if (!here(peer)) return error('请先进龙城电玩城');
    if (m.op === 'list') return tell(peer, listing());
    if (!enabled()) return error('对弈区维护中');
    if (m.op === 'join') {
      const table = TABLES.find(t => t.id === m.table);
      if (!table || !at(table, peer)) return error('请走到这张棋桌旁再入座');
      if (room) return room.table === table ? emit(room, now) : error('请先退出上一桌');
      room = rooms.get(table.id);
      if (room && !check(room, now)) room = null;
      if (room?.board) return error('本桌对局中，请换一桌');
      if (room && peer.userId && room.seats[0].userId === peer.userId) return error('同一账号不能占两个座位');
      if (!room) {
        room = { id: String(++serial), table, seats:[], board:null, expires: now + WAIT_MS };
        rooms.set(table.id, room);
      }
      room.seats.push(peer);
      changed = true;
      byPlayer.set(peer, room);
      if (room.seats.length === 2) {
        room.board = newBoard(table.kind, () => randomInt(0x1000000) / 0x1000000);
        room.expires = now + TURN_MS;
      }
      emit(room, now);
      return;
    }
    if (!room || !room.board || room.id !== m.id) return error('请重新入座');
    if (!check(room, now)) return;
    const g = room.board;
    if (m.op !== 'move' || g.ply !== m.ply || room.seats[g.turn] !== peer || !movePiece(g, m.move)) {
      emit(room, now);
      return;
    }
    room.expires = now + TURN_MS;
    emit(room, now);
    if (g.end) remove(room);
  }
  function tick(now) {
    for (const room of rooms.values()) check(room, now);
    // 仅在入座或散桌时合并推送人数。大厅观众收不到棋谱、手牌和身份。
    if (!changed) return;
    changed = false;
    const list = listing();
    for (const peer of peers()) if (here(peer)) tell(peer, list);
  }
  return { receive, drop, tick,
    close() { rooms.clear(); byPlayer.clear(); }, get size() { return rooms.size; } };
}
