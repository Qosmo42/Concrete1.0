/* ------------------------------------------------------------------
   All site content lives here. Swap text, images and contact details
   in this one file to make the site your own.
------------------------------------------------------------------- */

const u = (id: string, w = 1600) =>
  `https://images.unsplash.com/${id}?auto=format&fit=crop&w=${w}&q=80`;

export const studio = {
  name: "Maison Sorel",
  short: "Sorel",
  tagline: "Interiors, quietly composed.",
  email: "hello@maisonsorel.studio",
  phone: "+1 (555) 014-2290",
  address: ["14 Linden Row", "Studio 3, Ground Floor"],
  hours: "Mon – Fri, 9:00 – 18:00",
  instagram: "#",
  pinterest: "#",
};

export const nav = [
  { href: "/", label: "Home" },
  { href: "/projects", label: "Projects" },
  { href: "/services", label: "Services" },
  { href: "/studio", label: "Studio" },
  { href: "/journal", label: "Journal" },
  { href: "/contact", label: "Contact" },
];

export const images = {
  hero: u("photo-1618221195710-dd6b41faaea6", 1400),
  heroSmall: u("photo-1586023492125-27b2c045efd7", 800),
  craft: u("photo-1513694203232-719a280e022f", 1200),
  studio: u("photo-1600210492486-724fe5c67fb0", 1600),
  bespoke: u("photo-1616486338812-3dadae4b4ace", 1600),
  contact: u("photo-1493809842364-78817add7ffb", 1200),
};

export type Category = "Residential" | "Hospitality" | "Workspace";

export type Project = {
  slug: string;
  title: string;
  category: Category;
  location: string;
  year: string;
  area: string;
  cover: string;
  gallery: string[];
  summary: string;
  story: string[];
  materials: string[];
  palette: { name: string; hex: string }[];
};

