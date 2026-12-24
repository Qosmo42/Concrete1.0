// "Ring Scope", ported from the Playlist Mixer visualizer.
// A classic shader: it uses the classic inputs (low, mid, high, pulse, …), see docs/classic-shaders.md.
export default {
  name: "Ring Scope",
  author: "loopscope",
  description: "The spectrum as a glowing mirrored ring; inside, the bass of the last seconds echoes.",
  type: "shader",
  classic: true,
  // feedback and finishing: trail of old frames, zoom/turn/warp of the trail, glow and color fringes
  post: {trail: 0.4, zoom: 1.02, rot: 0, warp: 0, hue: 0, glow: 0.8, chroma: true},
  palette: (h, hsl) => [hsl(h, 95, 58), hsl(h + 150, 95, 60), hsl(h + 60, 95, 62)],
  settings: {
    colorShift: { type: "range", label: "Color shift", min: -180, max: 180, step: 5, default: 0 },
  },
  fragment: `
float sp(float x){x=clamp(x,0.,1.)*19.;float i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(texture2D(spec,vec2((i+.5)/32.,.5)).r,texture2D(spec,vec2((min(i+1.,19.)+.5)/32.,.5)).r,f);}
void main(){float A=res.x/res.y;vec2 p=(uv-.5)*vec2(A,1.)*2.;float r=length(p);float m=abs(atan(p.x,-p.y)/3.14159265);
  float s=sp(m);float R0=.4+pulse*.03;
  float ring=R0+s*.36*(.7+energy*.5)+.01*sin(m*44.+time*3.)*high;
  float d=abs(r-ring);vec3 cc=mix(c1,c2,m);
  vec3 col=cbg*.22*smoothstep(1.7,0.,r);
  col+=cc*(.0035/(d+.0035))*1.1+cc*.22*exp(-d*18.);
  col+=mix(cc,vec3(1.),.65)*smoothstep(.006,0.,d);
  float fill=step(R0,r)*step(r,ring);col+=cc*fill*.13*(1.-(r-R0)/max(ring-R0,1e-3)*.6);
  float hb=texture2D(hist,vec2(m*.9+.02,.5)).r;float d2=abs(r-(.22+hb*.11));col+=c3*(.002/(d2+.003))*.8;
  float tk=smoothstep(.35,0.,abs(fract(m*42.)-.5))*step(ring+.03,r)*step(r,ring+.045+s*.13);col+=cc*tk*.45;
  col+=c3*.03/(r*r+.05)*(low*.6+shock*.5)*.25;
  gl_FragColor=vec4(col,1.);}
`,
};
