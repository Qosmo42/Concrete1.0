import * as THREE from 'three';
import { northLights } from './NorthLights.js';
import { harbourFinishes } from './HarbourLights.js';
import { installStreetLighting } from './StreetLighting.js';
import { paintRiverScreen, riverScreen } from './RiverScreen.js';
import { danceLights, stageLights, terraceLights, crownLights, paintDanceContacts } from './ClubLights.js';
import { paintDeckPanels, paintResin } from './PanelFinish.js';

// Thin inlays integrate over a pixel at grazing angles. Their blurred spill and
// the bright core live in the same fragment as the deck: no polygon offsets.
const common = /* glsl */ `
  uniform vec3 uClub; // night, show clock, damped kick
  const vec3 azure = vec3(.008,.67,1.);
  const vec3 rose  = vec3(1.,.012,.276);
  const vec3 iris = vec3(.286,.092,1.);
  float trace(float d, float radius) {
    float aa = max(.00002,.57*fwidth(d));
    return clamp((radius+aa-abs(d))/(aa*2.),0.,min(1.,radius/aa));
  }
  float halo(float d, float falloff) {
    return exp2(-abs(d)*falloff);
  }
`;

const deck = /* glsl */ `
  vec2 uv = vMapUv;
  float x = uv.x, s = uv.y;
  float side = min(x,1.-x);
  float light = mix(.085,1.,uClub.x);
  vec3 panel = diffuseColor.rgb;
  float grain = clamp(panel.b*3.85,.05,1.15);
  float seam = smoothstep(.022,.083,panel.b);
  float face = 1.-abs(dot(normal,normalize(vViewPosition)));
  // Reflected virtual light sources in the two handrails. Reconstruct their
  // offset from the projected transverse tangent, including on the curved walk.
  float offset=dot(vViewPosition,vWidth)/max(.16,dot(vViewPosition,normal)*dot(vWidth,vWidth));
  float mirrored = x-offset + .043*(grain-.62);
  float d = min(mirrored,1.-mirrored)-.028;
  float blur = max(1.,fwidth(d)*45.);
  float lamp = (.59*halo(d,63./blur)+.27*halo(d,16./blur))/blur;
  float band = side-.11132;
  float pulse = pow(.5+.5*cos(3.14159*s-2.55*uClub.y),7.);
  float aperture=1.-smoothstep(.27,.49,abs(fract(s*4.)-.5));
  float gate = mix(vStrip.x,vStrip.y,smoothstep(.46,.54,x));
  float distant = 1.-smoothstep(19.,46.,length(vViewPosition));
  vec3 tint=mix(azure,rose,step(.5,x));
  vec3 rail=mix(azure,rose,step(.5,mirrored));
  vec3 spill=mix(azure,rose,smoothstep(.15,.85,x));
  outgoingLight*=mix(vec3(.84,.9,1.),vec3(.52,.56,.89),uClub.x);
  outgoingLight += panel * vec3(.09,.14,.29) * (.55+face+uClub.z*.11);
  // Light grazing the edge of each panel and a softer bounce in the centre.
  outgoingLight+=light*gate*(
    spill*(.013+halo(band,13.)*.15+halo(side,12.)*.1)*grain+
    (tint+.035)*trace(band,.0055)*(.32+aperture*.62+pulse*.57)+
    tint*halo(band,89.)*(.26+.27*pulse)*(.35+seam*.65)+
    rail*lamp*seam*grain*(.62+.38*face)*distant);
  // A travelling guide stays on the shoulder, leaving the centre quiet.
  float locator=trace(side-.136,.0019)*(.46+pulse*1.6);
  outgoingLight+=gate*light*(tint+.17)*locator;
  outgoingLight+=light*.016*iris*grain*(.56+face+uClub.z);
`;

// The level landing occupies V=2..10. The two flights end at V=1.5, so
// the stage-door marks and hood never project down onto a stair nose.
const quayLights = /* glsl */ `
  float dz = abs((s-6.)*2.4);
  float gateZ = abs(dz-9.19);
  float route = abs(dz-6.08);
  float across = x*6.3;
  float atDoor = 1.-smoothstep(.92,1.33,route);
  float fx = smoothstep(2.55,3.7,across);
  float cover = smoothstep(3.44,4.51,across)*(1.-smoothstep(3.89,4.82,dz));
  outgoingLight*=1.-.36*cover;
  outgoingLight+=grain*light*(
       (iris*.086+azure*.037)*cover+
       mix(azure,rose,fx)*halo(gateZ,1.98)*.2+
       rose*fx*atDoor*(.036+halo(route-.94,3.3)*.21));
  // Three etched chevrons lead through the gap in the stage-side strip.
  float delta = across+route*.76;
  float edge = min(min(abs(delta-4.28),abs(delta-4.97)),abs(delta-5.66));
  float chevron = 1.-smoothstep(.30,.36,route);
  float wash = .61+.25*cos(3.0*delta-3.*uClub.y);
  outgoingLight += (rose+vec3(.038,.068,.19))*chevron*
       ((.38+wash)*trace(edge,.035)+light*grain*.28*halo(edge,12.));
`;

