// "Lava", ported from the Playlist Mixer visualizer.
// A classic shader: it uses the classic inputs (low, mid, high, pulse, …), see docs/classic-shaders.md.
export default {
  name: "Lava",
  author: "loopscope",
  description: "Metaballs with depth, light and gloss, like a lava lamp.",
  type: "shader",
  classic: true,
  // feedback and finishing: trail of old frames, zoom/turn/warp of the trail, glow and color fringes
  post: {trail: 0, zoom: 1, rot: 0, warp: 0, hue: 0, glow: 0, chroma: false},
  palette: (h, hsl) => ({ colors: [hsl(16, 72, 58), hsl(26, 62, 78), hsl(266, 62, 17)], background: hsl(266, 62, 17) }),
  settings: {
    colorShift: { type: "range", label: "Color shift", min: -180, max: 180, step: 5, default: 0 },
  },
  fragment: `
float fld(vec2 p){float f=0.;for(int i=0;i<10;i++){vec4 b=blobs[i];vec2 d=p-b.xy;float q=b.z*b.z*.85/(dot(d,d)+.0006);f+=q*q;}return f;}
float hgt(vec2 p){return sqrt(clamp(fld(p)-1.,0.,6.));}
void main(){
  vec2 p=(uv-.5)*vec2(res.x/res.y,1.);
  vec3 bg=cbg*.6+vec3(.015,0.,.03)+texture2D(coverBlur,uv).rgb*.08;
  bg*=mix(.7,1.,smoothstep(1.3,.2,length(p)));
  float f=fld(p);
  vec3 acc=vec3(0.);float ws=0.;
  for(int i=0;i<10;i++){vec4 b=blobs[i];vec2 d=p-b.xy;float q=b.z*b.z*.85/(dot(d,d)+.0006);q*=q;acc+=mix(c1,c2,b.w)*q;ws+=q;}
  vec3 bc=acc/max(ws,1e-3);
  float e=.003;
  float hx=hgt(p+vec2(e,0.))-hgt(p-vec2(e,0.)),hy=hgt(p+vec2(0.,e))-hgt(p-vec2(0.,e));
  vec3 n=normalize(vec3(-.3*hx/(2.*e),-.3*hy/(2.*e),1.));
  vec3 L=normalize(vec3(-.45,.55,.7));
  float dif=clamp(dot(n,L),0.,1.);
  float spc=pow(clamp(dot(reflect(-L,n),vec3(0.,0.,1.)),0.,1.),46.);
  float rim=pow(1.-n.z,2.2);
  vec3 base=bc*(.3+.7*dif)+vec3(1.,.97,.92)*spc*.55+bc*rim*.55;
  float m=smoothstep(.97,1.04,f);
  vec3 col=mix(bg,base,m);
  col+=bc*.14*smoothstep(.45,1.,f)*(1.-m);
  gl_FragColor=vec4(col,1.);}
`,
};
