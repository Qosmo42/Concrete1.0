import {reloading} from './reload.js'
import {T,mesh,clearGroup,group,physical,random,smooth,clamp} from '../../../src/core.js'
import {ram,macro} from './common.js'
import {splinters} from './splinters.js'
import {fragments} from './fragments.js'
import {shardTree,linksGLSL} from './shard-tree.js'
import {glassRoughness} from './fractography.js'
import {volume} from './matter.js'
import {glassPoses} from './glass-support.js'
import {glassFilm} from './glass-film.js'
import {glassCaustics} from './glass-caustics.js'
import {powder} from '../studio/powder.js'

// In the reference coordinates of a marble the rounded end of a piece
// is a unit sphere. Only flat cleavage faces have to be stored to trace
// rays all the way through the moving fragment. The same coordinates are
// used to find the spun glass inclusion, including on secondary cuts.
const columns=24,seedStride=128
export function atlas(data){
  const {bodies,tag,rest,meta:{glass},life}=data
  const count=life.length/2
  const pixels=new Float32Array(columns*count*4)
  const image=new T.DataTexture(pixels,columns,count,T.RGBAFormat,T.FloatType)
  const glassList=new Float32Array(seedStride*8)
  const info=new T.DataTexture(glassList,seedStride/4,8,T.RGBAFormat,T.FloatType)
  const flaws=glass.map(()=>[])
  for(let i=0;i<glass.length;i++){
    const g=glass[i]
    const r=new T.Matrix4().makeRotationFromQuaternion(new T.Quaternion().fromArray(g.q)).elements
    const a=i*seedStride
    glassList.set([...g.p,g.r],a)
    glassList.set([r[0],r[1],r[2],g.hue,r[4],r[5],r[6],0,r[8],r[9],r[10],0],a+4)
    const rnd=random(i*5217+3197)
    for(let j=0;j<12;j++){
      const u=new T.Vector3(rnd(-1,1),rnd(-1,1),rnd(-1,1)).setLength(rnd(.35,.957))
      glassList.set([u.x,u.y,u.z,.0042+.026*rnd()**3],a+16+j*4)
    }
  }
  for(let j=0;j<bodies.length;j+=3){
    const at=columns*4*bodies[j],first=bodies[j+1],last=first+bodies[j+2]
    const id=bodies[j],start=data.indexPlane[id],m=data.indexPlane[id+1]-start
    if(m<1||m>columns-5)throw Error("玻璃断面数量异常 "+m)
    const sphereId=tag[first*3],piece=glass[sphereId],r=piece.r
    const sy=1/(piece.squash||1)
    const k0=first*3,offset=data.vertices
    pixels.set([rest[k0]-offset[k0]/r,rest[k0+1]-sy*offset[k0+1]/r,rest[k0+2]-offset[k0+2]/r,r],at+92)
    let extent=0
    for(let k=first*3;k<last*3;k+=3){
      extent=Math.max(extent,offset[k]**2+offset[k+1]**2+offset[k+2]**2)
    }
    pixels.set([m,sphereId,sy,Math.sqrt(extent)],at+12)
    pixels.set(data.planes.subarray(start*4,(start+m)*4),at+16)
    if(life[id*2]===Math.round(piece.breakAt*240)){
      const list=flaws[sphereId]
      for(let j=start*4;j<(start+m)*4;j+=4){
        const [x,y,z,d]=data.planes.subarray(j,j+4)
        if(Math.abs(y)>.115||Math.abs(d)>.064)continue
        if(list.some(q=>Math.abs(q[0]*x+q[1]*y+q[2]*z)>.998))continue
        list.push([x,y,z,d])
      }
    }
  }
  for(let i=0;i<flaws.length;i++){
    const sorted=flaws[i].sort((a,b)=>Math.atan2(a[2],a[0])-Math.atan2(b[2],b[0]))
    let j=0
    for(const p of sorted.slice(0,13))glassList.set(p,seedStride*i+64+4*j++)
  }
  info.needsUpdate=image.needsUpdate=true
  return {image,info,update(pose,t){
    const {matrices,active}=pose
    for(let j=0;j<count;j++)if(active[j]){
      const k=4*columns*j
      pixels.set(matrices.subarray(j*12,j*12+12),k)
    }
    for(let j=0;j<glass.length;j++){
      const {touch,breakAt}=glass[j]
      const gran=clamp((t-touch)/(breakAt-touch))
      glassList[seedStride*j+11]=gran
      glassList[seedStride*j+15]=+(t>=breakAt)
    }
    image.needsUpdate=info.needsUpdate=true
  },dispose(){image.dispose();info.dispose()}}
}
const palettes=['d52d17','0ca380','1873e3','f8ad09','cf275a','259add','ffa01a']
const params=`
  varying vec3 vRest;
  varying vec3 vEdge;
  flat varying vec3 vIndex;
`
const lib=`
  uniform sampler2D glassParts;
  uniform sampler2D glassSeeds;
  uniform sampler2D blemish;
  uniform float glassToolHeight;
  uniform int pearlCount;
  uniform float glassToolRadius;
  vec4 seed(int k,int n){return texelFetch(glassSeeds,ivec2(n,k),0);}
  vec4 plate(int k,int n){return texelFetch(glassParts,ivec2(n,k),0);}
  ${linksGLSL}
  ${glassRoughness}
  const float indexGlass=1.5178;
  float toolMirror(vec3 p,vec3 r){
    if(r.y<.0001||glassToolHeight>1.e4)return 0.;
    float toDie=glassToolHeight-p.y;
    float atFace=length(p.xz+r.xz*max(.0,toDie)/r.y)-glassToolRadius;
    float atYoke=length(p.xz+r.xz*max(.0,toDie+50.)/r.y)-94.;
    return 1.-smoothstep(-1.28,1.24,min(atFace,atYoke));
  }
  float clearLamp(vec3 p,vec2 slope,float width){
    float h=max(.0,glassToolHeight-p.y);
    vec2 at=p.xz+slope*h;
    float radial=length(at)-glassToolRadius;
    float barrel=length(at+slope*50.)-94.;
    float blur=2.7+h*width;
    return smoothstep(-blur,blur,radial)*smoothstep(-blur-3.,blur+3.,barrel);
  }
  float admission(vec3 p){
    if(glassToolHeight>1.e4)return 1.;
    return .245*clearLamp(p,vec2(-.75,.794),.27)
      +.263*clearLamp(p,vec2(.677,-1.418),.192)
      +.256*clearLamp(p,vec2(-1.845,.73),.85)
      +.236*clearLamp(p,vec2(1.479,1.53),.76);
  }
  vec3 refractWorld(vec3 p,vec3 w,float spread){
    vec3 env=textureCubeUV(envMap,envMapRotation*w,clamp(.04+spread*.21,.04,.46)).rgb;
    env=env/(vec3(1.)+.173*env)*.814;
    float distanceRay=383.;
    float mask=.78*smoothstep(.43,.912,dot(normalize(p-cameraPosition),w));
    if(w.y<-.001){
      float d=-p.y/w.y;
      if(d>=0.&&length(p.xz+w.xz*d)<192.){
        env=vec3(.147,.16,.169)+env*.094;mask=1.;distanceRay=d;
      }
    }else if(w.y>.001){
      float d=(glassToolHeight-p.y)/w.y;
      if(d>=0.&&length(p.xz+w.xz*d)<glassToolRadius){
        env=vec3(.061,.069,.071)+env*.096;mask=.99;distanceRay=d;
      }
    }
    vec4 pr=projectionMatrix*viewMatrix*vec4(p+distanceRay*w,1.);
    vec2 uv=pr.xy/max(pr.w,.001)*.5+.5;
    vec2 margin=.5-abs(uv-.5);
    mask*=smoothstep(.0,.043,min(margin.x,margin.y));
    float lod=clamp(.37+spread*4.1,.25,5.8);
    vec3 projected=textureLod(transmissionSamplerMap,clamp(uv,vec2(.002),vec2(.998)),lod).rgb;
    return mix(env,projected,mask);
  }
  // Analytic intersection with the exterior joined to the other planes.
  vec3 leavePiece(int k,vec3 p,vec3 w,out float path){
    float z=dot(w,p);
    path=sqrt(max(.0000001,1.-dot(p,p)+z*z))-z;
    vec3 n=normalize(p+w*path);
    if(k<0)return n;
    int count=int(plate(k,3).x);
    for(int j=0;j<19;j++){
      if(j>=count)break;
      vec4 h=plate(k,j+4);
      float d=dot(h.xyz,w);
      if(d>.00004){
        float f=(h.w-dot(h.xyz,p))/d;
        if(f>.00021&&f<path){path=f;n=h.xyz;}
      }
    }
    return n;
  }
  vec3 pigment(int h){
    if(h==0)return vec3(.949,.029,.008);
    if(h==1)return vec3(.005,.48,.248);
    if(h==2)return vec3(.028,.132,.837);
    if(h==3)return vec3(1.,.48,.005);
    if(h==4)return vec3(.776,.014,.102);
    if(h==5)return vec3(.011,.359,.871);
    return vec3(.985,.225,.002);
  }
  // Twisted vanes of opaque and translucent enamel were embedded while
  // the marble was hot. Integrating in rest space keeps the lines pinned
  // to a shard during ejection, rotation and further breakage.
  vec4 ribbon(vec3 p,vec3 v,float dist,int hue,int pieces){
    vec3 sum=vec3(0.);
    // Trim fully clear chords before sampling the slip. The enclosing
    // ellipsoid holds the widest swirl including its second vane.
    vec3 metric=vec3(1.,.391,1.);
    float A=dot(v,v*metric),B=dot(p,v*metric),C=dot(p,p*metric)-.481;
    float rad=B*B-A*C;
    if(rad<=.0)return vec4(0.,0.,0.,1.);
    float lo=max(0.,(-B-sqrt(rad))/A),hi=min(dist,(-B+sqrt(rad))/A);
    if(hi<=lo)return vec4(0.,0.,0.,1.);
    p+=v*lo;dist=hi-lo;
    int count=int(clamp(ceil(dist*(pieces<0?87.:68.)),6.,146.));
    float stepSize=dist/float(count);
    float h=float(hue),trans=1.;
    vec3 c=pigment(hue);
    vec3 sub=pigment((hue+(hue==0?2:4))%7);
    if(hue==1||hue==4)sub=vec3(.976,.566,.033);
    for(int j=0;j<155;j++){
      if(j>=count||trans<.005)break;
      vec3 a=p+(float(j)+.5)*stepSize*v;
      if(dot(a.xz,a.xz)>.428)continue;
      float twist=(.85+.33*sin(2.1*h)+.22*a.y)*a.y+.046*sin(a.y*5.+h);
      float s=sin(twist),r=cos(twist);
      vec2 uv=mat2(r,s,-s,r)*(a.xz+vec2(.022*sin(a.y*3.7),.024*cos(a.y*4.3+h)));
      float width=sqrt(max(.0,1.-1.077*a.y*a.y));
      float m=uv.x;
      float l=uv.y-.083*(1.-m*m*4.)-.026*sin(3.*a.y+m*5.+h);
      float span=width*(.395+.091*sin(h+.86*a.y));
      float bend=abs(m)/max(.001,span);
      float rem=sqrt(max(.0,1.-bend*bend));
      float w=abs(l)-(.057+.022*cos(9.*m+h))*rem;
      float film=smoothstep(-.015,.019,-w)*smoothstep(0.,.045,span-abs(m));
      float skirt=.038+.018*sin(3.*a.y+h);
      float b=l+sign(m)*(.101+abs(m)*.25);
      float trim=smoothstep(-.012,.014,skirt-abs(b))*smoothstep(.04,.119,abs(m))*
                        smoothstep(-.008,.044,span*.947-abs(m));
      if(film+trim<.0001)continue;
      float white=smoothstep(.062,.089,.51*l+.048*bend+.024*sin(9.*m+h+a.y))+
        .875*(1.-smoothstep(.011,.051,abs(bend-.714)));
      vec3 color=mix(c,vec3(.985,.923,.8),clamp(white,.0,1.));
      if(trim>.12&&film<.5)color=mix(sub,vec3(.86,.769,.616),.42*smoothstep(.56,.77,bend));
      float enamelLine=sin(72.*bend+4.53*a.y+5.38*l)+.52*cos(159.*bend+2.15*a.y);
      float streak=smoothstep(.84,1.467,enamelLine);
      color*=1.+.046*enamelLine;
      color+=.145*streak*vec3(.932,1.,.867);
      float weight=1.-exp(-stepSize*(film*22.4+trim*15.31)*(1.+.068*enamelLine));
      vec3 local=vec3(0.,1.,0.);
      float shade=.342+.276*(.38+.62*rem)+.23*sin(l*11.+a.y*.92);
      shade+=.091*sin(m*9.+h-a.y*3.);
      sum+=trans*weight*color*max(.17,shade);
      trans*=1.-weight;
    }
    return vec4(sum,trans);
  }
`
const surface=`
  int chip=int(vIndex.x);
  int ix=int(vIndex.y);
  vec4 shape=seed(ix,0);
  vec4 x0=seed(ix,1),x1=seed(ix,2),x2=seed(ix,3);
  int hue=int(x0.w);
  mat3 toCore=mat3(x0.xyz,x1.xyz,x2.xyz);
  mat3 toRest=mat3(1.);
  if(chip>=0)toRest=mat3(plate(chip,0).xyz,plate(chip,1).xyz,plate(chip,2).xyz);
  float fresh=1.-vIndex.z;
  float dEdge=min(min(vEdge.x,vEdge.y),vEdge.z);
  float rim=1.-smoothstep(.004,.122,dEdge);
  vec2 tGrain=vRest.xy+vRest.z*vec2(.82,.417);
  vec3 coarse=texture2D(blemish,tGrain*.713).rgb;
  vec3 fine=texture2D(blemish,tGrain*3.33+.38).rgb;
  vec3 grain=texture2D(blemish,tGrain*8.73-.2).rgb;
  float polar=abs(vRest.y);
  float stress=smoothstep(.85,.985,x1.w);
  float ring=length(vRest.xz);
  float storm=stress*smoothstep(.82,.973,polar)*(.64+.36*coarse.g);
  float bruise=smoothstep(.874,.961,polar)*(.23+.74*fine.r)*x1.w*x1.w;
  float stain=smoothstep(.714,.874,fine.g+.15*grain.r);
  float frost=.0,shimmer=.0;
  float dust=clamp(.34*rim+.47*storm+.32*bruise+.067*stain,0.,1.);
  roughnessFactor=clamp(.028+.047*coarse.b+.012*fresh+.29*dust,.035,.51);
`
const transmission=`
  material.transmission=1.;material.transmissionAlpha=1.;
  vec3 incident=normalize(vWorldPosition-cameraPosition);
  vec3 glassN=inverseTransformDirection(normal,viewMatrix);
  vec3 ray=toRest*refract(incident,glassN,1./indexGlass);
  vec3 p=vRest;
  float opacity=1.;
  vec3 enamel=vec3(0.);
  vec3 transport=vec3(1.);
  float travel=0.,bounce=0.,glint=0.,shade=0.;
  float ground=.0;
  for(int j=0;j<4;j++){
    float len;
    vec3 n=leavePiece(chip,p,ray,len);
    len=clamp(len,.00001,2.);
    travel+=len;
    if(j==0&&chip<0&&x1.w>.51){
      vec3 ringLight=hertzWhite(p,ray,len,x1.w,grain.r-.5);
      if(x1.w>.731){
        vec3 mirror;
        float offset,part;
        ringLight+=sheetCracks(ix,p,ray,len,x1.w,grain.r-.5,mirror,offset,part);
        if(part>.01){
          vec4 first=ribbon(toCore*p,toCore*ray,offset,hue,chip);
          vec3 crossPoint=p+ray*offset;
          vec3 turn=reflect(ray,mirror);
          float thickness;
          vec3 wall=leavePiece(-1,crossPoint,turn,thickness);
          vec4 second=ribbon(toCore*crossPoint,toCore*turn,thickness,hue,chip);
          vec3 farPoint=vWorldPosition+(wall-p)*shape.w;
          vec3 farRay=refract(turn,-wall,indexGlass);
          if(dot(farRay,farRay)<.1)farRay=reflect(turn,wall);
          vec3 through=refractWorld(farPoint,farRay,.218);
          enamel+=part*(first.rgb+first.w*(second.rgb+.779*through*second.w*vec3(.83,.927,.942)));
          opacity*=1.-part;
        }
      }
      enamel+=ringLight;
      opacity*=1.-min(.64,ringLight.g*1.18);
    }
    vec4 cloud=ribbon(toCore*p,toCore*ray,len,hue,chip);
    enamel+=opacity*transport*cloud.rgb;
    opacity*=cloud.w;
    if(opacity<.003)break;
    if(j==0){
      for(int air=4;air<16;air++){
        vec4 bubble=seed(ix,air);
        vec3 offset=bubble.xyz-p;
        float axial=clamp(dot(offset,ray),0.,len);
        float gap=length(offset-ray*axial)/bubble.w;
        float edge=1.-smoothstep(.87,1.14,gap);
        shade+=edge*(.31+.45*gap);
        glint+=edge*(.11+.85*smoothstep(.66,.96,gap));
      }
    }
    p+=len*ray;
    if(chip>=0&&dot(p,n)<.997){
      float blur,bright;
      n=wallner(p,n,shape.w,0.,blur,bright);
      ground+=blur;
    }
    vec3 outRay=refract(ray,-n,indexGlass);
    if(dot(outRay,outRay)>.001){
      ray=outRay;
      break;
    }
    bounce+=1.;
    transport*=vec3(.974,.988,.981);
    ray=reflect(ray,n);
    p+=ray*.00021;
  }
  vec3 outOrigin=vWorldPosition+transpose(toRest)*(p-vRest)*shape.w;
  vec3 exitDir=transpose(toRest)*ray;
  // A second intact sphere may lie directly behind the current one.
  // Secondary curved refraction is computed in world coordinates.
  int neighbor=-1;
  float hop=198.;
  if(opacity>.014)for(int j=0;j<7;j++){
    if(j>=pearlCount)break;
    if(j==ix||seed(j,3).w>.5)continue;
    vec4 next=seed(j,0);
    vec3 rel=next.xyz-outOrigin;
    float axial=dot(rel,exitDir);
    float delta=axial*axial-dot(rel,rel)+next.w*next.w;
    if(delta>.0){
      float d=axial-sqrt(delta);
      if(d>.0&&d<hop){neighbor=j;hop=d;}
    }
  }
  vec3 secondPoint,secondNormal;
  int cut=-1;
  if(opacity>.031&&lastJunction>0){
    float before=min(112.,hop);
    cut=nextGlass(outOrigin,exitDir,chip,before,secondPoint,secondNormal);
    if(cut>=0)hop=before;
  }
  if(cut>=0){
    vec4 prop=plate(cut,3);
    int axisId=int(prop.y);
    mat3 tf=mat3(plate(cut,0).xyz,plate(cut,1).xyz,plate(cut,2).xyz);
    mat3 rot=mat3(seed(axisId,1).xyz,seed(axisId,2).xyz,seed(axisId,3).xyz);
    vec3 incoming=tf*exitDir;
    vec3 rr=refract(incoming,secondNormal,1./indexGlass);
    float coating=.041+.96*pow(1.-clamp(-dot(secondNormal,incoming),0.,1.),5.);
    vec3 glare=transpose(tf)*reflect(incoming,secondNormal);
    vec3 alt=textureCubeUV(envMap,envMapRotation*glare,.155).rgb;
    enamel+=opacity*coating*alt*.584/(1.+.048*alt);
    opacity*=1.-coating;
    outOrigin+=exitDir*hop;
    vec3 a=secondPoint;
    for(int q=0;q<3;q++){
      float len;
      vec3 n=leavePiece(cut,a,rr,len);
      len=clamp(len,.00001,2.);
      travel+=len;
      vec4 c=ribbon(rot*a,rot*rr,len,int(seed(axisId,1).w),cut);
      enamel+=opacity*transport*c.rgb;
      opacity*=c.a;
      a+=rr*len;
      if(opacity<.014)break;
      vec3 dir=refract(rr,-n,indexGlass);
      if(dot(dir,dir)>.001){rr=dir;break;}
      rr=reflect(rr,n);
      a+=.00019*rr;
      bounce+=.52;
    }
    outOrigin+=transpose(tf)*(a-secondPoint)*seed(axisId,0).w;
    exitDir=transpose(tf)*rr;
    bounce+=.224;
  }else if(neighbor>=0){
    vec4 other=seed(neighbor,0);
    vec3 n=normalize(outOrigin+exitDir*hop-other.xyz);
    vec3 axis=refract(exitDir,n,1./indexGlass);
    float chord=-2.*dot(axis,n);
    mat3 rot=mat3(seed(neighbor,1).xyz,seed(neighbor,2).xyz,seed(neighbor,3).xyz);
    vec4 c=ribbon(rot*n,rot*axis,chord,int(seed(neighbor,1).w),1);
    enamel+=opacity*.76*c.rgb;
    opacity*=c.a*.68;
    vec3 n2=normalize(n+chord*axis);
    exitDir=refract(axis,-n2,indexGlass);
    outOrigin=other.xyz+n2*other.w;
    bounce+=.16;
  }
  vec3 backColor=refractWorld(outOrigin,exitDir,.063+.09*fresh+.094*bounce+.23*ground);
  vec3 filterLight=exp(-travel*vec3(.104,.022,.053));
  float entry=.043+.957*pow(1.-clamp(-dot(incident,glassN),0.,1.),5.);
  vec3 light=backColor*opacity*transport*filterLight;
  vec3 refl=reflect(incident,glassN);
  vec3 env=textureCubeUV(envMap,envMapRotation*refl,roughnessFactor).rgb;
  float cage=toolMirror(vWorldPosition,refl);
  float reflectedTable=1.-smoothstep(-.231,-.04,refl.y);
  float inShadow=1.-admission(vWorldPosition);
  vec3 dieColor=vec3(.095,.102,.108)*(.83+.45*grain.b);
  vec3 tableColor=vec3(.168,.187,.211)+.097*env;
  env=mix(mix(env,tableColor,.84*reflectedTable),dieColor,.96*cage);
  totalSpecular*=max(.072,1.-.936*cage-.76*reflectedTable-.089*inShadow);
  float backlight=clamp(.32+.66*glassN.y+.33*(1.-dot(glassN,incident))+.38*coarse.b,.38,1.21);
  light+=enamel*backlight*(1.-inShadow*.375);
  light=light*(1.-clamp(shade,0.,.91)*opacity)+glint*opacity*vec3(.86,.935,.976);
  vec3 milky=vec3(.71,.923,.945)*(.37+.51*fine.g+.49*totalDiffuse);
  float caught=clamp(.062*fresh+.36*shimmer+.572*ground,0.,.337);
  light=mix(light,milky,min(.824,dust+caught*.7));
  light*=1.-inShadow*(.09+.144*fresh);
  light*=.711+.289*smoothstep(-.26,shape.w*.48,vWorldPosition.y);
  light*=1.-.37*exp(-.43*abs(glassToolHeight-vWorldPosition.y));
  light*=exp(-.061*bounce);
  light+=vec3(.089,.151,.169)*fresh*(.107+.38*rim+.112*fine.g);
  totalDiffuse=(light*(1.-entry)+env*(.017+entry*.515))+.067*fresh*vec3(.029,.087,.119);
`
// The very rough steel mirror integrates a wide cone. The reflected
// image uses the same posed parts, rest coordinates and swirl integrator,
// with a single optical path and footprint-matched sample density.
function reflectedGlass(uniforms,index=-1){
  const m=physical(0x8d999c,.18,.174,{envMapIntensity:.81})
  m.userData.noOcclusion=true
  const intact=index>=0
  m.onBeforeCompile=s=>{
    Object.assign(s.uniforms,uniforms)
    s.uniforms.marble={value:index}
    s.vertexShader=params+(intact?'uniform float marble;':'attribute vec3 rest;attribute vec3 tag;attribute float fragmentId;')+'\n'+
      s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n'+(intact?
        'vIndex=vec3(-1.,marble,1.);vRest=position;':'vIndex=vec3(fragmentId,tag.x,tag.y);vRest=rest;'))
    const integration=lib.slice(lib.indexOf('vec3 leavePiece')).replace('pieces<0?87.:68.','pieces<0?16.:14.')
    s.fragmentShader=params+s.fragmentShader.replace('void main() {',lib.slice(0,lib.indexOf('uniform int lastJunction'))+integration+'\nvoid main(){')
      .replace('#include <opaque_fragment>',`
        int part=int(vIndex.x),id=int(vIndex.y);
        mat3 pose=part<0?mat3(1.):mat3(plate(part,0).xyz,plate(part,1).xyz,plate(part,2).xyz);
        mat3 core=mat3(seed(id,1).xyz,seed(id,2).xyz,seed(id,3).xyz);
        vec3 I=inverseTransformDirection(-normalize(vViewPosition),viewMatrix);
        vec3 N=inverseTransformDirection(normal,viewMatrix);
        vec3 R=pose*refract(I,N,1./1.5178);
        float d;
        vec3 back=leavePiece(part,vRest,R,d);
        vec4 slip=ribbon(core*vRest,core*R,d,int(seed(id,1).w),part);
        vec3 exitRay=refract(R,-back,1.5178);
        if(dot(exitRay,exitRay)<.001)exitRay=reflect(R,back);
        vec3 ref=textureCubeUV(envMap,envMapRotation*transpose(pose)*exitRay,.205).rgb;
        float f=.043+.957*pow(1.-clamp(dot(N,-I),0.,1.),5.);
        vec3 light=slip.rgb+slip.w*(.063*vec3(.67,.917,.966)+ref*.52/(vec3(1.)+.22*ref));
        outgoingLight=outgoingLight*.43+light*(1.-f)+vec3(.028,.046,.053)*(1.-vIndex.z);
        #include <opaque_fragment>`)
  }
  m.customProgramCacheKey=()=>intact?'table-whole':'table-cut'
  return m
}
function glassMaterial(uniforms,index=-1){
  const m=physical(0xffffff,0,.06,{transmission:1,ior:1.518,thickness:10,envMapIntensity:.66,specularIntensity:1.})
  m.userData.noOcclusion=true
  const intact=index>=0
  m.onBeforeCompile=s=>{
    Object.assign(s.uniforms,uniforms)
    s.uniforms.marble={value:index}
    s.vertexShader=params+(intact?'uniform float marble;':'uniform sampler2D glassParts;attribute vec3 rest;attribute vec2 tag; attribute float fragmentId; attribute float crease;')+
      '\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n'+(intact?
        'vIndex=vec3(-1.,marble,1.);vRest=position;vEdge=vec3(6.);':
        'transformed=frameR*position+vec3(A.w,B.w,C.w);vIndex=vec3(fragmentId,tag.x,tag.y);vRest=rest;vEdge=vec3(crease*.002);'))
    if(!intact)s.vertexShader=s.vertexShader.replace('#include <beginnormal_vertex>',`
      int row=int(fragmentId);
      vec4 A=texelFetch(glassParts,ivec2(0,row),0);
      vec4 B=texelFetch(glassParts,ivec2(1,row),0);
      vec4 C=texelFetch(glassParts,ivec2(2,row),0);
      mat3 frameR=transpose(mat3(A.xyz,B.xyz,C.xyz));
      #include <beginnormal_vertex>
      objectNormal=frameR*objectNormal;`)
    s.fragmentShader=params+s.fragmentShader.replace('void main() {', lib+'\nvoid main() {')
      .replace('#include <roughnessmap_fragment>','float roughnessFactor=roughness;\n'+surface)
      .replace('#include <normal_fragment_maps>',`
        vec3 slope=grain.rgb+coarse.rgb+fine.gbr-vec3(1.48);
        vec3 startN=toRest*inverseTransformDirection(normal,viewMatrix);
        vec3 ripple=wallner(vRest,startN,shape.w,1.,frost,shimmer);
        vec3 normal0=mix(startN,ripple,fresh);
        float roughEdge=clamp(.37+.376*grain.x+.307*fine.y,0.,1.);
        vec3 uneven=freshet(vRest*vec3(3.1,2.3,3.1)+1.37).xyz-.5;
        normal0+=slope*(.009+.041*fresh+.41*rim*roughEdge+.107*dust)+.014*uneven;
        normal=normalize(mat3(viewMatrix)*transpose(toRest)*normal0);
        roughnessFactor=clamp(roughnessFactor+fresh*frost,.041,.433);
        shimmer*=fresh;`)
      .replace('#include <transmission_fragment>',transmission)
  }
  m.customProgramCacheKey=()=>intact?'whole-glass':'broken-glass'
  return m
}
export function glassSkin(data){
  const s=data.skin
  const scale=(a,u)=>{
    const f=new Float32Array(a.length)
    for(let i=0;i<a.length;i++)f[i]=a[i]*u
    return f
  }
  return {...s,motion:data.motion,life:data.life,
    vertices:scale(s.vertices,s.tables.vertices.scale),
    rest:scale(s.rest,s.tables.rest.scale),
    tables:{...s.tables,motion:data.tables.motion}}
}
// The optical surface stays in object space in GPU memory. Change only
// the active triangle runs and the handful of rigid matrices every tick.
function opticalMesh(parent,surface,material,pose){
  const {vertices,bodies,normals,rest,tag,edge,index,support}=surface
  const g=new T.BufferGeometry()
  const ids=new Uint16Array(vertices.length/3)
  for(let j=0;j<bodies.length;j+=3)ids.fill(bodies[j],bodies[j+1],bodies[j+1]+bodies[j+2])
  const attr=(name,a,n,normalized=false)=>g.setAttribute(name,new T.BufferAttribute(a,n,normalized))
  attr('position',vertices,3);attr('normal',normals,3,true);attr('fragmentId',ids,1)
  attr('rest',rest,3);attr('tag',tag,2);attr('crease',edge,1)
  const visible=new Uint8Array(pose.count),slice=new Uint32Array(pose.count*2)
  const draw=new T.BufferAttribute(new Uint32Array(index.length),1).setUsage(T.DynamicDrawUsage)
  g.setIndex(draw)
  for(let k=0;k<index.length;){
    const id=ids[index[k]],start=k
    while(k<index.length&&ids[index[k]]===id)k+=3
    slice[id*2]=start;slice[id*2+1]=k
  }
  const frustum=new T.Frustum(),pv=new T.Matrix4(),bound=new T.Sphere()
  const o=mesh(parent,g,material);o.frustumCulled=false;o.castShadow=false
  g.setDrawRange(0,0)
  function prepare(camera){
    frustum.setFromProjectionMatrix(pv.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
    let changed=false
    for(let j=0;j<bodies.length;j+=3){
      const b=bodies[j],i=b*12
      const m=pose.matrices
      bound.center.set(m[i+3],m[i+7],m[i+11])
      bound.radius=support[j+2]*.001+.48
      const state=pose.active[b]&&Number(frustum.intersectsSphere(bound))
      if(state!==visible[b]){visible[b]=state;changed=true}
    }
    if(!changed)return
    let k=0,start=-1,end=-1
    for(let id=0;id<=visible.length;id++){
      if(visible[id]&&end===slice[2*id]){end=slice[2*id+1];continue}
      if(end>start){
        draw.array.set(index.subarray(start,end),k)
        k+=end-start
      }
      if(visible[id]){start=slice[2*id];end=slice[2*id+1]}
      else start=end=-1
    }
    g.setDrawRange(0,k);draw.clearUpdateRanges()
    if(k){draw.addUpdateRange(0,k);draw.needsUpdate=true}
  }
  return {o,g,prepare}
}
export function makeMarbles(stage,data){
  const {meta}=data,{piece}=stage.rig
  ram(stage,meta.die,0,17)
  const map=atlas(data),surface=glassSkin(data),tree=shardTree(data),pose=reloading(data,surface,glassPoses(data,surface))
  const uniforms={glassMist:{value:volume(stage)},glassTree:{value:tree.texture},lastJunction:tree.limit,opticalBudget:{value:65},
    pearlCount:{value:meta.glass.length},glassParts:{value:map.image},glassSeeds:{value:map.info},glassToolRadius:{value:meta.die},
    glassToolHeight:{value:stage.rig.head.position.y},blemish:{value:stage.maps.milledP}}
  const lights=group(stage.rig.structure)
  const caustic=glassCaustics(lights,stage,data)
  const mist=powder(stage,0xd1dcde)
  const crushing=meta.events.find(e=>e.kind==='bottom').t
  const sphere=new T.SphereGeometry(1,128,96)
  const low=new T.SphereGeometry(1,48,36)
  const intact=meta.glass.map((d,i)=>{
    const o=mesh(piece,sphere,glassMaterial(uniforms,i),...d.p)
    o.scale.setScalar(d.r)
    return {o,d,coat:o.material,reflection:reflectedGlass(uniforms,i)}
  })
  const chips=fragments(piece,data,reflectedGlass(uniforms),{rest:3,tag:3},pose)
  const high=opticalMesh(piece,surface,glassMaterial(uniforms),pose)
  const deferred=stage.r.extensions.has('EXT_color_buffer_float')?
    glassFilm(stage,high,piece,uniforms,glassMaterial(uniforms)):null
  let live=false
  const scatter=splinters(piece,data,palettes)
  const shot=macro({width:115,end:154,y:17.6,low:8.1,pitch:.257,final:.339,yaw:-.224,near:12,distance:591,range:[.63,4.4]})
  return {radius:54,height:meta.height,headRadius:meta.die,shot,minWidth:.76,
    draw(s){
      for(const {o,d} of intact){
        o.visible=s.t<d.breakAt-.00000025
        o.position.y=o.scale.y=Math.min(s.gap*.5,d.r)
      }
      const ceiling=s.reseat?s.gap:null
      chips.draw(s.i,null,ceiling,s.loose?.frames)
      chips.o.visible=false
      let emitting=null
      for(const g of meta.glass)if(s.t>=g.breakAt)emitting=g
      if(emitting&&s.t-emitting.breakAt<.51){
        const t=s.t-emitting.breakAt+(s.live?.air||0),spread=.4+.6*(1.-Math.exp(-t*47.))
        const [x,y,z]=emitting.p
        mist.at(t,s.gap,59.*spread,y*.963,51.*spread,y*.61,.0053,.112,x,z)
      }else{
        mist.at(s.t<crushing-.526?-1:s.t-crushing+.526+(s.live?.air||0),s.gap,56.,7.3,51.,2.,.00241,.359)
      }
      scatter(s.t,s.materialGap,s.loose?.fines)
      map.update(chips.pose,s.t)
      tree.update(s.loose?.frames?NaN:s.i,chips,ceiling)
      uniforms.opticalBudget.value=[29,75,160][stage.quality??1]
      uniforms.glassToolHeight.value=s.gap
    },
    afterFrame(s){
      if(!stage.rig.head.visible)uniforms.glassToolHeight.value=100000
      caustic.update(s.t,uniforms.glassToolHeight.value)
      high.prepare(stage.camera)
      live=tree.limit.value>0
      high.o.visible=high.g.drawRange.count>0
    },
    ...(__DEV__?{probe:uniforms}:{}),
    indirect(enabled){
      for(const {o,coat,reflection} of intact){
        o.geometry=enabled?low:sphere
        o.material=enabled?reflection:coat
      }
      chips.o.visible=enabled&&live
      const show=!enabled&&high.g.drawRange.count>0
      const useFilm=deferred&&stage.quality!==2
      high.o.visible=show&&!useFilm
      deferred?.prepare(show&&!!useFilm)
    },
    dispose(){
      for(const {reflection} of intact)reflection.dispose()
      mist.dispose();deferred?.dispose();caustic.dispose();low.dispose();map.dispose();tree.dispose();clearGroup(lights)
    }
  }
}
