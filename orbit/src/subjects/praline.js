import {seatGrain} from './fines.js'
import {T,random,clamp,smooth} from '../../../src/core.js'
import {finish} from './matter.js'

// Ground roasted nuts form a paste with glossy stretched ridges, a much
// rougher torn cross-section and a thin film of oil on the loaded surface.
// Advect the small structure in rest coordinates. Longer streaks follow
// the local radial component of material flow.
export function praline(stage,white){
  return finish(stage,'roasted-spread-'+white,{
    options:{clearcoat:.141,clearcoatRoughness:.34},
    attributes:'attribute vec3 marker;',varyings:'varying vec3 X;varying vec3 q;',
    vertex:'X=marker;q=position;',
    paint:`
      vec3 p=mix(X,q,.479);
      vec3 shift=q-X;
      float shear=smoothstep(.2,14.,length(shift.xz));
      vec4 coarse=matter(p*.42);
      // Flow marks as fine layers in the spreading paste. Keep the skin
      // plastic and continuous even at a local stagnation point.
      float smearY=.37*X.y+.63*q.y;
      vec3 smudge=vec3(.383*p.x,1.153*smearY,.391*p.z);
      vec4 thread=matter(smudge+coarse.xyz*.116);
      vec4 silk=matter(smudge*vec3(1.611,3.81,1.52)+thread.gbr*.16);
      vec4 grains=matter(p*3.12);
      vec4 milled=grit(8.26*p);
      float spot=grains.a*.39+grains.r*.26+grains.g*.12+milled.r*.23;
      float husk=smoothstep(.647,.792,spot);
      float salt=smoothstep(.773,.92,.48*grains.g+.52*milled.b);
      float pore=smoothstep(.697,.892,.761*milled.g+.239*grains.x);
      float fleck=smoothstep(.524,.813,.493*grains.b+.334*milled.a+.173*milled.b);
      float fold=smoothstep(.24,.73,thread.g*.74+silk.z*.26);
      vec3 draw=mix(vec3(1.,0.,0.),normalize(vec3(q.x,.01,q.z)),shear);
      vec3 pull=shift-dot(shift,draw)*draw;
      vec4 flowLine=matter(1.03*q+.26*pull+.197*thread.xyz-vec3(.85,0.,.85)*draw*length(q.xz));
      float streak=smoothstep(.29,.74,.69*flowLine.a+.243*silk.x+.088*thread.x);
      float oil=smoothstep(.37,.761,.47*coarse.y+.369*thread.x+.161*grains.y);
      float tone=.584+.077*streak+.181*(coarse.x-.5)+.204*(thread.z-.5)+.213*(grains.z-.5);
      vec3 deep=`+(white?'vec3(.183,.049,.012)':'vec3(.207,.067,.0127)')+`;
      vec3 warm=`+(white?'vec3(.552,.202,.047)':'vec3(.625,.233,.058)')+`;
      vec3 colour=mix(deep,warm,tone);
      colour=mix(colour,vec3(.751,.396,.123),.059*fold+.396*fleck);
      colour=mix(colour,vec3(.117,.027,.006),husk*.773);
      colour*=.933+.133*oil+.118*salt-.412*pore-.078*(1.-fold)+.043*shear*streak;
      colour*=.719+.281*smoothstep(.0,1.49,q.y);
      // Finely milled brown skin grains, pale torn nut interiors and
      // irregular pinholes on the face that saw tensile separation.
      vec4 dust=grit(q*11.71+p*2.65);
      vec4 broken=matter(vec3(q.x,smearY,q.z)*1.173+.44*thread.xyz);
      float chaff=smoothstep(.65,.801,.71*broken.a+.29*grains.x);
      float nib=smoothstep(.635,.849,.53*grains.x+.47*dust.r);
      float voids=smoothstep(.65,.78,broken.g*.316+dust.w*.571+.113*milled.x);
      colour*=.92+.119*dust.g+.113*broken.r-.235*voids-.098*chaff;
      colour=mix(colour,vec3(.86,.47,.163),.385*nib+.171*chaff);
      diffuseColor.rgb=colour;
      surfaceRough=.52-.162*oil+.074*grains.x+.042*(milled.a-.5)
                   +.083*husk+.08*fleck-.058*shear-.041*streak;
      float relief=.069*thread.x+.021*silk.z+.019*milled.r+.034*grains.x
                   +.029*fleck-.027*husk-.027*pore+.037*fold+.031*streak*shear+.022*flowLine.x
                   +.118*broken.x+.063*chaff-.025*voids+.017*dust.x+.025*nib;
    `,
    normals:'normal=perturbHeight(-vViewPosition,normal,relief);',
    post:`
      float edge=1.-saturate(dot(normal,normalize(vViewPosition)));
      outgoingLight+=diffuseColor.rgb*vec3(1.,.826,.621)*(.039+.126*edge*edge)*(.83+.27*oil);
    `
  })
}

