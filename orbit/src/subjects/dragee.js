import {conformEdge,refineContact} from './press-edge.js'
import {T,mesh,physical,clamp} from '../../../src/core.js'
import {ram,macro} from './common.js'
import {finish} from './matter.js'
import {rigidBodies} from './fragments.js'
import {fines} from './fines.js'
import {granules} from './sugar.js'
import {shopProbe} from '../studio/probe.js'

const box=[0xc10d20,0x058ec8,0xfac407,0xd04106,0x0e9744,0x741847,0x4b1e17,0xfff0d7,0x593022]
function buttonFinish(stage,probe,meta){
  return finish(stage,'candy-coated-chocolate',{
    uniforms:{dome:{value:probe.texture},section:{value:new T.Vector2(meta.H||3.857,meta.exponent||2.301)}},
    rough:.312,options:{ior:1.406,specularIntensity:.752},
    attributes:'attribute vec3 pigment;attribute vec4 objectPoint;attribute vec2 lentil;attribute float strain;',
    varyings:'varying vec3 dye;varying vec4 home;varying vec2 identity;varying float damage;',
    vertex:'dye=pigment;home=objectPoint;identity=lentil;damage=strain;',
    library:`
      uniform samplerCube dome;uniform vec2 section;
      vec3 seeds(vec3 p){
        return textureLod(mottled,(p+.5)/72.,0.).xyz;
      }
      float crushEdges(vec3 p){
        vec3 base=floor(p);
        vec3 q=fract(p);
        float a=10.,b=10.;
        for(int i=0;i<27;i++){
          vec3 id=vec3(i%3,(i/3)%3,i/9)-1.;
          vec3 v=q-id-mix(vec3(.139),vec3(.861),seeds(base+id));
          float w=dot(v,v);
          b=min(max(a,w),b);a=min(a,w);
        }
        return sqrt(b)-sqrt(a);
      }
      float leaf(vec2 s,vec2 p,vec2 v,float k){
        vec2 q=s-p;float a=dot(v,q)/dot(v,v);
        float b=distance(q,v*clamp(a,0.,1.));
        return b-k*(.187+sqrt(max(0.,1.-pow(2.*abs(a-.5),2.))));
      }
    `,
    paint:`
      vec3 p=home.xyz;
      vec3 seed=vec3(.836,4.157,.496)*identity.x;
      float exterior=1.-home.w;
      vec3 w=p+seed;
      vec4 cell=grit(w*9.24),fine=grit(w*21.71);
      vec4 broad=matter(w*.667);
      vec4 stipple=matter(w*2.78);
      float crumbs=turbulence(w*4.713);
      // Signed depth using the material profile of the original mould.
      vec2 sizes=vec2(7.883,section.x);
      vec2 point=vec2(length(p.xz),abs(p.y))/sizes;
      float rho=pow(dot(pow(point,vec2(section.y)),vec2(1.)),1./section.y);
      float distanceIn=(1.-rho)/max(.112,length(pow(point,vec2(section.y-1.))/sizes));
      float depth=distanceIn+.146*(stipple.r-.5)+.221*(cell.z-.5)+.168*(broad.w-.5);
      float sugar=1.-smoothstep(.148,.317,depth+.132*(crumbs-.5));
      float film=max(exterior,1.-smoothstep(.005,.04,depth));
      // Three tiny pad-printed strokes with an irregular, worn edge.
      vec2 s=p.xz*vec2(1.,sign(p.y));
      s+=vec2(.29,.27)*sin(identity.x*vec2(5.77,39.394));
      s.x+=s.y*.28;
      float mark=min(leaf(s,vec2(-1.67,-.77),vec2(.68,1.64),.329),
        min(leaf(s,vec2(-.390,-.986),vec2(.761,2.15),.454),leaf(s,vec2(1.,-.749),vec2(.745,1.58),.337)));
      float aa=.023+.67*fwidth(mark);
      float printMask=(1.-smoothstep(-aa,aa,mark+.139*(fine.y-.5)+.069*(cell.y-.5)));
      float stripe=1.-smoothstep(.004,.102,abs(p.y+.047*(broad.x-.5)));
      float scrape=smoothstep(.61,.83,cell.x*.29+stipple.y*.41+broad.g*.38);
      float bare=smoothstep(.683,.846,stipple.z*.493+cell.x*.39+fine.y*.213);
      float printStrength=(.97-.82*bare-.073*scrape)*(.78+.23*stipple.y);
      float ink=printMask*printStrength*exterior;
      float pit=smoothstep(.724,.891,.57*cell.x+.528*stipple.x);
      vec3 coat=dye*(.934+.154*broad.r+.068*(cell.g-.5)+identity.y*.027);
      coat*=1.-stripe*.063;
      coat=mix(coat,vec3(.421,.321,.211),.083*scrape);
      vec3 chalk=vec3(.811,.647,.492)*(.691+.318*cell.g+.178*stipple.r);
      vec3 red=vec3(.0694,.0211,.0098)*(.622+.548*broad.x+.337*stipple.g+.164*cell.x);
      red*=.875+.197*smoothstep(.31,.74,crumbs);
      red+=vec3(.108,.052,.029)*smoothstep(.655,.863,crumbs);
      red*=1.-.57*pit;
      vec3 torn=mix(red,chalk,sugar);
      // New crazing in the brittle glaze follows the history of
      // permanent set in the softer core. The exposed walls turn pale.
      float strainLevel=smoothstep(.052,.737,damage);
      float exposed=0.;
      if(damage>.052&&exterior>.5){
        vec3 q=p*vec3(.563,.59,.73)+seed+(.241*stipple.xyz+.091*cell.xyz)+.694*broad.xyz;
        float seam=crushEdges(q);
        float lost=strainLevel*(.136+.717*broad.x+.349*stipple.y);
        float radius=lost*lost*.091;
        float rind=.524*broad.x+.415*stipple.r+.106*cell.b;
        float spall=smoothstep(.627,.801,rind)*smoothstep(.43,.82,lost);
        float shadow=smoothstep(.684,.891,rind)*smoothstep(.41,.81,lost);
        float crest=1.-smoothstep(radius*.36,.016+radius*1.16,seam);
        float cut=1.-smoothstep(.317*radius,.015+.498*radius,seam);
        float wall=max(spall,smoothstep(.215,.46,lost)*crest);
        float bareCore=max(shadow,smoothstep(.383,.768,lost)*cut);
        torn=mix(chalk*.643,red*.791,bareCore);
        exposed=wall;
        film*=1.-wall;
        ink*=1.-wall;
      }
      vec3 colour=mix(torn,coat,film);
      diffuseColor.rgb= mix(colour,vec3(1.06,1.021,.902),ink);
      surfaceRough=mix(.648+.136*(cell.b-.5),.258+.119*broad.w+.086*(stipple.y-.5)+ink*.161+.141*scrape,film);
      float wax=.0257*broad.x+.00981*stipple.y+.00289*cell.y+.00497*ink-.0096*pit-.00233*stripe;
      float powder=.0301*stipple.z+.113*crumbs+.0189*cell.z-.041*pit+.018*sugar;
      float textureHeight=mix(powder,wax,film)-exposed*.074;
    `,
    normals:'normal=perturbHeight(-vViewPosition,normal,textureHeight);',
    post:`
      vec3 v=normalize(vViewPosition);
      vec3 reflected=normalize((vec4(reflect(-v,normal),0.)*viewMatrix).xyz);
      vec3 radianceHere=textureLod(dome,reflected,1.76+surfaceRough*4.78).rgb;
      float edge=pow(1.-clamp(dot(v,normal),0.,1.),4.);
      outgoingLight+=radianceHere*(.0134+.118*edge)*film*(1.-ink*.62);
    `
  })
}

