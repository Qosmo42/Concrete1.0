export interface SalonHourEntry {
  dayIndex: number; // 0 = Sunday, 1 = Monday, ..., 6 = Saturday
  day: string;
  open: string | null; // "08:00" 24h SAST
  close: string | null; // "18:00" 24h SAST
  displayHours: string;
  confirmNote?: string;
}

export type GalleryCategory = 'All' | 'Nails & Toes' | 'Hair' | 'Lashes';

export interface GalleryItem {
  id: string;
  filename: string;
  src: string;
  title: string;
  caption: string;
  category: Exclude<GalleryCategory, 'All'>;
  alt: string;
  credit?: string;
  /** Natural rendered aspect ratio class after any rotation correction */
  aspectClass: string;
  /** Exact orientation correction in degrees when source lacks EXIF orientation */
  rotateDeg?: 90 | 180 | 270;
  /** Optional object-position adjustment to keep focal points intact */
  objectPosition?: string;
  /** Set true when whole composition (e.g. "Nails By" discs) should stay visible */
  fitMode?: 'cover' | 'contain';
  featuredOrder?: number;
}

export interface NailSpecialist {
  id: string;
  name: string;
  role: string;
  styleNote: string;
  galleryItemId: string;
  src: string;
  alt: string;
}

export interface ServiceItem {
  name: string;
  description: string;
}

export interface ServiceCategory {
  id: string;
  index: string;
  title: string;
  summary: string;
  highlights: string[];
  items: ServiceItem[];
  previewImage?: {
    src: string;
    alt: string;
    caption: string;
    rotateDeg?: 90 | 180 | 270;
    aspectClass: string;
  };
  galleryCategory?: GalleryCategory;
}

export const BUSINESS = {
  name: "Anisa's Hair, Nail & Beauty Salon",
  shortName: "Anisa's",
  tagline: 'Hair, Nail & Beauty Salon',
  phoneDisplay: '073 172 8925',
  phoneHref: 'tel:+27731728925',
  whatsappNumber: '27731728925',
  whatsappBase: 'https://wa.me/27731728925',
  addressLine1: 'No. 5, Cache Centre, 1 Onyx Street',
  addressLine2: 'Mayberry Park, Alberton, Gauteng 1448',
  fullAddress: 'No. 5, Cache Centre, 1 Onyx Street, Mayberry Park, Alberton, Gauteng 1448',
  serviceArea: 'Mayberry Park, Alberton & surrounding Gauteng suburbs',
  instagramHandle: '@anisas_salon',
  instagramUrl: 'https://www.instagram.com/anisas_salon/',
  websiteLabel: 'anisasbeautysalon.heyonline.co.za',
  websiteUrl: 'https://anisasbeautysalon.heyonline.co.za/',
  mapsDirectionsUrl:
    'https://www.google.com/maps/search/?api=1&query=No+5+Cache+Centre+1+Onyx+Street+Mayberry+Park+Alberton+1448',
  googleReviewsUrl:
    'https://www.google.com/maps/search/?api=1&query=Anisa%27s+Hair+and+beauty+salon+Mayberry+Park+Alberton',
  rating: 4.6,
  reviewCount: 91,
  logoSrc: '/assets/aistudio/logo_94d3bc4d.png',
  logoAlt: "Anisa's Hair, Nail & Beauty Salon logo",
  hoursIntro: 'Opens 8:00 AM Tuesday. Call or WhatsApp to confirm daily and public holiday hours.',
} as const;

export const SALON_HOURS: SalonHourEntry[] = [
  { dayIndex: 0, day: 'Sunday', open: null, close: null, displayHours: 'Closed' },
  { dayIndex: 1, day: 'Monday', open: null, close: null, displayHours: 'Closed' },
  { dayIndex: 2, day: 'Tuesday', open: '08:00', close: '18:00', displayHours: '8:00 am – 6:00 pm' },
  { dayIndex: 3, day: 'Wednesday', open: '08:00', close: '18:00', displayHours: '8:00 am – 6:00 pm' },
  { dayIndex: 4, day: 'Thursday', open: '08:00', close: '18:00', displayHours: '8:00 am – 6:00 pm' },
  {
    dayIndex: 5,
    day: 'Friday',
    open: '08:00',
    close: '18:00',
    displayHours: '8:00 am – 6:00 pm',
    confirmNote: 'Holiday hours may differ',
  },
  {
    dayIndex: 6,
    day: 'Saturday',
    open: '07:00',
    close: '17:00',
    displayHours: '7:00 am – 5:00 pm',
    confirmNote: 'Holiday hours may differ',
  },
];

