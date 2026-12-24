// Surveyed carriageway endpoints. Each section records x, centre z and half-width.
// Both approaches and the covered crossing share this profile for mesh and collision.
const stations = [
  [2117.1,-1058.0,13.7], [2166,-1060,13.2], [2342.25,-1076,10.4],
  [2464.35,-1085.45,9.8], [2642.2,-1101.2,10.9], [2704.8,-1108.65,12.8],
];
const westPortal=stations[2][0], eastPortal=stations[3][0];
function profile(x) {
  for(let i=1;i<stations.length;i++) {
    const [a,z0,w0]=stations[i-1],[b,z1,w1]=stations[i];
    if(x<=b || i===stations.length-1) {
      const t=Math.max(0,Math.min(1,(x-a)/(b-a)));
      return [z0+t*(z1-z0),w0+t*(w1-w0)];
    }
  }
}
function roadElevation(x,z,ctx) {
  const t=Math.max(0,Math.min(1,(x-stations[0][0])/(westPortal-stations[0][0]),
    (stations.at(-1)[0]-x)/(stations.at(-1)[0]-eastPortal)));
  return ctx.sampleHeight(x,z)+.18-6.7*t*t*(3-2*t);
}
export function sampleWenchangUnderpass(x,z,ctx,refY) {
  if(x<stations[0][0] || x>stations.at(-1)[0] || z< -1125 || z> -1040) return null;
  const [axis,width]=profile(x);
  if(Math.abs(z-axis)>width-.26) return null;
  const terrainY=ctx.sampleHeight(x,z);
  const covered=x>=westPortal && x<=eastPortal;
  if(covered && (!Number.isFinite(refY) || refY>terrainY-2.6)) return null;
  return {
    y:roadElevation(x,z,ctx),
    terrainY,
    ceilingY:covered?terrainY-.55:null,
    surfaceType:'road',
    hitMeshName:'WenchangUnderpass',
    inWaterBlocked:false,
    forceOverride:true,
    isTunnel:true,
    isCoveredTunnel:covered,
  };
}
export function isWenchangApproach(r) {
  if(r.name!=='文昌路' || r.kind!=='primary') return false;
  return r.path.some(([x,z]) => (Math.abs(x-westPortal)<1 || Math.abs(x-eastPortal)<1)
    && Math.abs(z-profile(x)[0])<6);
}

// Cut only the two uncovered ramps out of the original triangulated terrain.
// Difference against successive convex quads preserves triangles outside the kerbs
// even when the terrain tile is far coarser than a lane.
const cuts=stations.slice(1).flatMap(([b,z1,w1],i)=>{
  if(i===2) return [];
  const [a,z0,w0]=stations[i];
  return [{a,b,lo:Math.min(z0-w0,z1-w1),hi:Math.max(z0+w0,z1+w1),
    ring:[[a,z0-w0],[b,z1-w1],[b,z1+w1],[a,z0+w0]]}];
});
// Reserve just the open cuts. The centre of the junction stays available at street level.
export const WENCHANG_RAMP_ZONES = cuts.map((cut,i)=>({
  id:'wenchang-ramp-'+i,minX:cut.a,maxX:cut.b,minZ:cut.lo-1,maxZ:cut.hi+1,
  polygon:cut.ring.map(([x,z],k)=>[x,z+(k<2?-1:1)]),
}));
function half(poly,dist,side) {
  const out=[];
  let a=poly.at(-1),da=dist(a)*side;
  for(const b of poly) {
    const db=dist(b)*side;
    if((da>0)!==(db>0)) {
      const t=da/(da-db);
      out.push([a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t]);
    }
    if(db>0) out.push(b);
    a=b;da=db;
  }
  return out;
}
export function emitOutsideWenchangRamps(ax,az,bx,bz,cx,cz,emit) {
  const minX=Math.min(ax,bx,cx),maxX=Math.max(ax,bx,cx),minZ=Math.min(az,bz,cz),maxZ=Math.max(az,bz,cz);
  if(maxX<2117 || minX>2705 || maxZ< -1125 || minZ> -1040) {emit(ax,az,bx,bz,cx,cz);return;}
  let pieces=[[[ax,az],[bx,bz],[cx,cz]]];
  for(const cut of cuts) {
    if(maxX<=cut.a || minX>=cut.b || maxZ<=cut.lo || minZ>=cut.hi) continue;
    const next=[];
    for(let poly of pieces) {
      for(let i=0;i<4 && poly.length>=3;i++) {
        const a=cut.ring[i],b=cut.ring[(i+1)%4];
        const dist=p=>(b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0]);
        const outside=half(poly,dist,-1);
        if(outside.length>=3) next.push(outside);
        poly=half(poly,dist,1);
      }
    }
    pieces=next;
  }
  for(const poly of pieces) for(let i=1;i+1<poly.length;i++) emit(...poly[0],...poly[i],...poly[i+1]);
}

