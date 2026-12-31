import {T,mesh,group,physical,torus,lathe,box,cyl,lerp,clamp,TAU,smooth} from '../../../src/core.js'
import {finish,interfaces} from './matter.js'
import {ram,macro} from './common.js'
import {fragments} from './fragments.js'
import {splinters} from './splinters.js'
import {exposureChannels} from './shard-exposure.js'
import {alloy,rayLibrary,toolReflection} from './alloy-ray.js'
import {shopProbe} from '../studio/probe.js'
import {pin} from '../../../src/rig/machine.js'
import {meridian,copperRay,magneticTool,witness} from './imprint.js'

function ring(stage,meta){
  const {m}=stage.rig,piece=group(stage.rig.piece)
  piece.userData.fixture=true
  const r=meta.rim
  const h=meta.wall,edge=h
  const tool=finish(stage,'bearing-retainer-4',{
    metal:.914,rough:.369,uniforms:{section:{value:new T.Vector2(r,h)},shopWear:{value:stage.maps.milledP}},
    varyings:'varying vec3 collar;',vertex:'collar=position;',
    library:'uniform vec2 section;uniform sampler2D shopWear;',
    paint:`
      float radial=length(collar.xz)-section.x;
      float crown=section.y-collar.y;
      float wide=smoothstep(.24,1.76,crown);
      vec3 p=collar;
      float cut=mix(radial,collar.y,wide);
      float lathe=sin(39.83*cut)*(1.-smoothstep(1.27,4.1,fwidth(cut)*40.));
      vec4 oil=grit(p*.214);
      vec4 pit=grit(p*8.3);
      vec4 turn=grit(p*vec3(.0161,13.4,.0131));
      vec4 swirl=grit(vec3(.045*p.xz,8.73*radial));
      float chip=grit(p*3.22).b;
      float arc=atan(collar.x,collar.z);
      float v=mix(radial,p.y,wide)*.071;
      vec3 scratch=textureLod(shopWear,vec2(arc*1.91,v),.64+log2(1.+.381*length(fwidth(p))*26.)).rgb;
      float dark=mix(swirl.x,turn.y,wide);
      float groove=1.-smoothstep(.015,.096,abs(radial-3.58));
      float raw=1.-smoothstep(.07,.17,min(abs(crown-.273),abs(crown-1.12)));
      raw=max(raw,1.-smoothstep(.061,.161,abs(radial-3.411)));
      float worn=smoothstep(.776,.911,scratch.x+.172*oil.y+.134*chip);
      float oxide=.48*oil.g+.279*oil.b+.241*dark;
      float silver=max(.0,min(1.,.53*raw+.32*worn+.255*scratch.x));
      vec3 base=mix(vec3(.077,.092,.115),vec3(.338,.349,.355),silver);
      float contrast=.43+.44*oxide+.22*pit.y+.15*dark+.025*lathe;
      diffuseColor.rgb*=base*contrast*(1.-.531*groove);
      float relief=.00282*pit.x+.00126*lathe+.00353*dark+.00641*scratch.y+.0084*worn;
      surfaceRough=.267+.223*oxide+.052*chip-.093*silver;
    `,
    normals:'normal=perturbHeight(-vViewPosition,normal,relief);'
  })
  const path=[[.19,.07],[6.8,.07],[7.44,.67],[7.44,h-1.309],[7.34,h-1.266],[7.34,h-1.105],[7.44,h-1.067],
    [7.44,h-.48],[6.8,h],[6.7,h],[4.58,h],[4.53,h],[4.44,h-.082],[4.41,h-.251],[4.30,h-.251],[4.22,h-.12],
    [3.72,h-.12],[3.65,h-.148],[3.565,h-.267],[3.486,h-.132],[3.38,h-.097],[3.29,h-.12],
    [.523,h-.12],[.447,h-.088],[.334,h-.088],[.21,h-.16],[.04,h-.335],[0,h-.452],[0,h-.59],
    [0,.33],[.19,.07]]
  lathe(piece,path.map(([x,y])=>[r+x,y]),tool,0,0,0,320)
  const marked=group(piece)
  for(let i=0;i<8;i++){
    let a=i*TAU/8+.378
    pin(marked,m,1.212,(r+5.9)*Math.sin(a),edge,(r+5.9)*Math.cos(a))
  }
  return piece
}
function chrome(stage,meta,probe,moving){
  const ballY={value:meta.radius},scene={value:probe.texture},pad={value:new T.Vector4()},timing={value:0}
  const limits=new T.Vector2(meta.radius,meta.rim||0)
  const field=!meta.hard?meridian():null
  const material=finish(stage,'bearing-turned-12-'+!!moving,{
    metal:.983,rough:.093,uniforms:{...moving?.uniforms,captured:scene,pair:pad,age:timing,...(field?{blockContour:field}:{}),
      guardHeight:{value:meta.wall||0},ballHeight:ballY,
      padRadius:{value:meta.padRadius||0},center:{value:limits},marks:{value:stage.maps.anvilP},textureMetal:{value:stage.maps.anvil}},
    attributes:'attribute vec3 rest;attribute float region;attribute vec4 scar;attribute vec2 covered;attribute float fragmentId;',
    varyings:'varying vec3 original;varying vec4 crack;flat varying float domain;varying vec2 cavity;flat varying float pieceNo;',
    vertex:'original=rest;domain=region;crack=scar;cavity=covered;pieceNo=fragmentId;',
    library:`
      uniform highp samplerCube captured;
      uniform sampler2D marks,textureMetal;
      uniform vec4 pair; // y of tool, platen radius, pad surface, copper edge
      uniform vec2 center;
      uniform float padRadius,age,guardHeight;
      ${moving?rayLibrary:''}
      ${toolReflection}
      ${field?copperRay:''}
      float intersectRing(vec3 p,vec3 d,float r){
        float a=dot(d.xz,d.xz),b=dot(p.xz,d.xz),c=dot(p.xz,p.xz)-r*r;
        float k=b*b-a*c;
        if(k<0.||a<.00001)return -1.;
        return (sqrt(k)-b)/a;
      }
      vec3 rigReflection(vec3 p,vec3 d,float level,out float depthBound){
        vec3 L=textureLod(captured,d,level).rgb;
        float t=12000.;
        float rim=center.y;
        float up=pair.x;
        vec3 tool;
        float bound;
        if(tooling(p,d,level,up,pair.y,tool,bound)){
          L=tool;
          t=bound;
        }
        ${field?`
        float onBlock=imprintHit(p,d,pair.w);
        if(onBlock>=.0&&onBlock<t){
          L=secondaryCopper(p+onBlock*d,d,level);
          t=onBlock;
        }`:''}
        if(d.y<-.0001){
          float s=-p.y/d.y;
          vec3 point=p+d*s;
          float r=length(point.xz);
          if(r<192.&&s>=-.004&&s<t){
            vec2 coord=point.xz*vec2(1.,-1.)/385.56+.5;
            // A polished ball sees the scored table below the horizon.
            // Bounce the reflection back into the workshop through the
            // machining texture. Preserve the sharp core of the strip
            // lights, roll off the long lobe as the cast ray lengthens.
            float lod=clamp(log2(.042*s+.67)+level*.42,.0,5.44);
            vec3 A=textureLod(marks,coord,lod).rgb;
            vec3 steel=textureLod(textureMetal,coord,lod).rgb;
            vec3 ring=grit(vec3(point.xz*.022,r*1.749)).rgb;
            float line=grit(vec3(point.xz*.054,r*5.145)).y;
            float turn=sin(16.02*(r+.014*line+.008*ring.r));
            vec2 groove=point.xz/max(r,.01);
            float score=smoothstep(.124,.393,abs(A.r-.53));
            float scuff=(.6*ring.x+.4*line-.5)*.41+.217*score+.14*(A.x-.5);
            vec2 slope=.026*(A.xy-vec2(.51,.33))+.013*(ring.zy-.5);
            slope+=.008*(turn+.72*line)*groove/(1.+.057*s);
            vec3 bent=reflect(d,normalize(vec3(slope.x,1.,slope.y)));
            float grazing=1.-abs(d.y);
            float blur=clamp(2.53+1.7*(A.y-.354)+scuff+level*.85,.83,7.81);
            vec3 core=textureLod(captured,bent,blur).rgb;
            vec3 broad=textureLod(captured,bent,min(8.1,blur+1.89)).rgb;
            vec3 incident=.64*core+.36*broad;
            vec3 echo;float distance2;
            if(tooling(point,bent,blur,up,pair.y,echo,distance2))
              incident=mix(incident,echo,1.-smoothstep(75.,138.,distance2));
            vec3 toCenter=vec3(0.,ballHeight,0.)-point;
            float dist=length(toCenter);
            float occlusion=1.-smoothstep(center.x,center.x+6.,dist);
            float side=max(0.,dot(bent,toCenter/max(.001,dist)));
            float miss=dist*sqrt(max(0.,1.-side*side));
            float shadow=smoothstep(.0,.51,side)*(1.-smoothstep(8.,17.,miss));
            float shade=(1.-.936*occlusion)*(1.-.72*shadow);
            if(rim>0.)shade*=.48+.52*smoothstep(.0,7.4,abs(r-rim));
            // Diffuse scatter from ground steel and a directional return
            // from real light cards. No material or roughness change at
            // the equator of the ball.
            vec3 albedo=max(vec3(.08),vec3(.312,.327,.337)+.634*(steel-vec3(.312,.32,.345)));
            vec3 scratched=albedo*(.194+scuff*.28+.026*turn/(1.+.034*s));
            vec3 clear=incident/(1.+incident*.311);
            vec3 light=clear*mix(vec3(.494,.512,.533),vec3(.853),grazing*grazing);
            vec3 plate=shade*(scratched+light*(1.-.364*score))+.0067*albedo;
            vec3 edge=textureLod(captured,d,clamp(.75+level,.0,5.)).rgb;
            L=mix(plate,edge,smoothstep(145.,192.,r));
            t=s;
          }
        }
        if(rim>.0){
          float s=intersectRing(p,d,rim);
          float h=p.y+d.y*s;
          if(s>0.&&s<t&&h<guardHeight&&h>=.0){
            t=s;
            vec3 impact=p+d*s;
            // Resolve the turned inside and chamfers of the retainer.
            // Its edge stays in the same place in the ball and the scene.
            vec3 lay=grit(vec3(impact.xz*.05,h*5.3)).rgb;
            vec3 oil=grit(impact*.214).rgb;
            float top=smoothstep(guardHeight-.74,guardHeight,h);
            float toe=1.-smoothstep(.0,.57,h);
            vec2 u=normalize(-impact.xz);
            vec3 U=normalize(vec3(u.x,.015*(lay.y-.5)+top*.991-toe*.68,u.y));
            vec3 reflectWall=reflect(d,U);
            vec3 broad=textureLod(captured,reflectWall,min(8.,level+4.22)).rgb;
            vec3 edge=textureLod(captured,reflectWall,min(7.,level+2.02)).rgb;
            float sheen=.27+.27*oil.y+.31*lay.r;
            vec3 shop=mix(broad,edge,.46+.24*sheen);
            vec3 wall=vec3(.042,.047,.057)*(.49+.41*oil.x+.48*lay.z);
            vec3 sheenRGB=shop/(1.+.79*shop);
            L=wall+sheenRGB*sheen*(.396+.19*top);
            L+=vec3(.123,.132,.152)*(top+.18*toe);
            L*=.53+.47*smoothstep(.0,4.3,h);
          }else if(d.y<0.){
            float roof=(guardHeight-p.y)/d.y;
            float r=length(p.xz+roof*d.xz);
            if(roof>0.&&roof<t&&r>rim&&r<rim+7.4){
              L=vec3(.102,.115,.128)+.071*L;
              L+=vec3(.21)*smoothstep(.0,.158,max(.0,.16-abs(r-rim-3.596)));
              t=roof;
            }
          }
        }
        depthBound=t;
        return L;
      }
    `,
    paint:`
      bool outside=domain<1.5;
      float e=min(min(crack.x,crack.y),crack.z);
      float distance=length(original.xz);
      vec3 p=original;
      vec4 alloy=grit(p*14.1);
      vec4 grain=grit(p*7.41);
      float stain=grit(p*1.24).g;
      float grind=grit(p*vec3(1.76,51.8,1.46)).r;
      vec3 q=mat3(.79,-.613,.081,.53,.732,.318,-.212,-.22,.916)*p;
      float hair=grit(q*vec3(.241,.907,39.2)).y;
      float scratch=smoothstep(.764,.899,hair+.047*stain);
      float stray=smoothstep(.73,.876,grind+.081*alloy.y)*.37;
      float pit=1.-smoothstep(.083,.17,alloy.z+.104*grain.y);
      float edge=1.-smoothstep(.018,.073+.22*min(.114,fwidth(e)),e);
      float chip=edge*smoothstep(.065,.63,grain.x+.017)*age;
      // Fan marking radiates from a loading pole and turns into a narrow
      // shear lip before meeting the ground exterior. The coordinate
      // survives both rotation and contact with a second fragment.
      float pole=domain<10.5?1.:domain<11.5?-1.:mod(domain,2.)*2.-1.;
      vec3 run=p-vec3(.27,pole*10.27,-.42);
      float front=length(run);
      vec3 radial=run/max(front,.047);
      float phase=.28*stain+.16*grain.g;
      float ripple=grit(vec3(2.63*front+phase,radial.xz*3.31)).x;
      float river=grit(radial*39.56+vec3(.21,.34,.46)*front+phase).y;
      float ridge=smoothstep(.64,.842,river+.1*ripple);
      float lip=1.-smoothstep(.035,.359+.123*grain.g,center.x-length(p));
      float gray=.392+.252*grain.x+.16*alloy.a+.131*river+.093*ripple;
      vec3 color=outside?vec3(.821,.851,.867):vec3(.405,.453,.499)*gray;
      float discolor=clamp(.048*stain+.028*grain.g+.108*scratch+.079*stray+.14*pit,0.,1.);
      float weathering=.35*discolor+.38*chip;
      float burnish=age*(1.-smoothstep(3.32,3.86,distance));
      color*=1.-(outside?.68:.374)*discolor-.428*chip;
      diffuseColor.rgb*=color;
      surfaceRough=outside?.074+.49*weathering+.124*burnish:
                    .268+.203*alloy.z+.118*grain.y+.068*river-.112*lip-.074*ridge;
      metalAmount=outside?.983:.946;
      float relief=outside?.00051*grain.x+.00062*alloy.z-.00214*scratch-.00268*pit+.00713*chip:
                    .019*grain.a+.017*alloy.y+.019*stain+.018*ridge+.013*river+.015*ripple-.018*chip;
    `,
    normals:'normal=perturbHeight(-vViewPosition,normal,relief);',
    post:`
      vec3 P=cameraPosition-(vec4(vViewPosition,0.)*viewMatrix).xyz;
      vec3 N=normalize((vec4(normal,0.)*viewMatrix).xyz);
      vec3 ray=reflect(normalize(P-cameraPosition),N);
      if(!outside){
        float yLight=dot(outgoingLight,vec3(.233,.692,.075));
        vec3 steel=outgoingLight*(.592+.19*ridge+.124*river)/(.976+.615*yLight);
        float lobe=smoothstep(.639,.956,alloy.z+.226*grain.x+.051*ripple);
        vec3 glow=textureLod(captured,ray,3.19+.87*grain.z).rgb;
        float under=1.-smoothstep(-1.3,2.1,pair.y-length(P.xz));
        float lightAbove=clamp(.13+smoothstep(.15,12.,max(.0,pair.x-P.y))+.72*under,.0,1.);
        float lightBelow=.26+.74*smoothstep(.0,4.,P.y);
        steel+=glow/(1.+glow*.653)*(.071+.225*lobe+.16*lip)*mix(lightBelow,lightAbove,ray.y*.5+.5);
        float shelter=clamp(cavity.x*.835+cavity.y*.62,0.,.935);
        float gap=mix(lightBelow,lightAbove,smoothstep(-.48,.64,N.y));
        outgoingLight=steel*mix(.59,1.,gap)*(1.-shelter)*(1.-.52*chip);
      }else{
        float bound;
        float specularBlur=.843+min(4.7,weathering*9.61+1.43*burnish);
        vec3 response=rigReflection(P,ray,specularBlur,bound);
        ${moving?`
        if(traceCount>0){
          vec3 n2;
          float code=searchShards(P,ray,int(pieceNo),bound,n2);
          if(code>.5){
            vec3 impact=P+ray*bound;
            vec3 shape=reflect(ray,n2);
            float oldDepth;
            vec3 second=rigReflection(impact,shape,code>1.5?5.65:specularBlur+1.16,oldDepth);
            float shade=.34+.65*smoothstep(.0,8.2,impact.y);
            vec3 crumb=vec3(.082,.091,.105)*(.81+.48*grit(impact*5.81).g);
            response=code<1.5?second*vec3(.796,.831,.856):
                          shade*(crumb+.136*second/(1.+.426*second));
          }
        }
        `:''}
        vec3 conductor=mix(color,vec3(.982),pow(1.-saturate(abs(dot(N,normalize(cameraPosition-P)))),5.));
        vec3 body=conductor*response;
        outgoingLight=mix(body,outgoingLight,.068+.628*weathering+.234*burnish);
        outgoingLight*=1.-min(.483,.293*cavity.x+.316*cavity.y);
      }
    `
  })
  material.userData.noOcclusion=true
  return {material,pad,timing,ballY,limits,field}
}

