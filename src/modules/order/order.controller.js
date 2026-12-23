import {
  createPreOrder,
  myOrders,
  getOrderForBuyer,
  getSuccessSummary,
  addReview,
} from "./order.service.js";
import { parseOrThrow } from "../../utils/validation.js";
import { orderSchema, reviewSchema } from "../../utils/schemas.js";
import { sendData } from "../../utils/http.js";
import { asyncHandler } from "../../utils/asyncHandler.js";

export const postOrder = asyncHandler(async (req, res) => {
  const input = parseOrThrow(orderSchema, req.body);
  const result = await createPreOrder(req.account, input);
  sendData(
    res,
    { order: result.order, gatewayUrl: result.gatewayUrl, simulated: result.simulated },
    "Order created — continue to payment",
    201,
  );
});

export const getMyOrders = asyncHandler(async (req, res) => {
  const status = String(req.query.status || "");
  sendData(res, await myOrders(req.user.email, status || undefined), "Orders loaded");
});

export const getOrderById = asyncHandler(async (req, res) => {
  sendData(res, await getOrderForBuyer(req.params.id, req.user.email), "Order loaded");
});

export const getPaymentResult = asyncHandler(async (req, res) => {
  const tranId = String(req.query.tran_id || req.params.tranId || "");
  if (!tranId) return sendData(res, null, "No transaction supplied");
  sendData(res, await getSuccessSummary(tranId, req.user?.email), "Payment result loaded");
});

export const postReview = asyncHandler(async (req, res) => {
  const input = parseOrThrow(reviewSchema, req.body);
  sendData(res, await addReview(req.params.id, req.user.email, input), "Review submitted", 201);
});
