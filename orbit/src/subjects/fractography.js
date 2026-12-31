// A fresh glass surface has a smooth origin, a band of waviness and
// increasingly fine radial hackle. Trace the broad relief at both interfaces.
// The direction of the fine streaks is tangent to the moving crack front.
export const glassRoughness=`
  uniform highp sampler3D glassMist;
  vec4 freshet(vec3 x){return textureLod(glassMist,x*.0138888889,0.);}
  vec3 wallner(vec3 p,vec3 face,float mm,float detail,out float rough,out float gleam){
    vec3 worldPoint=p*mm;
    float orient=dot(p,vec3(.214,1.,.135));
    vec3 origin=vec3(-.081,orient>.0?.989:-.971,.044);
    vec3 r=(p-origin)*mm;
    float d=max(.001,length(r));
    vec3 forward=r/d;
    vec3 edge=normalize(cross(face,forward)+vec3(.0001));
    vec4 a=freshet(.29*worldPoint)-.5;
    vec4 b=freshet(1.54*worldPoint+.41*a.yzw)-.5;
    vec4 u=freshet(.073*worldPoint+3.5)-.5;
    float close=smoothstep(.51,.92,abs(orient));
    float swept=d+.337*sin(.71*d+3.7*face.y)+.76*a.y+.127*b.z;
    float lines=.38*sin(5.9*swept+.814*a.w)+.81*sin(1.277*swept);
    float rim=smoothstep(-.211,.356,1.15*a.z+b.y*.51+.41*u.x+.17*close);
    vec3 lobe=forward*lines+u.xwz*1.23+a.zyx*.927;
    vec3 shift=.113*lobe+.041*b.xwz;
    rough=.032+.044*rim+.018*close;
    gleam=.0;
    if(detail>.1){
      vec3 phase=forward*min(21.,d+10.)+vec3(0.,.127*swept,.0);
      vec4 tear=freshet(phase*4.81+a.wzy*1.246)-.5;
      vec4 sharp=freshet(worldPoint*13.2)-.5;
      float scale=smoothstep(.09,.51,abs(lines)+.07)-.4;
      float gather=.37*close+smoothstep(.037,.397,tear.y+.21*rim+.36*sharp.x);
      float wake=cos(22.3*swept+1.48*tear.r);
      gleam=smoothstep(.24,.539,tear.g+.21*sharp.x+.131*scale)*(.263+.69*rim);
      rough+=.037*gather+.016*wake+.038*sharp.a;
      shift+=.095*gather*(tear.x*edge+.63*forward*(.36*wake+tear.z));
      shift+=.038*sharp.yxz+.043*rim*tear.xyz;
    }
    return normalize(face+shift);
  }

  // Ring cracks from the contact circles. Limit each conical sheet to
  // the distance it has propagated before the first macroscopic split.
  // Use the actual path inside the glass, including the opposite pole.
  vec3 hertzWhite(vec3 p,vec3 v,float dist,float advance,float grain){
    vec3 response=vec3(0.);
    float progress=smoothstep(.51,.999,advance);
    if(progress<=.0)return response;
    for(int j=0;j<2;j++){
      float k=j==0?.913:.762;
      float signY=j==0?1.:-1.;
      float base=.052+.024*progress;
      float r=base+k*(1.-p.y*signY);
      float dr=k*v.y*signY;
      float A=dot(v.xz,v.xz)-dr*dr;
      float B=dot(p.xz,v.xz)+dr*r;
      float C=dot(p.xz,p.xz)-r*r;
      float rad=B*B-A*C;
      if(rad<0.||abs(A)<.00001)continue;
      for(int h=0;h<2;h++){
        float t=(-B+(h==0?-1.:1.)*sqrt(rad))/A;
        if(t<.0||t>=dist)continue;
        vec3 q=p+t*v;
        float z=1.-signY*q.y;
        float depth=progress*(.027+.337*progress+.057*sin(16.*q.z+15.*q.x)+.061*grain);
        float mask=1.-smoothstep(depth-.017,depth+.013,z);
        vec3 normal=normalize(vec3(q.x,signY*k*length(q.xz),q.z));
        float fresnel=1.-smoothstep(.51,.82,abs(dot(normal,v)));
        float veil=.14+.66*fresnel+.571*grain;
        response+=vec3(.814,.975,1.02)*progress*mask*veil*(1.04-.319*t);
      }
    }
    return response;
  }

  // Incipient opening of the actual primary meridians. The intersections
  // are inside the material, including the reflected view of the far side.
  // Propagate short, irregular fronts from the two loaded poles.
  vec3 sheetCracks(int id,vec3 p,vec3 v,float d,float advance,float grain,out vec3 n,out float near,out float weight){
    float open=smoothstep(.731,1.,advance);
    float rupture=smoothstep(.892,1.,advance);
    float light=0.;
    n=vec3(0.,1.,0.);near=d;weight=.0;
    for(int j=0;j<13;j++){
      vec4 plane=seed(id,16+j);
      if(dot(plane.xyz,plane.xyz)<.2)break;
      float seq=fract(.173*float(id)+float(j)*.61803);
      float facing=dot(plane.xyz,v);
      if(abs(facing)<.00001)continue;
      float ds=plane.w-dot(plane.xyz,p);
      float f=ds/facing;
      float polarity=seq<.45?-1.:1.;
      float wave=freshet(p*11.261+plane.xyz*6.).a-.5;
      float reach=(.21*open+1.15*rupture)*(.29+.88*seq);
      float edge=1.-p.y*polarity;
      float lip=1.-smoothstep(.00031,.0043,abs(ds+.0021*wave+.00097*grain));
      light+=lip*(1.-smoothstep(reach-.063,reach,edge))*(.647+.692*grain);
      if(f<=0.||f>=d)continue;
      vec3 contact=p+v*f;
      float across=dot(contact.xz,vec2(-plane.z,plane.x));
      vec3 fracture=freshet(8.*contact+plane.xyz*21.+float(j)).rgb-.5;
      vec3 tear=freshet(56.*contact+3.7*fracture.zyx).rgb-.5;
      float tip=reach+polarity*contact.y-1.-.327*abs(across)+fracture.y*.263+.063*tear.x;
      float flashed=1.-smoothstep(.0,.011,abs(tip));
      float veil=.081+.837*(1.-smoothstep(.663,.8,abs(facing)));
      float frost=veil*(.037+.026*fracture.y+.083*grain);
      float spread=smoothstep(-.013,.018,tip);
      light+=(flashed*(.098+.23*tear.z)+frost*spread)*(1.-.397*f);
      if(f<near&&tip>-.013&&spread*veil>.18*weight){
        n=normalize(plane.xyz+.034*fracture+.015*tear);
        weight=clamp(.86*spread*veil*open*(1.+.284*fracture.x),0.,.91);
        near=f;
      }
    }
    return vec3(.841,.911,1.)*clamp(light*open,.0,.61);
  }
`
