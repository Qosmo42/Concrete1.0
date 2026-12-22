import type { SyntheticEvent } from 'react';

export const IMAGE_FALLBACKS: Record<string, string> = {
  '/images/hero-collar.jpg':
    'https://images.pexels.com/photos/30985153/pexels-photo-30985153/free-photo-of-elegant-portrait-of-woman-with-gold-jewelry.jpeg?auto=compress&w=1600',
  '/images/chapter-eternals.jpg':
    'https://images.pexels.com/photos/2849742/pexels-photo-2849742.jpeg?auto=compress&w=1600',
  '/images/chapter-nocturne.jpg':
    'https://images.pexels.com/photos/2735981/pexels-photo-2735981.jpeg?auto=compress&w=1600',
  '/images/chapter-sovereign.jpg':
    'https://images.pexels.com/photos/32988751/pexels-photo-32988751/free-photo-of-elegant-diamond-ring-on-blue-velvet-stand.jpeg?auto=compress&w=1600',
  '/images/piece-etoile-collier.jpg':
    'https://images.pexels.com/photos/12074236/pexels-photo-12074236.jpeg?auto=compress&w=1600',
  '/images/piece-halo-studs.jpg':
    'https://images.pexels.com/photos/5370644/pexels-photo-5370644.jpeg?auto=compress&w=1600',
  '/images/piece-lumiere-sapphire.jpg':
    'https://images.pexels.com/photos/10361481/pexels-photo-10361481.jpeg?auto=compress&w=1600',
  '/images/piece-celeste-ribbon.jpg':
    'https://images.pexels.com/photos/8306529/pexels-photo-8306529.jpeg?auto=compress&w=1600',
  '/images/piece-nocturne-set.jpg':
    'https://images.pexels.com/photos/7700270/pexels-photo-7700270.jpeg?auto=compress&w=1600',
  '/images/piece-sovereign-ruby.jpg':
    'https://images.pexels.com/photos/4974507/pexels-photo-4974507.jpeg?auto=compress&w=1600',
  '/images/atelier-craft.jpg':
    'https://images.pexels.com/photos/15955334/pexels-photo-15955334/free-photo-of-jeweller-working-on-silver-jewelry.jpeg?auto=compress&w=1600',
  '/images/manifesto-macro.jpg':
    'https://images.pexels.com/photos/6263069/pexels-photo-6263069.jpeg?auto=compress&w=1600',
};

export function handleImageFallback(
  e: SyntheticEvent<HTMLImageElement>,
  localPath: string
) {
  const img = e.currentTarget;
  const fallback = IMAGE_FALLBACKS[localPath];
  if (fallback && img.dataset.fallbackApplied !== '1') {
    img.dataset.fallbackApplied = '1';
    img.src = fallback;
  }
}

export interface Chapter {
  id: string;
  roman: string;
  title: string;
  subtitle: string;
  mood: string;
  image: string;
  quote: string;
  description: string;
  metal: string;
  gemstones: string;
  atelierHours: string;
  pieceCount: string;
}

export interface SignaturePiece {
  id: string;
  index: string;
  name: string;
  chapter: string;
  category: 'Colliers' | 'Rings' | 'Earrings';
  priceFormatted: string;
  priceValue: number;
  metal: string;
  gemstones: string;
  caratWeight: string;
  atelierHours: string;
  image: string;
  description: string;
  provenance: string;
  ring3DPreset?: {
    metal: 'champagne' | 'rose' | 'platinum' | 'rhodium';
    gem: 'diamond' | 'emerald' | 'ruby' | 'sapphire';
  };
}

export interface SavoirFaireStage {
  number: string;
  title: string;
  kicker: string;
  description: string;
  metric: string;
}

export interface PatronQuote {
  id: string;
  index: string;
  quote: string;
  patron: string;
  city: string;
  commission: string;
}