function nugget(rng,k){
  // A broken half of a cotyledon. The flattened bite, slightly rounded
  // tips and torn ridges get their own normals on each facet.
  const seed=new T.DodecahedronGeometry(1,k===2?1:0)
  const p=seed.attributes.position.array
  const angle=rng(-2.,2.),bump=rng(.43,.861)
  for(let j=0;j<p.length;j+=3){
    let x=p[j],y=p[j+1],z=p[j+2]
    const a=.971+.139*Math.sin(4*x+3*y+2*z+angle)+.061*Math.cos(6.3*x-1.12*y+2.97*z)
    x*=a;z*=a;y*=a
    p[j]=x*(1.+.19*y)
    p[j+1]=Math.min(y,bump+.161*x+.132*z)
    p[j+2]=z*(.89-.089*y)+.13*x*x
  }
  seed.computeVertexNormals()
  return seed
}
function roasted(stage){
  return finish(stage,'broken-cotyledons',{
    rough:.57,
    options:{clearcoat:.069,clearcoatRoughness:.521},
    varyings:'varying vec3 kernel;',
    vertex:'kernel=position;',
    paint:`
      vec4 a=matter(kernel*3.462);
      vec4 b=grit(kernel*14.52);
      float cell=smoothstep(.71,.923,.45*a.y+.55*b.g);
      float dark=smoothstep(.793,1.16,length(kernel));
      diffuseColor.rgb*=vec3(.93,.859,.739)+.13*a.x+.072*b.y;
      diffuseColor.rgb*=1.-.33*cell-.147*dark;
      surfaceRough=.539+.092*b.a;
      float torn=.019*b.b+.036*a.x-.044*cell;
    `,
    normals:'normal=perturbHeight(-vViewPosition,normal,torn);'
  })
}

// Persist a small number of irregular broken kernels at actual material
// points. They share the trajectory of the paste. A local material line
// turns the fragment as it travels. No re-sampling on surface extraction.
export function inclusions(stage,data){
  const {meta,stock}=data
  const rng=random(meta.seed*3323+41152),n=stock.length/4
  const mat=roasted(stage)
  const kinds=[[],[],[]],X=new T.Vector3(),D=X.clone()
  for(let j=0;j<n;j++){
    if(rng()>.273)continue
    const k=j*4
    const r=stock[k+3],type=rng()<.549?0:rng()<.563?1:2
    const size=r*(type===2?rng(1.07,1.64):type===1?rng(.67,1.161):rng(.311,.626))
    const radius=new T.Vector3(size,size*rng(.442,.832),size*rng(.43,.821))
    let h=j+1
    X.fromArray(stock,k)
    if(j===n-1||X.distanceTo(D.fromArray(stock,4*h))>2.47*r)h=Math.max(0,j-1)
    const line=new T.Vector3().fromArray(stock,h*4).sub(X).normalize()
    const orient=new T.Quaternion().setFromEuler(new T.Euler(rng(-3.,3.),rng(-3.,3.),rng(-3.,3.)))
    const color=new T.Color(rng()<.192?0x9e4d1c:rng()<.646?0xe59844:0xffcc82)
    color.multiplyScalar(rng(.79,1.11))
    kinds[type].push({k,h:h*4,r:radius,line,orient,color})
  }
  const nodes=kinds.map((bits,i)=>{
    const chip=new T.InstancedMesh(nugget(rng,i),mat,bits.length)
    chip.frustumCulled=false
    chip.castShadow=chip.receiveShadow=true
    chip.instanceMatrix.setUsage(T.DynamicDrawUsage)
    chip.visible=false
    for(let k=0;k<bits.length;k++)chip.setColorAt(k,bits[k].color)
    stage.rig.piece.add(chip)
    return chip
  })
  const q=new T.Quaternion(),M=new T.Matrix4(),size=new T.Vector3()
  return (s,points,coverage)=>{
    for(let i=0;i<nodes.length;i++){
      const chip=nodes[i],bits=kinds[i]
      chip.visible=!!points
      if(!points)continue
      for(let m=0;m<bits.length;m++){
        const {k,h,r,line,orient}=bits[m]
        X.fromArray(points,k);D.fromArray(points,h).sub(X)
        if(D.lengthSq()<.01)D.copy(line)
        q.setFromUnitVectors(line,D.normalize()).multiply(orient)
        // Keep the kernel embedded, but expose chipped ends in a seam.
        X.y=Math.max(X.y,r.x*.739+.011)
        if(X.x*X.x+X.z*X.z<(meta.die+r.x)**2)X.y=Math.min(X.y,s.gap-r.x-.021)
        const factor=coverage?smooth(.812,1.021,coverage[k/4]):1
        if(factor>.005){
          // Let the detached side settle into the paste. Hold back any
          // chip whose centre no longer has a supporting material cell.
          X.y=Math.max(.011+factor*r.y,X.y-(1.-factor)*r.y*.514)
        }
        M.compose(X,q,size.copy(r).multiplyScalar(Math.max(.00001,factor)))
        seatGrain(M,chip.geometry.attributes.position.array,Math.max(size.x,size.y,size.z),meta.die,s.gap)
        chip.setMatrixAt(m,M)
      }
      chip.instanceMatrix.needsUpdate=true
    }
  }
}


