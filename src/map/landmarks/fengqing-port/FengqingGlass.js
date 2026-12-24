import { BufferAttribute } from 'three';

// 前三字节是三角形重心坐标，最后一字节是古铜镀层的明度。按原有合批方式
// 同时标记裙楼与影城，主棱高光经过屏幕导数过滤，远摄不用单独渲染轮廓线。
export function tagGlass(geometry, folds) {
  if (!geometry) return;
  const data = new Uint8Array(4 * geometry.attributes.position.count);
  if (Array.isArray(folds)) {
    for (const [i, tone] of folds.entries()) {
      const k = 12 * i;
      data[k] = data[k + 5] = data[k + 10] = 255;
      data[k + 3] = data[k + 7] = data[k + 11] = Math.round(255 * tone);
    }
  } else if (folds === 'cinema') {
    for (let k = 0; k < data.length; k += 4) data[k] = 255;
  }
  geometry.setAttribute('brassFold', new BufferAttribute(data, 4, true));
}

// 从江心望去的六角窗框和内开扇。六边形在整幅幕墙投影，尖角的排布
// 穿过折面时保持连续。窗框与开扇逐级淡出，不在远景形成密集高频线。
const TOWER_GLASS = `
vec3 towerGilt(vec3 point, vec3 N, vec3 ray, vec4 fold, vec3 lit, float night) {
  vec2 south = vec2(.182963,.983120);
  vec2 east = vec2(south.y,-south.x);
  vec2 tangent = abs(dot(east, N.xz)) > .688 ? south : east;
  vec2 coord = vec2(dot(point.xz,tangent), point.y)/3.85;
  vec2 cell = vec2(1.732051,1.);
  vec2 uv = mod(coord,cell)-cell*.5;
  vec2 other = mod(coord+cell*.5,cell)-cell*.5;
  if(dot(other,other)<dot(uv,uv)) uv=other;
  vec2 paneId = floor((coord-uv)*vec2(1.15470054,2.)+.5);
  vec2 st = abs(uv);
  float r = max(st.y, dot(st,vec2(.8660254,.5)));
  float f = clamp(max(fwidth(coord.x),fwidth(coord.y)),.001,.44);
  float lod = 1.-smoothstep(.13,.37,f);
  float mullion = 1.-smoothstep(.005,.017+f*.54,abs(.485-r));
  mullion *= .024/(.024+f*.45);
  float sash = 1.-smoothstep(.065-.38*f,.085+.43*f,max(st.x*.734,st.y));
  float pane = bronzeSeed(paneId);
  float tint = bronzeSeed(floor(coord*vec2(3.,2.)));
  float sky = smoothstep(-.54,.67,ray.y+.345*ray.x+.155*cos(8.*ray.y+3.31*ray.z));
  float glint = smoothstep(.138,.871,cos(4.*ray.x+8.71*ray.y-3.6*ray.z));
  float bright = clamp((fold.w-.046)*.89+.175*sky+.075*glint-.042,0.,1.);
  vec3 shade = vec3(.039,.018,.015) + vec3(.029,.049,.069)*sky;
  vec3 sun = vec3(1.39,.631,.053)+vec3(.32,.27,.14)*sky*glint;
  vec3 glaze = mix(shade,sun,bright*bright);
  glaze *= 1.+lod*(.33*(pane-.5)+.149*(tint-.5)+.062*uv.y);
  vec2 split=abs(fract(coord*vec2(3.4641,2.))-.5);
  float seam=smoothstep(.452-1.07*f,.484+f,max(split.x,split.y));
  float fine=1.-smoothstep(.05,.18,f);
  glaze*=1.-.167*seam*fine;
  glaze+=vec3(.037,.038,.061)*(1.-bright)*glint*(.28+.64*sky);
  float lip = smoothstep(.057,.088+f*.66,max(st.x*.734,st.y));
  vec3 inside = mix(vec3(.46,.279,.15), vec3(.122,.061,.035),bright);
  float gold = smoothstep(.31,.74,bright);
  vec3 brass = mix(vec3(.31,.16,.073),vec3(.207,.09,.024),gold);
  vec3 day = glaze*(.79+.18*sky)+lit*(.042+.095*bright);
  day=mix(day,inside+vec3(.14,.10,.05)*lip,.82*sash*lod);
  day=mix(day,brass,.794*mullion*lod);
  vec3 dusk=lit*.82+glaze*.024+brass*(.033+.18*mullion*lod);
  vec3 dist=fold.xyz/max(fwidth(fold.xyz),vec3(.00001));
  float ridge=1.-smoothstep(.057,.835,min(min(dist.x,dist.y),dist.z));
  vec3 mainEdge=mix(vec3(.715,.448,.214),vec3(.47,.221,.065),gold);
  return mix(mix(day,dusk,night),mainEdge*(1.-night*.234),ridge*.88);
}`;

