import { BOWL } from './ClubPlan.js';
import { DANCE_GUESTS } from './DanceEnsemble.js';

// CylinderGeometry's top stores +Z in U and +X in V. Bake a single soft
// shadow field in that frame, including a penumbra for the little jumps.
export function paintDanceContacts(c, w, h) {
  c.fillStyle = '#fff';
  c.fillRect(0, 0, w, h);
  c.translate(w / 2, h / 2);
  c.scale(w / (2 * BOWL.inner), -h / (2 * BOWL.inner));
  for (const { lx, lz, yaw } of DANCE_GUESTS) {
    c.save();
    c.translate(lz - BOWL.z, lx - BOWL.x);
    c.rotate(yaw);
    c.scale(0.48, 0.64);
    const shade = c.createRadialGradient(0, 0, 0, 0, 0, 1);
    shade.addColorStop(0, '#747474');
    shade.addColorStop(0.31, '#979797');
    shade.addColorStop(0.66, '#e0e0e0');
    shade.addColorStop(1, '#fff');
    c.fillStyle = shade;
    c.beginPath();
    c.arc(0, 0, 1, 0, Math.PI * 2);
    c.fill();
    c.restore();
  }
}

// Colours in linear space. All floor marks are shaded on the actual solid.
// Their apparent width is filtered with trace() from ClubSurfaces.
export const danceLights = /* glsl */ `
  vec2 p=(vMapUv.yx-.5)*16.;
  float r=length(p);
  float theta=atan(p.y,p.x+.000001);
  float phase=theta-.132*uClub.y-.31415926;
  float intensity=.15+.85*uClub.x;
  float resin=clamp(diffuseColor.b*6.,.04,1.25);
  float clearCoat=1.-abs(dot(normalize(vViewPosition),normal));
  vec3 hue=mix(azure,rose,smoothstep(-.65,.65,sin(2.*theta+.41*uClub.y)));
  vec3 opposite=mix(rose,azure,smoothstep(-.7,.7,sin(theta)));
  float chase=pow(.5+.5*cos(3.*theta+uClub.y*1.45),4.);
  float rim=trace(r-7.78,.048)+trace(r-7.15,.018);
  float ticks=smoothstep(.23,.41,cos(48.*theta))*(1.-smoothstep(.01,.07,fwidth(theta)));
  float bars=trace(r-7.47,.115)*ticks;
  float ring=trace(r-3.97,.050)+.6*trace(r-3.78,.014);
  // A five-leaf light projection under the kinetic flower, with a delayed wave.
  float petal=pow(.5+.5*cos(phase*5.),.6)*2.17+.57+.16*uClub.z;
  float margin=abs(r-petal);
  float seam=trace(margin,.037);
  float glint=halo(margin,5.);
  float inner=halo(r,1.6)+halo(r-.36,17.);
  float front=halo(fract(.125*r-.182*uClub.y)-.5,13.);
  vec3 tint=mix(iris,rose,.5+.5*cos(phase*5.));
  vec3 lit=opposite*(ring+.32*halo(r-3.94,4.))
      +hue*(rim+bars*(.19+chase+uClub.z*.42)+halo(r-7.7,1.45)*.25)
      +tint*(seam*.82+glint*.29+inner*.52);
  vec3 pool=iris*(.055+front*.079+.051*chase)
      +mix(rose,azure,smoothstep(-2.4,2.4,p.y))*(.018+.092*clearCoat);
  float contact = texture2D(uContacts,vMapUv).r;
  outgoingLight = (outgoingLight*.81+intensity*(lit+pool*resin))*mix(contact,1.,.12*uClub.z);
`;

