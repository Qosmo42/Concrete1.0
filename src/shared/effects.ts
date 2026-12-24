import {
  formatHexColor,
  hslToRgb,
  parseHexColor,
  rgbToHsl,
} from './color.js';
import type {
  EffectConfig,
  EffectId,
  EffectIntensity,
  EffectSpeed,
  SurfaceKey,
  ThemeMode,
} from './types.js';

export interface ComposeSvgOptions {
  surface: SurfaceKey;
  mode: ThemeMode;
  effect: EffectConfig;
  /** Optional compressed WebP/PNG/JPEG data URI embedded underneath the effect layer */
  baseImageDataUri?: string;
  /** Optional image pixel dimensions (defaults to 1600x900) */
  width?: number;
  height?: number;
}

export interface EffectMetadata {
  id: EffectId;
  nameEn: string;
  nameZh: string;
  descriptionEn: string;
  descriptionZh: string;
  recommendedModes: ThemeMode[];
}

export const EFFECT_CATALOG: readonly EffectMetadata[] = [
  {
    id: 'none',
    nameEn: 'None',
    nameZh: '无动效',
    descriptionEn: 'Clean static wallpaper surface without animated overlays.',
    descriptionZh: '纯净静态壁纸表面，不叠加粒子或光影动效。',
    recommendedModes: ['dark', 'light'],
  },
  {
    id: 'fireflies',
    nameEn: 'Fireflies',
    nameZh: '夏夜萤火',
    descriptionEn:
      'Warm amber and mint-cyan breathing fireflies with a soft horizon aura.',
    descriptionZh: '暖琥珀与薄荷青呼吸萤火粒子，伴随柔和底部微光氛围。',
    recommendedModes: ['dark'],
  },
  {
    id: 'summer-breeze',
    nameEn: 'Summer Breeze',
    nameZh: '清风掠影',
    descriptionEn:
      'Translucent sweeping wind ribbons with drifting emerald leaves and dandelion seeds.',
    descriptionZh: '通透拂动的风痕丝带，轻盈翠叶与蒲公英绒毛随风飘散。',
    recommendedModes: ['light', 'dark'],
  },
  {
    id: 'snowfall',
    nameEn: 'Snowfall',
    nameZh: '静谧落雪',
    descriptionEn:
      'Layered gentle drifting snowflakes and crystalline glints with subtle horizontal sway.',
    descriptionZh: '多景深轻柔飘雪与晶莹雪花，伴随微风摇曳缓缓降落。',
    recommendedModes: ['dark', 'light'],
  },
  {
    id: 'starlight',
    nameEn: 'Starlight',
    nameZh: '星河微芒',
    descriptionEn:
      'Twinkling four-point stars, subtle shooting streaks, and a soft horizon nebula glow.',
    descriptionZh: '闪烁四角星芒、静谧流星划痕与柔和地平线星云光晕。',
    recommendedModes: ['dark'],
  },
  {
    id: 'sakura',
    nameEn: 'Sakura Petals',
    nameZh: '落樱纷飞',
    descriptionEn:
      'Soft cherry blossom petals drifting diagonally with natural flutter sway and rotation.',
    descriptionZh: '柔粉樱花瓣斜向飘落，呈现自然翻飞摇曳与旋转轨迹。',
    recommendedModes: ['light', 'dark'],
  },
] as const;

interface PaletteColors {
  primary: string;
  primaryCore: string;
  secondary: string;
  secondaryCore: string;
  baseDark: string;
}

function escapeXmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function speedMultiplier(speed: EffectSpeed): number {
  switch (speed) {
    case 'slow':
      return 1.45;
    case 'fast':
      return 0.65;
    default:
      return 1.0;
  }
}

function intensityScale(intensity: EffectIntensity): {
  countFactor: number;
  opacityFactor: number;
} {
  switch (intensity) {
    case 'low':
      return { countFactor: 0.55, opacityFactor: 0.78 };
    case 'high':
      return { countFactor: 1.45, opacityFactor: 1.12 };
    default:
      return { countFactor: 1.0, opacityFactor: 1.0 };
  }
}

function fmt(n: number): string {
  return Number(n.toFixed(2)).toString();
}

function dur(baseSeconds: number, mult: number): string {
  return `${fmt(Math.max(1.2, baseSeconds * mult))}s`;
}

function deriveAccentPair(
  accentColor: string | undefined,
  defaultPrimary: string,
  defaultSecondary: string,
  shiftDegrees: number,
  mode: ThemeMode,
): PaletteColors {
  const parsedAccent = accentColor ? parseHexColor(accentColor) : null;
  const primaryHex = parsedAccent
    ? formatHexColor({ ...parsedAccent, a: 1 }, false)
    : defaultPrimary;
  const pHsl = rgbToHsl(parseHexColor(primaryHex)!);

  let secondaryHex = defaultSecondary;
  if (parsedAccent) {
    const secRgb = hslToRgb({
      h: (pHsl.h + shiftDegrees + 360) % 360,
      s: Math.min(84, Math.max(42, pHsl.s)),
      l: mode === 'dark' ? Math.min(82, Math.max(66, pHsl.l + 4)) : Math.min(62, Math.max(42, pHsl.l)),
    });
    secondaryHex = formatHexColor({ ...secRgb, a: 1 }, false);
  }

  const sHsl = rgbToHsl(parseHexColor(secondaryHex)!);
  const primaryCore = formatHexColor(
    {
      ...hslToRgb({
        h: pHsl.h,
        s: Math.min(88, Math.max(20, pHsl.s * 0.7)),
        l: mode === 'dark' ? 93 : 97,
      }),
      a: 1,
    },
    false,
  );
  const secondaryCore = formatHexColor(
    {
      ...hslToRgb({
        h: sHsl.h,
        s: Math.min(80, Math.max(20, sHsl.s * 0.65)),
        l: mode === 'dark' ? 95 : 98,
      }),
      a: 1,
    },
    false,
  );

  return {
    primary: primaryHex,
    primaryCore,
    secondary: secondaryHex,
    secondaryCore,
    baseDark: mode === 'dark' ? '#0B1215' : '#F3F8FB',
  };
}

/** Deterministic PRNG (Mulberry32) so generated SVGs are reproducible and well-distributed */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clampOpacity(val: number): string {
  return fmt(Math.min(1, Math.max(0.02, val)));
}

interface EffectMarkup {
  defs: string;
  css: string;
  ambient: string;
  mainBody: string;
  upperLeft?: string;
  upperRight?: string;
}