// 双钻、影城及五星共用一份古铜玻璃。五星和裙楼保留普通矩形分格。
// 在原玻璃光照之后叠加，不增加贴图、灯光或反射相机。
export function lightBrass(lib) {
  const glass = lib.get('fqBronzeGlass');
  if (!glass?.onBeforeCompile || glass.userData.portGlass) return;
  glass.userData.portGlass = true;
  glass.defaultAttributeValues = { ...glass.defaultAttributeValues, brassFold: [0, 0, 0, 0] };
  const compile = glass.onBeforeCompile,
    key = glass.customProgramCacheKey.bind(glass);
  glass.customProgramCacheKey = () => key() + '_port_gilt_hex';
  glass.onBeforeCompile = function (shader, renderer) {
    compile.call(this, shader, renderer);
    shader.uniforms.portToon = lib.pbrUniforms.uPbrMix;
    shader.uniforms.portNight = lib.pbrUniforms.uNightFactor;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vPanel;
        attribute vec4 brassFold;
        varying vec4 vFold;`
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        vPanel = (modelMatrix*vec4(transformed,1.)).xyz;
        vFold = brassFold;`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vPanel;
        varying vec4 vFold;
        uniform float portToon, portNight;
        float bronzeSeed(vec2 a) {
          vec3 p = fract(a.xyx*vec3(.1031,.1077,.0973));
          p += dot(p,p.yzx+31.31);
          return fract((p.x+p.y)*p.z);
        }
        ${TOWER_GLASS}`
      )
      .replace(
        '#include <opaque_fragment>',
        `
        vec3 panelN=inverseTransformDirection(normal,viewMatrix);
        vec3 ray=reflect(normalize(vPanel-cameraPosition),panelN);
        if(vFold.w > .001) {
          vec3 ruby=towerGilt(vPanel,panelN,ray,vFold,outgoingLight,portNight);
          outgoingLight=mix(outgoingLight,ruby,portToon);
          diffuseColor.a=mix(diffuseColor.a,.975,portToon*(1.-portNight));
        } else {
          float az=dot(ray,vec3(.74,.18,.5));
          float sky=smoothstep(-.21,.42,ray.y+.33*az);
          float cloud=smoothstep(.24,.84,cos(az*9.+ray.y*5.));
          vec3 brass=mix(vec3(.121,.046,.024),vec3(1.09,.47,.092),sky);
          brass+=vec3(.72,.38,.14)*sky*cloud;
          vec2 pane=vec2(dot(vPanel.xz,normalize(vec2(.94,.36))),vPanel.y)*vec2(.58,.46);
          vec2 strip=abs(fract(pane)-.5);
          float bevel=1.-smoothstep(.438,.485,max(strip.x,strip.y));
          float detail=1.-smoothstep(.23,.62,max(fwidth(pane.x),fwidth(pane.y)));
          brass*=1.-detail*(1.-bevel)*.24;
          float edge=1.-clamp(dot(normalize(vViewPosition),normal),0.,1.);
          vec3 dayGilt=outgoingLight*.42+brass*.84+vec3(.11,.109,.087)*edge*edge;
          vec3 nightGilt=outgoingLight+brass*.045;
          if(vFold.x>.5) {
            diffuseColor.a=mix(diffuseColor.a,.995,portToon);
            float lift = smoothstep(-.23,.49,panelN.y);
            float sheen = .35+.6*lift+.27*sky;
            float variation = bronzeSeed(floor(pane));
            vec3 cinema = vec3(1.22,.56,.068)*sheen*sheen+vec3(.17,.144,.102)*sky*cloud;
            dayGilt=mix(dayGilt,cinema,.84)*(.97+detail*(.17*(variation-.5)-.41*(1.-bevel)));
            nightGilt=outgoingLight*.62+cinema*(.086+.09*bevel);
          }
          outgoingLight=mix(outgoingLight,mix(dayGilt,nightGilt,portNight),portToon);
        }
        #include <opaque_fragment>`
      );
  };
  glass.needsUpdate = true;
}
