import {T} from '../../../src/core.js'

// Use an unfiltered table. Each row has 1024 texels on WebGL2 devices,
// independent of the number of vertices in any one fragment.
function buffer(size,width=1024){
  const height=Math.ceil(size/width)
  const v=new Float32Array(4*width*height)
  const map=new T.DataTexture(v,width,height,T.RGBAFormat,T.FloatType)
  map.magFilter=map.minFilter=T.NearestFilter
  map.generateMipmaps=false;map.needsUpdate=true
  return {map,v}
}
export function alloy(stage,data){
  if(!data.facetRoot)return null
  const {facetRoot:roots,facetBox:boxes,facetOrder:ids,vertices,region,facetOrigin:centers}=data
  const n=roots.length-1
  const poses=buffer(n*5,5)
  const nodes=buffer(boxes.length/4)
  const tris=buffer(ids.length*3)
  nodes.v.set(boxes)
  for(let i=0;i<n;i++){
    const h=i*20
    poses.v.set(centers.subarray(i*3,i*3+3),h+12)
    poses.v[h+15]=roots[i];poses.v[h+16]=roots[i+1]
  }
  const a=tris.v
  for(let i=0;i<ids.length;i++){
    const x=9*ids[i],k=i*12
    for(let j=0;j<3;j++){
      a[k+j]=vertices[x+j]
      a[k+4+j]=vertices[x+j+3]-vertices[x+j]
      a[k+8+j]=vertices[x+j+6]-vertices[x+j]
    }
    a[k+3]=region[ids[i]*3]
  }
  const enabled={value:0}
  let last=-1
  const api={uniforms:{trees:{value:nodes.map},corners:{value:tris.map},transforms:{value:poses.map},traceCount:enabled},
    update(time,rig){
      if(last===time)return
      last=time
      enabled.value=rig?n:0
      if(!rig)return
      for(let j=0;j<n;j++){
        poses.v.set(rig.matrices.subarray(j*12,j*12+12),j*20)
        poses.v[j*20+17]=rig.active[j]
      }
      poses.map.needsUpdate=true
    },
    dispose(){poses.map.dispose();nodes.map.dispose();tris.map.dispose()}}
  return api
}

// Tree links encode an absolute escape address on internal nodes. Bounds
// are in the same local frame as the original triangles, in millimetres.
export const rayLibrary=`
  uniform highp sampler2D trees, corners, transforms;
  uniform int traceCount;
  vec4 metalCell(sampler2D cells,int j){return texelFetch(cells,ivec2(j&1023,j>>10),0);}
  float searchShards(vec3 w,vec3 ray,int from,inout float farHit,out vec3 normalHit){
    float surface=0.;
    for(int part=0;part<traceCount;++part){
      if(part==from)continue;
      vec4 endNode=texelFetch(transforms,ivec2(4,part),0);
      if(endNode.y<.5)continue;
      vec4 u=texelFetch(transforms,ivec2(0,part),0);
      vec4 v=texelFetch(transforms,ivec2(1,part),0);
      vec4 a=texelFetch(transforms,ivec2(2,part),0);
      vec4 zero=texelFetch(transforms,ivec2(3,part),0);
      mat3 back=mat3(u.xyz,v.xyz,a.xyz);
      vec3 p=back*(w-vec3(u.w,v.w,a.w)),d=back*ray;
      vec3 invD=1./(d+vec3(1.e-21));
      int root=int(zero.w);
      int stop=int(endNode.x);
      int j=root;
      for(int cost=0;cost<1192&&j<stop;++cost){
        vec4 lo=metalCell(trees,2*j);
        vec4 hi=metalCell(trees,2*j+1);
        vec3 l=(lo.xyz-vec3(.000015)-p)*invD;
        vec3 h=(hi.xyz+vec3(.000015)-p)*invD;
        vec3 e=min(l,h),f=max(l,h);
        float near=max(.004,max(e.x,max(e.y,e.z)));
        float outT=min(farHit,min(f.x,min(f.y,f.z)));
        if(outT<near){
          j=lo.w<0.?int(-lo.w):j+1;
          continue;
        }
        j+=1;
        if(hi.w==0.)continue;
        int first=3*int(lo.w);
        for(int s=0;s<int(hi.w);++s){
          vec4 corner=metalCell(corners,first+3*s);
          vec3 du=metalCell(corners,first+3*s+1).xyz;
          vec3 dv=metalCell(corners,first+3*s+2).xyz;
          vec3 delta=corner.xyz-p;
          vec3 n=cross(du,dv);
          float det=dot(d,n);
          if(abs(det)<1.e-12)continue;
          float t=dot(delta,n)/det;
          if(t<=.004||t>farHit)continue;
          vec3 hand=cross(delta,d);
          float x=dot(hand,dv)/det,y=-dot(hand,du)/det;
          if(min(x,y)<0.||x+y>1.)continue;
          surface=corner.w;
          farHit=t;
          if(surface<1.5){
            vec3 s0=p+d*t+zero.xyz;
            s0.xz*=smoothstep(12.06,12.39,24.36-abs(s0.y));
            n=s0;
          }
          normalHit=normalize(n)*back;
          normalHit*=dot(normalHit,ray)<0.?1.:-1.;
        }
      }
    }
    return surface;
  }
`

