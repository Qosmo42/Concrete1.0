import * as THREE from 'three';
import { tideLights } from './TideLights.js';
import { VILLA_SPECS, houseAxis } from './RiverPlan.js';
import { ISLAND_FRAME as F } from './IslandFrame.js';

// Encode the distance to the exposed edge, in metres, once. The fragment
// shader reconstructs a sharp light channel even close to a curved fork.
function paintQuay(c, w, h, outline) {
  const reach = 1.6;
  const step = 40 / w;
  const distance = new Float32Array(w * h).fill(reach * reach);
  for (const [i, [x, z]] of outline.entries()) {
    const [u, v] = outline[(i + 1) % outline.length];
    const dx = u - x,
      dz = v - z,
      len = dx * dx + dz * dz;
    const left = Math.max(0, Math.floor((Math.min(x, u) - reach - 30) / step));
    const right = Math.min(w, Math.ceil((Math.max(x, u) + reach - 30) / step));
    const top = Math.max(0, Math.floor((Math.min(z, v) - reach + 72) / step));
    const bottom = Math.min(h, Math.ceil((Math.max(z, v) + reach + 72) / step));
    for (let row = top; row < bottom; row++) {
      const b = (row + 0.5) * step - 72 - z;
      for (let col = left; col < right; col++) {
        const a = (col + 0.5) * step + 30 - x;
        const t = Math.max(0, Math.min(1, (a * dx + b * dz) / len));
        const r = (a - t * dx) ** 2 + (b - t * dz) ** 2;
        const index = row * w + col;
        if (r < distance[index]) distance[index] = r;
      }
    }
  }
  const pixels = c.createImageData(w, h);
  for (let j = 0; j < w * h; j++) {
    pixels.data[j * 4] = Math.round((255 * Math.sqrt(distance[j])) / reach);
    pixels.data[j * 4 + 3] = 255;
  }
  c.putImageData(pixels, 0, 0);
}

function paintHouseNumbers(c, w, h) {
  c.fillStyle = '#000';
  c.fillRect(0, 0, w, h);
  c.fillStyle = '#fff';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.font = 'bold 96px system-ui';
  for (const [i, s] of VILLA_SPECS.entries()) {
    c.save();
    c.translate(((i + 0.5) * w) / 6, 0);
    c.fillText(s.no, 0, 154);
    for (const y of [27, 61]) {
      c.beginPath();
      c.moveTo(-52, y + 23);
      c.lineTo(0, y);
      c.lineTo(52, y + 23);
      c.strokeStyle = '#fff';
      c.lineWidth = 8;
      c.stroke();
    }
    c.fillRect(-48, 208, 96, 3);
    c.restore();
  }
}

function turnMarker(s) {
  const [x, z] = s.branchFrom;
  const [u, v] = houseAxis(s, -4.05);
  const len = Math.hypot(u - x, v - z),
    dx = (u - x) / len,
    dz = (v - z) / len;
  // The sixth branch starts at the centre of the 2.8 m circular landing.
  const shift = s.no === '06' ? 3.48 : Math.min(1.06, len * 0.45);
  return new THREE.Vector4(x + dx * shift, z + dz * shift, dx, dz);
}

const board = /* glsl */ `
  vec3 wood=texture2D(map, vCoast.xz/vec2(3.86,2.42)).rgb;
  float grain=clamp(wood.g*1.65,.05,1.3);
  float night=uClub.x;
  float glancing=1.-abs(dot(normal,normalize(vViewPosition)));
  float up=smoothstep(.76,.95,inverseTransformDirection(normal,viewMatrix).y);
  vec2 p=vCoast.xz;
  float light=.12+.88*night;
  vec3 finish=wood*vec3(.049,.073,.149)*grain;
  finish+=vec3(.009,.014,.059)*glancing;
  vec3 glow=vec3(0.);
`;

