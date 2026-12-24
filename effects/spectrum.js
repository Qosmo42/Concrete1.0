// "Spectrum", ported from the Playlist Mixer visualizer.
// A classic shader: it uses the classic inputs (low, mid, high, pulse, …), see docs/classic-shaders.md.
export default {
  name: "Spectrum",
  author: "loopscope",
  description: "Soft mirrored bars with bright caps and a reflection on the floor.",
  type: "shader",
  classic: true,
  // feedback and finishing: trail of old frames, zoom/turn/warp of the trail, glow and color fringes
  post: {trail: 0, zoom: 1, rot: 0, warp: 0, hue: 0, glow: 0.8, chroma: false},
  palette: (h, hsl) => [hsl(h, 95, 58), hsl(h + 150, 95, 60), hsl(h + 60, 95, 62)],
  settings: {
    colorShift: { type: "range", label: "Color shift", min: -180, max: 180, step: 5, default: 0 },
  },
  fragment: `
float sp(float x){x=clamp(x,0.,1.)*19.;float i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(texture2D(spec,vec2((i+.5)/32.,.5)).r,texture2D(spec,vec2((min(i+1.,19.)+.5)/32.,.5)).r,f);}
void main(){vec2 p=uv;float x=abs(p.x-.5)*2.;float N=36.;float bi=floor(x*N),fx=fract(x*N);float xs=(bi+.5)/N;
  float s=sp(xs*.95);float pk=texture2D(spec,vec2((floor(xs*.95*19.)+.5)/32.,.5)).g;
  float base=.36;float hgt=s*.52*(.8+energy*.4)+.004;float pkh=max(pk*.52*(.8+energy*.4),hgt)+.014;
  float gap=smoothstep(.1,.2,fx)*smoothstep(.9,.8,fx);
  vec3 cc=mix(c1,c2,x);vec3 col=cbg*.3*smoothstep(1.,0.,abs(p.y-base)*1.5)+vec3(.008);
  float y=p.y-base;
  if(y>=0.){float g=y/hgt;col+=cc*gap*step(y,hgt)*(.3+.8*g*g);
    col+=mix(cc,vec3(1.),.6)*gap*smoothstep(.01,0.,abs(y-hgt))*1.2;
    col+=c3*gap*smoothstep(.005,0.,abs(y-pkh))*.9;
    col+=cc*exp(-max(y-hgt,0.)*20.)*.2*s;}
  else{float yy=-y;col+=cc*gap*step(yy,hgt*.6)*.24*exp(-yy*7.);col+=cc*exp(-yy*30.)*.1;}
  col+=mix(cc,vec3(1.),.3)*smoothstep(.004,0.,abs(y))*.5;
  gl_FragColor=vec4(col,1.);}
`,
};
