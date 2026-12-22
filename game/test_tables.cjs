'use strict';
const R=require('./lan/rules.js'),assert=require('node:assert/strict');
const {action,valid,rank,pattern,view,hints,beats}=R;
let seed=177,steps=0;
function random(n){seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed%n}
function act(g,m,i=g.turn){let e=action(g,i,m,random);assert(!e,e);steps++}
let g=R.gomoku(1);
assert(action(g,0,{op:'put',at:0}));
for(let p of [14,22,15,45,16,65,17,69,18])act(g,{op:'put',at:p});
assert(!g.end);
for(let delta of [1,14,15,16]){
 g=R.gomoku(0);for(let i=0;i<4;i++){
  act(g,{op:'put',at:37+i*delta});act(g,{op:'put',at:140+i*3})
 }
 act(g,{op:'put',at:37+4*delta});assert.equal(g.end.winner,0);assert.equal(g.line.length,5)
}
g=R.gomoku(0);g.step=224;act(g,{op:'put',at:2});assert(!g.end);
g=R.gomoku(0);g.board=Array(225).fill(2);g.board[0]=0;g.step=228;act(g,{op:'put',at:0});assert.equal(g.end.winner,-1);
g=R.chess();
assert.equal(g.board[85],1);
assert(R.legal(g.board,64,1,1));
assert(!R.legal(g.board,64,19,1));
assert(R.legal(g.board,82,65,1));
assert(!R.legal(g.board,81,83,1));
for(let k=0;k<2;k++)for(let [from,to] of [[82,65],[1,20],[65,82],[20,1]])act(g,{op:'move',from,to});
assert(g.end&&g.end.winner===-1);
let b=Array(90).fill(0);b[4]=-1;b[85]=1;b[49]=5;
assert(!R.legal(b,49,48,1));b[49]=0;
assert(R.danger(b,1)&&R.danger(b,-1));b[49]=7;
b[82]=4;b[73]=7;assert(!R.legal(b,82,65,1));b[73]=0;assert(R.legal(b,82,65,1));
b[83]=3;b[73]=7;assert(!R.legal(b,83,63,1));b[83]=0;
b[29]=3;assert(!R.legal(b,29,9,1));
g=R.chess(1);g.board=Array(90).fill(0);Object.assign(g.board,{4:-1,85:1,49:7,9:5,11:5,21:5,23:5});
act(g,{op:'move',from:11,to:13});assert.equal(g.end.winner,1);assert(g.check);assert(!R.hasMove(g.board,-1));
function cards(d){let used={};return d.split('').map(r=>{
 let k='3456789TJQKA2xy'.indexOf(r);
 return k>=13?k+39:k*4+((used[r]=(used[r]||0)+1)-1)
})}
const cases=['3','44','555','6667','77788','89TJQKA','334455','333444','33344455','3334445566','444455','44445566','2222','xy'];
for(let [type,s]of cases.entries()){
 const cs=cards(s);assert.equal(pattern(cs)?.type,type,s);
 assert(hints(cs,null).some(p=>p.length===cs.length),s)
}
for(let s of ['','3456','JQKA2','3344','77788866T','33444555x','223344','JJJJQQQK','3334445567']){assert(!pattern(cards(s)),s)}
for(const [a,z] of [['4444','KK'],['xy','2222'],['999TTTJJJ','333444555'],['AKQJT','45678'],['4444','3333']])assert(beats(pattern(cards(a)),pattern(cards(z))));
assert(!pattern([0,0]));
g=R.deal(0,random);
assert.equal(view(g,0).hand.length,17);assert.deepEqual(view(g,0).bottom,[]);
assert(!('hands'in view(g,0)));assert.equal(view(g,0).playedCards.length,0);
act(g,{op:'bid',value:0});act(g,{op:'bid',value:0});assert.equal(g.round,2);assert.equal(g.turn,1);
act(g,{op:'bid',value:1});assert(action(g,0,{op:'bid',value:1}));
act(g,{op:'bid',value:3});assert.equal(g.lord,0);
assert.equal(view(g,1).bottom.length,3);assert.equal(view(g,0).hand.length,20);
assert(action(g,0,{op:'pass'}));
assert(action(g,0,{op:'play',cards:[view(g,1).hand[0]]}));
let frames=[];
for(let i=0;i<300;i++){
 g=R.deal(i%2,random);assert.equal(new Set([...g.hands.flat(),...g.bottom]).size,37);
 act(g,{op:'bid',value:1+random(2)});act(g,{op:'bid',value:random(2)?0:3});
 let step=0;
 while(!g.end&&step<100){
  let hand=g.hands[g.turn],ans=hints(hand,g.lead?.pattern);
  assert(ans.length||g.lead);
  for(let p of ans)assert(beats(pattern(p),g.lead?.pattern)&&p.every(k=>hand.includes(k)));
  act(g,ans.length?{op:'play',cards:ans[random(6)===0?random(ans.length):0]}:{op:'pass'});
  step++
 }
 assert(g.end&&g.end.points>=g.stake);frames.push(step)
}
console.log('PASS',steps,'合法动作 / 300 局斗地主 / 平均回合',frames.reduce((s,a)=>s+a,0)/300);

