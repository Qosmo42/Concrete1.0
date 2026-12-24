import * as THREE from 'three';
import { ARCADE } from './ArcadePlan.js';
import { newBatch, placards, print, PI, ink, teal, deep, steel, mint, sun, plum, coral, cream, wood } from './ArcadeKit.js';

// 万象城雨棚下的侧厅。宽 8.32 m，实体门柱深 0.50 m，40 cm 厚的檐口在玻璃门前出挑 1 m。
export function makeArcadeEntry({ engine, collision, obstacleGrid }) {
  const g = new THREE.Group();
  g.name = 'MixcArcadeEntrance';
  g.rotation.y = PI + ARCADE.yaw;
  g.position.copy(ARCADE.wall);
  const { solid:s, trim:t, lit:l, finish } = newBatch();
  const signs = placards(g,'ArcadeFrontPrints',2,2);
  s.box(deep,0,2,0.02,8.32,4.02,0.16);
  s.box(ink,0,0.08,0.28,8.26,0.16,0.56);
  for (const side of [-1,1]) {
    for (const x of [1.95,4.015]) {
      s.rounded(teal,x*side,1.5,0.25,0.28,3.02,0.50);
      t.box(steel,x*side,0.35,0.5,0.22,0.66,0.04);
      l.box(mint,x*side,1.83,0.509,0.05,2.12,0.04);
    }
    for (const x of [0.46,1.36]) {
      s.box(steel,x*side,1.42,0.15,0.87,2.8,0.12);
      t.box(0x2b4953,x*side,1.42,0.221,0.79,2.65,0.04);
      l.box(0x688c95,x*side,1.8,0.242,0.62,1.65,0.016);
      t.box(cream,x*side,1.2,0.261,0.85,0.13,0.028);
    }
    t.cyl(sun,0.15*side,1.27,0.377,0.032,0.76);
    for (const y of [0.92,1.62]) t.cyl(sun,0.15*side,y,0.31,0.038,0.14,[PI/2,0,0]);
    s.rounded(wood,3*side,1.52,0.24,1.74,2.72,0.31,0.065);
    const x = side * 3;
    t.box(ink,x,1.57,0.42,1.58,2.51,0.08);
    const ball = side<0;
    signs.face('window'+side,x,1.57,0.469,1.44,2.36,null,ctx => {
      ctx.fillStyle = ball ? '#9a3b31' : '#266859';
      ctx.fillRect(0,0,512,160);
      ctx.save(); ctx.scale(5.1,1);
      for (let i=0;i<20;i++) {
        ctx.fillStyle = i%2 ? '#ffedc716' : '#ffffff05';
        ctx.fillRect(i*6-12,(i*17)%18,6,152);
      }
      ctx.translate(50,72);
      ctx.rotate(-0.34);
      ctx.strokeStyle='#172935'; ctx.lineWidth=2;
      if (ball) {
        ctx.beginPath(); ctx.arc(0,0,32,0,PI*2); ctx.fillStyle='#f7a049'; ctx.fill(); ctx.stroke();
        for (const a of [-1,1]) {
          ctx.beginPath();ctx.moveTo(a*6,-31);ctx.quadraticCurveTo(a*32,0,a*6,31);ctx.stroke();
        }
        ctx.beginPath();ctx.moveTo(-32,0);ctx.lineTo(32,0);ctx.moveTo(0,-32);ctx.lineTo(0,32);ctx.stroke();
      } else {
        for (const a of [1,0,-1]) {
          ctx.beginPath(); ctx.ellipse(-5*a,-a*16,30,10,0,0,PI*2);
          ctx.lineWidth=7; ctx.strokeStyle='#172935'; ctx.stroke();
          ctx.lineWidth=4; ctx.strokeStyle=['#f59050','#ffde82','#72ffd4'][a+1];ctx.stroke();
        }
      }
      ctx.restore();
      ctx.scale(5.1,1);
      print(ctx,ball?'双筐投篮':'套圈工坊',50,19,15,'#fff5d9',86);
      print(ctx,ball?'45 秒连投':'5 圈挑战',50,126,12,'#fff5d9',90);
      print(ctx,ball?'A  /  HOOPS':'B  /  TOSS',50,144,7,'#fff5d9',86);
    });
  }
  t.box(ink,0,2.96,0.41,8.55,0.21,1.34);
  for (let i=-17;i<=17;i++) {
    t.box(i%2 ? steel : wood,i*0.24,2.844,0.51,0.145,0.046,1.02);
    if (i%2) l.cyl(0xffdb80,i*0.24,2.812,0.92,0.051,0.044);
  }
  for (const [y,c] of [[3.08,sun],[4.06,mint]]) {
    t.rounded(ink,0,y,0.38,8.66,0.17,1.51);
    l.box(c,0,y,1.14,8.45,0.056,0.025);
  }
  t.box(teal,0,3.57,0.52,8.5,0.88,1.00);
  for (const side of [-1,1]) {
    for (let j=0;j<4;j++) t.box(j%2 ? coral : sun, (3.24+0.235*j)*side,3.57,1.05,0.13,0.69,0.052,[0,0,-0.23*side]);
    t.rounded(plum,2.63*side,3.58,1.08,0.68,0.68,0.11);
    l.ring(sun,2.63*side,3.58,1.15,0.22,0.033);
    for (const a of [0, PI/2]) l.box(cream,2.63*side,3.58,1.15,0.26,0.067,0.018,[0,0,a]);
  }
  signs.label(ARCADE.name,'LONGCHENG   /   ARCADE','#8cfcdb',0,3.58,1.033,4.34,0.88);
  signs.label('投篮  ·  套圈  ·  对弈','入场免费','#ffcf80',0,2.56,0.34,3.52,0.48);
  finish(g,'ArcadeEntry');
  signs.finish();
  g.updateMatrixWorld(true);
  engine.scene.add(g);
  collision?.setDynamicOBB?.('arcade-front', {
    cx: ARCADE.wall.x, cz: ARCADE.wall.z, halfW:4.19, halfL:0.54,
    yaw:ARCADE.yaw, yMin: ARCADE.wall.y - 0.18, yMax: ARCADE.wall.y + 4.2, tag:'arcade-front',
  });
  obstacleGrid?.addDynamicSource?.('arcade-front', g);
  return g;
}