export const GALLERY_ITEMS: GalleryItem[] = [
  {
    id: 'nails-5',
    filename: 'nails-5_439e5716.webp',
    src: '/assets/aistudio/nails-5_439e5716.webp',
    title: 'Floral stiletto French set',
    caption: 'Pink-and-white stiletto tips with gold glitter lines, marble accent and a 3D crystal flower.',
    category: 'Nails & Toes',
    alt: 'Long pink-and-white stiletto French nails with gold glitter swirls, marble foil accent, and a sculpted 3D crystal flower.',
    aspectClass: 'aspect-square',
    objectPosition: 'center center',
    featuredOrder: 1,
  },
  {
    id: 'nails-6',
    filename: 'nails-6_fa89e574.webp',
    src: '/assets/aistudio/nails-6_fa89e574.webp',
    title: 'Crystal-lined nude stilettos',
    caption: 'Glossy nude stiletto extensions bordered in fine silver rhinestones along the French curve.',
    category: 'Nails & Toes',
    alt: 'Glossy nude stiletto nails edged with silver crystal rhinestones along V-shaped tips.',
    aspectClass: 'aspect-square',
    objectPosition: 'center center',
    featuredOrder: 2,
  },
  {
    id: 'hair-5',
    filename: 'hair-5_50f48e1a.webp',
    src: '/assets/aistudio/hair-5_50f48e1a.webp',
    title: 'Sleek long silk finish',
    caption: 'Smooth, straight dark brown styling finished inside our Mayberry Park studio.',
    category: 'Hair',
    alt: 'Long, sleek, straight dark brown hair styled smoothly from behind inside the salon.',
    aspectClass: 'aspect-square',
    objectPosition: 'center top',
    featuredOrder: 3,
  },
  {
    id: 'nails-4',
    filename: 'nails-4_5d205b46.webp',
    src: '/assets/aistudio/nails-4_5d205b46.webp',
    title: 'Black French & champagne crystal',
    caption: 'Glossy jet-black stiletto French tips paired with sculpted black bows, gold charm and crystal edging.',
    category: 'Nails & Toes',
    alt: 'Long glossy black stiletto French nails accented with a 3D black bow, gold bow charm, and champagne rhinestones.',
    aspectClass: 'aspect-square',
    objectPosition: 'center center',
    featuredOrder: 4,
  },
  {
    id: 'lashes-1',
    filename: 'lashes_9a6aed3a.jpg',
    src: '/assets/aistudio/lashes_9a6aed3a.jpg',
    title: 'Soft wispy lash extensions',
    caption: 'Close-up of lightweight, softly fanned lash extensions tailored to open up the eye.',
    category: 'Lashes',
    alt: 'Close-up portrait of freshly applied soft, wispy black lash extensions.',
    aspectClass: 'aspect-[4/3]',
    rotateDeg: 90,
    objectPosition: 'center center',
    featuredOrder: 5,
  },
  {
    id: 'nails-by-anisa',
    filename: 'nails-by-anisa_a9285883.webp',
    src: '/assets/aistudio/nails-by-anisa_a9285883.webp',
    title: 'Clean square French with silver line',
    caption: 'Everyday short-square white French tips traced with a fine silver glitter outline.',
    category: 'Nails & Toes',
    alt: 'Short square white French tip nails with silver glitter edging held around the pink Nails By Anisa disc.',
    credit: 'Nails by Anisa',
    aspectClass: 'aspect-square',
    fitMode: 'contain',
    featuredOrder: 6,
  },
  {
    id: 'hair-6',
    filename: 'hair-6_f1e8fb2a.webp',
    src: '/assets/aistudio/hair-6_f1e8fb2a.webp',
    title: 'Sculpted high bun updo',
    caption: 'Sleek parted updo with full textured volume and soft face-framing tendrils.',
    category: 'Hair',
    alt: 'Sleek high bun updo with crisp centre parting and soft side tendrils styled in salon.',
    aspectClass: 'aspect-square',
    objectPosition: 'center 25%',
  },
  {
    id: 'nails-3',
    filename: 'nails-3_a09531e2.webp',
    src: '/assets/aistudio/nails-3_a09531e2.webp',
    title: 'Butterfly, pearl & bow stilettos',
    caption: 'Soft pink stiletto set detailed with a silver butterfly charm, pearls, bow and tiny 3D blooms.',
    category: 'Nails & Toes',
    alt: 'Long pink stiletto French nails decorated with a silver butterfly charm, ribbon bow, pearls, and pink 3D flowers.',
    aspectClass: 'aspect-square',
    objectPosition: 'center center',
  },
  {
    id: 'hair-1',
    filename: 'hair-1_0eafad20.webp',
    src: '/assets/aistudio/hair-1_0eafad20.webp',
    title: 'Burgundy soft waves',
    caption: 'Deep burgundy-brown colour finish styled into loose, glossy shoulder-length waves.',
    category: 'Hair',
    alt: 'Shoulder-length burgundy-tinted hair styled into glossy, soft waves.',
    aspectClass: 'aspect-square',
    objectPosition: 'center top',
  },
  {
    id: 'nails-by-melissa',
    filename: 'nails-by-melissa_628d9937.webp',
    src: '/assets/aistudio/nails-by-melissa_628d9937.webp',
    title: 'Coral red & metallic accent almonds',
    caption: 'Glossy coral-red almond set paired with nude nails striped in dark chrome and sparkle.',
    category: 'Nails & Toes',
    alt: 'Glossy red almond nails with nude metallic-striped accent nails held around the pink Nails By Melissa disc.',
    credit: 'Nails by Melissa',
    aspectClass: 'aspect-square',
    fitMode: 'contain',
  },
  {
    id: 'hair-2',
    filename: 'hair-2_997a7e26.webp',
    src: '/assets/aistudio/hair-2_997a7e26.webp',
    title: 'Glossy jet-black bob',
    caption: 'Sharp, healthy-looking straight bob with mirror-smooth shine.',
    category: 'Hair',
    alt: 'Back view of a glossy jet-black sleek straight bob haircut.',
    aspectClass: 'aspect-square',
    objectPosition: 'center top',
  },
  {
    id: 'nails-by-lee',
    filename: 'nails-by-lee_3d0812af.webp',
    src: '/assets/aistudio/nails-by-lee_3d0812af.webp',
    title: 'Glitter French & gold swirl set',
    caption: 'Square silver-glitter French tips traced in raised gold detail and vertical crystals.',
    category: 'Nails & Toes',
    alt: 'Square silver glitter French tip nails with gold swirls and rhinestone lines around the pink Nails By Lee disc.',
    credit: 'Nails by Lee',
    aspectClass: 'aspect-square',
    fitMode: 'contain',
  },
  {
    id: 'nails-customer-2',
    filename: 'nails-customer-2_7fe8e23e.jpg',
    src: '/assets/aistudio/nails-customer-2_7fe8e23e.jpg',
    title: 'Milky white French set',
    caption: 'Soft milky-nude base with crisp white French tips—clean and timeless.',
    category: 'Nails & Toes',
    alt: 'Client hand showing medium square milky-nude nails with crisp white French tips.',
    aspectClass: 'aspect-[4/5]',
    objectPosition: 'center center',
  },
  {
    id: 'hair-4',
    filename: 'hair-4_98cf45a6.webp',
    src: '/assets/aistudio/hair-4_98cf45a6.webp',
    title: 'Bouncy spiral curls',
    caption: 'Defined glossy curls with natural movement photographed right outside the salon door.',
    category: 'Hair',
    alt: 'Back view of long dark brown hair styled in defined, bouncy spiral curls outside Anisa’s salon.',
    aspectClass: 'aspect-square',
    objectPosition: 'center top',
  },
  {
    id: 'nails-by-erin',
    filename: 'nails-by-erin_47e14ac2.webp',
    src: '/assets/aistudio/nails-by-erin_47e14ac2.webp',
    title: 'Chrome swirl short French',
    caption: 'Short square white French tips finished with fine metallic silver cross-lines.',
    category: 'Nails & Toes',
    alt: 'Short square French tip nails with metallic silver curved lines around the cream Nails By Erin plaque.',
    credit: 'Nails by Erin',
    aspectClass: 'aspect-square',
    fitMode: 'contain',
  },
  {
    id: 'hair-3',
    filename: 'hair-3_8ca7dacb.webp',
    src: '/assets/aistudio/hair-3_8ca7dacb.webp',
    title: 'Warm chestnut straight blow-dry',
    caption: 'Sleek straightened chestnut-brown hair finished in front of the salon polish wall.',
    category: 'Hair',
    alt: 'Smooth straightened chestnut-brown hair seen from behind inside the salon.',
    aspectClass: 'aspect-square',
    objectPosition: 'center top',
  },
  {
    id: 'nails-customer-1',
    filename: 'nails-customer-1_f79ccc4e.jpg',
    src: '/assets/aistudio/nails-customer-1_f79ccc4e.jpg',
    title: 'Minimal nude micro-French',
    caption: 'Neat natural-length square nails with a slender white tip.',
    category: 'Nails & Toes',
    alt: 'Natural-length square nude nails with slender white French tips.',
    aspectClass: 'aspect-square',
    objectPosition: 'center center',
  },
];