export const CHAPTERS: Chapter[] = [
  {
    id: 'eternal-vendome',
    roman: 'I',
    title: "L'Éternel Vendôme",
    subtitle: 'Architectural Halos & Veined Marble Light',
    mood: 'Architectural Quietude',
    image: '/images/chapter-eternals.jpg',
    quote: 'Light carved into symmetry, balanced between Parisian marble and rose-champagne gold.',
    description:
      'Born from the geometry of Place Vendôme’s octagonal colonnades, L’Éternel Vendôme pairs luminous pavé eternity bands with architectural rose-gold crowns that float cleanly above the finger.',
    metal: '18K Rose-Champagne Gold',
    gemstones: 'Round Brilliant & Pavé White Diamonds',
    atelierHours: '140+ Hours per Piece',
    pieceCount: '12 Numbered Editions',
  },
  {
    id: 'nocturne-epine',
    roman: 'II',
    title: 'Nocturne & Basalte',
    subtitle: 'Pear Silhouettes on Raw Volcanic Stone',
    mood: 'Celestial Chiaroscuro',
    image: '/images/chapter-nocturne.jpg',
    quote: 'Silver, shadow, and moonlight fire—crafted for the quiet hours after dusk.',
    description:
      'A nocturnal study in contrast where razor-cut pear-shaped diamonds sit framed in fine micro-pavé halos, photographed against raw volcanic basalt to celebrate pure mineral brilliance.',
    metal: 'Satin Platinum & Champagne Gold',
    gemstones: 'Pear-Cut VVS1 & Micro-Pavé Diamonds',
    atelierHours: '185+ Hours per Piece',
    pieceCount: '9 Nocturne Creations',
  },
  {
    id: 'sovereign-velvet',
    roman: 'III',
    title: 'Sovereign Velvet',
    subtitle: 'Royal Mother-of-Pearl & Crown Proportions',
    mood: 'Regal Heritage',
    image: '/images/chapter-sovereign.jpg',
    quote: 'Heirloom silhouettes uniting Parisian filigree galleries with royal sovereign proportions.',
    description:
      'Drawing from imperial treasuries, this chapter elevates carved mother-of-pearl domes beneath pierced gold fretwork and tiered diamond crown halos.',
    metal: '18K Sovereign Gold',
    gemstones: 'Brilliant Diamonds & Carved Mother-of-Pearl',
    atelierHours: '260+ Hours per Suite',
    pieceCount: '6 High-Jewellery Editions',
  },
];

export const SIGNATURE_PIECES: SignaturePiece[] = [
  {
    id: 'etoile-collier',
    index: '01',
    name: "L'Étoile Serpent Pendant & Drops",
    chapter: "L'Éternel Vendôme",
    category: 'Colliers',
    priceFormatted: '$18,400',
    priceValue: 18400,
    metal: '18K White & Champagne Gold',
    gemstones: '4.82 ct VVS1 Pavé Diamonds',
    caratWeight: '4.82 ct total',
    atelierHours: '168 Hours',
    image: '/images/piece-etoile-collier.jpg',
    description:
      'Articulated diamond-scale drops and a matching pendant suspended on an ultra-fine hand-drawn chain, set under 40x magnification for fluid movement against bare skin.',
    provenance: 'Place Vendôme Bench No. 04 · Kimberley-Certified Natural Diamonds',
    ring3DPreset: { metal: 'platinum', gem: 'diamond' },
  },
  {
    id: 'halo-studs',
    index: '02',
    name: 'Sélène Pavé Halo Studs',
    chapter: 'Nocturne & Basalte',
    category: 'Earrings',
    priceFormatted: '$11,900',
    priceValue: 11900,
    metal: 'Satin Platinum',
    gemstones: '3.10 ct D-IF Round Diamonds',
    caratWeight: '3.10 ct pair',
    atelierHours: '118 Hours',
    image: '/images/piece-halo-studs.jpg',
    description:
      'Matched round-brilliant centers encircled by sixteen hand-calibrated micro-pavé diamonds, floating in knife-edge platinum collets for uninterrupted nocturnal fire.',
    provenance: 'GIA Twin Dossiers · Hand-Forged Gallery Seats',
    ring3DPreset: { metal: 'platinum', gem: 'diamond' },
  },
  {
    id: 'lumiere-sapphire',
    index: '03',
    name: 'Lumière Midnight Sapphire Ring',
    chapter: 'Sovereign Velvet',
    category: 'Rings',
    priceFormatted: '$22,400',
    priceValue: 22400,
    metal: '18K Rose-Champagne Gold',
    gemstones: '3.40 ct Cabochon Sapphires & Baguettes',
    caratWeight: '3.40 ct total',
    atelierHours: '175 Hours',
    image: '/images/piece-lumiere-sapphire.jpg',
    description:
      'An architectural square baguette diamond center flanked by symmetrical pear-cut midnight sapphires inside swirling pavé ribbons of warm 18K rose-champagne gold.',
    provenance: 'Unheated Ceylon Sapphires · Dual Paris–Jaipur Craftsmanship',
    ring3DPreset: { metal: 'rose', gem: 'sapphire' },
  },
  {
    id: 'celeste-ribbon',
    index: '04',
    name: 'Céleste Rose-Gold Ribbon Ring',
    chapter: "L'Éternel Vendôme",
    category: 'Rings',
    priceFormatted: '$14,800',
    priceValue: 14800,
    metal: '18K Rose Vermeil Gold',
    gemstones: '2.65 ct Graduated Pavé Diamonds',
    caratWeight: '2.65 ct total',
    atelierHours: '142 Hours',
    image: '/images/piece-celeste-ribbon.jpg',
    description:
      'Sculptural fanned louvers of mirror-polished 18K rose gold crowned by an asymmetric floral cluster of marquise and round white diamonds.',
    provenance: 'RJC Certified Recycled 18K Gold · Numbered Edition of 8',
    ring3DPreset: { metal: 'rose', gem: 'diamond' },
  },
  {
    id: 'nocturne-set',
    index: '05',
    name: 'Nocturne Basalt Solitaire Suite',
    chapter: 'Nocturne & Basalte',
    category: 'Colliers',
    priceFormatted: '$16,600',
    priceValue: 16600,
    metal: 'Satin Platinum & Rhodium Finish',
    gemstones: '2.90 ct Matched Solitaire Diamonds',
    caratWeight: '2.90 ct combined',
    atelierHours: '154 Hours',
    image: '/images/piece-nocturne-set.jpg',
    description:
      'Four architectural architectural-claw prongs elevate matching solitaire diamonds across both ring and fine pendant chain—minimalism distilled to pure reflection.',
    provenance: 'Limited Archive Pairing · Laser-Inscribed Hallmarks',
    ring3DPreset: { metal: 'rhodium', gem: 'diamond' },
  },
  {
    id: 'sovereign-ruby',
    index: '06',
    name: 'Sovereign Crimson Salon Ring',
    chapter: 'Sovereign Velvet',
    category: 'Rings',
    priceFormatted: '$29,500',
    priceValue: 29500,
    metal: '18K Antique Champagne Gold',
    gemstones: '4.15 ct Cushion Pigeon-Blood Ruby',
    caratWeight: '4.15 ct center',
    atelierHours: '240 Hours',
    image: '/images/piece-sovereign-ruby.jpg',
    description:
      'An heirloom cushion-cut crimson ruby nestled inside hand-carved botanical gold filigree, glowing warmly in candlelit salon surroundings.',
    provenance: 'Single Vault Creation · Accompanied by Signed Gouache Archive',
    ring3DPreset: { metal: 'champagne', gem: 'ruby' },
  },
];

