import {T} from '../../../src/core.js'

// A stackless three-dimensional index for secondary rays. Rebuild it at
// the requested pose. Nothing depends on which frame was shown last.
// Node layout: lower xyz / escape link, upper xyz / leaf part or -1.
export function shardTree(take){
  const count=take.life.length>>1,bodies=take.bodies
  const pixels=new Float32Array(256*4*Math.max(1,Math.ceil(count/64)))
  const texture=new T.DataTexture(pixels,256,pixels.length/1024,T.RGBAFormat,T.FloatType)
  const boxes=new Float32Array(count*6)
  const order=new Uint32Array(count)
  const limit={value:0}
  let nodes=0
  function pack(first,end){
    const n=nodes++,row=n*8
    let ux=1e6,uy=1e6,uz=1e6,vx=-1e6,vy=-1e6,vz=-1e6
    for(let j=first;j<end;j++){
      const i=order[j]*6
      ux=Math.min(ux,boxes[i]);uy=Math.min(uy,boxes[i+1]);uz=Math.min(uz,boxes[i+2])
      vx=Math.max(vx,boxes[i+3]);vy=Math.max(vy,boxes[i+4]);vz=Math.max(vz,boxes[i+5])
    }
    pixels[row]=ux;pixels[row+1]=uy;pixels[row+2]=uz
    pixels[row+4]=vx;pixels[row+5]=vy;pixels[row+6]=vz
    if(end===first+1){
      pixels[row+3]=nodes;pixels[row+7]=order[first]
      return
    }
    // A midpoint split prioritises the denser area at the die. Fall back
    // to a balanced leaf interval for almost coincident fracture fronts.
    const dx=vx-ux,dy=vy-uy,dz=vz-uz
    const axis=dx>dy?(dx>dz?0:2):(dy>dz?1:2)
    const pivot=axis===0?ux+vx:axis===1?uy+vy:uz+vz
    let l=first,r=end
    while(l<r){
      const i=order[l],k=i*6+axis
      if(boxes[k]+boxes[k+3]<pivot)l++
      else{order[l]=order[--r];order[r]=i}
    }
    if(l===first||l===end)l=(first+end)>>1
    pack(first,l);pack(l,end)
    pixels[row+3]=nodes;pixels[row+7]=-1
  }
  let prev=-1,ceiling=null
  function update(f,{p,pose},gap=null){
    if(f===prev&&ceiling===gap)return
    prev=f;ceiling=gap
    let total=0
    for(let j=0;j<bodies.length;j+=3){
      const b=bodies[j]
      if(!pose.active[b])continue
      const end=(bodies[j+1]+bodies[j+2])*3
      let ux=1e6,uy=1e6,uz=1e6,vx=-1e6,vy=-1e6,vz=-1e6
      for(let k=bodies[j+1]*3;k<end;k+=3){
        const x=p[k],y=p[k+1],z=p[k+2]
        ux=Math.min(ux,x);uy=Math.min(uy,y);uz=Math.min(uz,z)
        vx=Math.max(vx,x);vy=Math.max(vy,y);vz=Math.max(vz,z)
      }
      if(uy>152||vy< -30||ux>217||vx< -217||uz>217||vz< -217)continue
      const i=b*6,pad=.007
      boxes[i]=ux-pad;boxes[i+1]=uy-pad;boxes[i+2]=uz-pad
      boxes[i+3]=vx+pad;boxes[i+4]=vy+pad;boxes[i+5]=vz+pad
      order[total++]=b
    }
    nodes=0
    if(total)pack(0,total)
    limit.value=nodes
    texture.needsUpdate=true
  }
  return {texture,limit,update,dispose(){texture.dispose()}}
}

export const linksGLSL=`
  uniform int lastJunction;
  uniform int opticalBudget;
  uniform sampler2D glassTree;
  // Each local region is the intersection of the original ball and
  // all of its oriented cleavage half-spaces. Keep distances in mm.
  bool visitPart(int k,vec3 ro,vec3 ray,float end,out vec3 hit,out vec3 normalHit,out float along){
    vec4 A=plate(k,0),B=plate(k,1),C=plate(k,2);
    vec4 props=plate(k,3),center=plate(k,23);
    mat3 R=mat3(A.xyz,B.xyz,C.xyz);
    vec3 scale=vec3(1.,props.z,1.)/center.w;
    vec3 p=R*(ro-vec3(A.w,B.w,C.w))*scale+center.xyz;
    vec3 w=(R*ray)*scale;
    float dotPW=dot(p,w);
    float B2=dot(w,w);
    float delta=dotPW*dotPW-B2*(dot(p,p)-1.);
    if(delta<0.)return false;
    float term=sqrt(delta);
    float near=-(dotPW+term)/B2;
    float far=min(end,(term-dotPW)/B2);
    if(far<max(.021,near))return false;
    normalHit=p+w*near;
    int count=int(props.x);
    for(int j=0;j<19;j++){
      if(j>=count)break;
      vec4 plane=plate(k,j+4);
      float a=dot(plane.xyz,w);
      float h=plane.w-dot(plane.xyz,p);
      if(abs(a)<.0000007){
        if(h<-.00011)return false;
      }else{
        float d=h/a;
        if(a>0.)far=min(far,d);
        else if(d>near){near=d;normalHit=plane.xyz;}
      }
      if(far<max(.01,near))return false;
    }
    if(near<.014||far-near<.006)return false;
    hit=p+w*near;
    along=near;
    return true;
  }
  int nextGlass(vec3 ro,vec3 ray,int ignore,inout float end,out vec3 where,out vec3 surface){
    int result=-1;
    int node=0;
    vec3 inv=mix(vec3(-1.),vec3(1.),step(vec3(0.),ray))/max(vec3(.0000001),abs(ray));
    for(int j=0;j<175;j++){
      if(node>=lastJunction||j>=opticalBudget)break;
      ivec2 entry=ivec2(2*(node&127),node>>7);
      vec4 a=texelFetch(glassTree,entry,0);
      vec4 b=texelFetch(glassTree,entry+ivec2(1,0),0);
      vec3 x=(a.xyz-ro)*inv,y=(b.xyz-ro)*inv;
      vec3 mn=min(x,y),mx=max(x,y);
      float first=max(max(mn.x,mn.y),max(mn.z,.012));
      float last=min(min(mx.x,mx.y),min(mx.z,end));
      if(first>last){
        node=int(a.w);
        continue;
      }
      node++;
      int k=int(b.w);
      if(k<0||k==ignore)continue;
      vec3 pos,normalHit;float dist;
      if(visitPart(k,ro,ray,end,pos,normalHit,dist)){
        result=k;where=pos;surface=normalHit;end=dist;
      }
    }
    return result;
  }
`
