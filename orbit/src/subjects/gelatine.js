import {T,group,mesh,lathe,geometry,box,combine,TAU,PI,torus,clamp} from '../../../src/core.js'
import {bevel,pin,socketTool} from '../../../src/rig/machine.js'
import {finish} from './matter.js'

// Place the scattering profile in material space and integrate optical
// depth along the refracted ray in the actual, deformed world volume.
// The far field is the shop probe. Local absorption includes other candy.
const mediumCode=`
  uniform highp sampler3D medium;
  uniform float floorY;
  uniform vec3 scaled;
  vec4 sampleMedium(vec3 p){
    vec3 u=vec3(p.x,p.y-floorY,p.z)*scaled+vec3(.5,0.,.5);
    return textureLod(medium,u,0.);
  }
  vec3 transmission(vec3 a,vec3 w,vec3 outward,vec3 ink,vec3 back,float direct,float grazing){
    vec3 extinction=clamp(vec3(.072)-.151*log(max(vec3(.002),ink)),.064,1.);
    vec4 close=vec4(0.),distant=vec4(0.);
    // Finer steps near the interface. Leave the absorption in that
    // layer to the exact surface dye rather than a voxel average.
    for(int j=0;j<10;j++)close+=sampleMedium(a+w*(float(j)*1.35+.85));
    close*=1.35;
    for(int j=0;j<6;j++)distant+=sampleMedium(a+w*(15.1+float(j)*4.55));
    distant*=4.55;
    vec3 k=mix(close.rgb,close.w*extinction,.739)*.426;
    vec3 inner=exp(-k-vec3(.017*close.w));
    vec3 farther=exp(-.212*distant.rgb-.023*distant.w);
    vec3 key=normalize(vec3(-.68,.67,.36)+.89*outward);
    vec4 shadow=sampleMedium(a+3.6*outward)*2.+
       sampleMedium(a+6.7*key)*3.7+sampleMedium(a+12.3*key)*7.9+sampleMedium(a+17.2*key)*6.9;
    vec3 incident=exp(-.226*shadow.rgb-.083*shadow.w);
    vec3 rim=pow(ink,vec3(.587))*(.013+.078*pow(grazing,1.93));
    vec3 core=pow(ink,vec3(1.041))*(.038+.637*direct)*(.123+.877*incident);
    vec3 scattering=(core+rim)*(.71+.192*smoothstep(1.,12.,close.w));
    vec3 transmitted=(.048+min(vec3(3.4),back)*.92)*inner*farther;
    transmitted+=inner*(.63+.431*direct)*(.081+.919*farther)*pow(ink,vec3(.453));
    // Light scattered from behind as a function of the local path and
    // the room it can see on the far side of the sample.
    vec3 bounce=pow(max(ink,vec3(.0001)),vec3(.874))*
       exp(-.132*shadow.rgb-.045*shadow.w)*exp(-.059*close.w-.016*distant.w);
    return scattering+transmitted+(.106+.736*pow(1.-direct,1.45))*bounce;
  }
`
export function sugar(stage,probe,dye,medium=null){
  const strand=!!dye,flavoured=!!medium
  const key=strand?'spun-sugar':flavoured?'moulded-gel':'jelly-stock'
  return finish(stage,key,{
    rough:.194,options:{ior:1.44,clearcoat:strand?.146:.28,clearcoatRoughness:.151},
    uniforms:{storefront:{value:probe.texture},...(medium?.uniforms||{}),...(strand?{ribbons:{value:dye},OUTLET:{value:medium.outlet}}:{})},
    attributes:'attribute vec3 colour;attribute vec3 sugarCoord;',
    varyings:'varying vec3 gel,flavour,locus;',
    vertex:'gel=sugarCoord;flavour=colour;locus=position;',
    library:'uniform samplerCube storefront;\n'+(medium?mediumCode:'')+(strand?'uniform highp sampler2DArray ribbons;uniform float OUTLET;':''),
    paint:`
      vec4 acid=matter(gel*1.387);
      vec4 roughSkin=grit(gel*5.269);
      float air=smoothstep(.791,.934,acid.x*.62+.49*acid.z);
      float tiny=smoothstep(.792,.938,roughSkin.x*.639+roughSkin.w*.476);
      float cloud=turbulence(gel*.391);
      ${strand?`
      vec3 axial=gel*vec3(1.13,1.13,.063);
      vec4 pulled=matter(axial);
      float filament=grit(axial*2.783).g;
      float striation=.73*pulled.g+.27*filament;
      vec2 track=flavour.xy+vec2(.008*(acid.w-.5)+.032*(cloud-.5)+.069*(pulled.b-.5),.0023*(cloud-.5)+.033*(pulled.a-.5)+.013*(filament-.5));
      vec3 coreInk=texture(ribbons,vec3(flavour.xy,flavour.z)).rgb;
      vec3 surfaceInk=texture(ribbons,vec3(track,flavour.z)).rgb;
      vec3 ink=pow(max(vec3(.017),mix(surfaceInk,coreInk,.27)),vec3(2.14));
      ink=mix(ink,vec3(dot(ink,vec3(.267,.559,.174))),.091);
      ink*=vec3(.926,.811,.767);
      air*=.35;tiny*=.24;
      `:`
      vec3 ink=flavour;
      float striation=cloud;
      `}
      ink=mix(ink,vec3(.72),tiny*.07+air*.054);
      surfaceRough=.104+.092*roughSkin.z+.074*cloud+.083*air+.063*(striation-.5);
      diffuseColor.rgb=ink*(.012+.033*cloud);
      float pitted=.029*air-.008*tiny+.038*cloud+.0082*acid.r+.0027*roughSkin.x+.009*striation;
    `,
    normals:'normal=perturbHeight(-vViewPosition,normal,pitted);',
    post:`
      vec3 Vg=normalize(vViewPosition);
      float glancing=clamp(dot(Vg,normal),.04,1.);
      vec3 d=normalize((vec4(refract(-Vg,normal,.695),0.)*viewMatrix).xyz);
      vec3 Ngel=normalize((vec4(normal,0.)*viewMatrix).xyz);
      float direct=clamp(.45-.34*Ngel.x+.34*Ngel.y+.279*Ngel.z,.083,1.);
      vec3 back=textureLod(storefront,d,2.754).rgb;
      ${medium?`
      vec3 transport=transmission(locus,d,Ngel,ink,back,direct,1.-glancing);
      `:`
      vec3 pass=pow(max(vec3(.0001),ink),vec3(.985+.212*cloud));

      vec3 transport=pass*(.168+.317*min(vec3(2.),sqrt(back))+.867*direct);
      transport+=pow(ink,vec3(.619))*(.072+.123*(1.-glancing));
      `}
      vec3 inspect=normalize((vec4(reflect(-Vg,normal),0.)*viewMatrix).xyz);
      vec3 glitter=min(vec3(5.),textureLod(storefront,inspect,1.419+surfaceRough*5.).rgb);
      float edge=pow(1.-glancing,4.);
      float under=.57+.43*smoothstep(.01,3.71,locus.y);
      transport*=under*(.793+.298*cloud)*(.896-.39*edge);
      ${strand?`
      // Absorption on the path to the die and the light through an
      // adjoining ribbon. Small air cells are elongated by the draw.
      vec3 toward=normalize(vec3(-.61,1.,.15)+.28*Ngel);
      float gelOverlap=.19*sampleMedium(locus+Ngel*2.97).w+
                    .37*sampleMedium(locus+toward*5.11).w+
                    .33*sampleMedium(locus+toward*8.24).w;
      float ceiling=1.-smoothstep(.1,11.,OUTLET-locus.y);
      float ambient=clamp(1.-.82*gelOverlap-.54*ceiling,.219,1.);
      // Project the refracted ray into the local dye sheet. Sample at
      // two separate depths, with an unbroken absorption gradient across
      // the azimuth wrap. The cap tapers into a single point.
      vec3 dxL=dFdx(locus),dyL=dFdy(locus);
      vec3 lx=cross(dyL,Ngel),ly=cross(Ngel,dxL);
      float detL=dot(dxL,lx);
      vec2 du=(dFdx(flavour.xy)*dot(d,lx)+dFdy(flavour.xy)*dot(d,ly))*sign(detL)/max(.000004,abs(detL));
      du=clamp(du,vec2(-.042,-.015),vec2(.042,.015));
      vec3 midInk=texture(ribbons,vec3(track+du*1.47,flavour.z)).rgb;
      vec3 farInk=texture(ribbons,vec3(flavour.xy+du*4.2,flavour.z)).rgb;
      vec3 path=pow(max(vec3(.047),midInk*farInk),vec3(.44));
      vec3 sideLight=textureLod(storefront,normalize(d+Ngel*.27),4.71).rgb;
      vec3 filtered=min(vec3(2.25),sideLight)*path*ink;
      float lateral=clamp(.63*direct+.37*abs(dot(Ngel,d)),.0,1.);
      float roundness=pow(1.-glancing,.94);
      vec4 bubbles=matter(axial*vec3(1.712,1.712,11.2));
      float rim=smoothstep(.859,.987,bubbles.g*.69+.41*bubbles.r);
      // Material-space inclusions under a refracting skin. Each of the
      // two depths has its own angular offset and optical thickness.
      // Cell centres have a margin large enough to avoid hard seams.
      float voidCore=0.,voidGlint=0.;
      vec3 ggX=dFdx(gel),ggY=dFdy(gel);
      vec3 bend=(ggX*dot(d,lx)+ggY*dot(d,ly))*sign(detL)/max(.000004,abs(detL));
      vec3 light=normalize(vec3(-.71,.64,.4));
      vec3 axisL=(ggX*dot(light,lx)+ggY*dot(light,ly))*sign(detL)/max(.000004,abs(detL));
      axisL*=inversesqrt(max(.04,dot(axisL,axisL)));
      for(int v=0;v<2;v++){
        vec3 p=(gel+clamp(bend,vec3(-.71),vec3(.71))*(.31+.681*float(v)))*vec3(1.31,1.31,.684)+vec3(float(v)*16.48);
        vec3 pc=floor(p);
        vec4 rnd=textureLod(mottled,(pc+.5)/72.,0.);
        vec3 b=fract(p)-vec3(.5)-(rnd.rgb-.5)*.38;
        float size=.047+.187*pow(rnd.w,7.);
        float distanceP=length(b);
        float aa=clamp(.62*length(fwidth(p)),.027,.226);
        float trace=(1.-smoothstep(size-aa,size+aa,distanceP))*smoothstep(.69,.853,rnd.w);
        float edgeP=clamp(distanceP/size,.0,1.);
        float flare=pow(max(.0,dot(b,axisL)/max(.001,distanceP)),4.);
        voidCore+=trace;
        voidGlint+=trace*(.057+.173*edgeP*edgeP+.534*flare)/(1.+float(v));
      }
      transport*=ambient*(.324+.179*striation+.063*glancing)*(.569+.73*path);
      transport+=ambient*(.054+.571*roundness)*filtered;
      transport+=ambient*path*(.113+.197*lateral)*pow(ink,vec3(1.08-.62*roundness));
      transport*=1.-.224*voidCore;
      transport+=rim*(.036+.154*bubbles.a)*ambient;
      transport+=voidGlint*ambient*(.27+.46*ink);
      transport+=.097*pow(ink,vec3(.36))*pow(1.-glancing,2.3)*ambient;
      outgoingLight*=.59+.41*ambient;
      `:''}
      outgoingLight+=transport*(1.-.146*air-.153*tiny);
      outgoingLight+=glitter*(.023+.491*edge)+vec3(.192,.177,.161)*air*(.034+.341*roughSkin.z);
    `
  })
}
function sleeve(stage,root,r,h,at,probe){
  const lens=finish(stage,'acrylic-sleeve',{
    options:{transparent:true,depthWrite:false,opacity:.33,ior:1.492},rough:.142,
    uniforms:{storefront:{value:probe.texture}},
    varyings:'varying vec3 wall;',
    vertex:'wall=position;',
    library:'uniform samplerCube storefront;',
    paint:`
      vec3 p=wall;
      vec4 d=grit(p*vec3(4.23,.431,4.23));
      float hair=smoothstep(.792,.947,d.x*.58+d.y*.526);
      float fog=turbulence(p*.394);
      surfaceRough=.092+.071*d.z+.14*hair;
      diffuseColor.rgb=vec3(.034,.041,.048);
    `,
    normals:'normal=perturbHeight(-vViewPosition,normal,.013*hair+.0041*fog);',
    post:`
      vec3 v=normalize(vViewPosition);
      vec3 dir=reflect(-v,normal);
      dir=normalize((vec4(dir,0.)*viewMatrix).xyz);
      // Round-off at a normal incidence must not put a fractional power outside its domain.
      float cosA=saturate(abs(dot(normal,v)));
      float F=.039+.911*pow(1.-cosA,4.31);
      vec3 refl=textureLod(storefront,dir,.91+2.*fog).rgb;
      float spot=smoothstep(.48,3.,length(refl));
      float a=clamp(.031+F*.73+.077*spot+.061*hair,.03,.92);
      outgoingLight=refl*vec3(.87,.959,1.)*(F/a)*.94+vec3(.007,.043,.049)*(.713+.391*fog);
      diffuseColor.a=a;
    `
  })
  lens.userData.noOcclusion=true
  const shape=lathe(root,[[r,0],[r+3.12,0],[r+3.63,.51],[r+3.63,h-.54],[r+3.2,h-.13],[r+.46,h],[r,h-.46],[r,0]],lens,0,at,0,224)
  shape.castShadow=false;shape.renderOrder=3
  return shape
}
function ring(x,z,r,n,flip=false){
  const pts=[]
  for(let j=0;j<n;j++){
    const a=j*TAU/n*(flip?-1:1)
    pts.push(new T.Vector2(x+r*Math.cos(a),-z+r*Math.sin(a)))
  }
  return pts
}
// An actual machined hole for each strand. The solid insert can be
// inspected from beneath the press without a mask or hidden bottom.
function grate(root,m,meta){
  const {plate:Y,ports,land:h,die}=meta
  const A=die+9.724,n=66,w=.598
  const p=[],f=[],uv=[]
  for(const top of [false,true]){
    const outer=ring(0,0,A,224),tunnels=ports.map(o=>ring(o.x,o.z,o.hole+w,n,true))
    const offset=p.length/3
    const tris=T.ShapeUtils.triangulateShape(outer,tunnels)
    for(const list of [outer,...tunnels])for(const a of list){
      p.push(a.x,top?Y:Y-h,-a.y)
      uv.push(.5+a.x/138,.5+a.y/138)
    }
    for(const [a,b,c] of tris)f.push(offset+(top?a:c),offset+b,offset+(top?c:a))
  }
  mesh(root,geometry(p,f,uv),m.lathe)
  lathe(root,[[A,Y-h],[A+.831,Y-h+.591],[A+.831,Y-.591],[A,Y]],m.lathe,0,0,0,224)
  for(const o of ports){
    const r=o.hole
    lathe(root,[[r+w,Y],[r+.291,Y-.11],[r+.051,Y-.411],[r,Y-w],[r,Y-h+w],[r+.148,Y-h+.149],[r+w,Y-h]],m.silver,o.x,0,o.z,n)
  }
  torus(root,A+.737,.196,m.black,Y-h*.613)
  torus(root,A+.812,.116,m.zinc,Y-h*.69)
}
export function extruder(stage,meta,probe){
  const {piece,head,m}=stage.rig
  const {plate:y,die:r,height,land}=meta
  const mount=group(piece),up=group(mount),heightGlass=height-y+9.36
  const stem=height-y+28.941
  const piston=group(head)
  bevel(piston,r-.112,12,m.lathe,0,6,0,.842,188)
  torus(piston,r-.26,.312,m.seam,3.29)
  torus(piston,r-.26,.317,m.bronze,4.43)
  torus(piston,r-.26,.311,m.rubber,9.423)
  socketTool(piston,m,12,19.47,stem,83.61)
  const cradle=group(mount),legs=[]
  grate(cradle,m,meta)
  // A bridge on two feet outside the furthest travel of a strand.
  for(const s of [-1,1]){
    const side=group(mount)
    legs.push({mesh:side,sign:s})
    const x=s*109.87
    box(side,68.,land-1.118,28.13,m.barrel,s*78.46,y-.5*land,0,1.14)
    bevel(side,11.83,y-land+1.18,m.lathe,x,(y-land+1.18)*.5,0,.831,80)
    bevel(side,17.73,5.17,m.black,x,2.59,0,.861,80)
    bevel(side,9.39,8.69,m.black,x,y-.49,0,.589,80)
    pin(side,m,5.59,x,y+3.86,0)
    torus(side,11.809,.269,m.zinc,y-land-6.156,x,0)
    torus(side,11.829,.142,m.seam,y-land-8.16,x,0)
    torus(side,11.826,.169,m.zinc,8.616,x,0)
    combine(side)
  }
  for(const Y of [y+.88,y+heightGlass-1.2]){
    lathe(up,[[r,Y-1.06],[r+5.83,Y-1.06],[r+5.991,Y-.86],[r+5.991,Y+1.14],[r+5.71,Y+1.331],[r,Y+1.331],[r,Y-1.06]],m.chrome,0,0,0,224)
    torus(up,r+5.916,.181,m.seam,Y+.302)
  }
  for(let j=0;j<8;j++){
    const theta=TAU*j/8,x=Math.sin(theta)*(r+6.143),z=Math.cos(theta)*(r+6.143)
    pin(up,m,1.66,x,y+.821,z)
  }
  combine(cradle);combine(up)
  sleeve(stage,up,r,heightGlass,y,probe)
  return {mount,up,legs}
}
