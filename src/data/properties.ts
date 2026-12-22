export interface HeroSlide {
  id: number;
  photo: string;
  photoPosition: string;
  titleLines: string[][];
  titleSize: string;
  titleLeft: string;
  titleTop: string;
  titleLineHeight: number;
  thumbnailIndex: number; // 0 = top (tuk-tuk), 1 = middle (floating market), 2 = bottom (Wat Arun)
  captionTitle: string;
  captionDesc: string;
  alt: string;
}

export interface RailThumbnail {
  id: number;
  slideIndex: number;
  label: string;
  image: string;
  alt: string;
}

export interface StayProperty {
  id: string;
  name: string;
  area: string;
  price: number;
  priceFormatted: string;
  rating: string;
  ratingNum: number;
  reviewCount: number;
  category: "Villa" | "Teak House" | "Condo" | "Suite" | "Residence" | "Resort";
  photo700: string;
  photo1400: string;
  about: string;
  hostName: string;
}

export const CLOUD_IMAGE_URL =
  "https://images.higgs.ai/?default=1&output=webp&url=https%3A%2F%2Fd8j0ntlcm91z4.cloudfront.net%2Fuser_38xzZboKViGWJOttwIXH07lWA1P%2Fhf_20261115_005635_6590354a-216c-40a2-9f84-93abe97dc7b1.png&w=2400&q=85";

export const HERO_SLIDES: HeroSlide[] = [
  {
    id: 0,
    photo:
      "https://images.higgs.ai/?default=1&output=webp&url=https%3A%2F%2Fd8j0ntlcm91z4.cloudfront.net%2Fuser_38xzZboKViGWJOttwIXH07lWA1P%2Fhf_20261115_005348_d02f5076-330a-4062-960b-b000a310d6e4.png&w=2400&q=85",
    photoPosition: "center 62%",
    titleLines: [["WELCOME", "TO", "BANGKOK"]],
    titleSize: "8.25vw",
    titleLeft: "2.6vw",
    titleTop: "calc(74px + 3.2vh)",
    titleLineHeight: 0.9,
    thumbnailIndex: 2,
    captionTitle: "Discover Bangkok",
    captionDesc:
      "Discover Bangkok's best places to stay and visit. Find suitable ones for you and your family",
    alt: "Bangkok skyline at sunset with the pixelated tower and the Chao Phraya river",
  },
  {
    id: 1,
    photo:
      "https://images.higgs.ai/?default=1&output=webp&url=https%3A%2F%2Fd8j0ntlcm91z4.cloudfront.net%2Fuser_38xzZboKViGWJOttwIXH07lWA1P%2Fhf_20261115_005347_2a7781a6-ffd1-48f1-bb19-051b67063047.png&w=2400&q=85",
    photoPosition: "center 55%",
    titleLines: [["FIND", "PLACE", "TO", "STAY"]],
    titleSize: "8.25vw",
    titleLeft: "2.6vw",
    titleTop: "calc(74px + 3.2vh)",
    titleLineHeight: 0.9,
    thumbnailIndex: 1,
    captionTitle: "Places to stay",
    captionDesc:
      "Riverside teak houses, sky-high suites and quiet garden villas picked for you",
    alt: "Thai teak-house living room opening onto a sunset river terrace",
  },
  {
    id: 2,
    photo:
      "https://images.higgs.ai/?default=1&output=webp&url=https%3A%2F%2Fd8j0ntlcm91z4.cloudfront.net%2Fuser_38xzZboKViGWJOttwIXH07lWA1P%2Fhf_20261115_005347_73725010-6ca6-46d8-a732-fc33275a02e0.png&w=2400&q=85",
    photoPosition: "center 40%",
    titleLines: [["EXPLORE"], ["BANGKOK"]],
    titleSize: "9.6vw",
    titleLeft: "7vw",
    titleTop: "calc(74px + 5vh)",
    titleLineHeight: 0.95,
    thumbnailIndex: 0,
    captionTitle: "Places to go",
    captionDesc: "Explore through the eyes of Bangkok's best Thai adventures",
    alt: "Low-angle porcelain-mosaic temple prang against a blue-grey sky",
  },
];