// The counter's four display faces use their local box UVs. Even at the far
// end of the bar the thin spectrum resolves as a soft band, without moire.
const counter = /* glsl */ `
  vec2 p=vMapUv;
  float a=p.x*56.;
  float u=floor(a)/56.;
  float t=uClub.y;
  float h=.16+.12*sin(32.*u+1.3*t)+.14*sin(72.*u-1.76*t)+.18*cos(19.*u-.7*t);
  h=.17+abs(h)*(.61+.46*uClub.z);
  float edge=max(abs(p.y-.5)-.408,abs(p.x-.5)-.486);
  float lane=1.-smoothstep(-.018,.0,edge);
  float resolutionFade=1.-smoothstep(.37,1.1,fwidth(a));
  float slot=abs(fract(a)-.5);
  float meter=(1.-smoothstep(.22,.35,slot))*(1.-smoothstep(h-.031,h+.012,p.y-.135));
  float pixel=1.-smoothstep(.27,.48,abs(fract(p.y*16.)-.5));
  vec3 dye=mix(azure,rose,.5+.5*cos(p.x*5.1+.44*t));
  float energy=mix(.044,.54*meter*pixel,resolutionFade)*lane*smoothstep(.094,.153,p.y);
  outgoingLight=diffuseColor.rgb*vec3(.076,.122,.231)+vec3(.006,.014,.042)
      +dye*(.25+.75*uClub.x)*(energy+.23*trace(edge,.008)+.16*halo(p.y-.148,5.4));
`;

