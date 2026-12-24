import * as THREE from 'three';
import { getOrCreateCached, markShared } from '../../player/ProceduralAssetUtils.js';
import { HOOP, HOOPS, RINGS, TABLES } from './ArcadePlan.js';
import { newBatch, ink, deep, steel, paper, cream, wood, teal, plum, mint, sun, coral, PI, half, print } from './ArcadeKit.js';

const prototype = new Map();

function basketball(s,t,l) {
  // 4.74 m 双筐机。护网在外侧，正面投篮口完全敞开，球托回坡 8 度。
  s.rounded(deep,0,0.41,0,4.68,0.81,3.65);
  t.box(0xb57542,0,0.87,0.10,4.4,0.12,3.35,[0.144,0,0]);
  s.rounded(ink,0,0.81,1.76,4.72,0.48,0.22);
  t.box(coral,0,0.69,1.884,4.43,0.37,0.045);
  t.box(ink,0,0.61,1.91,2.56,0.26,0.029);
  l.box(sun,0,0.11,1.831,4.36,0.055,0.04);
  s.box(plum,0,2.44,-1.58,4.42,3.39,0.31);
  t.box(deep,0,2.48,-1.4,4.1,2.5,0.073);
  for (let i=-9;i<=9;i++) {
    t.box(i%2?coral:sun,i*0.21,1.53,-1.32,0.115,0.47,0.07,[0,0,-0.41]);
  }
  for (const side of [-1,1]) {
    const x=side*2.21;
    s.rounded(coral,x,2.12,-1.57,0.29,4.2,0.46);
    t.box(cream,x,2.05,-1.331,0.10,3.13,0.04);
    s.box(ink,x,1.15,0.1,0.23,0.69,3.42);
    s.cyl(ink,x,1.57,1.68,0.092,1.84);
    t.cyl(sun,x,2.46,1.68,0.11,0.12);
    s.rail(coral,x,3.83,-1.39,x,2.44,1.68,0.074);
    l.rail(sun,x,3.77,-1.29,x,2.47,1.63,0.025);
    for (let i=0;i<14;i++) {
      const k=i/14;
      t.rail(steel,x,1.49,-1.31 + 2.98*k,x,3.8 - 1.33*k,-1.31 + 2.98*k,0.017);
    }
    for (let i=1;i<=6;i++) t.rail(steel,x,1.49+0.31*i,-1.34,x,1.49+0.13*i,1.64,0.018);
    for (const j of [0,1,2]) {
      const tx=side*(1.40-j*0.28);
      t.add(getOrCreateCached(prototype,'rackBall',() => new THREE.SphereGeometry(0.126,12,8)),0xd96721,tx,0.88,1.32,1);
      for(const a of [-0.34,1.23])t.ring(deep,tx,0.88,1.32,0.126,0.005,[half,a,0,'ZXY'],PI*2,14);
    }
    const { spacing,y,z,boardZ,boardY,radius } = HOOP, cx=side*spacing;
    t.rounded(cream,cx,boardY,boardZ,1.55,1.04,0.09,0.035);
    t.box(0x1f4652,cx,boardY,boardZ+0.05,1.43,0.92,0.01);
    for(const u of [-1,1]){
      t.box(paper,cx+0.36*u,y+0.23,boardZ+0.06,0.042,0.5,0.018);
      t.box(paper,cx,y+0.23+0.23*u,boardZ+0.06,0.74,0.04,0.018);
      t.box(coral,cx+0.60*u,boardY,boardZ+0.06,0.064,0.59,0.02);
    }
    t.box(coral,cx,y-0.024,boardZ+0.112,0.18,0.09,0.16);
    t.ring(0xf76626,cx,y,z,radius,0.024,[half,0,0]);
    for(let j=0;j<12;j++) {
      const a=j*PI/6;
      for(const sig of [-1,1]) t.rail(0xf7ecd7,cx+Math.cos(a)*0.234,y,z+Math.sin(a)*0.234,
        cx+Math.cos(a+sig*0.82)*0.14,y-0.36,z+Math.sin(a+sig*0.82)*0.14,0.006,4);
    }
    t.ring(cream,cx,y-0.36,z,0.14,0.007,[half,0,0],2*PI,16);
  }
  s.rounded(ink,0,3.93,-1.46,4.71,1.04,0.52,0.12);
  l.box(sun,0,4.4,-1.17,4.03,0.069,0.064);
  for(let j=-5;j<=5;j++)l.cyl(0xffc352,j*0.33,3.55,-1.16,0.037,0.1,[half,0,0],8);
}

