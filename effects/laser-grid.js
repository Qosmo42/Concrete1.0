// "Laser Grid", ported from the Playlist Mixer visualizer.
// A classic shader: it uses the classic inputs (low, mid, high, pulse, …), see docs/classic-shaders.md.
export default {
  name: "Laser Grid",
  author: "loopscope",
  description: "A neon laser grid that pulses with the beat.",
  type: "shader",
  classic: true,
  // feedback and finishing: trail of old frames, zoom/turn/warp of the trail, glow and color fringes
  post: {trail: 0.3, zoom: 1, rot: 0, warp: 0, hue: 0, glow: 0.9, chroma: false},
  palette: (h, hsl) => [hsl(h, 100, 56), hsl(h + 150, 100, 57), hsl(h + 60, 100, 58)],
  settings: {
    colorShift: { type: "range", label: "Color shift", min: -180, max: 180, step: 5, default: 0 },
  },
  fragment: `
float sg(vec2 p,vec2 a,vec2 b){vec2 pa=p-a,ba=b-a;return length(pa-ba*clamp(dot(pa,ba)/dot(ba,ba),0.,1.));}
vec3 nglow(float d,vec3 c,float w){float core=exp(-d*d/(w*w*.5));float halo=exp(-d/(w*2.6));float fa=exp(-d/(w*9.))*.035;return c*(halo*.38+fa)+mix(c,vec3(1.),.7)*core*1.0;}
void main(){
  float A=res.x/res.y;vec2 p=(uv-.5)*vec2(A,1.);
  float hz=.06;vec3 col=vec3(0.);
  col+=c2*exp(-abs(p.y-hz)*16.)*(.2+low*.6);
  if(p.y<hz){
    float z=1./(hz-p.y+.002);
    float lx=abs(fract(p.x*z*.6)-.5),lz=abs(fract(z*.9-time*(1.6+low*1.2))-.5);
    float dX=lx/(z*.6),dZ=lz/(.9*z*z);
    float fog=clamp((hz-p.y)*4.5,0.,1.);
    col+=nglow(min(dX,dZ),c1,.0035)*fog*(.55+.9*low+pulse*.5);
  } else {
    for(int i=0;i<6;i++){
      float fi=float(i);
      float ang=(fi-2.5)*.24+(.35+mid*.5)*sin(time*(.5+fi*.13)+fi*1.3);
      vec2 o=vec2((fi-2.5)*A*.2,hz),dir=vec2(sin(ang),cos(ang)),q=p-o;
      float along=dot(q,dir),d=abs(dot(q,vec2(dir.y,-dir.x)));
      vec3 c=mod(fi,2.)<.5?c2:c3;
      col+=nglow(d,c,.0028+.004*high)*(.4+high*1.2+pulse*.4)*step(0.,along)*exp(-along*.7);
    }
    col+=nglow(abs(length(p-vec2(0.,hz))-(.24+.045*low+.04*pulse)),c1,.005)*(.8+low);
  }
  gl_FragColor=vec4(col*1.3,1.);}
`,
};
