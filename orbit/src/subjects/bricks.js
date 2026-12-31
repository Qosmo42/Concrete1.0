import {T,mesh,group,torus,lathe,physical,random,lerp,smooth,clamp} from '../../../src/core.js'
import {tornEdges} from './flaps.js'
import {neighbours,ambientLibrary,ambientPost} from './clutch-light.js'
import {fines} from './fines.js'
import wasm from '../../geometry/blocks.wasm'
let module
import {finish} from './matter.js'
import {socketTool} from '../../../src/rig/machine.js'
import {ram,macro} from './common.js'

// An injection-moulded shell. Pin tops carry a small original relief mark,
// the web and sleeve show a gate witness. All details move with the shell.
const colors=[0xc41b13,0xffbc05,0x0753ae,0x08844a,0xef6310,0xe8e8dc,0x17abce,0x7f46a6]
function plastic(stage,tick,env){
  return finish(stage,'moulded-plastic-3',{
    rough:.258,metal:0,options:{vertexColors:true,clearcoat:.314,clearcoatRoughness:.163,ior:1.558},
    uniforms:{time:tick,neighbours:{value:env.texture}},
    attributes:'attribute vec3 origin;attribute vec2 fatigue;attribute float region;attribute vec4 clutch;',
    varyings:'varying vec3 ref; varying vec2 flex; flat varying float type; flat varying vec4 mold;',
    vertex:'ref=origin; flex=fatigue; type=region; mold=clutch;',
    library:ambientLibrary+`
      uniform float time;
      float pill(vec2 p,vec2 a,vec2 b){
        vec2 d=b-a;
        return length(p-a-d*clamp(dot(p-a,d)/dot(d,d),0.,1.));
      }
      // The two surface metrics share the same screen-space parameter.
      // Principal stretches computed from the generalized eigenvalues
      // therefore do not depend on camera zoom or orbit.
      vec2 stretches(vec3 initial,vec3 finalPoint){
        vec3 a=dFdx(initial),b=dFdy(initial);
        vec3 c=dFdx(finalPoint),d=dFdy(finalPoint);
        vec3 h=cross(a,b),k=cross(c,d);
        float inv=1./max(1.e-17,dot(h,h));
        float mean=(.5*dot(a,a)*dot(d,d)+.5*dot(b,b)*dot(c,c)-dot(a,b)*dot(c,d))*inv;
        float ratio=dot(k,k)*inv;
        float spread=sqrt(max(.0,mean*mean-ratio));
        float larger=max(.00001,mean+spread);
        return clamp(sqrt(vec2(larger,ratio/larger)),.021,3.67);
      }
      float signet(vec2 p){
        float t=abs(length(p)-1.46);
        float m=pill(p,vec2(-.74,-.757),vec2(-.74,.723));
        m=min(m,pill(p,vec2(-.72,.716),vec2(-.184,.716)));
        m=min(m,pill(p,vec2(-.72,.001),vec2(-.19,.001)));
        m=min(m,abs(length(p-vec2(-.209,.356))-.355)+max(.0,-p.x-.209));
        m=min(m,pill(p,vec2(.546,-.723),vec2(.546,.75)));
        m=min(m,pill(p,vec2(.551,-.723),vec2(.957,-.723)));
        return max(1.-smoothstep(.056,.123,m),1.-smoothstep(.012,.044,t));
      }
    `,
    paint:`
      vec3 q=ref;
      float blemish=mold.x;
      float lifetime=time-mold.y;
      float locked=1.-smoothstep(-.002,.049,lifetime);
      bool socket=type>1.5&&type<4.5;
      bool stud=type>4.5&&type<6.;
      bool snapped=type>10.;
      vec4 grain=grit(q*7.43+blemish*13.7);
      vec4 rub=grit(q*vec3(1.43,3.72,1.71)+blemish*151.3);
      float speck=smoothstep(.759,.893,grain.r+.115*rub.y);
      float blot=matter(q*.334+blemish*111.).y;
      float scuff=smoothstep(.751,.894,grit(q*vec3(.66,10.312,2.22)).b+.13*blot);
      float bleed=.255+.71*smoothstep(.012,3.29,abs(q.y-9.6));
      float insertion=min(abs(q.y),abs(q.y-9.6));
      float gate=1.-smoothstep(.03,.14,abs(q.y-.291));
      vec2 d=mod(q.xz,8.)-4.;
      float r=length(d);
      float ferrule=1.-smoothstep(.006,.52,abs(r-2.42));
      vec2 strain=stretches(q,vViewPosition);
      float stretch=smoothstep(1.113,1.688,strain.x);
      float squeeze=1.-smoothstep(.49,.968,strain.y);
      float kink=max(stretch*.814,squeeze*.738);
      float stress=flex.x;
      float wear=clamp(blemish+.171*blot,.0,1.);
      float inside=1.;
      float raised=0.;
      if(stud){
        if(q.y>11.285){
          raised=signet(vec2(d.x,-d.y));
          float swirl=.51*smoothstep(.466,.52,r)*(1.-smoothstep(.574,.626,r));
          raised-=swirl*step(.8,blemish);
        }
        inside=.59+.41*smoothstep(9.59,10.24,q.y);
        inside*=1.-.57*locked*(1.-mold.w);
      }else if(socket){
        inside=.23+.59*exp(-max(.0,q.y)/4.62);
        inside*=.73+.27*smoothstep(0.,.46,min(14.59-abs(q.x),6.59-abs(q.z)));
      }else{
        inside*=1.-.31*ferrule*smoothstep(9.33,9.68,q.y);
        inside*=1.-.47*locked*(1.-smoothstep(.02,.361,insertion))*(1.-mold.w*.72);
      }
      float tool=sin(.328*q.x-.211*q.y+blemish*14.)*cos(.397*q.x+.467*q.z-.417*q.y+blemish*28.);
      float vertical=smoothstep(.05,.28,q.y)*(1.-smoothstep(9.31,9.62,q.y));
      // Cooling print-through above the small mould ribs, with parting
      // and ejection lines kept in original material coordinates.
      float line=exp(-pow(2.34*abs(mod(q.x+4.,8.)-4.),2.));
      float sink=exp(-pow(.482*abs(mod(q.x+4.,8.)-4.),2.))*exp(-pow(.28*abs(q.y-5.7),2.));
      float match=vertical*smoothstep(7.78,7.89,abs(q.z));
      float warp=sin(.257*q.x-.128*q.z+13.8*blemish)*sin(.458*q.y+.41);
      float h=.0031*grain.r+.0025*rub.g+.008*gate+.047*raised-.0093*scuff+.019*tool+match*(.049*warp-.015*line-.045*sink);
      float streak=grit(q*vec3(1.21,5.02,1.37)+vec3(blemish*117.27)).g;
      float chalk=smoothstep(.217,.953,stress+.19*streak-.081*rub.y);
      // Bands of tiny voids around the most stretched folds. Read
      // scar and pull-out texture in the surviving mould coordinates.
      vec3 run=abs(q.x)-15.895>abs(q.z)-7.895?q.zyx:q;
      vec3 dir=vec3(blemish*129.,blemish*64.,-blemish*13.);
      vec3 vein=run+vec3(.27,.162,.341)*grit(.93*q+dir).xyz;
      vec4 band=grit(vein*vec3(.42,4.73,.81)+dir);
      vec4 shortLine=grit((vein+vec3(.41*run.y,.09*run.x,.0))*vec3(5.96,.78,1.82)-dir);
      float whitening=smoothstep(.291,.907,.731*stress+.313*stretch+.161*squeeze+.198*rub.z);
      float scarring=whitening*smoothstep(.44,.77,band.g+.178*rub.b-.176*grain.g);
      float fissures=stretch*smoothstep(.704,.938,shortLine.z+.143*band.b)*smoothstep(.212,.604,flex.x+.371*kink);
      float ripped=max(.0,smoothstep(.39,.891,.57*shortLine.r+.481*band.b+.171*grain.r))*flex.y;
      float bruise=smoothstep(.397,.757,band.a*.68+blot*.37)*kink;
      h+=.023*whitening*(band.b-.5)+.016*bruise*(rub.g-.5)-.073*fissures-.014*scarring;
      float white=chalk*(.073+.183*blot+.112*streak)+.041*speck*wear+.106*scuff*wear;
      white+=.248*scarring+.103*whitening+.214*fissures+.049*bruise;
      diffuseColor.rgb*=.945+.079*rub.y+.021*blot;
      inside*=1.-.43*fissures;
      if(snapped){
        white+=flex.y*(.347+.378*grain.r)+.21*ripped;
        inside*=.061+.939*smoothstep(.003,.28,flex.y);
        h+=.041*grain.g+.06*rub.g+.057*ripped;
        inside*=.91+.06*blot;
      }
      float blanch=clamp(white,.0,.91);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.893,.855,.801),blanch);
      diffuseColor.rgb*=inside;
      surfaceRough=.143+.083*blemish+.074*blot+.246*blanch+.092*scuff+.064*whitening+.056*kink;
    `,
    normals:'normal=perturbHeight(-vViewPosition,normal,h);',
    post:ambientPost
  })
}

