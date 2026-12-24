import { BOWL, EAST_BAYS } from './ClubPlan.js';

// The shop fronts, lamps and signs are all fixed. Bake the pools and the masks
// for their reflections once. Coordinates align with island metres and can be
// shared by the pavement, its approaches and the sand under the gallery.
function paintSpill(c, w, h) {
  c.save();
  c.fillStyle = '#0c1025';
  c.fillRect(0, 0, w, h);
  c.scale(w / 80, h / 128);
  c.translate(40, 112);
  c.globalCompositeOperation = 'lighter';
  const violet = '#733fc3',
    mint = '#00beef',
    pink = '#e41065',
    orange = '#f15c22';
  function glow(x, z, a, b, col, opacity = 1) {
    c.save();
    c.translate(x, z);
    c.scale(a, b);
    c.globalAlpha = opacity;
    const g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
    g.addColorStop(0, col);
    g.addColorStop(0.52, col + '58');
    g.addColorStop(1, col + '00');
    c.fillStyle = g;
    c.fillRect(-1, -1, 2, 2);
    c.restore();
  }
  // Actual emitters around the quay, entry frames and the north bank.
  for (const z of [-50, -22]) {
    glow(-32, z, 4.8, 3.4, mint, 0.94);
    glow(-29.86, z, 2.55, 2.18, pink, 0.82);
    glow(-26.68, z, 4.68, 2.94, violet, 0.49);
  }
  for (const [x, z] of [
    [-2, -62.17],
    [-1.26, -9.81],
    [-16.95, 11.2],
  ]) {
    glow(x - 1.45, z, 1.93, 3.72, pink, 0.87);
    glow(x + 1.45, z, 1.93, 3.72, mint, 0.88);
  }
  for (const { x, z, tint } of EAST_BAYS) {
    const colour = '#' + tint.toString(16).padStart(6, '0');
    glow(x - 1.8, z, 6.9, 5.26, colour, 0.83);
    glow(x + 2.27, z, 4.94, 5.64, mint, 0.73);
    for (const side of [-1, 1]) {
      glow(x - 2.35, z + 2.45 * side, 1.46, 1.07, colour, 0.82);
      glow(x - 3, z + 2.45 * side, 2.52, 1.3, violet, 0.49);
    }
    glow(x - 3.13, z, 0.76, 1.59, colour, 0.93);
  }
  for (const z of [4.5, -3.5, -22.5, -31, -46.5, -61]) glow(30.14, z, 3.14, 2.57, mint, 0.64);
  for (const [x, z] of [
    [-17, -9],
    [-16.5, -64],
  ]) {
    glow(x, z, 11, 10, orange, 0.33);
    for (let i = 0; i < 6; i++) {
      const theta = (i * Math.PI) / 3;
      glow(x + 7.1 * Math.cos(theta), z + 7.1 * Math.sin(theta), 3.14, 3.14, i % 2 ? pink : violet, 0.55);
    }
  }
  glow(-27.63, -90, 4.51, 4.04, mint, 0.78);
  glow(-27.8, -92.35, 2.74, 3.02, pink, 0.88);
  for (let i = 0; i < 6; i++) glow(-2.5, -76 - i * 4, 6.4, 3.78, i % 2 ? mint : violet, 0.5);
  for (const z of [-49.8, -22.2]) {
    const north = z < -30;
    for (let i = 0; i < 5; i++) {
      const x = 0.5 - 5.32 * i;
      if (north && i === 4) break;
      glow(x, z, 5.1, 5.5, violet, 0.53);
      glow(x, z + (north ? 2 : -2), 4.8, 2.4, pink, 0.55);
      glow(x, z + (north ? -2 : 2), 4.7, 2.9, mint, 0.53);
    }
  }
  for (let i = 1; i < 8; i++) {
    const angle = -Math.PI * 0.5 + (i * Math.PI) / 8;
    for (const [r, col] of [
      [12.5, pink],
      [15.7, mint],
    ]) {
      glow(BOWL.x + Math.cos(angle) * r, BOWL.z + Math.sin(angle) * r, 4.7, 5.82, col, 0.64);
    }
  }
  for (let j = 0; j < 6; j++) glow(-22.55, 11 - 5.42 * j, 4.6, 5.64, j % 2 ? mint : violet, 0.48);
  glow(-12, -36, 2.7, 11, violet, 0.63);
  glow(1.54, -51.7, 2.9, 7.6, mint, 0.42);
  for (const [x, z, rx, rz, col, k] of [
    [0.55, 3.38, 5.4, 2.3, pink, 0.73],
    [-2.5, 2.5, 2.6, 4.2, mint, 0.72],
    [3.3, 2.1, 3.9, 3.6, orange, 0.38],
    [-6.6, -3.4, 5.25, 4.8, violet, 0.85],
    [-2.6, -1.2, 4.1, 4.2, pink, 0.84],
    [-3.2, -5.76, 6.2, 3.1, mint, 0.72],
    [-1.4, -9.28, 4.8, 4.3, pink, 0.74],
    [2.18, -12.2, 3.1, 9.5, mint, 0.66],
    [3.89, -3.08, 5.1, 6.7, orange, 0.72],
    [7.6, -2.74, 5.2, 6.7, orange, 0.78],
    [4.2, -6.65, 6.2, 3.3, pink, 0.56],
    [10, -6, 6.1, 4.9, mint, 0.54],
    [3.8, -10.45, 3.4, 3.2, mint, 0.8],
    [5.57, -16.13, 4.5, 4.6, violet, 0.84],
    [7.89, -13.42, 5.3, 5.58, mint, 0.68],
    [11.54, -11.13, 4.8, 4.5, violet, 0.87],
    [-5.32, -11.3, 4.73, 5.3, orange, 0.75],
    [-5.68, -15.97, 4.64, 4.7, pink, 0.69],
    [1.6, -18.56, 2.3, 4.26, mint, 0.6],
    [-5.92, 1.75, 3.6, 4.47, violet, 0.74],
    [8.63, 2.9, 6.22, 4.2, orange, 0.57],
    [-5.45, 3.94, 4.6, 2.88, mint, 0.53],
  ])
    glow(x, z, rx, rz, col, k);
  // Narrow falloff from the wall and blade signs.
  for (const [x, z, rx, rz, col] of [
    [-2.5, 0.91, 1.06, 2.77, pink],
    [-1.76, -0.68, 1.69, 1.17, pink],
    [3.77, -3.12, 1.11, 2.72, orange],
    [3.82, -11.11, 1.33, 3.42, mint],
    [-5.22, 3.72, 3.22, 1.09, mint],
    [0.39, 3.46, 3.59, 1.03, pink],
  ])
    glow(x, z, rx, rz, col, 0.69);
  c.restore();
}

