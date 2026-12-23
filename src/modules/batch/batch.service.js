import { Batch } from "./batch.model.js";
import { Order } from "../order/order.model.js";
import { Payment } from "../payment/payment.model.js";
import { requireActiveCrop } from "../crop/crop.service.js";
import { badRequest, forbidden, notFound } from "../../utils/ApiError.js";
import { escapeRegex } from "../../utils/http.js";

export const SORT_OPTIONS = {
  "price-asc": { pricePerKg: 1 },
  "price-desc": { pricePerKg: -1 },
  "harvest-asc": { harvestDate: 1 },
  newest: { createdAt: -1 },
};

export function buildBrowseQuery({ search, category, district } = {}) {
  const query = { status: "open" };
  if (search) {
    const pattern = escapeRegex(search);
    query.$or = [
      { title: { $regex: pattern, $options: "i" } },
      { cropName: { $regex: pattern, $options: "i" } },
    ];
  }
  if (category) query.category = category;
  if (district) query.district = district;
  return query;
}

export async function browseBatches({ search, category, district, sort = "newest", page = 1, limit = 9 }) {
  const query = buildBrowseQuery({ search, category, district });
  const sortBy = SORT_OPTIONS[sort] || SORT_OPTIONS.newest;
  const safeLimit = Math.min(Math.max(Number(limit) || 9, 1), 50);
  const safePage = Math.max(Number(page) || 1, 1);

  const [batches, total] = await Promise.all([
    Batch.find(query)
      .sort(sortBy)
      .skip((safePage - 1) * safeLimit)
      .limit(safeLimit)
      .lean(),
    Batch.countDocuments(query),
  ]);

  return {
    batches,
    total,
    page: safePage,
    limit: safeLimit,
    totalPages: Math.ceil(total / safeLimit),
  };
}

export async function latestOpenBatches(limit = 6) {
  return Batch.find({ status: "open", availableKg: { $gt: 0 } })
    .sort({ createdAt: -1 })
    .limit(limit)
    .lean();
}

export async function getBatch(id) {
  const batch = await Batch.findById(id).lean();
  if (!batch) throw notFound("Harvest batch not found");
  return batch;
}

async function assertOwner(batch, email) {
  if (batch.operatorEmail !== email.toLowerCase()) {
    throw forbidden("You can only manage your own batches");
  }
}

export async function listMyBatches(email) {
  return Batch.find({ operatorEmail: email.toLowerCase() }).sort({ createdAt: -1 }).lean();
}

export async function createBatch(operator, input) {
  const crop = await requireActiveCrop(input.cropId);
  if (new Date(input.harvestDate) <= new Date()) {
    throw badRequest("Harvest date must be in the future");
  }
  if (input.minOrderKg > input.totalKg) {
    throw badRequest("Minimum order cannot be larger than total kg");
  }

  return Batch.create({
    ...input,
    cropName: crop.name,
    category: crop.category,
    availableKg: input.totalKg,
    status: "open",
    operatorName: operator.name,
    operatorEmail: operator.email.toLowerCase(),
    farmName: operator.farmName || "Independent farm",
  });
}

export async function updateBatch(id, email, input) {
  const existing = await getBatch(id);
  await assertOwner(existing, email);
  if (existing.status !== "open") throw badRequest("Only open batches can be edited");

  const soldKg = existing.totalKg - existing.availableKg;
  const nextTotalKg = input.totalKg ?? existing.totalKg;
  if (nextTotalKg < soldKg) {
    throw badRequest(`Total kg cannot be lower than the ${soldKg} kg already sold`);
  }
  const minOrderKg = input.minOrderKg ?? existing.minOrderKg;
  if (minOrderKg > nextTotalKg - soldKg) {
    throw badRequest("Minimum order cannot be larger than the remaining kg");
  }

  let cropName = existing.cropName;
  let category = existing.category;
  if (input.cropId && String(input.cropId) !== String(existing.cropId)) {
    const crop = await requireActiveCrop(input.cropId);
    cropName = crop.name;
    category = crop.category;
  }

  const updated = await Batch.findByIdAndUpdate(
    id,
    {
      $set: {
        ...input,
        cropName,
        category,
        totalKg: nextTotalKg,
        availableKg: nextTotalKg - soldKg,
        minOrderKg,
      },
    },
    { new: true, runValidators: true },
  ).lean();

  return updated;
}