// The unload basis has world-space rotation vectors and offsets; compose
// on the left of the solved orientation. Keep all irreversible shortening.
export function stackPose(data,d,k,stack){
  const {weights,entries}=stack
  const {absOffset,meta:{half},tables}=data
  const scale=tables.absOffset.scale
  const base=16*k
  const val=j=>{
    let x=0
    for(let i=0;i<4;i++)x+=weights[i]*absOffset[(entries[i]*half+k)*8+j]
    return x*scale[j]
  }
  d[base]+=val(0);d[base+1]+=val(1);d[base+2]+=val(2)
  const u=val(3),v=val(4),w=val(5),r=Math.sqrt(u*u+v*v+w*w)
  const c=Math.cos(.5*r),s=r<1e-8?.5:Math.sin(.5*r)/r
  const X=d[base+3],Y=d[base+4],Z=d[base+5],W=d[base+6]
  d[base+3]=c*X+s*(u*W+v*Z-w*Y)
  d[base+4]=c*Y+s*(v*W+w*X-u*Z)
  d[base+5]=c*Z+s*(w*W+u*Y-v*X)
  d[base+6]=c*W-s*(u*X+v*Y+w*Z)
  d[base+7]=clamp(d[base+7]+val(6),Math.max(0,d[base+9]-.025),5.44)
  d[base+8]=clamp(d[base+8]+val(7),Math.max(0,d[base+10]-.025),1.696)
}

