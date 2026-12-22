# Vendored: three.js 0.187.0

- Files: `three.module.js`, `three.core.js` (unmodified, from `build/`), plus add-ons below
- Source: https://registry.npmjs.org/three/-/three-0.187.0.tgz
- npm integrity: `sha512-Qiu7R+Cmh8CstZsY1uJOSWnVlfo7ZtNLV7mF8Jltk3LB3AtDu9cRZlcnRKkAk8Y4z6KKw35z7Y7Urd7jWY8etA==`
- Licence: MIT, see `THREE-LICENSE` (Copyright © 2010-2026 three.js authors)

## Add-ons (`addons/`, unmodified, from `examples/jsm/` of the same tarball)

`objects/Sky.js`, `postprocessing/{EffectComposer,RenderPass,GTAOPass,UnrealBloomPass,SMAAPass,OutputPass,ShaderPass,MaskPass,Pass}.js`,
`shaders/{CopyShader,GTAOShader,PoissonDenoiseShader,LuminosityHighPassShader,SMAAShader,OutputShader}.js`,
`math/SimplexNoise.js`. They import `three`, which `web/index.html` maps to `vendor/three.module.js`
with an import map.

To upgrade, replace both files from a newer tarball and update this note.
