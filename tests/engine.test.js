import assert from 'node:assert/strict';
import { mkBall, applyBall, newLive, deriveInnings, deriveMatch, undo } from '../js/engine.js';
const info = { team1: 'A', team2: 'B', overs: 1, players1: ['a1','a2','a3'], players2: ['b1','b2','b3'], batFirst: 1 };
let live = newLive(info); live.striker = 'a1'; live.nonStriker = 'a2'; live.bowler = 'b1';
const go = o => { const r = applyBall(info, live, mkBall({ striker: live.striker, nonStriker: live.nonStriker, bowler: live.bowler, ...o })); live = r.live; return r.events; };
go({ n: 1 }); assert.equal(live.striker, 'a2');           // odd run swaps strike
go({ n: 4 });                                              // a2 hits four
go({ ex: 'wd', n: 0 });                                    // wide: not a legal ball
let d = deriveInnings(live.innings[0], info); assert.equal(d.runs, 6); assert.equal(d.legal, 2);
const ev = go({ n: 0, w: 'bowled' }); assert.match(ev[0], /WICKET/); assert.equal(live.striker, 'a3'); // next batter in
go({ n: 6 }); go({ n: 2 }); go({ n: 0 });                  // 6th legal ball -> innings break (1 over game)
assert.equal(live.status, 'break'); assert.equal(live.cur, 1);
d = deriveInnings(live.innings[0], info); assert.equal(d.runs, 14); assert.equal(d.wkts, 1);
assert.equal(d.bowling[0].wkts, 1); assert.equal(d.bowling[0].runs, 14);
live.striker = 'b1'; live.nonStriker = 'b2'; live.bowler = 'a1'; live.status = 'live';
go({ n: 6 }); go({ n: 6 }); go({ n: 4 }); // 16 >= target 15 -> chased
assert.equal(live.status, 'completed'); assert.match(live.result, /B won by 2 wickets/);
const u = undo(live); assert.equal(u.status, 'live'); assert.equal(deriveMatch(info, u).c.runs, 12);
console.log('engine tests passed');
