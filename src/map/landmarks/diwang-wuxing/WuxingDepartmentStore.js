import * as THREE from 'three';
import { streetMaterial } from '../../urban/StreetLight.js';
import { createCollector, ensureCCW, pushSolidWall, sampleCbdGroundY } from './CbdKit.js';
import { createScaledCanvas2D, optimizeStaticCanvasTexture } from '../../MapTextureUtils.js';

// 中山中路 1 号。东北街角作为局部原点，u 沿北立面向西、v 沿东立面向南。
// 朝向取自五星商业大厦地块北边，宽深取自地块及建筑轮廓。
function streetPoint(u, v) {
  const angle = 0.194;
  return [-392 - u * Math.cos(angle) + v * Math.sin(angle), 174 + u * Math.sin(angle) + v * Math.cos(angle)];
}

// 自东立面向北立面的连续展开距离；s=0 为圆角起点。
const RADIUS = 5.8;
const ARC = RADIUS * Math.PI / 2;
function frontage(s, inset = 0) {
  if (s <= 0) return streetPoint(inset, RADIUS - s);
  if (s >= ARC) return streetPoint(RADIUS + s - ARC, inset);
  const angle = s / RADIUS;
  return streetPoint(RADIUS - (RADIUS - inset) * Math.cos(angle), RADIUS - (RADIUS - inset) * Math.sin(angle));
}

function outline(inset) {
  const path = [frontage(-78, inset)];
  for (let i = 0; i <= 10; i++) path.push(frontage(ARC * i / 10, inset));
  path.push(frontage(59, inset), streetPoint(55.7, 79.5), streetPoint(50, 83.8));
  return ensureCCW(path);
}