export function register(data){
  const {meta}=data
  let a=0,b=0,c=0
  const shapes=meta.shapes.map(({n,m,low=0})=>{
    const shape={a,b,c,n,m,low}
    a+=n;b+=m;c+=low
    return shape
  })
  const parts=meta.blocks.flatMap(([id])=>[shapes[2*id],shapes[2*id+1]])
  const count=parts.reduce((sum,p)=>sum+p.n,0),indices=parts.reduce((sum,p)=>sum+p.m,0)
  module??=new WebAssembly.Module(wasm)
  const w=new WebAssembly.Instance(module).exports
  if(meta.slope)w.taper(meta.slope,meta.nose)
  if(!w.init(count,indices,meta.half,meta.die))throw Error('积木模型超出网格容量')
  const view=(k,type,n)=>new type(w.memory.buffer,w.slot(k),n)
  const drive=view(0,Float32Array,16*meta.half)
  const faces=view(1,Uint32Array,indices)
  const indirectCount=parts.reduce((sum,p)=>sum+p.low,0)
  const stream=new Uint32Array(indices+indirectCount)
  const pos=view(2,Float32Array,count*3),norm=view(3,Float32Array,count*3)
  const wear=view(4,Float32Array,count*2)
  const clutch=new Float32Array(4*count),color=new Float32Array(3*count),region=new Uint8Array(count)
  const {stock,basis,surface}=data
  const f=data.tables.stock.scale,g=data.tables.basis.scale
  const rnd=random(3478+meta.seed*761)
  const resin=meta.blocks.map((_,i)=>new T.Color(colors[meta.colors[i]]).multiplyScalar(rnd(.891,1.078)))
  const env=neighbours(meta.half,resin)
  const start=i=>new T.Vector3().fromArray(data.centre,i*3).multiplyScalar(.0005)
  let v=0,j=0,h=indices
  for(let k=0;k<meta.half;k++){
    const {a,b,c,n,m,low}=parts[k]
    const block=k>>1
    const [,row,,until,blemish]=meta.blocks[block]
    const {r,g:green,b:blue}=resin[block]
    for(let i=0;i<3*n;i++){
      pos[3*v+i]=stock[3*a+i]*f
      norm[3*v+i]=basis[3*a+i]*g
    }
    for(let i=0;i<n;i++){region[i+v]=surface[i+a]&63;wear[2*i+2*v]=surface[i+a]}
    for(let i=v;i<v+n;i++){
      clutch[4*i]=blemish;clutch[4*i+1]=until;clutch[4*i+2]=k;clutch[4*i+3]=+(row===meta.rows-1)
      color[3*i]=r;color[3*i+1]=green;color[3*i+2]=blue
    }
    for(let i=0;i<m;i++)faces[j+i]=v+data.faces[b+i]
    for(let i=0;i<low;i++)stream[h++]=v+data.proxy[c+i]
    const q=new T.Quaternion().fromArray(data.rotation,4*k).normalize()
    const centre=start(k)
    function free(x,z){
      const p=new T.Vector3(x,0,z).applyQuaternion(q).add(centre)
      for(let a=0;a<meta.half;a++){
        if((a>>1)===block||meta.blocks[a>>1][1]!==row)continue
        if(start(a).distanceToSquared(p)<12.1*12.1)return .022
      }
      return 1
    }
    w.prepare(k,v,n,j,m,blemish*49.117+(block%3)*.776,free((k&1)?16:-16,0),free(0,16),free(0,-16))
    v+=n;j+=m
  }
  const geometry=new T.BufferGeometry()
  const attribute=(name,array,k,moving=false)=>{
    const a=new T.BufferAttribute(array,k)
    if(moving)a.setUsage(T.DynamicDrawUsage)
    geometry.setAttribute(name,a);return a
  }
  stream.set(faces)
  geometry.setIndex(new T.BufferAttribute(stream,1))
  geometry.setDrawRange(0,indices)
  function indirect(enabled){
    if(enabled&&indirectCount)geometry.setDrawRange(indices,indirectCount)
    else geometry.setDrawRange(0,indices)
  }
  attribute('origin',pos.slice(),3)
  attribute('region',region,1)
  attribute('clutch',clutch,4)
  attribute('color',color,3)
  const dynamic=[attribute('position',pos,3,true),attribute('normal',norm,3,true),attribute('fatigue',wear,2,true)]
  geometry.boundingSphere=new T.Sphere(new T.Vector3(0,47,0),319)
  const N=meta.half,frames=data.clock.length/4
  const {centre,rotation,strain,peel,active}=data
  const flow=meta.packing
  let grid,shade,stride
  const release=new Float64Array(N).fill(Infinity)
  if(flow){
    const P=flow.nodes.reduce((a,b)=>a*b,1)
    if(P>16384||P<8||P*flow.steps*3!==data.field.length)throw Error('积木压实数据损坏')
    grid=view(5,Float32Array,P*4)
    const save=view(6,Float32Array,N*16)
    shade=view(7,Float32Array,N*16)
    stride=3*P
    w.chart(...flow.nodes,...flow.origin,...flow.scale)
    for(let k=0;k<N;k++)drive[16*k+13]=data.retained[k]?1:-1
    for(const [k,t] of flow.detach){
      const q=t*N+k,base=16*k
      for(let i=0;i<3;i++)save[base+i]=centre[3*q+i]*.0005
      const norm=1/Math.hypot(...rotation.subarray(q*4,q*4+4))
      for(let i=0;i<4;i++)save[base+3+i]=rotation[q*4+i]*norm
      release[k]=t
    }
  }
  function deform(s){
    const gap=flow.height,stop=flow.end
    const H=s.i>=flow.start+flow.count?stop:clamp(s.materialGap??s.gap,stop,gap)
    const amount=(gap-H)/(gap-stop)
    if(s.i<=flow.start||amount<.00002){
      w.extrude(0,gap,1)
      return null
    }
    const {headQ,field}=data
    let j=0
    while(j<flow.steps-2&&headQ[j+1]>H)j++
    const t=clamp((headQ[j]-H)/(headQ[j]-headQ[j+1])),u=data.tables.field.scale
    let i=j*stride
    for(let v=0;v<grid.length;v+=4){
      for(let a=0;a<3;a++,i++)grid[v+a]=lerp(field[i],field[stride+i],t)*u
    }
    w.extrude(amount,gap,H/gap)
    return shade
  }
  const transport=tornEdges(data,pos,norm,wear)
  let at=-1,prior=-1,revision=-1
  function pose(s){
    const time=s.detached?.version??-1
    if(s.i===at&&s.gap===prior&&time===revision)return
    at=s.i;prior=s.gap;revision=time
    for(let k=0;k<N;k++){
      const free=s.detached?.part[k]??-1
      const frame=free>=0&&Math.abs(free-s.t)>.0000001?Math.min(frames-1,free*meta.sampleHz):at
      const lo=Math.floor(frame),t=frame-lo
      const a=N*lo+k,b=N*Math.min(frames-1,lo+1)+k,out=k*16
      for(let j=0;j<3;j++)drive[out+j]=lerp(centre[3*a+j],centre[3*b+j],t)*.0005
      let dot=0
      for(let j=0;j<4;j++)dot+=rotation[4*a+j]*rotation[4*b+j]
      dot/=32766**2
      const phi=dot<.993?Math.acos(clamp(dot,-.999998,1)):0
      const p=phi?Math.sin((1-t)*phi)/Math.sin(phi):1-t,q=phi?Math.sin(t*phi)/Math.sin(phi):t
      let r=0
      for(let j=0;j<4;j++){
        const d=rotation[4*a+j]*p+rotation[4*b+j]*q
        drive[out+3+j]=d;r+=d*d
        drive[out+7+j]=lerp(strain[4*a+j],strain[4*b+j],t)/6000
      }
      const norm=1/Math.sqrt(r)
      for(let j=0;j<4;j++)drive[out+3+j]*=norm
      drive[out+11]=lerp(peel[a>>1],peel[b>>1],t)/32760
      drive[out+12]=active[a]
      drive[out+14]=+(frame>=release[k])
      if(s.stack&&free<0)stackPose(data,drive,k,s.stack)
    }
    const fitted=flow?deform(s):null
    w.compute(s.gap)
    transport?.(s)
    env.update(drive,fitted)
    for(const a of dynamic)a.needsUpdate=true
  }
  return {geometry,pose,env,indirect}
}