function paintBasalt(c, w, h) {
  let n = 243;
  const roll = () => (n = (Math.imul(1664525, n) + 1013904223) >>> 0) / 4294967296;
  c.fillStyle = '#172432';
  c.fillRect(0, 0, w, h);
  for (let i = 0; i < 8; i++) {
    const y = (i * h) / 8,
      d = h / 8;
    for (let j = 0; j < 5; j++) {
      const wide = w / 5,
        offset = i % 2 ? wide * 0.51 : 0;
      const l = 92 + Math.floor(roll() * 26);
      for (const x of [j * wide + offset, j * wide + offset - w]) {
        c.fillStyle = '#98a0ae';
        c.fillRect(x + 1, y + 1, wide - 2, d - 2);
        c.fillStyle = 'rgb(' + l + ',' + (l + 8) + ',' + (l + 19) + ')';
        c.fillRect(x + 2, y + 2, wide - 4, d - 4);
      }
    }
  }
  // A mottled, satin finish, with the same seeded roughness at every load.
  const pixels = c.getImageData(0, 0, w, h);
  for (let y = 0, i = 0; y < h; y++) {
    for (let x = 0; x < w; x++, i += 4) {
      const grain = roll() - 0.5,
        u = (x * 6.283185) / w,
        v = (y * 6.283185) / h;
      const cloud = 6 * Math.sin(u * 5 + Math.cos(v * 3)) + 3 * Math.cos(v * 11 + 3 * Math.sin(u * 13));
      const variation = cloud + grain * 23;
      pixels.data[i] += variation;
      pixels.data[i + 1] += variation;
      pixels.data[i + 2] += variation;
    }
  }
  c.putImageData(pixels, 0, 0);
}

