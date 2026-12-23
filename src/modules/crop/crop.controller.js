import {
  listCrops,
  getCrop,
  createCrop,
  updateCrop,
  setCropActive,
  deleteCrop,
} from "./crop.service.js";
import { parseOrThrow } from "../../utils/validation.js";
import { cropSchema } from "../../utils/schemas.js";
import { sendData } from "../../utils/http.js";
import { asyncHandler } from "../../utils/asyncHandler.js";

export const getCrops = asyncHandler(async (req, res) => {
  const includeInactive = req.query.includeInactive === "true";
  sendData(res, await listCrops({ includeInactive }), "Crops loaded");
});

export const getCropById = asyncHandler(async (req, res) => {
  sendData(res, await getCrop(req.params.id), "Crop loaded");
});

export const postCrop = asyncHandler(async (req, res) => {
  const input = parseOrThrow(cropSchema, req.body);
  const crop = await createCrop(input);
  sendData(res, crop, "Crop added", 201);
});

export const patchCrop = asyncHandler(async (req, res) => {
  const input = parseOrThrow(cropSchema.partial(), req.body);
  sendData(res, await updateCrop(req.params.id, input), "Crop updated");
});

export const toggleCrop = asyncHandler(async (req, res) => {
  const isActive = req.body.isActive !== false;
  sendData(
    res,
    await setCropActive(req.params.id, isActive),
    isActive ? "Crop activated" : "Crop deactivated",
  );
});

export const removeCrop = asyncHandler(async (req, res) => {
  await deleteCrop(req.params.id);
  sendData(res, { id: req.params.id }, "Crop deleted");
});
