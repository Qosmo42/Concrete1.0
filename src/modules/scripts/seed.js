import { connectDatabases, disconnectDatabases } from "../config/db.js";
import { initAuth, getAuth } from "../config/auth.js";
import { env } from "../config/env.js";
import { User } from "../modules/user/user.model.js";
import { Crop } from "../modules/crop/crop.model.js";
import { Batch } from "../modules/batch/batch.model.js";
import { Order } from "../modules/order/order.model.js";
import { Payment } from "../modules/payment/payment.model.js";

const DEMO_PASSWORD = "Demo@123";

const accounts = [
  { name: "KrishiHaat Admin", email: "admin@krishihaat.test", role: "admin", district: "Dhaka", phone: "01700000001" },
  { name: "Karim Uddin", email: "operator1@krishihaat.test", role: "operator", isVerified: true, district: "Rajshahi", phone: "01700000002", farmName: "Barind Mango Growers", address: "Bonpara, Natore" },
  { name: "Sharmin Akter", email: "operator2@krishihaat.test", role: "operator", isVerified: true, district: "Khulna", phone: "01700000003", farmName: "Sundarbans Honey Collective", address: "Satkhira Sadar, Satkhira" },
  { name: "Rahim Farmer", email: "operator3@krishihaat.test", role: "operator", isVerified: false, district: "Sylhet", phone: "01700000004", farmName: "Sylhet Aromatic Rice Group", address: "Bishwanath, Sylhet" },
  { name: "Tanjina Rahman", email: "buyer@krishihaat.test", role: "user", district: "Dhaka", phone: "01700000005", address: "12 Green Road, Dhaka" },
  { name: "Arif Hasan", email: "buyer2@krishihaat.test", role: "user", district: "Chattogram", phone: "01700000006", address: "7 Marine Drive, Chattogram" },
];

const crops = [
  ["Himsagar Mango", "Fruit", "May to July", "Sweet, fibreless mango from the Rajshahi belt.", "products/mango.jpg"],
  ["Khirsapati Lychee", "Fruit", "June to July", "Aromatic, juicy lychee picked at peak ripeness.", "products/lychee.jpg"],
  ["Thai Guava", "Fruit", "June to August", "Crunchy pink-flesh guava, naturally sweet and rich in vitamin C.", "products/guava.jpg"],
  ["Honey Queen Pineapple", "Fruit", "May to July", "Golden, low-acid pineapple from Tangail plots.", "products/pineapple.jpg"],
  ["Chinigura Rice", "Rice & Grain", "November to January", "Fine aromatic rice, aged and carefully milled.", "products/rice.jpg"],
  ["Sundarbans Honey", "Honey & Dairy", "March to May", "Raw forest honey collected by registered beekeepers.", "products/honey.jpg"],
  ["Pabna Fresh Cow Milk", "Honey & Dairy", "Year-round", "Same-day collected cow milk from smallholder farms.", "products/milk.jpg"],
  ["Padma River Fish", "Fish", "August to October", "Freshwater catch from the Padma floodplains.", "products/fish.jpg"],
  ["BARI Tomato", "Vegetable", "December to March", "Firm, sun-ripened tomatoes from cooperative farms.", "products/tomato.jpg"],
  ["Singnath Brinjal", "Vegetable", "Year-round", "Glossy purple brinjal, tender and mildly sweet.", "products/brinjal.jpg"],
  ["Lalmonirhat Potato", "Vegetable", "February to April", "Sturdy local potato, ideal for everyday cooking.", "products/potato.jpg"],
  ["Cumilla Ginger", "Spice", "January to March", "Pungent, high-oil ginger from Cumilla fields.", "products/ginger.jpg"],
  ["Bogura Green Chilli", "Spice", "December to April", "Fresh green chillies with a sharp, clean heat.", "products/chilli.jpg"],
].map(([name, category, season, description, file]) => ({
  name, category, season, description, image: `/images/${file}`, isActive: true,
}));

function daysFromNow(days) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return date;
}

function daysAgo(days) {
  return daysFromNow(-days);
}

async function ensureAccounts() {
  for (const account of accounts) {
    let exists = await User.exists({ email: account.email });
    if (!exists) {
      try {
        await getAuth().api.signUpEmail({
          body: {
            name: account.name,
            email: account.email,
            password: DEMO_PASSWORD,
            role: ["operator", "admin"].includes(account.role) ? account.role : "user",
            phone: account.phone,
            district: account.district,
            address: account.address || "",
            farmName: account.farmName || "",
          },
          headers: new Headers({ origin: env.betterAuthUrl }),
        });
      } catch (error) {
        if (!/already exists|duplicate/i.test(error.message || "")) throw error;
      }
    }
    await User.updateOne(
      { email: account.email },
      {
        $set: {
          name: account.name,
          role: account.role,
          phone: account.phone,
          district: account.district,
          address: account.address || "",
          farmName: account.farmName || "",
          isVerified: Boolean(account.isVerified),
          image: "",
        },
      },
    );
  }
}