const paving = /* glsl */ `
  #ifdef USE_MAP
    vec2 p=vTile.xz;
    vec2 a=(p-vec2(.5,-36.))/vec2(19.8,19.1);
    float radial=1.-smoothstep(.86,1.,length(a));
    vec2 club=abs((p-vec2(-7.4,-36.))/vec2(20.,19.3));
    vec2 street=abs((p-vec2(1.8,-6.33))/vec2(14.4,17.85));
    float weight=max(radial,1.-smoothstep(.88,1.,min(max(club.x,club.y),max(street.x,street.y))));
    float west=1.-smoothstep(1.8,4.6,abs(p.x+22.62));
    weight=max(weight,west*smoothstep(-27.,-22.,p.y)*(1.-smoothstep(8.,12.,p.y)));
    vec2 east=abs((p-vec2(24.,-31.))/vec2(12.,44.));
    vec2 backstage=abs((p-vec2(-30.,-36.))/vec2(9.,19.));
    vec2 north=abs((p-vec2(-2.4,-80.))/vec2(10.5,25.));
    float shore=min(max(east.x,east.y),min(max(backstage.x,backstage.y),max(north.x,north.y)));
    float nearShore=min(shore,length((p-vec2(-28.,-90.))/6.5));
    nearShore=min(nearShore,length((p-vec2(-16.5,-64.))/11.4));
    weight=max(weight,1.-smoothstep(.77,1.,nearShore));
    outgoingLight*=mix(vec3(1.),vec3(.45,.54,.86),uClub.x);
    // Weight fades to the original daytime beach outside the venue.
    if(weight>0.) {
      vec2 st=(p+vec2(40.,112.))/vec2(80.,128.);
      st.y=1.-st.y;
      vec3 texel=texture2D(uPaver,p*.215).rgb;
      float grit=clamp(texel.g*4.6,.12,1.35);
      float eye=clamp(vEye.y/max(.01,length(vEye)),0.,1.);
      vec2 tilt=-vEye.xz/max(.3,vEye.y);
      vec2 grooves=vec2(p.y*43.+p.x*13.,p.x*23.+p.y);
      vec2 aa=1.-smoothstep(vec2(.7),vec2(2.9),fwidth(grooves));
      vec2 rough=sin(grooves)*aa*(texel.g-.14)*.042;
      // Projection of the inset lenses in polished stone. Original signs
      // and their reflection cues share the same light field.
      vec2 sampleAt=st+tilt*vec2(.0312,-.02025)+rough;
      vec3 pool=texture2D(uStreetLight,clamp(st,vec2(.002),vec2(.998))).rgb;
      vec3 ref=texture2D(uStreetLight,clamp(sampleAt,vec2(.002),vec2(.998))).rgb;
      float light=uClub.x;
      vec3 color=texel*(.38+.02*grit)*(1.-.62*light);
      color+=(pool*.24+ref*(.23+.77*ref)*(.41-.34*eye))*grit*(.06+.94*light);
      color+=vec3(.003,.012,.03)*(.8+.44*grit);
      outgoingLight=mix(outgoingLight,color,weight);
    }
  #endif
`;