function makeStreetAtlas() {
  const surf = createScaledCanvas2D(1536, 768);
  if (!surf) return null;
  const { canvas, ctx: g } = surf;
  const poly = (color, points) => {
    g.fillStyle = color;
    g.beginPath();
    points.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y));
    g.closePath();
    g.fill();
  };
  const label = (title,x,y,size,color) => {
    g.fillStyle = color;
    g.font = 'bold ' + size + 'px "PingFang SC", sans-serif';
    g.fillText(title,x,y);
  };
  // 原创屏内片：一只白鹭掠过柳江，翅尖伸过画框，城市画面延续到弯角另一面。
  const sky = g.createLinearGradient(0, 0, 0, 420);
  sky.addColorStop(0, '#61589d'); sky.addColorStop(.67, '#cc9cb2'); sky.addColorStop(1, '#ffc294');
  g.fillStyle = sky; g.fillRect(0, 0, 1536, 460);
  g.fillStyle = '#ffda9e'; g.beginPath(); g.arc(1175,149,72,0,Math.PI*2); g.fill();
  for (const [offset,color] of [[0,'#8d82ae'],[55,'#686b98'],[99,'#475c80']]) {
    g.beginPath(); g.moveTo(0,390);
    for(let x=0;x<=1540;x+=5) {
      const peak=Math.pow(Math.abs(Math.sin((x+offset*3)*.006)*Math.cos(x*.012+offset)),.68);
      g.lineTo(x,247+offset*.46-peak*(75-offset*.3));
    }
    g.lineTo(1540,400); g.closePath(); g.fillStyle=color; g.fill();
  }
  g.fillStyle='#6987a7';g.fillRect(0,330,1536,130);
  for(let i=0;i<34;i++){g.fillStyle=i%3?'#8fa2bb':'#f0ba9b';g.fillRect((i*197)%1536,335+(i*19)%100,28+(i*11)%94,2);}
  g.lineWidth=10;g.strokeStyle='#e7b1ac';g.strokeRect(28,21,1480,411);
  poly('#3d4367',[[562,318],[736,249],[846,202],[712,111],[957,174],[1043,132],[1106,140],[1063,152],[975,231],[790,311]]);
  poly('#f7eada',[[534,311],[724,238],[817,198],[703,105],[879,146],[948,175],[1042,119],[1085,123],[1097,132],[1052,135],[978,204],[914,239],[757,289]]);
  poly('#d1c9df',[[746,261],[854,182],[701,92],[802,110],[938,173],[919,204]]);
  poly('#fff5df',[[826,203],[721,146],[633,69],[594,13],[696,71],[767,83],[901,164]]);
  poly('#eaa25b',[[1076,123],[1138,134],[1084,134]]);
  g.fillStyle='#33304a';g.beginPath();g.arc(1072,126,3,0,Math.PI*2);g.fill();
  label('柳江春色',82,185,86,'#fff1d2');label('LIUJIANG  ·  LIUZHOU',88,232,25,'#fff0db');
  // 同一张图集的下方是实体店招与室内橱窗展台（含高辨识度金色「五星商业大厦」牌匾）。
  g.fillStyle='#30313c';g.fillRect(0,460,460,132);
  label('三月兽',54,557,78,'#f6f1df');
  // 暖米石材门楼底 + 立体金色「五星商业大厦」高辨识度招牌区（x: 472..1496, y: 462..588）
  const signGrad = g.createLinearGradient(472, 462, 472, 588);
  signGrad.addColorStop(0, '#c7b8a3');
  signGrad.addColorStop(0.5, '#b6a58e');
  signGrad.addColorStop(1, '#9f8f79');
  g.fillStyle = signGrad;
  g.fillRect(472, 462, 1024, 126);
  g.strokeStyle = '#d9cbb6';
  g.lineWidth = 4;
  g.strokeRect(478, 468, 1012, 114);
  g.textAlign = 'center';
  g.font = 'bold 84px "Songti SC","STSong","PingFang SC",serif';
  // 深棕浮雕投影增强太阳下及夜色中的金色字样可读性
  g.fillStyle = '#473316';
  g.fillText('五 星 商 业 大 厦', 988, 558);
  g.fillStyle = '#f6d268';
  g.fillText('五 星 商 业 大 厦', 984, 554);
  g.strokeStyle = '#fff0b2';
  g.lineWidth = 1.6;
  g.strokeText('五 星 商 业 大 厦', 984, 554);
  g.textAlign = 'left';
  g.fillStyle='#ba9b76';g.fillRect(0,592,1536,176);
  for(let i=0;i<12;i++){
    const x=i*128;g.fillStyle=['#ba9385','#a5ada3','#ddc3a4'][i%3];g.fillRect(x,600,126,145);
    g.fillStyle='#f3dcba';g.fillRect(x+10,610,107,4);
    g.fillStyle='#5a5058';g.fillRect(x+13,636,98,3);
    for(let j=0;j<4;j++){const k=x+18+j*23;
      poly(['#faf1db','#827580','#c58878','#777e81'][(i+j)%4],[[k,644],[k+4,640],[k+11,640],[k+16,644],[k+20,654],[k+16,657],[k+14,652],[k+15,677],[k+1,677],[k+2,652],[k-1,657],[k-4,654]]);}
    g.fillStyle='#886c61';g.fillRect(x+18,702,92,16);
    g.fillStyle='#ebcaaa';g.fillRect(x+14,696,100,6);
  }
  // 右侧图集单独留给转角潮玩店。深色门洞交替露出展台、彩盒和手办。
  for (let bay = 0; bay < 3; bay++) {
    const x = 960 + bay * 192;
    const glow = g.createLinearGradient(0,598,0,756);
    glow.addColorStop(0,'#37394c');
    glow.addColorStop(.55,['#976876','#658687','#897b9a'][bay]);
    glow.addColorStop(1,'#393848');
    g.fillStyle = glow; g.fillRect(x,595,192,173);
    g.fillStyle = '#ecceae'; g.fillRect(x+7,609,178,3);
    for (const shelf of [660,712]) {
      g.fillStyle = '#383a49'; g.fillRect(x+8,shelf,174,5);
      for (let item=0; item<6; item++) {
        const left = x+13+item*28;
        const tint = ['#e7ba8e','#aacfc6','#ce8099','#b2b0db'][(item+bay)%4];
        if ((item+bay)%3 === 0) {
          g.fillStyle = tint; g.fillRect(left,shelf-31,20,30);
          g.fillStyle = '#535267'; g.fillRect(left+3,shelf-26,14,13);
          g.fillStyle = '#fff0d5'; g.fillRect(left+4,shelf-8,11,2);
        } else {
          g.fillStyle = tint;
          g.beginPath(); g.arc(left+10,shelf-18,8,0,Math.PI*2); g.fill();
          g.fillRect(left+4,shelf-12,12,11);
          g.fillStyle = '#514351'; g.fillRect(left+6,shelf-19,2,2); g.fillRect(left+12,shelf-19,2,2);
        }
      }
    }
    poly('rgba(205,234,243,.13)',[[x+14,604],[x+55,604],[x+8,736],[x+3,736]]);
    g.fillStyle = '#3e4048'; g.fillRect(x+92,597,4,168);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = 4;
  return optimizeStaticCanvasTexture(texture, { keepCanvas: false, anisotropy: 4 });
}