const quay = /* glsl */ `
  vec2 st=(vec2(p.x,-p.y)+vec2(-30.,8.))/vec2(40.,80.);
  float dist=texture2D(uJetty,st).r*1.6;
  float line=dist-.216;
  vec3 pink=vec3(1.,.021,.29);
  vec3 blue=vec3(.027,.65,1.);
  float drift=.5+.5*cos(.184*p.y+.063*p.x);
  vec3 tint=mix(blue,mix(pink,iris,.46),drift);
  float lamp=.69+.14*cos(.72*p.x+.34*p.y-uClub.y*.42);
  glow+=tint*(trace(line,.034)*lamp+.24*halo(line,11.)+.146*halo(line,2.72)*grain);
  glow+=mix(iris,blue,.63)*glancing*grain*.06;
  glow+=(tint+.07)*trace(dist-.315,.008)*.52;
  finish*=.54+.34*smoothstep(.05,.09,dist);
  vec2 q=p-vec2(58.,-66.5);
  float r=length(q);
  float phase=atan(q.y,q.x+.00001);
  float petal=r-.89-.47*cos(phase*5.-uClub.y*.34);
  glow+=blue*(.62*trace(petal,.032)+.24*halo(petal,5.));
  glow+=pink*(.71*trace(r-2.11,.032)+.18*halo(r-2.11,5.)) +iris*trace(r-1.97,.02);
  vec2 marker=vec2(10.);
  float id=0.;
  for(int i=0;i<6;i++) {
    vec4 house=uHouses[i];
    vec2 offset=p-house.xy;
    if(dot(offset,offset)<1.78){
      marker=vec2(dot(offset,vec2(-house.w,house.z)),dot(offset,house.zw));
      id=float(i);
    }
  }
  vec2 label=marker/vec2(1.12,1.48)+.5;
  float mask=1.-step(.5,max(abs(label.x-.5),abs(label.y-.5)));
  float glyph=texture2D(uNumbers,vec2((id+label.x)/6.,label.y)).r*mask;
  glow+=glyph*mix(vec3(.69,.81,1.),blue,smoothstep(.50,.69,label.y));
  glow+=iris*.16*exp2(-2.35*dot(marker,marker));
  up*=1.-step(.46,vCoast.y);
`;

const pier = /* glsl */ `
  float distanceToGate=p.y-100.;
  float lane=smoothstep(91.5,100.,p.y);
  float x=p.x+lane*4.;
  // Twin ribbons leave room at the side for the ferry berth and the yachts.
  float shoulder=mix(2.13,2.88,lane);
  float lit=1.-smoothstep(121.,125.,p.y);
  lit=max(lit,smoothstep(126.,129.,p.y)*(1.-smoothstep(140.,142.,p.y))*.32);
  float d=abs(x)-shoulder;
  float wave=.5+.5*sin(distanceToGate*1.56+uClub.y*2.42);
  float f=clamp(.5+.3*x,0.,1.);
  vec3 cyan=vec3(.01,.65,.98);
  vec3 pink=vec3(1.,.012,.245);
  vec3 color=mix(pink,cyan,f);
  float stripe=cos(distanceToGate*1.57);
  vec3 reflection=mix(cyan,pink,.5+.5*sin(p.y*.531+.34*x));
  glow+=color*exp2(-abs(d)*3.)*(.12+.17*wave)*grain;
  glow+=(color+.09)*(trace(d,.042)*(.74+.36*wave)+.57*trace(d+.174,.011));
  glow+=reflection*(.049+.04*stripe)*grain*(.68+.64*glancing);
  glow+=color*.097*glancing*pow(.5+.5*stripe,4.)*grain;
  float crossed=abs(d+.63);
  float stepLight=(.52+.48*cos(1.571*p.y+.04));
  glow+=color*(.176+.23*glancing)*halo(crossed,3.5)*stepLight*stepLight*grain;
  glow*=.25+.75*lit;
`;

