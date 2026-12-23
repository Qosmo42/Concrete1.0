import type { FilterableProduct } from '../utils/commerce';

export const IMAGES = {
  heroCelebration: '/src/assets/images/hero_diva_celebration_cake_1797277692815.jpg',
  marbleButtercream: '/src/assets/images/cake_buttercream_marble_1797277692775.jpg',
  dessertChocolateVelvet: '/src/assets/images/cake_dessert_chocolate_velvet_1797277692847.jpg',
  anniversaryDouble: '/src/assets/images/cake_anniversary_double_delight_1797277692894.jpg',
  treatsLoafCupcakes: '/src/assets/images/treats_loaf_cupcakes_can_1797277693572.jpg',
  customFondant: '/src/assets/images/custom_fondant_celebration_1797277693659.jpg',
} as const;

export interface SizeOption {
  label: string;
  servings: string;
  priceDelta: number;
}

export interface FlavourOption {
  label: string;
  priceDelta: number;
}

export interface ProductReview {
  id: string;
  author: string;
  location: string;
  rating: number;
  date: string;
  comment: string;
  productHandle?: string;
}

export interface Product extends FilterableProduct {
  handle: string;
  subtitle: string;
  image: string;
  gallery: string[];
  bestsellerGroup?: 'buttercream' | 'dessert' | 'treats';
  prepTime: string;
  availabilityLabel: string;
  sizes: SizeOption[];
  flavours: FlavourOption[];
  decorations: string[];
  rating: number;
  reviewCount: number;
  ingredientsNote: string;
}

export interface CategoryMeta {
  slug: string;
  title: string;
  eyebrow: string;
  description: string;
  startingPrice?: number;
  image: string;
  type: 'category' | 'occasion';
}

export const PRODUCT_CATEGORIES: CategoryMeta[] = [
  {
    slug: 'buttercream-cakes',
    title: 'Buttercream Cakes',
    eyebrow: 'Signature Smooth Finish',
    description: 'Whipped vanilla, chocolate, and marble buttercream cakes baked fresh daily for same-day dispatch.',
    startingPrice: 42,
    image: IMAGES.marbleButtercream,
    type: 'category',
  },
  {
    slug: 'dessert-cakes',
    title: 'Dessert Cakes',
    eyebrow: 'Rich Indulgent Layers',
    description: 'Decadent red velvet, Belgian chocolate magic, and caramel mousse cakes crafted for pure indulgence.',
    startingPrice: 65,
    image: IMAGES.dessertChocolateVelvet,
    type: 'category',
  },
  {
    slug: 'cake-in-a-can',
    title: 'Cake in a Can',
    eyebrow: 'Grab & Spoon Ready',
    description: 'Generous layered sponge, buttercream, and ganache sealed fresh in portable dessert cans.',
    startingPrice: 18,
    image: IMAGES.treatsLoafCupcakes,
    type: 'category',
  },
  {
    slug: 'cake-slices',
    title: 'Cake Slices',
    eyebrow: 'Individual Portions',
    description: 'Tall patisserie slices of our bestselling sponges and frostings, cut fresh each morning.',
    startingPrice: 12,
    image: IMAGES.dessertChocolateVelvet,
    type: 'category',
  },
  {
    slug: 'fondant-cakes',
    title: 'Fondant Cakes',
    eyebrow: 'Sculpted Couture',
    description: 'Hand-rolled satin fondant cakes with bespoke ribbons, sugar florals, and celebratory silhouettes.',
    startingPrice: 125,
    image: IMAGES.customFondant,
    type: 'category',
  },
  {
    slug: 'cupcakes',
    title: 'Cupcakes',
    eyebrow: 'Boxes of 6 & 12',
    description: 'Swirl-frosted vanilla, red velvet, and chocolate cupcakes boxed for birthdays, offices, and gifting.',
    startingPrice: 32,
    image: IMAGES.treatsLoafCupcakes,
    type: 'category',
  },
  {
    slug: 'fruit-cakes',
    title: 'Fruit Cakes',
    eyebrow: 'Spiced & Traditional',
    description: 'Slow-baked spiced fruit cakes steeped with dried fruits and warm nutmeg, rich and celebratory.',
    startingPrice: 48,
    image: IMAGES.anniversaryDouble,
    type: 'category',
  },
  {
    slug: 'loaf-cakes',
    title: 'Loaf Cakes',
    eyebrow: 'Everyday Bakery Warmth',
    description: 'Moist banana, vanilla butter, and marble tea loaves wrapped fresh out of the oven.',
    startingPrice: 16,
    image: IMAGES.treatsLoafCupcakes,
    type: 'category',
  },
  {
    slug: 'confections',
    title: 'Confections',
    eyebrow: 'Small Bites & Pastries',
    description: 'Crunchy golden chin chin, butter cookies, muffins, and freshly baked sweet loaves.',
    startingPrice: 14,
    image: IMAGES.treatsLoafCupcakes,
    type: 'category',
  },
  {
    slug: 'add-ons',
    title: 'Add-ons',
    eyebrow: 'Finishing Touches',
    description: 'Acrylic Happy Birthday toppers, sparkler candles, handwritten gift cards, and celebration balloons.',
    startingPrice: 8,
    image: IMAGES.heroCelebration,
    type: 'category',
  },
  {
    slug: 'for-her',
    title: 'Cakes for Her',
    eyebrow: 'Floral & Romantic',
    description: 'Blush rose palettes, pleated buttercream, and delicate floral finishes tailored for her day.',
    startingPrice: 52,
    image: IMAGES.heroCelebration,
    type: 'category',
  },
  {
    slug: 'for-him',
    title: 'Cakes for Him',
    eyebrow: 'Bold & Classic',
    description: 'Clean tuxedo finishes, dark chocolate ganache drips, and refined understated tones.',
    startingPrice: 52,
    image: IMAGES.marbleButtercream,
    type: 'category',
  },
  {
    slug: 'for-kids',
    title: 'Cakes for Kids',
    eyebrow: 'Playful Celebrations',
    description: 'Colourful buttercream swirls, sprinkles, and joyful party cakes kids light up for.',
    startingPrice: 48,
    image: IMAGES.customFondant,
    type: 'category',
  },
];