function buildFireflies(
  surface: SurfaceKey,
  mode: ThemeMode,
  effect: EffectConfig,
  w: number,
  h: number,
): EffectMarkup {
  const sMult = speedMultiplier(effect.speed);
  const { countFactor, opacityFactor } = intensityScale(effect.intensity);
  const colors = deriveAccentPair(
    effect.accentColor,
    '#F6D365',
    '#9EF0B8',
    105,
    mode,
  );
  const rand = mulberry32(104729);
  const isCol = surface === 'chatColumn';
  const boxW = isCol ? 1000 : w;
  const boxH = isCol ? 380 : h;

  const auraPrimaryOp = clampOpacity((mode === 'dark' ? 0.13 : 0.09) * opacityFactor);
  const auraPrimaryMid = clampOpacity((mode === 'dark' ? 0.05 : 0.035) * opacityFactor);
  const auraSecondaryOp = clampOpacity((mode === 'dark' ? 0.09 : 0.06) * opacityFactor);

  const defs = `
    <radialGradient id="ff-aura-primary" cx="50%" cy="95%" r="54%">
      <stop offset="0%" stop-color="${colors.primary}" stop-opacity="${auraPrimaryOp}"/>
      <stop offset="40%" stop-color="${colors.primary}" stop-opacity="${auraPrimaryMid}"/>
      <stop offset="76%" stop-color="${colors.secondary}" stop-opacity="0.015"/>
      <stop offset="100%" stop-color="${colors.baseDark}" stop-opacity="0.0"/>
    </radialGradient>
    <radialGradient id="ff-aura-secondary" cx="50%" cy="98%" r="44%">
      <stop offset="0%" stop-color="${colors.secondary}" stop-opacity="${auraSecondaryOp}"/>
      <stop offset="48%" stop-color="${colors.secondary}" stop-opacity="0.025"/>
      <stop offset="100%" stop-color="${colors.baseDark}" stop-opacity="0.0"/>
    </radialGradient>
    <radialGradient id="ff-glow-primary" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="${colors.primaryCore}" stop-opacity="0.98"/>
      <stop offset="30%" stop-color="${colors.primary}" stop-opacity="0.62"/>
      <stop offset="66%" stop-color="${colors.primary}" stop-opacity="0.18"/>
      <stop offset="100%" stop-color="${colors.primary}" stop-opacity="0.0"/>
    </radialGradient>
    <radialGradient id="ff-glow-secondary" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="${colors.secondaryCore}" stop-opacity="0.95"/>
      <stop offset="32%" stop-color="${colors.secondary}" stop-opacity="0.56"/>
      <stop offset="66%" stop-color="${colors.secondary}" stop-opacity="0.16"/>
      <stop offset="100%" stop-color="${colors.secondary}" stop-opacity="0.0"/>
    </radialGradient>`;

  const css = `
    .ff-aura { animation: ff-aura-breathe ${dur(11, sMult)} ease-in-out infinite; }
    .ff-d1 { animation: ff-rise-1 ${dur(15, sMult)} ease-in-out infinite; }
    .ff-d2 { animation: ff-rise-2 ${dur(17, sMult)} ease-in-out infinite; }
    .ff-d3 { animation: ff-rise-3 ${dur(19, sMult)} ease-in-out infinite; }
    .ff-d4 { animation: ff-rise-4 ${dur(14, sMult)} ease-in-out infinite; }
    .ff-p-bright { animation: ff-pulse-bright ${dur(6, sMult)} ease-in-out infinite; }
    .ff-p-mid { animation: ff-pulse-mid ${dur(6.8, sMult)} ease-in-out infinite; }
    .ff-p-soft { animation: ff-pulse-soft ${dur(7.6, sMult)} ease-in-out infinite; }
    .ff-p-subtle { animation: ff-pulse-subtle ${dur(8.2, sMult)} ease-in-out infinite; }

    @keyframes ff-aura-breathe {
      0%, 100% { opacity: 0.72; }
      50% { opacity: 1.0; }
    }
    @keyframes ff-rise-1 {
      0% { transform: translate(0px, 14px); }
      30% { transform: translate(16px, -10px); }
      65% { transform: translate(-8px, -32px); }
      100% { transform: translate(0px, 14px); }
    }
    @keyframes ff-rise-2 {
      0% { transform: translate(0px, 10px); }
      28% { transform: translate(-18px, -12px); }
      62% { transform: translate(10px, -28px); }
      100% { transform: translate(0px, 10px); }
    }
    @keyframes ff-rise-3 {
      0% { transform: translate(0px, 8px); }
      35% { transform: translate(20px, -16px); }
      70% { transform: translate(6px, -36px); }
      100% { transform: translate(0px, 8px); }
    }
    @keyframes ff-rise-4 {
      0% { transform: translate(0px, 12px); }
      32% { transform: translate(-14px, -18px); }
      68% { transform: translate(-24px, -6px); }
      100% { transform: translate(0px, 12px); }
    }
    @keyframes ff-pulse-bright {
      0%, 100% { opacity: 0.16; }
      42% { opacity: ${clampOpacity(0.9 * opacityFactor)}; }
      70% { opacity: 0.42; }
    }
    @keyframes ff-pulse-mid {
      0%, 100% { opacity: 0.12; }
      45% { opacity: ${clampOpacity(0.72 * opacityFactor)}; }
      74% { opacity: 0.30; }
    }
    @keyframes ff-pulse-soft {
      0%, 100% { opacity: 0.14; }
      46% { opacity: ${clampOpacity(0.66 * opacityFactor)}; }
      74% { opacity: 0.32; }
    }
    @keyframes ff-pulse-subtle {
      0%, 100% { opacity: 0.10; }
      48% { opacity: ${clampOpacity(0.54 * opacityFactor)}; }
      76% { opacity: 0.22; }
    }
    @media (prefers-reduced-motion: reduce) {
      .ff-aura, .ff-d1, .ff-d2, .ff-d3, .ff-d4,
      .ff-p-bright, .ff-p-mid, .ff-p-soft, .ff-p-subtle {
        animation: none !important;
      }
      .ff-aura { opacity: 0.85; }
      .ff-p-bright { opacity: 0.66; }
      .ff-p-mid { opacity: 0.50; }
      .ff-p-soft { opacity: 0.46; }
      .ff-p-subtle { opacity: 0.34; }
    }`;

  const ambient = isCol
    ? `<g class="ff-aura">
    <rect x="0" y="680" width="1000" height="320" fill="url(#ff-aura-primary)"/>
    <rect x="0" y="760" width="1000" height="240" fill="url(#ff-aura-secondary)"/>
  </g>`
    : `<g class="ff-aura">
    <rect x="0" y="${fmt(h * 0.62)}" width="${w}" height="${fmt(h * 0.38)}" fill="url(#ff-aura-primary)"/>
    <rect x="0" y="${fmt(h * 0.72)}" width="${w}" height="${fmt(h * 0.28)}" fill="url(#ff-aura-secondary)"/>
  </g>`;

  const baseCount = isCol ? 14 : surface === 'chat' ? 16 : 22;
  const count = Math.max(6, Math.round(baseCount * countFactor));
  const driftClasses = ['ff-d1', 'ff-d2', 'ff-d3', 'ff-d4'];
  const pulseClasses = ['ff-p-bright', 'ff-p-mid', 'ff-p-soft'];

  const renderFly = (
    x: number,
    y: number,
    glowR: number,
    coreR: number,
    isSecondary: boolean,
    driftCls: string,
    pulseCls: string,
    dSec: number,
    dDelay: number,
    pSec: number,
    pDelay: number,
  ): string => {
    const grad = isSecondary ? 'ff-glow-secondary' : 'ff-glow-primary';
    const coreColor = isSecondary ? colors.secondaryCore : colors.primaryCore;
    return `      <g transform="translate(${fmt(x)} ${fmt(y)})">
        <g class="${driftCls}" style="animation-duration:${dur(dSec, sMult)};animation-delay:${fmt(-dDelay)}s">
          <g class="${pulseCls}" style="animation-duration:${dur(pSec, sMult)};animation-delay:${fmt(-pDelay)}s">
            <circle r="${fmt(glowR)}" fill="url(#${grad})"/>
            <circle r="${fmt(coreR)}" fill="${coreColor}" fill-opacity="0.95"/>
          </g>
        </g>
      </g>`;
  };

  const flies: string[] = [];
  for (let i = 0; i < count; i++) {
    const lane = (i + 0.5) / count;
    const jitterX = (rand() - 0.5) * (boxW / count) * 0.72;
    const x = Math.min(boxW - 28, Math.max(28, lane * boxW + jitterX));
    let y: number;
    if (isCol) {
      y = 75 + rand() * 255;
    } else if (surface === 'chat') {
      // Favor lower half and margins for calm chat reading
      y = rand() < 0.7 ? boxH * (0.55 + rand() * 0.4) : boxH * (0.12 + rand() * 0.42);
    } else {
      y = boxH * (0.18 + rand() * 0.74);
    }

    const sizePick = rand();
    const glowR = sizePick < 0.38 ? 7.2 : sizePick < 0.8 ? 11.2 : 15.8;
    const coreR = sizePick < 0.38 ? 1.4 : sizePick < 0.8 ? 2.1 : 2.7;
    const isSecondary = i % 3 === 1;
    const driftCls = driftClasses[i % driftClasses.length];
    const pulseCls = pulseClasses[i % pulseClasses.length];
    const dSec = 11.8 + rand() * 7.2;
    const dDelay = rand() * 14;
    const pSec = 5.2 + rand() * 2.8;
    const pDelay = rand() * 6;

    flies.push(
      renderFly(x, y, glowR, coreR, isSecondary, driftCls, pulseCls, dSec, dDelay, pSec, pDelay),
    );
  }

  let upperLeft: string | undefined;
  let upperRight: string | undefined;
  if (isCol) {
    upperLeft = `    <g id="ff-upper-left">
${renderFly(34, 185, 7.0, 1.3, false, 'ff-d1', 'ff-p-subtle', 18.4, 3.6, 7.6, 2.0)}
${renderFly(48, 440, 10.6, 1.9, true, 'ff-d2', 'ff-p-subtle', 20.6, 11.2, 8.2, 5.1)}
    </g>`;
    upperRight = `    <g id="ff-upper-right">
${renderFly(66, 215, 10.6, 1.9, false, 'ff-d2', 'ff-p-subtle', 19.4, 7.4, 8.0, 3.4)}
${renderFly(52, 470, 7.0, 1.3, true, 'ff-d1', 'ff-p-subtle', 17.8, 14.1, 7.2, 1.1)}
    </g>`;
  }

  return {
    defs,
    css,
    ambient,
    mainBody: `    <g id="ff-particles">\n${flies.join('\n')}\n    </g>`,
    upperLeft,
    upperRight,
  };
}