export const projects: Project[] = [
  {
    slug: "the-linden-house",
    title: "The Linden House",
    category: "Residential",
    location: "Copenhagen",
    year: "2025",
    area: "320 m²",
    cover: u("photo-1618221195710-dd6b41faaea6"),
    gallery: [
      u("photo-1616486338812-3dadae4b4ace"),
      u("photo-1505693416388-ac5ce068fe85"),
      u("photo-1513694203232-719a280e022f"),
    ],
    summary:
      "A 1930s family home reworked around light, oak and a single sculptural staircase.",
    story: [
      "The brief was simple: make the house feel calmer without making it colder. We opened the ground floor into one long room that follows the sun from breakfast to dinner, and pulled every surface back to a short list of honest materials.",
      "White oak runs from the floors into built-in joinery, limewashed walls soften the afternoon light, and a travertine hearth anchors the living space. Nothing shouts; everything has a reason to be there.",
    ],
    materials: ["White oak", "Limewash", "Travertine", "Undyed linen"],
    palette: [
      { name: "Oat", hex: "#e4d6c3" },
      { name: "Oak", hex: "#b58b60" },
      { name: "Travertine", hex: "#d8c7ad" },
      { name: "Umber", hex: "#4b3629" },
    ],
  },
  {
    slug: "atelier-verre",
    title: "Atelier Verre",
    category: "Hospitality",
    location: "Lisbon",
    year: "2025",
    area: "140 m²",
    cover: u("photo-1554118811-1e0d58224f24"),
    gallery: [
      u("photo-1517248135467-4c7edcad34c4"),
      u("photo-1586023492125-27b2c045efd7"),
      u("photo-1484101403633-562f891dc89a"),
    ],
    summary:
      "A glass-roofed café and bakery where terracotta, brass and morning light do the work.",
    story: [
      "Set inside a former glassblower's workshop, Atelier Verre needed to feel warm at seven in the morning and intimate at nine at night. We kept the original iron roof and wrapped the room in hand-glazed terracotta.",
      "A long brass counter becomes the stage for the bakers, while low banquettes in rust bouclé invite guests to stay for a second coffee.",
    ],
    materials: ["Terracotta tile", "Brushed brass", "Bouclé", "Reclaimed iron"],
    palette: [
      { name: "Terracotta", hex: "#b86a4b" },
      { name: "Brass", hex: "#b99559" },
      { name: "Chalk", hex: "#efe7dc" },
      { name: "Iron", hex: "#2f2a26" },
    ],
  },
  {
    slug: "the-quiet-loft",
    title: "The Quiet Loft",
    category: "Residential",
    location: "Antwerp",
    year: "2024",
    area: "185 m²",
    cover: u("photo-1600210492486-724fe5c67fb0"),
    gallery: [
      u("photo-1502672260266-1c1ef2d93688"),
      u("photo-1522708323590-d24dbb6b0267"),
      u("photo-1567016432779-094069958ea5"),
    ],
    summary:
      "An industrial loft softened into a retreat for a composer who works from home.",
    story: [
      "Concrete columns and steel windows stayed, but everything in between was tuned for sound and softness. Wool rugs, cork panels behind the linen walls and deep upholstered seating turn an echoing shell into a room that listens.",
      "A sliding oak screen separates the studio from the living space, so work can disappear at the end of the day.",
    ],
    materials: ["Polished concrete", "Smoked oak", "Wool", "Cork"],
    palette: [
      { name: "Concrete", hex: "#bdb5aa" },
      { name: "Smoke", hex: "#6d5a4a" },
      { name: "Wool", hex: "#ece4d8" },
      { name: "Charcoal", hex: "#2b2622" },
    ],
  },
  {
    slug: "maison-ombre",
    title: "Maison Ombre",
    category: "Hospitality",
    location: "Marrakech",
    year: "2024",
    area: "12 suites",
    cover: u("photo-1631049307264-da0ec9d70304"),
    gallery: [
      u("photo-1615874959474-d609969a20ed"),
      u("photo-1595526114035-0d45ed16cfbf"),
      u("photo-1584622650111-993a426fbf0a"),
    ],
    summary:
      "Twelve boutique suites built around shade, tadelakt and the rhythm of the courtyard.",
    story: [
      "Every suite in Maison Ombre opens to the same planted courtyard, so we designed the rooms as a series of shaded pauses. Tadelakt walls glow in the heat, carved cedar screens filter the light, and bathrooms are carved from a single tone of plaster.",
      "Local makers produced almost every object in the hotel, from the hand-loomed bedspreads to the clay lamps by the bed.",
    ],
    materials: ["Tadelakt plaster", "Cedar", "Zellige", "Hand-loomed cotton"],
    palette: [
      { name: "Sandstone", hex: "#d5b08a" },
      { name: "Cedar", hex: "#8b5a3c" },
      { name: "Mint zellige", hex: "#a9b7a1" },
      { name: "Shade", hex: "#3a2b22" },
    ],
  },
  {
    slug: "north-studio",
    title: "North Studio",
    category: "Workspace",
    location: "Oslo",
    year: "2023",
    area: "410 m²",
    cover: u("photo-1497366216548-37526070297c"),
    gallery: [
      u("photo-1497366811353-6870744d04b2"),
      u("photo-1524758631624-e2822e304c36"),
      u("photo-1538688525198-9b88f6f53126"),
    ],
    summary:
      "A creative agency's headquarters that feels more like a library than an office.",
    story: [
      "North Studio wanted a place people would choose to come back to. We replaced rows of desks with a sequence of rooms: a long communal table, quiet reading nooks, a kitchen that doubles as a gallery.",
      "Pale ash, felt and generous planting keep the space soft, while acoustic ceilings let forty people work without raising their voices.",
    ],
    materials: ["Ash", "Wool felt", "Linoleum", "Living planting"],
    palette: [
      { name: "Ash", hex: "#dccbb2" },
      { name: "Moss", hex: "#7d8468" },
      { name: "Paper", hex: "#f2ece3" },
      { name: "Ink", hex: "#262320" },
    ],
  },
  {
    slug: "casa-arena",
    title: "Casa Arena",
    category: "Residential",
    location: "Mallorca",
    year: "2023",
    area: "260 m²",
    cover: u("photo-1600607687939-ce8a6c25118c"),
    gallery: [
      u("photo-1600585154340-be6161a56a0c"),
      u("photo-1484101403633-562f891dc89a"),
      u("photo-1560448204-e02f11c3d0e2"),
    ],
    summary:
      "A summer house of sand-coloured plaster, stone floors and doors that never close.",
    story: [
      "Casa Arena was designed for long lunches and bare feet. The interiors borrow their colour directly from the landscape: sand-toned plaster, local marès stone and olive wood that will silver with age.",
      "Built-in benches line every room, so the house can host twenty as easily as two.",
    ],
    materials: ["Marès stone", "Lime plaster", "Olive wood", "Rattan"],
    palette: [
      { name: "Sand", hex: "#e3cfb2" },
      { name: "Olive", hex: "#8a8462" },
      { name: "Sea salt", hex: "#f4efe6" },
      { name: "Driftwood", hex: "#7b6450" },
    ],
  },
];

