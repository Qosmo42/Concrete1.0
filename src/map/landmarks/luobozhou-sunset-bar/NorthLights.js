import * as THREE from 'three';
import { ISLAND_FRAME as F } from './IslandFrame.js';

const head = F.ZONES.northLighthouse;

// One continuous tapered shell. Its UV seam lies inside a recessed joint.
// Evaluate the inlays on the metal itself so they cannot fight at the far bank.
const shaft = /* glsl */ `
  float h=vSkin.y;
  float bay=8.*vSkin.x;
  float x=fract(bay)-.5;
  float u=abs(x);
  float t=uClub.y;
  float n=uClub.x;
  float rim=1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.);
  float glint=.5+.5*cos(bay*1.57079633-1.22);
  float well=1.-smoothstep(.18,.216,u);
  float crown=smoothstep(14.9,17.1,h);
  float feet=1.-smoothstep(4.94,6.52,h);
  float cut=abs(fract((h+min(.4,u)*1.08)*.4)-.5);
  float face=1.-smoothstep(.36,.46,u);
  float rail=u-.342;
  float wing=trace(rail,.013);
  float ledge=trace(cut,.004);
  float gate=1.-smoothstep(.445,.48,u);
  float channel=smoothstep(.18,.216,u)*(1.-smoothstep(.24,.26,u));
  vec3 steel=mix(vec3(.126,.196,.374),vec3(.245,.42,.628),glint);
  steel*=.42+face*.58+.18*channel-.59*well;
  steel*=1.-.45*ledge;
  vec3 cold=mix(azure,iris,.82-.72*glint);
  vec3 body=steel*(.085+.18*rim+.054*glint);
  body+=cold*(.021+.18*pow(rim,2.)+.09*halo(rail,20.));
  body+=vec3(.01,.034,.067)*channel;
  body+=iris*.2*feet+azure*.14*crown;
  body*=.46+.54*gate;

  // The pink ribbon makes a single rising turn around the vertical blue ribs.
  // Its companion line and the flush lens slots lose fine detail with distance.
  float spiral=h/10.38-vSkin.x-.86;
  float d=(fract(spiral+.5)-.5)*10.38;
  float bus=smoothstep(5.1,6.8,h)*(1.-smoothstep(15.25,16.8,h));
  float run=.5+.5*cos(6.2831853*spiral+.88*t);
  float hot=trace(d,.104)+.58*trace(d-.348,.027);
  float print=smoothstep(.06,.22,u)*(1.-smoothstep(.40,.47,u));
  float diag=abs(fract((h+1.2*x)*1.55)-.5);
  float gill=(1.-smoothstep(.275,.32,abs(fract(h*.307)-.5))) * (1.-smoothstep(.11,.13,u));
  float shimmer=.56+.44*cos(1.74*h-1.6*t);
  float slot=trace(diag,.083)*gill*shimmer*(1.-smoothstep(.03,.21,fwidth(h)));
  float pulse=.5+.5*cos(.84*h-1.2*t+1.57*bay);
  vec3 led=(cold+.14)*wing*(.51+.72*pulse)*(1.-.79*step(x,0.));
  led+=cold*(slot*.74+halo(rail,57.)*.18)+iris*.11*print*ledge;
  led+=bus*gate*(mix(rose,iris,.2)+.115)*hot*(.86+.32*run);
  led+=bus*rose*(.49*halo(d,3.95)+.14*halo(d,1.31))*(.48+.52*gate);
  vec3 day=(outgoingLight+.086)*steel+vec3(.07,.105,.16)*rim;
  outgoingLight=mix(day,body,n)+led*mix(.48,1.03,n);
`;

