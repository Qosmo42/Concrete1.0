// "Rain on Glass", ported from the Playlist Mixer visualizer.
// A classic shader: it uses the classic inputs (low, mid, high, pulse, …), see docs/classic-shaders.md.
export default {
  name: "Rain on Glass",
  author: "loopscope",
  description: "Raindrops on a fogged window; every drop shows the scene behind it sharp and mirrored.",
  type: "shader",
  classic: true,
  // feedback and finishing: trail of old frames, zoom/turn/warp of the trail, glow and color fringes
  post: {trail: 0, zoom: 1, rot: 0, warp: 0, hue: 0, glow: 0, chroma: false},
  palette: (h, hsl) => [hsl(h, 75, 48.6), hsl(h + 40, 75, 54), hsl(h + 180, 75, 69)],
  settings: {
    colorShift: { type: "range", label: "Color shift", min: -180, max: 180, step: 5, default: 0 },
  },
  fragment: `
vec2 coverUV(vec2 u){float A=res.x/res.y;vec2 c=u-.5;if(A>1.)c.y/=A;else c.x*=A;
  return c/1.06+.5+vec2(.006*sin(time*.05),.005*cos(time*.04));}
// herablaufende Tropfen: xy = Brechung, z = Tropfen/Perlen, w = freigewischte Spur
vec4 slideLayer(vec2 q,float A,float t,float cols,float speed,float seed){
  // Spalten über die ganze Bildhöhe: jeder Tropfen läuft von über dem oberen Rand bis unten aus dem Bild
  float gx=q.x*cols/A;float gid=floor(gx),gst=fract(gx);
  vec4 o=vec4(0.);
  for(int k=-1;k<=1;k++){
    float id=gid+float(k);float stx=gst-float(k);
    for(int j=0;j<2;j++){
      float fj=float(j);
      float n1=hash(vec2(id,seed+fj*3.1)),n2=hash(vec2(id+.5,seed+7.1+fj)),n3=hash(vec2(id,seed+13.7+fj*5.));
      if(n1>.2+.6*rainAmt)continue;
      float ph=fract(t*speed*(.55+n2*.9)+n3+fj*.5);
      float y=1.18-(ph+.035*sin(ph*23.+n1*6.))*1.36;                       // immer abwärts, mit leichtem Stocken
      float x=.2+.6*n2+.06*sin(q.y*9.+n3*30.)+.03*sin(q.y*23.+n1*9.);       // Schlängeln entlang der Bahn
      float r=(.013+.016*n3)*(.85+.35*rainAmt);
      vec2 dv=vec2((stx-x)/cols*A,q.y-y);
      vec2 dd=dv;if(dd.y>0.)dd.y*=.62;                                       // nach oben spitz zulaufend
      float m=smoothstep(1.,.82,length(dd)/r);
      o.xy+=dv/r*m;o.z=max(o.z,m);
      float above=q.y-y;
      float tr=step(0.,above)*smoothstep(r*.9,r*.25,abs(dv.x))*smoothstep(.45+.3*n1,0.,above); // nasse Spur dahinter
      o.w=max(o.w,tr);
      float row=floor(q.y*24.);float by=fract(q.y*24.)-.5;                   // kleine Perlen in der Spur
      float has=step(.45,hash(vec2(id*3.1+row,seed+fj)));
      vec2 bv=vec2(dv.x,by/24.);float br=r*(.28+.25*hash(vec2(row,id+fj)));
      float bead=smoothstep(1.,.7,length(bv)/br)*tr*has;
      o.xy+=bv/br*bead*.8;o.z=max(o.z,bead);}}
  return o;}
// stehende Tröpfchen, die langsam wachsen und verdunsten
vec3 staticDrops(vec2 q,float t,float sc,float seed,float dens){
  vec2 g=q*sc+vec2(hash(vec2(floor(q.y*sc),seed))*.5,0.);vec2 id=floor(g),st=fract(g)-.5;
  vec2 hh=hash2(id+seed);float n=hash(id+seed+3.3);
  vec3 o=vec3(0.);
  if(n>dens)return o;
  float life=fract(t*.015*(.5+hh.x)+hh.y);
  float r=(.06+.19*hh.y*hh.y)*smoothstep(0.,.2,life)*smoothstep(1.,.55,life);
  vec2 dv=st-(hh-.5)*.5;float l=length(dv)/max(r,1e-3);
  float m=smoothstep(1.,.8,l);
  o.xy=dv/max(r,1e-3)*m*.7;o.z=m;return o;}
void main(){
  float A=res.x/res.y;vec2 q=vec2(uv.x*A,uv.y);float t=time*3.;
  vec4 L1=slideLayer(q,A,t,7.,.11,0.),L2=slideLayer(q,A,t,12.,.16,3.7),L3=slideLayer(q,A,t,19.,.22,8.1);
  vec3 S1=staticDrops(q,t,22.,1.,.08+.3*rainAmt),S2=staticDrops(q,t,46.,5.,.05+.22*rainAmt);
  vec2 off=L1.xy+L2.xy*.85+L3.xy*.7+S1.xy+S2.xy*.6;
  float m=clamp(max(max(L1.z,L2.z),max(L3.z,max(S1.z,S2.z*.8))),0.,1.);
  float wipe=clamp(L1.w+L2.w*.8+L3.w*.6,0.,1.);
  vec2 cu=coverUV(uv);
  vec3 blurC=texture2D(coverBlur,cu).rgb,sharpC=texture2D(cover,cu).rgb;
  vec3 fog=mix(blurC,blurC*.75+vec3(.07),.45);                       // beschlagene Scheibe
  vec3 bg=mix(fog,mix(blurC,sharpC,.35)*.95,wipe*.85);               // Spuren wischen frei
  for(int i=0;i<6;i++){float fi=float(i);vec2 bp=vec2(.5+.45*sin(time*.025*(1.+fi*.3)+fi*2.1),.55+.3*cos(time*.02*(1.+fi*.2)+fi*1.3));
    float bd=length((uv-bp)*vec2(A,1.));float br=.05+.04*hash(vec2(fi,1.));
    bg+=mix(c1,c3,hash(vec2(fi,4.)))*smoothstep(br,br*.5,bd)*(.05+high*.12)*(1.-wipe*.5);}
  vec3 lens=texture2D(cover,cu-off*vec2(.035,.05)+vec2(0.,.004)).rgb; // Linse: scharf und gespiegelt
  vec3 col=mix(bg,lens*1.1+.03,m);
  vec3 nrm=normalize(vec3(-off*.9,1.));
  col+=pow(max(dot(nrm,normalize(vec3(-.45,.7,.9))),0.),70.)*m*1.1;  // Glanzpunkt
  col*=1.-.4*m*smoothstep(.55,1.05,length(off));                     // dunkler Rand
  col*=.93+.1*low;
  gl_FragColor=vec4(col,1.);}
`,
};
