import { harvestAssistant, writeBatchDescription, storageTips } from "./ai.service.js";
import { parseOrThrow } from "../../utils/validation.js";
import { aiSchema, descriptionSchema } from "../../utils/schemas.js";
import { sendData } from "../../utils/http.js";
import { asyncHandler } from "../../utils/asyncHandler.js";

export const assistant = asyncHandler(async (req, res) => {
  const { question } = parseOrThrow(aiSchema, req.body);
  const result = await harvestAssistant(question);
  sendData(res, result, "Answer ready");
});

export const describeBatch = asyncHandler(async (req, res) => {
  const input = parseOrThrow(descriptionSchema, req.body);
  sendData(res, await writeBatchDescription(input), "Description draft ready");
});

export const cropTips = asyncHandler(async (req, res) => {
  const cropName = String(req.query.crop || req.body?.crop || "").trim();
  if (!cropName) {
    return res.status(400).json({ success: false, message: "Crop name is required" });
  }
  sendData(res, await storageTips(cropName), "Tips ready");
});
