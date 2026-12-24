import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { POOL_HALLS } from '../src/map/billiards/PoolPlan.js';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createSqliteStore } from '../server/SqliteStore.mjs';
import { ARCADE, HOOPS, RINGS, TABLES, MACHINES, nearestStation, arcadeStreetSave, arcadeBounds }
  from '../src/game/arcade/ArcadePlan.js';
import { hoopTargets, shotArc, advanceBall, POWER_BANK_MIN, POWER_BANK_MAX,
  POWER_SWISH_MIN, POWER_SWISH_MAX } from '../src/game/arcade/HoopArc.js';
import { RING_TOSS_PRIZES, predictLandingPoint, AIM_MAX_YAW, getPrizeLiveX }
  from '../src/game/arcade/RingFlight.js';
import { createHoopRound, advanceRound, throwBall, replayHoops } from '../src/game/arcade/HoopRound.js';
import { newBoard, movePiece, visibleBoard, getDarkChessLegalTargets, computerPlay }
  from '../src/game/arcade/BoardRules.js';
import { createArcadeRooms, TURN_MS, inShootingLane } from '../server/ArcadeRooms.mjs';

// 正常连击可超过旧的 300 分限制。验证打板、花球、同时在空中的球以及压哨记分。
for (const machine of HOOPS) {
  const live = createHoopRound(machine);
  for (let i=0; i<45; i++) {
    const release = i*1000+651;
    for (let t=i*1000; t<release; t+=37) advanceRound(live,t);
    advanceRound(live,release);
    assert.ok(throwBall(live,[i*1000,release,live.bonusSide,0]));
  }
  assert.equal(live.shotsMade,44);
  advanceRound(live,46500);
  assert.equal(live.shotsMade,45);
  assert.equal(live.swishCount,45);
  assert.equal(live.score,776);
  const played=replayHoops(machine,JSON.parse(JSON.stringify(live.shots)));
  assert.equal(played.score,live.score);
  assert.equal(played.maxStreak,45);
  const noisy=createHoopRound(machine);
  for(let i=0; i<50;i++) {
    const t=i*880;
    const time=i%5===0 ? 812 : i%3===0 ? 120 : 510;
    const start=Math.max(noisy.ready,t);
    if (start+time>45000) break;
    advanceRound(noisy,start);
    assert.ok(throwBall(noisy,[start,start+time,i%2,i%11===0?180000:0]));
  }
  advanceRound(noisy,46500);
  assert.ok(noisy.bankCount>0 && noisy.maxStreak < noisy.shots.length);
  assert.equal(replayHoops(machine,noisy.shots).score,noisy.score);
  for (const bad of [null, {}, [], [0,45001,0,0], [0,1,2,0], [44980,44979,0,0], [44000,45000,0,348001],
      [44660,44760,1,0], [44995,45000,1,NaN]]) {
    assert.equal(replayHoops(machine,[...live.shots,bad]),null);
  }
  assert.equal(replayHoops(machine,live.shots.slice(0,2)),null);
}
console.log('PASS 双筐 45 秒整局 · 776 分、双球先后、连击、花球、压哨与不合法轨迹');

