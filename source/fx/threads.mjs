import { V, add, mid, sub, smooth } from '../math.mjs'
const vertex = `
varying vec3 col;
varying vec4 v;
void main(){
 vec4 view=modelViewMatrix*vec4(position,1.);
 float t=(frame-phase.x)/phase.y;
 vec3 offset=mat3(modelViewMatrix)*tangent;
 float scale=length(modelViewMatrix[0].xyz);
 vec2 side=normalize(vec2(-offset.y,offset.x)+.0000001);
 view.xy+=side*phase.z*scale*style.x;
 v=vec4(style.x,t,phase.w,style.y);
 col=ink;
 gl_Position=projectionMatrix*view;
}
`
const fragment = `
varying vec3 col;
varying vec4 v;
void main(){
 if(v.y<0.||v.y>1.)discard;
 float t=v.y;
 float k=abs(v.x);
 float fall=(1.-smoothstep(.04,1.,t));
 float shimmer=.941+.059*sin(40.*t+14.*v.z);
 float dense=exp(-k*k*11.);
 float mist=exp(-k*k*3.)-.0499;
 float s=fall*shimmer;
 if(v.w<.5){
  vec3 hot=col*(dense*1.11+mist*.13)+sqrt(col)*pow(dense,3.)*.6;
  gl_FragColor=vec4(hot*s,1.);
 }else if(v.w<1.5){
  float noise=fgrain(vec2(v.z*.3,v.x*.113)+.017*t);
  gl_FragColor=vec4(col*pow(max(0.,1.-k+.31*(noise-.5)),1.27)*s,1.);
 }else{
  gl_FragColor=vec4(col,s*(1.-smoothstep(.37,.97,k)));
 }
}
`
export function threads(batch, rand) {
  const layout = [
    ['position', 3],
    ['tangent', 3],
    ['phase', 4],
    ['style', 2],
    ['ink', 3],
  ]
  const strands = batch('Tracer filaments', layout, vertex, fragment, { order: 9 })
  const cuts = batch('Stone cuts', layout, vertex, fragment, { order: 3, add: false })
  function thread(path, f, life, r, c, { delay = 0, style = 0, taper = 0.12, head = 0 } = {}) {
    const part = style === 2 ? cuts : strands
    let d = 0
    for (let i = 0; i < path.length; i++) {
      const p = path[i],
        k = i / (path.length - 1)
      if (i) d += p.distanceTo(path[i - 1])
      const tan = sub(path[Math.min(path.length - 1, i + 1)], path[Math.max(0, i - 1)]).normalize()
      const width =
        (typeof r === 'function' ? r(k) : r) *
        smooth(0, Math.max(0.000001, taper), k + head) *
        smooth(1, 1 - Math.max(0.000001, taper), k)
      const phase = [typeof f === 'number' ? f + delay * k : f(k), life, width, d]
      const attr = typeof c === 'function' ? c(k) : c
      const ix = part.point(p, tan, phase, [-1, style], attr)
      part.point(p, tan, phase, [1, style], attr)
      if (i) part.join(ix)
    }
  }
  function jagged(a, b, w, n = 4, flat = false) {
    let line = [a, b]
    for (let l = 0; l < n; l++) {
      const pts = [line[0]]
      for (let j = 1; j < line.length; j++) {
        const offset = V(rand() - 0.5, flat ? 0 : rand() - 0.5, rand() - 0.5)
        pts.push(add(mid(line[j - 1], line[j]), offset, w), line[j])
      }
      line = pts
      w *= 0.56
    }
    return line
  }
  function arc(a, b, f, life, r, c, spread = 0.32, forks = 3) {
    const d = a.distanceTo(b),
      path = jagged(a, b, d * spread, 5)
    thread(path, f, life, (k) => r * (1.14 - 0.64 * k) * (0.65 + rand() * 0.76), c, {
      taper: 0.035,
      head: 1,
    })
    for (let i = 0; i < forks; i++) {
      const start = path[4 + Math.floor(rand() * 21)]
      const target = add(start, sub(b, a), 0.06 + rand() * 0.34).addScaledVector(
        V(rand() - 0.5, rand() - 0.5, rand() - 0.5),
        d * 0.39,
      )
      thread(
        jagged(start, target, d * 0.126),
        f + rand(),
        life * 0.74,
        r * 0.47,
        c.map((j) => j * 0.46),
        { taper: 0.31, head: 1 },
      )
    }
  }
  return {
    thread,
    arc,
    jagged,
    flush() {
      strands.flush()
      cuts.flush()
    },
  }
}