export function buildWenchangUnderpass(site,ctx) {
  const road=site.part('roadAsphalt','floor'), wall=site.part('fqStoneDark','wall');
  const cap=site.part('cbdPlazaLight','floor'),capWall=site.part('cbdPlazaLight','wall');
  const paint=site.part('roadMarkingWhite','detail'),paintWall=site.part('roadMarkingWhite','wall');
  const greenWall=site.part('ybForestMid','wall'),warnWall=site.part('ybLanternRed','wall');
  const top=[0,1,0];
  function p(x,u,level='road',lift=0) {
    const [axis]=profile(x),z=axis+u;
    return [x,(level==='road'?roadElevation(x,z,ctx):ctx.sampleHeight(x,z))+lift,z];
  }
  const xs=[stations[0][0]];
  for(let i=1;i<stations.length;i++) {
    const a=stations[i-1][0],b=stations[i][0],n=Math.ceil((b-a)/5);
    for(let k=1;k<=n;k++) xs.push(a+(b-a)*k/n);
  }
  for(let i=1;i<xs.length;i++) {
    const a=xs[i-1],b=xs[i],wa=profile(a)[1],wb=profile(b)[1];
    const covered=(a+b)/2>westPortal && (a+b)/2<eastPortal;
    road.pushQuad(p(a,-wa),p(b,-wb),p(b,wb),p(a,wa),top);
    if(covered) cap.pushQuad(p(a,-wa,'ground',-.55),p(b,-wb,'ground',-.55),
      p(b,wb,'ground',-.55),p(a,wa,'ground',-.55),[0,-1,0]);
    const wallTopLift=covered?-.55:.72;
    for(const sign of [-1,1]) {
      const u=sign*wa,v=sign*wb;
      wall.pushQuad(p(a,u),p(b,v),p(b,v,'ground',wallTopLift),p(a,u,'ground',wallTopLift),[0,0,-sign]);
      if(!covered) {
        // 敞口段挡墙顶石质防坠压顶护墙（高出地面 0.72m，内外双面封实，标记为 wall 实心障碍防止从地面走/开进 6.7m 深槽）
        capWall.pushQuad(p(a,u,'ground',wallTopLift),p(b,v,'ground',wallTopLift),
          p(b,v+sign*.58,'ground',wallTopLift),p(a,u+sign*.58,'ground',wallTopLift),top);
        capWall.pushQuad(p(a,u+sign*.58,'ground',-.18),p(b,v+sign*.58,'ground',-.18),
          p(b,v+sign*.58,'ground',wallTopLift),p(a,u+sign*.58,'ground',wallTopLift),[0,0,sign]);
        capWall.pushQuad(p(a,u-sign*.06,'ground',wallTopLift-.14),p(b,v-sign*.06,'ground',wallTopLift-.14),
          p(b,v-sign*.06,'ground',wallTopLift+.02),p(a,u-sign*.06,'ground',wallTopLift+.02),[0,0,-sign]);
      }
      if(i%3===1) paint.pushQuad(p(a,u*.52,'road',.035),p(b,v*.52,'road',.035),
        p(b,v*.52+.13,'road',.035),p(a,u*.52+.13,'road',.035),top);
      // 洞内顶部反光引导条
      if(covered && i%3===0) paint.pushTube(p(a,u*.96,'ground',-.96),p(b,v*.96,'ground',-.96),.10,5);
    }
    const mid=profile((a+b)/2)[0],h=roadElevation((a+b)/2,mid,ctx);
    wall.pushBox((a+b)/2,h+.24,mid,b-a+.08,.48,1.65,.085);
    if(!covered && a>2166 && b<2642) {
      const cx=(a+b)/2, peak=h+.82+.23*Math.cos(i*1.8);
      const rim=Array.from({length:8},(_,j)=>{
        const phi=j*Math.PI/4,dx=(b-a)*.53*Math.cos(phi);
        return [cx+dx,h+.30,mid+.72*Math.sin(phi)-dx*.085];
      });
      const shoulder=rim.map(([x,,z])=>[cx+(x-cx)*.74,peak-.18,mid+(z-mid)*.74]);
      for(let j=0;j<8;j++) {
        const k=(j+1)%8;
        greenWall.pushQuad(rim[j],rim[k],shoulder[k],shoulder[j],[rim[j][0]-cx,.25,rim[j][2]-mid]);
        greenWall.pushTri(shoulder[j],shoulder[k],[cx,peak,mid],top);
      }
    }
  }
  // 东西洞口门额墙帽 + 红白防撞警示条（全部归入 wall 实心障碍）
  for(const x of [westPortal,eastPortal]) {
    const [z,w]=profile(x),g=ctx.sampleHeight(x,z);
    const rY=roadElevation(x,z,ctx);
    const outDir=x===westPortal?-1:1;
    capWall.pushBox(x,g+.08,z,1.55,1.28,2*w+1.25);
    capWall.pushBox(x+outDir*.72,g+.58,z,.32,.26,2*w+1.45);
    greenWall.pushBox(x,g+.78,z,2.0,.42,2*w-.55);
    // 洞口两侧防撞警示墩与红白反光条（不侵占车行净宽）
    for(const sign of [-1,1]) {
      const pz=z+sign*(w-.22);
      for(let k=0;k<4;k++) {
        const target=k%2===0?warnWall:paintWall;
        target.pushBox(x+outDir*.82,rY+.55+k*.52,pz,.24,.46,.32);
      }
    }
    // 中央分车带洞口防撞端头红白条
    for(let k=0;k<3;k++) {
      const target=k%2===0?warnWall:paintWall;
      target.pushBox(x+outDir*1.15,rY+.28+k*.24,z,.26,.20,1.42);
    }
  }
}