async function ensureCrops() {
  for (const crop of crops) {
    await Crop.updateOne({ name: crop.name }, { $set: crop, $setOnInsert: { createdAt: new Date() } }, { upsert: true });
  }
}

function batchTemplate(cropName, overrides = {}) {
  const crop = crops.find((item) => item.name === cropName);
  const operator = accounts.find((item) => item.email === overrides.operatorEmail);
  return {
    cropId: null,
    cropName: crop.name,
    category: crop.category,
    title: `${crop.name} — ${overrides.district || "Rajshahi"} early harvest`,
    description: `Hand-picked ${crop.name.toLowerCase()} from a verified grower group. Graded, packed and reserved before it leaves the field.`,
    image: overrides.image || crop.image,
    district: overrides.district || "Rajshahi",
    harvestDate: daysFromNow(overrides.harvestInDays ?? 21),
    totalKg: overrides.totalKg || 1000,
    availableKg: overrides.availableKg ?? (overrides.totalKg || 1000),
    pricePerKg: overrides.pricePerKg || 120,
    minOrderKg: overrides.minOrderKg || 5,
    deliveryCharge: overrides.deliveryCharge ?? 60,
    status: overrides.status || "open",
    operatorName: operator.name,
    operatorEmail: operator.email,
    farmName: operator.farmName,
  };
}

