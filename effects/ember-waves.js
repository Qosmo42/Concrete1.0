// "Ember Waves", ported from the Playlist Mixer visualizer.
// A classic shader: it uses the classic inputs (low, mid, high, pulse, …), see docs/classic-shaders.md.
export default {
  name: "Ember Waves",
  author: "loopscope",
  description: "A landscape of dense, glowing ember lines with bright crests.",
  type: "shader",
  classic: true,
  // feedback and finishing: trail of old frames, zoom/turn/warp of the trail, glow and color fringes
  post: {trail: 0.1, zoom: 1, rot: 0, warp: 0, hue: 0, glow: 0.55, chroma: true},
  palette: (h, hsl) => [hsl(26, 95, 56), hsl(38, 95, 66), hsl(12, 90, 46)],
  settings: {
    colorShift: { type: "range", label: "Color shift", min: -180, max: 180, step: 5, default: 0 },
  },
  fragment: `
float surf(float x,float z){
  vec4 h=texture2D(hist,vec2(z*.8+.02,.5));
  float s=h.r*1.05*exp(-pow((x+.12*sin(z*3.+time*.25))*1.3,2.))+h.g*.8*exp(-pow((x-.85)*1.8,2.))+h.g*.75*exp(-pow((x+.9)*2.,2.))
    +h.b*.22*sin(x*5.+z*7.+time*.8)*exp(-x*x*.5);
  return s*(.6+energy*.3)+.04*sin(x*1.7+z*5.+time*.4);}
void main(){
  vec2 p=uv;float A=res.x/res.y;float sx=(p.x-.5)*A*2.;vec3 col=vec3(0.);float occ=0.;
  for(int i=0;i<40;i++){float z=float(i)/39.;float ps=1./(1.+z*2.4);
    float x=sx/ps*.55;float h=surf(x,z);
    float base=.1+(1.-ps)*.58,top=base+max(h,0.)*.62*ps;
    float lines=smoothstep(.5,0.,abs(fract(x*34.)-.5)*2.*(1.+z*2.));
    float inside=step(base,p.y)*step(p.y,top);
    float g=clamp((p.y-base)/max(top-base,1e-3),0.,1.);
    float crest=exp(-abs(p.y-top)*(500.*ps));
    vec3 cc=mix(c3*.6,mix(c1,c2,g),g);
    float a=(inside*lines*(.08+.92*g*g)+crest*(1.4+pulse))*(1.-occ)*(.3+.7*ps);
    col+=cc*a*1.25;
    occ=max(occ,inside*.9);}
  col+=c3*.04*smoothstep(.6,0.,p.y);
  gl_FragColor=vec4(col,1.);}
`,
};
