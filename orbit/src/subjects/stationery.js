import {T,mesh,drawMap,TAU,clamp} from '../../../src/core.js'
import {finish} from './matter.js'
export const colors=[0xea343b,0xf55c19,0xf49e17,0xffdd14,0x80c52a,0x149855,0x07978e,0x079cde,0x234fcc,0x6234b4,0xa526b5,0xed2c77]
const names=['VERMILION','TANGERINE','OCHRE','LEMON','LIME','CLOVER','JADE','CYAN','COBALT','VIOLET','PLUM','ROSE']
function bands(){
  const size=384
  const tex=drawMap(1280,size*12,(ctx,w,h)=>{
    for(let i=0;i<12;i++){
      ctx.save()
      ctx.translate(0,i*size)
      ctx.beginPath();ctx.rect(0,0,w,size);ctx.clip()
      ctx.fillStyle='#ffffff';ctx.fillRect(0,0,w,size)
      ctx.fillStyle=ctx.strokeStyle='#151313'
      ctx.textAlign='center';ctx.textBaseline='middle'
      const code=String(i+1).padStart(2,'0')
      const ink='#171720'
      ctx.lineWidth=4
      for(const a of [42,1238]){
        ctx.save()
        ctx.translate(a,0)
        ctx.fillRect(-26,0,4,size)
        ctx.fillRect(-14,0,32,size)
        for(let j=-1;j<26;j++){
          ctx.fillStyle='#eee'
          ctx.beginPath();ctx.moveTo(-13,j*16);ctx.lineTo(17,j*16+8)
          ctx.lineTo(17,j*16+10);ctx.lineTo(-13,j*16+2);ctx.fill()
        }
        ctx.fillStyle=ink
        ctx.fillRect(27,0,3,size)
        ctx.restore()
      }
      // Printed over dyed stock. Two sizes of rules, one lap behind.
      for(const a of [127,1152]){
        ctx.beginPath()
        ctx.arc(a,191,37,0,TAU)
        ctx.stroke()
        ctx.font='bold 34px Arial'
        ctx.fillText(code,a,193)
        for(const y of [25,243])ctx.fillRect(a-1.5,y,3,116)
      }
      ctx.save()
      ctx.translate(356,192);ctx.transform(.99,0,-.12,1.,0,0)
      ctx.font='900 147px Arial Black, Arial, sans-serif'
      ctx.fillText('TINT',0,0)
      ctx.restore()
      ctx.fillRect(182,107,377,5);ctx.fillRect(182,269,377,5)
      ctx.fillRect(592,108,4,166)
      ctx.font='bold 69px Arial, sans-serif';ctx.fillText(names[i],845,151)
      ctx.fillRect(631,201,423,3)
      ctx.font='bold 43px Arial, sans-serif'
      ctx.fillText('ARTISTS’ WAX',848,246)
      ctx.font='bold 24px Arial, sans-serif'
      ctx.fillText('SERIES  04     /     PIGMENT   '+code,442,50)
      ctx.font='bold 25px Arial, sans-serif'
      ctx.fillText('Ø  9.4  mm',902,51)
      for(let j=0;j<37;j++){
        ctx.fillRect(192+j*6,313,(j*47+21)%4+1,42)
      }
      ctx.font='bold 22px Arial, sans-serif'
      ctx.fillText('S T U D I O     G R A D E',818,336)
      ctx.restore()
    }
  },false,false)
  return tex
}
const waxField=`
  uniform highp sampler2D sections;
  vec3 shadeNeighbours(vec3 mainLight,vec3 albedo,vec3 p,vec3 n){
    vec3 bounced=vec3(.0);float shadow=.0,touch=.0;
    for(int i=0;i<18;i++){
      ivec2 at=ivec2(4*i,int(sector+.5));
      vec4 core=texelFetch(sections,at,0);
      if(core.w<0.)break;
      vec3 delta=p-core.xyz;
      if(dot(delta,delta)>409.)continue;
      vec4 X=texelFetch(sections,at+ivec2(1,0),0);
      vec4 Y=texelFetch(sections,at+ivec2(2,0),0);
      vec3 Z=texelFetch(sections,at+ivec2(3,0),0).xyz;
      vec3 ray=delta+n*1.74;
      vec2 plane=vec2(dot(ray,X.xyz),dot(ray,Z));
      float k=dot(ray,Y.xyz);
      vec3 radial=ray-k*Y.xyz;
      float ratio=min(1.,inversesqrt(max(.01,dot(plane,plane))));
      vec3 q=Y.xyz*clamp(k,-core.w,core.w)+ratio*radial-delta;
      float r2=dot(q,q);
      float d=sqrt(r2+.031);
      vec3 front=q/d;
      float face=smoothstep(-.137,.843,dot(n,front));
      float radius=Y.w;
      float area=radius/(radius+.119*r2);
      float weight=face*area/(1.+d*.263);
      touch=max(touch,face/(1.+.719*r2));
      float direct=clamp(.747+front.y*.43,.33,1.17);
      shadow+=weight*direct;
      bounced+=pigment[clamp(int(X.w+.5),0,11)]*weight;
    }
    float occlusion=.773*(1.-exp(-.521*shadow));
    return mainLight*(1.-occlusion)*(1.-.229*touch)+
           albedo*bounced*(.181/(1.+.391*shadow));
  }
`
export function crayonFinish(stage){
  const jackets=bands(),sections={value:null}
  const material=finish(stage,'tinted-wax-paper',{
    rough:.51,options:{ior:1.454,specularIntensity:.417,side:T.DoubleSide},
    uniforms:{sections,sleeves:{value:jackets},pigment:{value:colors.map(v=>new T.Color(v))}},
    attributes:'attribute vec4 sampleUV;attribute vec3 coord;attribute vec2 state;attribute float region;',
    varyings:'varying vec4 vPaper;varying vec3 vStock;varying float rubbed,rag;flat varying float sector;',
    vertex:'sector=region;vPaper=sampleUV;vStock=coord;rubbed=state.x;rag=state.y;',
    library:'uniform sampler2D sleeves;uniform vec3 pigment[12];'+waxField,
    paint:`
      int tint=clamp(int(vPaper.z+.5),0,11);
      vec3 paint=pigment[tint];
      vec3 a=vStock;
      a.y+=vPaper.z*25.6;
      vec4 fleck=grit(a*9.314);
      vec4 noise1=grit(a*3.146);
      vec4 lump=matter(a*.94);
      float roughEdge=clamp(1.-smoothstep(.061,1.,abs(vPaper.y-.5)*2.),0.,1.);
      float cut=smoothstep(.8,.9,vPaper.w)*(1.-step(1.5,vPaper.w));
      bool paper=vPaper.w>1.5;
      float rubbedOff=clamp(.71*rubbed,0.,1.);
      float ridges=grit(a*vec3(4.178,.42,4.25)).b;
      float tooth=0.;
      if(paper){
        vec2 st=vec2(vPaper.y,1.-(float(tint)+clamp(vPaper.x,.004,.996))/12.);
        float blank=texture2D(sleeves,st).r;
        float fiber=grit(a*vec3(5.22,.847,5.39)).r;
        float wet=smoothstep(.273,.854,noise1.r*.55+lump.g*.386+.101*fleck.g);
        float scratch=smoothstep(.77,.89,fleck.w+.144*noise1.g)*rubbedOff;
        float split=smoothstep(.814,.942,noise1.a+.089*lump.b)*rubbedOff;
        vec3 pulp=mix(paint,vec3(1.,.931,.774),.118+.027*(.5-wet));
        vec3 jacket=mix(pulp,paint,.134+.26*rubbedOff+.087*wet);
        vec3 black=vec3(.0031,.0048,.0062)+.019*paint;
        vec3 shade=mix(black,jacket,smoothstep(.121,.876,blank-.029+.071*fiber));
        shade=mix(shade,mix(vec3(.736,.665,.512),paint,.47),.032*smoothstep(.621,.912,fleck.b+.104*noise1.z));
        float crease=1.-smoothstep(.017,.049,abs(lump.r-.38));
        float edge=1.-smoothstep(.003,.017,min(vPaper.y,1.-vPaper.y));
        float seam=1.-smoothstep(.002,.014,abs(vPaper.x-.989));
        shade=mix(shade,vec3(.726,.609,.424),(.18*scratch+.49*split+.19*edge));
        shade*=.851+.163*fiber+.094*fleck.r-.129*seam-.097*crease*rubbedOff;
        float lint=rag*(.189+.42*fleck.g);
        shade=mix(shade,vec3(.836,.758,.621),lint);
        if(!gl_FrontFacing)shade=mix(vec3(.799,.712,.581),paint,.082+.117*wet)*(.763+.237*fiber);
        diffuseColor.rgb*=shade;
        surfaceRough=.584+.251*fiber-.091*wet-.103*(1.-blank);
        tooth=.015*fiber+.013*fleck.y+.008*blank+.027*seam+.015*edge+
              rubbedOff*(.031*crease-.054*split+.057*lump.r);
      }else{
        float scuff=smoothstep(.67,.827,ridges+.163*noise1.r);
        float grains=dot(noise1.rgb,vec3(.22,.61,.17));
        float shard=grit(a*.491).g;
        float cloud=turbulence(a*.31);
        float chalk=smoothstep(.721,.875,fleck.z+.117*noise1.x)*(.093+.119*cut);
        vec3 hue=mix(paint*.793,mix(paint,vec3(.94,.863,.71),.037),.17+.61*cloud+.21*scuff);
        hue*=.776+.159*shard+.167*grains+.087*fleck.r;
        float tintPowder=.21*smoothstep(.684,.912,lump.y+.141*noise1.z);
        float scratch=smoothstep(.731,.861,ridges+.17*noise1.r);
        float whiten=.029*cut+.009*rubbedOff+chalk+.051*tintPowder+.029*scratch;
        hue=mix(hue,vec3(.899,.819,.736),whiten);
        diffuseColor.rgb*=hue;
        surfaceRough=.314+.193*cut+.146*grains-.119*rubbedOff+.099*scuff;
        tooth=.009*fleck.z+.012*grains+.006*ridges+cut*(.063*noise1.r+.073*lump.g)
              +.032*rubbedOff*lump.a-.01*scuff;
      }
    `,
    normals:'normal=perturbHeight(-vViewPosition,normal,tooth);',
    post:`
      if(!paper)outgoingLight+=diffuseColor.rgb*(.054+.042*cut);
      vec3 view=(vec4(vViewPosition,0.)*viewMatrix).xyz;
      vec3 surfN=(vec4(normal,0.)*viewMatrix).xyz;
      outgoingLight=shadeNeighbours(outgoingLight,diffuseColor.rgb,cameraPosition-view,surfN);
    `
  })
  return {material,sections,dispose(){jackets.dispose();sections.value?.dispose()}}
}