function buildSummerBreeze(
  surface: SurfaceKey,
  mode: ThemeMode,
  effect: EffectConfig,
  w: number,
  h: number,
): EffectMarkup {
  const sMult = speedMultiplier(effect.speed);
  const { countFactor, opacityFactor } = intensityScale(effect.intensity);
  const colors = deriveAccentPair(
    effect.accentColor,
    '#38BDF8',
    '#34D399',
    -42,
    mode,
  );
  const rand = mulberry32(208391);
  const isCol = surface === 'chatColumn';
  const boxW = isCol ? 1000 : w;
  const boxH = isCol ? 380 : h;

  const leafFillA = mode === 'dark' ? '#4ADE80' : '#2D9D6E';
  const leafFillB = mode === 'dark' ? '#6EE7B7' : '#4BB587';
  const leafVein = mode === 'dark' ? '#ECFDF5' : '#A7F3D0';
  const seedStem = mode === 'dark' ? '#7DD3FC' : '#3898C8';
  const seedHead = mode === 'dark' ? '#A7F3D0' : '#6B8B7B';
  const ribbonHighlight = mode === 'dark' ? '#E0F2FE' : '#FFFFFF';

  const defs = `
    <linearGradient id="sb-breeze-tint" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="${colors.primary}" stop-opacity="0.0"/>
      <stop offset="55%" stop-color="${colors.primary}" stop-opacity="${clampOpacity(0.03 * opacityFactor)}"/>
      <stop offset="100%" stop-color="${colors.primary}" stop-opacity="${clampOpacity(0.08 * opacityFactor)}"/>
    </linearGradient>
    <linearGradient id="sb-ribbon-primary" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="${colors.primary}" stop-opacity="0.0"/>
      <stop offset="30%" stop-color="${colors.primary}" stop-opacity="${clampOpacity(0.30 * opacityFactor)}"/>
      <stop offset="65%" stop-color="${ribbonHighlight}" stop-opacity="${clampOpacity(0.54 * opacityFactor)}"/>
      <stop offset="100%" stop-color="${colors.primary}" stop-opacity="0.0"/>
    </linearGradient>
    <linearGradient id="sb-ribbon-secondary" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="${colors.secondary}" stop-opacity="0.0"/>
      <stop offset="35%" stop-color="${colors.secondary}" stop-opacity="${clampOpacity(0.25 * opacityFactor)}"/>
      <stop offset="70%" stop-color="${colors.primaryCore}" stop-opacity="${clampOpacity(0.38 * opacityFactor)}"/>
      <stop offset="100%" stop-color="${colors.secondary}" stop-opacity="0.0"/>
    </linearGradient>`;

  const css = `
    .sb-wind-1 { stroke-dasharray: 220 980; animation: sb-wind-sweep ${dur(13, sMult)} ease-in-out infinite; }
    .sb-wind-2 { stroke-dasharray: 180 1020; animation: sb-wind-sweep ${dur(16.5, sMult)} ease-in-out ${fmt(-5.8 * sMult)}s infinite; }
    .sb-wind-3 { stroke-dasharray: 150 1050; animation: sb-wind-sweep ${dur(19, sMult)} ease-in-out ${fmt(-11.4 * sMult)}s infinite; }
    .sb-glide-1 { animation: sb-leaf-1 ${dur(17, sMult)} ease-in-out infinite; }
    .sb-glide-2 { animation: sb-leaf-2 ${dur(19, sMult)} ease-in-out infinite; }
    .sb-glide-3 { animation: sb-leaf-3 ${dur(18, sMult)} ease-in-out infinite; }

    @keyframes sb-wind-sweep {
      0% { stroke-dashoffset: 420; opacity: 0.0; }
      18% { opacity: 0.72; }
      72% { opacity: 0.55; }
      100% { stroke-dashoffset: -920; opacity: 0.0; }
    }
    @keyframes sb-leaf-1 {
      0% { transform: translate(-34px, 16px) rotate(-18deg); opacity: 0.0; }
      16% { opacity: ${clampOpacity(0.82 * opacityFactor)}; }
      52% { transform: translate(18px, -14px) rotate(16deg); opacity: ${clampOpacity(0.88 * opacityFactor)}; }
      84% { opacity: 0.56; }
      100% { transform: translate(68px, -34px) rotate(-12deg); opacity: 0.0; }
    }
    @keyframes sb-leaf-2 {
      0% { transform: translate(-28px, 6px) rotate(14deg); opacity: 0.0; }
      18% { opacity: ${clampOpacity(0.78 * opacityFactor)}; }
      55% { transform: translate(24px, -10px) rotate(-20deg); opacity: ${clampOpacity(0.85 * opacityFactor)}; }
      86% { opacity: 0.50; }
      100% { transform: translate(62px, -24px) rotate(10deg); opacity: 0.0; }
    }
    @keyframes sb-leaf-3 {
      0% { transform: translate(-24px, 20px) rotate(-10deg); opacity: 0.0; }
      20% { opacity: ${clampOpacity(0.80 * opacityFactor)}; }
      58% { transform: translate(20px, -18px) rotate(22deg); opacity: ${clampOpacity(0.86 * opacityFactor)}; }
      88% { opacity: 0.48; }
      100% { transform: translate(56px, -40px) rotate(-14deg); opacity: 0.0; }
    }
    @media (prefers-reduced-motion: reduce) {
      .sb-wind-1, .sb-wind-2, .sb-wind-3,
      .sb-glide-1, .sb-glide-2, .sb-glide-3 {
        animation: none !important;
      }
      .sb-wind-1, .sb-wind-2, .sb-wind-3 { opacity: 0.25; stroke-dashoffset: 0; }
      .sb-glide-1, .sb-glide-2, .sb-glide-3 { opacity: 0.65; }
    }`;

  const ambient = isCol
    ? `<rect x="0" y="760" width="1000" height="240" fill="url(#sb-breeze-tint)"/>`
    : `<rect x="0" y="${fmt(h * 0.72)}" width="${w}" height="${fmt(h * 0.28)}" fill="url(#sb-breeze-tint)"/>`;

  const ribbons = isCol
    ? `    <g id="sb-wind-ribbons" fill="none" stroke-linecap="round">
      <path class="sb-wind-1" d="M 30 238 Q 260 192, 510 212 T 965 152" stroke="url(#sb-ribbon-primary)" stroke-width="1.6"/>
      <path class="sb-wind-2" d="M 75 182 Q 340 144, 600 168 T 940 108" stroke="url(#sb-ribbon-secondary)" stroke-width="1.3"/>
      <path class="sb-wind-3" d="M 20 278 Q 290 245, 560 256 T 985 204" stroke="url(#sb-ribbon-primary)" stroke-width="1.15"/>
    </g>`
    : `    <g id="sb-wind-ribbons" fill="none" stroke-linecap="round">
      <path class="sb-wind-1" d="M ${fmt(boxW * 0.04)} ${fmt(boxH * 0.72)} Q ${fmt(boxW * 0.28)} ${fmt(boxH * 0.62)}, ${fmt(boxW * 0.54)} ${fmt(boxH * 0.66)} T ${fmt(boxW * 0.96)} ${fmt(boxH * 0.50)}" stroke="url(#sb-ribbon-primary)" stroke-width="1.8"/>
      <path class="sb-wind-2" d="M ${fmt(boxW * 0.08)} ${fmt(boxH * 0.54)} Q ${fmt(boxW * 0.35)} ${fmt(boxH * 0.46)}, ${fmt(boxW * 0.62)} ${fmt(boxH * 0.50)} T ${fmt(boxW * 0.94)} ${fmt(boxH * 0.36)}" stroke="url(#sb-ribbon-secondary)" stroke-width="1.45"/>
      <path class="sb-wind-3" d="M ${fmt(boxW * 0.02)} ${fmt(boxH * 0.84)} Q ${fmt(boxW * 0.32)} ${fmt(boxH * 0.76)}, ${fmt(boxW * 0.58)} ${fmt(boxH * 0.79)} T ${fmt(boxW * 0.98)} ${fmt(boxH * 0.66)}" stroke="url(#sb-ribbon-primary)" stroke-width="1.25"/>
    </g>`;

  const renderLeaf = (
    x: number,
    y: number,
    scale: number,
    cls: string,
    dSec: number,
    delay: number,
    alt: boolean,
  ): string => {
    const fill = alt ? leafFillB : leafFillA;
    return `      <g transform="translate(${fmt(x)} ${fmt(y)}) scale(${fmt(scale)})">
        <g class="${cls}" style="animation-duration:${dur(dSec, sMult)};animation-delay:${fmt(-delay)}s">
          <path d="M-9 1.5 C-5 -4.5, 3 -5, 10 -1 C5 4.5, -3 5, -9 1.5 Z" fill="${fill}" fill-opacity="0.62"/>
          <path d="M-8 1.2 Q1 -0.6 9 -0.9" stroke="${leafVein}" stroke-width="0.75" fill="none" stroke-opacity="0.80" stroke-linecap="round"/>
          <path d="M-9 1.5 L-11.5 2.6" stroke="${fill}" stroke-width="0.8" stroke-opacity="0.58" stroke-linecap="round"/>
        </g>
      </g>`;
  };

  const renderSeed = (
    x: number,
    y: number,
    scale: number,
    cls: string,
    dSec: number,
    delay: number,
  ): string => `      <g transform="translate(${fmt(x)} ${fmt(y)}) scale(${fmt(scale)})">
        <g class="${cls}" style="animation-duration:${dur(dSec, sMult)};animation-delay:${fmt(-delay)}s">
          <path d="M0 7 L0 -2" stroke="${seedStem}" stroke-width="0.65" stroke-opacity="0.55" stroke-linecap="round"/>
          <ellipse cx="0" cy="8.2" rx="1.05" ry="2.0" fill="${seedHead}" fill-opacity="0.62"/>
          <path d="M0 -2 L-6 -6.5 M0 -2 L-3.8 -8.2 M0 -2 L-1.2 -9 M0 -2 L1.4 -9 M0 -2 L4 -8.2 M0 -2 L6.2 -6.5" stroke="${seedStem}" stroke-width="0.62" stroke-opacity="0.62" stroke-linecap="round"/>
          <path d="M-5.5 -6.2 Q0 -9.8 5.5 -6.2" stroke="${ribbonHighlight}" stroke-width="0.9" fill="none" stroke-opacity="0.78" stroke-linecap="round"/>
        </g>
      </g>`;

  const glideClasses = ['sb-glide-1', 'sb-glide-2', 'sb-glide-3'];
  const baseCount = isCol ? 9 : surface === 'chat' ? 11 : 15;
  const count = Math.max(5, Math.round(baseCount * countFactor));
  const items: string[] = [];

  for (let i = 0; i < count; i++) {
    const x = Math.min(
      boxW - 40,
      Math.max(40, ((i + 0.5) / count) * boxW + (rand() - 0.5) * 70),
    );
    const y = isCol
      ? 110 + rand() * 190
      : boxH * (surface === 'chat' ? 0.45 + rand() * 0.45 : 0.22 + rand() * 0.68);
    const scale = 0.82 + rand() * 0.34;
    const cls = glideClasses[i % glideClasses.length];
    const dSec = 15.6 + rand() * 5.8;
    const delay = rand() * 15;

    if (i % 2 === 0) {
      items.push(renderLeaf(x, y, scale, cls, dSec, delay, i % 4 === 0));
    } else {
      items.push(renderSeed(x, y, scale, cls, dSec, delay));
    }
  }

  let upperLeft: string | undefined;
  let upperRight: string | undefined;
  if (isCol) {
    upperLeft = `    <g id="sb-upper-left">
${renderSeed(42, 235, 0.85, 'sb-glide-2', 20.5, 4.8)}
    </g>`;
    upperRight = `    <g id="sb-upper-right">
${renderLeaf(58, 190, 0.78, 'sb-glide-1', 19.4, 8.3, true)}
${renderSeed(48, 460, 0.82, 'sb-glide-3', 21.6, 14.2)}
    </g>`;
  }

  return {
    defs,
    css,
    ambient,
    mainBody: `${ribbons}\n    <g id="sb-leaves-and-seeds">\n${items.join('\n')}\n    </g>`,
    upperLeft,
    upperRight,
  };
}