export const OCCASION_COLLECTIONS: CategoryMeta[] = [
  {
    slug: 'birthday',
    title: 'Birthday Cakes',
    eyebrow: 'Make a Wish',
    description: 'From intimate single-tier buttercream cakes to showstopping double-layer party centrepieces.',
    startingPrice: 42,
    image: IMAGES.marbleButtercream,
    type: 'occasion',
  },
  {
    slug: 'wedding',
    title: 'Wedding Cakes',
    eyebrow: 'Tiered Elegance',
    description: 'Multi-tier ivory buttercream and satin fondant wedding cakes crafted with florals and gold leaf.',
    startingPrice: 220,
    image: IMAGES.anniversaryDouble,
    type: 'occasion',
  },
  {
    slug: 'anniversary',
    title: 'Anniversary Cakes',
    eyebrow: 'Celebrate Milestones',
    description: 'Romantic double-delight sponges and rose-crowned celebration cakes for every year together.',
    startingPrice: 58,
    image: IMAGES.heroCelebration,
    type: 'occasion',
  },
  {
    slug: 'corporate',
    title: 'Corporate Cakes',
    eyebrow: 'Team Milestones & Launches',
    description: 'Clean brand-coloured cakes, office cupcake boxes, and large sheet cakes for company events.',
    startingPrice: 95,
    image: IMAGES.customFondant,
    type: 'occasion',
  },
  {
    slug: 'baby-shower',
    title: 'Baby Shower Cakes',
    eyebrow: 'Welcome Little One',
    description: 'Soft pastel buttercream and sculpted ribbon designs to celebrate growing families.',
    startingPrice: 75,
    image: IMAGES.customFondant,
    type: 'occasion',
  },
  {
    slug: 'graduation',
    title: 'Graduation Cakes',
    eyebrow: 'Honour the Achievement',
    description: 'Congratulatory cakes with custom inscriptions and rich celebration flavours.',
    startingPrice: 65,
    image: IMAGES.dessertChocolateVelvet,
    type: 'occasion',
  },
  {
    slug: 'special-occasions',
    title: 'Special Occasions',
    eyebrow: 'Every Reason to Gather',
    description: 'Bridal showers, housewarmings, Valentine, Mother’s Day, and Sunday family tables.',
    startingPrice: 48,
    image: IMAGES.anniversaryDouble,
    type: 'occasion',
  },
];

