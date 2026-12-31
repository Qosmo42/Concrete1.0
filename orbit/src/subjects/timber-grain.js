import {finish} from './matter.js'
import {T} from '../../../src/core.js'

// An annual band is a volume in the original uncut billet. It crosses a
// crack, turns around a branch, and continues on the sawn ends. Work in
// material space throughout so the grain cannot swim on a moving piece.
const growth=`
uniform vec4 aging;
uniform vec4 grainTime;
float brush(float a,float limit){
  float b=max(.008,limit*.48);
  return smoothstep(-b,b,a);
}
float sharp(float x,float width){
  return 1.-smoothstep(.24,.84,abs(width*x));
}
float wedgeScar(vec2 p,vec2 d,float phase){
  vec2 n=vec2(d.y,-d.x);
  float t=dot(p,d);
  float k=dot(n,p)+.324*sin(.713*t+phase)+.116*cos(2.37*t+.327);
  return (1.-smoothstep(.062,.163,abs(k)))*smoothstep(1.,17.,t)*smoothstep(3.,14.,48.-t);
}
vec3 cambium(vec3 p){
  return vec3(p.x+aging.y+.026*p.y+.45*cos(.063*p.y-.73),p.y,
              p.z+aging.z-.031*p.y+.41*sin(.067*p.y));
}
`
const anatomy=`
  vec3 p=fell;
  bool birch=aging.w>.5;
  bool sawn=grain.w>.5&&grain.w<2.5;
  bool split=grain.w>2.5;
  float bark=1.-step(.5,grain.w);
  vec3 O=cambium(p);
  float distanceToEdge=grain.x;
  vec4 fields=matter(O*vec3(.151,.045,.151));
  vec4 grainDust=grit(p*vec3(6.2,3.111,6.2));
  vec4 splinter=matter(p*vec3(1.33,.139,1.33));
  vec4 pith=matter(O*vec3(.064,.019,.064));
  float stain=.422*fields.y+.327*pith.y+.19*splinter.x+.061*grainDust.z;
  float lean=length(O.xz);
  vec2 radial=O.xz/max(.026,lean);
  vec2 branch0=vec2(.934,.357);
  vec2 branch1=vec2(-.247,.969);
  float track0=dot(p.xz,branch0),track1=dot(p.xz,branch1);
  vec2 b0=vec2(dot(p.xz,vec2(-branch0.y,branch0.x)),p.y-47.-.301*track0);
  vec2 b1=vec2(dot(p.xz,vec2(-branch1.y,branch1.x)),p.y-32.-.312*track1);
  b1.x+=.217*b1.y+2.94*(fields.b-.5)+1.38*(splinter.x-.5);
  b1.y+=.37*b1.x+1.24*(fields.y-.5);
  if(birch)b1=vec2(b1.x*1.77,sign(b1.y)*pow(abs(b1.y),.807));
  vec2 branch=length(b0)<length(b1)?b0:b1;
  float axial=length(b0)<length(b1)?track0:track1;
  float nearKnot=smoothstep(-5.,18.,axial);
  float ks=length(b0)<length(b1)?1.:.72;
  float ringK=length(branch*vec2(1.24,.87))+.743*fields.g+.273*splinter.a-.103*axial;
  float knot=nearKnot*(1.-smoothstep(3.27*ks,4.93*ks,ringK));
  float divert=nearKnot*9.2*exp(-max(0.,ringK)*.152)*ks;
  float r=lean+.025*O.x*O.z/max(5.,lean)-divert;
  r+=3.07*(pith.z-.5)+.646*(fields.y-.5)+.191*(splinter.r-.5);
  r+=.033*(O.x*radial.x-O.z*radial.y)+.288*cos(.239*r+.47*radial.y);
  float age=r*(birch?.608:.356)+.132*sin(r*.88)+.39*sin(.246*r+1.733)+.37*sin(.116*r);
  float u=fract(age);
  float sampling=length(vec2(dFdx(age),dFdy(age)));
  float pattern=1.-smoothstep(.106,.91,sampling);
  float endwood=smoothstep(.621,.904,u)*(1.-smoothstep(.932,.999,u));
  float autumn=mix(.177,endwood,pattern);
  vec4 band=grit(vec3(age*.846,0.,0.));
  vec3 grainAxis=vec3(O.x+.023*O.y,O.y,O.z+.017*O.y);
  vec4 fibre=matter(grainAxis*vec3(3.41,.067,3.41));
  float cells=.291*grainDust.w+.213*splinter.a+.496*fibre.y;
  float holes=smoothstep(.682,.921,cells);
  float hair=.42*splinter.g+.31*grainDust.r+.27*fibre.w;
  float sap=smoothstep(.46,.941,lean/46.+.061*stain-.19*divert);
  vec3 sand=birch?vec3(.754,.543,.328):vec3(.862,.555,.238);
  vec3 heart=birch?vec3(.506,.264,.137):vec3(.493,.195,.065);
  vec3 core=mix(heart,sand,.144+.756*sap+.13*stain);
  core*=.779+.199*band.x+.294*stain+.134*cells;
  core*=1.-(birch?.25:.449)*autumn-.142*pattern*u-.24*holes;
  core*=.901+.157*hair+.061*fibre.r;
  float rayPhase=atan(O.z,O.x)*591.548+.193*splinter.g+.084*fibre.y;
  float ray=pow(max(0.,sin(rayPhase)),12.)*smoothstep(.0,.39,splinter.a);
  core+=vec3(.12,.073,.047)*ray*(1.-smoothstep(.381,3.81,fwidth(rayPhase)));
  vec3 burl=mix(vec3(.084,.026,.011),vec3(.347,.124,.042),.324+.207*sin(3.48*ringK)+.274*fields.w+.226*grainDust.b);
  core=mix(core,burl,knot);
  core*=1.-.44*nearKnot*(1.-smoothstep(.058,.49,abs(ringK-4.98*ks)));
  core*=1.-.663*(1.-smoothstep(.418,1.42,r+.14*stain));
  // Circumferentially continuous bark, including the cambium under it.
  float shell=(birch?1.404:2.701)+1.238*(grain.z-.47)+.876*(fields.z-.5)+.237*grainDust.x;
  float underside=1.-smoothstep(shell-.133,shell+.08,distanceToEdge);
  float orange=1.-smoothstep(.13,.73,abs(distanceToEdge-shell-.347));
  core=mix(core,vec3(.97,.716,.406),.767*orange);
  vec4 skin=matter(p*vec3(.318,.128,.318));
  vec4 plates=grit(p*vec3(.921,.236,.921));
  vec4 rough=grit(p*vec3(2.32,.466,2.32));
  float height=.017*hair+.027*stain-.031*holes-.013*autumn;
  float lightness=1.;
  surfaceRough=.577+.182*hair;
  if(sawn){
    // Parallel kerf scratches with slight sweep across the blade.
    float line=p.z+.13*p.x-.00161*p.x*p.x+.069*fields.a+.036*splinter.a;
    vec4 fine=grit(vec3(p.x*.126,line*6.16,3.61));
    vec4 cut=grit(vec3(p.x*.059,line*1.364,17.8));
    float groove=.46*fine.g+.27*fine.r+.27*cut.r;
    float crack=max(wedgeScar(O.xz,vec2(.774,.633),.13),wedgeScar(O.xz,vec2(-.953,.303),1.9));
    crack=max(crack,wedgeScar(O.xz,vec2(.091,-.996),2.714)*(1.-smoothstep(20.,25.,lean)));
    float bands=.43*cut.b+.221*grainDust.g+.269*fine.a+.196*fields.z;
    core*=.632+.336*groove+.273*cut.x-.741*crack;
    core=mix(core,vec3(.096,.053,.032),smoothstep(.617,.891,bands)*.719);
    core*=vec3(.917,.863,.832);
    core+=vec3(.091,.093,.078)*(fields.a+fine.b-.96);
    core*=1.-.139*autumn;
    core=mix(core,vec3(.041,.018,.005),.23*holes);
    core=mix(core,vec3(.076,.036,.011),.16*autumn*(1.-u));
    float oxid=.49*stain+.28*pith.r+.23*splinter.y;
    core=mix(core,vec3(.553,.362,.212),smoothstep(.36,.69,oxid)*.348);
    float scuff=min(abs(p.x),birch?abs(p.z):999.);
    float damage=(1.-smoothstep(.16,1.11,scuff+.313*fields.w))*smoothstep(.0,.36,grainTime.x);
    core*=1.-.42*damage;
    height+=.069*groove+.024*cut.a-.095*crack-.032*damage;
    surfaceRough=.593+.21*groove;
  }
  if(split){
    // More light penetrates the cleft locally as the fibres part.
    float f=clamp((p.y/aging.x-1.+grainTime.y)/max(.00013,grainTime.y),0.,1.);
    float space=grainTime.x*27.*f*f+grainTime.z*77.;
    float west=1.-smoothstep(.0,1.97,max(0.,space));
    float turning=(1.-smoothstep(0.,1.,max(0.,space)/24.));
    float rawDepth=smoothstep(0.,17.,distanceToEdge)*smoothstep(0.,14.,aging.x-p.y);
    lightness=clamp(1.-.44*west-(.526+.319*rawDepth)*turning,.029,1.);
    lightness*=.817+.183*stain;
    vec4 shreds=grit(p*vec3(7.011,.116,7.011));
    float lift=.357*splinter.y+.273*fibre.x+.237*shreds.g+.133*shreds.w;
    float torn=smoothstep(.598,.846,lift);
    float sunward=smoothstep(.271,.74,splinter.y);
    core=mix(core,sand,.249+.22*sunward+.237*lift)*(.789+.487*lift-.211*holes);
    core+=vec3(.19,.161,.061)*torn;
    float polish=smoothstep(aging.x-15.,aging.x,p.y+fields.r*3.);
    core*=1.-.367*polish*(.413+.36*shreds.r);
    height+=.129*lift+.052*torn-.136*holes;
    surfaceRough=.891-.29*polish;
  }
  float well=shadowed.x;
  float shade=mix(.249,1.041,pow(clamp(1.-well*1.094,0.,1.),1.54));
  float tint=clamp((.521*shadowed.z+.479*shadowed.y-.5)*1.49,-.61,.46);
  if(split){
    core*=.951+tint*.647;
    core=mix(core,core*vec3(.652,.418,.286),.776*smoothstep(.327,.704,well-.281*tint));
    float tongue=grit(vec3(grainAxis.x*2.871,grainAxis.y*.014,grainAxis.z*2.871)).g;
    core*=.789+.47*tongue;
    height+=.039*shadowed.y;
    lightness*=.083+shade*.937;
  }
  vec3 leather;
  float amplitude;
  float crevice=grain.y;
  if(birch){
    // Lenticels and fine paper layers run around the trunk.
    vec2 wrap=vec2(atan(p.z,p.x)*48.,p.y);
    float h=p.y+.412*sin(wrap.x*.119+.407)+1.351*(pith.x-.5)+.57*(skin.w-.5);
    vec4 scale=grit(vec3(wrap.x*.169,h*2.141,9.31));
    vec4 flap=matter(vec3(wrap.x*.104,h*.51,1.127));
    vec4 ink=matter(p*.139);
    float jet=.417*scale.y+.184*flap.a+.154*grainDust.g+.214*crevice+.16*scale.a;
    // Black birch scars have torn upper and lower edges. Narrow
    // lenticels disappear underneath the last opened layer.
    float cloak=.452*ink.a+.367*skin.b+.14*fibre.y+.183*pith.b;
    float gouge=.539*flap.r+.319*scale.g+.216*fields.r-.119*rough.r;
    float rimArea=nearKnot*length(branch*vec2(1.326-.154*sin(.19*branch.y),.629));
    float raw=nearKnot*(1.-smoothstep(5.4*ks,8.3*ks,rimArea+2.51*fields.r+.84*plates.z));
    float wound=raw*smoothstep(.214,.493,cloak+flap.b*.103);
    float peel=clamp(smoothstep(.672,.783,jet)+smoothstep(.385,.588,crevice),0.,1.);
    float dark=smoothstep(.538,.761,.537*ink.w+.34*pith.z+.197*fields.w);
    float ash=smoothstep(.476,.744,.337*flap.x+.256*fields.r+.43*stain);
    leather=mix(vec3(.387,.304,.241),vec3(.87,.829,.727),.28+.683*ash+.264*fields.w);
    leather=mix(leather,vec3(.129,.062,.031),.681*dark+.169*crevice);
    leather=mix(leather,vec3(.038,.019,.014),peel*(.779+.298*scale.b));
    leather*=.741+.267*scale.y+.189*skin.x+.081*grainDust.b;
    float rift=nearKnot*(1.-smoothstep(.33,1.74,abs(length(branch*vec2(1.39,.967))+1.762*skin.b-5.24*ks)));
    float crust=smoothstep(.481,.796,cloak*.66+.495*gouge+.074*flap.z);
    leather=mix(leather,vec3(.354,.191,.091),.483*wound+.271*crust);
    leather=mix(leather,vec3(.049,.024,.012),clamp(.912*rift+.51*knot+.617*wound*flap.a,0.,.97));
    leather=mix(leather,vec3(.856,.78,.62),.436*smoothstep(.711,.862,gouge));
    leather*=1.-.263*dark-.141*plates.z;
    float paperLayer=.384*fields.x+.223*skin.w+.373*flap.g+.128*plates.b;
    leather=mix(leather,vec3(.81,.774,.725),.461*smoothstep(.306,.792,paperLayer)*(1.-peel)*(.7+.33*scale.g));
    leather*=1.-.72*smoothstep(.628,.812,.44*grainDust.g+.29*scale.r+.248*ink.y+.211*flap.g)*(.37+.61*dark);
    amplitude=.144*scale.g+.071*rough.x-.194*peel+.135*flap.r;
  }else{
    float cut=.706*crevice+.178*skin.r+.161*plates.r;
    float line=smoothstep(.491,.743,cut);
    float raised=smoothstep(.37,.741,.39*grain.z+.43*skin.a+.17*rough.z);
    float ash=smoothstep(.478,.717,.329*pith.x+.31*fields.a+.226*plates.r+.243*skin.y);
    float smoothBark=smoothstep(.651,.83,.38*plates.z+.34*rough.r+.28*grainDust.w);
    float exposed=smoothstep(.591,.701,.41*fields.r+.268*pith.w+.156*stain+.244*rough.z);
    leather=mix(vec3(.148,.057,.017),vec3(.334,.129,.039),.763*raised+.197*skin.w);
    leather=mix(leather,vec3(.327,.269,.207),.738*ash);
    leather=mix(leather,vec3(.572,.215,.049),exposed*.647);
    leather*=.438+.327*plates.r+.41*rough.x+.322*grainDust.r+.152*raised;
    leather*=1.-.438*smoothBark;
    leather=mix(leather,vec3(.013,.005,.002),line*.918+.09*crevice);
    leather*=.667+.522*grain.z;
    vec3 anis=vec3(.487*p.x,.212*p.y,.487*p.z);
    float crinkle=grit(1.081*anis+vec3(skin.y,fields.a,fields.b)).a;
    float relief=.731*stain+.579*crinkle+.174*grainDust.r-.168*skin.a;
    float downcut=(1.-smoothstep(.012,.071,abs(relief-.513)))*smoothstep(.159,.43,grain.z);
    float scab=smoothstep(.502,.697,.58*rough.a+.317*grainDust.b+.196*plates.z);
    float damp=smoothstep(.343,.734,.31*pith.b+.381*fields.z+.278*skin.a+.128*rough.z);
    float peeling=.704*plates.b+.503*rough.r-.14*skin.b;
    leather=mix(leather,vec3(.162,.105,.074),.312);
    leather*=.47+.611*grain.z-.422*downcut;
    leather*=1.-.646*scab-.061*grainDust.x;
    leather+=vec3(.132,.079,.023)*smoothstep(.631,.86,peeling)*(.29+.68*(1.-crevice));
    leather=mix(leather,vec3(.132,.112,.104),damp*.61);
    leather=mix(leather,vec3(.136,.061,.028),.381*raised);
    float collar=nearKnot*(1.-smoothstep(.21,1.42,abs(ringK+.973*fields.z-.83*axial*.032-5.*ks)));
    leather=mix(leather,burl*.428,knot*.833);
    leather*=max(.061,.949-.54*collar*clamp(.283+1.43*rough.a,0.,1.));
    leather*=1.+.31*tint*shadowed.y;
    leather+=vec3(.061,.073,.049)*smoothstep(.661,.781,.313*grainDust.b+.419*rough.a+.213*stain+.12*fields.z);
    leather*=.36+.759*grainDust.b+.363*skin.z;

    amplitude=.234*plates.x+.073*rough.w+.057*grainDust.z-.115*downcut-.238*line+.137*raised-.14*smoothBark;
  }
  leather=mix(vec3(.17,.079,.028)*(.44+.927*hair),leather,bark);
  float dry=birch?.31:.92;
  leather*=mix(1.,.115+.937*shade,dry*bark);
  leather*=mix(1.,.421+.641*shade,underside*(1.-bark));
  leather*=.866+tint*.692;
  height=mix(height,amplitude,underside);
  diffuseColor.rgb=mix(core,leather,underside);
  surfaceRough=mix(surfaceRough,.721+.211*skin.g,underside);
`
export function annualRings(stage,m){
  const state=new T.Vector4()
  const aging=new T.Vector4(m.height,m.white?3.51:-2.348,m.white?-3.86:3.23,m.white?1:0)
  const mat=finish(stage,'split-grain-1',{
    metal:0,rough:.713,options:{ior:1.421},
    attributes:'attribute vec3 original;attribute vec3 pore;attribute vec4 wood;',
    varyings:'varying vec3 shadowed;varying vec3 fell; varying vec4 grain;',
    vertex:'shadowed=pore;fell=original;grain=wood;',
    uniforms:{grainTime:{value:state},aging:{value:aging}},
    library:growth,paint:anatomy,
    normals:'normal=perturbHeight(-vViewPosition,normal,height);',
    post:'outgoingLight*=lightness;'
  })
  function update(f){state.set(f.depth,f.growth,Math.max(0,f.t-m.start)*4.,f.gap)}
  return {mat,update}
}
