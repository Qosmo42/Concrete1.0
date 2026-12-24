#!/usr/bin/env node
/**
 * 网上柳州 · 永久美术风格统一性自动化门禁脚本 (scripts/verify-style.mjs)
 *
 * 用法：
 *   npm run verify:style
 *   node scripts/verify-style.mjs
 *   node scripts/verify-style.mjs --json
 *
 * 退出码：0 = 全部 ST1–ST9 通过；1 = 存在风格契约违规。
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_DIR = path.resolve(__dirname, '..');
const JSON_OUTPUT = process.argv.includes('--json');

const checks = [];

function record(id, name, passed, detail = '') {
  checks.push({ id, name, passed: Boolean(passed), detail });
  if (!JSON_OUTPUT) {
    const icon = passed ? 'PASS' : 'FAIL';
    console.log(`  [${icon}] (${id}) ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

async function readRel(relPath) {
  const full = path.join(PROJECT_DIR, relPath);
  try {
    const content = await fs.readFile(full, 'utf8');
    return { exists: true, relPath, content };
  } catch {
    return { exists: false, relPath, content: '' };
  }
}

async function listJsFiles(relDir) {
  const fullDir = path.join(PROJECT_DIR, relDir);
  try {
    const entries = await fs.readdir(fullDir, { withFileTypes: true });
    const out = [];
    for (const e of entries) {
      if (e.isFile() && (e.name.endsWith('.js') || e.name.endsWith('.mjs'))) {
        out.push(path.posix.join(relDir, e.name));
      }
    }
    return out.sort();
  } catch {
    return [];
  }
}

/**
 * Strip block comments while preserving line count so line numbers remain exact.
 */
function stripBlockCommentsPreserveLines(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, (match) => match.replace(/[^\n]/g, ' '));
}

function splitCodeLines(src) {
  const noBlocks = stripBlockCommentsPreserveLines(src);
  return noBlocks.split('\n');
}

function isCommentOnlyLine(line) {
  return /^\s*(?:\/\/|\*|$)/.test(line);
}

