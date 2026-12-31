import { V, add, sin, cos, PI } from '../math.mjs'
const vertex = `
varying vec3 tint;
varying vec4 data;
varying float phase;
void main(){
 float t=clamp((frame-at.x)/at.y,0.,1.);
 float radius=at.z*(1.-pow(1.-t,3.3));
 vec3 p=position+offset*radius;
 tint=ink;
 data=vec4(offset.xz,t,at.w);
 phase=radius;
 gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
}
`
const fragment = `
varying vec3 tint;
varying vec4 data;
varying float phase;
void main(){
  float t=data.z;
  if(t<=0.||t>=1.)discard;
  vec2 pos=data.xy;
  vec2 uv=pos*(phase*.47);
  vec4 v=grit(uv+vec2(-.24*t,.13*t));
  vec4 g=grit(.73*uv+.1*(v.gb-.5));
  float d=length(pos);
  float r=d-.79+(g.r-.5)*.086+(v.g-.5)*.049;
  float swirl=g.g*.5+.56*v.g;
  float mist=exp(-11.*abs(r+.056))*smoothstep(.23,.72,swirl);
  float line=exp(-160.*abs(r+.007*(v.b-.5)));
  float inner=exp(-130.*abs(r+.078+.03*v.r));
  float pulse=.84*line+.4*inner;
  if(data.w>.5){
    float a=atan(pos.y,pos.x);
    float spokes=pow(max(.0,cos(24.*a)),36.);
    float h=pow(max(.0,cos(8.*a)),9.);
    float band=smoothstep(-.33,-.02,r)*(1.-smoothstep(-.04,.04,r));
    pulse+=spokes*band*.56+h*exp(-48.*abs(r+.21))*.5;
  }
  float center=pow(max(0.,1.-d),1.28);
  float score=pulse*(.07+1.38*swirl*swirl)+.62*mist+center*.28;
  vec3 glow=tint*score*pow(1.-t,2.2)*(1.-smoothstep(.88,1.,d));
  gl_FragColor=vec4(glow,1.);
}
`
export const mul = (col, p) => col.map((v) => v * p)
export const lift = (p, by = 0.05) => add(p, V(0, by, 0))
export const floor = (p, h = 0.036) => V(p.x, h, p.z)
export const ringAt = (p, a, r, y = 0) => add(p, V(r * cos(a), y, r * sin(a)))
export function ground(batch, rand, fx) {
  const pulses = batch(
    'Displacement rings',
    [
      ['position', 3],
      ['offset', 3],
      ['at', 4],
      ['ink', 3],
    ],
    vertex,
    fragment,
    { order: 4 },
  )
  function burst(p, f, r, c, life = 22, style = 0) {
    const emit = (i, j) => pulses.point(floor(p, 0.046), V(i, 0, j), [f, life, r, style], c)
    const a = emit(-1, -1)
    emit(-1, 1)
    emit(1, -1)
    emit(1, 1)
    pulses.join(a + 2)
  }
  function fissure(q, f, c, r, count, life = 55) {
    const { thread, jagged, shower, glowAt } = fx
    const base = floor(q)
    for (let i = 0; i < count; i++) {
      const dir = ((i + rand() * 0.72) * PI * 2) / count
      const l = r * (0.36 + 0.72 * rand())
      const a = ringAt(base, dir, 0.033)
      const path = jagged(a, ringAt(base, dir, l), l * 0.43, 4, true)
      const cut = (pts, start, w, travel) => {
        const width = (k) => w * (1.37 - k) * (0.77 + 0.63 * rand())
        thread(pts, start, life + 6, (k) => width(k) * 1.41, [0.002, 0.0004, 0.0003], {
          style: 2,
          taper: 0.23,
          head: 1,
          delay: travel,
        })
        thread(pts, start, life, (k) => width(k) * 0.56, c, {
          style: 1,
          taper: 0.31,
          head: 1,
          delay: travel,
        })
      }
      cut(path, f, 0.029 + rand() * 0.047, l * 4)
      for (let j = 0; j < 3; j++) {
        const ix = 4 + Math.floor(rand() * 10)
        const p = path[ix],
          t = f + ix * l * 0.25
        const branch = ringAt(
          p,
          dir + (rand() < 0.5 ? -1 : 1) * (0.48 + rand()),
          l * (0.11 + 0.25 * rand()),
        )
        cut(jagged(p, branch, 0.153, 3, true), t, 0.026, l * 1.3)
        if (j === 0) {
          shower(p, t, c, 7, 1.7, V(0, 0.79, 0), 1.3, 25, 0.008)
          glowAt(lift(p, 0.06), t, 0.18, mul(c, 0.167), 33)
        }
      }
    }
  }
  function dustWave(p, f, reach, count, c) {
    for (let i = 0; i < count; i++) {
      const a = rand() * 2 * PI,
        r = reach * (0.23 + rand() * 0.73)
      const q = ringAt(floor(p), a, r * 0.25, rand() * 0.05)
      const v = V(cos(a) * r * 1.92, 0.16 + 0.96 * rand(), sin(a) * r * 1.92)
      fx.haze(q, f + rand() * 5, v, 32 + rand() * 37, 0.18 + rand() * 0.43, mul(c, 0.58 + rand() * 0.95))
    }
  }
  function debris(p, f, count, c, scale = 1) {
    for (let i = 0; i < count; i++) {
      const a = rand() * 2 * PI
      const s = 0.4 + rand() * 0.81,
        r = (0.23 + rand() * 2.7) * s
      const q = ringAt(floor(p), a, rand() * 0.41, 0.01 + rand() * 0.091)
      const v = V(r * cos(a), s * (1.3 + rand() * 3.8), r * sin(a))
      fx.chip(q, f + rand() * 6, v, s * 36 + rand() * 27, 0.018 + rand() ** 3 * 0.085 * scale, c, {
        slender: 0.6 + 0.83 * rand(),
      })
    }
  }
  return { burst, fissure, dustWave, debris, flush: pulses.flush }
}
