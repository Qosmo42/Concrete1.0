import * as THREE from 'three';
import { ARCADE, PIERS, BOOTHS, TABLES } from './ArcadePlan.js';
import { newBatch, placards, PI, half, ink, deep, steel, print, cream, teal, mint, sun, coral, wood, plum, aqua, yRot } from './ArcadeKit.js';
import { makeFloor } from './ArcadeFloor.js';
import { addCabinets, printCity } from './ArcadeCabinets.js';

const amber = '#ffcb7b', jade = '#8af4d5';

// 建筑壳、门廊、桌椅和陈列柜的投影与 arcadeBounds 同步。大厅 8.4m 层高，0.32m 厚外围墙。
function architecture({ solid:s, trim:t, lit:l }, signs) {
  t.box(deep,0,8.48,0,46.5,0.16,48.5);
  t.box(ink,0,-0.135,0,46.5,0.24,48.5);
  for (const side of [-1,1]) {
    s.box(steel,23.16*side,4.15,0,0.32,8.5,48.65);
    s.box(ink,0,4.15,24.16*side,46.1,8.5,0.32);
    const c=side<0?sun:mint;
    for(const y of [0.35,1.4,4.6,6.64]) {
      t.box(wood,22.96*side,y,0,0.10,0.26,48);
      l.box(c,22.9*side,y+0.085,0,0.042,0.047,48);
      t.box(wood,0,y,side*23.94,46,0.26,0.12);
      l.box(0xffc17b,0,y+0.085,side*23.86,46,0.047,0.037);
    }
    for(const z of PIERS) {
      const x=22.54*side;
      s.box(ink,x,3.84,z,0.72,7.69,0.78);
      s.box(deep,x,0.33,z,0.84,0.66,0.92);
      t.box(wood,x-0.355*side,3.22,z,0.12,5.1,0.61);
      for (const u of [-0.22,0.22]) l.box(c,22.11*side,3.42,z+u,0.055,4.58,0.064);
      t.rail(wood,x,5.52,z,19.49*side,7.68,z,0.17,8);
    }
    for (const z of [-18,-12,-6,0,6,12,18]) {
      const x=22.37*side, color=side<0?plum:teal;
      s.rounded(deep,x,0.23,z,1.05,0.45,3.75,0.12);
      s.rounded(color,x+0.37*side,0.86,z,0.28,1.1,3.74,0.1);
      for(const u of [-1.19,0,1.19]) {
        t.rounded(color,x,0.47,z+u,1.03,0.22,1.16,0.09);
        t.rounded(side<0?coral:aqua,x+0.24*side,0.98,z+u,0.28,0.81,1.1);
      }
      l.box(c,x-side*0.53,0.189,z,0.027,0.047,3.4);
      t.box(deep,side*22.90,2.96,z,0.14,2.65,4.95);
      signs.face('mural'+side,side*22.806,2.95,z,4.78,2.43,yRot(-side*half),g=>printCity(g,side>0));
    }
  }
  // 舞厅横梁、成排灯带和沿主街延伸的发光圆环。
  for (const z of PIERS) {
    t.box(steel,0,7.93,z,45.8,0.72,0.46);
    t.box(wood,0,7.55,z,45.8,0.12,0.62);
    for(const side of [-1,1]) {
      l.box(0xffeac8,12.4*side,7.46,z,17,0.11,0.21);
      t.rail(ink,1.7*side,7.5,z,1.7*side,6.35,z,0.028);
    }
    for(const r of [1.72,1.34]) {
      t.ring(ink,0,6.35,z,r,0.115,[half,0,0],PI*2,36);
      l.ring(r>1.6?0xffd487:0x91f7d1,0,6.265,z,r,0.065,[half,0,0],PI*2,36);
    }
  }
  for(let i=-11;i<=11;i++) {
    t.box(steel,i*2,8.19,0,0.23,0.39,48);
    if (Math.abs(i)>1) l.box(i<0?0xffb965:0x80f0ce,i*2,7.982,0,0.062,0.04,48);
  }
}

