// "Light Storm", ported from the Playlist Mixer visualizer.
// A classic shader: it uses the classic inputs (low, mid, high, pulse, …), see docs/classic-shaders.md.
export default {
  name: "Light Storm",
  author: "loopscope",
  description: "Light streaks shoot out from the center; hard hits make it flash.",
  type: "shader",
  classic: true,
  // feedback and finishing: trail of old frames, zoom/turn/warp of the trail, glow and color fringes
  post: {trail: 0.34, zoom: 1.03, rot: 0, warp: 0, hue: 0, glow: 0.9, chroma: true},
  palette: (h, hsl) => [hsl(h, 100, 56), hsl(h + 150, 100, 57), hsl(h + 60, 100, 58)],
  settings: {
    colorShift: { type: "range", label: "Color shift", min: -180, max: 180, step: 5, default: 0 },
  },
  fragment: `
void main(){float A=res.x/res.y;vec2 p=(uv-.5)*vec2(A,1.)*2.;p+=vec2(sin(time*.21),cos(time*.17))*.07;
  float r=length(p),a=atan(p.y,p.x)/6.2831853+.5;vec3 col=vec3(0.);
  for(int i=0;i<4;i++){float fi=float(i);float k=16.+fi*21.;float x=a*k+fi*.37+time*.012*(fi-1.5);float id=floor(x);float h=hash(vec2(id,fi*7.1));
    float w=abs(fract(x)-.5);
    float on=step(.58-energy*.22-low*.15,h);
    float ph=r*(1.4+h*2.2)-time*(2.+h*5.+energy*3.)*.35+h*20.;
    float dash=smoothstep(.5,.95,sin(ph)*.5+.5);
    float thin=smoothstep(.5,0.,w/(.04+.3*h*r));
    float beam=thin*dash*on*smoothstep(.04,.3,r)*(.3+r*.9);
    col+=mix(c1,c2,h)*beam*(.45+.6*high+.5*pulse)*(fi<1.5?1.:.6);
    col+=vec3(1.)*beam*thin*thin*.22;}
  float tq=floor(time*9.);float jn=noise(vec2(r*11.,tq*3.7))-.5;
  float lw=abs(fract(a*3.+jn*.05+hash(vec2(tq,1.)))-.5)/3.*6.2831853*r;
  col+=mix(c3,vec3(1.),.6)*smoothstep(.012,0.,lw)*shock*smoothstep(.06,.2,r)*1.4;
  col+=mix(c1,vec3(1.),.5)*.02/(r*r+.02)*(.35+low+pulse*.6)*.5;
  gl_FragColor=vec4(col,1.);}
`,
};