function table(s,t,l,five) {
  const w=five?1.56:1.68, d=five?1.56:1.36;
  s.cyl(ink,0,0.09,0,0.52,0.15,null,20);
  s.cyl(wood,0,0.42,0,0.27,0.62,null,16,0.66);
  t.cyl(sun,0,0.21,0,0.27,0.057);
  s.rounded(five?plum:teal,0,0.762,0,w,0.17,d,0.075);
  t.rounded(cream,0,0.861,0,w-0.09,0.046,d-0.09,0.018);
  for(const side of [-1,1]) {
    const x=side*1.28;
    s.cyl(ink,x,0.055,0,0.29,0.11);
    s.cyl(sun,x,0.25,0,0.057,0.36);
    s.rounded(five?plum:teal,x,0.47,0,0.64,0.16,0.67);
    t.rounded(cream,x,0.543,0,0.57,0.073,0.61);
    s.rounded(wood,x+0.284*side,0.77,0,0.10,0.57,0.69);
    t.box(sun,x+0.34*side,0.96,0,0.035,0.032,0.52);
  }
  if(five){
    for(let i=-7;i<=7;i++){
      t.box(wood,0,0.887,i*0.086,1.216,0.004,0.009);
      t.box(wood,i*0.086,0.887,0,0.009,0.004,1.216);
    }
    for(const [i,j] of [[0,0],[1,0],[1,1],[-1,-1],[2,1],[0,2],[3,1],[1,2],[-2,0],[2,0]]) {
      t.cyl((i+j)%2?paper:ink,i*0.086,0.91,j*0.086,0.037,0.033);
    }
  } else {
    for(let i=0;i<8;i++)for(let j=0;j<4;j++){
      const x=0.18*(i-3.5), z=0.21*(j-1.5);
      t.cyl(wood,x,0.914,z,0.079,0.056);
      t.cyl((i+j)%4===0?coral:ink,x,0.944,z,0.061,0.007);
      t.cyl(sun,x,0.95,z,0.038,0.006);
    }
  }
  t.cyl(ink,0,2.96,0,0.48,0.34,null,16,0.32);
  l.cyl(five?0xffb173:mint,0,2.79,0,0.455,0.091,null,16);
  l.cyl(0xffe6b2,0,2.729,0,0.41,0.057,null,16);
  t.cyl(steel,0,5.36,0,0.032,4.49,null,8);
}

function cachedCabinet(name, build) {
  return getOrCreateCached(prototype, name, () => {
    const p = new THREE.Group();
    const batch = newBatch();
    build(batch.solid, batch.trim, batch.lit);
    batch.finish(p, name);
    markShared(p);
    return p;
  });
}
export function addCabinets(root, signs) {
  for (const a of HOOPS) {
    const m = cachedCabinet('DoubleRim',basketball).clone();
    m.position.set(a.lx,0,a.lz);
    m.name = 'Arcade_' + a.code;
    root.add(m);
    signs.label(a.name,'45 秒   /   连中换筐','#ffc467',a.lx,3.975,a.lz-1.185,4.28,0.67);
    signs.label(a.code,'','#ffc467',a.lx,0.61,a.lz+1.94,0.79,0.27);
  }
  for (const a of RINGS) {
    signs.label(a.code,'','#88f2c4',a.lx,0.39,a.lz+1.99,0.93,0.32);
  }
  for (const a of TABLES) {
    const five=a.kind==='gomoku';
    const m=cachedCabinet(a.kind,(s,t,l)=>table(s,t,l,five)).clone();
    m.position.set(a.lx,0,a.lz);
    m.name = 'Arcade_' + a.code;
    root.add(m);
    const c=five?'#ffc467':'#88f2c4';
    signs.label(a.name,'',c,a.lx,0.762,a.lz+a.d/2+0.012,1.14,0.157);
    signs.label(a.name,'',c,a.lx,0.762,a.lz-a.d/2-0.012,1.14,0.157,PI);
  }
}

export function printCity(g, shade) {
  g.fillStyle=shade?'#315c67':'#93453e';g.fillRect(0,0,512,160);
  g.fillStyle=shade?'#f4ca80':'#ffd484';g.beginPath();g.arc(406,47,34,0,PI*2);g.fill();
  for(let layer=0;layer<2;layer++) {
    g.fillStyle=(shade?['#518989','#22505e']:['#d47950','#683f43'])[layer];
    g.beginPath();g.moveTo(0,160);
    for(let x=0;x<=512;x+=4){
      const h=Math.sin(x*0.021+layer*2)+0.51*Math.sin(x*0.083+layer*0.3);
      g.lineTo(x,74+24*layer-h*16-26*Math.max(0,Math.sin(x*0.05+layer))**6);
    }
    g.lineTo(512,160);g.fill();
  }
  g.fillStyle=shade?'#82cbbb':'#ffbc77';g.fillRect(0,113,512,47);
  g.strokeStyle='#fff3d7';g.lineWidth=3;g.beginPath();g.moveTo(0,95);g.lineTo(512,95);g.stroke();
  for(let x=40;x<512;x+=100){
    g.fillStyle='#192e3b';g.fillRect(x-3,56,6,63);
    for(let u=-44;u<=44;u+=11){
      g.lineWidth=1.4;g.beginPath();g.moveTo(x,56);g.lineTo(x+u,95);g.stroke();
    }
    for(let k=0;k<14;k++)g.fillRect(x-18+(k*33)%80,120+k*2.42,12+k%8,1.13);
  }
  print(g,shade?'柳 江':'龙 城',106,43,42,'#fff0c8',162);
}
