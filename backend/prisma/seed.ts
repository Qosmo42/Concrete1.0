import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  console.log("Seeding ShopAI database...");

  const passwordHash = await bcrypt.hash("Password123!", 10);

  const seller = await prisma.user.upsert({
    where: { email: "seller@shopai.dev" },
    update: {},
    create: {
      name: "Habibur Store Admin",
      email: "seller@shopai.dev",
      passwordHash,
      role: "SELLER",
      shippingAddress: "100 Innovation Way, Tech Park",
    },
  });

  const alice = await prisma.user.upsert({
    where: { email: "alice@shopai.dev" },
    update: {},
    create: {
      name: "Alice Customer",
      email: "alice@shopai.dev",
      passwordHash,
      role: "CUSTOMER",
      shippingAddress: "42 University Ave, Apt 3B",
    },
  });

  await prisma.user.upsert({
    where: { email: "bob@shopai.dev" },
    update: {},
    create: {
      name: "Bob Shopper",
      email: "bob@shopai.dev",
      passwordHash,
      role: "CUSTOMER",
      shippingAddress: "88 Campus Drive, Suite 12",
    },
  });

  const sampleProducts = [
    {
      title: "AeroSound Pro ANC Headphones",
      slug: "aerosound-pro-anc-headphones",
      description:
        "Hybrid active noise-cancelling over-ear headphones with 45-hour battery life, multipoint Bluetooth 5.3, and studio-grade 40mm drivers.",
      price: 219.99,
      category: "Audio",
      imageUrl: "https://images.unsplash.com/photo-1505740420928-5e560c06d30e?w=800&q=80",
      stock: 24,
      rating: 4.8,
      reviewCount: 142,
    },
    {
      title: "KeyCraft 75% Wireless Mechanical Keyboard",
      slug: "keycraft-75-wireless-mechanical-keyboard",
      description:
        "Hot-swappable gasket-mounted mechanical keyboard with tactile switches, aluminum top frame, RGB backlight, and tri-mode wireless connectivity.",
      price: 139.0,
      category: "Electronics",
      imageUrl: "https://images.unsplash.com/photo-1587829741301-dc798b83add3?w=800&q=80",
      stock: 18,
      rating: 4.7,
      reviewCount: 89,
    },
    {
      title: "PulseFit Ultra AMOLED Smartwatch",
      slug: "pulsefit-ultra-amoled-smartwatch",
      description:
        "Lightweight titanium-bezel fitness smartwatch featuring dual-band GPS, continuous heart-rate & sleep analytics, and 10-day battery endurance.",
      price: 179.5,
      category: "Wearables",
      imageUrl: "https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=800&q=80",
      stock: 31,
      rating: 4.6,
      reviewCount: 204,
    },
    {
      title: "LumiDesk Ergonomic Monitor Light Bar",
      slug: "lumidesk-ergonomic-monitor-light-bar",
      description:
        "Asymmetric optical LED monitor lamp that eliminates screen glare, includes wireless rotary dimmer puck and adjustable 2700K-6500K color temperature.",
      price: 64.99,
      category: "Home Office",
      imageUrl: "https://images.unsplash.com/photo-1507473885765-e6ed057f782c?w=800&q=80",
      stock: 42,
      rating: 4.9,
      reviewCount: 67,
    },
    {
      title: "VoltCore 100W GaN USB-C Charger",
      slug: "voltcore-100w-gan-usb-c-charger",
      description:
        "Compact 4-port Gallium Nitride fast charger capable of powering a laptop, tablet, and two phones simultaneously with smart thermal protection.",
      price: 49.99,
      category: "Accessories",
      imageUrl: "https://images.unsplash.com/photo-1583863788434-e58a36330cf0?w=800&q=80",
      stock: 55,
      rating: 4.5,
      reviewCount: 118,
    },
    {
      title: "StudioView 4K UltraSharp Webcam",
      slug: "studioview-4k-ultrasharp-webcam",
      description:
        "Sony STARVIS 4K HDR webcam with AI auto-framing, dual beamforming noise-reducing microphones, and integrated magnetic privacy shutter.",
      price: 129.99,
      category: "Electronics",
      imageUrl: "https://images.unsplash.com/photo-1587826080692-f439cd0b70da?w=800&q=80",
      stock: 15,
      rating: 4.4,
      reviewCount: 53,
    },
  ];

  for (const product of sampleProducts) {
    await prisma.product.upsert({
      where: { slug: product.slug },
      update: {},
      create: {
        ...product,
        sellerId: seller.id,
      },
    });
  }

  const existingWelcome = await prisma.message.findFirst({
    where: { roomId: "support-general" },
  });

  if (!existingWelcome) {
    await prisma.message.createMany({
      data: [
        {
          roomId: "support-general",
          senderId: seller.id,
          content: "Welcome to ShopAI Support! Ask us anything about products or orders.",
        },
        {
          roomId: "support-general",
          senderId: alice.id,
          content: "Hi! Do the AeroSound Pro headphones support USB-C audio as well?",
        },
      ],
    });
  }

  console.log("Seed completed: 1 seller, 2 customers, 6 products, starter chat messages.");
}

main()
  .catch((err) => {
    console.error("Seed failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