function buildSnowfall(
  surface: SurfaceKey,
  mode: ThemeMode,
  effect: EffectConfig,
  w: number,
  h: number,
): EffectMarkup {
  const sMult = speedMultiplier(effect.speed);
  const { countFactor, opacityFactor } = intensityScale(effect.intensity);
  const colors = deriveAccentPair(
    effect.accentColor,
    mode === 'dark' ? '#E0F2FE' : '#7DD3FC',
    mode === 'dark' ? '#BAE6FD' : '#93C5FD',
    24,
    mode,
  );
  const rand = mulberry32(319043);
  const isCol = surface === 'chatColumn';
  const boxW = isCol ? 1000 : w;
  const boxH = isCol ? 380 : h;

  const flakeStroke = mode === 'dark' ? '#F0F9FF' : '#6495B8';
  const flakeCore = mode === 'dark' ? '#FFFFFF' : '#E0F2FE';

  const defs = `
    <linearGradient id="sn-frost-wash" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="${colors.primary}" stop-opacity="0.0"/>
      <stop offset="65%" stop-color="${colors.primary}" stop-opacity="${clampOpacity((mode === 'dark' ? 0.04 : 0.05) * opacityFactor)}"/>
      <stop offset="100%" stop-color="${colors.secondary}" stop-opacity="${clampOpacity((mode === 'dark' ? 0.09 : 0.08) * opacityFactor)}"/>
    </linearGradient>
    <radialGradient id="sn-orb" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="${flakeCore}" stop-opacity="0.94"/>
      <stop offset="45%" stop-color="${colors.primary}" stop-opacity="0.58"/>
      <stop offset="100%" stop-color="${colors.primary}" stop-opacity="0.0"/>
    </radialGradient>`;

  const fallDist = isCol ? 260 : Math.round(boxH * 0.42);
  const css = `
    .sn-fall-1 { animation: sn-drift-1 ${dur(14, sMult)} linear infinite; }
    .sn-fall-2 { animation: sn-drift-2 ${dur(18, sMult)} linear infinite; }
    .sn-fall-3 { animation: sn-drift-3 ${dur(22, sMult)} linear infinite; }

    @keyframes sn-drift-1 {
      0% { transform: translate(0px, -40px) rotate(0deg); opacity: 0.0; }
      14% { opacity: ${clampOpacity(0.84 * opacityFactor)}; }
      50% { transform: translate(22px, ${Math.round(fallDist * 0.45)}px) rotate(90deg); opacity: ${clampOpacity(0.76 * opacityFactor)}; }
      86% { opacity: 0.48; }
      100% { transform: translate(-12px, ${fallDist}px) rotate(180deg); opacity: 0.0; }
    }
    @keyframes sn-drift-2 {
      0% { transform: translate(0px, -34px) rotate(0deg); opacity: 0.0; }
      16% { opacity: ${clampOpacity(0.72 * opacityFactor)}; }
      52% { transform: translate(-24px, ${Math.round(fallDist * 0.48)}px) rotate(-75deg); opacity: ${clampOpacity(0.68 * opacityFactor)}; }
      88% { opacity: 0.42; }
      100% { transform: translate(14px, ${Math.round(fallDist * 0.92)}px) rotate(-150deg); opacity: 0.0; }
    }
    @keyframes sn-drift-3 {
      0% { transform: translate(0px, -24px); opacity: 0.0; }
      18% { opacity: ${clampOpacity(0.56 * opacityFactor)}; }
      55% { transform: translate(14px, ${Math.round(fallDist * 0.42)}px); opacity: ${clampOpacity(0.50 * opacityFactor)}; }
      88% { opacity: 0.30; }
      100% { transform: translate(-10px, ${Math.round(fallDist * 0.82)}px); opacity: 0.0; }
    }
    @media (prefers-reduced-motion: reduce) {
      .sn-fall-1, .sn-fall-2, .sn-fall-3 {
        animation: none !important;
        opacity: 0.55;
      }
    }`;

  const ambient = isCol
    ? `<rect x="0" y="720" width="1000" height="280" fill="url(#sn-frost-wash)"/>`
    : `<rect x="0" y="${fmt(h * 0.68)}" width="${w}" height="${fmt(h * 0.32)}" fill="url(#sn-frost-wash)"/>`;

  const renderCrystal = (
    x: number,
    y: number,
    scale: number,
    cls: string,
    dSec: number,
    delay: number,
  ): string => `      <g transform="translate(${fmt(x)} ${fmt(y)}) scale(${fmt(scale)})">
        <g class="${cls}" style="animation-duration:${dur(dSec, sMult)};animation-delay:${fmt(-delay)}s">
          <path d="M0 -6.5 L0 6.5 M-5.6 -3.25 L5.6 3.25 M-5.6 3.25 L5.6 -3.25" stroke="${flakeStroke}" stroke-width="0.95" stroke-opacity="0.78" stroke-linecap="round"/>
          <circle r="1.4" fill="${flakeCore}" fill-opacity="0.92"/>
        </g>
      </g>`;

  const renderOrb = (
    x: number,
    y: number,
    r: number,
    cls: string,
    dSec: number,
    delay: number,
  ): string => `      <g transform="translate(${fmt(x)} ${fmt(y)})">
        <g class="${cls}" style="animation-duration:${dur(dSec, sMult)};animation-delay:${fmt(-delay)}s">
          <circle r="${fmt(r)}" fill="url(#sn-orb)"/>
        </g>
      </g>`;

  const baseCount = isCol ? 18 : surface === 'chat' ? 20 : 28;
  const count = Math.max(8, Math.round(baseCount * countFactor));
  const items: string[] = [];

  for (let i = 0; i < count; i++) {
    const x = Math.min(
      boxW - 24,
      Math.max(24, ((i + 0.5) / count) * boxW + (rand() - 0.5) * 52),
    );
    const y = isCol
      ? 30 + rand() * 140
      : boxH * (0.04 + rand() * 0.58);
    const delay = rand() * 18;
    const layer = i % 3;

    if (layer === 0) {
      items.push(renderCrystal(x, y, 0.72 + rand() * 0.45, 'sn-fall-1', 13 + rand() * 4, delay));
    } else if (layer === 1) {
      items.push(renderOrb(x, y, 4.2 + rand() * 3.0, 'sn-fall-2', 16.5 + rand() * 5, delay));
    } else {
      items.push(renderOrb(x, y, 2.2 + rand() * 1.8, 'sn-fall-3', 20 + rand() * 6, delay));
    }
  }

  let upperLeft: string | undefined;
  let upperRight: string | undefined;
  if (isCol) {
    upperLeft = `    <g id="sn-upper-left">
${renderCrystal(38, 120, 0.76, 'sn-fall-2', 18.5, 3.2)}
${renderOrb(54, 340, 3.6, 'sn-fall-3', 22.0, 9.4)}
    </g>`;
    upperRight = `    <g id="sn-upper-right">
${renderCrystal(60, 150, 0.72, 'sn-fall-2', 19.2, 7.1)}
${renderOrb(44, 380, 3.4, 'sn-fall-3', 21.4, 12.8)}
    </g>`;
  }

  return {
    defs,
    css,
    ambient,
    mainBody: `    <g id="sn-flakes">\n${items.join('\n')}\n    </g>`,
    upperLeft,
    upperRight,
  };
}

