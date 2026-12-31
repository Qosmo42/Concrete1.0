import {T,random,drawMap,lathe,torus,cyl,lerp,clamp,TAU,smooth,physical} from '../../../src/core.js'
import {finish} from './matter.js'
import {toolReflection} from './alloy-ray.js'

// A radial field records the CURRENT height, slope, plastic strain and
// burnish, so that the reflection on the ball sees the actual depression.
export function meridian(){
  const field=new T.DataTexture(new Float32Array(1024*4),1024,1,T.RGBAFormat,T.FloatType)
  field.minFilter=field.magFilter=T.NearestFilter
  return {value:field}
}
export const copperRay=`
  uniform highp sampler2D blockContour;
  vec4 sectionAt(float radius){
    float f=clamp(radius*43.25,.0,1022.999);
    int n=int(f);
    return mix(texelFetch(blockContour,ivec2(n,0),0),texelFetch(blockContour,ivec2(n+1,0),0),f-float(n));
  }
  float aboveBlock(vec3 p){return p.y-sectionAt(length(p.xz)).x;}
  // The origin lies inside the projected outer circumference. Shade the
  // first intersection with the concave top; it can be above the ray origin.
  float imprintHit(vec3 p,vec3 d,float radius){
    float lo=.0,hi=135.;
    float a=dot(d.xz,d.xz),b=dot(p.xz,d.xz);
    if(a>.00001)hi=min(hi,(sqrt(max(.0,b*b+a*(radius*radius-dot(p.xz,p.xz))))-b)/a);
    const float roof=15.726;
    if(d.y<-.000001){
      lo=max(.0,(roof-p.y)/d.y);
      hi=min(hi,(8.7-p.y)/d.y);
    }else if(d.y>.000001)hi=min(hi,(roof-p.y)/d.y);
    if(hi<=lo||p.y+d.y*lo>roof+.001)return -1.;
    float start=lo,gap=aboveBlock(p+lo*d);
    if(gap<=.00035)return lo;
    for(int i=1;i<=14;i++){
      float f=float(i)/14.;
      float s=mix(start,hi,f*(.312+.688*f));
      float h=aboveBlock(p+d*s);
      if(h<=.0){
        hi=s;
        for(int j=0;j<7;j++){
          float x=.5*(lo+hi);
          float k=aboveBlock(p+d*x);
          if(k>.0){lo=x;gap=k;}else{hi=x;h=k;}
        }
        return mix(lo,hi,clamp(gap/max(.0000001,gap-h),0.,1.));
      }
      lo=s;gap=h;
    }
    return -1.;
  }
  vec3 secondaryCopper(vec3 hit,vec3 ray,float level){
    float radius=length(hit.xz);
    vec4 zone=sectionAt(radius);
    vec2 slope=-zone.y*hit.xz/max(.0001,radius);
    vec3 normalRay=normalize(vec3(slope.x,1.,slope.y));
    vec3 bent=reflect(ray,normalRay);
    float patina=grit(hit*vec3(.178,.345,.251)).r;
    float scratch=grit(vec3(radius*10.,.16*hit.xz)).b;
    float polish=zone.w;
    float cloud=smoothstep(.38,.76,patina+.23*scratch);
    vec3 base=mix(vec3(.886,.385,.175),vec3(.543,.185,.069),.65*cloud);
    base=mix(base,vec3(.963,.539,.312),polish*.79);
    vec3 delta=vec3(.0,ballHeight,.0)-hit;
    float separation=length(delta);
    float view=smoothstep(12.668,19.752,separation);
    float open=clamp(1.-.69*max(.0,dot(bent,normalize(delta)))*(1.-smoothstep(.17,.86,(separation-12.7)/15.)),0.,1.);
    vec3 light=textureLod(captured,bent,clamp(level+4.677-.94*polish,.0,9.)).rgb;
    vec3 illum=vec3(.136+.092*scratch+.068*patina)+open*.62*light/(1.+.454*light);
    return base*(illum*(.11+.92*view)+.005);
  }
`