function wayfinding({ solid:s, trim:t, lit:l }, signs) {
  // 主街两侧垂挂分区灯箱，背面也能读到返回出口的指引。
  for(const side of [-1,1]) {
    const h=side<0, c=h?sun:mint, panel=h?plum:teal, accent=h?amber:jade;
    for (const z of [10,-2]) {
      const x=side*9.66;
      for (const k of [-4.4,4.4]) t.rail(steel,x+k,5.91,z,x+k,8.3,z,0.058);
      t.rounded(deep,x,5.37,z,11.18,1.64,0.58,0.22);
      t.rounded(panel,x,5.37,z+0.205,10.84,1.49,0.24,0.11);
      l.box(c,x,4.57,z,10.62,0.058,0.64);
      signs.label(h?'A   双筐投篮':'B   套圈工坊',h?'HOOPS    /    45 秒追分':'TOSS    /    五圈集物',accent,x,5.37,z+0.345,7.2,1.27);
      signs.label('出口在前方','EXIT    /    万象城北门',accent,x,5.37,z-0.301,7.4,1.22,PI);
      for (const a of [-1,1]) for (const b of [-0.29,0,0.29]) t.box(c,x+a*(4.58+b),5.37,z+0.35,0.162,0.95,0.09,[0,0,-0.25]);
    }
    const x=side*13;
    s.box(ink,x,2.13,-8.55,19.7,4.25,0.5);
    s.rounded(wood,3.1*side,2.39,-8.55,0.76,4.78,1.04,0.15);
    t.box(plum,3.1*side,2.4,-7.98,0.55,3.89,0.116);
    l.box(c,3.1*side,2.4,-7.91,0.075,3.26,0.05);
    for(let i=0;i<47;i++) t.box(wood,side*(3.56+i*0.412),2.01,-8.268,0.138,3.88,0.06);
    t.box(wood,x,4.23,-8.55,19.7,0.26,0.84);
    l.box(c,x,4.34,-8.09,19.6,0.083,0.04);
    signs.face('mural'+side,x,2.12,-8.21,13.48,3.3,null,g=>printCity(g,!h));
    t.box(wood,x,2.11,-8.831,19.64,0.073,0.09);
    const title = h?'C   五子棋':'D   翻翻暗棋';
    const sub = h?'GOMOKU     /     五子连线':'DARK CHESS     /     翻子定色';
    for(const z of [-23.7,-23.68]) {
      const tx = side*(z===-23.7?5.5:13.5);
      t.rounded(panel,tx,3.68,z,6.25,2.26,0.25,0.12);
      signs.label(title,sub,accent,tx,3.68,z+0.15,5.8,1.82);
    }
    // 入口侧墙的陈列柜嵌有半球形篮球、塑胶圈和木制棋子。
    for (const u of BOOTHS.filter(n=>n*side>0)) {
      s.rounded(deep,u,1.45,23.1,4.19,2.9,1.18,0.1);
      t.box(panel,u,1.54,22.5,3.92,2.16,0.055);
      for(const h of [0.48,1.54,2.62]) t.box(wood,u,h,22.45,3.98,0.077,0.13);
      for(const k of [-1,0,1]) for(const y of [0.99,2.05]) {
        const cx=u+k*1.23;
        if(Math.abs(u)<8) {
          for(let i=0;i<3;i++) l.ring([sun,mint,coral][i],cx+0.12*(i-1),y,22.40-i*0.008,0.33,0.031);
        } else {
          t.cyl(c,cx,y,22.42,0.366,0.104,[half,0,0],20);
          t.ring(panel,cx,y,22.35,0.293,0.021);
          t.box(ink,cx,y,22.35,0.09,0.42,0.024,[0,0,0.47]);
        }
      }
      l.box(c,u,2.8,22.49,3.82,0.054,0.08);
    }
    s.rounded(ink,side*4.32,1.54,22.82,1.8,3.12,1.64,0.19);
    signs.label('龙城电玩','LONGCHENG',accent,side*4.32,1.87,21.979,1.59,0.59,PI);
    for (const y of [0.25,0.42,2.74]) l.box(c,side*4.32,y,21.986,1.46,0.044,0.073);
    t.box(steel,side*1.53,1.67,23.7,3.00,3.31,0.37);
    for (const x of [0.76,2.27]) t.box(aqua,x*side,1.96,23.49,1.36,2.04,0.04);
    l.box(mint,3.07*side,1.67,23.41,0.073,3.37,0.14);
    t.cyl(cream,side*0.24,1.56,23.35,0.042,0.92);
  }
  t.rounded(ink,0,3.83,23.61,6.92,1.41,0.56,0.12);
  signs.label('返回万象城','出  口    /    EXIT',jade,0,3.83,23.31,6.3,1.23,PI);
  t.rounded(wood,0,4.6,-8.54,7.37,1.89,0.94,0.18);
  signs.label('对 弈 区','左侧五子棋    /    右侧暗棋',amber,0,4.6,-8.043,6.95,1.61);
  signs.label('游戏大厅','投篮   /   套圈   /   出口',jade,0,4.6,-9.026,6.95,1.61,PI);
  for(const r of [2.68,2.83])l.ring(r<2.7?sun:mint,0,3.63,-8.05,r,0.059,null,PI,32);
  signs.label('龙城电玩城','LONGCHENG   /   ARCADE',amber,0,6.38,-23.775,9.65,2.52);
  signs.label('同桌切磋','免费对弈    /    单人陪练',jade,0,2.21,-23.775,4.7,1.29);
  for (const {lx,lz} of TABLES) {
    for (const u of [-.68,.68]) t.rail(steel,lx+u,3.19,lz,lx+u,8.36,lz,.022);
    t.rounded(ink,lx,2.935,lz,2.12,.68,.14,.048);
  }
}

