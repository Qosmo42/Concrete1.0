import { V, mix, sin, cos, PI } from '../math.mjs'
const varying = `
varying vec2 corner;
varying vec3 hue;
varying vec3 info;
`
const vertex =
  varying +
  `
void main(){
 float life=(frame-state.x)/state.y;
 float t=(frame-state.x)/60.;
 if(life<0.||life>1.){gl_Position=vec4(3.,3.,3.,1.);return;}
 float drag=exp(-law.y*t);
 vec3 advance=speed*(law.y<.01?t:(1.-drag)/law.y);
 vec3 p=start+advance;
 p.y-=law.x*t*t*.5;
 vec3 v=speed*drag-vec3(0.,law.x*t,0.);
 if(law.x>0.&&p.y<.014){
  p.y=.014+min(-p.y*.117,.096)*max(0.,1.-1.32*life);
  v.y*=-.125;
 }
 float mode=law.w;
 float r=state.z;
 if(mode<.5) r*=1.-.65*life;
 else if(mode<1.5)r*=1.-.84*life;
 else if(mode<2.5)r*=.9+.28*sin(3.14*life);
 else if(mode<3.5)r*=.72+1.15*life;
 else r*=.45+.88*sin(3.14*life);
 vec4 view=modelViewMatrix*vec4(p,1.);
 float scale=length(modelViewMatrix[0].xyz);
 vec2 dir=(modelViewMatrix*vec4(v,0.)).xy;
 float len=length(dir);
 if(mode<.5){
  vec2 o=normalize(dir+vec2(.0001));
  view.xy+=o*position.x*(r*scale+.5*len*state.w)+vec2(-o.y,o.x)*position.y*r*scale;
 }else{
  float a=mode<2.5?0.:law.z*7.+life*(law.z-.5)*2.;
  vec2 s=position.xy;
  if(mode>3.5&&mode<4.5)s*=vec2(.68,1.37);
  view.xy+=mat2(cos(a),sin(a),-sin(a),cos(a))*s*r*scale;
 }
 info=vec3(life,law.z,mode);
 corner=position.xy;
 hue=ink;
 gl_Position=projectionMatrix*view;
}
`
const glow =
  varying +
  `
void main(){
 vec2 p=corner;
 float t=info.x, seed=info.y, mode=info.z;
 float r=length(p);
 float age=1.-smoothstep(.02,1.,t);
 vec3 c;
 if(mode<.5){
   float body=1.-smoothstep(.22,1.,r);
   float glint=1.2*pow(max(.0,1.-abs(p.y)),3.)*(1.-abs(p.x));
   c=hue*(body*.67+glint)*mix(.62,1.,sin(17.*seed+13.*t)*.5+.5);
 }else if(mode<1.5){
   float soft=max(0.,exp(-4.4*r*r)-.014);
   c=hue*soft*soft;
 }else if(mode<2.5){
   float x=exp(-abs(p.x)*74.)*exp(-abs(p.y)*4.9);
   float y=exp(-abs(p.y)*105.)*exp(-abs(p.x)*3.1);
   c=hue*(1.65*exp(-r*23.)+x+1.83*y+.068*exp(-r*5.))*(1.-smoothstep(.52,1.,r));
 }else{
   vec2 uv=vec2(p.x*.51+seed,p.y*.21-.24*t);
   uv+=.195*(grit(uv*.42+seed).gr-.5);
   vec4 z=grit(uv);
   float base=1.-length(p+vec2(.38*z.g-.19,.08));
   float n=base*.76+.39*z.r+.25*z.g-.15*z.b;
   c=hue*pow(smoothstep(.19,.98,n),2.)*(1.-smoothstep(.7,1.,r));
   age*=smoothstep(0.,.18,t);
 }
 gl_FragColor=vec4(c*age,1.);
}
`
const dust =
  varying +
  `
void main(){
 float t=info.x,k=info.y;
 vec2 p=corner;
 vec2 uv=.38*p+k*vec2(13.,37.);
 vec2 w=grit(.55*uv-k+.08*t).gr-.5;
 vec4 noise=grit(uv+.11*w*vec2(2.8,1.43)-vec2(0.,t*.2));
 float h=noise.g*.61+noise.r*.45+.12*noise.b;
 float a=smoothstep(.18,.81,h+.275-.68*length(p-.24*w));
 a*=smoothstep(0.,.15,t)*(1.-smoothstep(.18,1.,t))*(1.-smoothstep(.64,1.,length(p)));
 gl_FragColor=vec4(hue*(.34+h*h*1.35),a*.69);
}
`
export function particles(batch, rand) {
  const layout = [
    ['start', 3],
    ['speed', 3],
    ['state', 4],
    ['law', 4],
    ['ink', 3],
  ]
  const lit = batch('Fire and motes', layout, vertex, glow, { billboard: true, order: 10 })
  const dark = batch('Suspended ash', layout, vertex, dust, { add: false, billboard: true, order: 5 })
  const emit = (p, f, v, life, r, color, gravity = 6, drag = 2, shutter = 0.014, style = 0) => {
    const m = style === 3 ? dark : lit
    m.point(p, v, [f, life, r, shutter], [gravity, drag, rand(), style], color)
  }
  const haze = (p, f, v, life, r, c) => emit(p, f, v, life, r, c, 0, 1.7, 0, 3)
  const glowAt = (p, f, r, c, life = 10, kind = 1) => emit(p, f, V(), life, r, c, 0, 0, 0, kind)
  function shower(p, f, color, count, speed = 6, dir = V(), up = 1, life = 27, size = 0.01) {
    for (let i = 0; i < count; i++) {
      const a = rand() * PI * 2,
        s = 0.14 + 0.86 * rand(),
        l = speed * s
      const h = up * (rand() - 0.23),
        g = Math.sqrt(Math.max(0.03, 1 - h * h))
      const v = V(g * sin(a), h, g * cos(a))
        .add(dir)
        .multiplyScalar(l)
      const intensity = mix(0.3, 3.9, rand() ** 2)
      emit(
        p,
        f + rand() * 2,
        v,
        life * mix(0.37, 1.7, rand()),
        size * mix(0.3, 1.27, rand()),
        color.map((x) => x * intensity),
        3.1 + rand() * 8,
        1.37 + rand() * 2,
        0.006 + rand() ** 2 * 0.026,
      )
    }
  }
  return {
    emit,
    haze,
    glowAt,
    shower,
    flush() {
      lit.flush()
      dark.flush()
    },
  }
}
