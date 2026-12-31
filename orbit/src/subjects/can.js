import {T,v3,group,mesh,torus,smooth,lathe,combine} from '../../../src/core.js'
import {bevel,socketTool} from '../../../src/rig/machine.js'
import {lithograph} from './citrus.js'
import {finish} from './matter.js'
import {rolledEnd} from './tab.js'
import {rolledSurface} from './subdivision.js'
import {between} from '../source.js'
export function seamRing(node,offset,sides){
  const matrix=new T.Matrix4(),x=v3(),z=v3(),y=v3(),c=v3(),d=v3()
  return field=>{
    node.position.set(0,0,0)
    for(let k=offset*4,j=0;j<sides;k+=4,j++){
      node.position.x+=field[k];node.position.y+=field[k+1];node.position.z+=field[k+2]
    }
    node.position.multiplyScalar(1/sides)
    const read=(p,k)=>p.fromArray(field,offset*4+k*sides)
    read(z,0);read(x,1);read(c,2);read(d,3)
    x.sub(d).normalize();z.sub(c).normalize();y.crossVectors(z,x).normalize()
    z.crossVectors(x,y)
    node.quaternion.setFromRotationMatrix(matrix.makeBasis(x,y,z))
  }
}
export function shellView(root,take,mat,V,post){
  const {shell,meta,samples,rest}=take
  // Early cans record only the eccentricity of the standard 70.2 mm tool.
  // Seat the twice-smoothed wall before duplicating its UV seam, just like
  // the other shells. The cap and foot stay on their recorded attachment.
  const shoe=meta.die==null?{...meta,die:35.1}:meta
  const surface=rolledSurface(meta.sides,meta.rings,rest,V,take.light,shoe)
  shelter(mat)
  const obj=mesh(root,surface.g,mat)
  obj.frustumCulled=false
  const p=new Float32Array(rest.length),scale=take.tables.shell.scale
  let last=-1
  return function update(clock){
    if(last===clock.i)return
    last=clock.i
    const [a,b,w]=between(samples,clock.i)
    for(let i=0,j=a*p.length,k=b*p.length;i<p.length;i++,j++,k++){
      p[i]=(shell[j]+w*(shell[k]-shell[j]))*scale[i&3]+((i&3)===1?(meta.origin??64):0)
    }
    const i=Math.floor(clock.i),k=i*4+1,g=take.clock[k],frac=clock.i-i
    surface.update(p,clock.i,g+(frac>0?(take.clock[k+4]-g)*frac:0));post(p)
  }
}
// A shallow dome drawn into the foot carries the internal pressure. At
// the bearing ring the curvature changes much more rapidly than at the apex.
export function dome(base,plain,data){
  const profile=[]
  for(let i=0;i<=76;i++){
    const r=23.83*i/76
    profile.push([r,7.145-6.36*(r/23.83)**2])
  }
  profile.push([24.04,.576],[24.3,-.016],[24.61,-.32],[24.79,-.46],[25.08,-.57],
    [25.5,-.57],[25.76,-.322],[25.9,.025],[25.62,.15],[25.28,0],[25.01,.087],[24.67,.492],[24.2,.84])
  for(let i=76;i>=0;i--){
    const r=23.83*i/76
    profile.push([r,7.39-6.36*(r/23.83)**2])
  }
  const surface=lathe(base,profile,plain,0,0,0,196)
  torus(base,25.28,.62,plain,0,0,0,252,30)
  if(!data?.dome){combine(base);return ()=>{}}
  const {position:p,normal:n}=surface.geometry.attributes
  const h=data.dome,y=p.array.slice(),normal=n.array.slice(),r2=23.83**2
  const W=new Float32Array(y.length/3)
  for(let j=0,i=0;j<y.length;j+=3,i++){
    W[i]=Math.max(0,1-(y[j]*y[j]+y[j+2]*y[j+2])/r2)
  }
  p.setUsage(T.DynamicDrawUsage);n.setUsage(T.DynamicDrawUsage)
  let last=0
  return frame=>{
    const a=Math.min(Math.floor(frame),h.length-2)
    const amplitude=h[a]+(frame-a)*(h[a+1]-h[a])
    if(amplitude===last)return
    last=amplitude
    for(let j=0,i=0;j<y.length;j+=3,i++){
      if(W[i]<=0)continue
      p.array[j+1]=y[j+1]-W[i]*amplitude
      const yy=normal[j+1],d=2*amplitude*yy/r2
      const nx=normal[j]-d*y[j],nz=normal[j+2]-d*y[j+2]
      const l=1/Math.max(1.e-8,Math.sqrt(nx*nx+yy*yy+nz*nz))
      n.array[j]=nx*l;n.array[j+1]=yy*l;n.array[j+2]=nz*l
    }
    p.needsUpdate=true;n.needsUpdate=true
  }
}
function hingeAngle(take,i){
  if(!take.hinge)return
  const k=Math.min(Math.floor(i),take.hinge.length-2)
  return take.hinge[k]+(i-k)*(take.hinge[k+1]-take.hinge[k])
}
export function makeCan(stage,take){
  const {head,piece,m}=stage.rig
  const {meta}=take
  const radius=meta.die??35.1
  const die=group(head,meta.offset,0,0)
  bevel(die,radius,19,m.lathe,0,9.5,0,1.24,168)
  torus(die,radius-.04,.29,m.black,13.45)
  socketTool(die,m,19,27,25,85)
  const base=group(piece),cap=group(piece)
  // The two sides of the drawn dome are only a quarter millimetre
  // apart. Only the underside sees the table and the outside lighting.
  const plain=finish(stage,'can-dome',{
    color:0xe3e5ea,metal:.962,rough:.232,options:{clearcoat:.09,clearcoatRoughness:.294},
    varyings:'varying vec4 foot;\n',vertex:'foot=vec4(position,normal.y);',
    paint:`
      float r=length(foot.xz);
      float cavity=smoothstep(-.27,.14,foot.w);
      cavity=max(cavity,smoothstep(24.44,25.32,r)*smoothstep(.03,.31,foot.y));
      float spun=grit(vec3(foot.xz*.391,r*17.283)).r-.5;
      float pits=matter(foot.xyz*1.163).z-.5;
      float lait=.022*spun+.061*pits;
      surfaceRough+=.057*spun+.041*pits+cavity*.23;
      diffuseColor.rgb*=(1.+lait)*mix(vec3(1.),vec3(.6,.53,.41),cavity);
    `,
    normals:'normal=perturbHeight(vViewPosition,normal,lait*.071);',
    post:'outgoingLight*=mix(1.,.039,cavity);'
  })
  const end=rolledEnd(cap,stage,meta.seed,meta.offset,radius)
  const heel=dome(base,plain,take)
  const mount=seamRing(cap,(meta.rings-1)*meta.sides,meta.sides)
  const foot=seamRing(base,0,meta.sides)
  const axis=v3()
  const draw=shellView(piece,take,ink(stage,meta.seed),y=>(y-5.17)/109.2,p=>{
    mount(p);foot(p)
    axis.set(0,1,0).applyQuaternion(base.quaternion)
    const support=.62+25.28*Math.hypot(axis.x,axis.z)
    base.position.y=Math.max(base.position.y,support)
  })
  return {draw(s){draw(s);heel(s.i);end(s.gap,s.force,hingeAngle(take,s.i))},radius:42,height:122.5,focus:.798,headRadius:radius,headX:meta.offset,
    shot(s){
      const u=smooth(16,112,s.t*30),seat=take.hinge?smooth(2.53,4.27,s.t):0,h=63.5-33.6*u-16.8*seat
      const free=Math.max(smooth(meta.seconds-1.27,meta.seconds-.164,s.t),smooth(0,94,s.lift||0))
      const side=seat*(1.-free)*(meta.die?1.:.61)
      return {eye:[-85,207+12*u-49*seat-116*side+83*free*seat,713],target:[4.2,h-3.8*side,0],
        lens:84+33*u+37*seat+12*side,focal:[.8,h-3.8*side,22.5+6*side]}
    }}
}
function shelter(mat){
  const original=mat.onBeforeCompile,key=mat.customProgramCacheKey()
  mat.onBeforeCompile=(s,r)=>{
    original.call(mat,s,r)
    s.vertexShader='attribute vec3 environment; varying vec3 foldShadow;\n'+s.vertexShader
      .replace('#include <begin_vertex>','#include <begin_vertex>\nfoldShadow=environment;')
    s.fragmentShader='varying vec3 foldShadow;\n'+s.fragmentShader
      .replace('#include <opaque_fragment>',`
        float broad=foldShadow.x,contact=foldShadow.y;
        float enclosure=clamp(.86*broad+.39*contact,0.,1.);
        float blocked=1.-.906*enclosure;
        float bounce=clamp((broad-contact)*1.58,0.,.77);
        if(gl_FrontFacing){
          // Tight inner folds lose the highlight first. Lacquer diffusely
          // tints the light scattered back out of the neighboring wall.
          vec3 tint=mix(vec3(1.),min(vec3(1.52),.641+diffuseColor.rgb),bounce*.49);
          outgoingLight*=blocked*tint;
        }
        #include <opaque_fragment>
      `)
  }
  mat.customProgramCacheKey=()=>key+'/sheltered'
}