async function ensureBatches() {
  const op1 = "operator1@krishihaat.test";
  const op2 = "operator2@krishihaat.test";

  // Every batch gets its own distinct photo (and none reuse the crop catalogue
  // image), so cards, detail pages and order history never show duplicates.
  const templates = [
    batchTemplate("Himsagar Mango", { operatorEmail: op1, district: "Rajshahi", totalKg: 2000, availableKg: 780, pricePerKg: 120, harvestInDays: 18, image: "/images/batches/mango-rajshahi.jpg" }),
    batchTemplate("Himsagar Mango", { operatorEmail: op1, district: "Chapai Nawabganj", totalKg: 1500, availableKg: 0, pricePerKg: 135, harvestInDays: 12, image: "/images/batches/mango-chapai-nawabganj.jpg" }),
    batchTemplate("Khirsapati Lychee", { operatorEmail: op1, district: "Naogaon", totalKg: 900, availableKg: 450, pricePerKg: 180, harvestInDays: 15, image: "/images/batches/lychee-naogaon.jpg" }),
    batchTemplate("Chinigura Rice", { operatorEmail: op1, district: "Natore", totalKg: 3000, availableKg: 1600, pricePerKg: 95, harvestInDays: 40, image: "/images/batches/rice-natore.jpg" }),
    batchTemplate("Sundarbans Honey", { operatorEmail: op2, district: "Satkhira", totalKg: 600, availableKg: 300, pricePerKg: 420, harvestInDays: 25, image: "/images/batches/honey-satkhira.jpg" }),
    batchTemplate("Padma River Fish", { operatorEmail: op2, district: "Rajbari", totalKg: 400, availableKg: 120, pricePerKg: 320, minOrderKg: 2, harvestInDays: 9, image: "/images/batches/fish-rajbari.jpg" }),
    batchTemplate("Cumilla Ginger", { operatorEmail: op1, district: "Comilla", totalKg: 800, availableKg: 250, pricePerKg: 150, harvestInDays: 30, image: "/images/batches/ginger-comilla.jpg" }),
    batchTemplate("BARI Tomato", { operatorEmail: op2, district: "Khulna", totalKg: 1200, availableKg: 100, pricePerKg: 45, status: "dispatched", harvestInDays: -2, image: "/images/batches/tomato-khulna.jpg" }),
    batchTemplate("Lalmonirhat Potato", { operatorEmail: op1, district: "Lalmonirhat", totalKg: 2500, availableKg: 0, pricePerKg: 38, status: "delivered", harvestInDays: -14, image: "/images/batches/potato-lalmonirhat.jpg" }),
    batchTemplate("Chinigura Rice", { operatorEmail: op1, district: "Naogaon", totalKg: 1000, availableKg: 600, pricePerKg: 92, status: "cancelled", harvestInDays: 5, image: "/images/batches/rice-naogaon.jpg" }),
    batchTemplate("Sundarbans Honey", { operatorEmail: op2, district: "Khulna", totalKg: 500, availableKg: 180, pricePerKg: 390, harvestInDays: 33, image: "/images/batches/honey-khulna.jpg" }),
    batchTemplate("Padma River Fish", { operatorEmail: op2, district: "Faridpur", totalKg: 350, availableKg: 60, pricePerKg: 340, status: "dispatched", harvestInDays: -1, image: "/images/batches/fish-faridpur.jpg" }),
    batchTemplate("Thai Guava", { operatorEmail: op2, district: "Tangail", totalKg: 800, availableKg: 320, pricePerKg: 110, harvestInDays: 14, image: "/images/batches/guava-tangail.jpg" }),
    batchTemplate("Thai Guava", { operatorEmail: op2, district: "Jashore", totalKg: 600, availableKg: 0, pricePerKg: 105, harvestInDays: 10, image: "/images/batches/guava-jashore.jpg" }),
    batchTemplate("Honey Queen Pineapple", { operatorEmail: op1, district: "Tangail", totalKg: 700, availableKg: 280, pricePerKg: 140, harvestInDays: 16, image: "/images/batches/pineapple-tangail.jpg" }),
    batchTemplate("Honey Queen Pineapple", { operatorEmail: op1, district: "Chapai Nawabganj", totalKg: 500, availableKg: 150, pricePerKg: 130, harvestInDays: 20, image: "/images/batches/pineapple-chapai-nawabganj.jpg" }),
    batchTemplate("Singnath Brinjal", { operatorEmail: op2, district: "Gazipur", totalKg: 900, availableKg: 340, pricePerKg: 55, harvestInDays: 8, image: "/images/batches/brinjal-gazipur.jpg" }),
    batchTemplate("Singnath Brinjal", { operatorEmail: op1, district: "Natore", totalKg: 700, availableKg: 0, pricePerKg: 52, status: "delivered", harvestInDays: -7, image: "/images/batches/brinjal-natore.jpg" }),
    batchTemplate("Bogura Green Chilli", { operatorEmail: op1, district: "Bogra", totalKg: 400, availableKg: 180, pricePerKg: 180, minOrderKg: 2, harvestInDays: 11, image: "/images/batches/chilli-bogra.jpg" }),
    batchTemplate("Bogura Green Chilli", { operatorEmail: op1, district: "Rangpur", totalKg: 300, availableKg: 90, pricePerKg: 165, minOrderKg: 2, harvestInDays: 19, image: "/images/batches/chilli-rangpur.jpg" }),
    batchTemplate("Pabna Fresh Cow Milk", { operatorEmail: op2, district: "Pabna", totalKg: 500, availableKg: 220, pricePerKg: 85, harvestInDays: 3, image: "/images/batches/milk-pabna.jpg" }),
    batchTemplate("Pabna Fresh Cow Milk", { operatorEmail: op2, district: "Sirajganj", totalKg: 650, availableKg: 410, pricePerKg: 80, harvestInDays: 5, image: "/images/batches/milk-sirajganj.jpg" }),
    batchTemplate("BARI Tomato", { operatorEmail: op2, district: "Gazipur", totalKg: 1000, availableKg: 520, pricePerKg: 48, harvestInDays: 7, image: "/images/batches/tomato-gazipur.jpg" }),
    batchTemplate("Lalmonirhat Potato", { operatorEmail: op1, district: "Rangpur", totalKg: 2000, availableKg: 1150, pricePerKg: 40, harvestInDays: 21, image: "/images/batches/potato-rangpur.jpg" }),
  ];

  const saved = [];
  for (const [index, template] of templates.entries()) {
    const crop = await Crop.findOne({ name: template.cropName }).lean();
    const batch = {
      ...template,
      cropId: crop._id,
      harvestDate: template.status === "open" ? template.harvestDate : daysAgo(3 + index),
      title: `${template.title} #${index + 1}`,
    };
    const existing = await Batch.findOne({ title: batch.title });
    if (existing) {
      // Keep demo photos current when re-seeding (e.g. the SVG -> real photo swap).
      if (existing.image !== batch.image || String(existing.cropId) !== String(batch.cropId)) {
        await Batch.updateOne(
          { _id: existing._id },
          { $set: { image: batch.image, cropId: batch.cropId } },
        );
        existing.image = batch.image;
      }
      saved.push(existing);
    } else {
      saved.push(await Batch.create(batch));
    }
  }

  // Backfill order thumbnails so history pages show the same photo as the batch card.
  for (const batch of saved) {
    await Order.updateMany({ batchId: batch._id }, { $set: { image: batch.image } });
  }
  return saved;
}

