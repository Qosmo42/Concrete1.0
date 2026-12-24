import type { HerbType, SkillId } from '../types/game';

/**
 * 7 大法宝神通定制 SVG 图标
 */
export function getSkillIconSvg(skillId: SkillId): string {
  switch (skillId) {
    case 'sword_slash':
      return `<svg viewBox="0 0 36 36" width="32" height="32" fill="none" aria-hidden="true">
        <path d="M7 27C13 24 21 17 28 7" stroke="#48e5a8" stroke-width="2.4" stroke-linecap="round"/>
        <path d="M6 20C12 18 19 13 26 6C24 14 19 22 10 29" stroke="#d8ffef" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" opacity="0.85"/>
        <path d="M23 11L29 6L26 14" fill="#48e5a8" opacity="0.45"/>
        <circle cx="27" cy="8" r="2.2" fill="#f2d99b"/>
      </svg>`;

    case 'dash':
      return `<svg viewBox="0 0 36 36" width="32" height="32" fill="none" aria-hidden="true">
        <path d="M5 13H22C25 13 27 11.2 27 9C27 7 25.4 5.8 23.4 5.8C21.6 5.8 20.4 7 20.4 8.5" stroke="#7be8ff" stroke-width="2" stroke-linecap="round"/>
        <path d="M4 19H28C30.6 19 32 20.5 32 22.6C32 24.8 30.2 26.2 28 26.2C26.2 26.2 25 25 25 23.5" stroke="#c8f7ff" stroke-width="2.2" stroke-linecap="round"/>
        <path d="M9 25H19" stroke="#48e5a8" stroke-width="1.8" stroke-linecap="round" opacity="0.85"/>
      </svg>`;

    case 'flying_swords':
      return `<svg viewBox="0 0 36 36" width="32" height="32" fill="none" aria-hidden="true">
        <path d="M18 4L20.5 11V24L18 27L15.5 24V11L18 4Z" fill="rgba(72,229,168,0.28)" stroke="#48e5a8" stroke-width="1.6"/>
        <path d="M18 7V24" stroke="#f2d99b" stroke-width="1.2"/>
        <path d="M14 25H22M18 27V32" stroke="#d4b16a" stroke-width="1.6" stroke-linecap="round"/>
        <path d="M8 9L10 14L8.5 23L6.5 22L7 14L8 9Z" fill="rgba(72,229,168,0.22)" stroke="#7be8c2" stroke-width="1.2"/>
        <path d="M28 9L29 14L29.5 22L27.5 23L26 14L28 9Z" fill="rgba(72,229,168,0.22)" stroke="#7be8c2" stroke-width="1.2"/>
      </svg>`;

    case 'gold_seal':
      return `<svg viewBox="0 0 36 36" width="32" height="32" fill="none" aria-hidden="true">
        <rect x="7" y="10" width="22" height="16" rx="2.5" fill="rgba(255,203,71,0.24)" stroke="#ffd466" stroke-width="1.8"/>
        <rect x="11" y="13.5" width="14" height="9" rx="1" stroke="#fff0b8" stroke-width="1.2" opacity="0.9"/>
        <path d="M15 16H21M18 14.5V21.5M14.5 20.5H21.5" stroke="#ffd466" stroke-width="1.3" stroke-linecap="round"/>
        <path d="M10 7L18 4L26 7" stroke="#f2d99b" stroke-width="1.4" stroke-linecap="round" opacity="0.8"/>
        <path d="M8 29H28" stroke="#ffd466" stroke-width="1.6" stroke-linecap="round" opacity="0.65"/>
      </svg>`;

    case 'sword_shield':
      return `<svg viewBox="0 0 36 36" width="32" height="32" fill="none" aria-hidden="true">
        <polygon points="18,4 29,10 29,22 18,32 7,22 7,10" fill="rgba(77,224,216,0.2)" stroke="#4de0d8" stroke-width="1.8" stroke-linejoin="round"/>
        <polygon points="18,8.5 25,12.5 25,20.5 18,27 11,20.5 11,12.5" stroke="#d4fff9" stroke-width="1.1" opacity="0.85" stroke-linejoin="round"/>
        <path d="M18 11V24M14.5 16.5H21.5" stroke="#f2d99b" stroke-width="1.5" stroke-linecap="round"/>
      </svg>`;

    case 'spirit_thunder':
      return `<svg viewBox="0 0 36 36" width="32" height="32" fill="none" aria-hidden="true">
        <path d="M21 4L10 19H18L14.5 32L26.5 16H18.5L21 4Z" fill="rgba(255,233,122,0.28)" stroke="#ffe97a" stroke-width="1.8" stroke-linejoin="round"/>
        <path d="M8 11L11 13M26 24L29 26M27 9L24 11" stroke="#d59eff" stroke-width="1.4" stroke-linecap="round"/>
      </svg>`;

    case 'sword_array':
      return `<svg viewBox="0 0 36 36" width="32" height="32" fill="none" aria-hidden="true">
        <circle cx="18" cy="18" r="12.5" stroke="#ffd452" stroke-width="1.5" stroke-dasharray="4 2.5"/>
        <circle cx="18" cy="18" r="7.5" fill="rgba(255,212,82,0.16)" stroke="#48e5a8" stroke-width="1.3"/>
        <path d="M18 3V11M18 25V33M3 18H11M25 18H33" stroke="#fff0b8" stroke-width="1.6" stroke-linecap="round"/>
        <path d="M8 8L13 13M23 23L28 28M28 8L23 13M13 23L8 28" stroke="#ffd452" stroke-width="1.3" stroke-linecap="round"/>
        <circle cx="18" cy="18" r="2.5" fill="#fff2cc"/>
      </svg>`;
  }
}