function buildStarlight(
  surface: SurfaceKey,
  mode: ThemeMode,
  effect: EffectConfig,
  w: number,
  h: number,
): EffectMarkup {
  const sMult = speedMultiplier(effect.speed);
  const { countFactor, opacityFactor } = intensityScale(effect.intensity);
  const colors = deriveAccentPair(
    effect.accentColor,
    mode === 'dark' ? '#A5B4FC' : '#3B82F6',
    mode === 'dark' ? '#67E8F9' : '#8B5CF6',
    -55,
    mode,
  );
  const rand = mulberry32(429167);
  const isCol = surface === 'chatColumn';
  const boxW = isCol ? 1000 : w;
  const boxH = isCol ? 380 : h;

  const starBright = mode === 'dark' ? '#F8FAFC' : '#1E40AF';

  const defs = `
    <radialGradient id="st-nebula-1" cx="38%" cy="94%" r="52%">
      <stop offset="0%" stop-color="${colors.primary}" stop-opacity="${clampOpacity((mode === 'dark' ? 0.14 : 0.08) * opacityFactor)}"/>
      <stop offset="50%" stop-color="${colors.primary}" stop-opacity="${clampOpacity(0.04 * opacityFactor)}"/>
      <stop offset="100%" stop-color="${colors.baseDark}" stop-opacity="0.0"/>
    </radialGradient>
    <radialGradient id="st-nebula-2" cx="68%" cy="96%" r="46%">
      <stop offset="0%" stop-color="${colors.secondary}" stop-opacity="${clampOpacity((mode === 'dark' ? 0.11 : 0.06) * opacityFactor)}"/>
      <stop offset="55%" stop-color="${colors.secondary}" stop-opacity="0.025"/>
      <stop offset="100%" stop-color="${colors.baseDark}" stop-opacity="0.0"/>
    </radialGradient>
    <radialGradient id="st-halo-1" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="${colors.primaryCore}" stop-opacity="0.95"/>
      <stop offset="40%" stop-color="${colors.primary}" stop-opacity="0.48"/>
      <stop offset="100%" stop-color="${colors.primary}" stop-opacity="0.0"/>
    </radialGradient>
    <radialGradient id="st-halo-2" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="${colors.secondaryCore}" stop-opacity="0.92"/>
      <stop offset="40%" stop-color="${colors.secondary}" stop-opacity="0.45"/>
      <stop offset="100%" stop-color="${colors.secondary}" stop-opacity="0.0"/>
    </radialGradient>
    <linearGradient id="st-meteor" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="${colors.secondary}" stop-opacity="0.0"/>
      <stop offset="70%" stop-color="${colors.primary}" stop-opacity="0.55"/>
      <stop offset="100%" stop-color="${starBright}" stop-opacity="0.95"/>
    </linearGradient>`;

  const css = `
    .st-nebula { animation: st-nebula-pulse ${dur(14, sMult)} ease-in-out infinite; }
    .st-twinkle-1 { animation: st-twinkle-a ${dur(4.8, sMult)} ease-in-out infinite; }
    .st-twinkle-2 { animation: st-twinkle-b ${dur(6.2, sMult)} ease-in-out infinite; }
    .st-twinkle-3 { animation: st-twinkle-c ${dur(7.4, sMult)} ease-in-out infinite; }
    .st-shoot { animation: st-meteor-glide ${dur(13.5, sMult)} ease-in-out infinite; }

    @keyframes st-nebula-pulse {
      0%, 100% { opacity: 0.72; }
      50% { opacity: 1.0; }
    }
    @keyframes st-twinkle-a {
      0%, 100% { opacity: 0.20; transform: scale(0.76); }
      45% { opacity: ${clampOpacity(0.95 * opacityFactor)}; transform: scale(1.08); }
      72% { opacity: 0.44; transform: scale(0.90); }
    }
    @keyframes st-twinkle-b {
      0%, 100% { opacity: 0.14; transform: scale(0.72); }
      52% { opacity: ${clampOpacity(0.84 * opacityFactor)}; transform: scale(1.04); }
      78% { opacity: 0.34; transform: scale(0.86); }
    }
    @keyframes st-twinkle-c {
      0%, 100% { opacity: 0.12; }
      50% { opacity: ${clampOpacity(0.66 * opacityFactor)}; }
    }
    @keyframes st-meteor-glide {
      0%, 74% { transform: translate(-45px, -18px); opacity: 0.0; }
      80% { opacity: ${clampOpacity(0.82 * opacityFactor)}; }
      92% { transform: translate(115px, 46px); opacity: 0.0; }
      100% { transform: translate(115px, 46px); opacity: 0.0; }
    }
    @media (prefers-reduced-motion: reduce) {
      .st-nebula, .st-twinkle-1, .st-twinkle-2, .st-twinkle-3, .st-shoot {
        animation: none !important;
      }
      .st-nebula { opacity: 0.85; }
      .st-twinkle-1 { opacity: 0.75; }
      .st-twinkle-2 { opacity: 0.62; }
      .st-twinkle-3 { opacity: 0.48; }
      .st-shoot { opacity: 0.0; }
    }`;

  const ambient = isCol
    ? `<g class="st-nebula">
    <rect x="0" y="640" width="1000" height="360" fill="url(#st-nebula-1)"/>
    <rect x="0" y="700" width="1000" height="300" fill="url(#st-nebula-2)"/>
  </g>`
    : `<g class="st-nebula">
    <rect x="0" y="${fmt(h * 0.56)}" width="${w}" height="${fmt(h * 0.44)}" fill="url(#st-nebula-1)"/>
    <rect x="0" y="${fmt(h * 0.66)}" width="${w}" height="${fmt(h * 0.34)}" fill="url(#st-nebula-2)"/>
  </g>`;

  const renderFourPointStar = (
    x: number,
    y: number,
    size: number,
    isSecondary: boolean,
    cls: string,
    dSec: number,
    delay: number,
  ): string => {
    const halo = isSecondary ? 'st-halo-2' : 'st-halo-1';
    const fill = isSecondary ? colors.secondaryCore : starBright;
    return `      <g transform="translate(${fmt(x)} ${fmt(y)})">
        <g class="${cls}" style="animation-duration:${dur(dSec, sMult)};animation-delay:${fmt(-delay)}s">
          <circle r="${fmt(size * 1.65)}" fill="url(#${halo})"/>
          <path d="M0 ${fmt(-size)} Q${fmt(size * 0.16)} ${fmt(-size * 0.16)} ${fmt(size)} 0 Q${fmt(size * 0.16)} ${fmt(size * 0.16)} 0 ${fmt(size)} Q${fmt(-size * 0.16)} ${fmt(size * 0.16)} ${fmt(-size)} 0 Q${fmt(-size * 0.16)} ${fmt(-size * 0.16)} 0 ${fmt(-size)} Z" fill="${fill}" fill-opacity="0.94"/>
        </g>
      </g>`;
  };

  const renderStarDot = (
    x: number,
    y: number,
    r: number,
    isSecondary: boolean,
    dSec: number,
    delay: number,
  ): string => {
    const halo = isSecondary ? 'st-halo-2' : 'st-halo-1';
    return `      <g transform="translate(${fmt(x)} ${fmt(y)})">
        <g class="st-twinkle-3" style="animation-duration:${dur(dSec, sMult)};animation-delay:${fmt(-delay)}s">
          <circle r="${fmt(r * 2.4)}" fill="url(#${halo})"/>
          <circle r="${fmt(r)}" fill="${starBright}" fill-opacity="0.88"/>
        </g>
      </g>`;
  };

  const baseCount = isCol ? 16 : surface === 'chat' ? 18 : 26;
  const count = Math.max(8, Math.round(baseCount * countFactor));
  const items: string[] = [];

  for (let i = 0; i < count; i++) {
    const x = Math.min(
      boxW - 26,
      Math.max(26, ((i + 0.5) / count) * boxW + (rand() - 0.5) * 58),
    );
    const y = isCol
      ? 68 + rand() * 260
      : boxH * (surface === 'chat' ? 0.10 + rand() * 0.80 : 0.08 + rand() * 0.78);
    const isSecondary = i % 3 === 1;
    const delay = rand() * 7;

    if (i % 2 === 0) {
      const size = 4.2 + rand() * 4.4;
      const cls = i % 4 === 0 ? 'st-twinkle-1' : 'st-twinkle-2';
      items.push(renderFourPointStar(x, y, size, isSecondary, cls, 4.4 + rand() * 3.0, delay));
    } else {
      items.push(renderStarDot(x, y, 1.1 + rand() * 1.1, isSecondary, 5.8 + rand() * 3.2, delay));
    }
  }

  // Subtle shooting star streak for medium/high intensity
  let meteors = '';
  if (effect.intensity !== 'low') {
    const mx = Math.round(boxW * 0.24);
    const my = Math.round(boxH * (isCol ? 0.34 : 0.22));
    meteors = `    <g id="st-meteors">
      <g transform="translate(${mx} ${my})">
        <g class="st-shoot" style="animation-duration:${dur(13.5, sMult)};animation-delay:-4.2s">
          <line x1="0" y1="0" x2="64" y2="26" stroke="url(#st-meteor)" stroke-width="1.4" stroke-linecap="round"/>
          <circle cx="64" cy="26" r="1.6" fill="${starBright}"/>
        </g>
      </g>
    </g>`;
  }

  let upperLeft: string | undefined;
  let upperRight: string | undefined;
  if (isCol) {
    upperLeft = `    <g id="st-upper-left">
${renderFourPointStar(36, 170, 5.2, false, 'st-twinkle-2', 6.4, 1.8)}
${renderStarDot(52, 410, 1.3, true, 7.2, 4.3)}
    </g>`;
    upperRight = `    <g id="st-upper-right">
${renderFourPointStar(62, 225, 5.0, true, 'st-twinkle-1', 5.8, 3.1)}
${renderStarDot(46, 465, 1.2, false, 6.8, 5.6)}
    </g>`;
  }

  return {
    defs,
    css,
    ambient,
    mainBody: `${meteors ? `${meteors}\n` : ''}    <g id="st-stars">\n${items.join('\n')}\n    </g>`,
    upperLeft,
    upperRight,
  };
}

