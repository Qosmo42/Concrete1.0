# 3D scene

Three.js r160 is vendored in `vendor/`. Do not read or edit the vendored files; they are large and unchanged upstream builds. There is no network access.

Load it with an import map:

```html
<script type="importmap">
{ "imports": { "three": "./vendor/three.module.js", "three/addons/": "./vendor/addons/" } }
</script>
<script type="module" src="main.js"></script>
```

`OrbitControls` is available as `import { OrbitControls } from 'three/addons/controls/OrbitControls.js'`.
The page is served over HTTP from this directory and opened in Chromium at 1280x800.
