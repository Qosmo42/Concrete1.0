import { Payment } from "./payment.model.js";
import { Crop } from "../crop/crop.model.js";

export async function myPayments(email) {
  return Payment.find({ buyerEmail: email.toLowerCase() }).sort({ createdAt: -1 }).lean();
}

export async function allPayments(status) {
  const filter = status ? { status } : {};
  return Payment.find(filter).sort({ createdAt: -1 }).lean();
}

export async function revenueTotal() {
  const [result] = await Payment.aggregate([
    { $match: { status: "VALID" } },
    { $group: { _id: null, revenue: { $sum: "$amount" } } },
  ]);
  return result?.revenue || 0;
}

/** Revenue grouped by crop category, used by the admin overview chart. */
export async function revenueByCategory() {
  const rows = await Payment.aggregate([
    { $match: { status: "VALID" } },
    { $group: { _id: "$cropName", revenue: { $sum: "$amount" } } },
  ]);
  const crops = await Crop.find().select("name category").lean();
  const categoryByName = new Map(crops.map((crop) => [crop.name, crop.category]));
  const totals = new Map();

  for (const row of rows) {
    const category = categoryByName.get(row._id) || "Other";
    totals.set(category, (totals.get(category) || 0) + row.revenue);
  }

  return [...totals.entries()]
    .map(([category, revenue]) => ({ category, revenue }))
    .sort((a, b) => b.revenue - a.revenue);
}

export async function ordersPerMonth() {
  const { Order } = await import("../order/order.model.js");
  return Order.aggregate([
    {
      $group: {
        _id: { year: { $year: "$createdAt" }, month: { $month: "$createdAt" } },
        orders: { $sum: 1 },
      },
    },
    { $sort: { "_id.year": 1, "_id.month": 1 } },
    {
      $project: {
        _id: 0,
        label: { $concat: [{ $toString: "$_id.year" }, "-", { $toString: "$_id.month" }] },
        orders: 1,
      },
    },
  ]);
}
