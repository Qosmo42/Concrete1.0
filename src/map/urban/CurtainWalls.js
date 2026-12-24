import { streetParts } from './StreetKit.js';

// 幕墙按本色共用一份几何。利用立面法线收进蓝天和楼影，再按窗格分配玻璃深浅与夜间用灯。
// 不增加贴图及反射相机。街道和远摄共用同一个带屏幕导数的材质，避免窗框在移动时闪烁。
export function curtainWalls(lib) {
  const parts = streetParts();
  const close = parts.finish;
  parts.install = (parent, name, physics) => {
    const glass = close(parent, name, lib, { day: 0.048, fill: 0.146, tint: 0xb1d5fb }, physics);
    if (!glass) return;
    const mat = glass.material,
      compile = mat.onBeforeCompile,
      key = mat.customProgramCacheKey;
    mat.customProgramCacheKey = () => key() + '_windows_v1';
    mat.onBeforeCompile = (shader) => {
      compile(shader);
      shader.uniforms.officeLife = lib.pbrUniforms.uOccupiedWindows;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 wallPoint;')
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          wallPoint = (modelMatrix*vec4(transformed,1.)).xyz;`
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          varying vec3 wallPoint;
          uniform float officeLife;
          float paneTone(vec2 a){
            vec3 v=fract(a.xyx*vec3(.1031,.1077,.0973));
            v+=dot(v,v.yzx+31.31);
            return fract((v.x+v.y)*v.z);
          }`
        )
        .replace(
          '#include <opaque_fragment>',
          `
          vec3 N=inverseTransformDirection(normal,viewMatrix);
          vec3 R=reflect(normalize(wallPoint-cameraPosition),N);
          vec2 coord=vec2(dot(wallPoint.xz,vec2(N.z,-N.x))*.62,wallPoint.y*.27778);
          float haze=smoothstep(-.42,.54,R.y+.31*sin(R.z*5.+R.x*3.));
          float cloud=smoothstep(.12,.86,cos(R.x*8.+R.y*11.+R.z*4.));
          vec2 cell=floor(coord);
          float shade=paneTone(cell);
          float suite=paneTone(floor(coord*vec2(.32,1.)));
          vec2 feather=min(fwidth(coord),vec2(.47))*.49;
          vec2 edge=smoothstep(vec2(.46,.413)-feather,vec2(.479,.466)+feather,abs(fract(coord)-.5));
          float near=1.-smoothstep(.13,.46,max(feather.x,feather.y));
          float frame=mix(.079,max(edge.x,edge.y),near);
          vec3 blue=vec3(.036,.091,.154)*(.45+cloud*haze);
          vec3 gold=vec3(.23,.119,.018)*(.28+cloud*haze);
          float metal=smoothstep(.04,.17,diffuseColor.r-diffuseColor.b);
          vec3 reflection=mix(blue,gold,metal);
          vec3 day=outgoingLight*(.413+.418*haze)+reflection*(.274+.89*haze);
          day*=mix(.82,.64+.33*shade+.157*suite,near);
          float lamp=smoothstep(.943-.349*officeLife,.974-.349*officeLife,suite*.81+shade*.19);
          vec3 inside=mix(vec3(.35,.598,.94),vec3(.976,.569,.224),smoothstep(.28,.47,shade));
          vec3 night=outgoingLight*.49+reflection*.078+inside*(.42+suite*.37)*lamp*(1.-frame);
          vec3 city=mix(day,night,pow(uNightFactor,1.35));
          city=mix(city,city*.46+vec3(.054,.071,.079)*(1.-uNightFactor*.82),frame);
          outgoingLight=mix(outgoingLight,city,(1.-smoothstep(.27,.81,abs(N.y)))*uPbrMix);
          #include <opaque_fragment>`
        );
    };
    return glass;
  };
  return parts;
}

// 切角铝板、玻璃与檐线沿相同的基轴收放，可直接沿街廓角度布置。
export function chamfered(p, x, z, w, d, corner) {
  const a = w * 0.5,
    b = d * 0.5,
    r = Math.min(a, b, corner);
  return [
    [a - r, b],
    [a, b - r],
    [a, -b + r],
    [a - r, -b],
    [-a + r, -b],
    [-a, -b + r],
    [-a, b - r],
    [-a + r, b],
  ].map(([u, v]) => {
    const [px, , pz] = p(x + u, 0, z + v);
    return [px, pz];
  });
}
