import {conformEdge,refineContact} from './press-edge.js'
import {T,mesh,clamp,smooth,group,ringLabel,drawMap,physical,cyl,torus,TAU} from '../../../src/core.js'
import {macro,ram} from './common.js'
import {finish} from './matter.js'
import {pigmentTransfer} from '../studio/wax.js'
import {between,sample} from '../source.js'
import {dynamicSurface} from './deform.js'

import {fines} from './fines.js'

const ink=[0xce3239,0xed5b19,0xd6841a,0xf3d818,0x97b832,0x19885c,0x0c8e82,0x269cdc,0x214eb9,0x55389c,0x9e3093,0xdd2656]
function oil(stage){
  return finish(stage,'encaustic',{
    rough:.364,options:{ior:1.464,specularIntensity:.861,side:T.DoubleSide},
    uniforms:{pigment:{value:ink.map(x=>new T.Color(x))}},
    attributes:'attribute vec3 source,dye;attribute float strain,lacquer,stamp;attribute vec4 irradianceWax,stain;',
    varyings:'varying vec3 ref,raw; varying vec4 baked,transfer;varying float flow,polish,engraved;',
    vertex:'ref=source;raw=dye;engraved=stamp;flow=strain;polish=lacquer;baked=irradianceWax;transfer=stain;',
    library:'uniform vec3 pigment[12];',
    paint:`
      vec3 color=pigment[clamp(int(raw.x+.5),0,11)];
      vec3 a=ref;
      float radius=length(a.xy), distanceToEnd=raw.y-abs(a.z);
      float end=(1.-smoothstep(.019,.104,distanceToEnd))*(1.-smoothstep(3.776,4.376,radius));
      float lip=1.-smoothstep(.014,.214,max(distanceToEnd,4.31-radius));
      a.z+=raw.z*28.163;
      float smear=smoothstep(.07,1.86,flow);
      float mate=smoothstep(.01,.79,polish);
      vec4 A=matter(a*.33),B=grit(a*2.31),C=grit(a*8.53),D=grit(a*16.67);
      float rows=grit(a*vec3(7.41,8.014,.181)).b;
      float ribbon=grit(a*vec3(3.08,3.37,.098)).r;
      float pore=smoothstep(.812,.977,B.z+.178*C.a);
      float bloom=smoothstep(.551,.981,.384*A.r+.332*B.g+.319*C.b+.101*ribbon);
      float rings=grit(vec3(radius*8.1,a.x*.47,a.y*.31)).r;
      float streak=mix(ribbon,rows,.609);
      float seam=1.-smoothstep(.016,.143,abs(a.x+.034*ribbon));
      float pin=1.-smoothstep(.293,.433,radius);
      float faults=clamp(.41*A.x+.213*C.y+.53*B.r+.077*D.a-.11,0.,1.);
      float grain=smoothstep(.68,.938,rows+.112*B.g);
      float chips=smoothstep(.714,.832,C.b+.199*D.x)*(.81*lip+.451*end+.269*seam);
      vec3 base=mix(.722*color,1.11*color,.58*A.y+.427*ribbon);
      base*=.816+.149*streak+.088*B.b+.073*C.w-.399*pore-.14*seam;
      base*=1.+.168*(rings-.51)*end-.294*pin*end+.122*grain;
      base=mix(base,vec3(.864,.755,.61),.012+.086*bloom*(1.-.78*smear)+.147*chips+.032*end+.019*pore);
      vec3 dirt=transfer.rgb*transfer.rgb/max(.001,transfer.a);
      float meet=clamp(transfer.a*(.481+1.21*B.a+.73*rows-.451*A.b),0.,.864);
      float rub=smoothstep(.32,.78,.346*A.a+.36*streak+.378*C.r+.371*meet);
      base=mix(base,dirt,meet*(.16+.84*rub));
      float fissure=(1.-smoothstep(.005,.046,abs(A.w+.059*(B.r-.5)-.54)))*smoothstep(.57,.77,faults+flow*.041)*smear;
      base*=1.-.731*fissure;
      diffuseColor.rgb*=base*(1.-.133*mate);
      surfaceRough=.306+.138*streak+.064*B.g+.156*end-.127*mate+.129*chips+.161*pore;
      float tool=cos(engraved*23.166+.473*B.g)*(1.-smoothstep(.069,.273,fwidth(engraved)))*mate;
      surfaceRough-=.079*mate+.024*tool;
      float depth=.0047*tool+(.019*B.r+.011*C.b-.029*pore+.023*streak-.029*chips-.021*grain+.014*seam)*(1.-.89*mate)
              +end*(.029*rings-.137*pin)-.067*fissure+.008*D.b+.021*meet;
    `,
    normals:'normal=perturbHeight(-vViewPosition,normal,depth);',
    post:`
      vec3 ambient=clamp(1.-.894*baked.rgb,.046,1.);
      float wall=clamp(baked.w,0.,1.);
      outgoingLight*=ambient*sqrt(ambient);
      outgoingLight+=diffuseColor.rgb*vec3(1.261,.973,.684)*ambient*(.039+.283*wall);
    `
  })
}
function turntable(stage,d){
  const r=d.meta.die,{m}=stage.rig
  const head=ram(stage,r,0,d.spin?21.63:18.54)
  if(!d.spin)return [()=>{},()=>{},null]
  // The sleeve rotates with the lower die, with a stationary witness line.
  const rotor=group(head)
  rotor.add(...head.children.slice(0,3))
  const ink=drawMap(8192,154,(ctx,w,h)=>{
    for(let i=0;i<360;i++){
      const x=(i+.1)*w/360
      const height=i%10?i%5?17:43:58
      ctx.fillStyle=i%90?'#171d21':'#ffd448'
      ctx.fillRect(x-2,0,4,height)
      if(i%10===0){
        ctx.font='bold 66px Arial';ctx.textAlign='center'
        ctx.fillText(String((i+180)%360),x,123)
      }
    }
  })
  const label=physical(0xffffff,.33,.362,{map:ink,alphaTest:.17,transparent:true,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1})
  const marks=ringLabel(rotor,r+.016,10.13,6.19,label,TAU,0,384)
  marks.castShadow=false
  torus(rotor,r-.008,.124,m.black,5.83)
  torus(rotor,r-.004,.123,m.chrome,6.28)
  // The register above the rotary thrust bearing stays on the column.
  const collar=cyl(head,r+.091,3.82,m.zinc,0,20.34,0,192)
  torus(head,r,.19,m.seam,18.411)
  for(let j=0;j<6;j++){
    const t=j*TAU/6
    const web=group(head);web.rotation.y=t
    mesh(web,new T.BoxGeometry(.637,3.19,.174),m.black,0,20.34,r+.148)
    mesh(web,new T.BoxGeometry(.274,2.99,.187),m.yellow,0,20.34,r+.169)
  }
  return [s=>{
    const k=Math.floor(s.i),t=s.i-k
    rotor.rotation.y=d.spin[k]+t*(d.spin[Math.min(k+1,d.spin.length-1)]-d.spin[k])
  },()=>ink.dispose(),rotor]
}