export const RAIL_THUMBNAILS: RailThumbnail[] = [
  {
    id: 0,
    slideIndex: 2,
    label: "Explore Bangkok — Tuk-tuk",
    image:
      "https://images.higgs.ai/?default=1&output=webp&url=https%3A%2F%2Fd8j0ntlcm91z4.cloudfront.net%2Fuser_38xzZboKViGWJOttwIXH07lWA1P%2Fhf_20261115_005347_2697af01-b81b-4c9e-bb4f-7200cb1aa1e8.png&w=400&q=85",
    alt: "Classic Bangkok tuk-tuk glowing at dusk",
  },
  {
    id: 1,
    slideIndex: 1,
    label: "Places to stay — Floating Market",
    image:
      "https://images.higgs.ai/?default=1&output=webp&url=https%3A%2F%2Fd8j0ntlcm91z4.cloudfront.net%2Fuser_38xzZboKViGWJOttwIXH07lWA1P%2Fhf_20261115_005347_e2768ec3-714b-47bc-b03e-4fc6794d5dd9.png&w=400&q=85",
    alt: "Bangkok floating market boats with tropical fruit",
  },
  {
    id: 2,
    slideIndex: 0,
    label: "Discover Bangkok — Wat Arun",
    image:
      "https://images.higgs.ai/?default=1&output=webp&url=https%3A%2F%2Fd8j0ntlcm91z4.cloudfront.net%2Fuser_38xzZboKViGWJOttwIXH07lWA1P%2Fhf_20261115_005347_c5667173-fd6e-4dcb-9547-6c4518e19388.png&w=400&q=85",
    alt: "Wat Arun temple with a longtail boat on the river",
  },
];

const DEFAULT_ABOUT = (name: string) =>
  `Tucked along the quiet canals of Thonburi across from the Grand Palace and Wat Arun, ${name} blends restored teak architecture with calm riverfront living. Wake to passing longtail boats, ride morning river ferries directly to Chinatown street food, and return each evening to a lantern-lit teak terrace suspended above the glowing Chao Phraya.`;

