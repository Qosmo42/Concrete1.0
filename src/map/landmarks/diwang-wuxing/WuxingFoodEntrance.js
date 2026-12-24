import * as THREE from 'three';
import { streetMaterial } from '../../urban/StreetLight.js';
import { createCollector, sampleCbdGroundY, ensureCCW, pushSolidWall } from './CbdKit.js';
import { addFoodArcades, foodArcadeRoute } from './WuxingFoodArcades.js';
import { streetFrame } from '../../urban/StreetKit.js';
import { addRiverMural } from '../../urban/RiverMural.js';
import { addWuxingShopLights } from './WuxingShopLights.js';
import { signGlyphs } from './WuxingSignGlyphs.js';
import { createScaledCanvas2D, optimizeStaticCanvasTexture } from '../../MapTextureUtils.js';

import { FOOD_CROSSING, foodEntrancePoint, cos, sin, yaw } from './WuxingAxis.js';
export { FOOD_CROSSING, foodEntrancePoint };

const flightStart = 10.2, flightEnd = 21, count = 24;
const beltVelocity = Object.freeze({x:-sin*.55,z:-cos*.55});

export function sampleWuxingBelt(x,y,z,mapCtx) {
  if (x < -312 || x > -288 || z < 97 || z > 118) return null;
  const dx=x-FOOD_CROSSING[0], dz=z-FOOD_CROSSING[1];
  const u=dx*cos-dz*sin, s=-dx*sin-dz*cos;
  if (Math.abs(Math.abs(u)-5.85)>.82 || s<flightStart-.08 || s>flightEnd+.38) return null;
  const [fx,,fz]=foodEntrancePoint(Math.sign(u)*5.85,flightStart);
  const base=sampleCbdGroundY(fx,fz,mapCtx)+.14;
  const top=sampleCbdGroundY(...FOOD_CROSSING,mapCtx)+4.19;
  const t=Math.max(0,Math.min(1,(s-flightStart)/(flightEnd-flightStart)));
  return Math.abs(y-(base+(top-base)*t))<.35 ? beltVelocity : null;
}
// 门面、灯箱和连廊屏共用一张手绘图集，文字使用实拍能辨认的品类。
function addShopfronts(group, materials, datum) {
  const surf = createScaledCanvas2D(1024, 1024);
  if (!surf) return;
  const { canvas, ctx: g } = surf;
  const labels = ['糖炒板栗','柳州风味','寿司','街头小吃'];
  for (let i=0;i<4;i++) {
    const top=i*128;
    g.fillStyle=['#79352b','#b87826','#306967','#753a3d'][i];
    g.fillRect(0,top,1024,128);
    g.strokeStyle='#e7c68c';g.lineWidth=4;g.strokeRect(9,top+8,1006,112);
    g.font='bold 84px "PingFang SC",sans-serif';g.fillStyle='#fff0c7';g.textAlign='center';
    g.fillText(labels[i],512,top+94);
  }
  for(let i=0;i<4;i++) {
    const x=256*i;
    const wash=g.createLinearGradient(x,522,x+256,795);
    wash.addColorStop(0,'#302632');wash.addColorStop(.45,'#a85d3b');wash.addColorStop(1,'#344151');
    g.fillStyle=wash;g.fillRect(x,515,256,285);
    for(let j=0;j<4;j++){
      const tx=x+7+j*61;
      g.fillStyle=j%2?'#aa3930':'#fcdb97';g.fillRect(tx,543,56,38);
      g.fillStyle=j%2?'#ffe2b1':'#9e3b32';g.font='bold 18px "Songti SC",serif';
      g.fillText(['柳州','现做','招牌','风味'][j],tx+28,568);
    }
    for (const y of [588,643]) {
      g.fillStyle='#f7c781';g.fillRect(x+9,y+41,236,3);
      for(let j=0;j<10;j++) {
        const h=19+((i+3)*(j+2))%18, xx=x+13+j*23;
        g.fillStyle=['#e9833c','#f5c369','#ae432b','#1c7169'][(i+j)%4];
        g.fillRect(xx,y+41-h,16,h);
        g.fillStyle='#ffedce';g.fillRect(xx+1,y+43-h,14,4);
        g.fillStyle='#6b4738';g.fillRect(xx-1,y+37-h,18,4);
      }
    }
    g.fillStyle='#653a30';g.fillRect(x,707,256,92);
    for(let j=0;j<26;j++) {g.fillStyle='#bf7040';g.fillRect(x+j*10,718,5,71);}
    g.fillStyle='#322f37';g.fillRect(x+122,516,6,282);
    g.fillStyle='#efd6b1';g.fillRect(x+8,525,236,4);g.fillRect(x+4,701,248,10);
    for(const xx of [56,194]){
      const glow=g.createRadialGradient(x+xx,529,2,x+xx,529,51);
      glow.addColorStop(0,'#fff5cfdf');glow.addColorStop(1,'#ffc87300');
      g.fillStyle=glow;g.fillRect(x+xx-51,516,102,69);
    }
  }
  const sky=g.createLinearGradient(0,806,1024,1024);
  sky.addColorStop(0,'#87acc2');sky.addColorStop(1,'#697f9e');
  g.fillStyle=sky;g.fillRect(0,804,1024,220);
  for(let i=0;i<3;i++){
    g.fillStyle=['#677e9a','#576f82','#3b625e'][i];
    g.beginPath();g.moveTo(0,1024);
    for(let x=0;x<=1024;x+=8)g.lineTo(x,940+i*15-Math.abs(Math.sin(x*.013+i)*Math.cos(x*.005+i))*51);
    g.lineTo(1024,1024);g.fill();
  }
  g.textAlign='left';g.fillStyle='#fff2ce';g.font='bold 74px "Songti SC",serif';g.fillText('柳江山水',45,919);
  const pos=[], uv=[];
  function panel(a,b,lo,hi,x,y,w,h) {
    for(const [u,v] of [[0,0],[1,0],[1,1],[0,0],[1,1],[0,1]]) {
      const [across,along]=u?b:a;
      pos.push(...foodEntrancePoint(across,along,datum+(v?hi:lo)));
      uv.push((x+.5+(w-1)*u)/1024,1-(y+.5+(h-1)*(1-v))/1024);
    }
  }
  for(const side of [-1,1]) {
    const front = side*10.95;
    panel([front-2.9,7.79],[front+2.9,7.79],.16,2.85,side<0?0:256,515,252,280);
    panel([front-3.04,7.56],[front+3.04,7.56],2.98,3.95,0,side<0?0:128,1024,128);
    for(let j=0;j<4;j++) {
      const a=[side*7.54,8.15+j*5], b=[side*7.54,12.8+j*5];
      const [l,r]=side<0?[a,b]:[b,a];
      panel(l,r,.14,2.86,256*(j%4),515,252,280);
      panel([side*7.26,l[1]],[side*7.26,r[1]],3.10,3.81,0,128*((j+(side<0?0:1))%4),1024,128);
    }
  }
  panel([-4.20,22.79],[4.20,22.79],4.01,5.17,0,805,1024,218);
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geometry.computeVertexNormals();
  const map=new THREE.CanvasTexture(canvas);
  map.colorSpace=THREE.SRGBColorSpace;
  map.anisotropy=4;
  optimizeStaticCanvasTexture(map, { keepCanvas: false, anisotropy: 4 });
  const mat = streetMaterial(materials, { map, side: THREE.DoubleSide, day: .46, fill: 1.57,
    tint: 0xfff5e9, cycle: 'late' });
  const mesh=new THREE.Mesh(geometry,mat);
  mesh.name='WuxingEntranceShopfrontDetail';
  mesh.userData.walkable=false;
  group.add(mesh);
  const sync=mode=>{mesh.visible=mode!=='clay'};
  materials.onModeChange(sync);sync(materials.mode);
}