// A narrow extended tool lets released courses move past the shank.
function punch(stage,meta){
  const {m,head}=stage.rig
  const {die:r,slope:k=0,nose=0}=meta
  const tool=group(head)
  const h=k?Math.max(0,r-nose)*k:0
  const shoulder=h+16.74
  const lathed=[[0,0]]
  if(k){
    lathed.push([nose-.16,0],[nose+.097,k*.153],[r-.27,h-k*.27],[r-.061,h+.034],[r,h+.33])
  }else lathed.push([r-.82,0],[r-.19,.28],[r,.82])
  lathed.push([r,shoulder-1.04],[r-.22,shoulder-.31],[r-.87,shoulder],[0,shoulder])
  lathe(tool,lathed,m.lathe,0,0,0,192)
  torus(tool,r-.036,.127,m.black,h+10.61)
  torus(tool,r-.047,.086,m.chrome,h+9.62)
  socketTool(tool,m,shoulder,Math.max(10.4,Math.min(r-6.12,r*.71)),91,93)
}
export function makeBricks(stage,data){
  const {meta}=data,{piece}=stage.rig
  if(meta.punch)punch(stage,meta)
  else ram(stage,meta.die,0,16.74)
  const tick={value:0}
  const shell=register(data)
  const part=mesh(piece,shell.geometry,plastic(stage,tick,shell.env))
  part.frustumCulled=false
  // Depth first. The sleeves and studs occlude one another many times.
  // Test against the exact main mesh before evaluating 26 light donors.
  const hide=new T.Mesh(shell.geometry,new T.MeshBasicMaterial({colorWrite:false,side:part.material.side}))
  hide.frustumCulled=false
  hide.renderOrder=-3
  piece.add(hide)
  const spall=fines(piece,data,physical(0xffffff,0,.371),(j,rnd)=>new T.Color(colors[j]).lerp(new T.Color(0xeee8db),rnd(.018,.327)),6327)
  const tower=meta.tower
  const bottom=meta.events.find(e=>e.kind==='bottom').t
  const lift=meta.events.find(e=>e.kind==='release').t
  const begin=tower?{width:226,end:193,y:56.8,low:25.8,pitch:.148,final:.085,yaw:2.734,turn:2.517}:
    {width:267,end:231,y:66,low:28,pitch:.151,final:.092,yaw:-.427,turn:-.222}
  if(meta.punch)Object.assign(begin,{final:.231,low:21.69,end:tower?229:253})
  if(meta.packing)Object.assign(begin,{final:.117,low:tower?17.1:13.2,end:tower?187:215})
  const approach=macro({...begin,near:tower?24:16,distance:708,range:[1.666,bottom]})
  const withdraw=macro({width:begin.end,end:tower?252:282,y:begin.low,low:tower?24:28,pitch:begin.final,
    final:tower?.406:.378,yaw:begin.turn,turn:tower?2.743:-.432,near:21,distance:708,range:[lift,lift+1.32]})
  function shot(s){
    const frame=s.t<lift?approach(s):withdraw(s)
    const z=tower?0:4
    for(const v of [frame.eye,frame.target,frame.focal])v[2]+=z
    return frame
  }
  return {shot,height:meta.height,radius:92,headRadius:meta.die,minWidth:tower?.38:.404,
    indirect(enabled){shell.indirect(enabled);hide.visible=!enabled},
    dispose(){shell.env.texture.dispose()},
    draw(s){tick.value=s.t;shell.pose(s);spall(s.t,s.detached?.fines,s)}}
}
