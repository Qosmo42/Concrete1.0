import * as THREE from 'three';
import { streetMaterial } from '../../urban/StreetLight.js';
import { createCollector, sampleCbdGroundY } from './CbdKit.js';
import { shopWindows } from '../../urban/ShopWindows.js';

// 距离从中山东路路口起算。各折点使用角平分线，同一节点两侧的板边严格共点。
export function foodArcadeRoute(geometryData, mapCtx) {
  const road = geometryData.roads.find(r => r.name === '五星街' && r.kind === 'footway');
  if (!road) return null;
  const path = road.path.slice();
  if (path[0][1] < path.at(-1)[1]) path.reverse();
  const start = 27.6;
  const entry = path[0], bend = path[1];
  const fraction = start / Math.hypot(bend[0]-entry[0], bend[1]-entry[1]);
  path.splice(1,0,entry.map((v,i)=>v+(bend[i]-v)*fraction));
  const ground = (x, z) => sampleCbdGroundY(x, z, mapCtx);
  const startY = ground(...path[0]) + .14;
  const ends = [0], normals = [];
  for (let i = 1; i < path.length; i++) {
    const dx = path[i][0] - path[i-1][0], dz = path[i][1] - path[i-1][1];
    const length = Math.hypot(dx, dz);
    normals.push([-dz / length, dx / length]);
    ends.push(ends[i-1] + length);
  }
  const corners = path.map((_, i) => {
    const a = normals[Math.max(0, i-1)], b = normals[Math.min(i, normals.length-1)];
    const k = 1 + a[0]*b[0] + a[1]*b[1];
    return [(a[0]+b[0])/k, (a[1]+b[1])/k];
  });
  const end = ends.at(-1) - 5;
  const breaks = [start, ...ends.filter(d => d > start + .001 && d < end), end];
  function at(d, offset, height = 0) {
    let i = 0;
    while (i < ends.length-2 && ends[i+1] < d) i++;
    const t = (d-ends[i])/(ends[i+1]-ends[i]);
    const coordinate = j => (path[i][j]+corners[i][j]*offset)*(1-t)
      + (path[i+1][j]+corners[i+1][j]*offset)*t;
    const x = coordinate(0), z = coordinate(1);
    // 扶梯顶站水平接头。离开入口后跟随巷内地势缓降。
    const ramp = THREE.MathUtils.clamp((d-start)/14, 0, 1);
    const cx = path[i][0]*(1-t)+path[i+1][0]*t, cz = path[i][1]*(1-t)+path[i+1][1]*t;
    return [x, startY + ramp*(ground(cx,cz)+.14-startY) + height, z];
  }
  return { start, end, breaks, at };
}


