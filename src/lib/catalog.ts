export type GoalType = "exam_fuel" | "recovery" | "protein" | "celebration";

export type CatalogCategory =
  | "EatRight Meals"
  | "Fruits & Hydration"
  | "Study Fuel & Snacks"
  | "Dineout Passes";

export interface RestaurantPartner {
  id: string;
  name: string;
  vertical: "FOOD" | "INSTAMART" | "DINEOUT";
  rating: string;
  eta: string;
  distance: string;
  badge: string;
}

export interface CatalogItem {
  id: string;
  vertical: "FOOD" | "INSTAMART" | "DINEOUT";
  category: CatalogCategory;
  badge: string;
  title: string;
  subtitle: string;
  restaurantOrStore: string;
  restaurantMeta: string;
  price: number;
  mrp: number;
  proteinGrams: number;
  calories: number;
  isEatRight: boolean;
  icon: string;
}

export interface GoalPreset {
  key: GoalType;
  label: string;
  shortLabel: string;
  priceLabel: string;
  emoji: string;
  title: string;
  subtitle: string;
  mcpSourceLabel: string;
  bonusAmount: number;
  items: CatalogItem[];
}

export const CAMPUS_RESTAURANTS: RestaurantPartner[] = [
  {
    id: "rest-eatfit",
    name: "EatFit Campus Kitchen",
    vertical: "FOOD",
    rating: "4.6★",
    eta: "22 mins",
    distance: "0.9 km",
    badge: "EatRight Certified",
  },
  {
    id: "rest-homely",
    name: "Homely Meals Kitchen",
    vertical: "FOOD",
    rating: "4.5★",
    eta: "24 mins",
    distance: "1.1 km",
    badge: "Homestyle & Jain",
  },
  {
    id: "rest-protein-chef",
    name: "Protein Chef Campus",
    vertical: "FOOD",
    rating: "4.7★",
    eta: "20 mins",
    distance: "0.7 km",
    badge: "High-Protein Kitchen",
  },
  {
    id: "store-instamart",
    name: "Instamart Campus Pod #14",
    vertical: "INSTAMART",
    rating: "4.8★",
    eta: "12 mins",
    distance: "0.4 km",
    badge: "24×7 Quick Pod",
  },
  {
    id: "rest-dineout",
    name: "The Bean & Bistro • High St",
    vertical: "DINEOUT",
    rating: "4.6★",
    eta: "Dine-In",
    distance: "0.8 km",
    badge: "Alcohol-Free Partner",
  },
];

export const CAMPUS_LOCATIONS = [
  {
    addressId: "addr-nmims-block-c",
    label: "Hostel Block C Main Gate • NMIMS Shirpur",
    gate: "Hostel Block C Main Gate",
    campus: "NMIMS Shirpur",
    pincode: "425405",
  },
  {
    addressId: "addr-nitt-gate-2",
    label: "Boys Hostel Gate 2 • NIT Trichy",
    gate: "Boys Hostel Gate 2",
    campus: "NIT Trichy",
    pincode: "620015",
  },
  {
    addressId: "addr-iitm-kaveri",
    label: "Kaveri Hostel Reception • IIT Madras",
    gate: "Kaveri Hostel Reception",
    campus: "IIT Madras",
    pincode: "600036",
  },
  {
    addressId: "addr-christ-koramangala",
    label: "PG Cluster 4, Koramangala • Christ Univ",
    gate: "PG Cluster 4, Koramangala",
    campus: "Christ Univ",
    pincode: "560029",
  },
];

export const BLOCKED_MUTATION_TOOLS = new Set([
  "place_food_order",
  "place_instamart_order",
  "place_order",
  "confirm_order",
  "checkout_order",
  "create_order",
  "submit_order",
  "pay_order",
]);

