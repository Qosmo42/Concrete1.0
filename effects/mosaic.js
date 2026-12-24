// "Mosaic", ported from the Playlist Mixer visualizer.
// A classic shader: it uses the classic inputs (low, mid, high, pulse, …), see docs/classic-shaders.md.
export default {
  name: "Mosaic",
  author: "loopscope",
  description: "Tiles of a picture break apart on the beat, shrink and light up, then come back together.",
  type: "shader",
  classic: true,
  // feedback and finishing: trail of old frames, zoom/turn/warp of the trail, glow and color fringes
  post: {trail: 0, zoom: 1, rot: 0, warp: 0, hue: 0, glow: 1, chroma: false},
  palette: (h, hsl) => [hsl(h, 75, 48.6), hsl(h + 40, 75, 54), hsl(h + 180, 75, 69)],
  settings: {
    colorShift: { type: "range", label: "Color shift", min: -180, max: 180, step: 5, default: 0 },
  },
  fragment: `
void main(){
  float A=res.x/res.y;vec2 p=(uv-.5)*vec2(A,1.);
  vec2 pc=p;if(A>1.3)pc.x-=.2*A; // bei breitem Fenster rechts, damit die Lyrics links frei bleiben
  float S=.78,N=8.,cs=S/N;
  vec3 bg=cbg*.5+texture2D(coverBlur,uv).rgb*.3;
  bg*=mix(.55,1.,smoothstep(1.3,.1,length(p)));
  vec3 col=bg;
  vec2 q=pc/cs+N*.5;vec2 base=floor(q);float best=-1.;
  float sh=max(shock*.9,pulse*.9);
  for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
    vec2 c=base+vec2(float(i),float(j));
    if(c.x<0.||c.y<0.||c.x>=N||c.y>=N)continue;
    float h=hash(c+7.3),h2=hash(c+31.1);
    vec2 cen=c+.5;
    float act=clamp((sh*(.5+h)+low*.22*h2-.1)*1.25,0.,1.);
    vec2 dv=cen-N*.5+(hash2(c)-.5)*2.+.001;
    vec2 off=normalize(dv)*act*(.3+.55*h2)+vec2(sin(time*.9+h*6.28),cos(time*.8+h2*6.28))*.05*(.3+mid);
    vec2 tc=cen+off;
    float sc=1.-.2*act*(.3+h);
    float hs=.5*sc*.95;
    vec2 d=q-tc;
    if(abs(d.x)<hs&&abs(d.y)<hs){
      float z=act+h*.01;
      if(z>best){best=z;
        vec3 t=texture2D(cover,(cen+d/sc)/N).rgb;
        t=t*(1.05+act*.5+high*.15)+c1*.05*(1.+act);
        float edge=min(hs-abs(d.x),hs-abs(d.y));
        t+=c2*smoothstep(.06,0.,edge)*(.18+act*.6);
        col=t;}
    }
  }
  gl_FragColor=vec4(col,1.);}
`,
};
