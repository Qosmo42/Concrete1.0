import {T} from '../../../src/core.js'

// A small neighbourhood of the moving moulds. Use oriented bearing
// surfaces from the solver, tapered at the edge of this local estimate.
const capacity=26
export function neighbours(N,resin){
  const table=new Float32Array(N*capacity*16)
  const texture=new T.DataTexture(table,capacity*4,N,T.RGBAFormat,T.FloatType)
  texture.needsUpdate=true
  const columns=new Float32Array(16*N)
  const order=Array.from({length:N},(_,i)=>i),distance=new Float64Array(N)
  function update(drive,extruded=null){
    for(let j=0;j<N;j++){
      const k=j*16,c=resin[j>>1]
      const x=drive[k+3],y=drive[k+4],z=drive[k+5],w=drive[k+6]
      const d=drive[k+7]
      columns.set([drive[k],drive[k+1],drive[k+2],4.8-d*.5,
        1-2*(y*y+z*z),2*(x*y+w*z),2*(x*z-w*y),7.904+.17*d+.14*Math.min(1,d/.63),
        2*(x*y-w*z),1-2*(x*x+z*z),2*(y*z+w*x),7.915,c.r,c.g,c.b,1],k)
    }
    if(extruded)for(let i=0;i<N;i++){
      const k=i*16
      if(drive[k+12]>.5)columns.set(extruded.subarray(k,k+12),k)
    }
    for(let j=0;j<N;j++){
      const k=16*j
      for(let i=0;i<N;i++){
        const h=16*i
        const d=(columns[k]-columns[h])**2+(columns[k+1]-columns[h+1])**2+(columns[k+2]-columns[h+2])**2
        distance[i]=i!==j&&drive[h+12]>.5?d:Infinity
      }
      order.sort((a,b)=>distance[a]-distance[b]||a-b)
      let cursor=capacity*k
      const last=distance[order[capacity-1]]
      for(let i=0;i<capacity;i++){
        const v=order[i],d=distance[v]
        if(d>=940){table[cursor+3]=-1;break}
        table.set(columns.subarray(v*16,v*16+16),cursor)
        const joint=(j>>1)===(v>>1)?Math.min(1,Math.max(0,(drive[k+11]-.64)/.36)):1
        table[cursor+15]=joint*Math.min(1,Math.max(0,(Math.min(940,last)-d)/221))
        cursor+=16
      }
    }
    texture.needsUpdate=true
  }
  return {texture,update}
}

export const ambientLibrary=`
  uniform highp sampler2D neighbours;
  vec3 localRadiance(vec3 light,vec3 albedo,vec3 p,vec3 n,vec3 look){
    float occlusion=0.,touch=0.,refl=0.,aoHigh=0.;
    vec3 bleed=vec3(0.),colour=vec3(0.);
    int index=int(mold.z+.5);
    vec3 reflectedRay=reflect(-look,n);
    for(int i=0;i<${capacity};i++){
      ivec2 at=ivec2(4*i,index);
      vec4 core=texelFetch(neighbours,at,0);
      if(core.w<.0)break;
      vec3 delta=p-core.xyz;
      if(dot(delta,delta)>641.)continue;
      vec4 X=texelFetch(neighbours,at+ivec2(1,0),0);
      vec4 Y=texelFetch(neighbours,at+ivec2(2,0),0);
      vec4 ink=texelFetch(neighbours,at+ivec2(3,0),0);
      mat3 R=mat3(X.xyz,Y.xyz,cross(X.xyz,Y.xyz));
      vec3 local=delta*R;
      vec3 N=n*R;
      vec3 bounds=vec3(Y.w,core.w,X.w);
      vec3 v=clamp(local+N*.47,-bounds,bounds)-local;
      float ds=dot(v,v);
      if(ds>166.)continue;
      float gap=sqrt(ds+.026);
      vec3 c=clamp(local+N*3.,-bounds,bounds)-local;
      float toward=smoothstep(-.231,.73,dot(N,c)*inversesqrt(dot(c,c)+.091));
      float layer=toward*ink.w/(1.+.128*ds+.257*gap);
      float side=max(.0,dot(normalize(v+N*.061),N));
      occlusion+=layer;
      touch=max(touch,ink.w*(.17+.83*side)/(1.+.67*gap+1.13*ds));
      bleed+=layer*ink.rgb;
      float up=max(0.,(R*v).y/gap);
      aoHigh=max(aoHigh,layer*up);
      // Soft reflected footprint on polished plastic. The exit of the
      // ray from the broad patch is an angular, rather than a pixel mask.
      vec3 axis=reflectedRay*R;
      float k=max(.0,dot(-local,axis));
      vec3 q=max(vec3(0.),abs(local+axis*k)-bounds);
      float l=dot(q,q);
      float weight=ink.w*smoothstep(.01,2.9,k)/(1.+.006*k*k+l/(.482+.057*k*k));
      refl+=weight;colour+=weight*ink.rgb;
    }
    float occ=1.-exp(-.713*occlusion);
    float shading=(1.-occ*.651)*(1.-.42*touch)*(1.-.171*aoHigh);
    vec3 ambient=albedo*bleed*(.254/(1.+.61*occlusion));
    float theta=1.-clamp(dot(look,n),0.,1.);
    float spec=(.037+.245*pow(theta,4.))/(.91+refl);
    return light*shading+ambient+.78*spec*colour;
  }
`
export const ambientPost=`
  outgoingLight*=.54+.46*inside;
  vec3 wo=(vec4(vViewPosition,0.)*viewMatrix).xyz;
  vec3 Nworld=(vec4(normal,0.)*viewMatrix).xyz;
  outgoingLight=localRadiance(outgoingLight,diffuseColor.rgb,cameraPosition-wo,Nworld,normalize(wo));
`