// The apron, soil and kerbs share the same local frame. Keep the river
// shallows and the daylight pigments. Light the bank only above the water.
const bank = /* glsl */ `
  vec2 p=vCoast.xz;
  vec2 ledge=p+vec2(33.15,36.);
  vec2 gap=max(abs(ledge)-vec2(3.15,14.8),vec2(0.));
  float lateral=smoothstep(-34.9,-31.6,p.x);
  float tide=smoothstep(-2.63,-.37,vCoast.y);
  float drape=.5+.5*sin(dot(p,vec2(.18,.42)));
  vec3 bankLight=mix(azure,rose,lateral)*.089*exp2(-1.42*length(gap));
  vec3 shade=outgoingLight*vec3(.14,.24,.53)+vec3(.006,.012,.029);
  shade+=mix(iris,azure,drape)*.027+bankLight;
  outgoingLight=mix(outgoingLight,shade,uClub.x*tide);
`;

// Low plantings are intentionally quieter than the nearby signs. The bright
// strip is recessed in the kerb profile, never layered over the grass.
const gardens = /* glsl */ `
  vec2 p=vCoast.xz;
  float kerb=step(.46,diffuseColor.r);
  vec3 dye=mix(rose,azure,.5+.45*cos(dot(p,vec2(.4,.29))));
  float soft=1.-smoothstep(.018,.135,max(fwidth(p.x),fwidth(p.y)));
  float textureGrain=.5+.5*sin(26.*p.x+15.*p.y)*cos(34.*p.y-18.*p.x);
  vec2 span=abs(p+vec2(27.2,53.2));
  float edge=min(abs(span.x-3.36),abs(span.y-2.86));
  float local=1.-smoothstep(3.45,3.95,max(span.x,span.y+.5));
  float spill=halo(edge,2.8)*local;
  vec3 bed=outgoingLight*vec3(.12,.33,.77)+vec3(.003,.009,.018);
  bed*=.78+.31*(textureGrain-.5)*soft;
  bed+=dye*(.009+.065*spill);
  vec3 frame=vec3(.017,.031,.072)+.063*dye;
  frame+=dye*trace(vCoast.y-.311,.008)*.45;
  outgoingLight=mix(outgoingLight,mix(bed,frame,kerb),uClub.x);
`;

const outer = /* glsl */ `
  float drift=.5+.5*cos(p.y*.74+p.x*.55);
  vec3 water=mix(vec3(.023,.18,.31),vec3(.32,.04,.22),drift);
  glow+=water*(.14+.27*glancing)*grain;
`;

// One surface per terrace. The warm field belongs only to the fire itself,
// while the curb, footlights and steel seat rings pick up the venue colours.
const hearth = /* glsl */ `
  float north=1.-step(-36.,p.y);
  vec2 local=p-mix(vec2(-17.,-9.),vec2(-16.5,-64.),north);
  float r=length(local);
  float side=r-mix(4.756,4.524,north)+.31;
  float plume=.78+.097*sin(4.7*uClub.y)+.056*sin(9.5*uClub.y+local.y);
  vec3 tube=mix(rose,azure,smoothstep(-2.,2.,local.y));
  float fire=halo(r-1.5,1.27)*plume;
  float seam=trace(side,.037)+.4*trace(side+.14,.014);
  float arc=halo(side,2.05)+.56*halo(side-3.44,2.14);
  float glowStep=halo(side,9.6)+.49*halo(side-3.44,8.74);
  glow+=tube*(seam*.88+(.21+.072*glancing)*arc*grain+.18*glowStep);
  glow+=vec3(.98,.204,.053)*fire*(.55+.32*glancing)*grain;
  glow+=vec3(.99,.36,.11)*trace(r-1.74,.018)*plume;
  finish*=.67+.18*grain;
`;

