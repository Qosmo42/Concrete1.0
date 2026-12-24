// "Neon Signs", ported from the Playlist Mixer visualizer.
// A classic shader: it uses the classic inputs (low, mid, high, pulse, …), see docs/classic-shaders.md.
export default {
  name: "Neon Signs",
  author: "loopscope",
  description: "Neon signs and symbols flickering with the music.",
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
  float fl=mix(1.,.72+.28*step(.14,hash(vec2(floor(time*13.),3.1))),.5*(1.-min(1.,pulse*1.5)));
  float rt=time*.22;mat2 R=mat2(cos(rt),-sin(rt),sin(rt),cos(rt));vec2 q=R*p;
  float rs=.36+.07*low+.05*pulse;
  vec2 v0=vec2(0.,rs),v1=vec2(-rs*.866,-rs*.5),v2=vec2(rs*.866,-rs*.5);
  col+=nglow(min(sg(q,v0,v1),min(sg(q,v1,v2),sg(q,v2,v0))),c1,.0055+.003*low)*fl*1.1;
  vec2 q2=mat2(cos(-rt*1.7),-sin(-rt*1.7),sin(-rt*1.7),cos(-rt*1.7))*p;float rs2=rs*.5;
  vec2 w0=vec2(0.,-rs2),w1=vec2(-rs2*.866,rs2*.5),w2=vec2(rs2*.866,rs2*.5);
  col+=nglow(min(sg(q2,w0,w1),min(sg(q2,w1,w2),sg(q2,w2,w0))),c3,.004)*fl*.8;
  col+=nglow(abs(length(p)-(.22+.05*mid)),c2,.005+.003*mid)*(.7+mid)*fl;
  float dz=1e3;
  for(int i=0;i<6;i++){float fi=float(i);
    vec2 a=vec2(mix(-A*.42,A*.42,fi/6.),-.34+(mod(fi,2.)*2.-1.)*(.03+.09*high));
    vec2 b=vec2(mix(-A*.42,A*.42,(fi+1.)/6.),-.34+(mod(fi+1.,2.)*2.-1.)*(.03+.09*high));
    dz=min(dz,sg(p,a,b));}
  col+=nglow(dz,c3,.0045)*(.6+high*1.4);
  float cs=.035+.03*pulse;float dc=1e3;
  for(int k=0;k<4;k++){vec2 cn=vec2(mod(float(k),2.)*2.-1.,floor(float(k)*.5)*2.-1.)*vec2(A*.34,.3);vec2 r=p-cn;
    dc=min(dc,min(sg(r,vec2(-cs,0.),vec2(cs,0.)),sg(r,vec2(0.,-cs),vec2(0.,cs))));}
  col+=nglow(dc,c2,.0035)*(.5+pulse*1.2)*fl;
  col+=nglow(length(p),vec3(1.),.006)*voc*.9;
  gl_FragColor=vec4(col*1.3,1.);}
`,
};
