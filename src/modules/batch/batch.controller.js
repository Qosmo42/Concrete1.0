import {
  browseBatches,
  latestOpenBatches,
  getBatch,
  listMyBatches,
  createBatch,
  updateBatch,
  deleteBatch,
  changeBatchStatus,
  getBatchOrders,
  operatorStats,
  allBatchesForAdmin,
} from "./batch.service.js";
import { parseOrThrow } from "../../utils/validation.js";
import { batchSchema, browseSchema } from "../../utils/schemas.js";
import { sendData } from "../../utils/http.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import { badRequest } from "../../utils/ApiError.js";

export const getBatches = asyncHandler(async (req, res) => {
  const params = parseOrThrow(browseSchema, req.query);
  sendData(res, await browseBatches(params), "Harvest batches loaded");
});

export const getLatestBatches = asyncHandler(async (_req, res) => {
  sendData(res, await latestOpenBatches(6), "Latest harvests loaded");
});

export const getBatchById = asyncHandler(async (req, res) => {
  sendData(res, await getBatch(req.params.id), "Batch loaded");
});

export const postBatch = asyncHandler(async (req, res) => {
  const input = parseOrThrow(batchSchema, req.body);
  const batch = await createBatch(req.account, input);
  sendData(res, batch, "Harvest batch published", 201);
});

export const patchBatch = asyncHandler(async (req, res) => {
  const input = parseOrThrow(batchSchema.partial(), req.body);
  // Harvest date may be unchanged on an open batch that is already close.
  if (input.harvestDate && new Date(input.harvestDate).getTime() <= Date.now()) {
    throw badRequest("Harvest date must be in the future");
  }
  sendData(res, await updateBatch(req.params.id, req.user.email, input), "Batch updated");
});

export const removeBatch = asyncHandler(async (req, res) => {
  await deleteBatch(req.params.id, req.user.email);
  sendData(res, { id: req.params.id }, "Batch deleted");
});

export const patchBatchStatus = asyncHandler(async (req, res) => {
  const target = String(req.body.status || "").toLowerCase();
  if (!["dispatched", "delivered", "cancelled"].includes(target)) {
    throw badRequest("Invalid target status");
  }
  sendData(
    res,
    await changeBatchStatus(req.params.id, req.user.email, target),
    `Batch marked ${target}`,
  );
});

export const getMyBatches = asyncHandler(async (req, res) => {
  sendData(res, await listMyBatches(req.user.email), "Your batches loaded");
});

export const getBatchOrderList = asyncHandler(async (req, res) => {
  sendData(res, await getBatchOrders(req.params.id, req.user.email), "Buyer list loaded");
});

export const getOperatorStats = asyncHandler(async (req, res) => {
  sendData(res, await operatorStats(req.user.email), "Operator stats loaded");
});

export const getAdminBatches = asyncHandler(async (req, res) => {
  const status = ["open", "dispatched", "delivered", "cancelled"].includes(req.query.status)
    ? req.query.status
    : undefined;
  sendData(res, await allBatchesForAdmin(status), "All batches loaded");
});
