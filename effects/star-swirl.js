// "Star Swirl", ported from the Playlist Mixer visualizer.
// A classic shader: it uses the classic inputs (low, mid, high, pulse, …), see docs/classic-shaders.md.
export default {
  name: "Star Swirl",
  author: "loopscope",
  description: "Glowing particles on three spiral arms; the bass makes the core bloom.",
  type: "shader",
  classic: true,
  // feedback and finishing: trail of old frames, zoom/turn/warp of the trail, glow and color fringes
  post: {trail: 0.3, zoom: 1.006, rot: 0.003, warp: 0, hue: 0, glow: 0.8, chroma: true},
  palette: (h, hsl) => [hsl(h, 100, 56), hsl(h + 150, 100, 57), hsl(h + 60, 100, 58)],
  settings: {
    colorShift: { type: "range", label: "Color shift", min: -180, max: 180, step: 5, default: 0 },
  },
  fragment: `
float h1(float n){return fract(sin(n*91.345)*47453.5453);}
void main(){float A=res.x/res.y;vec2 p=(uv-.5)*vec2(A,1.)*2.;float r=length(p),a=atan(p.y,p.x);
  vec3 col=vec3(0.);float sw=time*.22;
  vec2 g=p*13.;vec2 gi=floor(g);float hh=hash(gi);vec2 off=(hash2(gi)-.5)*.7;
  col+=mix(c1,c3,hh)*smoothstep(.05,0.,length(fract(g)-.5-off))*step(.6,hh)*(.5+.5*sin(time*(1.+hh*3.)+hh*30.))*.5;
  for(int i=0;i<120;i++){float fi=float(i);float h=h1(fi),h2=h1(fi+31.7);
    float t=fract(h+time*(.025+.045*h2)*(1.+energy));
    float th=t*8.5+floor(h2*3.)*2.0944+sw+low*.35+(h-.5)*.5;
    float rad=.07+t*t*1.55+.025*sin(time*1.7+fi);
    vec2 q=vec2(cos(th),sin(th))*rad;
    float sz=(.00006+.00042*h2*h2)*(1.+pulse*1.4+high*1.1)*(.4+t);
    float d=dot(p-q,p-q);
    float gl=sz/(d+sz);col+=(mix(c1,c2,h)*gl*exp(-d*70.)*1.5+vec3(1.)*gl*gl*gl*.9)*smoothstep(0.,.07,t)*smoothstep(1.,.72,t);}
  col+=mix(c1,vec3(1.),.65)*.016/(r*r+.01)*(.45+low*1.3+pulse*.5)*.3;
  float ray=pow(abs(sin(a*3.+time*.2)),30.)+.6*pow(abs(sin(a*5.-time*.13+1.)),50.);
  col+=mix(c2,vec3(1.),.4)*ray*exp(-r*2.6)*(.2+pulse*.9+shock*.6);
  float ring=.3+low*.12+shock*.3;col+=c3*.003/(abs(r-ring)+.006)*(.3+mid*.9);
  gl_FragColor=vec4(col,1.);}
`,
};