export const SAVOIR_FAIRE_STAGES: SavoirFaireStage[] = [
  {
    number: '01',
    title: 'Gouache & Architectural Proportion',
    kicker: 'THE INITIAL STROKE',
    description:
      'Every Maison Sélène creation begins not in software, but in hand-painted gouache on cotton paper—calibrating shadow, curvature, and balance at true 1:1 scale.',
    metric: '1:1 Hand-Painted Archive',
  },
  {
    number: '02',
    title: 'Sovereign Provenance & Selection',
    kicker: 'ETHICAL EARTH',
    description:
      'Our gemologists reject 98% of rough parcels reviewed each season, selecting only natural VVS1+ diamonds, unheated sapphires and rubies, and recycled 18K alloys.',
    metric: 'Top 2% Gem Parcel Acceptance',
  },
  {
    number: '03',
    title: 'Flame Soldering & Gallery Ajoure',
    kicker: '40X BENCH PRECISION',
    description:
      'Under micro-torch flame and 40x magnification, excess gold is hand-pierced away beneath each bezel so ambient light enters from below, turning reflection into living fire.',
    metric: '140–260 Atelier Hours',
  },
  {
    number: '04',
    title: 'Dual Satin & Mirror Burnishing',
    kicker: 'THE FINAL CARESS',
    description:
      'Hand-rubbed velvet hairlines contrast against mirror-polished bevels—giving each collar and solitaire a tactile warmth that feels lived-in from the very first clasp.',
    metric: '7-Stage Hand Finish',
  },
];

export const PATRON_QUOTES: PatronQuote[] = [
  {
    id: 'p1',
    index: '01 / 04',
    quote:
      'When I opened the travertine presentation box in Paris, there was no theatrical noise—only an extraordinary stillness and the way the champagne gold caught late afternoon light.',
    patron: 'Comtesse Éléonore de V.',
    city: 'Paris · 7e Arrondissement',
    commission: "L'Étoile Serpent Pendant",
  },
  {
    id: 'p2',
    index: '02 / 04',
    quote:
      'Adjusting the 3D gallery and rose-gold warmth with their master setter gave us a solitaire that feels both centuries old and unmistakably ours.',
    patron: 'Aarav & Meera S.',
    city: 'Mumbai · Malabar Hill',
    commission: 'Bespoke Oval Solitaire',
  },
  {
    id: 'p3',
    index: '03 / 04',
    quote:
      'The Nocturne suite balances raw mineral tension with razor-clean architectural lines. It commands an entire evening in near silence.',
    patron: 'Sora Takahashi',
    city: 'Tokyo · Minami-Aoyama',
    commission: 'Nocturne Basalt Suite',
  },
  {
    id: 'p4',
    index: '04 / 04',
    quote:
      'From the signed gouache sketch to the hidden gallery filigree on my sapphire ring, every detail honors quiet craftsmanship over flash.',
    patron: 'Claire Moreau-Houghton',
    city: 'Geneva · Rue du Rhône',
    commission: 'Lumière Midnight Sapphire',
  },
];