/**
 * 掌天瓶（神秘小绿瓶）动态 SVG，液面由 clipPath 高度实时控制
 */
export function createGreenBottleSvg(): string {
  return `<svg viewBox="0 0 44 56" width="40" height="52" fill="none" aria-hidden="true">
    <defs>
      <clipPath id="fr-bottle-clip">
        <path d="M18 14H26L27 21C32.5 24 35.5 29.5 35.5 36C35.5 44.5 29.8 50 22 50C14.2 50 8.5 44.5 8.5 36C8.5 29.5 11.5 24 17 21L18 14Z"/>
      </clipPath>
      <linearGradient id="fr-green-liquid" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#9effd3"/>
        <stop offset="45%" stop-color="#48e5a8"/>
        <stop offset="100%" stop-color="#146b4c"/>
      </linearGradient>
    </defs>
    <!-- 瓶塞与瓶口 -->
    <rect x="17" y="4" width="10" height="5" rx="1.5" fill="#d4b16a" stroke="#f2d99b" stroke-width="1"/>
    <path d="M15.5 9.5H28.5L27 14H17L15.5 9.5Z" fill="rgba(26,56,48,0.9)" stroke="#48e5a8" stroke-width="1.2"/>
    <!-- 瓶身底色 -->
    <path d="M18 14H26L27 21C32.5 24 35.5 29.5 35.5 36C35.5 44.5 29.8 50 22 50C14.2 50 8.5 44.5 8.5 36C8.5 29.5 11.5 24 17 21L18 14Z"
      fill="rgba(10, 26, 23, 0.88)"/>
    <!-- 动态绿液层 -->
    <g clip-path="url(#fr-bottle-clip)">
      <rect class="fr-bottle-liquid-rect" x="6" y="14" width="32" height="38" fill="url(#fr-green-liquid)"/>
      <ellipse class="fr-bottle-liquid-surface" cx="22" cy="14" rx="14" ry="2.4" fill="#d9ffef" opacity="0.82"/>
    </g>
    <!-- 神秘暗纹与瓶身描边 -->
    <path d="M18 14H26L27 21C32.5 24 35.5 29.5 35.5 36C35.5 44.5 29.8 50 22 50C14.2 50 8.5 44.5 8.5 36C8.5 29.5 11.5 24 17 21L18 14Z"
      stroke="#67f0b9" stroke-width="1.5"/>
    <path d="M15 33C17.5 30 20 30 22 33C24 36 26.5 36 29 33" stroke="#f2d99b" stroke-width="1" opacity="0.65" stroke-linecap="round"/>
    <path d="M13 30C12.2 34 12.6 39 14.5 43" stroke="#ffffff" stroke-width="1.2" stroke-linecap="round" opacity="0.35"/>
  </svg>`;
}

export function getHerbIconSvg(type: HerbType): string {
  switch (type) {
    case 'nichang':
      return `<svg viewBox="0 0 18 18" width="14" height="14" fill="none" aria-hidden="true">
        <path d="M9 15V7M9 11C6 10 4 7.5 4.5 5C7 5.5 8.5 7.5 9 10M9 10C12 9.5 14 7 13.5 4.5C11 5 9.5 7 9 10" stroke="#5ff5b8" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>
        <circle cx="9" cy="4.5" r="1.5" fill="#f2d99b"/>
      </svg>`;
    case 'tianling':
      return `<svg viewBox="0 0 18 18" width="14" height="14" fill="none" aria-hidden="true">
        <circle cx="9" cy="10.5" r="4.5" fill="rgba(255,203,71,0.3)" stroke="#ffd466" stroke-width="1.4"/>
        <path d="M9 6V3.5M9 5C10.8 3.6 12.5 3.6 13.5 4.6" stroke="#5ff5b8" stroke-width="1.3" stroke-linecap="round"/>
      </svg>`;
    case 'lingzhi':
      return `<svg viewBox="0 0 18 18" width="14" height="14" fill="none" aria-hidden="true">
        <path d="M4 10C4 6.8 6.4 4.5 9 4.5C11.6 4.5 14 6.8 14 10C12 10.6 6 10.6 4 10Z" fill="rgba(218,136,255,0.28)" stroke="#dfa2ff" stroke-width="1.4"/>
        <path d="M9 10.5V15" stroke="#d4b16a" stroke-width="1.8" stroke-linecap="round"/>
      </svg>`;
  }
}

