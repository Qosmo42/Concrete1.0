// "Fire", ported from the Playlist Mixer visualizer.
// A classic shader: it uses the classic inputs (low, mid, high, pulse, …), see docs/classic-shaders.md.
export default {
  name: "Fire",
  author: "loopscope",
  description: "Swirling flames with embers and sparks.",
  type: "shader",
  classic: true,
  // feedback and finishing: trail of old frames, zoom/turn/warp of the trail, glow and color fringes
  post: {trail: 0.08, zoom: 1, rot: 0, warp: 0, hue: 0, glow: 1, chroma: true},
  palette: (h, hsl) => [hsl(22, 90, 55), hsl(35, 95, 60), hsl(10, 90, 50)],
  settings: {
    colorShift: { type: "range", label: "Color shift", min: -180, max: 180, step: 5, default: 0 },
  },
  fragment: `
void main(){
  vec2 p=uv;float A=res.x/res.y;vec2 q=vec2((p.x-.5)*A,p.y);float t=time*2.4;
  vec2 w=vec2(fbm(q*1.8+vec2(0.,-t*.9)),fbm(q*1.8+vec2(5.2,-t*1.1)));
  vec2 r=q*vec2(2.6,1.5)+w*1.6+vec2(0.,-t*1.5);
  float n=fbm(r);
  float tongue=1.-abs(fbm(r*1.6+3.7)*2.-1.);
  float h=.5+.38*low+.12*pulse;
  float f=n*.8+tongue*.5-p.y*(1.3/h)+.2;
  f=max(f,0.);
  vec3 col=vec3(.45,.03,0.)*smoothstep(0.,.3,f)+vec3(1.25,.48,.08)*pow(min(f,1.2),1.6)+vec3(1.,.86,.55)*pow(max(f-.55,0.),1.6)*2.2;
  col+=vec3(.55,.12,.01)*pow(1.-p.y,3.)*(.25+low*.5);
  for(int k=0;k<3;k++){float fk=float(k);vec2 g=q*(12.+fk*8.);g.y-=t*(1.1+fk*.5);g.x+=sin(g.y*.35+fk*2.)*.6;
    vec2 id=floor(g),fr=fract(g)-.5;vec2 o=(hash2(id+fk*13.)-.5)*.7;float r0=hash(id+fk*7.);
    float e=step(.82-.06*high,r0)*smoothstep(.07+.025*fk,0.,length(fr-o))*(.55+.45*sin(time*11.+r0*50.));
    col+=vec3(1.,.58,.18)*e*smoothstep(1.,.15,p.y)*(1.-fk*.25)*(.5+high);}
  col*=.9+.25*pulse;col=mix(col,col*c1*1.5,.12);
  gl_FragColor=vec4(col,1.);}
`,
};