export function makePastels(stage,data){
  const {meta,pastel,stress,rest,tables,surface,ticks}=data
  const {n,cap,each,tints,die}=meta
  const count=n*each
  const g=new T.BufferGeometry(),dye=new Float32Array(rest.length)
  const indices=new Uint32Array(n*surface.length),local=new Float32Array(rest.length)
  for(let j=0;j<n;j++){
    const x=Math.sin(meta.angle[j]),z=-Math.cos(meta.angle[j])
    const a=3*j*each,b=a+3*(each-cap)
    const X=(rest[a]+rest[b])*.5,Y=(rest[a+1]+rest[b+1])*.5,Z=(rest[a+2]+rest[b+2])*.5
    const len=Math.hypot(rest[a]-X,rest[a+2]-Z)
    for(let i=0;i<each;i++){
      const k=a+3*i,dx=rest[k]-X,dz=rest[k+2]-Z
      local.set([-z*dx+x*dz,rest[k+1]-Y,-z*dz-x*dx],k)
      dye.set([tints[j],len,j],k)
    }
    for(let i=0;i<surface.length;i++)indices[j*surface.length+i]=j*each+surface[i]
  }
  const xyz=new Float32Array(rest.length),flow=new Float32Array(count)
  function add(k,a,d,dynamic=true){
    const attr=new T.BufferAttribute(a,d)
    if(dynamic)attr.setUsage(T.DynamicDrawUsage)
    g.setAttribute(k,attr)
    return attr
  }
  const contact=new Uint8Array(4*count),light=new Uint8Array(contact.length),polish=new Uint8Array(count)
  const stain=add('stain',contact,4),radiance=add('irradianceWax',light,4),burnish=add('lacquer',polish,1)
  stain.normalized=radiance.normalized=burnish.normalized=true
  add('source',local,3,false);add('dye',dye,3,false)
  const tool=new Float32Array(count),mark=add('stamp',tool,1)
  const pos=add('position',xyz,3),strain=add('strain',flow,1)
  add('normal',new Float32Array(rest.length),3)
  g.setIndex(new T.BufferAttribute(indices,1))
  // The twist stretches a narrow strip into a long fan. Use the loaded
  // chart for subdivision so a modest edge in the cylindrical stock can
  // still bend around the die after a large plastic extension.
  const loaded=new Float32Array(rest.length),unit=tables.pastel.scale
  for(let i=0;i<loaded.length;i++)loaded[i]=pastel[pastel.length-loaded.length+i]*unit[i%3]
  // Locate edges that approach the circular lip at any time. A margin
  // covers interpolation, release motion and both bevels of the tool.
  const active=new Uint8Array(count),inner=(die-4.4)**2,outer=(die+4.4)**2
  for(let i=0;i<ticks.length;i++){
    const level=(sample(data,ticks[i]).gap-3.5)/unit[1]
    for(let k=0,j=i*count*3;k<count;k++,j+=3){
      if(active[k]||pastel[j+1]<level)continue
      const x=pastel[j]*unit[0],z=pastel[j+2]*unit[2],q=x*x+z*z
      if(q>=inner&&q<=outer)active[k]=1
    }
  }
  const refine=refineContact(g,loaded,die,1.18,3,true,active)
  const normals=dynamicSurface(g,280)
  const part=mesh(stage.rig.piece,g,oil(stage))
  part.frustumCulled=false
  const hide=new T.Mesh(g,new T.MeshBasicMaterial({side:part.material.side,colorWrite:false}))
  hide.frustumCulled=false;hide.renderOrder=-3;stage.rig.piece.add(hide)
  const [moveDie,takeOff,rotor]=turntable(stage,data)
  const residue=pigmentTransfer(stage,data,rotor)
  function dispose(){residue.dispose();takeOff()}
  const h=tables.pastel.scale
  const shot=macro({width:164,end:225,y:16.4,low:7,pitch:.218,final:.318,yaw:-.392,distance:528,
    near:29,range:[1.34,4.19]})
  const fall=fines(stage.rig.piece,data,physical(0xffffff,0,.487),(j,r)=>new T.Color(ink[j]).lerp(new T.Color(0xf6f2db),r(.007,.093)),817)
  let last=-1,prev=-1
  function draw(s){
    fall(s.t,s.detached?.fines,s)
    if(last===s.t&&prev===s.gap)return
    moveDie(s);residue.tick(s.t)
    last=s.t;prev=s.gap
    const [lo,hi,w]=between(ticks,s.t)
    const delta=s.stack&&data.waxLift
    const offsets=delta&&s.stack.entries.map(i=>i*count*3)
    const weights=delta&&s.stack.weights.map(g=>g*tables.waxLift.scale[0])
    for(let k=0;k<count;k++){
      const a=lo*count+k,b=hi*count+k,u=a*3,v=b*3
      let x=(pastel[u]+w*(pastel[v]-pastel[u]))*h[0]
      let y=(pastel[u+1]+w*(pastel[v+1]-pastel[u+1]))*h[1]
      let z=(pastel[u+2]+w*(pastel[v+2]-pastel[u+2]))*h[2]
      if(delta)for(let e=0;e<4;e++){
        const id=offsets[e]+k*3,m=weights[e]
        x+=delta[id]*m;y+=delta[id+1]*m;z+=delta[id+2]*m
      }
      const rr=x*x+z*z
      if(rr<die*die&&y>s.gap-.002)conformEdge(xyz,3*k,x,y,z,rr,die,s.gap-.002)
      else{xyz[3*k]=x;xyz[3*k+1]=Math.max(.002,y);xyz[3*k+2]=z}
      if(data.grain)tool[k]=(data.grain[a]+w*(data.grain[b]-data.grain[a]))*.002
      flow[k]=(stress[a]+w*(stress[b]-stress[a]))/49
    }
    if(data.bounce){
      for(const [out,from,dim] of [[contact,data.coat,4],[light,data.bounce,4],[polish,data.print,1]]){
        let l=lo*count*dim,k=hi*count*dim
        for(let j=0;j<out.length;j++,l++,k++)out[j]=from[l]+w*(from[k]-from[l])+.5
      }
      stain.needsUpdate=radiance.needsUpdate=burnish.needsUpdate=true
    }
    pos.needsUpdate=mark.needsUpdate=strain.needsUpdate=true
    refine(s.gap)
    normals()
  }
  return {shot,draw,dispose,radius:116,height:meta.height,headRadius:die,minWidth:.772,indirect(v){hide.visible=!v}}
}