// Find the inner mould surface touched by each material point. The
// anchors are chosen once on the intact cup, with no dependence on
// playback order. Both sides pull a short ligament as a flake separates.
// Keep the dry tip of a torn flake coated even after the ligament breaks.
export function adhesion(data,shell){
  const {stock,finish:zone,meta}=data
  const n=stock.length/4
  shell.draw(0)
  const p=shell.p
  const links=[]
  const inv=.697
  const cell=x=>Math.floor(inv*x+31.6)
  const grid=new Int32Array(64*64*80)
  // The upright three cup stack is taller than its centre is wide.
  for(let j=0,a=0;j<p.length;j+=3,a+=2){
    if(zone[a]!==1||zone[a+1]<.446)continue
    const x=cell(p[j]),y=cell(p[j+1]),z=cell(p[j+2])
    grid[x+64*z+4096*y]=j+1
  }
  const rnd=random(617*meta.seed+3728)
  for(let k=0;k<stock.length;k+=4){
    const x=stock[k],y=stock[k+1],z=stock[k+2],r=stock[k+3]
    let close=(2.34*r)**2,point=-1
    const root=cell(x)+64*cell(z)+4096*cell(y)
    for(let j=-2;j<=2;j++)for(let h=-2;h<=2;h++)for(let w=-2;w<=2;w++){
      const i=grid[root+4096*j+64*h+w]-1
      if(!(i>=0))continue
      const d=(x-p[i])**2+(y-p[i+1])**2+(z-p[i+2])**2
      if(d<close){close=d;point=i}
    }
    if(point<0||rnd()<.07)continue
    const tail=rnd(3.07,7.26)*r
    links.push({k,point,r,tail,portion:rnd(.381,.638),amount:rnd(.61,.94)})
  }
  return (s,points,rest)=>{
    let next=n*4
    for(const {k,point:j,r,tail,portion,amount} of links){
      const a=points[k],b=points[k+1],c=points[k+2]
      const x=p[j]-a,y=p[j+1]-b,z=p[j+2]-c
      const separation=Math.sqrt(x*x+y*y+z*z)
      if(separation>tail||separation<r*.641)continue
      const bond=smooth(.641*r,1.91*r,separation)*(1.-smooth(tail*.561,tail,separation))
      const scale=clamp(amount*bond**.43)
      if(scale<.161)continue
      const pull=portion+.218*scale
      points[next]=a+x*pull;points[next+1]=b+y*pull;points[next+2]=c+z*pull
      points[next+3]=r*scale
      rest[next]=rest[k];rest[next+1]=rest[k+1];rest[next+2]=rest[k+2]
      rest[next+3]=points[next+3]
      next+=4
      const drag=.176*bond
      points[k]+=x*drag;points[k+1]+=y*drag;points[k+2]+=z*drag
    }
    return next/4
  }
}