function buildSakura(
  surface: SurfaceKey,
  mode: ThemeMode,
  effect: EffectConfig,
  w: number,
  h: number,
): EffectMarkup {
  const sMult = speedMultiplier(effect.speed);
  const { countFactor, opacityFactor } = intensityScale(effect.intensity);
  const colors = deriveAccentPair(
    effect.accentColor,
    mode === 'dark' ? '#F9A8D4' : '#F472B6',
    mode === 'dark' ? '#FBCFE8' : '#FDA4AF',
    -18,
    mode,
  );
  const rand = mulberry32(538219);
  const isCol = surface === 'chatColumn';
  const boxW = isCol ? 1000 : w;
  const boxH = isCol ? 380 : h;

  const defs = `
    <linearGradient id="sk-blush-tint" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="${colors.primary}" stop-opacity="0.0"/>
      <stop offset="55%" stop-color="${colors.primary}" stop-opacity="${clampOpacity(0.035 * opacityFactor)}"/>
      <stop offset="100%" stop-color="${colors.primary}" stop-opacity="${clampOpacity(0.085 * opacityFactor)}"/>
    </linearGradient>
    <linearGradient id="sk-petal-a" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${colors.primaryCore}" stop-opacity="0.92"/>
      <stop offset="55%" stop-color="${colors.primary}" stop-opacity="0.82"/>
      <stop offset="100%" stop-color="${colors.secondary}" stop-opacity="0.72"/>
    </linearGradient>
    <linearGradient id="sk-petal-b" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${colors.secondaryCore}" stop-opacity="0.92"/>
      <stop offset="60%" stop-color="${colors.secondary}" stop-opacity="0.78"/>
      <stop offset="100%" stop-color="${colors.primary}" stop-opacity="0.68"/>
    </linearGradient>`;

  const css = `
    .sk-drift-1 { animation: sk-petal-1 ${dur(14.5, sMult)} ease-in-out infinite; }
    .sk-drift-2 { animation: sk-petal-2 ${dur(17.2, sMult)} ease-in-out infinite; }
    .sk-drift-3 { animation: sk-petal-3 ${dur(16.0, sMult)} ease-in-out infinite; }

    @keyframes sk-petal-1 {
      0% { transform: translate(-26px, -24px) rotate(-25deg) scaleY(1); opacity: 0.0; }
      15% { opacity: ${clampOpacity(0.84 * opacityFactor)}; }
      45% { transform: translate(18px, 34px) rotate(42deg) scaleY(0.72); opacity: ${clampOpacity(0.88 * opacityFactor)}; }
      75% { transform: translate(42px, 86px) rotate(118deg) scaleY(0.95); opacity: 0.62; }
      100% { transform: translate(68px, 134px) rotate(175deg) scaleY(0.78); opacity: 0.0; }
    }
    @keyframes sk-petal-2 {
      0% { transform: translate(-18px, -20px) rotate(18deg) scaleY(0.95); opacity: 0.0; }
      18% { opacity: ${clampOpacity(0.80 * opacityFactor)}; }
      50% { transform: translate(-24px, 44px) rotate(-56deg) scaleY(0.68); opacity: ${clampOpacity(0.86 * opacityFactor)}; }
      82% { transform: translate(12px, 98px) rotate(-120deg) scaleY(0.92); opacity: 0.54; }
      100% { transform: translate(36px, 146px) rotate(-168deg) scaleY(0.76); opacity: 0.0; }
    }
    @keyframes sk-petal-3 {
      0% { transform: translate(-22px, -18px) rotate(-12deg) scaleY(0.88); opacity: 0.0; }
      16% { opacity: ${clampOpacity(0.78 * opacityFactor)}; }
      48% { transform: translate(28px, 38px) rotate(68deg) scaleY(0.65); opacity: ${clampOpacity(0.82 * opacityFactor)}; }
      84% { transform: translate(52px, 92px) rotate(135deg) scaleY(0.90); opacity: 0.48; }
      100% { transform: translate(76px, 138px) rotate(196deg) scaleY(0.74); opacity: 0.0; }
    }
    @media (prefers-reduced-motion: reduce) {
      .sk-drift-1, .sk-drift-2, .sk-drift-3 {
        animation: none !important;
        opacity: 0.65;
      }
    }`;

  const ambient = isCol
    ? `<rect x="0" y="740" width="1000" height="260" fill="url(#sk-blush-tint)"/>`
    : `<rect x="0" y="${fmt(h * 0.70)}" width="${w}" height="${fmt(h * 0.30)}" fill="url(#sk-blush-tint)"/>`;

  // Graceful notched cherry blossom petal silhouette
  const petalPath =
    'M0 -7 C4 -5.5, 6.2 -1.2, 4.4 3.4 C3 6.6, 1.1 7.6, 0 5.4 C-1.1 7.6, -3 6.6, -4.4 3.4 C-6.2 -1.2, -4 -5.5, 0 -7 Z';

  const renderPetal = (
    x: number,
    y: number,
    scale: number,
    alt: boolean,
    cls: string,
    dSec: number,
    delay: number,
  ): string => {
    const grad = alt ? 'sk-petal-b' : 'sk-petal-a';
    return `      <g transform="translate(${fmt(x)} ${fmt(y)}) scale(${fmt(scale)})">
        <g class="${cls}" style="animation-duration:${dur(dSec, sMult)};animation-delay:${fmt(-delay)}s">
          <path d="${petalPath}" fill="url(#${grad})"/>
          <path d="M0 -5.5 Q0.4 0 0 4.5" stroke="${colors.primaryCore}" stroke-width="0.55" fill="none" stroke-opacity="0.55" stroke-linecap="round"/>
        </g>
      </g>`;
  };

  const driftClasses = ['sk-drift-1', 'sk-drift-2', 'sk-drift-3'];
  const baseCount = isCol ? 12 : surface === 'chat' ? 14 : 20;
  const count = Math.max(6, Math.round(baseCount * countFactor));
  const items: string[] = [];

  for (let i = 0; i < count; i++) {
    const x = Math.min(
      boxW - 36,
      Math.max(36, ((i + 0.5) / count) * boxW + (rand() - 0.5) * 68),
    );
    const y = isCol
      ? 60 + rand() * 170
      : boxH * (0.08 + rand() * 0.62);
    const scale = 0.78 + rand() * 0.52;
    const cls = driftClasses[i % driftClasses.length];
    const dSec = 13.8 + rand() * 5.6;
    const delay = rand() * 16;

    items.push(renderPetal(x, y, scale, i % 2 === 1, cls, dSec, delay));
  }

  let upperLeft: string | undefined;
  let upperRight: string | undefined;
  if (isCol) {
    upperLeft = `    <g id="sk-upper-left">
${renderPetal(40, 165, 0.85, false, 'sk-drift-2', 18.2, 4.1)}
    </g>`;
    upperRight = `    <g id="sk-upper-right">
${renderPetal(58, 195, 0.80, true, 'sk-drift-1', 17.6, 8.9)}
${renderPetal(46, 420, 0.74, false, 'sk-drift-3', 19.4, 13.2)}
    </g>`;
  }

  return {
    defs,
    css,
    ambient,
    mainBody: `    <g id="sk-petals">\n${items.join('\n')}\n    </g>`,
    upperLeft,
    upperRight,
  };
}