// Turned ram represented by the actual socket, stem, threaded collar and
// wide platen. Mirrors on the sides of chips can see the tool from outside.
export const toolReflection=`
  uniform float ballHeight;
  void cylinderHit(vec3 p,vec3 d,float radius,float low,float high,float bevel,inout vec4 hit){
    float t=(low-p.y)/d.y;
    if(d.y>.0001&&t>.001&&t<hit.w){
      vec2 h=p.xz+t*d.xz;
      float r=length(h);
      if(r<=radius){
        float e=smoothstep(radius-bevel,radius+.035,r);
        hit=vec4(normalize(vec3(h.x*e,-(1.-e*.87)*r,h.y*e)+vec3(0.,-.000001,0.)),t);
        return;
      }
    }
    float a=dot(d.xz,d.xz),b=dot(p.xz,d.xz);
    float delta=b*b-a*(dot(p.xz,p.xz)-radius*radius);
    if(a>.000001&&delta>=0.){
      t=(-b-sqrt(delta))/a;
      float y=p.y+t*d.y;
      if(t>.001&&t<hit.w&&y>low&&y<high){
        vec2 v=(p.xz+t*d.xz)/radius;
        hit=vec4(v.x,.0,v.y,t);
      }
    }
  }
  vec3 opposingMetal(vec3 point,vec3 ray,vec3 normalRay,float level){
    float radius=length(point.xz);
    float cut=mix(point.y,radius,abs(normalRay.y));
    float score=grit(vec3(.061*point.xz,3.84*cut)).x;
    float crossLay=textureLod(marks,point.xz*.016+vec2(.482,.317),max(1.37,level+.328)).g;
    float mark=sin(cut*21.91+score*1.227);
    float shoulder=step(31.42,radius);
    vec3 base=mix(vec3(.32,.334,.348),vec3(.122,.127,.142),shoulder)*(.589+.365*crossLay+.166*score+.046*mark);
    float gate=abs(normalRay.y);
    if(pair.z>.0){
      float nearPole=min(abs(radius-9.64),abs(radius-16.08));
      float grey=1.-smoothstep(.053,.359+.023*level,nearPole);
      float warm=1.-smoothstep(.039,.236+.017*level,abs(nearPole-.197));
      base*=1.-.731*grey*gate;
      base+=gate*warm*vec3(.076,.039,.014);
      float ring=abs(point.y-pair.x-4.42);
      if(radius>21.4)base*=1.-.763*(1.-smoothstep(.14,.98,ring));
    }
    float facing=abs(dot(ray,normalRay));
    vec3 bent=reflect(ray,normalRay);
    vec3 across=normalize(point-vec3(0.,ballHeight,.0)+vec3(.00001));
    float shield=max(.0,dot(-across,bent));
    float lengthB=length(point-vec3(.0,ballHeight,.0));
    float miss=lengthB*sqrt(max(.0,1.-shield*shield));
    float echo=smoothstep(.03,.81,shield)*(1.-smoothstep(5.,21.,miss));
    float aperture=smoothstep(11.71,27.,lengthB+.147*radius);
    float gapShade=.13+.836*aperture;
    vec3 paint=textureLod(captured,bent,min(8.2,level+3.95+1.45*gate)).rgb;
    vec3 lamp=paint/(1.+.534*paint);
    vec3 coat=lamp*(.23+.62*(1.-facing))*(1.-.681*echo);
    return (base*(.42+.205*(1.-gate*gate))+coat)*gapShade;
  }
  bool tooling(vec3 p,vec3 d,float level,float h,float radius,out vec3 color,out float t){
    if(h>1000.)return false;
    vec4 hit=vec4(.0,.0,.0,12000.);
    cylinderHit(p,d,radius,h,h+11.32,1.25,hit);
    if(pair.z>0.)cylinderHit(p,d,radius+.733,h+3.89,h+5.19,.26,hit);
    cylinderHit(p,d,31.,h+11.32,h+18.32,1.49,hit);
    cylinderHit(p,d,25.,h+16.32,h+40.32,.061,hit);
    cylinderHit(p,d,40.,h+38.32,h+46.32,1.5,hit);
    cylinderHit(p,d,93.,h+45.77,h+55.27,.061,hit);
    if(hit.w>=11999.)return false;
    color=opposingMetal(p+d*hit.w,d,hit.xyz,level);
    t=hit.w;
    return true;
  }
`