function ink(stage,seed){
  const {map:art,shade}=lithograph(seed)
  return finish(stage,'citrus-foil-3',{
    metal:.94,rough:.237,
    options:{map:art,clearcoat:.302,clearcoatRoughness:.141,ior:1.47,side:T.DoubleSide,
      polygonOffset:true,polygonOffsetFactor:.05,polygonOffsetUnits:.2},
    uniforms:{mill:{value:stage.maps.milledP},inks:{value:v3(...shade)}},
    attributes:'attribute float crimp;',
    varyings:'varying float vCrimp;\n',
    vertex:'vCrimp=crimp;',
    library:'uniform sampler2D mill;uniform vec3 inks;',
    paint:`
      vec2 chart=vMapUv;
      float phi=(chart.x-.5)*6.283185307;
      float height=chart.y*109.2;
      vec3 home=vec3(33.13*sin(phi),height,33.13*cos(phi));
      float scuff=texture2D(mill,chart*vec2(2.33,3.09)).x;
      float buff=texture2D(mill,chart*vec2(.29,3.81)).x;
      float body=smoothstep(.0,.0022,chart.y)*(1.-smoothstep(.998,1.,chart.y))*float(gl_FrontFacing);
      float lift=abs(foldShadow.z);
      float bent=smoothstep(.066,.388,lift);
      float rub=smoothstep(.026,.373,vCrimp)*(.24+.76*bent);
      float x=grit(home*vec3(3.94,.061,3.87)).r-.5;
      float spun=grit(home*vec3(.127,11.65,.141)).w-.5;
      float dimple=matter(home*.293).b-.5;
      float pigment=grit(home*15.39).w-.5;
      float pulp=grit(home*2.271).x-.5;
      float warp=grit(home*.821).y-.5;
      float fine=grit(home*7.131).b-.5;
      float frost=smoothstep(.15,.519,lift)*smoothstep(.26,.714,vCrimp+.17*warp);
      float wear=smoothstep(.827,.921,scuff+.139*buff+.108*fine);
      float fractured=smoothstep(.351,.576,warp*.46+pulp*.37+.415*fine+.784*frost);
      float heel=smoothstep(.953,.992,chart.y)+1.-smoothstep(.009,.047,chart.y);
      float worn=clamp(wear*(.079+.937*rub+.177*heel)+fractured*rub,.0,1.);
      float printArea=body*(1.-worn);
      vec3 ink=diffuseColor.rgb*inks;
      float inkWhite=smoothstep(.34,.57,min(ink.b,ink.r));
      ink*=1.+.096*x+.096*pigment+.049*dimple;
      ink=mix(ink,ink*vec3(1.224,1.17,1.16)+.027,.73*frost);
      vec3 metallic=vec3(.623,.663,.708)*(.922+.105*buff+.117*x+.182*spun+.11*dimple);
      diffuseColor.rgb=mix(metallic,ink,printArea);
      if(!gl_FrontFacing)diffuseColor.rgb*=vec3(.136,.123,.102);
      surfaceRough=mix(.281,.208,printArea)+.092*x+.062*spun+.042*warp+.047*pigment+.025*dimple;
      surfaceRough+=.087*wear+.029*inkWhite+.042*bent+.049*frost;
      metalAmount=.959-(.554+.18*inkWhite)*printArea;
      float fold=clamp(bent*.62+vCrimp*1.17,0.,1.);
      float scrub=(.0067*spun+.0059*x)*(1.-.76*printArea);
      float relief=.023*dimple+.0027*fine+.0012*pigment+scrub-.0073*wear+.0024*inkWhite;
      relief+=fold*(.035*warp+.015*pulp+.008*fine)+fractured*.0033;
      if(!gl_FrontFacing)surfaceRough+=.263;
    `,
    normals:`normal=perturbHeight(vViewPosition,normal,relief);`,
    post:`if(!gl_FrontFacing)outgoingLight*=.164;`
  })
}