async function runStyleChecks() {
  if (!JSON_OUTPUT) {
    console.log('\n=== Art-Style Contract Static Gate (ST1–ST9) ===');
  }

  // -------------------------------------------------------------------------
  // ST1: No raw `new THREE.MeshStandardMaterial` on vehicles / boats / street props
  // -------------------------------------------------------------------------
  const st1Targets = [
    'src/game/CityLivingTraffic.js',
    'src/map/transit/BailiLiujiangFleet.js',
    'src/map/transit/LiuzhouWaterBusPrototype.js',
    'src/map/street/LiuzhouStreetLifeProps.js',
    'src/map/street/GoldenAxisMicroLandmarks.js',
  ];
  const st1Files = await Promise.all(st1Targets.map(readRel));
  const st1Violations = [];
  const stdMatRe = /\bnew\s+(?:THREE\.)?MeshStandardMaterial\b/;

  for (const f of st1Files) {
    if (!f.exists) {
      st1Violations.push(`${f.relPath} (MISSING)`);
      continue;
    }
    const lines = splitCodeLines(f.content);
    for (let i = 0; i < lines.length; i++) {
      const rawLine = lines[i];
      if (isCommentOnlyLine(rawLine)) continue;
      if (rawLine.includes('style-allow-pbr:')) continue;
      const codePart = rawLine.split('//')[0];
      if (stdMatRe.test(codePart)) {
        st1Violations.push(`${f.relPath}:${i + 1}`);
      }
    }
  }
  record(
    'ST1',
    'No raw new THREE.MeshStandardMaterial on vehicles/boats/street props',
    st1Violations.length === 0,
    st1Violations.length === 0
      ? `${st1Files.length}/${st1Files.length} files clean`
      : `violations=[${st1Violations.join(', ')}]`
  );

  // -------------------------------------------------------------------------
  // ST2: Mandatory Toon Shader Usage
  // -------------------------------------------------------------------------
  const st2Missing = [];
  for (const f of st1Files) {
    if (!f.exists) {
      st2Missing.push(`${f.relPath} (MISSING)`);
      continue;
    }
    const hasMeshToonGrad =
      /\bMeshToonMaterial\b/.test(f.content) && /\bgetAnimeToonGradient\b/.test(f.content);
    const hasLibToon = /\bcreateAnimeToonMaterial\b/.test(f.content);
    const importsReusableToonPlayer =
      /from\s+['"]\.\.\/player\/(?:LiujiangNightBus|WulingMiniEV|LiuzhouTaxi|EBike|NinebotScooter|ShopTruckModel)\.js['"]/.test(
        f.content
      );
    const delegatesToFleet = /from\s+['"]\.\/BailiLiujiangFleet\.js['"]/.test(f.content);
    if (!hasMeshToonGrad && !hasLibToon && !importsReusableToonPlayer && !delegatesToFleet) {
      st2Missing.push(f.relPath);
    }
  }
  record(
    'ST2',
    'Mandatory cel-shaded Toon shader usage (MeshToonMaterial+getAnimeToonGradient / createAnimeToonMaterial / reusable toon models)',
    st2Missing.length === 0,
    st2Missing.length === 0
      ? `${st1Files.length}/${st1Files.length} files compliant`
      : `missing=[${st2Missing.join(', ')}]`
  );

  // -------------------------------------------------------------------------
  // ST3: Zero Knock-Off Traffic Vehicles
  // -------------------------------------------------------------------------
  const trafficFile = st1Files[0];
  const st3Missing = [];
  if (!trafficFile.exists) {
    st3Missing.push('src/game/CityLivingTraffic.js (MISSING)');
  } else {
    const requiredImports = [
      { label: 'createLiujiangNightBus', re: /\bcreateLiujiangNightBus\b[\s\S]*?from\s+['"]\.\.\/player\/LiujiangNightBus\.js['"]/ },
      { label: 'createWulingMiniEV', re: /\bcreateWulingMiniEV\b[\s\S]*?from\s+['"]\.\.\/player\/WulingMiniEV\.js['"]/ },
      { label: 'createLiuzhouTaxi', re: /\bcreateLiuzhouTaxi\b[\s\S]*?from\s+['"]\.\.\/player\/LiuzhouTaxi\.js['"]/ },
      { label: 'createEBike', re: /\bcreateEBike\b[\s\S]*?from\s+['"]\.\.\/player\/EBike\.js['"]/ },
      { label: 'BailiLiujiangFleet', re: /from\s+['"]\.\.\/map\/transit\/BailiLiujiangFleet\.js['"]/ },
    ];
    for (const req of requiredImports) {
      if (!req.re.test(trafficFile.content)) {
        st3Missing.push(req.label);
      }
    }
  }
  record(
    'ST3',
    'Zero knock-off traffic vehicles (CityLivingTraffic reuses real src/player/* vehicles & BailiLiujiangFleet)',
    st3Missing.length === 0,
    st3Missing.length === 0
      ? 'all 4 player vehicles + BailiLiujiangFleet imported'
      : `missing=[${st3Missing.join(', ')}]`
  );

  // -------------------------------------------------------------------------
  // ST4: Zero Clay-Blob Trees / Snowman Planter Spheres (IcosahedronGeometry)
  // -------------------------------------------------------------------------
  const st4Targets = [
    'src/map/street/AnimeCityFurniture.js',
    'src/map/atmosphere/LiujiangRiversidePlanting.js',
    'src/map/street/LiuzhouStreetLifeProps.js',
    'src/map/street/GoldenAxisMicroLandmarks.js',
  ];
  const st4Files = await Promise.all(st4Targets.map(readRel));
  const st4Violations = [];
  const icoRe = /\b(?:new\s+(?:THREE\.)?)?IcosahedronGeometry\s*\(/;

  for (const f of st4Files) {
    if (!f.exists) {
      st4Violations.push(`${f.relPath} (MISSING)`);
      continue;
    }
    const lines = splitCodeLines(f.content);
    for (let i = 0; i < lines.length; i++) {
      const rawLine = lines[i];
      if (isCommentOnlyLine(rawLine)) continue;
      if (rawLine.includes('style-allow-icosahedron:')) continue;
      const codePart = rawLine.split('//')[0];
      if (icoRe.test(codePart)) {
        st4Violations.push(`${f.relPath}:${i + 1}`);
      }
    }
  }
  record(
    'ST4',
    'Zero clay-blob trees / snowman planter spheres (no IcosahedronGeometry blobs)',
    st4Violations.length === 0,
    st4Violations.length === 0
      ? `${st4Files.length}/${st4Files.length} files clean`
      : `violations=[${st4Violations.join(', ')}]`
  );

  // -------------------------------------------------------------------------
  // ST5: Landmark Vessel Integrity (BailiLiujiangFleet.js)
  // -------------------------------------------------------------------------
  const fleetFile = st1Files[1];
  const st5Issues = [];
  if (!fleetFile.exists) {
    st5Issues.push('src/map/transit/BailiLiujiangFleet.js (MISSING)');
  } else {
    const src = fleetFile.content;
    if (!/\bwaterBus\b/.test(src)) st5Issues.push('missing waterBus');
    if (!/\bfeifanYacht\b/.test(src)) st5Issues.push('missing feifanYacht');
    if (!/\bjinlongBoat\b/.test(src)) st5Issues.push('missing jinlongBoat');
    const hasTransparent = /\btransparent\s*:\s*true\b/.test(src);
    const opacityMatches = [...src.matchAll(/\bopacity\s*:\s*([0-9]*\.?[0-9]+)/g)].map((m) => Number(m[1]));
    const hasLowOpacityGlass = opacityMatches.some((v) => Number.isFinite(v) && v > 0 && v <= 0.35);
    if (!hasTransparent || !hasLowOpacityGlass) {
      st5Issues.push(`hollow glazing check failed (transparent=${hasTransparent}, opacities=${opacityMatches.join(',')})`);
    }
    const hasCanvas2D =
      /createElement\s*\(\s*['"]canvas['"]\s*\)/.test(src) ||
      /\bcreateScaledCanvas2D\s*\(/.test(src);
    if (!hasCanvas2D || !/\bCanvasTexture\b/.test(src)) {
      st5Issues.push('missing Canvas 2D signage');
    }
    if (!/\bShaderMaterial\b/.test(src)) {
      st5Issues.push('missing feathered GLSL ShaderMaterial wake');
    }
  }
  record(
    'ST5',
    'Landmark vessel integrity (waterBus, feifanYacht, jinlongBoat + hollow glazing <=0.35 + Canvas 2D + GLSL wake)',
    st5Issues.length === 0,
    st5Issues.length === 0
      ? 'all 3 real Liuzhou vessels, glazing, typography & GLSL wake verified'
      : `issues=[${st5Issues.join('; ')}]`
  );

  // -------------------------------------------------------------------------
  // ST6: Zero System Emojis & Zero Dynamic PointLight / SpotLight
  // -------------------------------------------------------------------------
  const otherworldFiles = await listJsFiles('src/game/otherworld');
  const st6Targets = Array.from(
    new Set([
      ...otherworldFiles,
      'src/game/CityLivingTraffic.js',
      'src/map/transit/BailiLiujiangFleet.js',
      'src/map/transit/LiuzhouWaterBusPrototype.js',
      'src/map/street/LiuzhouStreetLifeProps.js',
      'src/map/street/GoldenAxisMicroLandmarks.js',
      'src/map/street/AnimeCityFurniture.js',
      'src/engine/GhibliSkyAndAtmosphere.js',
    ])
  );
  const st6Files = await Promise.all(st6Targets.map(readRel));
  const emojiRe = /\p{Extended_Pictographic}/gu;
  const dynLightRe = /\bnew\s+(?:THREE\.)?(PointLight|SpotLight)\b/;
  const st6EmojiHits = [];
  const st6LightHits = [];
  const st6Missing = [];

  for (const f of st6Files) {
    if (!f.exists) {
      st6Missing.push(f.relPath);
      continue;
    }
    const em = f.content.match(emojiRe);
    if (em && em.length > 0) {
      st6EmojiHits.push(`${f.relPath}(${em.length})`);
    }
    const lines = splitCodeLines(f.content);
    for (let i = 0; i < lines.length; i++) {
      const rawLine = lines[i];
      if (isCommentOnlyLine(rawLine)) continue;
      const codePart = rawLine.split('//')[0];
      if (dynLightRe.test(codePart)) {
        st6LightHits.push(`${f.relPath}:${i + 1}`);
      }
    }
  }
  const st6Ok = st6Missing.length === 0 && st6EmojiHits.length === 0 && st6LightHits.length === 0;
  record(
    'ST6',
    'Zero system emojis & zero dynamic PointLight/SpotLight across Otherworld/Traffic/Fleet/Street/Sky',
    st6Ok,
    st6Ok
      ? `${st6Files.length}/${st6Files.length} files clean`
      : [
          st6Missing.length ? `missing=[${st6Missing.join(', ')}]` : '',
          st6EmojiHits.length ? `emojis=[${st6EmojiHits.join(', ')}]` : '',
          st6LightHits.length ? `lights=[${st6LightHits.join(', ')}]` : '',
        ]
          .filter(Boolean)
          .join(' ')
  );

  // -------------------------------------------------------------------------
  // ST7: Permanent Art-Style Contract Document Exists & References verify:style
  // -------------------------------------------------------------------------
  const contractFile = await readRel('.agents/rules/art-style-contract.md');
  const st7Ok =
    contractFile.exists &&
    contractFile.content.includes('npm run verify:style') &&
    contractFile.content.includes('npm run verify:collision') &&
    contractFile.content.includes('MeshToonMaterial') &&
    contractFile.content.includes('getAnimeToonGradient');
  record(
    'ST7',
    'Permanent .agents/rules/art-style-contract.md exists and references npm run verify:style & verify:collision',
    st7Ok,
    st7Ok ? 'contract present & complete' : 'missing contract or required references'
  );

  // -------------------------------------------------------------------------
  // ST8: Permanent Garage 3D Studio UI & City Venue Master-Planning Laws Codified
  // -------------------------------------------------------------------------
  const [craftContractFile, uiSpecFile] = await Promise.all([
    readRel('.agents/rules/craftsmanship-quality-contract.md'),
    readRel('docs/UI_DESIGN_SPEC.md'),
  ]);
  const st8Issues = [];
  if (!craftContractFile.exists) {
    st8Issues.push('.agents/rules/craftsmanship-quality-contract.md MISSING');
  } else {
    const c = craftContractFile.content;
    if (!c.includes('createLiveStudioViewport')) st8Issues.push('craftsmanship-contract missing createLiveStudioViewport');
    if (!c.includes('captureStudioThumbnail')) st8Issues.push('craftsmanship-contract missing captureStudioThumbnail');
    if (!c.includes('CityVenueMasterPlan.js')) st8Issues.push('craftsmanship-contract missing CityVenueMasterPlan.js');
    if (!c.includes('buildVenueMicroPlazaSurround')) st8Issues.push('craftsmanship-contract missing buildVenueMicroPlazaSurround');
    if (!c.includes('RealisticFoliageHelper.js')) st8Issues.push('craftsmanship-contract missing RealisticFoliageHelper.js');
  }
  if (!uiSpecFile.exists) {
    st8Issues.push('docs/UI_DESIGN_SPEC.md MISSING');
  } else {
    const u = uiSpecFile.content;
    if (!u.includes('LiveStudioViewport.js')) st8Issues.push('UI_DESIGN_SPEC missing LiveStudioViewport.js');
    if (!u.includes('captureStudioThumbnail')) st8Issues.push('UI_DESIGN_SPEC missing captureStudioThumbnail');
    if (!u.includes('CityVenueMasterPlan.js')) st8Issues.push('UI_DESIGN_SPEC missing CityVenueMasterPlan.js');
  }
  record(
    'ST8',
    'Permanent Garage 3D Studio UI Standard & City Venue Master-Planning Law codified in contracts',
    st8Issues.length === 0,
    st8Issues.length === 0 ? 'both contracts & specs codified' : `issues=[${st8Issues.join('; ')}]`
  );

  // -------------------------------------------------------------------------
  // ST9: Showcase Modals Use LiveStudioViewport (0 second WebGLRenderer),
  //      CityVenueMasterPlan.js & Luobozhou Sunset Bar Craftsmanship Gate
  // -------------------------------------------------------------------------
  const studioModalTargets = [
    { rel: 'src/ui/GarageMenu.js', requireLiveViewport: true, requireThumb: false },
    { rel: 'src/ui/FashionStoreModal.js', requireLiveViewport: false, requireThumb: true },
    { rel: 'src/ui/RealEstateModal.js', requireLiveViewport: true, requireThumb: true },
    { rel: 'src/ui/BoatDockModal.js', requireLiveViewport: true, requireThumb: true },
  ];
  const luobozhouFilesList = await listJsFiles('src/map/landmarks/luobozhou-sunset-bar');
  const venueMasterTargets = [
    'src/map/CityVenueMasterPlan.js',
    ...luobozhouFilesList,
  ];
  const [studioModalFiles, venueMasterFiles] = await Promise.all([
    Promise.all(studioModalTargets.map((t) => readRel(t.rel))),
    Promise.all(venueMasterTargets.map(readRel)),
  ]);
  const st9Issues = [];
  const secondRendererRe = /\bnew\s+(?:THREE\.)?WebGLRenderer\b/;
  const sphereRe = /\b(?:new\s+(?:THREE\.)?)?SphereGeometry\s*\(/;
  const foliageHintRe = /\b(?:tree|bush|foliage|canopy|crown|shrub|hedge|leaf|frond|palm|bauhinia|plant)\b/i;

  for (let idx = 0; idx < studioModalTargets.length; idx++) {
    const spec = studioModalTargets[idx];
    const f = studioModalFiles[idx];
    if (!f.exists) {
      st9Issues.push(`${spec.rel} (MISSING)`);
      continue;
    }
    if (spec.requireLiveViewport && !/\bcreateLiveStudioViewport\b/.test(f.content)) {
      st9Issues.push(`${spec.rel} missing createLiveStudioViewport`);
    }
    if (spec.requireThumb && !/\bcaptureStudioThumbnail\b|\bgetCachedStudioThumbnail\b/.test(f.content)) {
      st9Issues.push(`${spec.rel} missing captureStudioThumbnail/getCachedStudioThumbnail`);
    }
    const em = f.content.match(emojiRe);
    if (em && em.length > 0) {
      st9Issues.push(`${spec.rel} emojis=${em.length}`);
    }
    const lines = splitCodeLines(f.content);
    for (let i = 0; i < lines.length; i++) {
      const rawLine = lines[i];
      if (isCommentOnlyLine(rawLine)) continue;
      const codePart = rawLine.split('//')[0];
      if (secondRendererRe.test(codePart)) {
        st9Issues.push(`${spec.rel}:${i + 1} second WebGLRenderer`);
      }
    }
  }

  for (const f of venueMasterFiles) {
    if (!f.exists) {
      st9Issues.push(`${f.relPath} (MISSING)`);
      continue;
    }
    if (f.relPath === 'src/map/CityVenueMasterPlan.js') {
      if (!/\bbuildVenueMicroPlazaSurround\b/.test(f.content)) {
        st9Issues.push(`${f.relPath} missing buildVenueMicroPlazaSurround`);
      }
      if (!/RealisticFoliageHelper\.js/.test(f.content)) {
        st9Issues.push(`${f.relPath} missing RealisticFoliageHelper.js`);
      }
      if (!/\bMeshToonMaterial\b/.test(f.content) || !/\bgetAnimeToonGradient\b/.test(f.content)) {
        st9Issues.push(`${f.relPath} missing MeshToonMaterial+getAnimeToonGradient`);
      }
    } else if (f.relPath.endsWith('/LuobozhouBarKit.js')) {
      if (!/\bMeshToonMaterial\b/.test(f.content) || !/\bgetAnimeToonGradient\b/.test(f.content)) {
        st9Issues.push(`${f.relPath} missing MeshToonMaterial+getAnimeToonGradient`);
      }
    }
    const em = f.content.match(emojiRe);
    if (em && em.length > 0) {
      st9Issues.push(`${f.relPath} emojis=${em.length}`);
    }
    const lines = splitCodeLines(f.content);
    for (let i = 0; i < lines.length; i++) {
      const rawLine = lines[i];
      if (isCommentOnlyLine(rawLine)) continue;
      const codePart = rawLine.split('//')[0];
      if (!rawLine.includes('style-allow-pbr:') && stdMatRe.test(codePart)) {
        st9Issues.push(`${f.relPath}:${i + 1} raw MeshStandardMaterial`);
      }
      if (!rawLine.includes('style-allow-icosahedron:') && icoRe.test(codePart)) {
        st9Issues.push(`${f.relPath}:${i + 1} clay-blob IcosahedronGeometry`);
      }
      if (!rawLine.includes('style-allow-sphere:') && sphereRe.test(codePart) && foliageHintRe.test(rawLine)) {
        st9Issues.push(`${f.relPath}:${i + 1} clay-blob foliage SphereGeometry`);
      }
      if (dynLightRe.test(codePart)) {
        st9Issues.push(`${f.relPath}:${i + 1} dynamic light`);
      }
    }
  }

  record(
    'ST9',
    'Garage 3D Studio modals (LiveStudioViewport, 0 second WebGLRenderer), CityVenueMasterPlan & Luobozhou Sunset Bar',
    st9Issues.length === 0,
    st9Issues.length === 0
      ? `${studioModalFiles.length} studio modals + ${venueMasterFiles.length} master-planned venue modules clean`
      : `issues=[${st9Issues.join('; ')}]`
  );

  // -------------------------------------------------------------------------
  // Summary & Exit Code
  // -------------------------------------------------------------------------
  const passedCount = checks.filter((c) => c.passed).length;
  const failedCount = checks.length - passedCount;

  if (JSON_OUTPUT) {
    console.log(
      JSON.stringify(
        {
          ok: failedCount === 0,
          passed: passedCount,
          failed: failedCount,
          total: checks.length,
          checks,
        },
        null,
        2
      )
    );
  } else {
    console.log(`\n=== Style Summary: ${passedCount}/${checks.length} passed, ${failedCount} failed ===`);
  }

  process.exit(failedCount === 0 ? 0 : 1);
}

runStyleChecks().catch((err) => {
  console.error('[verify-style] Fatal error:', err);
  process.exit(1);
});