const dataDir = mkdtempSync(join(tmpdir(),'liuzhou-hoops-'));
let store;
try {
  store = createSqliteStore({dataDir});
  const uid = 'hoopsuser';
  assert.ok(store.registerUserAtomic({username:uid,usernameKey:uid,passwordSalt:'x',passwordHash:'qa',
    skipInviteCheck:true,referralCodeGenerator:()=>'qaHoops'}).ok);
  // 模拟已落盘的室内旧坐标。只通过新接口写入会提前归一化，测不到重登时的读档路径。
  const oldSave = new DatabaseSync(store.dbPath);
  try {
    const setPosition = oldSave.prepare('UPDATE player_saves SET x=?, y=?, z=?, yaw=? WHERE user_id=?');
    const original = store.getPlayerSave(uid);
    const expectPosition = (position, street, yaw) => {
      const { x, y, z } = position;
      assert.equal(setPosition.run(x, y, z, 0.42, uid).changes, 1);
      for (const saved of [store.getRealtimeState(uid), store.getPlayerSave(uid)]) {
        assert.deepEqual([saved.x, saved.y, saved.z, saved.yaw], [street.x, street.y, street.z, yaw]);
        assert.equal(saved.updatedAt, original.updatedAt);
      }
    };
    for (const machine of MACHINES) expectPosition(machine.line, ARCADE.street, ARCADE.yaw);
    for (const hall of POOL_HALLS) {
      for (const table of hall.tables) expectPosition(table, hall.teleportPos, hall.yaw);
    }
    // 同一水平位置的街道和住宅照常恢复，不能仅凭横坐标认作场馆。
    for (const pos of [{ ...MACHINES[0].line, y: -2.2 }, { x: -56, y: 55.94, z: 348 }]) {
      expectPosition(pos, pos, 0.42);
    }
    assert.deepEqual(store.getPlayerSave(uid).progress, original.progress);
    console.log('PASS 旧档复位 · 20 个电玩城机位和 100 张球桌回各自门口，街道、住宅和进度保留');
  } finally {
    oldSave.close();
  }
  const s = HOOPS[0];
  const score = createHoopRound(s);
  for (let t=0;t<45000;t+=1000) assert.ok(throwBall(score,[t,t+651,0,0]));
  advanceRound(score,46500);
  assert(score.score>300);
  const body = {board:'basketball',meta:{venueId:s.id},score:score.score,tieBreaker:score.maxStreak,shots:score.shots};
  const submit = (patch={},pos={...s.line,homeKey:ARCADE.key})=>
    store.submitLeaderboardScore(uid,{...body,...patch},{onlineMap:new Map([[uid,pos]])});
  assert.equal(submit({},ARCADE.street).status,403);
  assert.equal(submit({meta:{venueId:HOOPS[1].id}}).status,403);
  assert.equal(submit({shots:undefined}).status,422);
  assert.equal(submit({tieBreaker:60}).status,422);
  assert.equal(submit({score:score.score+1}).status,422);
  const first=submit();
  assert.ok(first.ok,first.error);
  assert.equal(first.entry.score,score.score);
  assert.equal(first.weeklyEntry.score,score.score);
  assert.equal(submit().isNewAllBest,false);
  console.log('PASS 机台位置和输入回放核分、全服与周榜、成绩去重',score.score);
} finally {
  store?.close();
  rmSync(dataDir,{recursive:true,force:true});
}

const layout = arcadeBounds();
assert.deepEqual([HOOPS.length,RINGS.length,TABLES.length], [6,6,8]);
assert.equal(new Set(MACHINES.map(s => s.id)).size,20);
for (const s of MACHINES) {
  assert.equal(nearestStation(s.line, Math.PI), s);
  assert.equal(nearestStation(s.line, 0), null, s.code + ' 不能背对着触发');
  assert.equal(nearestStation(ARCADE.door), null);
  const back = arcadeStreetSave({...s.line, mode:'drive', vehicleId:'vehicle'});
  assert.equal(back.x, ARCADE.street.x);
  assert.equal(back.z, ARCADE.street.z);
  assert.equal(back.mode,'foot');
  assert.equal(back.vehicleId,null);
  assert.equal(arcadeStreetSave(ARCADE.street), ARCADE.street);
  for (let x=ARCADE.x; Math.abs(x-ARCADE.x)<Math.abs(s.lx); x+=Math.sign(s.lx)*0.25) {
    const r = 0.41, z = s.line.z;
    assert.ok(!layout.obstacles.some(o => x >= o.minX-r && x <= o.maxX+r && z >= o.minZ-r && z <= o.maxZ+r),
      '机台前通道有障碍 ' + s.code);
  }
}
console.log('PASS 20 个点位朝向、通道、越层隔离与离线回北门');

