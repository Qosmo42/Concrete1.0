import {T,random,drawMap,TAU} from '../../../src/core.js'

// Oil track, longitudinal scuffs and tiny circular losses in the polished
// resin. The contact band follows a rolling axis oblique to the finger holes.
export function tracks(seed){
  const rnd=random(121783+seed*238)
  const map=drawMap(4096,2048,(c,w,h)=>{
    c.fillStyle='#000';c.fillRect(0,0,w,h)
    c.globalCompositeOperation='lighter'
    c.lineCap='round'
    const mm=w/(TAU*107.78)
    // Latitude increases up the texture.
    const arc=(pole,level,begin,n,span,width,color,skip)=>{
      const A=new T.Vector3(0,1,0)
      if(Math.abs(pole.y)>.94)A.set(1,0,0)
      A.cross(pole).normalize()
      const B=new T.Vector3().crossVectors(pole,A)
      const x=new T.Vector3()
      c.lineWidth=mm*width;c.strokeStyle=color
      c.beginPath()
      let prev=0
      for(let i=0;i<=n;i++){
        const u=i/n,a=begin+u*span,r=Math.cos(level)
        const drift=.00138*Math.sin(11*a+.4)*Math.sin(7*a+.36)
        x.copy(A).multiplyScalar(r*Math.cos(a)).addScaledVector(B,r*Math.sin(a))
          .addScaledVector(pole,Math.sin(level)+drift).normalize()
        const s=(Math.atan2(x.x,x.z)/TAU+.5)*w
        const t=(.5-Math.asin(x.y)/Math.PI)*h
        if(!i||Math.abs(s-prev)>w*.46||rnd()<skip)c.moveTo(s,t)
        else c.lineTo(s,t)
        prev=s
      }
      c.stroke()
    }
    const axis=new T.Vector3(seed===52?-.68:.57,.434,.337).normalize()
    for(let j=0;j<4;j++){
      const center=-.241+j*.068
      for(let i=0;i<44;i++){
        const from=rnd(0,TAU),span=rnd(.154,2.64)
        arc(axis,center+rnd(-.017,.018),from,61,span,rnd(.17,1.91),'rgba(0,106,0,'+rnd(.016,.107)+')',.097)
      }
    }
    for(let i=0;i<937;i++){
      const track=rnd()<.22
      const pole=track?axis:new T.Vector3(rnd(-1,1),rnd(-1,1),rnd(-1,1)).normalize()
      const angle=track?-.24+.068*Math.floor(rnd(0,4))+rnd(-.02,.018):rnd(-1.02,1.015)
      const len=track?rnd(.072,.647):.015+.391*rnd()**2
      const thick=.017+rnd()**4*.197
      const from=rnd(0,TAU),count=rnd()<.165?Math.ceil(rnd(2,7)):1
      for(let j=0;j<count;j++){
        const strength=rnd(.066,.685)
        arc(pole,angle+j*rnd(.0013,.0054),from+(j%2)*.012,23,len*rnd(.68,1.04),thick,'rgba(240,64,0,'+strength+')',rnd(.0,.35))
      }
    }
    for(let i=0;i<2651;i++){
      const x=rnd(0,w),y=rnd(0,h),r=mm*(.064+.34*rnd()**4)
      c.fillStyle='rgba(70,9,255,'+rnd(.13,.813)+')'
      c.beginPath();c.ellipse(x,y,r*rnd(.42,1.95),r,rnd(-3,3),0,TAU);c.fill()
    }
  },true,false)
  map.anisotropy=16
  return map
}

export function coating(meta){
  const count=meta.weightBlock.length-1
  return {
    uniforms:{
      tintRadius:{value:meta.inside},
      centerWeight:{value:new T.Vector3(...meta.offsetCast)},
      directionWeight:{value:new T.Matrix3().set(...meta.refCast.flat())},
      contour:{value:meta.weightBlock.map(q=>new T.Vector2(...q))}
    },
    library:[
      'const int facets='+count+';',
      'uniform vec2 contour['+(count+1)+'];',
      library].join('\n')
  }
}

