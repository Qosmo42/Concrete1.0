// "Retro Equalizer", ported from the Playlist Mixer visualizer.
// A classic shader: it uses the classic inputs (low, mid, high, pulse, …), see docs/classic-shaders.md.
export default {
  name: "Retro Equalizer",
  author: "loopscope",
  description: "A retro equalizer, airy and without a frame.",
  type: "shader",
  classic: true,
  // feedback and finishing: trail of old frames, zoom/turn/warp of the trail, glow and color fringes
  post: {trail: 0, zoom: 1, rot: 0, warp: 0, hue: 0, glow: 1, chroma: false},
  palette: (h, hsl) => [hsl(20, 90, 60), hsl(338, 85, 60), hsl(28, 95, 62)],
  settings: {
    colorShift: { type: "range", label: "Color shift", min: -180, max: 180, step: 5, default: 0 },
  },
  fragment: `
void main(){
  vec2 p=uv;float A=res.x/res.y;
  vec2 s=vec2((p.x-.06)/.88,(p.y-.1)/.8);
  vec3 col=cbg*.35+vec3(.012);
  col+=cbg*.25*smoothstep(.9,0.,length((p-vec2(.5,.35))*vec2(A,1.)));
  if(s.x>0.&&s.x<1.&&s.y>0.&&s.y<1.){
    float N=20.,S=18.;float bi=floor(s.x*N),fx=fract(s.x*N),si=floor(s.y*S),fy=fract(s.y*S);
    vec4 sp=texture2D(spec,vec2((bi+.5)/32.,.5));
    float led=smoothstep(.16,.22,fx)*smoothstep(.84,.78,fx)*smoothstep(.16,.22,fy)*smoothstep(.84,.78,fy);
    float lit=step(si+.5,sp.r*S);
    float pk=step(abs(si-floor(sp.g*S-.001)),.4)*step(.04,sp.g);
    vec3 lc=mix(c2,c3,si/S)*1.3;
    col+=led*lc*(lit*1.1+pk*.9)+led*lc*.035;
    col+=led*lc*lit*.25*smoothstep(.5,0.,length(vec2(fx,fy)-.5));}
  gl_FragColor=vec4(col,1.);}
`,
};