// The pole is one continuous face. Two thin annular nonmagnetic shims
// separate its flux paths. The small amber pilot energizes before lift.
export function magneticTool(stage,die,meta){
  const R=meta.die
  const dark=physical(0x292627,.734,.33)
  const brass=physical(0x946745,.962,.272)
  for(const r of [9.64,16.08]){
    torus(die,r,.138,dark,.139)
    torus(die,r+.185,.067,brass,.068)
  }
  const m=physical(0x656068,.91,.294)
  const path=[[R-.25,3.83],[R+.465,3.83],[R+.73,4.056],[R+.73,4.163],[R+.708,4.206],
              [R+.708,4.563],[R+.73,4.612],[R+.73,5.19],[R+.547,5.282],[R-.24,5.282]]
  lathe(die,path,m,0,0,0,256)
  torus(die,R+.654,.21,dark,4.387)
  const lamp=physical(0x3a1e0e,.121,.29,{emissive:0xff4f03,emissiveIntensity:0})
  for(let j=0;j<3;j++){
    const pivot=new T.Group()
    die.add(pivot)
    pivot.rotation.y=TAU*j/3-.61
    const put=(r,length,mat,z)=>{
      const o=cyl(pivot,r,length,mat,0,6.422,z)
      o.rotation.x=Math.PI/2
    }
    put(.779,.36,dark,R+.093)
    put(.594,.18,brass,R+.221)
    put(.472,.14,lamp,R+.29)
  }
  return s=>{lamp.emissiveIntensity=2.18*smooth(meta.switchOn,meta.switchOn+.023,s.poleTime??s.t)}
}