export function installStreetLighting(mkToon, texture, { coralSand: sand, whiteMarble }, clock) {
  const field = texture('lbz_tex_night_spill', 1024, 1536, paintSpill);
  const pavers = texture('lbz_tex_basalt', 1024, 1024, paintBasalt);
  const pavement = mkToon(0xffffff, {
    map: whiteMarble.map,
    dayEmissive: 0.06,
    nightEmissive: 0.17,
    emissiveHex: 0xffe4bc,
    skipAnimeOutline: true,
  });
  for (const mat of [pavement, sand]) {
    mat.customProgramCacheKey = () => 'NightStreet';
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uClub = { value: clock };
      shader.uniforms.uStreetLight = { value: field };
      shader.uniforms.uPaver = { value: pavers };
      const vars = 'varying vec3 vTile; varying vec3 vEye;\n';
      shader.vertexShader =
        vars +
        shader.vertexShader.replace(
          '#include <project_vertex>',
          /* glsl */ `
        #include <project_vertex>
        vTile=position;
        vEye=-mvPosition.xyz*mat3(modelViewMatrix);
      `
        );
      shader.fragmentShader =
        vars +
        'uniform vec3 uClub; uniform sampler2D uPaver; uniform sampler2D uStreetLight;\n' +
        shader.fragmentShader.replace('#include <opaque_fragment>', paving + '\n#include <opaque_fragment>');
    };
  }
  const facades = mkToon(0xffffff, {
    vertexColors: true,
    emissiveHex: 0x859bd0,
    nightEmissive: 0.102,
    dayEmissive: 0.025,
  });
  facades.name = 'YehangFacades';
  const vertexColor = facades.onBeforeCompile;
  facades.customProgramCacheKey = () => 'YehangFacades';
  facades.onBeforeCompile = (shader) => {
    vertexColor(shader);
    shader.uniforms.uClub = { value: clock };
    shader.uniforms.uStreetLight = { value: field };
    const vary = 'varying vec3 vTile;\n';
    shader.vertexShader =
      vary + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vTile=position;');
    shader.fragmentShader =
      vary +
      'uniform vec3 uClub; uniform sampler2D uStreetLight;\n' +
      shader.fragmentShader.replace('#include <opaque_fragment>', facadeLighting + '\n#include <opaque_fragment>');
  };
  return { paving: pavement, facades };
}

// The shop signs tint the soffits, posts and wall returns. Keep the warm
// kitchen distinct from the record shop and the cooler billiard room.
const facadeLighting = /* glsl */ `
  vec2 p=vTile.xz;
  float h=vTile.y;
  vec2 uv=(p+vec2(40.,112.))/vec2(80.,128.);
  vec3 signField=texture2D(uStreetLight,vec2(uv.x,1.-uv.y)).rgb;
  float foot=smoothstep(.21,.89,h);
  float upper=exp2(-abs(h-3.11)*1.58);
  float left=1.-step(0.,p.x);
  float north=1.-step(-7.68,p.y);
  vec3 lamp=mix(vec3(1.,.16,.039),vec3(.023,.52,1.),north);
  lamp=mix(lamp,vec3(.88,.014,.255),left);
  float eave=mix(mix(3.76,4.5,north),4.14,left);
  float cove=exp2(-abs(h-eave)*6.21);
  float fill=.34+.66*clamp(dot(diffuseColor.rgb,vec3(.43,.78,.63)),0.,1.);
  float upperEdge=pow(1.-clamp(abs(dot(normal,normalize(vViewPosition))),0.,1.),3.);
  vec3 bounce=signField*(.09+.51*upper+.11*upperEdge)
    +lamp*(.32*cove+.042*upperEdge+.064*exp2(-abs(.48-h)*7.5));
  outgoingLight*=mix(vec3(1.),vec3(.61,.73,1.),uClub.x);
  outgoingLight=(outgoingLight+bounce*uClub.x*fill)*(.54+.46*foot);
`;
