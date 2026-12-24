// "Neon Tubes", ported from the Playlist Mixer visualizer.
// A classic shader: it uses the classic inputs (low, mid, high, pulse, …), see docs/classic-shaders.md.
export default {
  name: "Neon Tubes",
  author: "loopscope",
  description: "Glowing neon tubes on deep black that react to bass, beats and treble.",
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
  vec3 col=vec3(0.);
  for(int i=0;i<5;i++){
    float fi=float(i);
    float b=i<2?low:(i<4?mid:high);
    float amp=.035+.17*b+.04*pulse;
    float fr=1.9+fi*.8;
    float ph=time*(.8+fi*.22)+fi*2.1;
    float y0=(fi-2.)*.19;
    float f=y0+amp*sin(p.x*fr+ph)+amp*.35*sin(p.x*fr*2.3-ph*1.4);
    float df=amp*fr*cos(p.x*fr+ph)+amp*.35*fr*2.3*cos(p.x*fr*2.3-ph*1.4);
    float d=abs(p.y-f)/sqrt(1.+df*df);
    vec3 c=(i==0||i==3)?c1:((i==1||i==4)?c2:c3);
    col+=nglow(d,c,.0045+.004*b+.003*pulse)*(.7+.7*b);
  }
  col+=nglow(abs(p.y),vec3(1.),.0025)*voc*.8*smoothstep(1.,.2,abs(p.x)/A*1.6);
  float bx=(fract(time*.37)-.5)*2.*A;
  col+=c3*exp(-abs(p.x-bx)*36.)*pulse*.45;
  gl_FragColor=vec4(col*1.3,1.);}
`,
};