function finishMarks(side){
  const u=random(side?90973:7831)
  return drawMap(side?4096:2048,side?512:2048,(ctx,w,h)=>{
    ctx.fillStyle='rgb(128,128,128)'
    ctx.fillRect(0,0,w,h)
    ctx.lineCap='round'
    const grey=a=>'rgb('+a+','+a+','+a+')'
    // Feed changes and tool chatter. Most cuts are much narrower than a
    // pixel when the object is seen in context; the mip chain integrates them.
    const scale=side?w/(40.86*3.14159):w/42
    const n=side?15.61:20.48
    ctx.translate(side?0:w/2,side?h:h/2)
    ctx.scale(scale,-scale)
    let height=0
    for(let j=0;height<n;j++){
      const dy=side?u(.041,.084):u(.045,.073)
      const cut=u()<.052
      for(let k=0;k<(cut?2:1);k++){
        const r=height+k*.031
        ctx.beginPath()
        if(!side){const a=u(0,TAU);ctx.arc(.021,-.034,r,a,a+TAU-u(0,.002))}
        else{ctx.moveTo(0,r);ctx.lineTo(128.64,r+dy)}
        ctx.strokeStyle=grey(k?216:cut?67:Math.round(u(89,165)))
        ctx.lineWidth=u(.005,.019)
        ctx.stroke()
      }
      height+=dy
    }
    // Isolated hooks from loose chips, groups of dragged scores, and
    // occasional shallow knock marks crossing the turning lay.
    for(let j=0;j<(side?873:485);j++){
      let x=side?u(0,128.36):u(-21,21),y=side?u(.03,n):u(-21,21)
      const count=u()<.11?Math.floor(u(2,8)):1
      const arc=side?u(-.56,.41)+(u()<.23?1.39:0):u(-1.31,.76)+(u()<.29?1.48:0)
      const span=u(.16,1.32)*(u()<.16?u(2.7,7.86):1)
      const a=u(.027,.276)*span
      const deep=u()<.19
      const weights=u(.01,.054)
      ctx.save()
      ctx.translate(x,y)
      ctx.rotate(arc)
      for(let i=0;i<count;i++){
        ctx.translate(u(-.96,.63)*span*.416,u(.042,.174))
        const width=weights*u(.47,1.05)
        const v=u(.36,1.)*span
        for(let k=0;k<2;k++){
          const b=k*width*1.06
          ctx.lineWidth=width*(k?.672:1.)
          ctx.strokeStyle=grey(Math.round(k?(deep?u(176,239):u(158,183)):(deep?u(47,79):u(76,118))))
          ctx.beginPath()
          ctx.moveTo(0,b);ctx.quadraticCurveTo(v*.36,b+a,v,b+.84*a)
          ctx.stroke()
        }
      }
      ctx.restore()
    }
    for(let j=0;j<675;j++){
      const x=side?u(0,128.36):u(-21,21),y=side?u(.016,n):u(-21,21)
      ctx.beginPath();ctx.ellipse(x,y,u(.012,.081),u(.01,.034),u(-.49,.5),0,TAU)
      ctx.fillStyle=grey(Math.round(u(64,115)));ctx.fill()
    }
  },side,false)
}
function polished(stage,probe,pair,ballY,brush,field){
  return finish(stage,'copper-witness-die-v1',{
    metal:.978,rough:.288,
    uniforms:{...brush,blockContour:field,captured:{value:probe.texture},ballHeight:ballY,pair,marks:{value:stage.maps.anvilP},scoring:{value:stage.maps.milledP}},
    attributes:'attribute vec3 blank;attribute vec3 imprinted;',
    varyings:'varying vec3 origin;varying vec3 hardening;',
    vertex:'origin=blank;hardening=imprinted;',
    library:`
      uniform vec4 pair;
      uniform sampler2D marks,scoring,facialCuts,barrelCuts;
      uniform highp samplerCube captured;
      ${toolReflection}
      ${copperRay}
      vec3 ballBounce(vec3 p,vec3 ray,float gloss,out float fraction){
        vec3 l=vec3(.0,ballHeight,.0)-p;
        float along=dot(l,ray);
        float radius=12.7;
        float projected=sqrt(max(.0,dot(l,l)-along*along));
        float edge=.49+max(.0,along-3.7)*(.281-.117*gloss);
        fraction=(1.-smoothstep(radius-edge,radius+edge,projected))*smoothstep(.0,.64,along);
        float nearT=along-sqrt(max(.0,radius*radius-projected*projected));
        vec3 q=p+max(.0,nearT)*ray;
        vec3 normalRay=normalize(q-vec3(.0,ballHeight,.0));
        vec3 echo=reflect(ray,normalRay);
        vec3 bounce=textureLod(captured,echo,6.61-gloss*1.99).rgb;
        vec3 socket;
        float t;
        if(tooling(q,echo,3.74,pair.x,pair.y,socket,t))bounce=socket;
        float gap=smoothstep(-.017,4.3,nearT);
        float trap=1.-smoothstep(-.71,.34,echo.y);
        vec3 response=mix(bounce/(1.+.253*bounce),vec3(.286,.228,.14)*(.12+.83*gap)+.16*bounce/(1.+bounce),trap*.85);
        return vec3(.829,.854,.877)*response*(.085+.915*gap);
      }
      // A polished concavity can see the opposite lip. Its secondary
      // copper return is much warmer than a reflection of the ceiling.
      vec3 blockLight(vec3 P,vec3 dir,vec3 N,float radius,float glass,out float seen){
        seen=.0;
        if(radius<13.65){
          vec3 p=P+.012*N;
          float where=imprintHit(p,dir,pair.w);
          if(where>.033){
            return .831*secondaryCopper(p+dir*where,dir,2.78);
          }
        }
        vec3 bright=textureLod(captured,dir,6.36-3.37*glass).rgb;
        vec3 tool;
        float t;
        if(tooling(P,dir,3.47,pair.x,pair.y,tool,t))bright=tool;
        if(ballHeight<9999.){
          vec3 body=ballBounce(P,dir,glass,seen);
          bright=mix(bright,body,seen);
        }
        return bright;
      }
    `,
    paint:`
      vec3 p=origin;
      float r=length(p.xz);
      float face=smoothstep(15.286,15.603,p.y);
      float theta=atan(p.x,p.z);
      float cut=mix(p.y,r,face);
      float plastic=smoothstep(.007,.53,hardening.x);
      float gleam=hardening.y;
      float slip=sqrt(clamp(hardening.z*.0157,.0,1.));
      vec4 coarse=grit(p*vec3(.217,.161,.23));
      vec4 fleck=grit(p*3.146),pit=grit(p*12.117);
      float drag=grit(vec3(.176*p.xz,cut*9.521)).y;
      vec4 stain=grit(p*vec3(.637,.216,.592));
      float stripe=grit(vec3(theta*4.68,cut*18.23,3.)).x;
      float spindle=33.345*cut+1.42*stain.z+.483*coarse.x;
      float helical=sin(spindle)*(1.-smoothstep(1.44,3.51,fwidth(spindle)));
      float chuck=grit(vec3(.021*p.xz,cut*4.43)).g;
      float trace=grit(vec3(.079*p.xz,cut*14.27)).b;
      float nick=smoothstep(.822,.912,fleck.z+.031*pit.x+.023*coarse.w);
      float marked=mix(texture2D(barrelCuts,vec2(theta*.15915494+.5,p.y*.062356)).r,
                       texture2D(facialCuts,p.xz/42.+.5).r,face)-.502;
      float wear=texture2D(scoring,mix(vec2(theta*.482,p.y*.049),p.xz*.0272,face)).x;
      float bleed=texture2D(marks,p.xz*.031+vec2(.17,.49)).y;
      float mottling=.397*coarse.g+.298*stain.r+.137*pit.g+.096*fleck.z+.072*drag;
      float oxide=smoothstep(.418,.782,mottling+.088*chuck+.071*wear)*(1.-.91*gleam);
      float crown=.681*helical+.49*drag+.37*trace+.62*stripe-.741;
      vec3 cu=mix(vec3(.908,.404,.186),vec3(.436,.136,.071),.749*oxide);
      cu=mix(cu,vec3(.982,.531,.304),.718*gleam);
      float fresh=.77*smoothstep(.24,.51,plastic)*(1.-gleam);
      float brush=grit(vec3(normalize(p.xz+vec2(.0001))*183.,r*.551)).g;
      float laid=mix(wear,bleed,face);
      float flow=.14*(brush-.5)*gleam+.118*(pit.y-.5)*fresh;
      cu*=.732+.18*stain.g+.094*fleck.x+.085*chuck+.173*laid+.033*crown+flow-.18*nick+.55*marked;
      diffuseColor.rgb*=cu;
      float relief=(.00103*crown+.00297*chuck+.00257*trace+.00164*fleck.y+.00291*laid+.0189*marked)*(1.-.832*gleam)
                    +.0063*fresh*fleck.g+.00083*pit.y+.00091*gleam*brush-.00583*nick;
      surfaceRough=.213+.154*oxide+.061*stripe+.134*nick+.056*fleck.b+.093*fresh+.48*abs(marked)
                   -.059*gleam-.027*slip;
    `,
    normals:'normal=perturbHeight(-vViewPosition,normal,relief);',
    post:`
      vec3 P=cameraPosition-(vec4(vViewPosition,0.)*viewMatrix).xyz;
      vec3 N=normalize((vec4(normal,0.)*viewMatrix).xyz);
      vec3 ray=reflect(normalize(P-cameraPosition),N);
      float radius=length(P.xz);
      float altitude=ballHeight-P.y;
      float ballGap=length(vec2(radius,altitude))-12.7;
      float glass=1.-smoothstep(.082,.402,surfaceRough);
      float ballVisibility=smoothstep(.0,5.61,ballGap);
      float opening=smoothstep(.0,4.26,P.y);
      float seen=.0;
      vec3 bright=textureLod(captured,ray,6.24-3.14*glass).rgb;
      if(face>.001){
        bright=blockLight(P,ray,N,radius,glass,seen);
        if(radius<12.83){
          vec3 tangent=normalize(cross(ray,abs(ray.x)>.943?vec3(0.,1.,0.):vec3(1.,0.,0.)));
          vec3 other=cross(ray,tangent);
          float radiusLobe=1.74*surfaceRough*surfaceRough+.035;
          vec2 v=vec2(.972,-.235);
          float total=1.;
          float scale=1.-smoothstep(11.69,12.83,radius);
          for(int j=0;j<9;j++){
            v=mat2(-.737369,.67549,-.67549,-.737369)*v;
            float h=(float(j)+.73)*.0968;
            float alpha=.295+1.76*sqrt(h/(1.-h));
            vec3 delta=(v.x*tangent+v.y*other)*alpha*radiusLobe;
            vec3 dir=normalize(ray+delta);
            float weight=smoothstep(-.03,.19,dot(N,dir))*(1.-.479*h)*scale;
            float nearBall;
            bright+=weight*blockLight(P,dir,N,radius,glass,nearBall);
            seen+=weight*nearBall;
            total+=weight;
          }
          bright/=total;
          seen/=total;
        }
      }
      float aperture=.078+.162*face+.396*glass;
      vec3 direct=bright*cu/(1.+bright*.081);
      outgoingLight=mix(outgoingLight,direct,clamp(aperture+face*seen*.416,0.,.958));
      float bowl=smoothstep(.23,6.17,15.61-P.y)*face;
      outgoingLight*=mix(.734,1.,opening)*mix(.071,1.,ballVisibility)*(1.-.385*bowl);
    `
  })
}