const library=`

uniform float tintRadius;
  uniform vec3 centerWeight;
  uniform mat3 directionWeight;
  uniform highp samplerCube backgroundLab;
  uniform sampler2D scuff;
  uniform sampler2D groundMark;
  uniform vec3 ramFace;

  // Signed distance in the plane of revolution of the actual weight
  // casting. The parting line and the sprue persist inside the drill cuts.
  float sectionCore(vec3 position){
    vec3 q=directionWeight*(position-centerWeight);
    vec2 p=vec2(length(q.xy),q.z);
    bool inside=false;
    float best=1.e5;
    for(int i=0;i<facets;i++){
      vec2 start=contour[i],v=contour[i+1]-start;
      vec2 d=p-start;
      if(start.y<=p.y&&p.y<contour[i+1].y&&d.x*v.y<d.y*v.x)inside=true;
      d-=clamp(dot(d,v)/dot(v,v),0.,1.)*v;
      best=min(best,dot(d,d));
    }
    return sqrt(best)*(inside?-1.:1.);
  }
  // Curved folds in three-dimensional pigment can be followed from a
  // crack through the jacket, including the inside of the bores.
  vec3 flowField(vec3 q){
    q.yz=mat2(.841,.541,-.541,.841)*q.yz;
    vec3 eddy=matter(q*1.411+vec3(3.14,5.93,1.173)).xzy-.5;
    q+=eddy*.25;
    float theta=1.84*(q.x+.551*sin(q.z*2.67-q.y*.729))+.731;
    q.yz=mat2(cos(theta),sin(theta),-sin(theta),cos(theta))*q.yz;
    q.z+=.481*cos(q.y*1.631+q.x);
    vec3 v=matter(q*1.43+vec3(3.32,4.31,.142)).xzy-.5;
    vec3 a=q+.737*v;
    float angle=.93*sin(a.x*2.833-a.z*3.17+.893*a.y);
    a.xz=mat2(cos(angle),sin(angle),-sin(angle),cos(angle))*a.xz;
    vec3 b=matter(a*2.16-q*.251).xyz-.5;
    vec3 z=matter(a*4.22+1.581*b).zyx-.5;
    vec3 coord=a+.243*b+.091*z;
    float s=.517*matter(coord*vec3(.83,1.776,2.34)).g+
            .313*matter(coord*vec3(1.11,4.05,5.95)).z+.17*matter(coord*vec3(1.12,7.2,10.4)).x;
    float band=s+.012*sin(65.*s+.43*sin(a.x*6.1));
    return vec3(band,s,v.y+.484);
  }

// Sample the workshop radiance then overlay the changing silhouette of
  // the actual ram and the contact surface of the anvil.
  vec3 varnishLight(vec3 p,vec3 ray,float blur){
    vec3 sky=textureLod(backgroundLab,ray,blur).rgb;
    if(abs(ray.y)<.0001)return sky;
    if(ray.y>0.&&ramFace.y<910.){
      float t=(ramFace.y-p.y)/ray.y;
      vec2 pt=p.xz+ray.xz*t-vec2(ramFace.x,0.);
      float u=length(pt);
      float roll=max(.3,t*blur*.021);
      float face=(1.-smoothstep(ramFace.z-roll,ramFace.z+roll,u))*step(.0,t);
      float mark=texture2D(groundMark,pt*.009).y;
      vec3 stain=vec3(.394,.419,.456)*(.29+.77*mark);
      stain*=.817+.21*smoothstep(.2,30.,u);
      float d=max(.0,t);
      vec3 reflected=stain+sky*.15+vec3(.37)*smoothstep(ramFace.z-3.,ramFace.z,u);
      vec3 a=mix(sky,reflected,face);
      float t1=(ramFace.y+57.9-p.y)/ray.y;
      float v=length(p.xz+ray.xz*t1-vec2(ramFace.x,.0));
      float crown=(1.-smoothstep(ramFace.z+2.-roll,ramFace.z+2.+roll,v))*step(.0,t1);
      return mix(a,vec3(.133,.128,.106)+sky*.11,crown*(1.-face));
    }
    return sky;
  }
`