export const STAY_PROPERTIES: StayProperty[] = [
  {
    id: "riverside-teak-villa",
    name: "Riverside Teak Villa",
    area: "Khlong San, Bangkok",
    price: 1300,
    priceFormatted: "$1,300",
    rating: "4,8",
    ratingNum: 4.8,
    reviewCount: 128,
    category: "Villa",
    photo700:
      "https://images.higgs.ai/?default=1&output=webp&url=https%3A%2F%2Fd8j0ntlcm91z4.cloudfront.net%2Fuser_38xzZboKViGWJOttwIXH07lWA1P%2Fhf_20261115_005347_d7535a9a-29c3-4714-9c2a-4b8934ed1df2.png&w=700&q=85",
    photo1400:
      "https://images.higgs.ai/?default=1&output=webp&url=https%3A%2F%2Fd8j0ntlcm91z4.cloudfront.net%2Fuser_38xzZboKViGWJOttwIXH07lWA1P%2Fhf_20261115_005347_d7535a9a-29c3-4714-9c2a-4b8934ed1df2.png&w=1400&q=85",
    about: DEFAULT_ABOUT("Riverside Teak Villa"),
    hostName: "Ploy Sirikul",
  },
  {
    id: "baan-suan-teak-house",
    name: "Baan Suan Teak House",
    area: "Thonburi, Bangkok",
    price: 1200,
    priceFormatted: "$1,200",
    rating: "4,8",
    ratingNum: 4.8,
    reviewCount: 128,
    category: "Teak House",
    photo700:
      "https://images.higgs.ai/?default=1&output=webp&url=https%3A%2F%2Fd8j0ntlcm91z4.cloudfront.net%2Fuser_38xzZboKViGWJOttwIXH07lWA1P%2Fhf_20261115_005405_6867b7fa-e6ec-4c5c-a810-aea29a94cce4.png&w=700&q=85",
    photo1400:
      "https://images.higgs.ai/?default=1&output=webp&url=https%3A%2F%2Fd8j0ntlcm91z4.cloudfront.net%2Fuser_38xzZboKViGWJOttwIXH07lWA1P%2Fhf_20261115_005405_6867b7fa-e6ec-4c5c-a810-aea29a94cce4.png&w=1400&q=85",
    about: DEFAULT_ABOUT("Baan Suan Teak House"),
    hostName: "Ploy Sirikul",
  },
  {
    id: "sathorn-sky-condo",
    name: "Sathorn Sky Condo",
    area: "Sathorn, Bangkok",
    price: 170,
    priceFormatted: "$170",
    rating: "4,8",
    ratingNum: 4.8,
    reviewCount: 128,
    category: "Condo",
    photo700:
      "https://images.higgs.ai/?default=1&output=webp&url=https%3A%2F%2Fd8j0ntlcm91z4.cloudfront.net%2Fuser_38xzZboKViGWJOttwIXH07lWA1P%2Fhf_20261115_005408_78f07613-5823-4ef1-94a9-cbf8977e5c38.png&w=700&q=85",
    photo1400:
      "https://images.higgs.ai/?default=1&output=webp&url=https%3A%2F%2Fd8j0ntlcm91z4.cloudfront.net%2Fuser_38xzZboKViGWJOttwIXH07lWA1P%2Fhf_20261115_005408_78f07613-5823-4ef1-94a9-cbf8977e5c38.png&w=1400&q=85",
    about: DEFAULT_ABOUT("Sathorn Sky Condo"),
    hostName: "Ploy Sirikul",
  },
  {
    id: "velvet-night-suite",
    name: "Velvet Night Suite",
    area: "Silom, Bangkok",
    price: 120,
    priceFormatted: "$120",
    rating: "4,8",
    ratingNum: 4.8,
    reviewCount: 128,
    category: "Suite",
    photo700:
      "https://images.higgs.ai/?default=1&output=webp&url=https%3A%2F%2Fd8j0ntlcm91z4.cloudfront.net%2Fuser_38xzZboKViGWJOttwIXH07lWA1P%2Fhf_20261115_005408_816e6775-3733-4270-8e1f-bbf270fe3fff.png&w=700&q=85",
    photo1400:
      "https://images.higgs.ai/?default=1&output=webp&url=https%3A%2F%2Fd8j0ntlcm91z4.cloudfront.net%2Fuser_38xzZboKViGWJOttwIXH07lWA1P%2Fhf_20261115_005408_816e6775-3733-4270-8e1f-bbf270fe3fff.png&w=1400&q=85",
    about: DEFAULT_ABOUT("Velvet Night Suite"),
    hostName: "Ploy Sirikul",
  },
  {
    id: "lantern-deck-house",
    name: "Lantern Deck House",
    area: "Bang Rak, Bangkok",
    price: 70,
    priceFormatted: "$70",
    rating: "4,8",
    ratingNum: 4.8,
    reviewCount: 128,
    category: "Teak House",
    photo700:
      "https://images.higgs.ai/?default=1&output=webp&url=https%3A%2F%2Fd8j0ntlcm91z4.cloudfront.net%2Fuser_38xzZboKViGWJOttwIXH07lWA1P%2Fhf_20261115_005408_bf9bfa74-cb9c-4055-a632-b725670fdc9d.png&w=700&q=85",
    photo1400:
      "https://images.higgs.ai/?default=1&output=webp&url=https%3A%2F%2Fd8j0ntlcm91z4.cloudfront.net%2Fuser_38xzZboKViGWJOttwIXH07lWA1P%2Fhf_20261115_005408_bf9bfa74-cb9c-4055-a632-b725670fdc9d.png&w=1400&q=85",
    about: DEFAULT_ABOUT("Lantern Deck House"),
    hostName: "Ploy Sirikul",
  },
  {
    id: "skyline-pool-cabana",
    name: "Skyline Pool Cabana",
    area: "Sukhumvit, Bangkok",
    price: 105,
    priceFormatted: "$105",
    rating: "4,8",
    ratingNum: 4.8,
    reviewCount: 128,
    category: "Villa",
    photo700:
      "https://images.higgs.ai/?default=1&output=webp&url=https%3A%2F%2Fd8j0ntlcm91z4.cloudfront.net%2Fuser_38xzZboKViGWJOttwIXH07lWA1P%2Fhf_20261115_005413_84e12590-d5b2-4676-9600-c31c6cd0b0f4.png&w=700&q=85",
    photo1400:
      "https://images.higgs.ai/?default=1&output=webp&url=https%3A%2F%2Fd8j0ntlcm91z4.cloudfront.net%2Fuser_38xzZboKViGWJOttwIXH07lWA1P%2Fhf_20261115_005413_84e12590-d5b2-4676-9600-c31c6cd0b0f4.png&w=1400&q=85",
    about: DEFAULT_ABOUT("Skyline Pool Cabana"),
    hostName: "Ploy Sirikul",
  },
  {
    id: "grand-river-residence",
    name: "Grand River Residence",
    area: "Charoen Krung, Bangkok",
    price: 1300,
    priceFormatted: "$1,300",
    rating: "4,8",
    ratingNum: 4.8,
    reviewCount: 128,
    category: "Residence",
    photo700:
      "https://images.higgs.ai/?default=1&output=webp&url=https%3A%2F%2Fd8j0ntlcm91z4.cloudfront.net%2Fuser_38xzZboKViGWJOttwIXH07lWA1P%2Fhf_20261115_005414_da006178-018e-4ed8-b340-f6a70f18f1bc.png&w=700&q=85",
    photo1400:
      "https://images.higgs.ai/?default=1&output=webp&url=https%3A%2F%2Fd8j0ntlcm91z4.cloudfront.net%2Fuser_38xzZboKViGWJOttwIXH07lWA1P%2Fhf_20261115_005414_da006178-018e-4ed8-b340-f6a70f18f1bc.png&w=1400&q=85",
    about: DEFAULT_ABOUT("Grand River Residence"),
    hostName: "Ploy Sirikul",
  },
  {
    id: "palm-court-resort",
    name: "Palm Court Resort",
    area: "Bang Na, Bangkok",
    price: 1200,
    priceFormatted: "$1,200",
    rating: "4,8",
    ratingNum: 4.8,
    reviewCount: 128,
    category: "Resort",
    photo700:
      "https://images.higgs.ai/?default=1&output=webp&url=https%3A%2F%2Fd8j0ntlcm91z4.cloudfront.net%2Fuser_38xzZboKViGWJOttwIXH07lWA1P%2Fhf_20261115_005417_3c7632ad-341c-4e40-b370-db3c3aaf479e.png&w=700&q=85",
    photo1400:
      "https://images.higgs.ai/?default=1&output=webp&url=https%3A%2F%2Fd8j0ntlcm91z4.cloudfront.net%2Fuser_38xzZboKViGWJOttwIXH07lWA1P%2Fhf_20261115_005417_3c7632ad-341c-4e40-b370-db3c3aaf479e.png&w=1400&q=85",
    about: DEFAULT_ABOUT("Palm Court Resort"),
    hostName: "Ploy Sirikul",
  },
];

