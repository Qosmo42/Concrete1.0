import { myPayments, allPayments, revenueTotal, revenueByCategory, ordersPerMonth } from "./payment.service.js";
import { handlePaymentSuccess, handlePaymentFailure } from "../order/order.service.js";
import { sendData } from "../../utils/http.js";
import { asyncHandler } from "../../utils/asyncHandler.js";

const CLIENT = (path) => `${process.env.CLIENT_URL || "http://localhost:3000"}${path}`;

export const getMyPayments = asyncHandler(async (req, res) => {
  sendData(res, await myPayments(req.user.email), "Payment history loaded");
});

export const getAllPayments = asyncHandler(async (req, res) => {
  const status = ["VALID", "FAILED", "CANCELLED"].includes(req.query.status)
    ? req.query.status
    : undefined;
  sendData(
    res,
    { payments: await allPayments(status), totalRevenue: await revenueTotal() },
    "Transactions loaded",
  );
});

export const adminStats = asyncHandler(async (_req, res) => {
  const [revenueByCrop, monthlyOrders] = await Promise.all([
    revenueByCategory(),
    ordersPerMonth(),
  ]);
  sendData(res, { totalRevenue: await revenueTotal(), revenueByCrop, monthlyOrders }, "Analytics loaded");
});

function redirectResult(res, result, tranId) {
  const query = `?tran_id=${encodeURIComponent(tranId || "")}&result=${result}`;
  if (result === "confirmed" || result === "refund_pending" || result === "already_confirmed") {
    return res.redirect(303, CLIENT("/dashboard/user/orders"));
  }
  if (result === "cancelled") return res.redirect(303, CLIENT(`/payment/cancel${query}`));
  return res.redirect(303, CLIENT(`/payment/fail${query}`));
}

export const paymentSuccess = asyncHandler(async (req, res) => {
  const result = await handlePaymentSuccess(req.body);
  return redirectResult(res, result.result, result.tranId);
});

export const paymentFail = asyncHandler(async (req, res) => {
  const result = await handlePaymentFailure(req.body, "FAILED");
  return redirectResult(res, result.result, result.tranId);
});

export const paymentCancel = asyncHandler(async (req, res) => {
  const result = await handlePaymentFailure(req.body, "CANCELLED");
  return redirectResult(res, result.result, result.tranId);
});

export const paymentIpn = asyncHandler(async (req, res) => {
  const result = await handlePaymentSuccess(req.body);
  return res.status(200).json({ received: true, result: result.result });
});