const north = F.ZONES.northLighthouse;
const scanner = /* glsl */ `
  vec2 local=vCoast.xz-vec2(${north.cx.toFixed(1)},${north.cz.toFixed(1)});
  float r=length(local);
  float bearing=uClub.y*${north.sweepRate};
  float beam=abs(dot(local,vec2(cos(bearing),-sin(bearing))));
  vec3 ring=mix(rose,azure,smoothstep(-4.7,4.7,local.x));
`;
const lookout =
  /* glsl */ scanner +
  `
  float d=min(abs(r-14.31),abs(r-7.89));
  d=min(d,abs(r-5.74));
  float flare=clamp((local.y-18.)/14.,0.,1.);
  float side=abs(local.x)-3.24-1.1*flare*flare;
  float access=smoothstep(13.,16.,local.y);
  float seam=mix(trace(d,.059)+.63*trace(d-.217,.018),trace(side,.065),access);
  glow+=(ring+.028)*seam*.94;
  glow+=ring*grain*(.17*halo(mix(d,abs(side),access),2.2)+.038);
  float reach=halo(beam,.8)*(1.-access);
  glow+=vec3(.104,.231,.36)*grain*reach;
  float shell=abs(r-6.42);
  float pool=.5+.5*cos(12.*atan(local.x,local.y+.0001)+3.141593);
  glow+=ring*pow(pool,6.)*.155*grain*halo(shell,1.44);
  float stepLine=abs(fract((local.y-18.01)/.7)-.5)-.468;
  glow+=ring*(.043+trace(stepLine,.022)*.32)*smoothstep(17.99,18.1,local.y)*halo(side,.79);
  // Looking uphill the top faces disappear. Put the return of each side
  // guide inside the vertical riser rather than stacking glowing plates.
  float front=smoothstep(.72,.95,inverseTransformDirection(normal,viewMatrix).z);
  float flight=front*smoothstep(18.,18.55,local.y);
  float edgeY=3.2-((local.y-18.01)/.7-.08)*.1468-vCoast.y;
  float strip=trace(edgeY-.047,.018);
  float nose=1.-smoothstep(.18,.36,abs(side));
  float soft=halo(edgeY-.048,21.)*halo(side,1.66);
  outgoingLight*=vec3(.34,.475,.68);
  outgoingLight+=flight*light*((ring+.12)*(strip*nose*.99+.32*soft)+vec3(.014,.025,.069)*strip);
`;

// A reflected wedge crosses the canopy, door and outer trim at exactly the
// same azimuth as the Fresnel optic. No extra light objects or decals.
const atrium =
  /* glsl */ scanner +
  `
  float h=vCoast.y-${north.deckY};
  float crown=halo(h-4.23,3.6);
  float skirt=halo(h-.64,2.);
  float rim=1.-abs(dot(normal,normalize(vViewPosition)));
  float bars=abs(fract(atan(local.x,local.y+.0001)*3.18309886)-.5);
  float hub=1.-smoothstep(4.14,4.49,r);
  float bell=smoothstep(2.96,3.98,h);
  float seam=trace(bars-.48,.012)*hub;
  float recess=1.-smoothstep(.33,.4,bars);
  float routes=trace(r-5.193,.048)+.42*trace(r-5.48,.018);
  float spill=halo(beam,1.07);
  float beams=.37+.51*spill;
  vec3 alloy=outgoingLight*vec3(.36,.41,.7)+vec3(.004,.01,.03);
  alloy*=1.-.54*seam-.22*hub*recess;
  alloy+=ring*(.015+.053*rim*rim+.063*skirt+.10*crown);
  alloy+=iris*(.029+.12*halo(r-5.19,2.1))*bell;
  alloy+=azure*(.024+.165*crown)*spill;
  vec3 lens=bell*((ring+.133)*routes*beams+iris*hub*trace(h-3.51,.03)*recess*.68);
  outgoingLight=mix(outgoingLight,alloy,uClub.x)+lens*mix(.3,1.,uClub.x)*uShow;
`;