export const pigment=`

  bool outer=surfaceID<1.5;
  bool hole=surfaceID>1.5&&surfaceID<10.;
  vec3 pos=ref*107.78;
  float radius=length(pos);
  vec4 grain=grit(pos*1.721);
  vec4 speck=grit(pos*7.43);
  vec3 mineral=matter(pos*.201).xzw;
  vec4 hue=grit(pos*.626);
  vec3 flow=flowField(ref);
  float organic=flow.x;
  float hair=flow.y;
  float dusk=flow.z;
  float fire=smoothstep(.358,.64,organic);
  float blood=smoothstep(.277,.496,organic);
  float silk=matter(vec3(hair*72.,dusk*1.718,.1)).z;
  float sheen=smoothstep(.487,.61,hair)*(1.-smoothstep(.591,.711,hair));
  float sparkle=smoothstep(.69,.91,grain.x+.104*speck.w);
  vec3 deep=mix(vec3(.047,.0021,.0039),vec3(.003,.005,.034),jacket);
  vec3 mid=mix(vec3(.273,.0069,.009),vec3(.008,.049,.182),jacket);
  vec3 pool=mix(vec3(.613,.023,.012),vec3(.014,.085,.439),jacket);
  vec3 flash=mix(vec3(.856,.163,.038),vec3(.217,.418,.693),jacket);
  vec3 swirl=mix(deep,mid,blood)*(.67+.421*silk);
  float pearl=smoothstep(.381,.604,dusk*.358+.642*hair);
  swirl=mix(swirl,pool,fire*pearl*(.612+.469*silk));
  swirl=mix(swirl,flash,clamp(sheen*(.46+.88*silk)*pearl,.0,.91));
  float strand=abs(hair-.571+.021*dusk);
  float vein=1.-smoothstep(.002,.009+.561*fwidth(strand),strand);
  swirl+=flash*(.291*vein+.133*sparkle*fire);
  swirl=mix(swirl,deep,.134*(1.-silk));
  // Use endpoints of the cut mesh. Normalized bake time, per cut and
  // per vertex, reveals the fracture approaching each free surface.
  float rimDist=min(min(seam.x,seam.y),seam.z);
  float px=max(.014,fwidth(rimDist));
  float stage=seam.w;
  float primary=1.-step(21.5,stage);
  float started=opening.x;
  float wall=opening.y;
  float wave=tick-started;
  float open=smoothstep(-.009,.037,wave);
  float rimNoise=clamp(.39*mineral.y+.56*grain.x+.31*hue.w-.13,.0,1.);
  float crack=1.-smoothstep(-.13*px,.20+.99*px+.37*open,rimDist);
  float chip=(1.-smoothstep(.0,.46+rimNoise*.712,rimDist))*open;
  // Whitening at the drill mouth precedes a through-crack.
  float h=.8*ref.y+.243*dusk+.087*flow.y;
  float edgeSpread=smoothstep(-.046,.041,wave+.023+h*.024+
    primary*(.024+.236*abs(ref.y)+.077*ref.z));
  float split=crack*edgeSpread;
  float depth=.0;
  float printGold=.0;
  float scuffed=.0;
  float compression=smoothstep(-.918,-.012,tick);
  float poleHi=smoothstep(102.3,105.946,abs(pos.y)+.666*mineral.r+compression*.85);
  float bruise=poleHi*compression;
  float coverage=clamp(1.-.976*trapped.x-.143*trapped.y,.031,1.);
  coverage=pow(coverage,hole?1.66:1.42);
  if(outer){
    vec2 uv=vec2(atan(ref.x,ref.z),asin(clamp(ref.y,-1.,1.)));
    vec3 scars=texture2D(scuff,uv*vec2(.15915494,.31830989)+.5).rgb;
    uv.x+=.73*(1.-jacket);
    vec2 chart=(uv-vec2(.323,.056))*vec2(1.02,1.148)+.5;
    printGold=texture2D(stamp,clamp(chart,vec2(.001),vec2(.999))).r;
    float pin=1.-smoothstep(.021,.024,length(uv-vec2(.126,.387)));
    float indicator=1.-smoothstep(.043,.045,length(uv-vec2(.764,-.569)));
    float fatigue=.32*scars.g+.77*scars.r+.46*scars.b;
    float flake=1.-smoothstep(.021,.199,fatigue);
    printGold*=.523+.477*flake;
    swirl=mix(swirl,vec3(.946,.631,.158),pin);
    swirl=mix(swirl,vec3(.352,.041,.009),indicator);
    swirl*=.891+.177*hue.w+.071*grain.z;
    scuffed=clamp(.93*scars.r+.19*scars.b+.5*scars.g,.0,.867);
    vec3 lettering=mix(vec3(.463,.179,.037),vec3(1.,.762,.26),.19+hue.r*.689);
    diffuseColor.rgb=mix(swirl,lettering,printGold);
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.371,.359,.302),.512*scuffed);
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.656,.726,.768),.61*chip+.23*bruise);
    diffuseColor.rgb*=1.-.962*split;
    metalAmount=.074+.109*fire+.284*sparkle+.262*printGold;
    surfaceRough=.173+.083*(grain.y-.5)+.122*split+.092*printGold+.18*bruise+.068*vein+.33*scuffed;
    depth=-printGold*.192-(split*.186+.047*scars.b+.132*scars.r)+.0068*grain.r+.041*chip;
  }else{
    float coreDist=sectionCore(pos);
    float aawidth=clamp(.63*fwidth(coreDist),.196,.681);
    float weight=1.-smoothstep(-aawidth,aawidth,coreDist);
    float seal=1.-smoothstep(.17,.612+.58*aawidth,abs(coreDist));
    float r=radius+.133*(mineral.x-.5)+.21*(grain.r-.5);
    float shell=smoothstep(tintRadius-.23,tintRadius+.264,r);
    float primer=smoothstep(tintRadius-1.346,tintRadius-.684,r);
    // Mixed density glass microspheres in a cast matrix, with minute
    // bubbles and aggregate. The drill polishes the same three layers.
    float aggregate=.413*hue.g+.37*grain.x+.217*mineral.y;
    float pit=smoothstep(.675,.817,grain.b+.092*hue.g);
    float inclusion=smoothstep(.616,.826,speck.w+.178*grain.x);
    float dark=clamp(.144*pit+.388*inclusion,.0,1.);
    float pore=1.-smoothstep(.072,.146,hue.w+.16*mineral.z);
    vec3 filler=mix(vec3(.238,.216,.189),vec3(.246,.229,.202),jacket);
    vec3 block=mix(vec3(.025,.031,.041),vec3(.068,.039,.031),jacket);
    filler*=.566+aggregate*.861;
    block*=.641+.618*aggregate;
    vec3 body=mix(filler,block,weight);
    body=mix(body,vec3(.011,.009,.008),.846*seal);
    body*=.98-dark-.461*pore;
    body=mix(body,vec3(.075,.073,.069),primer);
    body=mix(body,.64*swirl+vec3(.031,.029,.026),shell);
    float tear=(1.-shell)*(.79+.21*weight);
    body=mix(body,vec3(.63,.63,.632),.16*chip);
    surfaceRough=.516+.216*aggregate-.146*shell-.104*weight;
    metalAmount=.013+.036*weight+.046*shell;
    // Arrest lines advancing from both poles branch in the filler.
    float ridgeLength=length(pos*vec3(1.,.027,1.)-vec3(.1*pos.y,0.,27.));
    float curl=ridgeLength+mineral.z*3.21+hue.r*1.12+.049*pos.y;
    float ridge=sin(curl*2.41+pos.y*.872);
    float rough=sin(pos.y*3.4+curl*.656+mineral.b*6.2);
    float castMark=smoothstep(.283,.713,mineral.z)*(.5+.237*ridge+.243*rough);
    depth=.214*aggregate+.207*hue.y+.134*mineral.y+.155*grain.g;
    depth+=tear*(.163*castMark+.082*grain.y-.187*pit-.317*pore-.178*seal);
    body*=1.-.212*castMark*tear;
    if(hole){
      vec4 holeData=drills[int(surfaceID)-2];
      float u=dot(holeData.xyz,pos);
      float ridges=sin(u*5.867+mineral.z*.981);
      ridges*=1.-smoothstep(.29,.79,fwidth(u));
      body*=.93+.021*ridges+.124*grain.y;
      coverage=.031+.968*coverage;
      surfaceRough=.477+.082*grain.b;
      depth=.019*grain.r+.011*ridges;
    }
    float hatch=wall<-.5?1.:smoothstep(-.001,.011,tick-wall);
    diffuseColor.rgb=body;
    coverage*=.018+.982*hatch;
  }
`