export async function deleteBatch(id, email) {
  const batch = await getBatch(id);
  await assertOwner(batch, email);
  if (batch.status !== "open") throw badRequest("Only open batches can be deleted");

  const paidOrders = await Order.countDocuments({
    batchId: batch._id,
    $or: [{ status: "confirmed" }, { paymentStatus: "paid" }],
  });
  if (paidOrders > 0) {
    throw badRequest("This batch has paid orders and cannot be deleted");
  }

  await Order.deleteMany({ batchId: batch._id });
  await Batch.findByIdAndDelete(id);
  return batch;
}

const TRANSITIONS = {
  open: ["dispatched", "cancelled"],
  dispatched: ["delivered"],
  delivered: [],
  cancelled: [],
};

export async function changeBatchStatus(id, email, target) {
  const batch = await getBatch(id);
  await assertOwner(batch, email);

  if (!TRANSITIONS[batch.status]?.includes(target)) {
    throw badRequest(`Cannot change ${batch.status} to ${target}`);
  }

  if (target === "dispatched") {
    await Order.updateMany(
      { batchId: batch._id, status: "confirmed" },
      { $set: { status: "dispatched" } },
    );
  } else if (target === "cancelled") {
    await Order.updateMany(
      { batchId: batch._id, status: "confirmed" },
      { $set: { status: "cancelled", paymentStatus: "refund_pending" } },
    );
  } else if (target === "delivered") {
    await Order.updateMany(
      { batchId: batch._id, status: "dispatched" },
      { $set: { status: "delivered" } },
    );
  }

  const updated = await Batch.findByIdAndUpdate(id, { $set: { status: target } }, { new: true }).lean();
  return updated;
}

export async function getBatchOrders(id, email) {
  const batch = await getBatch(id);
  await assertOwner(batch, email);

  const [orders, summary] = await Promise.all([
    Order.find({ batchId: batch._id }).sort({ createdAt: -1 }).lean(),
    Order.aggregate([
      { $match: { batchId: batch._id } },
      {
        $group: {
          _id: null,
          totalOrders: { $sum: 1 },
          totalKgSold: { $sum: "$quantityKg" },
          revenue: {
            $sum: { $cond: [{ $eq: ["$paymentStatus", "paid"] }, "$totalAmount", 0] },
          },
        },
      },
    ]),
  ]);

  return {
    batch,
    orders,
    summary: {
      totalOrders: summary[0]?.totalOrders || 0,
      totalKgSold: summary[0]?.totalKgSold || 0,
      kgLeft: batch.availableKg,
      revenue: summary[0]?.revenue || 0,
    },
  };
}

export async function operatorStats(email) {
  const normalized = email.toLowerCase();
  const [batchStats] = await Batch.aggregate([
    { $match: { operatorEmail: normalized } },
    {
      $group: {
        _id: null,
        totalBatches: { $sum: 1 },
        openBatches: { $sum: { $cond: [{ $eq: ["$status", "open"] }, 1, 0] } },
        totalKgSold: { $sum: { $subtract: ["$totalKg", "$availableKg"] } },
      },
    },
  ]);

  const [paymentStats] = await Payment.aggregate([
    { $match: { operatorEmail: normalized, status: "VALID" } },
    { $group: { _id: null, totalRevenue: { $sum: "$amount" } } },
  ]);

  return {
    totalBatches: batchStats?.totalBatches || 0,
    openBatches: batchStats?.openBatches || 0,
    totalKgSold: batchStats?.totalKgSold || 0,
    totalRevenue: paymentStats?.totalRevenue || 0,
  };
}

export async function allBatchesForAdmin(status) {
  const filter = status ? { status } : {};
  return Batch.find(filter).sort({ createdAt: -1 }).lean();
}