const lounge = /* glsl */ `
  vec2 pillar=abs(p-vec2(0.,25.));
  float rim=abs(max(pillar.x-11.45,pillar.y-12.45));
  float west=abs(max(abs(p.x+25.)-5.02,abs(p.y-24.)-9.04));
  float glass=1.-smoothstep(1.1,4.5,pillar.x);
  float pulse=.5+.5*cos(p.x*.78+.31*p.y+.34*uClub.y);
  vec3 violet=mix(rose,azure,smoothstep(-8.7,8.7,p.x));
  float junction=min(rim,west);
  float projected=.043+.034*glancing;
  glow+=violet*(projected+.24*halo(junction,2.7))*grain;
  glow+=violet*(.32+.2*pulse)*trace(junction,.019);
  glow+=mix(iris,rose,pulse)*grain*(.028+.10*glass)*(.39+.61*glancing);
  glow+=vec3(.153,.056,.034)*pow(.5+.5*cos(p.x*.96+p.y*.41),5.)*grain;
`;

const pool = /* glsl */ `
  vec2 nearBridge=abs(vec2(abs(p.x)-5.8,p.y-54.85));
  float sideLight=abs(nearBridge.x-.84);
  float bridge=1.-smoothstep(6.62,7.08,nearBridge.y);
  float lamp=1.-smoothstep(2.,5.,abs(abs(p.x)-6.11));
  float ray=.5+.5*cos(p.y*1.25+sin(p.x*2.29+.54*uClub.y));
  vec3 edge=mix(rose,azure,smoothstep(-6.4,6.4,p.x));
  glow+=edge*bridge*(.4*trace(sideLight,.018)+.22*halo(sideLight,4.16))*step(1.82,vCoast.y);
  glow+=edge*(.06*lamp+glancing*.046)*grain;
  glow+=mix(azure,iris,.39+.21*ray)*(.024+.09*ray*glancing)*grain;
  finish=mix(diffuseColor.rgb*.32,finish,smoothstep(.44,1.12,vCoast.y));
`;

const sail = /* glsl */ `
  vec2 p=vCoast.xz;
  float n=uClub.x;
  float lane=.56*p.x+.112*p.y-.41*uClub.y;
  float run=.5+.5*cos(lane+vCoast.y*.46);
  float lip=1.-clamp(abs(dot(normal,normalize(vViewPosition))),0.,1.);
  float curve=p.x*.39+p.y*.163+vCoast.y*.86;
  float circuit=abs(fract(curve*.35)-.5);
  float line=trace(circuit-.17,.0065)+.31*trace(circuit-.23,.003);
  vec3 hue=mix(azure,mix(iris,rose,.87),smoothstep(.15,.87,run));
  vec3 shell=outgoingLight*vec3(.18,.27,.56);
  shell+=hue*(.044+.117*lip+.095*halo(circuit-.17,9.3));
  shell+=hue*line*(.15+.13*run)+vec3(.014,.011,.047)*run;
  outgoingLight=mix(outgoingLight,shell,n);
`;

const metal = /* glsl */ `
  float n=uClub.x;
  vec2 p=vCoast.xz;
  float wharf=smoothstep(69.,85.,p.y);
  float chroma=mix(.5+.47*sin(.71*p.y+.38*p.x),smoothstep(-7.,-1.,p.x),wharf);
  vec3 dye=mix(rose,azure,chroma);
  float light=exp2(-abs(vCoast.y-1.53)*1.6);
  float rim=1.-clamp(abs(dot(normal,normalize(vViewPosition))),0.,1.);
  float bright=dot(diffuseColor.rgb,vec3(.29,.55,.16));
  vec3 steel=outgoingLight*vec3(.26,.38,.67)+vec3(.002,.007,.022);
  steel+=dye*(.03+.075*light+.11*rim*rim)*(.27+.73*bright);
  steel+=mix(iris,azure,.57)*.13*exp2(-abs(vCoast.y-.65)*3.2);
  outgoingLight=mix(outgoingLight,steel,n);
`;