// =========================================================================
// EXPANDED 19-ITEM EATRIGHT + INSTAMART + DINEOUT CAMPUS CATALOG
// =========================================================================
export const FULL_CATALOG: CatalogItem[] = [
  // 1. EatRight Meals (4 items across 3 verified campus kitchens)
  {
    id: "cat-ef-paneer",
    vertical: "FOOD",
    category: "EatRight Meals",
    badge: "EatRight • 4.6★",
    title: "Peri-Peri Paneer & Quinoa Bowl",
    subtitle: "High-Fiber Warm Meal • Low Oil",
    restaurantOrStore: "EatFit Campus Kitchen",
    restaurantMeta: "4.6★ • 22 mins • 0.9 km",
    price: 209,
    mrp: 249,
    proteinGrams: 34,
    calories: 485,
    isEatRight: true,
    icon: "🥗",
  },
  {
    id: "cat-rc-khichdi",
    vertical: "FOOD",
    category: "EatRight Meals",
    badge: "EatRight • 4.5★",
    title: "Dal Khichdi & Curd Bowl",
    subtitle: "Gentle Digestion • Probiotic Curd",
    restaurantOrStore: "Homely Meals Kitchen",
    restaurantMeta: "4.5★ • 24 mins • 1.1 km",
    price: 179,
    mrp: 209,
    proteinGrams: 18,
    calories: 410,
    isEatRight: true,
    icon: "🍲",
  },
  {
    id: "cat-pr-bowl",
    vertical: "FOOD",
    category: "EatRight Meals",
    badge: "EatRight • 4.7★",
    title: "Grilled Chicken / Soya Protein Meal Bowl",
    subtitle: "Lean Macro Bowl • Brown Rice",
    restaurantOrStore: "Protein Chef Campus",
    restaurantMeta: "4.7★ • 20 mins • 0.7 km",
    price: 229,
    mrp: 269,
    proteinGrams: 42,
    calories: 510,
    isEatRight: true,
    icon: "🍗",
  },
  {
    id: "cat-jain-thali",
    vertical: "FOOD",
    category: "EatRight Meals",
    badge: "EatRight • Jain",
    title: "Jain Millet Khichdi & Kadhi Bowl",
    subtitle: "No Onion/Garlic • Warm Pack",
    restaurantOrStore: "Homely Meals Kitchen",
    restaurantMeta: "4.5★ • 24 mins • 1.1 km",
    price: 189,
    mrp: 219,
    proteinGrams: 16,
    calories: 380,
    isEatRight: true,
    icon: "🍛",
  },

  // 2. Fruits & Hydration (5 items from Instamart Pod #14)
  {
    id: "cat-bananas",
    vertical: "INSTAMART",
    category: "Fruits & Hydration",
    badge: "Instamart • 12m",
    title: "Robusta Bananas (4 pcs)",
    subtitle: "Potassium + Steady Energy",
    restaurantOrStore: "Instamart Campus Pod #14",
    restaurantMeta: "4.8★ • 12 mins • 0.4 km",
    price: 45,
    mrp: 55,
    proteinGrams: 4,
    calories: 360,
    isEatRight: true,
    icon: "🍌",
  },
  {
    id: "cat-coconut",
    vertical: "INSTAMART",
    category: "Fruits & Hydration",
    badge: "Instamart • 12m",
    title: "Tender Coconut Water (2x)",
    subtitle: "Natural Electrolytes • Zero Sugar",
    restaurantOrStore: "Instamart Campus Pod #14",
    restaurantMeta: "4.8★ • 12 mins • 0.4 km",
    price: 90,
    mrp: 105,
    proteinGrams: 1,
    calories: 90,
    isEatRight: true,
    icon: "🥥",
  },
  {
    id: "cat-oranges",
    vertical: "INSTAMART",
    category: "Fruits & Hydration",
    badge: "Instamart • 12m",
    title: "Fresh Oranges (500g)",
    subtitle: "Vitamin C • Immunity Booster",
    restaurantOrStore: "Instamart Campus Pod #14",
    restaurantMeta: "4.8★ • 12 mins • 0.4 km",
    price: 65,
    mrp: 80,
    proteinGrams: 3,
    calories: 180,
    isEatRight: true,
    icon: "🍊",
  },
  {
    id: "cat-electral",
    vertical: "INSTAMART",
    category: "Fruits & Hydration",
    badge: "Instamart • 12m",
    title: "Electral Hydration Pack",
    subtitle: "Fast Electrolyte Replenishment",
    restaurantOrStore: "Instamart Campus Pod #14",
    restaurantMeta: "4.8★ • 12 mins • 0.4 km",
    price: 30,
    mrp: 35,
    proteinGrams: 0,
    calories: 40,
    isEatRight: true,
    icon: "💧",
  },
  {
    id: "cat-berries",
    vertical: "INSTAMART",
    category: "Fruits & Hydration",
    badge: "Instamart • 12m",
    title: "Mixed Berries & Seeds",
    subtitle: "Omega-3 & Brain Antioxidants",
    restaurantOrStore: "Instamart Campus Pod #14",
    restaurantMeta: "4.8★ • 12 mins • 0.4 km",
    price: 55,
    mrp: 70,
    proteinGrams: 6,
    calories: 145,
    isEatRight: true,
    icon: "🫐",
  },

  // 3. Study Fuel & Snacks (7 items from Instamart Pod #14)
  {
    id: "cat-coldbrew",
    vertical: "INSTAMART",
    category: "Study Fuel & Snacks",
    badge: "Instamart • 12m",
    title: "Sleepy Owl Cold Brew (250ml)",
    subtitle: "Sustained Caffeine • Zero Sugar",
    restaurantOrStore: "Instamart Campus Pod #14",
    restaurantMeta: "4.8★ • 12 mins • 0.4 km",
    price: 85,
    mrp: 99,
    proteinGrams: 0,
    calories: 15,
    isEatRight: true,
    icon: "☕",
  },
  {
    id: "cat-makhana",
    vertical: "INSTAMART",
    category: "Study Fuel & Snacks",
    badge: "Instamart • 12m",
    title: "Roasted Peri-Peri Makhana",
    subtitle: "Zero Trans-Fat • Light Crunch",
    restaurantOrStore: "Instamart Campus Pod #14",
    restaurantMeta: "4.8★ • 12 mins • 0.4 km",
    price: 85,
    mrp: 99,
    proteinGrams: 5,
    calories: 160,
    isEatRight: true,
    icon: "🍿",
  },
  {
    id: "cat-yogurt",
    vertical: "INSTAMART",
    category: "Study Fuel & Snacks",
    badge: "Instamart • 12m",
    title: "Epigamia Greek Yogurt",
    subtitle: "Probiotic • Gut Friendly",
    restaurantOrStore: "Instamart Campus Pod #14",
    restaurantMeta: "4.8★ • 12 mins • 0.4 km",
    price: 75,
    mrp: 85,
    proteinGrams: 8,
    calories: 110,
    isEatRight: true,
    icon: "🥣",
  },
  {
    id: "cat-almonds",
    vertical: "INSTAMART",
    category: "Study Fuel & Snacks",
    badge: "Instamart • 12m",
    title: "Roasted Almonds (100g)",
    subtitle: "Omega-3 Brain Fuel • Unsalted",
    restaurantOrStore: "Instamart Campus Pod #14",
    restaurantMeta: "4.8★ • 12 mins • 0.4 km",
    price: 65,
    mrp: 80,
    proteinGrams: 21,
    calories: 575,
    isEatRight: true,
    icon: "🌰",
  },
  {
    id: "cat-eggs",
    vertical: "INSTAMART",
    category: "Study Fuel & Snacks",
    badge: "Instamart • 12m",
    title: "Boiled Eggs / Tofu Pack",
    subtitle: "Ready to Eat • High Protein",
    restaurantOrStore: "Instamart Campus Pod #14",
    restaurantMeta: "4.8★ • 12 mins • 0.4 km",
    price: 75,
    mrp: 90,
    proteinGrams: 18,
    calories: 195,
    isEatRight: true,
    icon: "🥚",
  },
  {
    id: "cat-pb",
    vertical: "INSTAMART",
    category: "Study Fuel & Snacks",
    badge: "Instamart • 12m",
    title: "Peanut Butter Jar (340g)",
    subtitle: "Unsweetened • 100% Roasted Peanuts",
    restaurantOrStore: "Instamart Campus Pod #14",
    restaurantMeta: "4.8★ • 12 mins • 0.4 km",
    price: 115,
    mrp: 135,
    proteinGrams: 24,
    calories: 580,
    isEatRight: true,
    icon: "🥜",
  },
  {
    id: "cat-shake",
    vertical: "INSTAMART",
    category: "Study Fuel & Snacks",
    badge: "Instamart • 12m",
    title: "Protein Shake (250ml)",
    subtitle: "Zero Added Sugar • Fast Recovery",
    restaurantOrStore: "Instamart Campus Pod #14",
    restaurantMeta: "4.8★ • 12 mins • 0.4 km",
    price: 75,
    mrp: 90,
    proteinGrams: 25,
    calories: 160,
    isEatRight: true,
    icon: "🥛",
  },

  // 4. Dineout Passes (3 items)
  {
    id: "cat-do-bistro",
    vertical: "DINEOUT",
    category: "Dineout Passes",
    badge: "Dineout • 4.6★",
    title: "The Bean & Bistro Cafe — Celebration Voucher",
    subtitle: "Food & Beverages • No Alcohol",
    restaurantOrStore: "The Bean & Bistro • High St",
    restaurantMeta: "4.6★ • 0.8 km • Verified",
    price: 250,
    mrp: 320,
    proteinGrams: 18,
    calories: 480,
    isEatRight: true,
    icon: "🍽️",
  },
  {
    id: "cat-do-pizza",
    vertical: "DINEOUT",
    category: "Dineout Passes",
    badge: "Dineout • 4.5★",
    title: "Woodfire Pizzeria Artisanal Meal Pass",
    subtitle: "Valid for Post-Exam Dinner",
    restaurantOrStore: "Woodfire Pizzeria • Gate Rd",
    restaurantMeta: "4.5★ • 1.2 km • Verified",
    price: 200,
    mrp: 250,
    proteinGrams: 14,
    calories: 420,
    isEatRight: false,
    icon: "🍕",
  },
  {
    id: "cat-do-waffle",
    vertical: "DINEOUT",
    category: "Dineout Passes",
    badge: "Dineout • 4.7★",
    title: "Belgian Waffle & Cold Coffee Cover",
    subtitle: "Zero Alcohol • Verified Cafe",
    restaurantOrStore: "Belgian Waffle Co • High St",
    restaurantMeta: "4.7★ • 0.9 km • Verified",
    price: 150,
    mrp: 180,
    proteinGrams: 6,
    calories: 320,
    isEatRight: false,
    icon: "🧇",
  },
];

