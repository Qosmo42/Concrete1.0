import { Router } from "express";
import {
  getBatches,
  getLatestBatches,
  getBatchById,
  postBatch,
  patchBatch,
  removeBatch,
  patchBatchStatus,
  getMyBatches,
  getBatchOrderList,
  getOperatorStats,
  getAdminBatches,
} from "./batch.controller.js";
import { verifyToken } from "../../middleware/verifyToken.js";
import {
  verifyOperator,
  verifyAdmin,
  requireVerifiedOperator,
} from "../../middleware/verifyRoles.js";

export const batchRouter = Router();

// Public discovery
batchRouter.get("/", getBatches);
batchRouter.get("/latest", getLatestBatches);
batchRouter.get("/:id", getBatchById);

// Operator-owned mutations require a verified operator.
const operatorWrite = [verifyToken, verifyOperator, requireVerifiedOperator];

batchRouter.post("/", ...operatorWrite, postBatch);
batchRouter.get("/mine/all", verifyToken, verifyOperator, getMyBatches);
batchRouter.get("/:id/orders", verifyToken, verifyOperator, getBatchOrderList);
batchRouter.patch("/:id", ...operatorWrite, patchBatch);
batchRouter.patch("/:id/status", verifyToken, verifyOperator, patchBatchStatus);
batchRouter.delete("/:id", ...operatorWrite, removeBatch);

// Aggregation-backed dashboards
batchRouter.get("/operator/stats", verifyToken, verifyOperator, getOperatorStats);
batchRouter.get("/admin/all", verifyToken, verifyAdmin, getAdminBatches);