// Whole candies share rest meshes. Every broken face has a different
// normal field and its own motion. The same geometry is used for the
// beauty pass, occlusion and moving shadow.
function coated(parent,data,material){
  const {meta,tables,verts,dir,elements,stretch,subset}=data
  const pose=rigidBodies(data)
  const definitions=new Map()
  let a=0,b=0
  for(const row of meta.templates){
    const pieces=[]
    for(const [count,limit,len] of row.lengths){
      pieces.push({a,b,count,limit,len})
      a+=count;b+=len
    }
    definitions.set(row.pattern,pieces)
  }
  let V=0,E=0,i=0
  const instances=[]
  for(const [pattern,scale,color] of meta.objects){
    i++
    for(const cell of definitions.get(pattern)){
      instances.push({...cell,scale,color,code:i,start:V,index:E})
      V+=cell.count;E+=cell.len
    }
  }
  const idx=new Uint32Array(E),reference=new Float32Array(V*4),tag=new Float32Array(V*2),color=new Float32Array(V*3)
  const vertices=new Float32Array(V*3),normals=new Float32Array(V*3)
  const r=tables.verts.scale,ns=tables.dir.scale
  const src=Float32Array.from(verts,v=>r*v),unit=Float32Array.from(dir,v=>ns*v)
  for(const cell of instances){
    const {a,b,count,limit,len,start,index,code,scale}=cell
    const tone=new T.Color(box[cell.color])
    for(let k=0;k<count;k++){
      const j=(k+start)*4,h=(k+a)*3
      reference[j]=src[h];reference[j+1]=src[h+1];reference[j+2]=src[h+2];reference[j+3]=+(k>=limit)
      tone.toArray(color,(k+start)*3)
      tag[(k+start)*2]=code;tag[(k+start)*2+1]=scale
    }
    for(let k=0;k<len;k++)idx[index+k]=start+elements[b+k]
  }
  const g=new T.BufferGeometry()
  const use=(name,arr,size,change=false)=>{
    const k=new T.BufferAttribute(arr,size)
    if(change)k.setUsage(T.DynamicDrawUsage)
    g.setAttribute(name,k)
    return k
  }
  const severity=new Float32Array(V)
  const wear=use('strain',severity,1,true)
  const pos=use('position',vertices,3,true),nrm=use('normal',normals,3,true)
  use('pigment',color,3);use('objectPoint',reference,4);use('lentil',tag,2)
  g.setIndex(new T.BufferAttribute(idx,1))
  const object=mesh(parent,g,material)
  object.frustumCulled=false
  const frame=new T.Matrix3(),stretching=new T.Matrix3(),N=new T.Matrix3()
  const specks=granules(parent,data,instances,src,idx,vertices,severity,box)
  const R=meta.die
  const rest=new Float32Array(V*3)
  for(let i=0;i<V;i++)for(let j=0;j<3;j++)rest[i*3+j]=reference[i*4+j]*tag[i*2+1]
  const refine=refineContact(g,rest,R,.88)
  let ceiling=-1,last=-1
  return s=>{
    const frames=s.loose?.frames
    if(!frames&&ceiling===s.gap&&last===s.i)return
    ceiling=s.gap;last=frames?-1:s.i;pose.sample(s.i,frames)
    const lo=Math.floor(s.i),hi=Math.min(lo+1,tables.motion.shape[0]-1),w=s.i-lo
    const m=pose.matrices
    let ci=0
    for(let i=0;i<instances.length;i++){
      const {a,start,count,scale}=instances[i]
      const j=i*12
      frame.set(m[j],m[j+1],m[j+2],m[j+4],m[j+5],m[j+6],m[j+8],m[j+9],m[j+10])
      if(subset&&subset[ci]===i){
        const f=(lo*subset.length+ci)*9,h=(hi*subset.length+ci)*9
        for(let k=0;k<9;k++){
          const p=Math.floor(k/3)+(k%3)*3
          stretching.elements[k]=(stretch[f+p]*(1.-w)+stretch[h+p]*w)*tables.stretch.scale
        }
        const e=stretching.elements
        const amount=Math.sqrt((e[0]-1)**2+(e[4]-1)**2+(e[8]-1)**2+e[1]**2+e[3]**2+e[5]**2+e[7]**2+e[2]**2+e[6]**2)
        severity.fill(amount,start,start+count)
        frame.multiply(stretching);ci++
      }
      N.copy(frame).invert().transpose()
      frame.multiplyScalar(scale)
      const [A,B,C,D,E,F,G,H,I]=frame.elements
      const [aa,bb,cc,dd,ee,ff,gg,hh,ii]=N.elements
      const tx=m[j+3],ty=m[j+7],tz=m[j+11]
      const end=(a+count)*3
      for(let k=a*3,t=start*3;k<end;k+=3,t+=3){
        const X=src[k],Y=src[k+1],Z=src[k+2]
        let x=A*X+D*Y+G*Z+tx,y=B*X+E*Y+H*Z+ty,z=C*X+F*Y+I*Z+tz
        const rr=x*x+z*z
        if(y>s.gap-.002&&rr<R*R)conformEdge(vertices,t,x,y,z,rr,R,s.gap-.002)
        else{
          vertices[t]=x;vertices[t+1]=Math.max(.001,y);vertices[t+2]=z
        }
        const U=unit[k],V=unit[k+1],W=unit[k+2]
        normals[t]=aa*U+dd*V+gg*W;normals[t+1]=bb*U+ee*V+hh*W;normals[t+2]=cc*U+ff*V+ii*W
      }
    }
    refine(s.gap)
    specks(s)
    pos.needsUpdate=nrm.needsUpdate=wear.needsUpdate=true
  }
}

export function makeDragee(stage,data){
  const {meta}=data,big=meta.giant
  ram(stage,meta.die,0,14)
  const probe=shopProbe(stage,[0,10,0],384)
  const draw=coated(stage.rig.piece,data,buttonFinish(stage,probe,meta))
  const bits=fines(stage.rig.piece,data,physical(0xffffff,0.,.587),(n,rng)=>new T.Color(box[n]).multiplyScalar(rng(.69,1.34)))
  const y=meta.height*.556,h=big?8.7:7.61
  const release=meta.events.find(e=>e.kind==='release').t
  const cam={yaw:-.276,distance:379,near:big?24.6:35.8}
  const close=macro({...cam,width:big?100:119,end:big?127:116,y,low:h,pitch:.168,final:.081,range:[.627,release-.248]})
  const reveal=macro({...cam,width:big?127:116,end:big?155:177,y:h,low:12,pitch:.081,final:.473,range:[release+.12,release+1.18]})
  return {height:meta.height,radius:big?57:68,headRadius:meta.die,minWidth:.633,
    shot(s){return s.t<=release?close(s):reveal(s)},
    draw(s){draw(s);bits(s.t,s.loose?.fines,s)},dispose(){probe.dispose()}}
}