// Model positions may have been rebaked into static batches. Transform once
// in the vertex shader to keep the plank spacing fixed across all instances.
export function harbourFinishes(mkToon, texture, mats, clock, common, show) {
  const basis = new THREE.Vector4(F.ORIGIN.x, F.ORIGIN.z, Math.cos(F.ISLAND_YAW), Math.sin(F.ISLAND_YAW));
  const jetty = { value: null };
  const numbers = { value: texture('lbz_tex_house_numbers', 1152, 256, paintHouseNumbers) };
  const houses = { value: VILLA_SPECS.map(turnMarker) };
  function make(
    key,
    pattern,
    { vertexColors = false, structure = false, map = mats.teak.map, side = THREE.FrontSide } = {}
  ) {
    const mat = mkToon(0xffffff, {
      map,
      vertexColors,
      side,
      dayEmissive: 0.054,
      nightEmissive: 0.067,
      skipAnimeOutline: true,
    });
    mat.name = key;
    mat.customProgramCacheKey = () => key;
    const prev = mat.onBeforeCompile;
    mat.onBeforeCompile = (shader) => {
      if (vertexColors) prev(shader);
      shader.uniforms.uIsland = { value: basis };
      shader.uniforms.uClub = { value: clock };
      shader.uniforms.uShow = show;
      shader.uniforms.uJetty = jetty;
      shader.uniforms.uNumbers = numbers;
      shader.uniforms.uHouses = houses;
      const vary = 'varying vec3 vCoast;\n';
      shader.vertexShader =
        vary +
        'uniform vec4 uIsland;\n' +
        shader.vertexShader.replace(
          '#include <project_vertex>',
          /* glsl */ `
          #include <project_vertex>
          vec3 coast=(modelMatrix*vec4(transformed,1.)).xyz;
          vec2 rel=coast.xz-uIsland.xy;
          vCoast=vec3(dot(rel,vec2(uIsland.z,-uIsland.w)),coast.y-(${F.TERRAIN_Y.toFixed(2)}),dot(rel,uIsland.wz));
        `
        );
      const surface = structure
        ? pattern
        : /* glsl */ `
          #ifdef USE_MAP
            ${board}
            ${pattern}
            vec3 natural=outgoingLight*mix(vec3(1.),wood,up*.79);
            vec3 cool=mix(outgoingLight*vec3(.29,.4,.72),finish,up);
            outgoingLight=mix(natural,cool,night)+up*glow*light;
          #endif
      `;
      shader.fragmentShader =
        vary +
        common +
        'uniform float uShow; uniform sampler2D uJetty; uniform sampler2D uNumbers; uniform vec4 uHouses[6];\n' +
        shader.fragmentShader
          .replace('#include <map_fragment>', structure ? '#include <map_fragment>' : '')
          .replace('#include <opaque_fragment>', surface + '\n#include <opaque_fragment>');
    };
    return mat;
  }
  return {
    bank: make('JiangBank', bank, { structure: true, map: mats.coralSand.map }),
    shore: make('JiangSlope', bank, { structure: true, vertexColors: true, map: null }),
    gardens: make('JiangPlanting', gardens, { structure: true, vertexColors: true, map: null }),
    pier: make('LiujiangPier', pier),
    tide: make('MoonTide', tideLights, { vertexColors: true, structure: true, map: null }),
    metal: make('LiujiangStructure', metal, { vertexColors: true, structure: true, map: null }),
    frame: make('RiverTruss', metal, { structure: true, map: null }),
    sail: make('NightSail', sail, { structure: true, map: null, side: THREE.DoubleSide }),
    path: make('ResortPlazas', outer, { map: mats.travertine.map }),
    lounge: make('SunsetBar', lounge),
    pool: make('SapphirePool', pool, { vertexColors: true }),
    hearth: make('CityFirepit', hearth, { map: mats.travertine.map }),
    lookout: make('NorthBeacon', lookout, { map: mats.travertine.map }),
    atrium: make('LighthouseRotunda', atrium, { vertexColors: true, structure: true, map: null }),
    bridges: make('MoonBridges', outer, { vertexColors: true }),
    jetty: make('HouseJetty', quay, { vertexColors: true }),
    fitJetty(outline) {
      jetty.value = texture('lbz_tex_house_jetty', 512, 1024, (ctx, w, h) => paintQuay(ctx, w, h, outline));
      if (jetty.value) jetty.value.colorSpace = THREE.NoColorSpace;
    },
  };
}