export function composeWallpaperSvg(options: ComposeSvgOptions): string {
  const { surface, mode, effect, baseImageDataUri } = options;
  const isCol = surface === 'chatColumn';
  const w = isCol ? 1000 : Math.max(1, Math.round(options.width ?? 1600));
  const h = isCol ? 1000 : Math.max(1, Math.round(options.height ?? 900));
  const outerPreserve = isCol ? 'none' : 'xMidYMid slice';

  const baseImageTag = baseImageDataUri
    ? `  <image href="${escapeXmlAttr(baseImageDataUri)}" x="0" y="0" width="${w}" height="${h}" preserveAspectRatio="xMidYMid slice"/>\n`
    : '';

  if (effect.id === 'none') {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" preserveAspectRatio="${outerPreserve}">
  <style>
    @media (prefers-reduced-motion: reduce) {
      * { animation: none !important; }
    }
  </style>
${baseImageTag}</svg>`;
  }

  let markup: EffectMarkup;
  switch (effect.id) {
    case 'fireflies':
      markup = buildFireflies(surface, mode, effect, w, h);
      break;
    case 'summer-breeze':
      markup = buildSummerBreeze(surface, mode, effect, w, h);
      break;
    case 'snowfall':
      markup = buildSnowfall(surface, mode, effect, w, h);
      break;
    case 'starlight':
      markup = buildStarlight(surface, mode, effect, w, h);
      break;
    case 'sakura':
      markup = buildSakura(surface, mode, effect, w, h);
      break;
  }

  if (isCol) {
    const upperLeftSvg = markup.upperLeft
      ? `  <svg x="0" y="0" width="100" height="640" viewBox="0 0 100 640" preserveAspectRatio="xMinYMid meet">
${markup.upperLeft}
  </svg>\n`
      : '';
    const upperRightSvg = markup.upperRight
      ? `  <svg x="900" y="0" width="100" height="640" viewBox="0 0 100 640" preserveAspectRatio="xMaxYMid meet">
${markup.upperRight}
  </svg>\n`
      : '';

    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000" preserveAspectRatio="none">
  <defs>${markup.defs}
  </defs>
  <style>${markup.css}
  </style>
${baseImageTag}  ${markup.ambient}
  <svg x="0" y="620" width="1000" height="380" viewBox="0 0 1000 380" preserveAspectRatio="xMidYMax meet">
${markup.mainBody}
  </svg>
${upperLeftSvg}${upperRightSvg}</svg>`;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMidYMid slice">
  <defs>${markup.defs}
  </defs>
  <style>${markup.css}
  </style>
${baseImageTag}  ${markup.ambient}
${markup.mainBody}
</svg>`;
}

export function composeEffectPreviewSvg(
  options: Omit<ComposeSvgOptions, 'baseImageDataUri'>,
): string {
  return composeWallpaperSvg({
    ...options,
    baseImageDataUri: undefined,
  });
}