export const NAIL_TEAM: NailSpecialist[] = [
  {
    id: 'team-anisa',
    name: 'Anisa',
    role: 'Salon Founder & Nail Specialist',
    styleNote: 'Clean French finishes, statement sets & custom nail art',
    galleryItemId: 'nails-by-anisa',
    src: '/assets/aistudio/nails-by-anisa_a9285883.webp',
    alt: 'Short square French tips with silver outline presented with the Nails By Anisa disc.',
  },
  {
    id: 'team-melissa',
    name: 'Melissa',
    role: 'Nail Technician',
    styleNote: 'Glossy colour sets, almond shaping & metallic accents',
    galleryItemId: 'nails-by-melissa',
    src: '/assets/aistudio/nails-by-melissa_628d9937.webp',
    alt: 'Coral red and metallic accent almond nails presented with the Nails By Melissa disc.',
  },
  {
    id: 'team-lee',
    name: 'Lee',
    role: 'Nail Technician',
    styleNote: 'Glitter tips, raised gold linework & crystal placement',
    galleryItemId: 'nails-by-lee',
    src: '/assets/aistudio/nails-by-lee_3d0812af.webp',
    alt: 'Silver glitter French nails with gold detail presented with the Nails By Lee disc.',
  },
  {
    id: 'team-erin',
    name: 'Erin',
    role: 'Nail Technician',
    styleNote: 'Short everyday sets & modern chrome-line French nails',
    galleryItemId: 'nails-by-erin',
    src: '/assets/aistudio/nails-by-erin_47e14ac2.webp',
    alt: 'Short square French tips with silver chrome lines presented with the Nails By Erin plaque.',
  },
];