export function witness(stage,data,probe,chrome){
  const {meta,tables,profile,padRest,retreat}=data
  const {pad,ballY,field}=chrome
  const {topCount}=meta
  const {shape:[frames,n],scale}=tables.profile
  const brush={facialCuts:{value:finishMarks(false)},barrelCuts:{value:finishMarks(true)}}
  const material=polished(stage,probe,pad,ballY,brush,field)
  const sectors=352
  const path=Array.from({length:n},(_,i)=>[padRest[2*i],padRest[2*i+1]]).reverse()
  const object=lathe(stage.rig.piece,path,material,0,0,0,sectors)
  object.frustumCulled=false
  const g=object.geometry
  const pos=g.getAttribute('position'),nor=g.getAttribute('normal')
  const state=new T.BufferAttribute(new Float32Array(3*pos.count),3)
  g.setAttribute('blank',pos.clone())
  g.setAttribute('imprinted',state)
  for(const a of [pos,nor,state])a.setUsage(T.DynamicDrawUsage)
  const r=new Float64Array(n),y=r.slice(),shear=r.slice(),strain=r.slice(),shine=r.slice()
  const x=r.slice(),z=r.slice()
  const cos=new Float32Array(sectors+1),sin=cos.slice()
  for(let k=0;k<=sectors;k++){cos[k]=Math.cos(TAU*k/sectors);sin[k]=Math.sin(TAU*k/sectors)}
  const pixels=field.value.image.data
  function reflect(){
    let j=0
    for(let k=0;k<1024;k++){
      const h=k/43.25,v=4*k
      while(j<topCount-2&&r[j+1]<h)j++
      const f=clamp((h-r[j])/(r[j+1]-r[j]))
      pixels[v]=lerp(y[j],y[j+1],f)
      pixels[v+1]=-lerp(x[j],x[j+1],f)/Math.max(.001,lerp(z[j],z[j+1],f))
      pixels[v+2]=lerp(strain[j],strain[j+1],f)
      pixels[v+3]=lerp(shine[j],shine[j+1],f)
    }
    field.value.needsUpdate=true
  }
  let previous=-1,width=meta.padRadius
  function draw(s){
    const index=5*n*(s.i|0),next=Math.min(index+5*n,(frames-1)*5*n)
    const f=s.i-(s.i|0),spring=s.coin
    if(!spring&&previous===s.i)return width
    previous=spring?-1:s.i
    for(let i=0;i<n;i++){
      const k=5*i,a=index+k,b=next+k
      r[i]=padRest[2*i]+scale[0]*lerp(profile[a],profile[b],f)
      y[i]=padRest[2*i+1]+scale[1]*lerp(profile[a+1],profile[b+1],f)
      if(spring){
        for(let j=0;j<4;j++){
          const m=2*(n*spring.indices[j]+i),w=spring.weights[j]*tables.retreat.scale
          r[i]+=w*retreat[m];y[i]+=w*retreat[m+1]
        }
        if(i<topCount)y[i]=Math.min(y[i],ballY.value-Math.sqrt(Math.max(0.,meta.radius**2-r[i]**2)))
        y[i]=Math.max(0.,y[i])
      }
      strain[i]=scale[2]*lerp(profile[a+2],profile[b+2],f)
      const force=scale[3]*lerp(profile[a+3],profile[b+3],f)
      shear[i]=scale[4]*lerp(profile[a+4],profile[b+4],f)
      shine[i]=smooth(98,481,force)*(.734+.266*smooth(.0,25.,shear[i]))
    }
    x[0]=x[n-1]=0
    z[0]=1;z[n-1]=-1
    for(let i=1;i<n-1;i++){
      const a=r[i]-r[i-1],b=r[i+1]-r[i],c=y[i]-y[i-1],d=y[i+1]-y[i]
      const e=1/Math.hypot(a,c),q=1/Math.hypot(b,d)
      const u=-(e*c+q*d),v=e*a+q*b,g=1/Math.hypot(u,v)
      x[i]=g*u;z[i]=g*v
    }
    reflect()
    for(let j=0;j<=sectors;j++){
      const offset=(j+1)*n-1
      for(let i=0;i<n;i++){
        pos.setXYZ(offset-i,r[i]*sin[j],y[i],r[i]*cos[j])
        nor.setXYZ(offset-i,x[i]*sin[j],z[i],x[i]*cos[j])
        state.setXYZ(offset-i,strain[i],shine[i],shear[i])
      }
    }
    pos.needsUpdate=nor.needsUpdate=state.needsUpdate=true
    width=r[topCount-1]+.204
    return width
  }
  draw.dispose=()=>{for(const t of [field,brush.facialCuts,brush.barrelCuts])t.value.dispose()}
  return draw
}
