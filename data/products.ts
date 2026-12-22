import { basePath } from "@/lib/base";

export type Category = "Daily Wear" | "Printed" | "Festive" | "Straight";

export type Product = {
  slug: string;
  name: string;
  category: Category;
  price: number;
  mrp?: number;
  color: { name: string; hex: string };
  fabric: string;
  print: string;
  sizes: string[];
  badge?: "New" | "Bestseller" | "Restocked";
  blurb: string;
  description: string;
  care: string;
  image: string;
  gallery?: string[];
};

const img = (file: string) => `${basePath}/images/products/${file}`;

export const products: Product[] = [
  {
    slug: "meera-straight-cotton-kurti",
    name: "Meera Rust Chikankari Set",
    category: "Straight",
    price: 899,
    mrp: 1299,
    color: { name: "Rust Maroon", hex: "#8A2424" },
    fabric: "Pure cotton · 120 GSM",
    print: "Hand-embroidered tonal chikankari",
    sizes: ["S", "M", "L", "XL", "XXL"],
    badge: "Bestseller",
    blurb: "A clean straight chikankari kurti set with embroidered palazzo and tasseled dupatta.",
    description:
      "Our most-loved everyday silhouette: a straight kurti in breathable pure cotton with tonal chikankari embroidery, matching wide-leg pants and a tasseled dupatta.",
    care: "Machine wash cold, gentle cycle. Do not bleach. Line dry in shade.",
    image: img("meera-front.webp"),
    gallery: [img("meera-front.webp"), img("meera-back.webp")],
  },
  {
    slug: "nandini-printed-kurti",
    name: "Nandini Royal Blue Kurti",
    category: "Printed",
    price: 799,
    mrp: 1099,
    color: { name: "Royal Blue", hex: "#21468B" },
    fabric: "Pure cotton · chikankari floral",
    print: "Dense floral yoke & sleeve embroidery",
    sizes: ["S", "M", "L", "XL"],
    blurb: "Rich royal blue cotton finished with dense floral chikankari along the yoke.",
    description:
      "A relaxed straight kurti with a notched neckline, three-quarter sleeves and intricate floral embroidery down the yoke and cuffs.",
    care: "Hand wash separately for the first wash. Line dry in shade.",
    image: img("royal-blue.webp"),
  },
  {
    slug: "anokhi-chikankari-kurti",
    name: "Anokhi Ivory Chikankari Set",
    category: "Festive",
    price: 1499,
    mrp: 1999,
    color: { name: "Ivory White", hex: "#F2EFE9" },
    fabric: "Pure cotton · chikankari embroidery",
    print: "White-on-white chikankari with subtle sparkle",
    sizes: ["S", "M", "L", "XL", "XXL"],
    badge: "New",
    blurb: "Ivory chikankari kurti & palazzo set, made for slow mornings and celebrations.",
    description:
      "Hand-embroidered chikankari across the yoke, sleeves and palazzo hem with delicate tonal threadwork. Effortless with silver jhumkas.",
    care: "Dry clean recommended. If washing, turn inside out and use cold water.",
    image: img("ivory-front.webp"),
  },
  {
    slug: "saanvi-a-line-kurti",
    name: "Saanvi Olive Lime Kurti",
    category: "Daily Wear",
    price: 749,
    mrp: 999,
    color: { name: "Lime Olive", hex: "#8FA842" },
    fabric: "Pure cotton · 100 GSM",
    print: "Tonal floral panel & sleeve chikankari",
    sizes: ["S", "M", "L", "XL"],
    blurb: "Fresh lime-olive cotton with framed floral embroidery and a soft, airy drape.",
    description:
      "Light cotton with a notched neckline, framed floral embroidery on the yoke and scattered motifs down the front. The kind of kurti you reach for without thinking.",
    care: "Machine wash cold. Tumble dry low.",
    image: img("olive-lime.webp"),
  },
  {
    slug: "radha-bandhani-kurti",
    name: "Radha Scalloped Maroon Kurti",
    category: "Festive",
    price: 1299,
    mrp: 1699,
    color: { name: "Deep Maroon", hex: "#6D141C" },
    fabric: "Cotton silk blend",
    print: "Scalloped V-neck with tonal chikankari",
    sizes: ["M", "L", "XL", "XXL"],
    badge: "Restocked",
    blurb: "Rich deep maroon with scalloped edges and all-over tonal embroidery.",
    description:
      "A festive long silhouette with a scalloped V neckline, flared cuffs and matching scarf detail. Back in stock by popular demand.",
    care: "Dry clean only.",
    image: img("maroon-scallop.webp"),
  },
  {
    slug: "ira-mul-cotton-kurti",
    name: "Ira Mustard Chikankari Set",
    category: "Daily Wear",
    price: 699,
    color: { name: "Mustard Gold", hex: "#C88A1E" },
    fabric: "Mul cotton · ultra soft",
    print: "Tone-on-tone marigold threadwork",
    sizes: ["S", "M", "L", "XL", "XXL"],
    blurb: "Featherlight mustard cotton kurti and palazzo with sunny tonal embroidery.",
    description:
      "Our lightest cotton kurti set: soft mul cotton with rich paisley embroidery at the yoke, back motif and matching wide-leg palazzo.",
    care: "Hand wash cold. Line dry.",
    image: img("mustard-front.webp"),
    gallery: [img("mustard-front.webp"), img("mustard-back.webp")],
  },
  {
    slug: "jui-hand-block-kurti",
    name: "Jui Deep Teal Sequin Kurti",
    category: "Printed",
    price: 999,
    mrp: 1299,
    color: { name: "Deep Teal", hex: "#0C5A6E" },
    fabric: "Pure cotton · tonal sequin work",
    print: "Paisley chikankari with micro-sequins",
    sizes: ["S", "M", "L", "XL"],
    blurb: "Dense paisley chikankari and delicate gold-dot sequins on deep peacock teal.",
    description:
      "Rich teal cotton featuring intricate hand-guided paisley embroidery accented with tiny light-catching sequins along the notched neckline.",
    care: "Hand wash separately. Iron on reverse.",
    image: img("deep-teal.webp"),
  },
  {
    slug: "tara-straight-kurti",
    name: "Tara Ink Black Chikankari Set",
    category: "Straight",
    price: 849,
    color: { name: "Ink Black", hex: "#1B1B1D" },
    fabric: "Pure cotton · 110 GSM",
    print: "Black-on-black floral chikankari",
    sizes: ["S", "M", "L", "XL"],
    blurb: "The classic black chikankari kurti set — clean lines and rich tonal threadwork.",
    description:
      "A timeless straight black kurti paired with matching embroidered palazzo pants. Office to evening celebration without a second thought.",
    care: "Machine wash cold with like colours.",
    image: img("black-front.webp"),
    gallery: [
      img("black-front.webp"),
      img("black-portrait.webp"),
      img("black-back.webp"),
      img("black-yoke.webp"),
    ],
  },
  {
    slug: "kajal-embroidered-kurti",
    name: "Kajal Wine Sequin Kurti Set",
    category: "Festive",
    price: 1399,
    mrp: 1799,
    color: { name: "Deep Wine", hex: "#6B0F24" },
    fabric: "Cotton blend · embroidered",
    print: "Yoke chikankari & scattered sequins",
    sizes: ["M", "L", "XL", "XXL"],
    blurb: "Deep wine kurti and palazzo set dusted with fine embroidery and subtle shimmer.",
    description:
      "A festive statement in rich wine with delicate yoke embroidery, a back motif and subtle sequin highlights down the kurti and palazzo.",
    care: "Dry clean only.",
    image: img("wine-front.webp"),
    gallery: [img("wine-front.webp"), img("wine-back.webp")],
  },
  {
    slug: "sita-angrakha-kurti",
    name: "Sita Saffron Chikankari Kurti",
    category: "Straight",
    price: 1199,
    mrp: 1499,
    color: { name: "Saffron Yellow", hex: "#F2A007" },
    fabric: "Pure cotton · straight cut",
    print: "Tonal saffron yoke & hem chikankari",
    sizes: ["S", "M", "L", "XL"],
    badge: "New",
    blurb: "Bright marigold-saffron kurti with floral embroidery and crisp white palazzo styling.",
    description:
      "Vibrant saffron cotton embroidered at the yoke, sleeves and corner motifs. Comfortable enough for all-day wear and sunlit festivities.",
    care: "Machine wash cold. Do not wring.",
    image: img("saffron-front.webp"),
  },
  {
    slug: "gauri-printed-kurti",
    name: "Gauri Rani Scalloped Kurti",
    category: "Printed",
    price: 899,
    mrp: 1199,
    color: { name: "Rani Pink", hex: "#D60B68" },
    fabric: "Pure cotton · embroidered",
    print: "Scalloped V-neck & sleeve border",
    sizes: ["S", "M", "L", "XL", "XXL"],
    blurb: "Joyful rani pink with scalloped neckline, cuffs and all-over floral texture.",
    description:
      "A luminous rani pink kurti featuring a scalloped V neckline, matching collar scarf and delicate scalloped side slits.",
    care: "Machine wash cold. Line dry in shade.",
    image: img("rani-pink.webp"),
  },
  {
    slug: "devika-chanderi-kurti",
    name: "Devika Lavender Chikankari Set",
    category: "Festive",
    price: 1599,
    mrp: 2099,
    color: { name: "Soft Lavender", hex: "#B98AD9" },
    fabric: "Chanderi cotton silk",
    print: "Pastel lavender chikankari & dupatta",
    sizes: ["S", "M", "L", "XL"],
    blurb: "Pastel lavender kurti, palazzo and lace-edged dupatta with floral embroidery.",
    description:
      "Our signature pastel festive set: a lavender chikankari kurti with matching embroidered palazzo and a delicate lace-bordered dupatta.",
    care: "Dry clean only. Store folded with a muslin layer.",
    image: img("lavender-front.webp"),
    gallery: [img("lavender-front.webp"), img("lavender-back.webp")],
  },
  {
    slug: "sky-chikankari-kurti",
    name: "Aashi Sky Blue Chikankari Kurti",
    category: "Daily Wear",
    price: 899,
    mrp: 1199,
    color: { name: "Sky Blue", hex: "#62B5E5" },
    fabric: "Pure cotton · breathable weave",
    print: "Floral chikankari border & yoke",
    sizes: ["S", "M", "L", "XL", "XXL"],
    badge: "New",
    blurb: "Breezy sky blue chikankari kurti with ornate yoke and hem border.",
    description:
      "Light sky blue pure cotton covered in crisp tonal leaf-and-floral chikankari from neckline to hem. Ideal with white palazzos.",
    care: "Hand wash cold separately. Line dry in shade.",
    image: img("sky-blue.webp"),
    gallery: [img("sky-blue.webp"), img("sky-blue-yoke.webp")],
  },
  {
    slug: "emerald-chikankari-kurti",
    name: "Panna Emerald Sequin Kurti",
    category: "Festive",
    price: 1299,
    mrp: 1699,
    color: { name: "Emerald Green", hex: "#124E3F" },
    fabric: "Cotton silk · sequin chikankari",
    print: "Paisley embroidery with silver sequins",
    sizes: ["S", "M", "L", "XL"],
    blurb: "Deep emerald green chikankari illuminated by fine hand-placed sequins.",
    description:
      "Rich bottle-emerald fabric with dense tonal paisley work and subtle shimmer sequins across the yoke and sleeves.",
    care: "Dry clean recommended.",
    image: img("emerald-green.webp"),
  },
  {
    slug: "blush-chikankari-kurti",
    name: "Gulab Blush Pink Chikankari Set",
    category: "Daily Wear",
    price: 999,
    mrp: 1299,
    color: { name: "Blush Pink", hex: "#F2A2C6" },
    fabric: "Pure cotton · 110 GSM",
    print: "Tonal chikankari kurti & palazzo",
    sizes: ["S", "M", "L", "XL"],
    blurb: "Soft rose-pink chikankari kurti set with embroidered cuffs and palazzo hem.",
    description:
      "Pastel blush pink pure cotton tailored in a relaxed straight fit with matching embroidered palazzos and back motif.",
    care: "Machine wash cold, gentle cycle. Line dry in shade.",
    image: img("blush-pink.webp"),
  },
  {
    slug: "aqua-chikankari-kurti",
    name: "Neerja Aqua Mint Chikankari Set",
    category: "Printed",
    price: 999,
    mrp: 1299,
    color: { name: "Aqua Mint", hex: "#7EC0CB" },
    fabric: "Pure cotton · 110 GSM",
    print: "Tonal floral chikankari set",
    sizes: ["S", "M", "L", "XL", "XXL"],
    blurb: "Cool aqua-mint kurti and palazzo set finished with delicate cuff embroidery.",
    description:
      "Soothing aqua-mint cotton with embroidered cuffs, back floral motif and matching wide-leg embroidered palazzo.",
    care: "Machine wash cold, gentle cycle. Line dry in shade.",
    image: img("aqua-mint.webp"),
  },
];

export const categories: (Category | "All")[] = [
  "All",
  "Daily Wear",
  "Printed",
  "Festive",
  "Straight",
];

export const getProduct = (slug: string) => products.find((p) => p.slug === slug);