export const services = [
  {
    no: "I",
    title: "Full Interior Design",
    blurb:
      "From the first sketch to the final cushion. We design, source, manage and style every part of your home.",
    includes: [
      "Concept and mood direction",
      "Space planning and lighting",
      "Bespoke joinery and furniture",
      "Procurement and installation",
    ],
  },
  {
    no: "II",
    title: "Renovation & Architecture",
    blurb:
      "Working alongside architects and builders to reshape layouts, open up light and restore what deserves to stay.",
    includes: [
      "Measured survey",
      "Layout options and drawings",
      "Material and finish schedules",
      "Site coordination",
    ],
  },
  {
    no: "III",
    title: "Styling & Curation",
    blurb:
      "For rooms that are nearly there. We edit what you own and add the pieces that make a space feel finished.",
    includes: [
      "Furniture and art curation",
      "Textiles and soft furnishings",
      "Object styling",
      "Shopping list or turnkey delivery",
    ],
  },
  {
    no: "IV",
    title: "Hospitality & Workspace",
    blurb:
      "Cafés, boutique hotels and studios designed to be remembered — and to work hard every single day.",
    includes: [
      "Brand-led spatial concept",
      "Guest and staff flow",
      "Durable, beautiful specifications",
      "Opening-day styling",
    ],
  },
];

export const process = [
  {
    step: "01",
    title: "Listen",
    text: "A slow first conversation, at your place or ours, about how you live and what you want to feel.",
  },
  {
    step: "02",
    title: "Compose",
    text: "Concept boards, plans and a material palette you can touch. Nothing moves until it feels right.",
  },
  {
    step: "03",
    title: "Craft",
    text: "We manage makers, builders and deliveries, so you see progress, not problems.",
  },
  {
    step: "04",
    title: "Reveal",
    text: "We style the final details and hand over a home that is ready to be lived in.",
  },
];

export const materials = [
  { name: "Travertine", tone: "#d9c8ae", note: "Warm, porous, timeless" },
  { name: "White oak", tone: "#c39a6b", note: "Soft grain, honest" },
  { name: "Limewash", tone: "#ebe1d2", note: "Moves with the light" },
  { name: "Undyed linen", tone: "#d6cab8", note: "Relaxed and breathable" },
  { name: "Aged brass", tone: "#a98448", note: "A quiet glint" },
  { name: "Walnut", tone: "#5a3f2d", note: "Depth and warmth" },
];

export const stats = [
  { value: "12", suffix: "+", label: "Years of practice" },
  { value: "140", suffix: "+", label: "Spaces completed" },
  { value: "9", suffix: "", label: "Countries" },
  { value: "98", suffix: "%", label: "Clients who return" },
];

