// "Neon Tunnel", ported from the Playlist Mixer visualizer.
// A classic shader: it uses the classic inputs (low, mid, high, pulse, …), see docs/classic-shaders.md.
export default {
  name: "Neon Tunnel",
  author: "loopscope",
  description: "A flight through rings of light; every beat travels into the depth.",
  type: "shader",
  classic: true,
  // feedback and finishing: trail of old frames, zoom/turn/warp of the trail, glow and color fringes
  post: {trail: 0.08, zoom: 1, rot: 0, warp: 0, hue: 0, glow: 0.9, chroma: true},
  palette: (h, hsl) => [hsl(h, 100, 56), hsl(h + 150, 100, 57), hsl(h + 60, 100, 58)],
  settings: {
    colorShift: { type: "range", label: "Color shift", min: -180, max: 180, step: 5, default: 0 },
  },
  fragment: `
void main(){float A=res.x/res.y;vec2 p=(uv-.5)*vec2(A,1.)*2.;p+=vec2(sin(time*.3),cos(time*.23))*.12;
  float r=length(p)+1e-4,a=atan(p.y,p.x)/6.2831853;float z=.5/r;
  float tw=a+.02*sin(z*.6+time*.3)+time*.02;float zz=z*3.+time*(1.6+energy*3.);
  vec3 hv=texture2D(hist,vec2(clamp(z*.07,0.,1.)*.9+.02,.5)).rgb;
  float ringL=abs(fract(zz)-.5),spoke=abs(fract(tw*12.)-.5);
  float g1=.004/(ringL*.667*r*r+.004),g2=.003/(spoke*.5236*r+.003);
  float fog=smoothstep(.05,.45,r);
  vec3 cr=mix(c1,c2,fract(floor(zz)*.37));
  vec3 col=cr*g1*(.3+hv.r*1.7+pulse*.3)*fog+c3*g2*(.2+hv.b*.9)*fog;
  vec2 cell=vec2(floor(tw*12.),floor(zz));float hc=hash(cell);
  col+=mix(c2,c3,hc)*step(.84-energy*.14,hc)*(.5+.5*sin(time*4.+hc*40.))*.06*fog*(.3+hv.g*2.)*smoothstep(.5,.35,max(ringL,spoke));
  col+=mix(c1,vec3(1.),.5)*.012/(r*r+.012)*(.45+low*.9+shock);
  gl_FragColor=vec4(col,1.);}
`,
};
