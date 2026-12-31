import {wireRay,windingRay} from './coil-ray.js'
import {T,clamp,smooth,TAU,drawMap,random,group} from '../../../src/core.js'
import {finish} from './matter.js'
import {windingMesh} from './wound-wire.js'
import {ram,macro} from './common.js'
import {shopProbe} from '../studio/probe.js'

function stencil(){
  return drawMap(1728,336,(c,w,h)=>{
    c.fillStyle='#000';c.fillRect(0,0,w,h);c.translate(.5*w,.5*h)
    c.fillStyle='#fff'
    c.font='bold 143px Arial, sans-serif';c.textAlign='center';c.textBaseline='middle'
    c.fillText('P L    7 6    ·    4 6 0',0,7)
    const rng=random(1621)
    for(let j=0;j<8293;j++){
      c.fillStyle='rgba(0,0,0,'+rng(.13,.71)+')'
      c.fillRect(rng(-w*.5,w*.5),rng(-h*.5,h*.5),rng(.26,4),rng(.57,4.7))
    }
  },false,false)
}
function surface(stage,d,probe,reflect){
  const {meta:m,gaugeLength}=d,cone=m.cone
  const logo=stencil()
  const first=3+( -.248-m.polar )/TAU
  const at=turn=>gaugeLength[Math.round(turn/m.turns*(gaugeLength.length-1))]
  const cap={value:m.height}
  const mat=finish(stage,'wound-'+(cone?'spring':'powder'),{
    color:0xfafafa,metal:cone?.894:.118,rough:cone?.316:.35,
    options:{clearcoat:cone?.129:.54,clearcoatRoughness:cone?.246:.15,
      envMap:probe.texture,envMapIntensity:cone?1.031:.94},
    uniforms:{...reflect.uniforms,marking:{value:logo},platen:cap,where:{value:new T.Vector3(
      at(first),at(first-1.048),at(first+2.114))}},
    attributes:'attribute vec3 grain;attribute vec3 lapped;',
    varyings:'varying vec3 wireUv; varying vec3 sequence; varying vec3 loc;',
    vertex:'wireUv=grain;sequence=lapped;loc=position;',
    library:windingRay+'uniform sampler2D marking; uniform vec3 where; uniform float platen;',
    paint:`
      float s=wireUv.x;
      vec3 A=vec3(s,wireUv.yz*4.68);
      float u=wireUv.y,v=wireUv.z;
      vec4 bead=matter(A*2.103);
      vec4 dust=grit(A*9.33);
      vec4 haze=matter(A*.461);
      vec4 shot=grit(A*vec3(.056,15.48,15.48));
      float abrasion=smoothstep(.79,.906,dust.r*.48+.41*bead.r+.149*haze.x);
      float inside=1.-smoothstep(-.96,.012,wireUv.y);
      float bed=smoothstep(.597,1.,sequence.y);
      float lap=clamp(sequence.x,0.,1.);
      float endFace=1.-step(-.001,sequence.z);
      float grind=smoothstep(.003,.071,sequence.z)+endFace;
      float rub=smoothstep(.84,.985,abs(v));
      float fleck=smoothstep(.57,.821,.494*bead.b+.43*haze.g+.18*dust.g);
      float through=clamp(grind+smoothstep(.653,.844,.791*fleck+.238*shot.b+.114*bead.r)*rub,0.,1.);
      float uncoated=clamp(through+smoothstep(.73,.84,.524*bead.g+.371*shot.b+.105*haze.g)*.72+.68*abrasion,0.,1.);
      float streak=dot(shot.rg,vec2(.62,.38));
      vec3 metal=mix(vec3(.214,.206,.186),vec3(.699,.655,.573),.46+.27*haze.y+.21*shot.x+.233*grind);

      float height=0.;
      `+(cone?`
      float steel=.861+.103*bead.y+.094*haze.b;
      float heat=smoothstep(.13,.87,matter(A*vec3(.012,.079,.079)).y);
      vec3 film=mix(vec3(.325,.394,.456),vec3(.695,.658,.586),heat*.775);
      film*=steel*(.813+.167*streak+.069*dust.x);
      float smudge=smoothstep(.54,.813,.591*haze.g+.409*bead.w);
      vec3 steelColor=film*(1.-.38*smudge)+.124*fleck*vec3(.257,.19,.146);
      steelColor=mix(steelColor,metal,.54*through+.23*rub);
      diffuseColor.rgb=steelColor;
      metalAmount=.949-.152*smudge;
      surfaceRough=.204+.118*streak+.066*bead.g-.062*rub+.23*smudge;
      height=.0023*streak+.0036*bead.r+.0027*dust.g-.013*abrasion;
      `:`
      vec3 paint=vec3(.373,.0078,.0033)*(.892+.106*haze.x+.069*bead.b);
      paint+=vec3(.17,.006,.004)*smoothstep(.7,.884,bead.z)*.44;
      float grainT=.446*dust.z+.554*bead.y;
      vec2 pos=vec2((s-where.x)/47.,v*1.07)+.5;
      float logo=texture2D(marking,pos).r*smoothstep(.05,.549,u);
      float mark=s-where.y+v*.493+.69*grainT;
      float indexStrip=smoothstep(.69,.775,u+.057*grainT);
      float yellow=1.-smoothstep(2.78,3.33,abs(mark+4.76));
      float white=1.-smoothstep(2.,2.59,abs(mark-3.74));
      float dotMark=1.-smoothstep(2.,2.59,length(vec2(s-where.z,v*5.13-.45)));
      float chalk=clamp(indexStrip*(yellow+white+dotMark)+logo,0.,1.)*(.811+.161*grainT);
      vec3 inspection=mix(vec3(.934,.838,.66),vec3(.996,.601,.025),yellow);
      paint=mix(paint,inspection,chalk);
      paint=mix(paint,vec3(.089,.012,.007),.496*smoothstep(.696,.831,.437*haze.a+.563*bead.z));
      paint*=1.-.461*smoothstep(.583,.83,.47*haze.a+.48*shot.g)*rub;
      diffuseColor.rgb=mix(paint,metal,uncoated);
      surfaceRough=mix(.162+.088*haze.x+.06*grainT+.16*chalk,.3+.126*shot.b,uncoated);
      metalAmount=mix(.061,.882,uncoated);
      height=.006*bead.y+.0033*dust.w+.015*chalk+.018*haze.r-.054*uncoated;
      `)+`
      float marks=grit(loc*vec3(3.81,8.964,.192)).g;
      // The shear zone and the rough torn core of the cut have
      // different grain directions. The traces are in wire space.
      vec2 section=vec2(dot(vec2(u,v),vec2(.877,.469)),dot(vec2(u,v),vec2(-.469,.877)));
      float bristles=grit(vec3(section.x*3.1,section.y*33.2,s*.127)).x;
      float roughCut=turbulence(vec3(section*8.51,s*.013));
      float shear=smoothstep(-.255,-.136,section.y+.16*roughCut+.068*bristles);
      float polish=smoothstep(.82,.946,length(section)+.092*roughCut);
      vec3 rawFace=mix(vec3(.14,.117,.096),vec3(.754,.673,.586),
          .47*roughCut+.617*bristles-.156*shear+.236*polish);
      diffuseColor.rgb=mix(diffuseColor.rgb,rawFace,endFace);
      height+=grind*.009*marks;
      height=mix(height,.017*roughCut+.021*bristles-.028*shear+.004*dust.g,endFace);
      metalAmount=mix(metalAmount,.853+.113*bristles,endFace);
      surfaceRough=mix(surfaceRough,.273+.19*roughCut+.111*shear-.193*polish,endFace);
      surfaceRough+=grind*(.125*marks-.054);
      // Two neighbouring wire sections occlude a large fraction of
      // the hemisphere at the line of contact. Allow red interreflection.
      float mount=clamp(min(loc.y,platen-loc.y),0.,8.);
      float clearance=1.-.676*exp(-mount*.932)-.134*exp(-mount*.26);
      float occlusion=clamp(1.-.357*lap-.526*bed*bed,.078,1.)*(1.-.347*inside);
    `,
    normals:'normal=perturbHeight(-vViewPosition,normal,height);',
    post:`
      vec3 N=normalize((vec4(normal,0.)*viewMatrix).xyz);
      vec3 V=normalize(cameraPosition-loc);
      outgoingLight=returnLight(loc,V,N,outgoingLight,surfaceRough,metalAmount);
      outgoingLight=outgoingLight*clearance*occlusion+diffuseColor.rgb*(.119*lap+.03)*(1.-.72*bed);
    `
  })
  return {mat,cap,dispose(){logo.dispose()}}
}
// The first active turn bears directly on the table at all times.
export function makeCoil(stage,data){
  const {meta:m}=data,cone=m.cone
  ram(stage,m.die,0,cone?13.82:16.84,stage.rig.head,cone?86:29)
  const probe=shopProbe(stage,[0,m.height*.471,0],512)
  const reflect=wireRay(data.gaugeLength.length,m.wire,probe)
  const shader=surface(stage,data,probe,reflect)
  const seat=group(stage.rig.piece)
  const update=windingMesh(seat,data,shader.mat,reflect)
  const end=cone?{w:203,y:14.4,p:.427,yaw:.233}:{w:198,y:37.83,p:.147,yaw:-.538}
  const close=macro({width:cone?266:344,end:end.w,y:m.height*.507,low:end.y,
     pitch:cone?.244:.14,final:end.p,yaw:cone?-.194:-.255,turn:end.yaw,distance:cone?711:816,
     near:cone?36:32,range:[-.066,1.125]})
  return {centerOnSeat:false,height:m.height,radius:m.bottomRadius+m.wire*.7,minWidth:cone?.701:.47,headRadius:m.die,
    shot(s){
      const q=s.helix.travel
      const view=close({t:q})
      const target=Math.max(cone?12.1:5.8,.5*s.helix.cover+(cone?smooth(.36,1.,q)*7.8:.78))
      const dy=target-view.target[1]
      for(const p of [view.eye,view.target,view.focal])p[1]+=dy
      return view
    },
    draw(s){shader.cap.value=s.gap;update(s)},
    afterFrame(s){
      shader.cap.value=stage.rig.head.visible?s.nativeGap:1.e4
      reflect.set(shader.cap.value,m.die)
    },
    dispose(){reflect.dispose();shader.dispose();probe.dispose()}}
}