function launch(s,tr,power,aim,delta) {
  const velocity = {}, p = {};
  shotArc(s,tr,power,aim,p,velocity);
  const b = { ...p, vx:velocity.x, vy:velocity.y, vz:velocity.z, groundY:s.y, targetRim:tr, hoopRef:s, spinRate:9 };
  const order = [];
  for (let i=0; i*delta < 4.5 && !b.returned; i++) advanceBall(b,delta,event => {
    if (['score','miss'].includes(event)) order.push(event);
  });
  assert.equal(order.length,1);
  return [order[0], !!b.hitBoard, !!b.hitRim];
}
let tossed = 0;
for (const s of HOOPS) for (const tr of hoopTargets(s)) {
  for (const [low,high,board] of [[POWER_SWISH_MIN,POWER_SWISH_MAX,false],[POWER_BANK_MIN,POWER_BANK_MAX,true]]) {
    for (let i = 0; i <= 16; i++) {
      const power = low + (high-low)*i/16;
      for (const dt of [1/12,1/30,1/60,1/144]) {
        const result = launch(s,tr,power,0,dt);
        assert.deepEqual(result, ['score',board,false], s.code + ' 正中，力度 ' + power + ' 时间步 ' + dt);
        tossed++;
      }
    }
  }
  for (const [p,a] of [[0.19,0],[0.98,0],[0.64,0.09],[0.79,-0.08]]) {
    assert.equal(launch(s,tr,p,a,1/60)[0],'miss');
  }
}
console.log('PASS 双筐物理 · 12 个篮筐、4 档帧率、空心与打板',tossed,'次，偏向与过力未计分');

for (const time of [0,1.2,3.98,6.7]) {
  const successful = new Map();
  let edges = 0;
  for (let i = -Math.round(AIM_MAX_YAW*100); i <= AIM_MAX_YAW*100; i++) {
    for (let j = 6; j <= 100; j++) {
      const a = predictLandingPoint(i/100,j/100,time);
      if (a.type === 'edge') edges++;
      if (a.type !== 'capture') continue;
      const spec = a.target;
      const miss = Math.hypot(getPrizeLiveX(spec,time+a.t)-a.x,a.z-spec.z);
      assert.ok(miss <= spec.captureR);
      if (miss < 0.03) successful.set(spec.id,[i/100,j/100]);
    }
  }
  assert.ok(edges > 10);
  assert.deepEqual([...successful.keys()].sort(), RING_TOSS_PRIZES.map(p => p.id).sort());
  for (const [id,args] of successful) {
    const a = predictLandingPoint(...args,time,new Set([id]));
    assert.notEqual(a.target?.id,id);
  }
}
console.log('PASS 五圈集物 · 10 件均可正中、移动提前量、擦边与已收集目标');

for (const stride of [1,15,14,16]) {
  const board = newBoard('gomoku');
  const cell = stride === 14 ? 11 : 2;
  for (let i=0;i<5;i++) {
    assert.ok(movePiece(board,{action:'place', to:cell + stride*i}));
    if (i===4) break;
    assert.ok(!movePiece(board,{action:'place', to:cell + stride*i}));
    assert.ok(movePiece(board,{action:'place',to:180+i*2}));
  }
  assert.equal(board.end.winner,0);
  assert.equal(board.line.length,5);
  assert.ok(!movePiece(board,{action:'place',to:120}));
}
const threat = newBoard('gomoku');
threat.cells.splice(15,4,1,1,1,1);
threat.turn=1;
assert.equal(computerPlay(threat).to,19);
const dark = newBoard('darkchess');
assert.equal(visibleBoard(dark).cells.filter(p => p.revealed === false && Object.keys(p).length === 1).length,32);
assert.ok(!movePiece(dark,{action:'move',from:0,to:1}));
assert.ok(movePiece(dark,{action:'flip',from:0}));
assert.ok(!movePiece(dark,{action:'flip',from:0}));
assert.equal(dark.sides[0],dark.cells[0].side);
const board = newBoard('darkchess');
const take = (code,side) => ({...board.cells.find(p => p.label===code && (!side || p.side===side)),revealed:true});
const slots = Array(32).fill(null);
slots.splice(0,5,take('炮','red'),take('将'),take('卒'),take('士'),take('兵'));
assert.deepEqual(getDarkChessLegalTargets(slots,0),[8,2]);
assert.ok(getDarkChessLegalTargets(slots,4).includes(12));
slots[3]=take('将');
assert.ok(getDarkChessLegalTargets(slots,4).includes(3));
assert.ok(!getDarkChessLegalTargets(slots,3).includes(4));
console.log('PASS 五子横竖与双斜线、陪练堵四、暗棋翻色、隔子炮和兵吃将');

