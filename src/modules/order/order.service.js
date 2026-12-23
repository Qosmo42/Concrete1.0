import crypto from "node:crypto";
import { Order } from "./order.model.js";
import { Batch } from "../batch/batch.model.js";
import { Payment } from "../payment/payment.model.js";
import { initPayment, validatePayment } from "../../config/sslcommerz.js";
import { badRequest, notFound } from "../../utils/ApiError.js";
import { isValidDistrict } from "../../utils/districts.js";

function makeTranId() {
  return `KH${Date.now()}${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
}

function assertOrderable(batch) {
  if (batch.status !== "open") throw badRequest("This batch is not open for orders");
  if (batch.availableKg <= 0) throw badRequest("This batch is sold out");
  if (new Date(batch.harvestDate).getTime() < Date.now()) {
    throw badRequest("The harvest date for this batch has passed");
  }
}

function assertQuantity(batch, quantityKg) {
  if (!Number.isInteger(Number(quantityKg)) || Number(quantityKg) <= 0) {
    throw badRequest("Quantity must be a whole number of kilograms");
  }
  const qty = Number(quantityKg);
  if (qty < batch.minOrderKg) {
    throw badRequest(`Minimum order is ${batch.minOrderKg} kg`);
  }
  if (qty > batch.availableKg) {
    throw badRequest(`Only ${batch.availableKg} kg are still available`);
  }
  return qty;
}

export async function createPreOrder(account, input) {
  const batch = await Batch.findById(input.batchId).lean();
  if (!batch) throw notFound("Harvest batch not found");
  assertOrderable(batch);
  const quantityKg = assertQuantity(batch, input.quantityKg);

  if (!input.buyerPhone?.trim()) throw badRequest("Phone number is required");
  if (!input.deliveryAddress?.trim()) throw badRequest("Delivery address is required");
  if (!isValidDistrict(input.deliveryDistrict)) throw badRequest("Choose a valid delivery district");

  // The price is recomputed here. Client-supplied totals are never accepted.
  const totalAmount =
    quantityKg * batch.pricePerKg + batch.deliveryCharge;
  const tranId = makeTranId();

  const order = await Order.create({
    batchId: batch._id,
    batchTitle: batch.title,
    cropName: batch.cropName,
    image: batch.image,
    harvestDate: batch.harvestDate,
    operatorEmail: batch.operatorEmail,
    farmName: batch.farmName,
    buyerName: account.name,
    buyerEmail: account.email.toLowerCase(),
    buyerPhone: String(input.buyerPhone).trim(),
    deliveryAddress: String(input.deliveryAddress).trim(),
    deliveryDistrict: input.deliveryDistrict,
    quantityKg,
    pricePerKg: batch.pricePerKg,
    deliveryCharge: batch.deliveryCharge,
    totalAmount,
    status: "pending",
    paymentStatus: "unpaid",
    tranId,
  });

  try {
    const gateway = await initPayment({ ...order.toObject(), totalAmount });
    await Order.updateOne(
      { _id: order._id },
      { $set: { gateway: gateway.simulated ? "simulated" : "sslcommerz" } },
    );
    return { order: order.toObject(), gatewayUrl: gateway.GatewayPageURL, simulated: Boolean(gateway.simulated) };
  } catch (error) {
    await Order.updateOne(
      { _id: order._id },
      { $set: { status: "failed", paymentStatus: "unpaid" } },
    );
    throw error;
  }
}

export async function myOrders(email, status) {
  const filter = { buyerEmail: email.toLowerCase() };
  if (status) filter.status = status;
  return Order.find(filter).sort({ createdAt: -1 }).lean();
}

export async function getOrderForBuyer(id, email) {
  const order = await Order.findOne({ _id: id, buyerEmail: email.toLowerCase() }).lean();
  if (!order) throw notFound("Order not found");
  return order;
}

export async function getOrderByTranId(tranId) {
  return Order.findOne({ tranId }).lean();
}

export async function getSuccessSummary(tranId, email) {
  const order = await Order.findOne({
    tranId,
    ...(email ? { buyerEmail: email.toLowerCase() } : {}),
  }).lean();
  if (!order) throw notFound("Order not found");
  return order;
}

async function alreadyProcessed(order) {
  if (order.status === "confirmed" || order.paymentStatus === "paid") return true;
  return Boolean(await Payment.exists({ tranId: order.tranId, status: "VALID" }));
}

/**
 * Payment success callback. The stock decrement is a single conditional
 * atomic update, which makes two simultaneous buyers unable to oversell.
 */
export async function handlePaymentSuccess(body) {
  const tranId = body.tran_id || body.tranId;
  const valId = body.val_id || body.valId;
  const order = tranId ? await getOrderByTranId(tranId) : null;

  if (!order) return { result: "missing", tranId: tranId || "", order: null };

  if (await alreadyProcessed(order)) {
    return { result: "already_confirmed", tranId, order };
  }

  const validation = await validatePayment({
    valId,
    tranId,
    amount: order.totalAmount,
  });

  if (validation.status !== "VALID") {
    await markFailed(order, "FAILED", valId, body.card_type);
    return { result: "invalid", tranId, order };
  }

  const updated = await Batch.findOneAndUpdate(
    {
      _id: order.batchId,
      status: "open",
      availableKg: { $gte: order.quantityKg },
    },
    { $inc: { availableKg: -order.quantityKg } },
    { new: true },
  );

  const paymentRecord = {
    orderId: order._id,
    batchId: order.batchId,
    tranId: order.tranId,
    valId: valId || validation.val_id || "",
    amount: order.totalAmount,
    currency: "BDT",
    status: "VALID",
    cardType: body.card_type || "",
    buyerEmail: order.buyerEmail,
    operatorEmail: order.operatorEmail,
    cropName: order.cropName,
  };
  await Payment.create(paymentRecord);

  if (updated) {
    await Order.updateOne(
      { _id: order._id },
      { $set: { status: "confirmed", paymentStatus: "paid" } },
    );
    return { result: "confirmed", tranId, order: { ...order, status: "confirmed", paymentStatus: "paid" } };
  }

  // Race lost: the gateway charged, but there is no stock left. Keep the VALID
  // payment for the refund trail and flag the order for the operator.
  await Order.updateOne(
    { _id: order._id },
    { $set: { status: "cancelled", paymentStatus: "refund_pending" } },
  );
  return {
    result: "refund_pending",
    tranId,
    order: { ...order, status: "cancelled", paymentStatus: "refund_pending" },
  };
}

async function markFailed(order, status, valId = "", cardType = "") {
  if (order.status === "confirmed" || order.paymentStatus === "paid") return;
  await Order.updateOne({ _id: order._id }, { $set: { status: "failed", paymentStatus: "unpaid" } });
  await Payment.create({
    orderId: order._id,
    batchId: order.batchId,
    tranId: order.tranId,
    valId,
    amount: order.totalAmount,
    currency: "BDT",
    status,
    cardType,
    buyerEmail: order.buyerEmail,
    operatorEmail: order.operatorEmail,
    cropName: order.cropName,
  });
}

export async function handlePaymentFailure(body, kind = "FAILED") {
  const tranId = body.tran_id || body.tranId;
  const order = tranId ? await getOrderByTranId(tranId) : null;
  if (!order) return { result: "missing", tranId: tranId || "" };
  if (await alreadyProcessed(order)) return { result: "already_confirmed", tranId, order };
  await markFailed(order, kind === "CANCELLED" ? "CANCELLED" : "FAILED");
  return { result: kind.toLowerCase(), tranId, order };
}

export async function addReview(id, email, input) {
  const order = await getOrderForBuyer(id, email);
  if (order.status !== "delivered") throw badRequest("You can review only after delivery");
  if (order.review?.rating) throw badRequest("You have already reviewed this order");

  const rating = Number(input.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    throw badRequest("Rating must be between 1 and 5");
  }
  return Order.findByIdAndUpdate(
    id,
    {
      $set: {
        review: {
          rating,
          comment: String(input.comment || "").trim().slice(0, 500),
          createdAt: new Date(),
        },
      },
    },
    { new: true },
  ).lean();
}
