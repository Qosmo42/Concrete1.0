import { V, sub, add, cross, sin, cos, PI, X, Y, Z } from '../math.mjs'

const vertex = `
varying vec3 faceDir,lit,coord;
varying vec4 data;
mat3 spin(vec3 a, float b){
 float c=cos(b),s=sin(b);
 return mat3(c)+mat3(0.,a.z,-a.y,-a.z,0.,a.x,a.y,-a.x,0.)*s+outerProduct(a,a)*(1.-c);
}
void main(){
 float t=(frame-when.x)/when.y;
 if(t<0.||t>1.){gl_Position=vec4(3.,3.,3.,1.);return;}
 float g=(frame-when.x)/60.;
 float size=smoothstep(0.,when.w>.5?.24:.045,t);
 float melt=smoothstep(.68,1.,t);
 vec3 p=origin;
 vec3 dp=position;
 vec3 n=facet;
 if(when.w<.5){
    float fall=12.;
    float hit=(velocity.y+sqrt(max(0.,velocity.y*velocity.y+2.*fall*p.y)))/fall;
    p+=velocity*g;
    p.y-=fall*g*g*.5;
    if(g>hit){
      float dt=g-hit;
      p.y=max(.01,.36*(fall*hit-velocity.y)*dt-.5*fall*dt*dt);
      p.xz-=velocity.xz*dt*.66;
    }
    mat3 q=spin(axis.xyz,min(g,hit+.19)*axis.w);
    dp=q*position;
    n=q*facet;
 }else if(when.w>1.5){
    p+=velocity*(1.-exp(-2.25*g))*.444;
    p.xz+=vec2(sin(axis.w+5.*g),cos(axis.w+5.*g))*.127;
    p.y-=1.8*g*g;
    mat3 q=spin(axis.xyz,g*axis.w);
    dp=q*position;
    n=q*facet;
 }else{
    p.y-=melt*.65;
 }
 vec3 w=p+dp*size*(1.-melt);
 faceDir=n;coord=origin+position;
 data=vec4(t,when.z,when.w,position.y);
 lit=ink;
 gl_Position=projectionMatrix*modelViewMatrix*vec4(w,1.);
}
`
const fragment = `
varying vec3 faceDir,lit,coord;
varying vec4 data;
void main(){
 vec3 n=normalize(faceDir);
 float t=data.x;
 float cold=max(0.,dot(n,normalize(vec3(.56,.56,-.64))));
 float light=max(0.,dot(n,normalize(vec3(-.7,.35,.17))));
 float back=max(0.,dot(n,normalize(vec3(.13,.55,.76))));
 vec3 base=vec3(.013,.01,.008)+vec3(.097,.114,.133)*cold+.038*back;
 vec3 c=base+lit*(.013+light*.57)*(1.-smoothstep(0.,.65,t));
 if(data.y>.5){
    float peak=pow(max(0.,1.-abs(data.w-.028)*2.),2.);
    float flash=1.-smoothstep(.04,.52,t);
    float shine=pow(max(cold,back),6.);
    vec2 uv=coord.xy+coord.z*vec2(.739,.391);
    vec4 ice=grit(uv*.63+n.xy*.11);
    float vein=pow(max(.0,1.-ice.b),6.);
    float core=pow(max(.0,1.-data.w),2.);
    float faceting=max(.0,.009+.123*back+.003*light+.166*cold+.24*peak*flash);
    c=base*.23+lit*faceting*(.34+.79*ice.g+max(.0,data.w)*.6+vein*.32);
    c+=sqrt(lit)*(shine*.92+.21*vein*(ice.r*.6+.4))*(.53+.91*flash);
    c+=vec3(.032,.16,.37)*core*ice.r;
 }else if(data.z>1.5)c=lit*(.11+.49*light+.69*pow(cold,3.));
 gl_FragColor=vec4(c,1.);
}
`
export function shards(batch, rand) {
  const pieces = batch(
    'Spall and prisms',
    [
      ['position', 3],
      ['origin', 3],
      ['velocity', 3],
      ['facet', 3],
      ['axis', 4],
      ['when', 4],
      ['ink', 3],
    ],
    vertex,
    fragment,
    { add: false, opaque: true },
  )
  function chip(
    p,
    f,
    v,
    life,
    size,
    c,
    { cold = false, mode = 0, dir = Y, slender = 1, thick = 1 } = {},
  ) {
    const spinner = V(rand() - 0.5, rand() - 0.5, rand() - 0.5)
      .normalize()
      .toArray()
      .concat((rand() - 0.5) * 41)
    const put = (a, b, d) => {
      const n = cross(sub(b, a), sub(d, a)).normalize()
      for (const t of [a, b, d])
        pieces.indices.push(pieces.point(t, p, v, n, spinner, [f, life, cold ? 1 : 0, mode], c))
    }
    const dirN = dir.clone().normalize()
    const nx = cross(dirN, Math.abs(dirN.x) > 0.97 ? Z : X).normalize(),
      nz = cross(nx, dirN)
    const reach = size * slender
    const root = add(V(), dirN, -reach * (mode === 1 ? 0.1 : 0.66))
    const head = add(V(), dirN, reach).addScaledVector(nx, size * (rand() - 0.5))
    const rim = [],
      belt = [],
      n = mode === 1 ? 5 : 4
    for (let i = 0; i < n; i++) {
      const a = ((i + rand() * 0.36) * 2 * PI) / n
      const dp = nx
        .clone()
        .multiplyScalar(size * cos(a))
        .addScaledVector(nz, size * thick * sin(a))
      rim.push(add(dp, dirN, reach * (mode === 1 ? 0.44 + rand() * 0.34 : rand() * 0.4 - 0.2)))
      if (mode === 1) belt.push(add(dp.multiplyScalar(1.07), dirN, -reach * 0.22))
    }
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n
      put(head, rim[j], rim[i])
      if (mode === 1) {
        put(rim[i], rim[j], belt[j])
        put(rim[i], belt[j], belt[i])
      } else put(root, rim[i], rim[j])
    }
  }
  return { chip, flush: pieces.flush }
}
