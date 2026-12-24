// A sky band and a thin reflected skyline in the existing toon pass. Use the
// real shader's normal, ambient light and view matrix. No texture lookup,
// reflection camera, animation callback or per-car uniform. Keep existing
// world lighting / night overrides when a model has a material library.
const finished = new WeakSet();

export function enamel(material) {
  if (!material?.isMeshToonMaterial || finished.has(material)) return material;
  finished.add(material);
  const compile = material.onBeforeCompile;
  const key = material.customProgramCacheKey;
  material.customProgramCacheKey = function () {
    return key.call(this) + '/enamel2';
  };
  material.onBeforeCompile = function (shader, renderer) {
    compile.call(this, shader, renderer);
    const mix = shader.uniforms.uPbrMix ? 'uPbrMix * (1.0 - 0.72 * uNightFactor)' : '1.0';
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      /* glsl */ `
#ifndef LZ_LOW_QUALITY
  {
    vec3 eye = normalize(vViewPosition);
    vec3 mirrorRay = reflect(-eye, normal);
    float sky = dot(mirrorRay, viewMatrix[1].xyz);
    float edge = 1.0 - abs(dot(eye,normal));
    float horizon = 1.0 - smoothstep(0.012,0.135,abs(sky - 0.102));
    float high = smoothstep(0.39,0.54,sky) - smoothstep(0.62,0.68,sky);
    float value = max(diffuseColor.r, max(diffuseColor.g,diffuseColor.b));
    float polish = smoothstep(.009,.072,value);
    float glaze = ${mix} * polish;
    vec3 metal = vec3(.68,.86,1.0) + diffuseColor.rgb * .26;
    // Keep paint saturated in sun and preserve the dark tyre / grille recesses.
    outgoingLight *= 1.0 - glaze * (.125 - .072 * sky);
    outgoingLight += glaze * metal * (.041 * horizon + .048 * high + .095 * edge * edge);
  }
#endif
#include <opaque_fragment>`,
    );
  };
  material.needsUpdate = true;
  return material;
}

// For standalone transparent panes only. Keep the steering wheel, occupants
// and dashboard visible from both sides. A dark sill fades to cool upper glass.
export function coachGlass(material) {
  if (!material?.isMeshBasicMaterial || finished.has(material)) return material;
  finished.add(material);
  const compile = material.onBeforeCompile;
  const key = material.customProgramCacheKey;
  material.customProgramCacheKey = function () {
    return key.call(this) + '/coachGlass2';
  };
  material.onBeforeCompile = function (shader, renderer) {
    compile.call(this, shader, renderer);
    shader.vertexShader =
      'varying vec2 coachGlint;\n' +
      shader.vertexShader.replace(
        '#include <project_vertex>',
        /* glsl */ `#include <project_vertex>
      vec3 eyeDir = normalize(-mvPosition.xyz);
      vec3 paneNormal = normalize(normalMatrix * normal);
      coachGlint = vec2(dot(reflect(-eyeDir,paneNormal),viewMatrix[1].xyz),1.0-abs(dot(paneNormal,eyeDir)));`,
      );
    shader.fragmentShader =
      'varying vec2 coachGlint;\n' +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        /* glsl */ `
      if(gl_FrontFacing) {
        float sheen = smoothstep(-.10,.34,coachGlint.x);
        float ray = 1.0-smoothstep(.008,.034,abs(coachGlint.x-.21));
        outgoingLight *= mix(vec3(.28,.36,.43),vec3(1.03,1.06,1.08),sheen);
        outgoingLight += vec3(.21,.25,.29)*ray;
        diffuseColor.a = min(.42, diffuseColor.a + .08*ray+.09*coachGlint.y);
      }
      #include <opaque_fragment>`,
      );
  };
  material.needsUpdate = true;
  return material;
}
