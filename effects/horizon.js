// "Horizon", ported from the Playlist Mixer visualizer.
// A classic shader: it uses the classic inputs (low, mid, high, pulse, …), see docs/classic-shaders.md.
export default {
  name: "Horizon",
  author: "loopscope",
  description: "A sun over a light grid rushing towards you; the mountains are the spectrum.",
  type: "shader",
  classic: true,
  // feedback and finishing: trail of old frames, zoom/turn/warp of the trail, glow and color fringes
  post: {trail: 0, zoom: 1, rot: 0, warp: 0, hue: 0, glow: 0.7, chroma: false},
  palette: (h, hsl) => [hsl(h, 100, 56), hsl(h + 150, 100, 57), hsl(h + 60, 100, 58)],
  settings: {
    colorShift: { type: "range", label: "Color shift", min: -180, max: 180, step: 5, default: 0 },
  },
  fragment: `
float sp(float x){x=clamp(x,0.,1.)*19.;float i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(texture2D(spec,vec2((i+.5)/32.,.5)).r,texture2D(spec,vec2((min(i+1.,19.)+.5)/32.,.5)).r,f);}
void main(){float A=res.x/res.y;vec2 p=uv;float hz=.42;vec3 col;float x=(p.x-.5)*A;
  if(p.y>hz){float y=p.y-hz;
    col=mix(c1*.3,cbg*.1+vec3(.012,0.,.03),smoothstep(0.,.58,y));
    vec2 g=vec2(x,y)*36.;vec2 gi=floor(g);float h=hash(gi);
    col+=vec3(1.)*step(.94,h)*smoothstep(.12,0.,length(fract(g)-.5-(hash2(gi)-.5)*.6))*(.4+.6*sin(time*2.+h*50.))*smoothstep(.06,.3,y);
    vec2 sc=vec2(x,y-.27);float sr=.21+pulse*.012+low*.02;float sd=length(sc);
    float cut=step(fract((.1-sc.y)*21.-time*.25),clamp((.1-sc.y)*2.6,.08,.62))*step(sc.y,.1);
    float sun=smoothstep(sr,sr-.004,sd)*(1.-cut);
    col=mix(col,mix(c2,c3,clamp(sc.y/sr*.5+.5,0.,1.))*1.25,sun);
    col+=c2*.03/(sd*sd+.06)*(.45+low*.6);
    float mh=sp(abs(x)/(A*.5))*.2*(.7+energy*.5)+.012+.02*noise(vec2(x*9.,1.));
    col=mix(col,cbg*.08+c1*.05,smoothstep(mh+.003,mh,y));
    col+=c3*smoothstep(.006,0.,abs(y-mh))*1.1;}
  else{float y=hz-p.y;float z=.25/(y+.004);float gx=x*z*1.6,gz=z+time*(1.2+energy*2.);
    float lx=abs(fract(gx)-.5),lz=abs(fract(gz)-.5);
    float gzl=.003/(lz*y*y*4.+.003),gxl=.0025/(lx*y*2.5+.0025);
    float beat=texture2D(hist,vec2(clamp(z*.035,0.,1.)*.9+.02,.5)).r;
    col=cbg*.07+c1*.05*max(0.,1.-y*2.);
    col+=c2*(gzl*(.45+beat*1.5)+gxl*.55)*smoothstep(0.,.05,y)*.9;
    col+=c2*.3*exp(-y*30.);
    col+=c3*.14*exp(-abs(x)*5.)*exp(-y*6.)*(.6+.4*sin(y*140.-time*3.));}
  gl_FragColor=vec4(col,1.);}
`,
};