function byId(id: string): CatalogItem {
  const found = FULL_CATALOG.find((item) => item.id === id);
  if (!found) {
    throw new Error(`Missing catalog item ${id}`);
  }
  return found;
}

export const GOAL_CATALOG: Record<GoalType, GoalPreset> = {
  exam_fuel: {
    key: "exam_fuel",
    label: "Exam Fuel",
    shortLabel: "Exam Fuel (₹499)",
    priceLabel: "₹499",
    emoji: "⚡",
    title: "Midnight Exam Fuel",
    subtitle: "Requested a 5-item Midnight Exam Fuel Box for late-night study prep.",
    mcpSourceLabel: "EatFit Campus Kitchen + Instamart Pod #14",
    bonusAmount: 40,
    items: [
      byId("cat-ef-paneer"),
      byId("cat-coldbrew"),
      byId("cat-bananas"),
      byId("cat-makhana"),
      byId("cat-yogurt"),
    ],
  },
  recovery: {
    key: "recovery",
    label: "Recovery",
    shortLabel: "Recovery (₹429)",
    priceLabel: "₹429",
    emoji: "🌿",
    title: "Illness & Recovery Box",
    subtitle: "Requested a 5-item Illness & Recovery Box while resting in the hostel.",
    mcpSourceLabel: "Homely Meals Kitchen + Instamart Pod #14",
    bonusAmount: 35,
    items: [
      byId("cat-rc-khichdi"),
      byId("cat-coconut"),
      byId("cat-oranges"),
      byId("cat-electral"),
      byId("cat-almonds"),
    ],
  },
  protein: {
    key: "protein",
    label: "High-Protein",
    shortLabel: "High-Protein (₹549)",
    priceLabel: "₹549",
    emoji: "💪",
    title: "High-Protein Study Grind",
    subtitle: "Requested a 5-item High-Protein Study Grind Box.",
    mcpSourceLabel: "Protein Chef Campus + Instamart Pod #14",
    bonusAmount: 50,
    items: [
      byId("cat-pr-bowl"),
      byId("cat-eggs"),
      byId("cat-pb"),
      byId("cat-shake"),
      byId("cat-berries"),
    ],
  },
  celebration: {
    key: "celebration",
    label: "Dineout Pass",
    shortLabel: "Dineout Pass (₹600)",
    priceLabel: "₹600",
    emoji: "🎉",
    title: "Post-Exam Dineout Pass",
    subtitle: "Requested a locked Post-Exam Dineout Pass at verified campus cafes.",
    mcpSourceLabel: "Verified Campus Cafes (Swiggy Dineout)",
    bonusAmount: 75,
    items: [byId("cat-do-bistro"), byId("cat-do-pizza"), byId("cat-do-waffle")],
  },
};