// One tile follows the inflated fabric, repeated three times around the bag.
// Five folded petals, with a cleft in the upper petal and curved stamens.
function paintBauhinia(c) {
  c.fillStyle = '#000';
  c.fillRect(0, 0, 512, 512);
  c.translate(256, 260);
  c.lineJoin = c.lineCap = 'round';
  function petal(angle, sx, sy, upper) {
    c.save();
    c.rotate(angle);
    c.scale(sx, sy);
    c.beginPath();
    c.moveTo(-5, -21);
    c.bezierCurveTo(-12, -67, -87, -94, -77, -155);
    if (upper) {
      c.bezierCurveTo(-71, -202, -14, -213, 0, -182);
      c.bezierCurveTo(27, -209, 92, -188, 76, -126);
    } else {
      c.bezierCurveTo(-69, -216, 64, -204, 76, -126);
    }
    c.bezierCurveTo(84, -76, 29, -77, 10, -21);
    c.closePath();
    const fold = c.createLinearGradient(-60, -155, 53, -65);
    fold.addColorStop(0, '#ec387e');
    fold.addColorStop(0.34, '#b62d96');
    fold.addColorStop(0.64, '#5c26aa');
    fold.addColorStop(1, '#27136e');
    c.fillStyle = fold;
    c.shadowBlur = 27;
    c.shadowColor = '#ff147b';
    c.fill();
    c.lineWidth = 9;
    c.strokeStyle = '#ff66ba';
    c.stroke();
    c.shadowBlur = 5;
    c.strokeStyle = '#ffcee9';
    c.lineWidth = 3.5;
    c.stroke();
    c.beginPath();
    c.moveTo(2, -26);
    c.bezierCurveTo(-8, -76, 45, -98, 17, -148);
    c.bezierCurveTo(57, -113, 32, -62, 2, -26);
    c.fillStyle = '#ffa9df';
    c.fill();
    c.restore();
  }
  petal(-2.52, 0.87, 0.92, false);
  petal(2.52, 0.88, 0.93, false);
  petal(-1.22, 1.04, 1.08, false);
  petal(1.22, 1.04, 1.08, false);
  petal(0, 1.12, 1.08, true);
  c.shadowColor = '#1fceff';
  c.shadowBlur = 16;
  for (let i = -1; i <= 1; i++) {
    c.beginPath();
    c.moveTo(0, 15);
    c.quadraticCurveTo(-3, -35, -41 + i * 17, -67 + i * 7);
    c.strokeStyle = '#7efcff';
    c.lineWidth = 5;
    c.stroke();
    c.beginPath();
    c.arc(-41 + i * 17, -67 + i * 7, 5, 0, Math.PI * 2);
    c.fillStyle = '#dcffff';
    c.fill();
  }
  c.beginPath();
  c.arc(0, 0, 16, 0, Math.PI * 2);
  c.fillStyle = '#ddffff';
  c.fill();
}

export const GORES = 15;
const lamp = F.localToWorld(head.cx, head.deckY + head.lampY, head.cz);
const balloonVertex = /* glsl */ `
  // The light and fabric are both moving. Project the current world position
  // onto the actual horizontal and vertical axes of the two opposing beams.
  vec3 delta=(modelMatrix*vec4(transformed,1.)).xyz-vec3(${lamp.x},${lamp.y},${lamp.z});
  float azimuth=uClub.y*${head.sweepRate}+${F.ISLAND_YAW};
  vec2 dir=vec2(sin(azimuth),cos(azimuth));
  vSweep=vec2(dot(delta.xz,vec2(dir.y,-dir.x)),delta.y+abs(dot(delta.xz,dir))*${Math.tan(head.dip)});
`;

const fabric = /* glsl */ `
  #ifdef USE_MAP
    float h=vSkin.y;
    float gore=vSkin.x*${GORES.toFixed(1)};
    float t=uClub.y;
    float n=uClub.x;
    float face=clamp(abs(dot(normal,normalize(vViewPosition))),0.,1.);
    float sil=1.-face;
    float seam=abs(fract(gore)-.5);
    float lobe=.5+.5*cos(gore*6.2831853);
    float crest=.5+.5*cos(gore*1.256637);
    float body=smoothstep(2.4,5.,h)*(1.-smoothstep(10.2,12.3,h));
    float base=smoothstep(0.,3.69,h);
    vec3 emblem=texture2D(map,vec2(vSkin.x*3.+.5,.5+(h-7.49)/9.8)).rgb*body;
    float beat=.5+.5*cos(1.22*h-1.28*t);
    float light=halo(seam,18.);
    float under=clamp(1.-.18*h,0.,1.);
    float hot=trace(seam,.021)+.35*light;
    float side=1.-body*.89;
    float rib=side*(.21+.79*crest)*hot;
    vec3 thread=mix(azure,iris,base*.89);
    float low=2.3+1.45*lobe*crest;
    float high=11.49+.71*crest-.24*lobe;
    float line=trace(h-low,.058)+.36*trace(h-low+.33,.04);
    float neck=trace(h-high,.074)+.41*trace(h-high-.335,.034);
    vec3 silk=mix(vec3(.022,.069,.24),vec3(.113,.054,.32),crest);
    silk*=.71+.29*lobe-.32*light;
    vec3 skin=silk*(.37+.36*lobe+.76*sil)+vec3(.008,.012,.039);
    skin+=mix(iris,azure,crest)*(.24*sil*sil+.025*beat);
    skin+=thread*(.17*light+.035)*side;
    skin+=azure*(.047+.9*under*under)*(.24+.76*lobe);
    skin+=iris*(.19*halo(h-high,1.4)+.11*halo(h-low,1.88));
    // Small pairs of register marks flank each flower. Resolve the fabric
    // as a continuous colour at distance and the lit threads on approach.
    float pitch=abs(fract(gore*.2+.5)-.5);
    float bracket=pitch+.028*abs(h-7.5)-.455;
    float marks=(1.-smoothstep(1.32,1.63,abs(h-7.5)))*trace(bracket,.006);
    float bar=1.-smoothstep(.014,.03,abs(pitch-.46));
    float ticks=trace(abs(fract(h*1.55)-.5),.106)*bar*(1.-smoothstep(.83,1.2,abs(h-7.5)));
    float wave=pow(.5+.5*cos(2.0944*gore-t),6.);
    float dash=1.-smoothstep(.23,.28,abs(fract(gore*2.)-.5));
    vec3 trim=azure*(marks*.74+ticks*.58)+iris*trace(h-11.05,.05)*dash*(.57+wave);
    vec3 led=trim+thread*rib*(.67+.55*beat)+
      (azure+.11)*line*(.65+.58*crest)+(rose+.16)*neck*(.74+.26*beat);
    // A moving cyan glint crosses the fabric only where the rotating beam lands.
    float dist=length(vSweep);
    float wash=exp2(-.16*dist*dist);
    vec3 reflected=(azure+vec3(.11,.18,.26))*(.2+.32*lobe)*wash;
    vec3 day=(outgoingLight+.23)*silk*1.88+vec3(.125,.24,.38)*sil;
    outgoingLight=mix(day,skin,n)+led*mix(.55,1.14,n)+reflected*n;
    outgoingLight+=emblem*(.8+.55*n+.18*beat+.49*wash);
  #endif
`;