export const INTERIOR_THUMBNAILS = [
  {
    src: "https://images.higgs.ai/?default=1&output=webp&url=https%3A%2F%2Fd8j0ntlcm91z4.cloudfront.net%2Fuser_38xzZboKViGWJOttwIXH07lWA1P%2Fhf_20261115_005420_531ca3bc-da2a-48a8-9506-30b46f6725a5.png&w=500&q=85",
    alt: "Warm sunlit living lounge with sculpted teak furnishings",
  },
  {
    src: "/src/assets/images/interior_bedroom_1797753774047.jpg",
    alt: "Canopy teak bedroom overlooking the Chao Phraya river at golden hour",
  },
  {
    src: "/src/assets/images/interior_terrace_1797753774645.jpg",
    alt: "Lantern-lit riverside teak terrace at dusk",
  },
];

export const HOST_AVATAR = "/src/assets/images/avatar_host_ploy_1797753773849.jpg";

export const REVIEWER_AVATARS = [
  {
    src: "/src/assets/images/avatar_reviewer_1_1797753773857.jpg",
    alt: "Guest reviewer Kenji",
  },
  {
    src: "/src/assets/images/avatar_reviewer_2_1797753774823.jpg",
    alt: "Guest reviewer Hannah",
  },
  {
    src: "/src/assets/images/avatar_reviewer_3_1797753773291.jpg",
    alt: "Guest reviewer Priya",
  },
];

export const AMENITIES = [
  { id: "wifi", label: "Wi-Fi" },
  { id: "bar", label: "Personal Bar" },
  { id: "pier", label: "Private Pier" },
  { id: "superhost", label: "Superhost" },
  { id: "cinema", label: "Own Cinema" },
  { id: "room-service", label: "Room Service" },
] as const;

export const DESTINATIONS = [
  { name: "Bangkok", sub: "All riverfront & city stays" },
  { name: "Thonburi", sub: "Historic canal teak houses" },
  { name: "Khlong San", sub: "Iconsiam & river villas" },
  { name: "Sathorn", sub: "Sky-high suites & dining" },
  { name: "Sukhumvit", sub: "Boutique pool cabanas" },
];
