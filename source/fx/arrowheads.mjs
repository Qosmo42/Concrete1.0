import { V, add, sub, cross, Z } from '../math.mjs'
const vertex = `
varying vec2 edges;
varying vec3 tint;
void main(){
 float dt=frame-start.w;
 if(dt<0.||dt>22.){gl_Position=vec4(3.,3.,3.,1.);return;}
 float t=min(1.,dt/11.);
 vec3 p=start.xyz+span*t+position;
 p.y-=max(0.,dt-11.)*.055;
 edges=barb;
 tint=ink;
 gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
}`
const fragment = `
varying vec2 edges;
varying vec3 tint;
void main(){
 float x=edges.x,h=edges.y;
 float blade=smoothstep(.58,.91,h)+.95*(1.-smoothstep(.02,.23,h));
 float glow=.51+.34*cos(6.*x)+1.82*blade;
 gl_FragColor=vec4(tint*glow,1.);
}`
export function arrowheads(batch) {
  const mesh = batch(
    'Broadheads',
    [
      ['position', 3],
      ['start', 4],
      ['span', 3],
      ['barb', 2],
      ['ink', 3],
    ],
    vertex,
    fragment,
    { order: 8 },
  )
  function arrow(q, p, f, scale, c) {
    const v = sub(p, q),
      along = v.clone().normalize(),
      b = cross(along, Z).normalize(),
      a = cross(b, along)
    function vert(depth, width, axis) {
      const x = add(V(), along, -depth * scale).addScaledVector(axis, width * scale)
      return mesh.point(x, [q.x, q.y, q.z, f - 11], v, [depth, width !== 0 ? 1 : 0], c)
    }
    for (const u of [b, a])
      for (const sign of [-1, 1]) {
        const tip = vert(0, 0, u),
          root = vert(0.246, 0, u),
          barb = vert(0.36, 0.093 * sign, u)
        mesh.indices.push(tip, root, barb)
      }
  }
  return { arrow, flush: mesh.flush }
}
