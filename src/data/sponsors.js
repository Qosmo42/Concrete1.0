import { IMAGES } from '../config/images';

export const SPONSOR_TIERS = [
  {
    tier: 'Title Sponsor',
    items: [
      { id: 'apex', name: 'Apex Cloud Systems', logo: IMAGES.sponsors.title1, url: 'https://example.com' },
    ],
  },
  {
    tier: 'Gold Sponsors',
    items: [
      { id: 'vertex', name: 'Vertex Capital', logo: IMAGES.sponsors.gold1, url: 'https://example.com' },
      { id: 'novatech', name: 'NovaTech Labs', logo: IMAGES.sponsors.gold2, url: 'https://example.com' },
    ],
  },
  {
    tier: 'Silver Sponsors',
    items: [
      { id: 'cloudscale', name: 'CloudScale', logo: IMAGES.sponsors.silver1, url: 'https://example.com' },
      { id: 'finbridge', name: 'FinBridge Global', logo: IMAGES.sponsors.silver2, url: 'https://example.com' },
      { id: 'datasync', name: 'DataSync IO', logo: IMAGES.sponsors.silver3, url: 'https://example.com' },
    ],
  },
  {
    tier: 'Ecosystem Partners',
    items: [
      { id: 'edtech', name: 'EduSphere', logo: IMAGES.sponsors.partner1, url: 'https://example.com' },
      { id: 'devhub', name: 'DevHub Community', logo: IMAGES.sponsors.partner2, url: 'https://example.com' },
    ],
  },
];