async function ensureOrdersAndPayments(batches) {
  const buyers = await User.find({ role: "user" }).lean();
  const buyer = buyers[0];
  if (!buyer) return;

  const paidScenarios = [
    { batchIndex: 0, kg: 20, status: "confirmed", paymentStatus: "paid", days: 2 },
    { batchIndex: 0, kg: 35, status: "confirmed", paymentStatus: "paid", days: 1 },
    { batchIndex: 2, kg: 10, status: "confirmed", paymentStatus: "paid", days: 3 },
    { batchIndex: 4, kg: 5, status: "confirmed", paymentStatus: "paid", days: 4 },
    { batchIndex: 7, kg: 15, status: "dispatched", paymentStatus: "paid", days: 8 },
    { batchIndex: 8, kg: 25, status: "delivered", paymentStatus: "paid", days: 20 },
    { batchIndex: 11, kg: 8, status: "dispatched", paymentStatus: "paid", days: 6 },
    { batchIndex: 1, kg: 12, status: "failed", paymentStatus: "unpaid", days: 2 },
    { batchIndex: 12, kg: 15, status: "confirmed", paymentStatus: "paid", days: 1 },
    { batchIndex: 14, kg: 20, status: "confirmed", paymentStatus: "paid", days: 2 },
    { batchIndex: 16, kg: 10, status: "confirmed", paymentStatus: "paid", days: 3 },
    { batchIndex: 18, kg: 8, status: "confirmed", paymentStatus: "paid", days: 1 },
    { batchIndex: 20, kg: 5, status: "confirmed", paymentStatus: "paid", days: 1 },
    { batchIndex: 22, kg: 25, status: "confirmed", paymentStatus: "paid", days: 2 },
    { batchIndex: 17, kg: 12, status: "delivered", paymentStatus: "paid", days: 15 },
    { batchIndex: 13, kg: 10, status: "failed", paymentStatus: "unpaid", days: 1 },
  ];

  for (const [index, scenario] of paidScenarios.entries()) {
    const batch = batches[scenario.batchIndex];
    const tranId = `SEEDKH${String(index + 1).padStart(4, "0")}`;
    if (await Order.exists({ tranId })) continue;

    const order = await Order.create({
      batchId: batch._id,
      batchTitle: batch.title,
      cropName: batch.cropName,
      image: batch.image,
      harvestDate: batch.harvestDate,
      operatorEmail: batch.operatorEmail,
      farmName: batch.farmName,
      buyerName: buyer.name,
      buyerEmail: buyer.email,
      buyerPhone: buyer.phone || "01700000005",
      deliveryAddress: buyer.address || "Dhaka",
      deliveryDistrict: buyer.district || "Dhaka",
      quantityKg: scenario.kg,
      pricePerKg: batch.pricePerKg,
      deliveryCharge: batch.deliveryCharge,
      totalAmount: scenario.kg * batch.pricePerKg + batch.deliveryCharge,
      status: scenario.status,
      paymentStatus: scenario.paymentStatus,
      tranId,
      createdAt: daysAgo(scenario.days),
    });

    const isPaid = scenario.paymentStatus === "paid";
    await Payment.create({
      orderId: order._id,
      batchId: batch._id,
      tranId,
      valId: isPaid ? `SEEDVAL${index + 1}` : "",
      amount: order.totalAmount,
      currency: "BDT",
      status: isPaid ? "VALID" : "FAILED",
      cardType: isPaid ? "bKash" : "",
      buyerEmail: buyer.email,
      operatorEmail: batch.operatorEmail,
      cropName: batch.cropName,
      createdAt: daysAgo(scenario.days),
    });
  }
}

async function main() {
  await connectDatabases();
  initAuth();
  await ensureAccounts();
  await ensureCrops();
  const batches = await ensureBatches();
  await ensureOrdersAndPayments(batches);

  console.info("[seed] demo data ready");
  console.info(`  admin:    ${accounts[0].email} / ${DEMO_PASSWORD}`);
  console.info(`  operator: ${accounts[1].email} / ${DEMO_PASSWORD}`);
  console.info(`  buyer:    ${accounts[4].email} / ${DEMO_PASSWORD}`);
  await disconnectDatabases();
}

main().catch(async (error) => {
  console.error("[seed] failed:", error);
  await disconnectDatabases().catch(() => {});
  process.exit(1);
});