// A softly fading volume around the lens and burner. Front faces only, so
// the brightness is independent of a viewing plane. Occlusion is depth-tested.
export function createSignalMist(mkGlow) {
  const mat = mkGlow(0x68c3ff, 0x42beff, {
    transparent: true,
    additive: true,
    depthWrite: false,
    isHalo: true,
    dayOpacity: 0.13,
    nightOpacity: 0.69,
    skipPlanarReflection: true,
  });
  mat.name = 'NorthOpticalHaze';
  mat.customProgramCacheKey = () => mat.name;
  mat.onBeforeCompile = (shader) => {
    const vary = 'varying vec3 vOptic; varying vec3 vEye;\n';
    shader.vertexShader =
      vary +
      shader.vertexShader.replace(
        '#include <project_vertex>',
        '#include <project_vertex>\n vOptic=normalMatrix*normal; vEye=-mvPosition.xyz;'
      );
    shader.fragmentShader =
      vary +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        /* glsl */ `
      float center=clamp(dot(normalize(vOptic),normalize(vEye)),0.,1.);
      diffuseColor.a*=.46*pow(center,3.6)+.54*pow(center,14.);
      #include <opaque_fragment>
    `
      );
  };
  return mat;
}

// The shafts are translucent fog, not lights. A single front surface keeps
// the moving core continuous, including through the two faces of the lantern.
export function createSweepMaterial() {
  const material = new THREE.ShaderMaterial({
    uniforms: { uNight: { value: 0 } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      varying float vLength;
      varying vec3 vFacing;
      varying vec3 vRay;
      void main(){
        vLength=1.-uv.y;
        vec4 pos=modelViewMatrix*vec4(position,1.);
        vFacing=normalMatrix*normal;
        vRay=-pos.xyz;
        gl_Position=projectionMatrix*pos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uNight;
      varying float vLength;
      varying vec3 vFacing;
      varying vec3 vRay;
      void main(){
        float a=max(0.,dot(normalize(vRay),normalize(vFacing)));
        float core=pow(a,8.);
        float skirt=a*a;
        float fade=(1.-smoothstep(0.,1.,vLength))/(1.+vLength*3.45);
        vec3 ice=mix(vec3(.17,.32,1.),vec3(.41,.95,1.),skirt);
        ice=mix(ice,vec3(.83,1.,1.),core*.8);
        gl_FragColor=vec4(ice,mix(.035,.73,uNight)*fade*(.5*skirt+.5*core));
      }
    `,
  });
  material.name = 'NorthBeaconSweep';
  return material;
}

// UV.x is one turn, UV.y is height in metres on both shells. Keep standard
// toon daylight, distance fog, water clipping and the island clay pass.
export function northLights(mkToon, texture, clock, common, show) {
  function skin(name, body, map = null) {
    const mat = mkToon(0xffffff, { map, dayEmissive: 0, nightEmissive: 0, skipAnimeOutline: true });
    mat.name = name;
    mat.customProgramCacheKey = () => name;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uClub = { value: clock };
      shader.uniforms.uShow = show;
      const vary = 'varying vec2 vSkin;\n' + (map ? 'varying vec2 vSweep;\n' : '');
      shader.vertexShader =
        vary +
        'uniform vec3 uClub;\n' +
        shader.vertexShader
          .replace('#include <uv_vertex>', '#include <uv_vertex>\n vSkin=uv;')
          .replace('#include <project_vertex>', '#include <project_vertex>\n' + (map ? balloonVertex : ''));
      shader.fragmentShader =
        vary +
        common +
        'uniform float uShow;\n' +
        shader.fragmentShader
          .replace('#include <map_fragment>', '')
          .replace('#include <opaque_fragment>', 'if(uShow>.5){\n' + body + '\n}\n#include <opaque_fragment>');
    };
    return mat;
  }
  const print = texture('lbz_tex_bauhinia_signal', 512, 512, paintBauhinia);
  return { shaft: skin('NorthTowerPanels', shaft), fabric: skin('NorthBalloonSilk', fabric, print) };
}
