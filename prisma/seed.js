const { PrismaClient } = require("@prisma/client");

const prisma = new PrismaClient();
const categories = [
  { key: "electronics", name: "Electronics", nameAr: "إلكترونيات" },
  { key: "groceries", name: "Groceries", nameAr: "مواد غذائية" },
  { key: "home", name: "Home & Kitchen", nameAr: "المنزل والمطبخ" },
  { key: "personal-care", name: "Personal Care", nameAr: "العناية الشخصية" },
  { key: "stationery", name: "Stationery", nameAr: "قرطاسية" },
];

const products = [
  ["Wireless mouse", "فأرة لاسلكية", "NQ-ELE-001", "7290010001001", 4990, 18, "electronics"],
  ["USB-C charger", "شاحن USB-C", "NQ-ELE-002", "7290010001002", 8990, 12, "electronics"],
  ["Bluetooth speaker", "مكبر صوت بلوتوث", "NQ-ELE-003", "7290010001003", 15900, 7, "electronics"],
  ["USB flash drive 64GB", "ذاكرة USB سعة 64 جيجابايت", "NQ-ELE-004", "7290010001004", 4290, 24, "electronics"],
  ["HDMI cable", "كابل HDMI", "NQ-ELE-005", null, 2990, 30, "electronics"],
  ["Arabica coffee 250g", "قهوة أرابيكا ٢٥٠ غ", "NQ-GRO-001", "7290010002001", 3490, 22, "groceries"],
  ["Green tea 20 bags", "شاي أخضر ٢٠ كيساً", "NQ-GRO-002", "7290010002002", 1890, 35, "groceries"],
  ["Olive oil 500ml", "زيت زيتون ٥٠٠ مل", "NQ-GRO-003", "7290010002003", 4290, 16, "groceries"],
  ["Dark chocolate 100g", "شوكولاتة داكنة ١٠٠ غ", "NQ-GRO-004", null, 1290, 40, "groceries"],
  ["Sparkling water 1L", "مياه فوارة ١ لتر", "NQ-GRO-005", "7290010002005", 590, 48, "groceries"],
  ["Ceramic mug", "كوب خزفي", "NQ-HOM-001", "7290010003001", 2490, 20, "home"],
  ["Glass food container", "وعاء طعام زجاجي", "NQ-HOM-002", "7290010003002", 3290, 14, "home"],
  ["Kitchen towel set", "طقم مناشف مطبخ", "NQ-HOM-003", null, 1990, 26, "home"],
  ["Reusable water bottle", "قارورة ماء قابلة لإعادة الاستخدام", "NQ-HOM-004", "7290010003004", 3790, 11, "home"],
  ["LED desk lamp", "مصباح مكتب LED", "NQ-HOM-005", "7290010003005", 6990, 8, "home"],
  ["Hand soap 300ml", "صابون يدين ٣٠٠ مل", "NQ-CARE-001", "7290010004001", 1190, 32, "personal-care"],
  ["Shampoo 400ml", "شامبو ٤٠٠ مل", "NQ-CARE-002", "7290010004002", 2590, 17, "personal-care"],
  ["Toothbrush soft", "فرشاة أسنان ناعمة", "NQ-CARE-003", null, 990, 28, "personal-care"],
  ["A5 notebook", "دفتر A5", "NQ-STA-001", "7290010005001", 1590, 45, "stationery"],
  ["Ballpoint pen 3-pack", "طقم ٣ أقلام حبر", "NQ-STA-002", "7290010005002", 890, 50, "stationery"],
];

async function seed() {
  if (process.env.NODE_ENV === "production")
    throw new Error("Development seed is disabled in production.");

  const databaseUrl = new URL(process.env.DATABASE_URL || "");
  if (
    databaseUrl.protocol !== "postgresql:" ||
    databaseUrl.hostname !== "127.0.0.1" ||
    databaseUrl.port !== "55433" ||
    databaseUrl.pathname !== "/noqta_dev"
  ) {
    throw new Error("Seed is restricted to the dedicated local noqta_dev database.");
  }

  const categoryIds = new Map();
  for (const category of categories) {
    const saved = await prisma.category.upsert({
      where: { nameNormalized: category.key },
      create: {
        name: category.name,
        nameAr: category.nameAr,
        nameNormalized: category.key,
      },
      update: {
        name: category.name,
        nameAr: category.nameAr,
      },
    });
    categoryIds.set(category.key, saved.id);
  }

  for (const [name, nameAr, sku, barcode, priceMinor, stockQuantity, categoryKey] of products) {
    await prisma.product.upsert({
      where: { sku },
      create: {
        name,
        nameAr,
        sku,
        barcode,
        description: null,
        priceMinor,
        stockQuantity,
        categoryId: categoryIds.get(categoryKey),
      },
      update: {
        name,
        nameAr,
        barcode,
        priceMinor,
        stockQuantity,
        categoryId: categoryIds.get(categoryKey),
        isActive: true,
      },
    });
  }

  console.info("Development seed ensured 5 categories and 20 products; no sales were created.");
}

seed()
  .catch((error) => {
    console.error("Development seed failed.", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