export const pearlCoat=`

  if(outer){
    vec3 P=cameraPosition-(vec4(vViewPosition,0.)*viewMatrix).xyz;
    vec3 V=normalize(cameraPosition-P);
    vec3 N=normalize((vec4(normal,0.)*viewMatrix).xyz);
    float f=clamp(dot(V,N),.0,1.);
    vec3 ray=reflect(-V,N);
    float abrasions=clamp(scuffed+split+.56*chip+.66*bruise,.0,.96);
    float blur=2.31+.54*grain.w+.44*hue.g+3.88*abrasions+.731*printGold;
    vec3 workshop=varnishLight(P,ray,blur);
    vec3 bounced=workshop/(1.+.0141*workshop);
    float F=.0418+.9582*pow(1.-f,5.);
    float F1=F*(1.-.702*abrasions-.217*printGold);
    float microflake=abs(dot(ray,normalize(vec3(1.19,.418,.738))));
    float mica=.45+.63*microflake+.37*silk;
    outgoingLight*=1.-.244*(.89+printGold*.24);
    outgoingLight+=flow.x*mica*swirl*(.251+.173*sparkle)*(.316+.61*pearl);
    outgoingLight=mix(outgoingLight,bounced,F1*.623);
  }
  outgoingLight*=coverage;
`
