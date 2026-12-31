import {T} from '../../../src/core.js'

// Dynamic acceleration structure for reflections in the spring itself.
// The texture contains the same centre line as the visible surface.
// Neighbouring segments form a capsule union for secondary rays only.
export function wireRay(count,width,probe){
  const stride=3,n=Math.ceil((count-1)/stride)+1
  const array=new Float32Array(256*16*4)
  const map=new T.DataTexture(array,256,16,T.RGBAFormat,T.FloatType)
  const cage={value:map},ends={value:0}
  const dimensions={value:new T.Vector3(width*.498,.0,.0)}
  const pad=width*.508
  let used=0
  const index=1024
  function node(a,b){
    const i=used++,entry=4*(index+2*i)
    let x=1e6,y=1e6,z=1e6,X=-1e6,Y=-1e6,Z=-1e6
    if(b-a<=5){
      for(let j=4*a;j<=4*b;j+=4){
        x=Math.min(x,array[j]);y=Math.min(y,array[j+1]);z=Math.min(z,array[j+2])
        X=Math.max(X,array[j]);Y=Math.max(Y,array[j+1]);Z=Math.max(Z,array[j+2])
      }
      array[entry+7]=(a+1)*8+b-a
    }else{
      const mid=(a+b)>>1
      const l=node(a,mid),r=node(mid,b)
      x=Math.min(array[l],array[r]);y=Math.min(array[l+1],array[r+1]);z=Math.min(array[l+2],array[r+2])
      X=Math.max(array[l+4],array[r+4]);Y=Math.max(array[l+5],array[r+5]);Z=Math.max(array[l+6],array[r+6])
      array[entry+7]=0
    }
    array[entry]=x;array[entry+1]=y;array[entry+2]=z;array[entry+3]=used
    array[entry+4]=X;array[entry+5]=Y;array[entry+6]=Z
    return entry
  }
  function update(p){
    for(let j=0;j<n;j++){
      const k=Math.min(count-1,j*stride),i=4*j
      const a=p[k*3],b=p[k*3+1],c=p[k*3+2]
      array[i]=a;array[i+1]=b;array[i+2]=c;array[i+3]=k
    }
    used=0
    node(0,n-1)
    if(2*used+index>array.length/4||n>index)throw Error('弹簧反射表超出范围')
    for(let i=0;i<used;i++)for(let a=0;a<3;a++){
      array[(index+2*i)*4+a]-=pad
      array[(index+2*i)*4+a+4]+=pad
    }
    ends.value=used
    map.needsUpdate=true
  }
  return {update,uniforms:{cage,ends,dimensions,reflectedShop:{value:probe.texture}},
     set(h,r){dimensions.value.y=h;dimensions.value.z=r},
     dispose(){map.dispose()}}
}

export const windingRay=`
  uniform highp sampler2D cage;
  uniform highp samplerCube reflectedShop;
  uniform int ends;
  uniform vec3 dimensions;
  vec4 strand(int i){return texelFetch(cage,ivec2(i&255,i>>8),0);}
  void glimpse(vec3 o,vec3 d,vec3 a,vec3 b,float rr,inout vec4 hit){
    vec3 delta=b-a,q=o-a;
    float s=dot(delta,delta),c=dot(delta,d),e=dot(delta,q);
    float n=dot(d,q),j=dot(q,q)-rr;
    float A=s-c*c,B=s*n-c*e,C=s*j-e*e;
    float disc=B*B-A*C;
    if(disc<.0||A<.0000001)return;
    float t=(-B-sqrt(max(0.,disc)))/A;
    float k=e+t*c;
    if(k<.0||k>s){
      q=o-(k<0.?a:b);
      float u=dot(q,d);
      float f=u*u-dot(q,q)+rr;
      if(f<.0)return;
      t=-u-sqrt(max(0.,f));
    }else q-=delta*(k/s);
    if(t>.083&&t<hit.w)hit=vec4(normalize(q+d*t),t);
  }
  vec4 sweepWire(vec3 o,vec3 d,float distance) {
    vec4 hit=vec4(0.,0.,0.,distance);
    vec3 inv=mix(vec3(-1.),vec3(1.),step(vec3(0.),d))/max(abs(d),vec3(.0000001));
    int at=0;
    float rr=dimensions.x*dimensions.x;
    for(int k=0;k<136;k++){
      if(at>=ends)break;
      vec4 lo=strand(1024+at*2),hi=strand(1025+at*2);
      vec3 a=(lo.xyz-o)*inv,b=(hi.xyz-o)*inv;
      vec3 l=min(a,b),h=max(a,b);
      float near=max(max(l.x,l.y),max(.044,l.z));
      float far=min(min(h.x,h.y),min(hit.w,h.z));
      if(near>far){at=int(lo.w);continue;}
      at++;
      int index=int(hi.w);
      if(index==0)continue;
      int length=index&7,first=(index>>3)-1;
      vec3 p=strand(first).xyz;
      for(int i=0;i<5;i++){
        if(i>=length)break;
        vec3 q=strand(first+i+1).xyz;
        glimpse(o,d,p,q,rr,hit);
        p=q;
      }
    }
    return hit;
  }
  // One bounce from a real neighbouring turn, the underside of the
  // punch or the table. Keep the light cards in linear camera space.
  vec3 returnLight(vec3 world,vec3 V,vec3 N,vec3 image,float rough,float polished){
    vec3 d=reflect(-V,N);
    vec3 pos=world+.078*N;
    float crossing=160.;
    float h=dimensions.y;
    float kind=0.;
    if(d.y<-.0001){
      float t=-pos.y/d.y;
      if(t>.0&&t<crossing&&length(pos.xz+d.xz*t)<191.){crossing=t;kind=1.;}
    }else if(d.y>.0001&&h<1000.){
      float t=(h-pos.y)/d.y;
      if(t>.0&&t<crossing&&length(pos.xz+d.xz*t)<dimensions.z){crossing=t;kind=-1.;}
    }
    vec4 nearest=sweepWire(pos,d,crossing);
    bool own=nearest.w<crossing;
    if(!own&&kind==.0)return image;
    float dist=nearest.w;
    vec3 normal2=own?nearest.xyz:vec3(0.,kind,0.);
    float weighted=clamp(dot(-d,normal2),.0,1.);
    float edge=smoothstep(.03,.68,weighted);
    vec3 p=pos+d*dist;
    float f=1.-clamp(dot(N,V),.0,1.);
    float slope=f*f*f*f*f;
    float sky=smoothstep(.01,1.,.35+.7*normal2.y);
    float m=rough*rough*dist;
    vec3 light=textureLod(reflectedShop,reflect(d,normal2),min(8.,3.78+log2(1.+m))).rgb;
    float room=clamp(.81-.4*exp(-p.y*.062)-.332*exp(-max(.0,h-p.y)*.092),.19,.93);
    vec3 steel=vec3(.056,.059,.069)+.46*light/(.81+light);
    vec3 arriving;
    if(own){
      vec3 warm=vec3(.418,.018,.008)*(.666+sky*.671)+.136*steel;
      arriving=mix(warm,steel,polished)*room;
    }else arriving=mix(steel,vec3(.098,.107,.124),.38)*(kind<0.?.55:.84);
    float amount=(.275+.724*edge)/(1.+.108*m);
    float luster=mix(.063+.522*slope,.814+.14*slope,polished);
    vec3 transfer=arriving*luster;
    float damp=mix(.27+.36*slope,.84,polished);
    return mix(image,image*(1.-damp)+transfer,amount);
  }
`