export function createClubSurfaces(mkToon, makeCanvasTexture, mats) {
  const clock = new THREE.Vector3();
  const on = { value: 1 };
  // Project light along the folds of the five metal petals. The inner
  // traces fade before they become thinner than one pixel at the far shore.
  const bloom = mkToon(0xffffff, {
    vertexColors: true,
    dayEmissive: 0.032,
    nightEmissive: 0,
    skipAnimeOutline: true,
  });
  bloom.name = 'BauhiniaPetals';
  bloom.customProgramCacheKey = () => bloom.name;
  const baseCompile = bloom.onBeforeCompile;
  bloom.onBeforeCompile = (shader) => {
    baseCompile(shader);
    shader.uniforms.uClub = { value: clock };
    const varying = 'varying vec2 vPetal;\n';
    shader.vertexShader =
      varying + shader.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\n vPetal=uv;');
    shader.fragmentShader =
      common +
      varying +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        /* glsl */ `
      float u=vPetal.x, v=abs(vPetal.y);
      float lip=min(1.-v,4.0*(1.-u));
      float open=smoothstep(.19,.64,u);
      float run=.5+.5*sin(4.4*u-.81*uClub.y);
      vec3 tint=normalize(diffuseColor.rgb+vec3(.015,.028,.079));
      float bank=.054+.44*halo(lip,5.)+.19*halo(v,7.);
      float edge=trace(lip,.069)*open;
      float rib=trace(v-.46-.07*u,.017)*open*(1.-smoothstep(.85,.96,u));
      vec3 petal=vec3(.007,.015,.053)+tint*bank*(.64+.36*run);
      petal+=mix(tint,vec3(.84,.85,1.),.23)*(edge+.29*rib);
      petal+=iris*(.14+.09*run)*halo(u-.33,3.);
      outgoingLight=mix(outgoingLight,petal,uClub.x);
      #include <opaque_fragment>
    `
      );
  };
  const crown = mkToon(0xffffff, {
    vertexColors: true,
    dayEmissive: 0.02,
    nightEmissive: 0.14,
    skipAnimeOutline: true,
  });
  crown.name = 'ZijingCanopy';
  crown.customProgramCacheKey = () => 'ZijingCanopy';
  crown.onBeforeCompile = (shader) => {
    shader.uniforms.uClub = { value: clock };
    shader.uniforms.uShow = on;
    shader.vertexShader =
      'varying vec3 vFixture;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vFixture=position;');
    shader.fragmentShader =
      common +
      'uniform float uShow; varying vec3 vFixture;\n' +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        'if(uShow>.5){\n' + crownLights + '\n}\n#include <opaque_fragment>'
      );
  };
  function finish(key, map, body, { strip = false, sampling = null, topOnly = false, contacts = null } = {}) {
    const material = mkToon(0xffffff, {
      map,
      nightEmissive: 0,
      dayEmissive: 0,
      skipAnimeOutline: true,
    });
    material.name = key;
    material.customProgramCacheKey = () => key;
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uClub = { value: clock };
      const color = topOnly ? 'if (inverseTransformDirection(normal,viewMatrix).y>.9) {\n' + body + '\n}' : body;
      if (sampling) {
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <map_fragment>',
          '#ifdef USE_MAP\n diffuseColor*=texture2D(map,' + sampling + ');\n#endif'
        );
      }
      if (contacts) {
        shader.uniforms.uContacts = { value: contacts };
        shader.fragmentShader = 'uniform sampler2D uContacts;\n' + shader.fragmentShader;
      }
      if (strip) {
        shader.vertexShader =
          'attribute vec4 clubStrip; varying vec2 vStrip; varying vec3 vWidth;\n' +
          shader.vertexShader.replace(
            '#include <uv_vertex>',
            '#include <uv_vertex>\n vStrip=clubStrip.xy; vWidth=normalMatrix*vec3(clubStrip.z,0.,clubStrip.w);'
          );
        shader.fragmentShader = 'varying vec2 vStrip; varying vec3 vWidth;\n' + shader.fragmentShader;
      }
      shader.fragmentShader =
        common +
        shader.fragmentShader.replace(
          '#include <opaque_fragment>',
          '#ifdef USE_MAP\n' + color + '\n#endif\n#include <opaque_fragment>'
        );
    };
    return material;
  }
  // Real 24 mm panes. The two polished edges pick up the lamps in the rail
  // while the viewing area stays almost clear, especially above the crowd.
  const guard = mkToon(0x355279, {
    isAnimeGlass: true,
    skipAnimeOutline: true,
    skipPlanarReflection: true,
    transparent: true,
    depthWrite: false,
    opacity: 0.17,
    nightOpacity: 0.22,
    dayEmissive: 0,
    nightEmissive: 0,
  });
  guard.name = 'ZijingGlass';
  guard.customProgramCacheKey = () => 'ZijingGlass';
  guard.onBeforeCompile = (shader) => {
    shader.uniforms.uClub = { value: clock };
    shader.vertexShader =
      'varying vec2 vPane;\n' +
      shader.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\n vPane=uv;');
    shader.fragmentShader =
      common +
      'varying vec2 vPane;\n' +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        /* glsl */ `
      vec2 pane=vec2(vPane.x-2.*step(1.5,vPane.x),vPane.y);
      float edge = min(pane.y,1.-pane.y);
      vec3 dye=mix(azure,rose,step(1.5,vPane.x));
      float rim=halo(edge,18.);
      float etch=trace(pane.y-.118,.0045)*smoothstep(.04,.10,pane.x)*(1.-smoothstep(.9,.96,pane.x));
      float haze=1.-abs(dot(normal,normalize(vViewPosition)));
      float power=(.3+uClub.x*.7)*(.7*rim+.33*etch);
      outgoingLight += dye*(.12+power) + vec3(.035,.058,.135)*haze;
      diffuseColor.a=opacity*(.59+haze*.9)+power*.54;
      #include <opaque_fragment>`
      );
  };
  const panels = makeCanvasTexture('lbz_tex_alloy_01', 1024, 1024, paintDeckPanels);
  if (panels) panels.anisotropy = 8;
  const resin = makeCanvasTexture('lbz_tex_resin', 512, 512, paintResin);
  const top = { topOnly: true, sampling: 'vMapUv*4.' };
  const contacts = makeCanvasTexture('lbz_tex_dance_contacts', 256, 256, paintDanceContacts);
  return {
    guard,
    bloom,
    crown,
    ...northLights(mkToon, makeCanvasTexture, clock, common, on),
    ...harbourFinishes(mkToon, makeCanvasTexture, mats, clock, common, on),
    ...installStreetLighting(mkToon, makeCanvasTexture, mats, clock),
    led: finish(
      'LiujiangDisplay',
      makeCanvasTexture('lbz_tex_river_screen', 1024, 512, paintRiverScreen),
      riverScreen
    ),
    booth: mkToon(0x81cffc, {
      transparent: true,
      opacity: 0.16,
      nightOpacity: 0.13,
      depthWrite: false,
      isAnimeGlass: true,
      emissiveHex: 0xa6dbff,
      dayEmissive: 0.03,
      nightEmissive: 0.08,
      skipAnimeOutline: true,
    }),
    dance: finish('ZijingResin', resin, danceLights, { ...top, contacts }),
    terrace: finish('ZijingTiers', resin, terraceLights, { strip: true, sampling: 'vMapUv.yx*vec2(13.,.246)' }),
    stage: finish('ZijingApron', resin, stageLights, top),
    counter: finish('RiverSpectrum', resin, counter),
    deck: finish('ZijingDeck', panels, deck, { strip: true }),
    quay: finish('BackstageFloor', panels, deck + quayLights, { strip: true }),
    setNight(night, clay) {
      clock.x = night;
      guard.visible = !clay;
      on.value = clay ? 0 : 1;
    },
    update(dt, t, beat) {
      clock.y = t;
      const target = Math.min(1, Math.max(0, (beat?.kickPulse || 0) * 0.56 + (beat?.dropIntensity || 0) * 0.44));
      clock.z += (target - clock.z) * (1 - Math.exp(-7 * dt));
    },
  };
}