export const stageLights = /* glsl */ `
  vec2 st=vMapUv;
  vec2 p=(st-.5)*vec2(17.2,22.);
  float foot = clamp(diffuseColor.b*5.6,.04,1.08);
  float z=abs(p.y);
  float power=.15+.85*uClub.x;
  float reflectivity=1.-abs(dot(normal,normalize(vViewPosition)));
  float bulge=.26*sin(p.x*.5+uClub.y*.31);
  float a=1.7+1.6*cos(1.15*p.y+bulge);
  vec3 wash=mix(rose,azure,smoothstep(-1.,1.,p.y+.78*bulge));
  vec3 channel=mix(iris,wash,smoothstep(1.,3.5,z));
  float edge=halo(z-8.6,1.1)+.44*halo(p.x-7.4,2.);
  float ring=length(p-vec2(-1.6,0.))-4.26;
  float line=trace(ring,.034)+.36*trace(ring-.16,.018)+trace(p.x-8.35,.046);
  float beat=.55+.45*cos(2.*atan(p.x,p.y+.00001)+uClub.y);
  outgoingLight*=vec3(.55,.64,.9);
  outgoingLight+=power*(foot*(channel*(.02+.21*edge)+wash*(.006+.04*reflectivity)*a)
    +wash*(.85*line+.22*halo(ring,4.6))*(.74+.3*beat+.15*uClub.z));
`;

export const terraceLights = /* glsl */ `
  vec2 p=vMapUv;
  float y=vStrip.x;
  float theta=p.y*6.2831853;
  float grain=clamp(diffuseColor.b*5.8,.04,1.08);
  float glow=.14+.86*uClub.x;
  float face=abs(dot(normal,normalize(vViewPosition)));
  float edge=p.x-.132;
  float path=abs(fract(p.y*8.+.5)-.5);
  float ripple=.5+.5*cos(2.*theta+y*.33-1.26*uClub.y);
  float slot=.5+.5*cos(theta*64.);
  vec3 hue=mix(iris,mix(azure,rose,.5+.5*sin(2.*theta-.47*uClub.y)),.24+.72*ripple);
  vec3 aisle=mix(azure,rose,step(.5,fract(p.y*4.+.25)));
  float shine=(.4+.42*ripple+.16*uClub.z);
  float tick=trace(path,.013)*(.52+.28*cos((p.x-.5)*4.2));
  outgoingLight=outgoingLight*vec3(.64,.7,.94)
    +glow*(hue*(.28*halo(edge,6.)+grain*(.15-.11*face))*shine
    +hue*trace(edge,.042)*(.68+.3*slot)+aisle*(tick+.22*halo(path,31.)));
`;

// Local coordinates are anchored to the two moving trusses. The optical
// fibres follow each crease even as the trusses counter-rotate.
export const crownLights = /* glsl */ `
  vec2 p=vFixture.xz;
  float r=length(p);
  float angle=atan(p.y,p.x+.0001)-.31415926;
  float t=uClub.y;
  float f=.5+.5*sin(2.*angle+sin(t*.46)*2.+.86*r);
  vec3 candy=mix(iris,rose,smoothstep(.1,.74,f));
  float beat=.32+.68*uClub.z;
  float lights=.32+.68*uClub.x;
  if(r>4.9) {
    float wave=.5+.5*sin(5.*angle+t*1.16);
    float band=halo(vFixture.y-.047,15.);
    float tick=smoothstep(.34,.71,cos(80.*angle));
    vec3 tint=mix(azure,rose,wave);
    outgoingLight=outgoingLight*.6+lights*tint*band*(.11+tick*(.15+wave*.67));
  } else if(r>.92) {
    float seam=sin(angle*2.5);
    float wash=.5+.5*cos(3.4*r-1.7*t);
    float veins=abs(seam)-.43*sin(r*.649);
    float gloss=pow(1.-abs(dot(normal,normalize(vViewPosition))),2.);
    vec3 tint=mix(candy,azure,.24*smoothstep(2.1,4.4,r));
    float line=trace(veins,.016)+.25*halo(veins,9.)+.34*halo(seam,5.);
    outgoingLight=outgoingLight*.45+lights*(
      tint*(.12+.28*wash+.24*gloss+.25*beat+line)+vec3(.42,.24,.42)*line
      +azure*(.48*halo(r-1.07,5.)+.17*gloss));
  } else {
    outgoingLight+=lights*iris*.42;
  }
`;