export const team = [
  {
    name: "Elena Sorel",
    role: "Founder & Creative Director",
    initials: "ES",
    bio: "Trained in architecture, Elena founded the studio to design rooms that feel lived in from the first day.",
  },
  {
    name: "Julien Marchetti",
    role: "Head of Interiors",
    initials: "JM",
    bio: "Julien leads every project from concept to install and has an encyclopaedic memory for fabrics.",
  },
  {
    name: "Ama Okafor",
    role: "Furniture & Joinery Lead",
    initials: "AO",
    bio: "Ama draws every bespoke piece we make and works side by side with our network of makers.",
  },
];

export const testimonial = {
  quote:
    "They listened more than they spoke, and somehow built the house we had been describing badly for years.",
  author: "Clara & Henrik",
  project: "The Linden House",
};

export type Post = {
  slug: string;
  title: string;
  date: string;
  category: string;
  readTime: string;
  cover: string;
  excerpt: string;
  body: { heading?: string; text: string }[];
};

export const posts: Post[] = [
  {
    slug: "the-case-for-fewer-better-things",
    title: "The case for fewer, better things",
    date: "12 November 2026",
    category: "Philosophy",
    readTime: "4 min read",
    cover: u("photo-1567016432779-094069958ea5", 1400),
    excerpt:
      "Why the calmest rooms are rarely the emptiest — and how to choose objects that earn their place.",
    body: [
      {
        text: "Minimal does not mean empty. The rooms we love most are full of things, but every one of them has been chosen. The difference is editing, not absence.",
      },
      {
        heading: "Start with what you touch",
        text: "Door handles, the arm of a chair, the edge of a table. These are the objects you meet every day, so they deserve the best materials your budget allows. Spend here before you spend on anything decorative.",
      },
      {
        heading: "Let one piece lead",
        text: "A room with five statement pieces has none. Choose a single object — a sculptural lamp, an old rug, a stone table — and let everything else support it.",
      },
      {
        heading: "Wait before you fill",
        text: "Live in a space for a few weeks before buying the last pieces. The gaps will tell you what is really missing, and it is rarely what you first thought.",
      },
    ],
  },
  {
    slug: "living-with-limewash",
    title: "Living with limewash",
    date: "28 October 2026",
    category: "Materials",
    readTime: "5 min read",
    cover: u("photo-1615874959474-d609969a20ed", 1400),
    excerpt:
      "The ancient finish that makes a flat wall feel like weather. What it is, where it works, and how to care for it.",
    body: [
      {
        text: "Limewash is one of the oldest wall finishes there is, made from crushed limestone, water and natural pigment. Brushed on in loose strokes, it dries to a soft, chalky surface that shifts from hour to hour.",
      },
      {
        heading: "Where it shines",
        text: "Bedrooms, stairwells and any room with changing daylight. The movement in the finish catches low sun beautifully and makes even a small room feel layered.",
      },
      {
        heading: "Where to be careful",
        text: "Limewash is breathable and can mark in busy areas. In kitchens and hallways we often seal the lower half of the wall or pair it with timber panelling.",
      },
    ],
  },
  {
    slug: "how-light-changes-a-room",
    title: "How light changes a room",
    date: "3 October 2026",
    category: "Design notes",
    readTime: "6 min read",
    cover: u("photo-1505693416388-ac5ce068fe85", 1400),
    excerpt:
      "Three layers of light, and why the lamp on the floor matters more than the one on the ceiling.",
    body: [
      {
        text: "Most rooms are lit from a single point in the middle of the ceiling, which flattens everything beneath it. Good lighting works in layers, at different heights, and changes through the evening.",
      },
      {
        heading: "Ambient, task, accent",
        text: "Ambient light fills the room softly. Task light helps you read, cook or work. Accent light picks out the things you love — a painting, a textured wall, a shelf of books. Aim for all three in every main room.",
      },
      {
        heading: "Go low",
        text: "Light placed at or below eye level feels intimate and warm. Floor lamps, table lamps and wall lights do more for atmosphere than any ceiling fitting.",
      },
      {
        heading: "Warm it up",
        text: "Choose bulbs around 2700K for living spaces. Add dimmers wherever you can; they are the cheapest luxury in interior design.",
      },
    ],
  },
];