// 桌号与实时人数共用一张 1024×160 的小贴图，入座和散桌时才刷新发生变化的格子。
function seatSigns(root) {
  const atlas = placards(root, 'ArcadeSeats', 4, 2, .5);
  const seen = new Uint8Array(TABLES.length);
  const draw = (s, n) => ctx => {
    const lit = n === 1, color = s.kind === 'gomoku' ? amber : jade;
    ctx.fillStyle = lit ? '#ccf73a' : '#142936';
    ctx.fillRect(0,0,512,160);
    print(ctx,s.code,36,82,82,lit ? '#142936' : color,163,'left');
    print(ctx,['空桌','等棋友','对局中'][n],479,82,65,lit ? '#142936' : '#fff7ed',235,'right');
  };
  for (const s of TABLES) {
    for (const dir of [1,-1]) atlas.face(s.id,s.lx,2.935,s.lz+dir*.073,2.01,.601,
      yRot(dir===1?0:PI),draw(s,0));
  }
  atlas.finish();
  return counts => {
    TABLES.forEach((s,i) => {
      const n = counts[s.id] || 0;
      if (n !== seen[i]) {
        seen[i] = n;
        atlas.paintSlot(i,draw(s,n));
      }
    });
  };
}

// 在玩家接近商场时分帧准备，真正进门时只补上还没画完的批次。
export function prepareArcadeRoom() {
  const root = new THREE.Group();
  root.name = 'ArcadeInterior';
  root.position.copy(ARCADE);
  const signs = placards(root,'ArcadeTypography');
  let updateSeats;
  const parts = [
    () => makeFloor(root),
    () => { const b = newBatch(); architecture(b,signs); b.finish(root,'ArcadeShell'); },
    () => { const b = newBatch(); wayfinding(b,signs); b.finish(root,'ArcadeFitout'); },
    () => addCabinets(root,signs),
    () => signs.finish(),
    () => { updateSeats = seatSigns(root); },
  ];
  return { root, updateSeats(counts) { updateSeats?.(counts); }, step() { parts.shift()?.(); return !!parts.length; } };
}