let open=true, now=10000;
const watcher=peer('watcher',TABLES[4]), outside={...watcher,homeKey:''};
const rooms=createArcadeRooms({peers:()=>[watcher,outside],enabled:()=>open,send:(peer,data)=>{peer.latest=structuredClone(data);}});
function peer(id,s) {return { ...s.line, userId:id, nick:id, homeKey:ARCADE.key, ind:true };}
const a=peer('a',TABLES[0]), b=peer('b',TABLES[0]), c=peer('c',TABLES[0]);
const send=(p,op,extra={})=>{rooms.receive(p,{op,table:TABLES[0].id,...extra},now++);return p.latest;};
assert.equal(inShootingLane(a,HOOPS[0].id),false);
assert.equal(inShootingLane(peer('fan',HOOPS[0]),HOOPS[0].id),true);
assert.equal(send({...a,ind:false},'join').op,'error');
assert.equal(send({...a,homeKey:'other'},'join').op,'error');
assert.equal(send(a,'join',{table:TABLES[4].id}).op,'error');
const id=send(a,'join').id;
rooms.tick(now);
assert.deepEqual(watcher.latest,{t:'arcade',op:'list',counts:{[TABLES[0].id]:1}});
assert.equal(outside.latest,undefined);
assert.equal(send({...a},'join').op,'error');
assert.equal(send(b,'join').id,id);
rooms.tick(now);
assert.deepEqual(watcher.latest.counts,{[TABLES[0].id]:2});
assert.equal(send(c,'join').op,'error');
function place(p,ply,to) { return send(p,'move',{id,ply,move:{action:'place',to}}).board; }
assert.equal(place(b,0,80).ply,0);
assert.equal(place(a,0,0).ply,1);
assert.equal(place(b,0,1).ply,1);
assert.equal(place(b,1,-1).ply,1);
assert.equal(place(b,1,'2').ply,1);
assert.equal(place(b,1,0).ply,1);
for(let i=1;i<9;i++) assert.equal(place(i%2?b:a,i,i%2 ? 120+i : i/2).ply,i+1);
assert.deepEqual(a.latest.board,b.latest.board);
assert.equal(a.latest.board.end.winner,0);
assert.equal(rooms.size,0);

const d=peer('d',TABLES[4]),e=peer('e',TABLES[4]);
const duels=()=>[d,e].map(p=>send(p,'join',{table:TABLES[4].id}));
duels();
assert.equal(JSON.stringify(e.latest.board).includes('label'),false);
send(d,'move',{id:d.latest.id,ply:0,move:{action:'flip',from:0}});
assert.deepEqual(d.latest.board,e.latest.board);
assert.equal(e.latest.board.cells.filter(p=>p.label).length,1);
rooms.tick(now+TURN_MS);
assert.equal(d.latest.board.end.reason,'落子超时');
assert.equal(d.latest.board.end.winner,0);
duels();rooms.drop(d);
assert.equal(e.latest.board.end.winner,1);
duels();open=false;rooms.tick(now);
assert.equal(d.latest.board.end.winner,null);
open=true;
duels();e.homeKey='';rooms.tick(now);
assert.equal(d.latest.board.end.winner,0);
send(d,'join',{table:TABLES[4].id});rooms.tick(now+121000);
assert.equal(d.latest.op,'closed');
assert.deepEqual(watcher.latest,{t:'arcade',op:'list',counts:{}});
assert.equal(rooms.size,0);
console.log('PASS 同桌、越权与乱序落子、暗子保密、超时、断线、离场和维护释放');

