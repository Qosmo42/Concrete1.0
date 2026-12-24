// "Star Network", ported from the Playlist Mixer visualizer.
// A classic shader: it uses the classic inputs (low, mid, high, pulse, …), see docs/classic-shaders.md.
export default {
  name: "Star Network",
  author: "loopscope",
  description: "Drifting points of light connected by fine lines; each point listens to its own frequency.",
  type: "shader",
  classic: true,
  // feedback and finishing: trail of old frames, zoom/turn/warp of the trail, glow and color fringes
  post: {trail: 0.22, zoom: 1, rot: 0, warp: 0, hue: 0, glow: 0.8, chroma: false},
  palette: (h, hsl) => [hsl(h, 100, 56), hsl(h + 150, 100, 57), hsl(h + 60, 100, 58)],
  settings: {
    colorShift: { type: "range", label: "Color shift", min: -180, max: 180, step: 5, default: 0 },
  },
  fragment: `
vec2 npos(vec2 id){vec2 h=hash2(id);return id+.5+.36*vec2(sin(time*(.3+h.x*.5)+h.y*6.28),cos(time*(.25+h.y*.5)+h.x*6.28));}
float seg(vec2 p,vec2 a,vec2 b){vec2 pa=p-a,ba=b-a;return length(pa-ba*clamp(dot(pa,ba)/dot(ba,ba),0.,1.));}
void main(){float A=res.x/res.y;vec2 sc=(uv-.5)*vec2(A,1.);vec2 p=sc*5.2+vec2(time*.06,sin(time*.1)*.3);
  vec2 id=floor(p);vec3 col=cbg*.16+c1*.03*smoothstep(1.,0.,length(sc));vec2 c0=npos(id);
  float wave=smoothstep(.22,0.,abs(length(sc)-fract(time*.45)*1.3))*shock;
  for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){vec2 o=vec2(float(i),float(j));vec2 q=npos(id+o);float h=hash(id+o+3.3);
    float e=texture2D(spec,vec2((floor(h*19.)+.5)/32.,.5)).r;
    float d=length(p-q);vec3 cc=mix(c1,c2,h);
    col+=cc*(.0011/(d*d+.0011))*(.22+e*1.7+pulse*.3+wave);
    col+=mix(cc,vec3(1.),.7)*smoothstep(.035+e*.03,0.,d)*(.5+e);
    if(i!=0||j!=0){float ds=seg(p,c0,q);float L=length(q-c0);
      col+=cc*(smoothstep(.014,0.,ds)+.25*exp(-ds*60.))*smoothstep(1.3,.55,L)*(.14+e*.8+wave*.5);}}
  gl_FragColor=vec4(col,1.);}
`,
};