export function createWuxingFoodEntrance(mapCtx, materials, geometryData) {
  const group = new THREE.Group();
  group.name = 'WuxingFoodEntrance';
  const materialKeys = {
    plaster:'cbdBubugaoCream', window:'cbdBubugaoCrystalGlass', arcadeGlass:'fqBronzeGlass',
    frame:'fqMetalDark', curtain:'cbdBubugaoCrystalGlass', stoneLight:'cbdBubugaoSilver',
    railGuard:'fqMetalDark', archShade:'cbdStarPedestal', timber:'fqWood', railSteel:'fqMetalDark', flashing:'cbdBubugaoSilver',
    landing:'fqStoneDark', tread:'fqMetalDark', wuxingSign:'cbdSignRed', wuxingStar:'cbdSignGold',
    terracottaRoof:'cbdQilouRoof', warmGlow:'roadLampHead',
  };
  const parts = new Map();
  function part(name) {
    if (!parts.has(name)) parts.set(name,createCollector());
    return parts.get(name);
  }
  const point = foodEntrancePoint;
  const ground = (x,z) => sampleCbdGroundY(x,z,mapCtx);
  const datum = ground(...FOOD_CROSSING) + .14;
  const gallery = datum + 4.05;

  function box(mat,u,s,y,w,h,d) {
    const [x,,z] = point(u,s);
    part(mat).pushBox(x,y+h/2,z,w,h,d,yaw);
  }
  function bar(mat,a,b,r) { part(mat).pushTube(point(...a),point(...b),r,8); }
  function balustrade(mat,lo,hi) {
    for(let i=0;i<4;i++) {
      const j=(i+1)%4;
      part(mat).pushQuad(lo[i],lo[j],hi[j],hi[i]);
    }
    part(mat).pushQuad(...hi);
  }
  for (const side of [-1, 1]) {
    const base =
      Math.min(
        ...[8, 28].flatMap((s) =>
          [7.8, 14].map((u) => {
            const [x, , z] = point(side * u, s, 0);
            return ground(x, z);
          }),
        ),
      ) - 0.12;
    const cornice = datum + 11.5;
    box("plaster", side * 10.95, 18, base, 6.3, cornice - base, 20);
    for (let bay = 0; bay < 4; bay++) {
      const s = 10.5 + bay * 5;
      // Recessed glazing and horizontal fascia wrap the street corner.
      for (const floor of [0, 4.05, 7.8]) {
        box(
          floor ? "window" : "arcadeGlass",
          side * 7.74,
          s,
          datum + floor + 0.16,
          0.16,
          2.9,
          4.52,
        );
        box("frame", side * 7.6, s, datum + floor + 0.16, 0.12, 2.9, 0.1);
      }
    }
    for (const floor of [0, 4.05, 7.8]) {
      box(
        "curtain",
        side * 10.95,
        7.94,
        datum + floor + 0.18,
        5.81,
        2.85,
        0.16,
      );
      for (const mullion of [-1.94, 0, 1.94])
        box(
          "frame",
          side * 10.95 + mullion,
          7.82,
          datum + floor + 0.18,
          0.105,
          2.85,
          0.12,
        );
      box(
        "stoneLight",
        side * 10.95,
        7.86,
        datum + floor + 3.1,
        6.35,
        0.49,
        0.32,
      );
    }
    box(
      side < 0 ? "archShade" : "timber",
      side * 7.55,
      18,
      datum + 3.17,
      0.49,
      0.74,
      20,
    );
    box("stoneLight", side * 7.52, 18, datum + 7.25, 0.56, 0.27, 20);
    box("stoneLight", side * 10.9, 18, cornice, 6.64, 0.32, 20.3);

    // 左侧是较高的深色商住街墙，右侧二楼外挑，入口两边各自连续。
    const levels = side < 0 ? 4 : 2;
    for (let level=0;level<levels;level++) {
      const y=cornice+level*2.95;
      box(side<0?'archShade':'plaster',side*11.1,18,y,5.85,2.95,19.4);
      for (const s of [11,15.5,20,24.5]) {
        box('window',side*8.14,s,y+.24,.15,2.16,3.65);
        box('stoneLight',side*7.99,s,y+.18,.48,.17,4.02);
        bar('railSteel',[side*7.83,s-1.9,y+.86],[side*7.83,s+1.9,y+.86],.04);
      }
      for (const du of [-1.42,1.42]) box('window',side*11.1+du,8.25,y+.28,2.28,2.14,.14);
      box('stoneLight',side*11.1,18,y+2.80,6.19,.18,19.72);
    }
    for (const s of [9.2,15.8,21.5,27.1]) {
      box('frame',side*7.51,s,datum+.02,.23,7.15,.31);
      box('stoneLight',side*6.80,s,gallery-.26,1.81,.24,.32);
    }
    box('landing',side*7.03,18.1,gallery-.26,1.57,.26,19.6);
    box('archShade',side*10.95,7.72,datum+3.04,6.17,.85,.26);

    const mid = side * 5.85,
      width = 1.85;
    const [fx, , fz] = point(mid, flightStart, 0);
    const bottom = ground(fx, fz) + 0.14;
    const rise = (gallery - bottom) / count;
    const run = (flightEnd - flightStart) / count;
    for (let i = 0; i < count; i++) {
      box(
        "tread",
        mid,
        flightStart + run * (i + 0.5),
        bottom - 0.13,
        width,
        (i + 1) * rise + 0.13,
        run,
      );
    }
    for (const s of [flightStart-.35,flightEnd+.33]) {
      const y=s<flightStart?bottom:gallery;
      box('flashing',mid,s,y-.085,width,.085,.72);
      box('wuxingStar',mid,s,y+.006,width-.13,.017,.065);
    }
    for (const edge of [mid - width / 2, mid + width / 2]) {
      const inside = edge - Math.sign(edge - mid) * 0.1;
      balustrade(
        "curtain",
        [
          point(edge, flightStart, bottom),
          point(edge, flightEnd, gallery),
          point(inside, flightEnd, gallery),
          point(inside, flightStart, bottom),
        ],
        [
          point(edge, flightStart, bottom + 0.73),
          point(edge, flightEnd, gallery + 0.73),
          point(inside, flightEnd, gallery + 0.73),
          point(inside, flightStart, bottom + 0.73),
        ],
      );
      bar('railSteel',[edge,flightStart-.46,bottom+.60],[edge,flightStart,bottom+.80],.067);
      bar('railSteel',[edge,flightEnd,gallery+.8],[edge,flightEnd+.65,gallery+.8],.067);
      bar(
        "railSteel",
        [edge, flightStart, bottom + 0.8],
        [edge, flightEnd, gallery + 0.8],
        0.066,
      );
    }
    box("landing", side * 6.38, 24.3, gallery - 0.35, 2.85, 0.35, 6.6);
    const edge = side * 4.96;
    bar("railSteel", [edge,21,gallery+.91], [edge,27.6,gallery+.91], .05);
    for (const s of [21,27.6]) bar("frame",[edge,s,gallery],[edge,s,gallery+.91],.045);
  }
  const arc = (u) => datum + 5.65 + 1.37 * (1 - (u / 7.9) ** 2);
  for (const station of [8.5, 9]) {
    for (let i = 0; i < 12; i++) {
      const a = -7.9 + (15.8 * i) / 12,
        b = -7.9 + (15.8 * (i + 1)) / 12;
      for (const lift of [0, 0.55])
        bar(
          "frame",
          [a, station, arc(a) + lift],
          [b, station, arc(b) + lift],
          0.054,
        );
      bar("frame", [a, station, arc(a)], [b, station, arc(b) + 0.55], 0.029);
      if (station === 8.5)
        bar("frame", [a, 8.5, arc(a) + 0.55], [a, 9, arc(a) + 0.55], 0.037);
    }
  }
  function extrude(mat, shapes, u, y) {
    const shape = new THREE.ExtrudeGeometry(shapes, {
      depth: 0.16,
      bevelEnabled: false,
      steps: 1,
      curveSegments: 1,
    });
    const positions = shape.attributes.position;
    const vertex = (i) =>
      point(
        u + positions.getX(i),
        8.47 - positions.getZ(i),
        y + positions.getY(i),
      );
    for (let i = 0; i < positions.count; i += 3)
      part(mat).pushTri(vertex(i), vertex(i + 1), vertex(i + 2));
    shape.dispose();
  }
  const outline = (contour) => {
    const pts = [];
    for (let i = 0; i < contour.length; i += 2)
      pts.push(new THREE.Vector2(contour[i] * 0.015, contour[i + 1] * 0.015));
    return pts;
  };
  for (let i = 0; i < signGlyphs.length; i++) {
    const center = (i - 2) * 1.85;
    const letters = signGlyphs[i].map(([outer, ...holes]) => {
      const shape = new THREE.Shape(outline(outer));
      shape.holes = holes.map((ring) => new THREE.Path(outline(ring)));
      return shape;
    });
    extrude("wuxingSign", letters, center - 0.75, arc(center) + 0.03);
    const rays = Array.from({ length: 10 }, (_, j) => {
      const a = Math.PI / 2 + (j * Math.PI) / 5,
        r = j % 2 ? 0.17 : 0.41;
      return new THREE.Vector2(r * Math.cos(a), r * Math.sin(a));
    });
    extrude("wuxingStar", new THREE.Shape(rays), center, arc(center) + 1.58);
  }
  // 实拍中的二层连廊与过街屏，底下保留连续人行通道。
  box('landing',0,24.8,gallery-.32,12.1,.32,3.5);
  for (const s of [23.12,26.48]) {
    bar('railSteel',[-5,s,gallery+1.1],[5,s,gallery+1.1],.055);
    for(let u=-5;u<=5;u++) bar('frame',[u,s,gallery],[u,s,gallery+1.1],.035);
  }
  box('frame',0,22.99,gallery-.16,8.7,1.45,.18);
  box('window',0,22.86,gallery-.07,8.45,1.24,.055);
  // 转弯外侧两栋商住楼使用地图原始轮廓。商铺以上为浅色连排阳台，顶层退入红瓦檐下。
  for (const b of geometryData.buildings.filter(b=>b.facade==='wuxing-balconies')) {
    const ring=ensureCCW(b.ring), base=ground(...ring[0]), top=base+b.height;
    part('plaster').pushExtrudedPolygon(ring,base-.7,top);
    part('archShade').pushExtrudedPolygon(ring,top,top+.38);
    for (let i=0;i<ring.length;i++) {
      const a=ring[i], end=ring[(i+1)%ring.length];
      const dx=end[0]-a[0], dz=end[1]-a[1], len=Math.hypot(dx,dz);
      if (len<3) continue;
      const p=(t,out)=>[a[0]+dx*t-dz*out/len,a[1]+dz*t+dx*out/len];
      const bays=Math.max(1,Math.round(len/4.4));
      for (let y=base+.18,level=0;y+2.9<top;y+=3.15,level++) {
        const balcony=level>0 && (-dz<0 || dx>0);
        for (let j=0;j<bays;j++) {
          pushSolidWall(part('window'),p((j+.12)/bays,.09),p((j+.88)/bays,.09),y+.26,y+2.60,.12);
          if (balcony) {
            pushSolidWall(part('stoneLight'),p(j/bays,.34),p((j+1)/bays,.34),y,y+.18,.78);
            pushSolidWall(part('frame'),p(j/bays,.65),p((j+1)/bays,.65),y+.88,y+.96,.085);
            pushSolidWall(part('plaster'),p((j+.02)/bays,.31),p((j+.09)/bays,.31),y+.17,y+2.92,.69);
          }
        }
      }
    }
  }
  addFoodArcades(group,part,materials,geometryData,mapCtx);
  const OBSTACLE_PARTS = new Set([
    'railGuard', 'railSteel', 'plaster', 'archShade', 'curtain',
    'frame', 'timber', 'stoneLight',
  ]);
  const THIN_BARRIER_PARTS = new Set(['railGuard', 'railSteel', 'frame', 'timber']);
  const lacquer = {
    wuxingSign: streetMaterial(materials, { color: 0xf43024, day: .25, fill: 1.96, cycle: 'late' }),
    wuxingStar: streetMaterial(materials, { color: 0xffca57, day: .3, fill: 2.45, cycle: 'late' }),
    warmGlow: streetMaterial(materials, { color: 0xffebbc, day: .5, fill: 3.1, cycle: 'late' }),
    tread: streetMaterial(materials, { color: 0x496379, day: .13, fill: .42 }),
    landing: streetMaterial(materials, { color: 0x73626a, day: .09, fill: .38 }),
    plaster: streetMaterial(materials, { color: 0xffe6c5, day: .01, fill: .18, cycle: 'late' }),
  };
  for(const [name,col] of parts) {
    if (col.isEmpty()) continue;
    const mesh=new THREE.Mesh(col.toGeometry(),lacquer[name] || materials.get(materialKeys[name]));
    mesh.name='WuxingEntrance_'+name;
    mesh.userData.walkable=name==='tread'||name==='landing';
    mesh.userData.obstacle=OBSTACLE_PARTS.has(name);
    if (THIN_BARRIER_PARTS.has(name)) mesh.userData.isThinBarrier=true;
    mesh.castShadow=name!=='warmGlow'&&name!=='railGuard'&&name!=='wuxingStar';
    mesh.receiveShadow=true;
    if (name==='warmGlow') mesh.userData.skipAnimeOutline=true;
    group.add(mesh);
  }
  addShopfronts(group,materials,datum);
  const frame = streetFrame(FOOD_CROSSING[0], datum, FOOD_CROSSING[1], yaw);
  addRiverMural(group, materials, streetFrame(...frame(-14.1,5.87,-18),yaw-Math.PI/2),18.64);
  addWuxingShopLights(group, materials, frame, foodArcadeRoute(geometryData, mapCtx), (x,z) => ground(x,z)+.14);
  return group;
}