const STANDARD_CAKE_SIZES: SizeOption[] = [
  { label: 'Single 8" (6–10 guests)', servings: '6–10 guests', priceDelta: 0 },
  { label: 'Single 10" (12–18 guests)', servings: '12–18 guests', priceDelta: 14 },
  { label: 'Single 12" (20–28 guests)', servings: '20–28 guests', priceDelta: 30 },
  { label: 'Double 10" (30–45 guests)', servings: '30–45 guests', priceDelta: 60 },
  { label: 'Double 12" (50–70 guests)', servings: '50–70 guests', priceDelta: 90 },
];

const STANDARD_FLAVOURS: FlavourOption[] = [
  { label: 'Vanilla', priceDelta: 0 },
  { label: 'Marble', priceDelta: 0 },
  { label: 'Double Delight (Vanilla & Chocolate)', priceDelta: 6 },
  { label: 'Red Velvet & Chocolate', priceDelta: 10 },
  { label: 'Rich Fruit Cake', priceDelta: 15 },
];

export const PRODUCTS: Product[] = [
  {
    id: 'marble-cake',
    handle: 'marble-cake',
    title: 'Marble Cake',
    subtitle: 'Marble buttercream cake',
    description:
      'Our signature marble sponge swirled with Madagascan vanilla and dark cocoa, finished in whipped vanilla buttercream, piped shell borders, and a glossy dark chocolate ganache drip.',
    price: 48,
    availableToday: true,
    availabilityLabel: 'Ready today',
    prepTime: 'Same-day dispatch (order before 3:00 PM)',
    categories: ['buttercream-cakes', 'for-him', 'for-her'],
    occasions: ['birthday', 'special-occasions', 'graduation'],
    bestsellerGroup: 'buttercream',
    image: IMAGES.marbleButtercream,
    gallery: [IMAGES.marbleButtercream, IMAGES.heroCelebration, IMAGES.dessertChocolateVelvet],
    sizes: STANDARD_CAKE_SIZES,
    flavours: STANDARD_FLAVOURS,
    decorations: ['Chocolate Ganache Drip', 'Classic Rosette Border', 'Sprinkle & Gold Dust'],
    rating: 4.9,
    reviewCount: 118,
    ingredientsNote: 'Fresh farm eggs, cultured butter, pure cocoa, Madagascan vanilla bean.',
    featuredRank: 1,
  },
  {
    id: 'minimalist-cake',
    handle: 'minimalist-cake',
    title: 'Minimalist Cake',
    subtitle: 'Clean modern buttercream',
    description:
      'Understated contemporary buttercream finish with delicate pearl piping and custom handwritten greeting. Ideal for intimate dinners, surprises, and same-day gifting.',
    price: 42,
    availableToday: true,
    availabilityLabel: 'Ready today',
    prepTime: 'Same-day dispatch (order before 3:00 PM)',
    categories: ['buttercream-cakes', 'for-her', 'for-him'],
    occasions: ['birthday', 'anniversary', 'special-occasions'],
    bestsellerGroup: 'buttercream',
    image: IMAGES.heroCelebration,
    gallery: [IMAGES.heroCelebration, IMAGES.marbleButtercream],
    sizes: STANDARD_CAKE_SIZES,
    flavours: STANDARD_FLAVOURS,
    decorations: ['Clean Ivory Lambeth', 'Blush & Crimson Rose Accent', 'Gold Leaf Minimal'],
    rating: 4.8,
    reviewCount: 94,
    ingredientsNote: 'Baked fresh every morning with zero artificial preservatives.',
    featuredRank: 2,
  },
  {
    id: 'onebakevilla-classic',
    handle: 'onebakevilla-classic',
    title: 'OneBakeVilla Classic',
    subtitle: 'Buttercream celebration cake',
    description:
      'Timeless celebration cake crafted with your choice of sponge, silky OneBakeVilla signature buttercream, and classic rosette trim. Consistently rated our most reliable crowd-pleaser.',
    price: 48,
    availableToday: true,
    availabilityLabel: 'Ready today',
    prepTime: 'Same-day dispatch (order before 3:00 PM)',
    categories: ['buttercream-cakes', 'for-kids', 'for-her'],
    occasions: ['birthday', 'graduation', 'special-occasions'],
    bestsellerGroup: 'buttercream',
    image: IMAGES.marbleButtercream,
    gallery: [IMAGES.marbleButtercream, IMAGES.anniversaryDouble],
    sizes: STANDARD_CAKE_SIZES,
    flavours: STANDARD_FLAVOURS,
    decorations: ['Signature Rosettes', 'Pastel Rainbow Swirl', 'Classic White & Gold'],
    rating: 4.8,
    reviewCount: 86,
    ingredientsNote: 'Light, tender crumb balanced with lightly sweetened buttercream.',
    featuredRank: 3,
  },
  {
    id: 'onebakevilla-premium',
    handle: 'onebakevilla-premium',
    title: 'OneBakeVilla Premium',
    subtitle: 'Premium floral buttercream',
    description:
      'Tall celebration sponge finished in vertical pleated buttercream and crowned with fresh crimson roses and botanical accents. Made to command the centre of the table.',
    price: 75,
    availableToday: true,
    availabilityLabel: 'Ready today',
    prepTime: 'Same-day dispatch (order before 2:30 PM)',
    categories: ['buttercream-cakes', 'for-her'],
    occasions: ['anniversary', 'birthday', 'wedding', 'special-occasions'],
    bestsellerGroup: 'buttercream',
    image: IMAGES.heroCelebration,
    gallery: [IMAGES.heroCelebration, IMAGES.anniversaryDouble],
    sizes: STANDARD_CAKE_SIZES,
    flavours: STANDARD_FLAVOURS,
    decorations: ['Crimson Rose Crown', 'Ivory & Gold Pleats', 'Blush Garden Arrangement'],
    rating: 4.9,
    reviewCount: 72,
    ingredientsNote: 'Hand-piped buttercream pleats with food-safe fresh rose florals.',
    featuredRank: 4,
  },
  {
    id: 'chocolate-magic',
    handle: 'chocolate-magic',
    title: 'Chocolate Magic',
    subtitle: 'Triple chocolate ganache cake',
    description:
      'Three indulgent layers of moist dark chocolate sponge filled with whipped chocolate fudge and topped with silky Belgian ganache rosettes and cocoa nibs.',
    price: 65,
    availableToday: true,
    availabilityLabel: 'Ready today',
    prepTime: 'Same-day dispatch (order before 3:00 PM)',
    categories: ['dessert-cakes', 'for-him', 'for-her'],
    occasions: ['birthday', 'anniversary', 'special-occasions'],
    bestsellerGroup: 'dessert',
    image: IMAGES.dessertChocolateVelvet,
    gallery: [IMAGES.dessertChocolateVelvet, IMAGES.marbleButtercream],
    sizes: STANDARD_CAKE_SIZES,
    flavours: [
      { label: 'Triple Chocolate', priceDelta: 0 },
      { label: 'Red Velvet & Chocolate', priceDelta: 6 },
      { label: 'Chocolate Salted Caramel', priceDelta: 9 },
    ],
    decorations: ['Whipped Ganache Rosettes', 'Dark Chocolate Shavings', 'Gold Leaf & Berries'],
    rating: 4.9,
    reviewCount: 63,
    ingredientsNote: '70% dark couverture cocoa, fresh cream ganache, espresso-kissed sponge.',
    featuredRank: 5,
  },
  {
    id: 'onebakevilla-mix',
    handle: 'onebakevilla-mix',
    title: 'OneBakeVilla Mix',
    subtitle: 'Red velvet & chocolate indulgence',
    description:
      'A dramatic pairing of crimson red velvet sponge and rich dark chocolate layers, bound together with tangy cream cheese frosting and dark chocolate curls.',
    price: 78,
    availableToday: true,
    availabilityLabel: 'Ready today',
    prepTime: 'Same-day dispatch (order before 3:00 PM)',
    categories: ['dessert-cakes', 'for-her', 'for-him'],
    occasions: ['birthday', 'anniversary', 'graduation'],
    bestsellerGroup: 'dessert',
    image: IMAGES.dessertChocolateVelvet,
    gallery: [IMAGES.dessertChocolateVelvet, IMAGES.heroCelebration],
    sizes: STANDARD_CAKE_SIZES,
    flavours: [
      { label: 'Red Velvet & Chocolate', priceDelta: 0 },
      { label: 'Red Velvet, Vanilla & Chocolate', priceDelta: 8 },
    ],
    decorations: ['Cocoa Dust & Cream Rosettes', 'Red Velvet Crumb Halo'],
    rating: 4.9,
    reviewCount: 54,
    ingredientsNote: 'Buttermilk red velvet sponge, mascarpone cream cheese, dark ganache.',
    featuredRank: 6,
  },
  {
    id: 'double-delight-high',
    handle: 'double-delight-high',
    title: 'Double Delight — Two Tier',
    subtitle: 'Two-tier anniversary & wedding cake',
    description:
      'Two tall tiers of vanilla and chocolate sponge enveloped in satin ivory buttercream, finished with edible gold leaf and lush crimson and blush roses.',
    price: 220,
    availableToday: false,
    availabilityLabel: '24h notice',
    prepTime: 'Prepared to order in 24 hours',
    categories: ['buttercream-cakes', 'fondant-cakes', 'for-her'],
    occasions: ['wedding', 'anniversary', 'corporate', 'special-occasions'],
    bestsellerGroup: 'dessert',
    image: IMAGES.anniversaryDouble,
    gallery: [IMAGES.anniversaryDouble, IMAGES.customFondant, IMAGES.heroCelebration],
    sizes: [
      { label: '2-Tier (8" + 6", 35 guests)', servings: '35 guests', priceDelta: 0 },
      { label: '2-Tier High (10" + 8", 55 guests)', servings: '55 guests', priceDelta: 85 },
      { label: '3-Tier Grand (12" + 10" + 8", 110 guests)', servings: '110 guests', priceDelta: 380 },
    ],
    flavours: STANDARD_FLAVOURS,
    decorations: ['Fresh Garden Roses & Gold Leaf', 'Pearl Cascade', 'Minimalist Satin'],
    rating: 5.0,
    reviewCount: 41,
    ingredientsNote: 'Individually dowelled tiers baked fresh for effortless transport and slicing.',
    featuredRank: 7,
  },
  {
    id: 'banana-loaves',
    handle: 'banana-loaves',
    title: 'Banana Loaves',
    subtitle: 'Freshly baked spiced loaf',
    description:
      'Golden, fragrant banana loaf baked with ripe sweet bananas, toasted walnuts, and warm cinnamon. Wrapped fresh daily for breakfast tables and thoughtful gifts.',
    price: 16,
    availableToday: true,
    availabilityLabel: 'Ready today',
    prepTime: 'Ready in-store & same-day dispatch',
    categories: ['loaf-cakes', 'confections'],
    occasions: ['special-occasions', 'corporate'],
    bestsellerGroup: 'treats',
    image: IMAGES.treatsLoafCupcakes,
    gallery: [IMAGES.treatsLoafCupcakes],
    sizes: [
      { label: 'Standard Loaf (600g)', servings: '6–8 slices', priceDelta: 0 },
      { label: 'Family Twin Pack (2 Loaves)', servings: '12–16 slices', priceDelta: 14 },
      { label: 'Office Gift Box (4 Loaves)', servings: '24–32 slices', priceDelta: 38 },
    ],
    flavours: [
      { label: 'Classic Walnut Banana', priceDelta: 0 },
      { label: 'Chocolate Chip Banana', priceDelta: 3 },
      { label: 'Coconut & Nutmeg Loaf', priceDelta: 3 },
    ],
    decorations: ['Fresh Bakery Wrap', 'Ribbon Gift Sleeve'],
    rating: 4.8,
    reviewCount: 67,
    ingredientsNote: 'Ripe sweet bananas, roasted walnuts, pure butter, cinnamon spice.',
    featuredRank: 8,
  },
  {
    id: 'onebakevilla-cupcake-box',
    handle: 'onebakevilla-cupcake-box',
    title: 'Signature Swirl Cupcakes',
    subtitle: 'Artisan frosted cupcake box',
    description:
      'Hand-piped buttercream and chocolate swirl cupcakes topped with curls and golden pearls. Available in celebration boxes of 6, 12, or 24 for effortless sharing.',
    price: 32,
    availableToday: true,
    availabilityLabel: 'Ready today',
    prepTime: 'Same-day dispatch (order before 3:00 PM)',
    categories: ['cupcakes', 'for-kids', 'for-her'],
    occasions: ['birthday', 'baby-shower', 'corporate', 'graduation'],
    bestsellerGroup: 'treats',
    image: IMAGES.treatsLoafCupcakes,
    gallery: [IMAGES.treatsLoafCupcakes, IMAGES.marbleButtercream],
    sizes: [
      { label: 'Box of 6 Cupcakes', servings: '6 guests', priceDelta: 0 },
      { label: 'Box of 12 Cupcakes', servings: '12 guests', priceDelta: 22 },
      { label: 'Event Box of 24 Cupcakes', servings: '24 guests', priceDelta: 58 },
    ],
    flavours: [
      { label: 'Assorted Vanilla, Red Velvet & Chocolate', priceDelta: 0 },
      { label: 'All Red Velvet', priceDelta: 4 },
      { label: 'All Belgian Chocolate', priceDelta: 4 },
    ],
    decorations: ['Two-Tone Buttercream Swirls', 'Birthday Message Plaques', 'Pastel Sprinkles'],
    rating: 4.8,
    reviewCount: 49,
    ingredientsNote: 'Fluffy cupcake sponge with high-piped silky buttercream.',
    featuredRank: 9,
  },
  {
    id: 'cake-in-a-can-trio',
    handle: 'cake-in-a-can-trio',
    title: 'Cake in a Can',
    subtitle: 'Layered dessert jar with spoon',
    description:
      'Moist vanilla, red velvet, or chocolate sponge layered with silky diplomat cream and crunchy crumb inside a sealed keepsake jar with wooden spoon.',
    price: 18,
    availableToday: true,
    availabilityLabel: 'Ready today',
    prepTime: 'Same-day dispatch',
    categories: ['cake-in-a-can', 'dessert-cakes', 'for-kids'],
    occasions: ['birthday', 'special-occasions', 'corporate'],
    bestsellerGroup: 'treats',
    image: IMAGES.treatsLoafCupcakes,
    gallery: [IMAGES.treatsLoafCupcakes, IMAGES.dessertChocolateVelvet],
    sizes: [
      { label: 'Single Jar (350ml)', servings: '1 person', priceDelta: 0 },
      { label: 'Trio Tasting Pack (3 Jars)', servings: '3 people', priceDelta: 32 },
      { label: 'Party Pack (6 Jars)', servings: '6 people', priceDelta: 74 },
    ],
    flavours: [
      { label: 'Vanilla Salted Caramel', priceDelta: 0 },
      { label: 'Red Velvet Cream Cheese', priceDelta: 2 },
      { label: 'Chocolate Fudge Crunch', priceDelta: 2 },
    ],
    decorations: ['Twine Ribbon & Wooden Spoon', 'Gift Box Sleeve'],
    rating: 4.9,
    reviewCount: 83,
    ingredientsNote: 'Chilled and sealed fresh each morning for mess-free travel.',
    featuredRank: 10,
  },
  {
    id: 'gourmet-cake-slices',
    handle: 'gourmet-cake-slices',
    title: 'Patisserie Cake Slices',
    subtitle: 'Thick-cut daily cake slices',
    description:
      'Satisfying thick-cut slices of our most loved sponges—Red Velvet, Marble, and Chocolate Magic—boxed for afternoon cravings or tasting boxes.',
    price: 12,
    availableToday: true,
    availabilityLabel: 'Ready today',
    prepTime: 'Same-day dispatch',
    categories: ['cake-slices', 'confections'],
    occasions: ['special-occasions'],
    bestsellerGroup: 'treats',
    image: IMAGES.dessertChocolateVelvet,
    gallery: [IMAGES.dessertChocolateVelvet, IMAGES.treatsLoafCupcakes],
    sizes: [
      { label: 'Single Slice', servings: '1 person', priceDelta: 0 },
      { label: 'Tasting Box (4 Slices)', servings: '4 people', priceDelta: 32 },
    ],
    flavours: [
      { label: 'Red Velvet & Chocolate', priceDelta: 0 },
      { label: 'Classic Marble', priceDelta: 0 },
      { label: 'Chocolate Magic', priceDelta: 2 },
    ],
    decorations: ['Individual Patisserie Box'],
    rating: 4.7,
    reviewCount: 38,
    ingredientsNote: 'Cut from fresh whole cakes daily.',
    featuredRank: 11,
  },
  {
    id: 'colorful-flower-birthday-cake',
    handle: 'colorful-flower-birthday-cake',
    title: 'Colorful Flower Celebration Cake',
    subtitle: 'Sculpted fondant & sugar florals',
    description:
      'Hand-finished pastel and crimson fondant celebration cake adorned with satin ribbon bows, pearls, and sculpted sugar florals for milestone birthdays and baby showers.',
    price: 125,
    availableToday: false,
    availabilityLabel: '48h custom',
    prepTime: 'Handcrafted in 48 hours',
    categories: ['fondant-cakes', 'for-her', 'for-kids'],
    occasions: ['birthday', 'baby-shower', 'special-occasions'],
    image: IMAGES.customFondant,
    gallery: [IMAGES.customFondant, IMAGES.anniversaryDouble],
    sizes: STANDARD_CAKE_SIZES,
    flavours: STANDARD_FLAVOURS,
    decorations: ['Crimson Ribbon & Sugar Florals', 'Blush Pearl Garland'],
    rating: 4.9,
    reviewCount: 34,
    ingredientsNote: 'Silky marshmallow fondant over rich buttercream crumb coat.',
    featuredRank: 12,
  },
  {
    id: 'royal-spiced-fruit-cake',
    handle: 'royal-spiced-fruit-cake',
    title: 'Royal Spiced Fruit Cake',
    subtitle: 'Traditional aged fruit cake',
    description:
      'Deeply aromatic celebration fruit cake packed with macerated raisins, currants, mixed peel, warm nutmeg, and finished in almond marzipan or ivory icing.',
    price: 55,
    availableToday: true,
    availabilityLabel: 'Ready today',
    prepTime: 'Same-day dispatch',
    categories: ['fruit-cakes', 'for-him', 'for-her'],
    occasions: ['wedding', 'anniversary', 'special-occasions', 'corporate'],
    image: IMAGES.anniversaryDouble,
    gallery: [IMAGES.anniversaryDouble, IMAGES.marbleButtercream],
    sizes: STANDARD_CAKE_SIZES,
    flavours: [
      { label: 'Rich Traditional Fruit', priceDelta: 0 },
      { label: 'Non-Alcoholic Spiced Fruit', priceDelta: 0 },
    ],
    decorations: ['Ivory Royal Icing', 'Toasted Almond & Glaze'],
    rating: 4.9,
    reviewCount: 46,
    ingredientsNote: 'Sun-dried vine fruits, warm spices, brown sugar, and roasted almonds.',
    featuredRank: 13,
  },
  {
    id: 'elegant-tuxedo-cake',
    handle: 'elegant-tuxedo-cake',
    title: 'Elegant Tuxedo Cake',
    subtitle: 'Double-tier tailored celebration cake',
    description:
      'Architectural crisp white and espresso buttercream cake with dark ganache trim, crafted for milestone birthdays for him, executive events, and formal dinners.',
    price: 195,
    availableToday: false,
    availabilityLabel: '24h notice',
    prepTime: 'Prepared to order in 24 hours',
    categories: ['buttercream-cakes', 'fondant-cakes', 'for-him'],
    occasions: ['corporate', 'birthday', 'anniversary', 'graduation'],
    image: IMAGES.marbleButtercream,
    gallery: [IMAGES.marbleButtercream, IMAGES.dessertChocolateVelvet],
    sizes: [
      { label: 'Double 10" (30–40 guests)', servings: '30–40 guests', priceDelta: 0 },
      { label: 'Double 12" (50–65 guests)', servings: '50–65 guests', priceDelta: 52 },
      { label: 'Triple 12" (80–100 guests)', servings: '80–100 guests', priceDelta: 180 },
    ],
    flavours: STANDARD_FLAVOURS,
    decorations: ['Monochrome Tuxedo Trim', 'Gold Monogram Plaque'],
    rating: 4.9,
    reviewCount: 29,
    ingredientsNote: 'Rich double delight or red velvet core with crisp ganache edge.',
    featuredRank: 14,
  },
  {
    id: 'celebration-confections-hamper',
    handle: 'celebration-confections-hamper',
    title: 'OneBakeVilla Chin Chin & Pastry Box',
    subtitle: 'Crunchy chin chin, muffins & loaf trio',
    description:
      'Our crispy nutmeg chin chin jars paired with freshly baked vanilla muffins and spiced banana loaf slices—ideal for office desks, visitors, and hampers.',
    price: 26,
    availableToday: true,
    availabilityLabel: 'Ready today',
    prepTime: 'Same-day dispatch',
    categories: ['confections', 'loaf-cakes'],
    occasions: ['corporate', 'special-occasions'],
    bestsellerGroup: 'treats',
    image: IMAGES.treatsLoafCupcakes,
    gallery: [IMAGES.treatsLoafCupcakes],
    sizes: [
      { label: 'Classic Box (Chin Chin + 4 Muffins)', servings: '4–6 guests', priceDelta: 0 },
      { label: 'Deluxe Sharing Hamper', servings: '10–12 guests', priceDelta: 24 },
    ],
    flavours: [{ label: 'Original Nutmeg & Vanilla', priceDelta: 0 }],
    decorations: ['Ribbon Gift Hamper'],
    rating: 4.8,
    reviewCount: 51,
    ingredientsNote: 'Lightly sweetened golden chin chin fried in pure vegetable oil.',
    featuredRank: 15,
  },
  {
    id: 'celebration-addons-bundle',
    handle: 'celebration-addons-bundle',
    title: 'Celebration Topper & Sparkler Kit',
    subtitle: 'Acrylic topper, candles & greeting card',
    description:
      'Complete your cake delivery with a gold acrylic Happy Birthday or Anniversary topper, fountain sparkler candles, cake knife, and handwritten card.',
    price: 14,
    availableToday: true,
    availabilityLabel: 'Ready today',
    prepTime: 'Packed with any cake order',
    categories: ['add-ons'],
    occasions: ['birthday', 'anniversary', 'graduation', 'baby-shower'],
    image: IMAGES.heroCelebration,
    gallery: [IMAGES.heroCelebration],
    sizes: [
      { label: 'Birthday Topper + Sparklers', servings: 'Set', priceDelta: 0 },
      { label: 'Anniversary Topper + Balloon Bouquet', servings: 'Deluxe Set', priceDelta: 15 },
    ],
    flavours: [{ label: 'Gold Acrylic Finish', priceDelta: 0 }],
    decorations: ['Custom Greeting Card Included'],
    rating: 4.9,
    reviewCount: 44,
    ingredientsNote: 'Food-safe acrylic topper and smokeless celebration sparklers.',
    featuredRank: 16,
  },
];

export function getCategoryBySlug(slug: string): CategoryMeta | undefined {
  return [...PRODUCT_CATEGORIES, ...OCCASION_COLLECTIONS].find((c) => c.slug === slug);
}

export function getProductByHandle(handle: string): Product | undefined {
  return PRODUCTS.find((p) => p.handle === handle);
}
