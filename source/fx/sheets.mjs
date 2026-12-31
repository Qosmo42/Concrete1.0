import { add, sub, mid, V } from '../math.mjs'

const vertex = `
varying vec4 vTex;
varying vec3 hue;
varying float type;
void main(){
 float t=(frame-sweep.x)/sweep.y;
 float a=max(0.,t);
 vec3 p=position+drift*a+vec3(0.,.03*a*a,0.);
 vTex=vec4(sweep.z,sweep.w,t,weight.x);
 type=weight.y;
 hue=ink;
 gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
}
`
const fragment = `
varying vec4 vTex;
varying vec3 hue;
varying float type;
float blade(float x,float w){
 float d=x/max(w,.0001);return 1./(1.+d*d);
}
void main(){
 float u=vTex.x,x=vTex.y,t=vTex.z;
 if(t<-.002||t>1.||vTex.w<.001)discard;
 float a=clamp(t,0.,1.);
 vec2 uv=vec2(.022*x-.009*frame,1.13*u);
 vec2 w=grit(.48*uv+vec2(.03,.017*x)).rg-.5;
 float bend=(.046+.32*a)*w.g+.06*w.r;
 float v=u+bend;
 vec4 cloud=grit(vec2(.67*uv.x,v*.81-.15*a)+.067*w);
 vec4 fine=grit(vec2(uv.x*.44,v*1.8)+.08*w);
 float flow=cloud.g*.6+.26*cloud.r+.21*fine.g;
 float split=.46*flow+.22*fine.g+.22*cloud.b;
 float value=smoothstep(.26,.66,flow+.17*u-.46*a);
 float lifespan=pow(max(.0,1.-a),1.05)*vTex.w;
 float middle=smoothstep(.02,.66,v)*(1.-smoothstep(.79,1.03,v));
 float width=1.-smoothstep(.0,1.,a);
 float edge=.818+.11*a+(.01+.07*a)*w.r;
 float f=blade((u-edge)+.013*bend,.006+.012*width);
 float fringe=blade(v-.963,.0042)*smoothstep(.16,.55,flow);
 float strand=blade(v-.62-.28*(cloud.r-.45),.041)*split;
 vec3 emission=hue*(middle*(.11+value*value*.77+4.6*strand*flow)+.83*fringe)+hue*f*(1.8+2.8*flow);
 emission+=sqrt(hue)*pow(f,3.)*2.8;
 if(type<.5){
   float plasma=grit(vec2(.8*uv.x,v*.86-.22*a)+w*.156).b;
   emission+=hue*middle*value*(.08+2.4*pow(max(0.,1.-plasma),5.));
 }else if(type<1.5){
   emission*=.73;
   emission+=hue*(blade(v-.52,.004)+.82*blade(u-.74,.003))*value;
 }else{
   emission*=.88;
   float band=pow(.5+.5*cos(63.*v+5.*cloud.r),21.)*value;
   emission+=hue*band*middle*1.12;
 }
 float dissolve=(1.-smoothstep(.66,1.,a-.21*(flow-.5)))*smoothstep(.0,.19,u);
 gl_FragColor=vec4(emission*lifespan*dissolve,1.);
}
`

export function sheets(batch, rand) {
  const ribbon = batch(
    'Blade wakes',
    [
      ['position', 3],
      ['sweep', 4],
      ['weight', 2],
      ['ink', 3],
      ['drift', 3],
    ],
    vertex,
    fragment,
    { order: 7 },
  )
  function wake(points, { life = 14, hue, type = 0, power = 1, drift = V(), flare = 0.12, fade = 0 }) {
    let x = rand() * 22
    let prev = null
    const cuts = 7
    for (const [f, inner, edge, weight = 1] of points) {
      const tip = add(edge, sub(edge, inner), flare)
      if (prev) x += 0.78 * tip.distanceTo(prev)
      prev = tip
      for (let j = 0; j <= cuts; j++) {
        const u = j / cuts
        const v = mid(inner, tip, u)
        const h = typeof drift === 'function' ? drift(v, f, u) : drift
        const i = ribbon.point(v, [f, life, u, x], [weight * power, type], hue, h)
        if (j && i > cuts + 1 && f !== points[0][0]) {
          const k = i - cuts - 1
          ribbon.indices.push(k - 1, k, i - 1, i - 1, k, i)
        }
      }
    }
  }
  return { wake, flush: ribbon.flush }
}