// A slip on bare wax deposits a streak. The trajectory, pigment, start
// time and width were captured during the same force solve.
export function traces(stage,data){
  const e=data.drawn,m=e.length/8
  let p=new Float32Array(m*12),t=new Float32Array(m*16),idx=new Uint32Array(m*6)
  for(let i=0;i<m;i++){
    const u=i*8,x=e[u],z=e[u+1],v=e[u+2]-x,w=e[u+3]-z
    const len=Math.hypot(v,w),a=v/len,b=w/len,r=e[u+6],y=.012+.00047*(i%7)
    for(let j=0;j<4;j++){
      const l=j&1?len+r:-r,o=j&2?r:-r
      p.set([x+a*l-b*o,y,z+b*l+a*o],12*i+j*3)
      t.set([l,o,e[u+5],e[u+7]],16*i+j*4)
    }
    idx.set([4*i,4*i+2,4*i+1,4*i+1,4*i+2,4*i+3],6*i)
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.BufferAttribute(p,3))
  g.setAttribute('marker',new T.BufferAttribute(t,4))
  const order=new T.BufferAttribute(idx.slice(),1).setUsage(T.DynamicDrawUsage)
  g.setIndex(order)
  const mat=finish(stage,'wax-contact-line',{
    rough:.647,options:{side:T.DoubleSide,transparent:true,opacity:.71,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1},
    attributes:'attribute vec4 marker;',varyings:'varying vec4 stripe; varying vec3 worldMark;',
    vertex:'stripe=marker;worldMark=transformed;',library:'uniform vec3 pigment[12];',
    uniforms:{pigment:{value:colors.map(v=>new T.Color(v))}},
    paint:`
      if(dot(worldMark.xz,worldMark.xz)>192.55*192.55)discard;
      vec4 grit0=grit(worldMark*5.61);
      float drag=grit(vec3(stripe.y*17.16,.53*stripe.x,stripe.z)).x;
      float alpha=smoothstep(.453,.746,.36*grit0.x+.47*drag+.204*stripe.w+.133);
      float weight=exp(-abs(stripe.y)*1.73);
      diffuseColor.rgb*=pigment[clamp(int(stripe.z+.5),0,11)];
      diffuseColor.a*=alpha*weight*.71;
    `
  })
  g.computeVertexNormals()
  const o=mesh(stage.rig.piece,g,mat)
  o.castShadow=false;o.frustumCulled=false
  let custom=false
  return (time,part=null)=>{
    if(part&&data.leads){
      let length=0
      for(let i=0;i<m;i++){
        if(e[8*i+4]>Math.max(time,part[data.leads[i]]))continue
        const k=i*6
        for(let j=0;j<6;j++)order.array[length++]=idx[k+j]
      }
      order.needsUpdate=true;custom=true
      g.setDrawRange(0,length);o.visible=length>0
      return
    }
    if(custom){order.array.set(idx);order.needsUpdate=true;custom=false}
    let start=0,end=m
    while(start<end){
      const mid=(start+end)>>1
      if(e[8*mid+4]<=time)start=mid+1;else end=mid
    }
    g.setDrawRange(0,start*6);o.visible=start>0
  }
}