export function addFoodArcades(group, part, materials, geometryData, mapCtx) {
  const route = foodArcadeRoute(geometryData, mapCtx);
  if (!route) return;
  const { at, breaks, start, end } = route;
  const pos=[], uv=[];
  const roofCollector = createCollector();
  function pushOrientedUpQuad(col, a, b, c, d) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const ny = uz * vx - ux * vz;
    if (ny >= 0) {
      col.pushQuad(a, b, c, d, [0, 1, 0]);
    } else {
      col.pushQuad(a, d, c, b, [0, 1, 0]);
    }
  }
  function roofSolid(s, t, u, v, lo, hi) {
    const vertices = [at(s,u,lo),at(t,u,lo),at(t,v,lo),at(s,v,lo),
      at(s,u,hi),at(t,u,hi),at(t,v,hi),at(s,v,hi)];
    const mid = vertices.reduce((a,p)=>a.map((vv,i)=>vv+p[i]/8),[0,0,0]);
    for(const ids of [[0,1,2,3],[4,5,6,7],[0,1,5,4],[1,2,6,5],[2,3,7,6],[3,0,4,7]]) {
      const points = ids.map(i=>vertices[i]);
      const outward = points.reduce((a,p)=>a.map((vv,i)=>vv+p[i]/4),mid.map(vv=>-vv));
      roofCollector.pushQuad(...points, outward);
    }
  }
  function panel(a,b,c,d,index,flip) {
    const ox=(index%2)*512, oy=Math.floor(index/2)*256;
    for(const [p,u,v] of [[a,0,0],[b,1,0],[c,1,1],[a,0,0],[c,1,1],[d,0,1]]) {
      pos.push(...p);
      uv.push((ox+1+(flip?1-u:u)*510)/1024,1-(oy+1+(1-v)*254)/1024);
    }
  }
  function solid(key,s,t,u,v,lo,hi) {
    const vertices = [at(s,u,lo),at(t,u,lo),at(t,v,lo),at(s,v,lo),
      at(s,u,hi),at(t,u,hi),at(t,v,hi),at(s,v,hi)];
    const col=part(key);
    const mid=vertices.reduce((a,p)=>a.map((v,i)=>v+p[i]/8),[0,0,0]);
    for(const ids of [[0,1,2,3],[4,5,6,7],[0,1,5,4],[1,2,6,5],[2,3,7,6],[3,0,4,7]]) {
      const points=ids.map(i=>vertices[i]);
      const outward=points.reduce((a,p)=>a.map((v,i)=>v+p[i]/4),mid.map(v=>-v));
      col.pushQuad(...points,outward);
    }
  }
  let bay=0;
  for(let j=1;j<breaks.length;j++) {
    const a=breaks[j-1], b=breaks[j];
    const bays=Math.max(1,Math.round((b-a)/5.2));
    for(let k=0;k<bays;k++,bay++) {
      const s=a+(b-a)*k/bays, t=a+(b-a)*(k+1)/bays;
      for(const side of [-1,1]) {
        const slab=(key,u,v,lo,hi)=>solid(key,s,t,side*u,side*v,lo,hi);
        // 厚楼板、屋面及铺面后墙随弯道连成整体，游廊内净宽约 3 米；
        // 外墙主面内收至 u = 8.46..8.63m，外立面壁柱/窗框/腰线严格控制在 u <= 8.75m，
        // 既 100% 避让外侧 9.0m 周边楼体（0 穿模），又彻底消灭光板外背墙！
        slab('landing',4.96,8.50,3.70,4.05);
        slab('stoneLight',4.91,5.04,3.70,3.89);
        slab('plaster',8.46,8.63,-1.5,8.06);
        slab('stoneLight',7.45,8.74,7.72,8.06);
        slab('frame',7.42,7.51,7.74,7.85);
        // 面向外部广场的弯道背墙岭南骑楼外立面节奏（严格 <= 8.75m，告别光板白墙！）
        {
          // 1) 深石基脚勒脚 + 一二层腰线 + 檐口压顶带
          slab('landing', 8.61, 8.74, -0.60, 0.72);
          slab('stoneLight', 8.61, 8.75, 3.64, 3.94);
          slab('stoneLight', 8.61, 8.75, 7.56, 7.82);
          // 2) 逐跨竖向岭南石壁柱
          solid('stoneLight', s, s + 0.36, side * 8.60, side * 8.75, -0.45, 7.98);
          // 3) 底层临广场展示橱窗 + 暖红/木色商业店招饰带
          const sWin0 = s + 0.58;
          const sWin1 = t - 0.32;
          if (sWin1 - sWin0 > 1.2) {
            solid('arcadeGlass', sWin0, sWin1, side * 8.62, side * 8.70, 0.78, 3.04);
            if (side < 0 && s < 113) {
              panel(at(sWin0, -8.71, .78), at(sWin1, -8.71, .78),
                at(sWin1, -8.71, 3.58), at(sWin0, -8.71, 3.58), (bay * 5 + 3) % 8, true);
            }
            // 橱窗金属竖框分格
            const sMid = (sWin0 + sWin1) * 0.5;
            solid('frame', sWin0, sWin0 + 0.08, side * 8.64, side * 8.74, 0.78, 3.06);
            solid('frame', sMid - 0.04, sMid + 0.04, side * 8.64, side * 8.74, 0.78, 3.06);
            solid('frame', sWin1 - 0.08, sWin1, side * 8.64, side * 8.74, 0.78, 3.06);
            solid('frame', sWin0, sWin1, side * 8.64, side * 8.74, 2.98, 3.08);
            // 底层门楣店招条（暖红/暖木交替呼应岭南商街）
            if (side > 0 || s >= 113) solid((bay + (side > 0 ? 1 : 0)) % 2 === 0 ? 'wuxingSign' : 'timber', sWin0 - 0.06, sWin1 + 0.06, side * 8.62, side * 8.74, 3.12, 3.60);
          }
          // 4) 二楼对称双窗格 + 窗台石线 + 遮雨挑檐（每跨两扇精致窗）
          const baySpan = t - s;
          for (const frac of [0.28, 0.72]) {
            const wc = s + baySpan * frac;
            const wh = Math.min(0.82, baySpan * 0.17);
            solid('window', wc - wh, wc + wh, side * 8.62, side * 8.70, 4.58, 6.72);
            // 十字窗棂
            solid('frame', wc - 0.04, wc + 0.04, side * 8.65, side * 8.74, 4.58, 6.72);
            solid('frame', wc - wh, wc + wh, side * 8.65, side * 8.74, 5.58, 5.66);
            // 石质窗台与上沿窗楣
            solid('stoneLight', wc - wh - 0.10, wc + wh + 0.10, side * 8.62, side * 8.75, 4.44, 4.58);
            solid('stoneLight', wc - wh - 0.10, wc + wh + 0.10, side * 8.62, side * 8.75, 6.72, 6.88);
          }
        }
        // 温暖岭南陶红瓦屋坡檐（独立 ybFactoryRed 陶红材质 + 显式朝上 +Y 绕序，日照下呈现暖陶红瓦顶！）
        {
          const eaveU = side * 5.05;
          const ridgeU = side * 8.68;
          const p0 = at(s, eaveU, 7.88);
          const p1 = at(t, eaveU, 7.88);
          const p2 = at(t, ridgeU, 9.10);
          const p3 = at(s, ridgeU, 9.10);
          // 严格确保瓦坡顶面法线朝上 +Y（杜绝因绕序反置导致日照发暗发灰！）
          pushOrientedUpQuad(roofCollector, p0, p1, p2, p3);
          // 底面檐底板（朝下防仰视透空）
          const b0 = at(s, eaveU, 7.80), b1 = at(t, eaveU, 7.80), b2 = at(t, ridgeU, 9.00), b3 = at(s, ridgeU, 9.00);
          const ux = b1[0] - b0[0], uz = b1[2] - b0[2];
          const vx = b2[0] - b0[0], vz = b2[2] - b0[2];
          if (uz * vx - ux * vz >= 0) roofCollector.pushQuad(b0, b3, b2, b1, [0, -1, 0]);
          else roofCollector.pushQuad(b0, b1, b2, b3, [0, -1, 0]);
          // 内檐口陶红封檐板与外脊白色岭南压顶脊瓦（均严格 <= 8.75m）
          roofSolid(s, t, side * 4.98, side * 5.16, 7.66, 7.94);
          slab('stoneLight', 8.54, 8.75, 8.04, 9.18);
          // 外脊下陶红装饰封檐条（从外侧广场仰望也能清晰看到温暖陶红瓦檐！）
          roofSolid(s, t, side * 8.60, side * 8.75, 8.88, 9.16);
          // 每开间一道瓦垄分格肋条增强屋面立体层次
          const midD = (s + t) * 0.5;
          roofCollector.pushTube(at(midD, eaveU, 7.94), at(midD, ridgeU, 9.14), 0.055, 4);
          // 起止端头山墙三角封口（彻底封死弯道首尾露馅断面）
          if (Math.abs(s - start) < 0.01) {
            const g0 = at(s, eaveU, 7.88), g1 = at(s, ridgeU, 9.10), g2 = at(s, ridgeU, 7.88);
            part('plaster').pushTri(g0, g1, g2);
            part('plaster').pushTri(g2, g1, g0);
          }
          if (Math.abs(t - end) < 0.01) {
            const g0 = at(t, eaveU, 7.88), g1 = at(t, ridgeU, 9.10), g2 = at(t, ridgeU, 7.88);
            part('plaster').pushTri(g0, g1, g2);
            part('plaster').pushTri(g2, g1, g0);
          }
        }
        slab('railGuard',4.99,5.09,4.05,4.32);
        for(const height of [4.51,4.75,5.04]) slab('railGuard',5.02,5.07,height,height+.045);
        for(const d of [s,(s+t)/2]) {
          solid('railGuard',d,d+.07,side*5.0,side*5.10,4.23,5.08);
        }
        solid('plaster',s,s+.41,side*5.14,side*5.60,-.42,3.72);
        solid('archShade',s-.01,s+.42,side*5.13,side*5.61,-.24,.44);
        // 二楼檐下暖光灯笼/招牌柔光珠（纯 emissive，0 动态灯）
        if (bay % 2 === 0) {
          const lPos = at((s + t) * 0.5, side * 5.28, 7.52);
          part('warmGlow').pushCylinder(lPos[0], lPos[1] - 0.14, lPos[2], 0.12, 0.12, 0.28, 6);
          part('wuxingSign').pushCylinder(lPos[0], lPos[1] - 0.16, lPos[2], 0.145, 0.145, 0.18, 6);
        }
        // 有厚度的门套、罩棚和玻璃后退，牌面位于檐下。
        for(const [level,base] of [0,4.05].entries()) {
          const shop=(bay*3+(side>0?3:0)+level*5)%8;
          const face=side*8.41;
          panel(at(s+.16,face,base+.05),at(t-.13,face,base+.05),
            at(t-.13,face,base+3.52),at(s+.16,face,base+3.52),shop,side>0);
          solid('stoneLight',s,s+.14,side*8.13,side*8.47,base-.03,base+3.68);
          slab('frame',8.02,8.48,base+3.52,base+3.64);
        }
        const middle=(s+t)/2, pattern=bay+(side>0?2:0);
        if (pattern%3===0) {
          // 凸出的灯箱两面可见，沿巷行走时也能辨认店面。
          solid('frame',middle-.1,middle+.1,side*7.38,side*8.43,3.02,3.10);
          solid('stoneLight',middle-.13,middle+.13,side*7.34,side*8.1,2.35,3.08);
          for(const face of [middle-.14,middle+.14]) {
            const signs=part(pattern%2?'timber':'wuxingSign');
            for(const width of [7.51,7.74,7.93]){
              const x=side*width;
              const A=at(face,x,2.52),B=at(face,x+side*.08,2.52);
              const C=at(face,x+side*.08,2.88),D=at(face,x,2.88);
              signs.pushQuad(A,B,C,D);signs.pushQuad(D,C,B,A);
            }
          }
        }
        if (pattern%4===1) {
          // 一楼檐下餐桌和方凳。落地标高取家具所在的地面。
          const furniture=(key,d,u,w,l,h,y)=>{
            const [x,,z]=at(d,side*u);
            const next=at(d+.3,side*u);
            part(key).pushBox(x,sampleCbdGroundY(x,z,mapCtx)+.13+y+h/2,z,w,h,l,Math.atan2(next[0]-x,next[2]-z));
          };
          furniture('timber',middle,6.83,.84,1.06,.09,.76);
          furniture('frame',middle,6.83,.17,.65,.76,0);
          for(const shift of [-.84,.84]){
            furniture('archShade',middle+shift,6.83,.39,.37,.08,.40);
            furniture('timber',middle+shift,6.83,.26,.25,.40,0);
          }
        }
        if (Math.abs(t-end)<.001) {
          // 西口（-425.7, 15.6）收口栏杆、厚实端头门柱与二层檐口封边
          solid('railGuard',end-.08,end,side*4.97,side*8.45,4.05,4.33);
          solid('railGuard',end-.08,end,side*4.97,side*8.45,4.99,5.07);
          for(const offset of [5.04,6.65,8.37])
            solid('railGuard',end-.08,end,side*offset,side*(offset+.08),4.28,5.04);
          solid('plaster',end-.46,end+.04,side*5.02,side*5.68,-.45,7.88);
          solid('stoneLight',end-.52,end+.10,side*4.96,side*8.75,7.66,8.02);
          roofSolid(end-.52,end+.16,side*4.96,side*8.75,7.96,8.24);
        }
      }
    }
  }
  // 西口（-425.7, 15.6）精致过街门楼拱梁与暖光灯笼，收束弯道美食街端头并呼应解放南路
  {
    const archY = u => 6.45 + 0.85 * (1 - (u / 5.2) ** 2);
    for (let i = 0; i < 10; i++) {
      const u0 = -5.2 + (10.4 * i) / 10;
      const u1 = -5.2 + (10.4 * (i + 1)) / 10;
      part('frame').pushTube(at(end - 0.18, u0, archY(u0)), at(end - 0.18, u1, archY(u1)), 0.065, 5);
      part('frame').pushTube(at(end - 0.18, u0, archY(u0) + 0.48), at(end - 0.18, u1, archY(u1) + 0.48), 0.065, 5);
      part('wuxingSign').pushTube(at(end - 0.18, u0, archY(u0) + 0.24), at(end - 0.18, u1, archY(u1) + 0.24), 0.11, 5);
      if (i % 2 === 1) {
        const um = (u0 + u1) * 0.5;
        const ym = archY(um);
        const lp = at(end - 0.18, um, ym - 0.36);
        part('warmGlow').pushCylinder(lp[0], lp[1] - 0.16, lp[2], 0.15, 0.15, 0.32, 6);
        part('wuxingStar').pushCylinder(lp[0], lp[1] + 0.72, lp[2], 0.18, 0.04, 0.28, 5);
      }
    }
  }
  // 实拍可见露天段跨巷彩灯与挂饰（纯 emissive 暖光球 + 几何色块，0 动态灯）。
  for(let d=45;d<end-12;d+=13.5) {
    const height = u => 8.21 - .69*(1-(u/7.8)**2);
    for(let j=0;j<6;j++) {
      const u=-7.8+2.6*j, v=u+2.6;
      const eyelet=at(d,u,height(u)), next=at(d,v,height(v));
      part('frame').pushTube(eyelet,next,.016,3);
      const m=(u+v)/2, y=(height(u)+height(v))/2;
      const drop=.20+.16*((j+Math.round(d))%3);
      const tip=at(d,m,y-drop);
      part('frame').pushTube(at(d,m,y),tip,.012,3);
      const l=at(d,m-.11,y-drop-.15), r=at(d,m+.11,y-drop-.15), b=at(d,m,y-drop-.34);
      const ornament=part(j%3?'wuxingStar':'wuxingSign');
      ornament.pushQuad(tip,r,b,l);ornament.pushQuad(l,b,r,tip);
      // 跨巷暖光小彩灯珠
      part('warmGlow').pushCylinder(tip[0], tip[1] - 0.22, tip[2], 0.09, 0.09, 0.16, 5);
    }
  }
  if (!roofCollector.isEmpty()) {
    const roofMesh = new THREE.Mesh(roofCollector.toGeometry(), materials.get('ybFactoryRed'));
    roofMesh.name = 'WuxingArcadeTerracottaRoof';
    roofMesh.userData.walkable = false;
    roofMesh.userData.obstacle = false;
    roofMesh.castShadow = true;
    roofMesh.receiveShadow = true;
    group.add(roofMesh);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geo.computeVertexNormals();
  const map=shopWindows();
  const shopMesh = new THREE.Mesh(geo, streetMaterial(materials, {
    color: map ? 0xffffff : 0xb39a7d, map, side: THREE.DoubleSide,
    day: .48, fill: 1.42, cycle: 'arcades', tint: 0xfff2e3,
  }));
  shopMesh.name='WuxingArcadeShops'; shopMesh.userData.walkable=false;
  shopMesh.castShadow=false; shopMesh.receiveShadow=true; group.add(shopMesh);
  const sync=mode=>{shopMesh.visible=mode!=='clay'};
  materials.onModeChange(sync); sync(materials.mode);
}
