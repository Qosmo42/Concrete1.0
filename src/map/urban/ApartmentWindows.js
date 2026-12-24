import * as THREE from 'three';
import { streetMaterial } from './StreetLight.js';
import { addPart } from './PromenadeMaterials.js';

// 按实际层高及开间排窗，远处用屏幕导数淡出细格。每户的帘子、阳台百叶及灯色随房号固定，
// 开灯率与全城作息联动。薄片永远贴在已经有实体碰撞的墙面上。
export function apartmentWindows(lib) {
  const pos = [],
    uv = [],
    ids = [];
  function face(frame, w, h, cols, rows, seed, depth = 0, base = 0) {
    const n = pos.length / 3;
    pos.push(
      ...frame(-w / 2, base, depth),
      ...frame(w / 2, base, depth),
      ...frame(w / 2, base + h, depth),
      ...frame(-w / 2, base + h, depth)
    );
    const x = (seed % 41) * 23,
      y = (seed % 17) * 24;
    uv.push(x, y, x + cols, y, x + cols, y + rows, x, y + rows);
    ids.push(n, n + 1, n + 2, n, n + 2, n + 3);
  }
  function finish(parent, name) {
    if (!pos.length) return;
    const geo = new THREE.BufferGeometry();
    geo.setIndex(ids);
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.computeVertexNormals();
    const mat = streetMaterial(lib, { color: 0xf1eada, fill: 0.052, day: 0.072 });
    const compile = mat.onBeforeCompile,
      key = mat.customProgramCacheKey;
    mat.customProgramCacheKey = () => key() + '_balcony_glass';
    mat.onBeforeCompile = (shader) => {
      compile(shader);
      shader.uniforms.atHome = lib.pbrUniforms.uOccupiedWindows;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec2 pane;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\npane=uv;');
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          varying vec2 pane;
          uniform float atHome;
          float suiteSeed(vec2 s){
            vec3 v=fract(s.xyx*vec3(.1179,.1887,.0871));
            v+=dot(v,v.yzx+19.76);
            return fract((v.x+v.y)*v.z);
          }
          float lineAt(float d,float width,float aa){
            return 1.-smoothstep(max(.0,width-aa),width+aa,abs(d));
          }`
        )
        .replace(
          '#include <opaque_fragment>',
          `
          vec2 aa=max(fwidth(pane),vec2(.001));
          vec2 q=fract(pane);
          float suite=suiteSeed(floor(pane));
          float family=suiteSeed(floor(pane*vec2(.5,1.)));
          float mirror=suiteSeed(floor(pane*vec2(3.,1.)));
          float nearby=1.-smoothstep(.18,.74,max(aa.x,aa.y));
          float bar=lineAt(abs(q.x-.5)-.49,.037,aa.x);
          float reveal=lineAt(abs(q.y-.546)-.392,.106,aa.y);
          float paneBar=lineAt(fract(q.x*3.+.5)-.5,.032,aa.x*3.);
          float sill=lineAt(q.y-.265,.083,aa.y);
          float lintel=lineAt(q.y-.758,.012,aa.y);
          float deep=1.-smoothstep(.62,.87,q.y)*.53;
          float openSpace=smoothstep(.06,.14,q.y)*(1.-smoothstep(.84,.97,q.y));
          float curtain=step(.593,mirror)*step(.29,q.y);
          vec3 cloth=mix(vec3(.91,.632,.441),vec3(.486,.759,.752),step(.79,mirror));
          vec3 room=mix(vec3(.062,.106,.145),vec3(.274,.35,.41),suite);
          room=mix(room,cloth,.645*curtain);
          float frame=max(bar,max(paneBar,lintel));
          vec3 white=outgoingLight;
          vec3 inDay=white*room*deep;
          float lit=step(1.002-atHome*.42,suite*.606+family*.394);
          vec3 lamp=mix(vec3(1.12,.678,.291),vec3(.407,.704,1.),step(.783,family));
          vec3 inDark=white*.084 + lamp*(.745+.237*mirror)*lit;
          vec3 rooms=mix(inDay,inDark,pow(uNightFactor,1.33));
          vec3 result=mix(white*.77,rooms,openSpace);
          result=mix(result,white*.79,max(frame*.72,max(reveal,sill*.81)));
          result=mix(mix(white,rooms,.613),result,nearby);
          outgoingLight=mix(outgoingLight,result,uPbrMix);
          #include <opaque_fragment>`
        );
    };
    // collision-allow-passthrough: 同位置的建筑实体已登记立面和相机遮挡。
    return addPart(parent, name, geo, mat);
  }
  return { face, finish };
}
