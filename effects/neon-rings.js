// "Neon Rings", ported from the Playlist Mixer visualizer.
// A classic shader: it uses the classic inputs (low, mid, high, pulse, …), see docs/classic-shaders.md.
export default {
  name: "Neon Rings",
  author: "loopscope",
  description: "Neon circles that grow and glow with the bass.",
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
  float r=length(p),a=atan(p.y,p.x);vec3 col=vec3(0.);
  for(int i=0;i<7;i++){
    float fi=float(i);
    float ph=fract(time*.07+fi/7.);
    float rr=.05+ph*ph*.95;
    float b=i<3?low:(i<5?mid:high);
    float wob=(.006+.022*b)*sin(a*(3.+fi)+time*(1.2+fi*.3));
    float d=abs(r-rr-wob-low*.03*(1.-ph));
    vec3 c=mod(fi,3.)<.5?c1:(mod(fi,3.)<1.5?c2:c3);
    col+=nglow(d,c,.0045+.0045*b)*(1.-ph*.85)*smoothstep(0.,.08,ph)*(.6+b*1.3);
  }
  col+=nglow(abs(r-(.06+.035*pulse)),vec3(1.),.004)*.8;
  for(int j=0;j<6;j++){float fj=float(j);
    float ang=time*(.6+fj*.15)*(mod(fj,2.)*2.-1.)+fj*1.047;
    vec2 q=vec2(cos(ang),sin(ang))*(.16+.075*fj);
    col+=nglow(length(p-q),mod(fj,2.)<.5?c3:c2,.006+.004*high)*(.5+high);}
  gl_FragColor=vec4(col*1.3,1.);}
`,
};
