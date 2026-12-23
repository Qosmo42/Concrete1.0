export const IMAGEKIT_BASE = 'https://ik.imagekit.io/YOUR_IMAGEKIT_ID';

/**
 * Helper to append ImageKit transformation parameters.
 * @param {string} url - Full ImageKit URL
 * @param {{ w?: number, h?: number, q?: number }} opts - Width, height, quality
 * @returns {string}
 */
export function ikUrl(url, { w, h, q } = {}) {
  if (!url) return '';
  const params = [];
  if (w) params.push(`w-${w}`);
  if (h) params.push(`h-${h}`);
  if (q) params.push(`q-${q}`);
  if (params.length === 0) return url;
  const separator = url.includes('?') ? '&' : '?';
  return `${url}${separator}tr=${params.join(',')}`;
}

export const IMAGES = {
  logo: `${IMAGEKIT_BASE}/placeholder/logo-mark.png`,
  heroBg: `${IMAGEKIT_BASE}/placeholder/hero-auditorium.jpg`,
  aboutMain: `${IMAGEKIT_BASE}/placeholder/about-campus-symposium.jpg`,

  events: {
    hackathon: `${IMAGEKIT_BASE}/placeholder/event-hackathon.jpg`,
    caseStudy: `${IMAGEKIT_BASE}/placeholder/event-case-study.jpg`,
    aiWorkshop: `${IMAGEKIT_BASE}/placeholder/event-ai-workshop.jpg`,
    productPitch: `${IMAGEKIT_BASE}/placeholder/event-product-pitch.jpg`,
    quantChallenge: `${IMAGEKIT_BASE}/placeholder/event-quant-challenge.jpg`,
    culturalNight: `${IMAGEKIT_BASE}/placeholder/event-cultural-night.jpg`,
  },

  speakers: {
    speaker1: `${IMAGEKIT_BASE}/placeholder/speaker-ananya-sharma.jpg`,
    speaker2: `${IMAGEKIT_BASE}/placeholder/speaker-rohan-mehta.jpg`,
    speaker3: `${IMAGEKIT_BASE}/placeholder/speaker-priya-nair.jpg`,
    speaker4: `${IMAGEKIT_BASE}/placeholder/speaker-vikram-kapoor.jpg`,
  },

  sponsors: {
    title1: `${IMAGEKIT_BASE}/placeholder/sponsor-title-apex.png`,
    gold1: `${IMAGEKIT_BASE}/placeholder/sponsor-gold-vertex.png`,
    gold2: `${IMAGEKIT_BASE}/placeholder/sponsor-gold-novatech.png`,
    silver1: `${IMAGEKIT_BASE}/placeholder/sponsor-silver-cloudscale.png`,
    silver2: `${IMAGEKIT_BASE}/placeholder/sponsor-silver-finbridge.png`,
    silver3: `${IMAGEKIT_BASE}/placeholder/sponsor-silver-datasync.png`,
    partner1: `${IMAGEKIT_BASE}/placeholder/sponsor-partner-edtech.png`,
    partner2: `${IMAGEKIT_BASE}/placeholder/sponsor-partner-devhub.png`,
  },

  gallery: [
    `${IMAGEKIT_BASE}/placeholder/gallery-keynote-stage.jpg`,
    `${IMAGEKIT_BASE}/placeholder/gallery-hackathon-floor.jpg`,
    `${IMAGEKIT_BASE}/placeholder/gallery-panel-discussion.jpg`,
    `${IMAGEKIT_BASE}/placeholder/gallery-award-ceremony.jpg`,
    `${IMAGEKIT_BASE}/placeholder/gallery-workshop-session.jpg`,
    `${IMAGEKIT_BASE}/placeholder/gallery-networking-lounge.jpg`,
  ],

  team: {
    faculty1: `${IMAGEKIT_BASE}/placeholder/team-faculty-rao.jpg`,
    core1: `${IMAGEKIT_BASE}/placeholder/team-core-arjun.jpg`,
    core2: `${IMAGEKIT_BASE}/placeholder/team-core-sneha.jpg`,
    tech1: `${IMAGEKIT_BASE}/placeholder/team-tech-kabir.jpg`,
    design1: `${IMAGEKIT_BASE}/placeholder/team-design-meera.jpg`,
    pr1: `${IMAGEKIT_BASE}/placeholder/team-pr-aditya.jpg`,
    logistics1: `${IMAGEKIT_BASE}/placeholder/team-logistics-riya.jpg`,
  },
};