export const SERVICE_CATEGORIES: ServiceCategory[] = [
  {
    id: 'nails-and-toes',
    index: '01',
    title: 'Nails & Toes',
    summary: 'From everyday clean French tips and buff-and-shine care to long stiletto nail art crafted by our specialist nail team.',
    highlights: ['Nail Art & Rhinestones', 'French Tips & Classic Sets', 'Buff & Shine & Footspa'],
    galleryCategory: 'Nails & Toes',
    previewImage: {
      src: '/assets/aistudio/nails-5_439e5716.webp',
      alt: 'Detailed pink-and-white stiletto French nails with 3D crystal flower and gold swirl.',
      caption: 'Custom floral stiletto French set',
      aspectClass: 'aspect-square',
    },
    items: [
      {
        name: 'Custom Nail Art & Extensions',
        description: 'Almond, square, coffin, or stiletto shapes finished with 3D charms, rhinestones, foil, or hand-painted detail.',
      },
      {
        name: 'Classic & Modern French Tips',
        description: 'Milky nude, soft pink, crisp white, micro-French, or metallic chrome-edged tips suited to daily wear.',
      },
      {
        name: 'Hands & Toes Care / Buff & Shine',
        description: 'Neat cuticle care, shaping, buff-and-shine finishes, and relaxing footspa treatments for both women and men.',
      },
    ],
  },
  {
    id: 'hair',
    index: '02',
    title: 'Hair',
    summary: 'Sleek blow-dries, sharp bobs, colour finishes, bouncy spiral curls, and event-ready updos tailored to your hair texture.',
    highlights: ['Sleek Straightening & Blow-Dries', 'Colour & Waves', 'Buns & Event Updos'],
    galleryCategory: 'Hair',
    previewImage: {
      src: '/assets/aistudio/hair-1_0eafad20.webp',
      alt: 'Glossy burgundy wavy shoulder-length hair styled at Anisa’s.',
      caption: 'Burgundy colour & soft waves',
      aspectClass: 'aspect-square',
    },
    items: [
      {
        name: 'Blow-Dry & Sleek Straightening',
        description: 'Smooth, glossy silk finishes for long hair, natural lengths, and polished bobs.',
      },
      {
        name: 'Cuts, Colour & Styling',
        description: 'From rich burgundy tones and warm chestnut gloss to soft waves and bouncy spiral curls.',
      },
      {
        name: 'Event Updos & Sleek Buns',
        description: 'Clean parting and sculpted high buns styled to stay neat through weddings, matric farewells, and nights out.',
      },
    ],
  },
  {
    id: 'lashes',
    index: '03',
    title: 'Lash Extensions',
    summary: 'Lightweight, softly fanned lash extensions applied carefully for effortless everyday definition.',
    highlights: ['Natural & Wispy Sets', 'Comfort-Focused Application', 'Low-Maintenance Definition'],
    galleryCategory: 'Lashes',
    previewImage: {
      src: '/assets/aistudio/lashes_9a6aed3a.jpg',
      alt: 'Close-up of soft, wispy lash extensions.',
      caption: 'Wispy lash extension close-up',
      rotateDeg: 90,
      aspectClass: 'aspect-[4/3]',
    },
    items: [
      {
        name: 'Lash Extensions',
        description: 'Custom-mapped lengths designed to flatter your eye shape without feeling heavy.',
      },
      {
        name: 'Fills & Maintenance Advice',
        description: 'Ask on WhatsApp about lash maintenance timing and availability before your next appointment.',
      },
    ],
  },
  {
    id: 'waxing',
    index: '04',
    title: 'Waxing',
    summary: 'Clean, discreet hair removal services for women and men, including targeted grooming options.',
    highlights: ['Full Arm & Underarm', 'Full Shin & Body Areas', 'Eyebrow Tidy'],
    items: [
      {
        name: 'Targeted Facial & Body Waxing',
        description: 'Eyebrow shaping, underarm, full arm, and full shin waxing offered in a comfortable local studio setting.',
      },
      {
        name: "Men's Grooming Waxing",
        description: 'Neat eyebrow, arm, underarm, and shin waxing regularly featured in our seasonal grooming specials.',
      },
    ],
  },
  {
    id: 'makeup',
    index: '05',
    title: 'Make-up',
    summary: 'Polished occasion make-up to pair seamlessly with your hair and nail booking at Cache Centre.',
    highlights: ['Special Occasions', 'Soft Glam Finishes', 'Pair With Hair & Nails'],
    items: [
      {
        name: 'Event & Occasion Make-up',
        description: 'Camera-ready make-up tailored to your outfit and comfort level—message us to check artist availability and dates.',
      },
    ],
  },
];

export const MENS_SPECIAL_HIGHLIGHTS = [
  'Buff and Shine',
  'Buff and Shine plus Art',
  'Buff and Shine plus Footspa',
  'Buff and Shine, Toes & Hands',
  'Footspa',
  'Full Arm Waxing',
  'Eyebrow Grooming',
  'Underarm & Full Shin Waxing',
];

export const PREFERRED_DAYS = [
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Next Available',
];

export const PREFERRED_TIMES = [
  'Morning (Opening – 11:30 am)',
  'Midday (11:30 am – 2:30 pm)',
  'Afternoon (2:30 pm – Close)',
  'Flexible',
];