function softBall(stage,data,material){
  const {sphere,tables,meta}=data
  const R=meta.radius
  const g=new T.SphereGeometry(R,320,192)
  const base=mesh(stage.rig.piece,g,material)
  const pos=g.getAttribute('position'),nor=g.getAttribute('normal')
  const rest=pos.array.slice()
  g.setAttribute('rest',new T.BufferAttribute(rest,3))
  g.setAttribute('region',new T.BufferAttribute(new Float32Array(pos.count).fill(1),1))
  g.setAttribute('scar',new T.BufferAttribute(new Float32Array(pos.count*4).fill(24),4))
  g.setAttribute('covered',new T.BufferAttribute(new Float32Array(pos.count*2),2))
  g.setAttribute('fragmentId',new T.BufferAttribute(new Float32Array(pos.count).fill(-1),1))
  let prev=-1
  const show=s=>{
    if(meta.hard&&s.t>=meta.start){base.visible=false;return}
    base.visible=true
    const a=s.i|0,t=s.i-a,b=meta.hard?a:Math.min(a+1,tables.sphere.shape[0]-1)
    const d=meta.hard?clamp((2*R-(s.materialGap??s.gap))*.5,0,meta.land):Math.max(0,lerp(sphere[2*a+1],sphere[2*b+1],t)-(s.coin?.cap||0))
    const cap=R-d,w=.389*d+.011
    base.position.y=meta.hard?cap:lerp(sphere[2*a],sphere[2*b],t)+(s.coin?.center||0)
    if(prev===d)return base.position.y
    prev=d
    for(let j=0;j<pos.count;j++){
      const v=3*j,x=rest[v],y=rest[v+1],z=rest[v+2]
      if(!meta.hard&&y<R-1.17)continue
      const h=Math.max(0,Math.abs(y)-cap+w)
      const height=y-Math.sign(y)*(h>2*w?h-w:h*h/(4*w))
      const lateral=meta.hard?1.+.024*d/R*(1.-Math.pow(Math.abs(y)/R,3.1)):1
      pos.setXYZ(j,x*lateral,height,z*lateral)
      const f=clamp(1.-h/(2*w))
      nor.setXYZ(j,x*f/R,y/R,z*f/R)
    }
    pos.needsUpdate=nor.needsUpdate=true
    return base.position.y
  }
  show.ball=base
  return show
}
function hardBall(stage,data,material,tracer){
  const {meta}=data
  const shell=softBall(stage,data,material)
  const f=fragments(stage.rig.piece,data,material,{rest:3,region:1,scar:[interfaces(data),4]},undefined,true)
  const coverage=exposureChannels(data)
  f.g.setAttribute('covered',coverage.attr)
  const specks=splinters(stage.rig.piece,data,(tone,rnd,size,kind)=>{
    const brightness=kind===3?rnd(.21,.697):rnd(.417,.878)
    return new T.Color(tone===1?0xb8c0cb:0xcbd0d2).multiplyScalar(brightness)
  })
  function show(s){
    shell(s)
    specks(s.t,s.gap)
    if(s.t<meta.start){
      f.o.visible=false;tracer.update(-2,null)
      return
    }
    f.draw(s.i)
    f.o.visible=true
    coverage.update(s.i)
    tracer.update(s.i,f.pose)
  }
  show.dispose=()=>f.dispose()
  return show
}
export function makeBearing(stage,data){
  const {meta}=data
  const probe=shopProbe(stage,[0,meta.radius+(meta.padHeight||0),0])
  const tracer=alloy(stage,data)
  const reflective=chrome(stage,meta,probe,tracer)
  const {material,pad,timing,ballY}=reflective
  const die=ram(stage,meta.die,0,11.32,stage.rig.head,meta.hard?61.7:31)
  let show,drawpad,switchLamp
  if(meta.hard){ring(stage,meta);show=hardBall(stage,data,material,tracer)}
  else{
    show=softBall(stage,data,material)
    drawpad=witness(stage,data,probe,reflective)
    switchLamp=magneticTool(stage,die,meta)
  }
  const low=meta.hard?Math.atan((meta.wall+1.65)/meta.rim):.028
  const pitch=meta.hard?low+.028:0
  const dolly=macro({width:75,end:144,y:13.79,low:12.03,pitch,final:.361,
    yaw:-.177,distance:478,near:6.3,range:[meta.start-.316,meta.start+.122]})
  const padView=macro({width:97,end:89,y:20.7,low:16.83,pitch:.15,final:.238,yaw:-.28,
    near:9.5,distance:425,range:[.47,3.38]})
  const study=macro({width:89,end:94,y:16.83,low:13.36,pitch:.238,final:.606,yaw:-.28,turn:-.039,
    near:4.25,distance:425,range:[meta.magnet+.254,meta.magnet+1.37]})
  const shot=meta.hard?s=>{
    const frame=dolly(s)
    frame.lens*=1.+.049*smooth(meta.start+.55,meta.start+2.83,s.t)
    return frame
  }:s=>{
    const frame=s.t<meta.magnet?padView(s):study(s)
    // Keep both the hanging sphere and the impression in view while
    // pulling by hand. A programmed return ends close up on the crater.
    if(s.lift>0&&s.poleTime>s.t){
      const rise=smooth(0,28.1,s.lift)
      frame.lens/=1+.426*rise
      for(const point of [frame.eye,frame.target,frame.focal])point[1]+=13.92*rise
    }
    return frame
  }
  const maxToolPitch=meta.hard?.514:.682
  return {shot,maxToolPitch,minPitch:low,restoreTilt:0,radius:meta.rim||meta.padRadius,height:meta.height,headRadius:meta.die,minWidth:meta.hard?.81:.713,
    draw(s){
      timing.value=meta.hard?smooth(meta.start-.016,meta.start+.004,s.t):smooth(.51,3.25,s.t)
      const y=show(s)
      ballY.value=meta.hard?s.t<meta.start?Math.min(meta.radius,(s.materialGap??s.gap)*.5):100000:y
      const edge=drawpad?.(s)||0.
      pad.value.set(s.gap,meta.die,meta.padHeight||0,edge)
      switchLamp?.(s)
    },
    afterFrame(s,w){
      if(!meta.hard)this.maxToolPitch=.439+.243*smooth(34.,59.,s.gap)
      if(w.pitch>this.maxToolPitch)stage.rig.head.visible=false
      if(!stage.rig.head.visible){
        pad.value.x=2200.
        if(!meta.hard&&(s.poleTime??s.t)>meta.magnet+.094){
          show.ball.visible=false
          ballY.value=100000
        }
      }
      // The guard is a real fixed part. A low orbit stops at its sight
      // line, so the guard and its reflection never toggle during a drift.
    },
    dispose(){probe.dispose();show.dispose?.();tracer?.dispose();drawpad?.dispose()}}
}