export function createWuxingDepartmentStore(mapCtx, materials) {
  const group = new THREE.Group();
  group.name = 'WuxingDepartmentStoreCorner';
  const y = sampleCbdGroundY(-392,174,mapCtx);
  const parts = new Map();
  const part = key => {
    if (!parts.has(key)) parts.set(key,createCollector());
    return parts.get(key);
  };
  const solid = (mat,inset,lo,hi) => part(mat).pushExtrudedPolygon(outline(inset),y+lo,y+hi);
  const wall = (mat,s1,s2,lo,hi,inset,thick=.12) =>
    pushSolidWall(part(mat),frontage(s1,inset),frontage(s2,inset),y+lo,y+hi,thick);
  // 地块西南角低于东北角。以地块最低点定基础，避免建筑后巷能看见悬空底面。
  const footing = Math.min(...outline(1.3).map(([x,z]) => sampleCbdGroundY(x,z,mapCtx))) - y - 1.3;
  solid('fqStoneDark',1.3,Math.min(-1.3,footing),4.65);
  solid('cbdBubugaoSilver',0,4.65,5.05);
  solid('cbdBubugaoCream',.35,5.05,23.9);
  solid('cbdBubugaoSilver',0,23.9,24.35);

  const atlas = makeStreetAtlas();
  const panels = { pos: [], uv: [] };
  function panel(start,end,lo,hi,inset,region) {
    const count = Math.ceil((end-start)/.85);
    for(let j=0;j<count;j++){
      const a=j/count,b=(j+1)/count;
      const p=frontage(start+(end-start)*a,inset), q=frontage(start+(end-start)*b,inset);
      const u0=(region[0]+a*region[2])/1536,u1=(region[0]+b*region[2])/1536;
      const vb=1-(region[1]+region[3])/768, vt=1-region[1]/768;
      panels.pos.push(p[0],y+lo,p[1],q[0],y+lo,q[1],q[0],y+hi,q[1],p[0],y+lo,p[1],q[0],y+hi,q[1],p[0],y+hi,p[1]);
      panels.uv.push(u0,vb,u1,vb,u1,vt,u0,vb,u1,vt,u0,vt);
    }
  }
  // 底层退入雨棚，柱列、橱窗与店招各有实际进深。
  for(let s=-76;s<56;s+=5.4){
    const bay = Math.round((s+76)/5.4);
    const isCornerShop = s > -12 && s < 17;
    const windowRegion = isCornerShop
      ? [961+(bay%3)*192,596,190,168]
      : [(bay%4)*235,595,233,168];
    if (bay % 5 === 0) {
      wall('fqMetalDark',s,s+5.1,.1,3.6,1.15,.1);
      for (const side of [0,2.65]) {
        panel(s+side,s+side+2.4,.2,3.26,1.02,windowRegion);
        wall('fqMetalDark',s+side+.08,s+side+.17,.1,3.45,.9,.14);
      }
    } else {
      panel(s,s+5.1,.35,3.3,.96,windowRegion);
    }
    wall('fqMetalDark',s,s+.13,.25,3.65,.77,.2);
    if(Math.round((s+76)/5.4)%2===0) wall('cbdStarPedestal',s,s+.54,.1,4.67,.19,.6);
  }
  panel(-6,1.6,3.42,4.45,.53,[12,464,424,116]);
  panel(2.2,10,3.42,4.45,.53,[12,464,424,116]);
  // 连续的多层玻璃带与银色包边。临中山中路的大拱窗单独留空。
  for(let s=-77;s<58;s+=2.25){
    const end=Math.min(s+2.19,59);
    for(const [lo,hi] of [[13.05,17.2],[17.5,22.9]]) {
      if(s>23 && s<38) continue;
      wall('mallTealGlass',s,end,lo,hi,.13,.16);
    }
    if (s < -9 || (s > 18 && (s < 24 || s > 38))) {
      wall('mallTealGlass',s,end,7.05,11.15,.14,.16);
      wall('fqMetalDark',s,end,8.35,8.47,-.01,.15);
    }
    if(s%9 < -7) wall('cbdBubugaoSilver',s,s+.17,5.3,23.65,-.04,.23);
  }
  // 北立面暖石门楼框 + 金边大拱窗 + 高辨识度金色「五星商业大厦」牌匾（严格对照 雕塑与五星商厦.jpg）
  // 门楼外凸米色花岗岩框架（拱门两侧石壁柱 + 顶部挑檐与胶囊形高窗）
  wall('cbdBubugaoStone', 23.0, 25.0, 5.05, 19.35, -0.45, 0.56);
  wall('cbdBubugaoStone', 37.8, 39.8, 5.05, 19.35, -0.45, 0.56);
  wall('cbdBubugaoStone', 23.0, 39.8, 12.6, 19.35, -0.45, 0.52);
  wall('cbdBubugaoSilver', 22.6, 40.2, 19.35, 19.85, -0.58, 0.72);
  wall('cbdBubugaoSilver', 22.8, 40.0, 12.2, 12.65, -0.52, 0.62);
  // 牌匾上方标志性横向暗色椭圆/胶囊采光窗
  wall('fqMetalDark', 27.0, 35.8, 16.55, 18.05, -0.70, 0.16);
  wall('mallTealGlass', 27.3, 35.5, 16.72, 17.88, -0.76, 0.10);
  // 屋顶居中半圆弧白墙冠顶与五瓣红星徽标
  wall('cbdBubugaoCream', 26.8, 36.0, 23.9, 26.8, -0.25, 0.45);
  wall('cbdBubugaoSilver', 26.4, 36.4, 26.8, 27.25, -0.32, 0.54);
  wall('cbdSignGold', 30.2, 32.6, 24.75, 26.25, -0.52, 0.18);
  wall('cbdSignRed', 30.8, 32.0, 25.08, 25.92, -0.60, 0.16);

  const arch=part('cbdSignGold');
  for(let i=0;i<30;i++){
    const a=Math.PI*i/30,b=Math.PI*(i+1)/30;
    const pos=(t,r)=>{const p=frontage(31.4+r*Math.cos(t),-.19);return [p[0],y+10+r*Math.sin(t),p[1]];};
    arch.pushQuad(pos(a,6.5),pos(b,6.5),pos(b,6.98),pos(a,6.98),[-.19,0,-.98]);
    const p=frontage(31.4,-.14);part('mallTealGlass').pushTri([p[0],y+10,p[1]],pos(a,6.44),pos(b,6.44),[-.19,0,-.98]);
  }
  wall('mallTealGlass',25,37.8,5.3,10,-.16);
  for (const offset of [-6.5, -4.7, -2.35, 0, 2.35, 4.7, 6.5]) {
    const top = 10 + Math.sqrt(Math.max(0, 6.5 ** 2 - offset ** 2));
    const s = 31.4 + offset;
    wall(Math.abs(offset)===6.5?'cbdSignGold':'fqMetalDark',s-.07,s+.07,5.15,top,-.36,.15);
  }
  for (const level of [7.3,10,12.7,15]) {
    const span = Math.sqrt(6.45 ** 2 - Math.max(level - 10, 0) ** 2);
    wall('fqMetalDark',31.4-span,31.4+span,level,level+.11,-.34,.15);
  }
  // 门楼正中金色大字牌匾「五星商业大厦」（拱窗正上方 y=13.2..15.8m，红星城雕正后方醒目可读）+ 底层入口副匾
  panel(24.2, 38.6, 13.25, 15.85, -0.78, [474, 464, 1020, 122]);
  panel(24.0, 39.0, 3.55, 4.65, 0.45, [474, 464, 1020, 122]);
  // 东北转角大屏：实景规格 25.6 × 7.84 米，屏底离地 4.8 米。
  for(let s=-8;s<17.6;s+=.8) wall('fqMetalDark',s,Math.min(s+.8,17.6),4.68,12.78,-.29,.22);
  panel(-8,17.6,4.8,12.64,-.47,[1,1,1534,457]);

  const tealGlass = new THREE.MeshStandardMaterial({
    color: 0x2a8f92, roughness: .30, metalness: .18, emissive: 0x0e3f44, emissiveIntensity: .24,
  });
  let curtainWall;
  for(const [key,col] of parts){
    const mesh=new THREE.Mesh(col.toGeometry(),key==='mallTealGlass' ? tealGlass : materials.get(key));
    if (key==='mallTealGlass') curtainWall=mesh;
    mesh.name='WuxingMallFacade_'+key;mesh.receiveShadow=true;mesh.castShadow=true;
    mesh.userData.obstacle=true;mesh.userData.walkable=false;group.add(mesh);
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(panels.pos,3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(panels.uv,2));
  geometry.computeVertexNormals();
  const mat = streetMaterial(materials, {
    color: atlas ? 0xffffff : 0xd8c39e, map: atlas, day: .37, fill: 1.24, cycle: 'late', tint: 0xfff8ee,
  });
  const display=new THREE.Mesh(geometry,mat);
  display.name='WuxingMallDisplayAndWindows';display.userData.obstacle=false;display.userData.walkable=false;group.add(display);
  function syncMode(mode) {
    display.visible = mode !== 'clay';
    curtainWall.material = mode === 'clay' ? materials.get('cbdBubugaoSilver') : tealGlass;
  }
  materials.onModeChange(syncMode);syncMode(materials.mode);
  return group;
}