export function normalizeGoalType(goal?: string | null): GoalType {
  if (goal === "recovery" || goal === "protein" || goal === "celebration" || goal === "exam_fuel") {
    return goal;
  }
  if (goal === "dineout") return "celebration";
  return "exam_fuel";
}

export function computeDropEconomics(
  items: Array<{ price: number; mrp?: number; proteinGrams: number; calories: number; vertical: string; included?: boolean }>,
  isFiveDayPass: boolean
) {
  const activeItems = items.filter((i) => i.included !== false);
  const baseTotal = activeItems.reduce((sum, item) => sum + item.price, 0);
  const baseMrp = activeItems.reduce(
    (sum, item) => sum + (item.mrp && item.mrp > item.price ? item.mrp : Math.round(item.price * 1.15)),
    0
  );
  const totalProtein = activeItems.reduce((sum, item) => sum + (item.proteinGrams || 0), 0);
  const totalCalories = activeItems.reduce((sum, item) => sum + (item.calories || 0), 0);

  const finalTotal = isFiveDayPass ? Math.round(baseTotal * 2.65) : baseTotal;
  const finalMrp = isFiveDayPass ? Math.round(baseMrp * 3.0) : baseMrp;

  const verticals = new Set(activeItems.map((i) => i.vertical));
  const verticalCount = Math.max(1, verticals.size);
  const verticalNames =
    Array.from(verticals)
      .map((v) => (v === "INSTAMART" ? "IM" : v === "FOOD" ? "Food" : "Dineout"))
      .join("+") || "Food";

  const dineCashCost = isFiveDayPass ? 75 : 30;
  const grossRevenue = Math.round(finalTotal * 0.24);
  const netRiderCost = verticalCount > 1 ? 26 : 18;
  const netMargin = Math.max(18, grossRevenue - netRiderCost - Math.round(dineCashCost * 0.5));
  const dineCashBonus = isFiveDayPass ? 100 : 40;

  return {
    baseTotal,
    finalTotal,
    finalMrp,
    totalProtein,
    totalCalories,
    verticalCount,
    verticalNames,
    dineCashCost,
    dineCashBonus,
    netMargin,
  };
}