export const UI_ICONS = {
  stone: `<svg viewBox="0 0 16 16" width="13" height="13" fill="none" aria-hidden="true"><polygon points="8,1.5 13.5,6 11,14.5 5,14.5 2.5,6" fill="rgba(242,217,155,0.24)" stroke="#f2d99b" stroke-width="1.2"/></svg>`,
  flight: `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" aria-hidden="true"><path d="M4 17L19 5L15 19L11.5 14.5L4 17Z" fill="rgba(87,214,245,0.22)" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M11.5 14.5L19 5" stroke="#f2d99b" stroke-width="1.2"/></svg>`,
  meditate: `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" aria-hidden="true"><circle cx="12" cy="6.5" r="2.4" stroke="currentColor" stroke-width="1.5"/><path d="M6 17.5C7.5 14 9.5 11.5 12 11.5C14.5 11.5 16.5 14 18 17.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><path d="M4.5 19H19.5" stroke="#f2d99b" stroke-width="1.5" stroke-linecap="round"/><circle cx="12" cy="13" r="8.5" stroke="currentColor" stroke-width="1" stroke-dasharray="2.5 3" opacity="0.55"/></svg>`,
  lightning: `<svg viewBox="0 0 18 18" width="16" height="16" fill="none" aria-hidden="true"><path d="M10.5 1.5L4.5 10H9L7.5 16.5L13.5 8H9L10.5 1.5Z" fill="#ffe97a" stroke="#fff6d6" stroke-width="1" stroke-linejoin="round"/></svg>`,
  lock: `<svg viewBox="0 0 20 20" width="16" height="16" fill="none" aria-hidden="true"><rect x="4.5" y="9" width="11" height="8" rx="1.5" stroke="currentColor" stroke-width="1.5"/><path d="M7 9V6.8C7 5.1 8.3 3.8 10 3.8C11.7 3.8 13 5.1 13 6.8V9" stroke="currentColor" stroke-width="1.5"/></svg>`,
  bloom: `<svg viewBox="0 0 16 16" width="13" height="13" fill="none" aria-hidden="true"><circle cx="8" cy="8" r="3" fill="currentColor"/><path d="M8 1.5V3.5M8 12.5V14.5M1.5 8H3.5M12.5 8H14.5M3.3 3.3L4.7 4.7M11.3 11.3L12.7 12.7M12.7 3.3L11.3 4.7M4.7 11.3L3.3 12.7" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>`,
  soundOn: `<svg viewBox="0 0 16 16" width="13" height="13" fill="none" aria-hidden="true"><path d="M2.5 6H5.5L9 3V13L5.5 10H2.5V6Z" fill="currentColor"/><path d="M11 5.5C12.2 6.6 12.2 9.4 11 10.5M12.8 4C14.6 5.9 14.6 10.1 12.8 12" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>`,
  soundOff: `<svg viewBox="0 0 16 16" width="13" height="13" fill="none" aria-hidden="true"><path d="M2.5 6H5.5L9 3V13L5.5 10H2.5V6Z" fill="currentColor" opacity="0.6"/><path d="M11 6L14 10M14 6L11 10" stroke="#f0655d" stroke-width="1.4" stroke-linecap="round"/></svg>`,
  chevron: `<svg viewBox="0 0 16 16" width="13" height="13" fill="none" aria-hidden="true"><path d="M4 6L8 10L12 6" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  help: `<svg viewBox="0 0 16 16" width="13" height="13" fill="none" aria-hidden="true"><circle cx="8" cy="8" r="6.3" stroke="currentColor" stroke-width="1.3"/><path d="M6.3 6.2C6.5 5.2 7.2 4.7 8.1 4.7C9.1 4.7 9.8 5.3 9.8 6.2C9.8 7 9.2 7.4 8.5 7.8C8.1 8 8 8.3 8 9" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/><circle cx="8" cy="11.3" r="0.8" fill="currentColor"/></svg>`,
} as const;
