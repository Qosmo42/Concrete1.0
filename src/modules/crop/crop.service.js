import { Batch } from "../batch/batch.model.js";
import { Crop } from "./crop.model.js";
import { badRequest, notFound } from "../../utils/ApiError.js";

export async function listCrops({ includeInactive = false } = {}) {
  const filter = includeInactive ? {} : { isActive: true };
  return Crop.find(filter).sort({ createdAt: -1 }).lean();
}

export async function getCrop(id) {
  const crop = await Crop.findById(id).lean();
  if (!crop) throw notFound("Crop not found");
  return crop;
}

export async function requireActiveCrop(id) {
  const crop = await Crop.findById(id).lean();
  if (!crop || !crop.isActive) {
    throw badRequest("Choose an active crop for this batch");
  }
  return crop;
}

export async function createCrop(input) {
  const exists = await Crop.exists({ name: { $regex: `^${input.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, $options: "i" } });
  if (exists) throw badRequest("A crop with this name already exists");
  return Crop.create(input);
}

export async function updateCrop(id, input) {
  const crop = await Crop.findByIdAndUpdate(id, { $set: input }, { new: true, runValidators: true }).lean();
  if (!crop) throw notFound("Crop not found");
  return crop;
}

export async function setCropActive(id, isActive) {
  const crop = await Crop.findByIdAndUpdate(id, { $set: { isActive: Boolean(isActive) } }, { new: true }).lean();
  if (!crop) throw notFound("Crop not found");
  return crop;
}

export async function deleteCrop(id) {
  const usedBy = await Batch.countDocuments({ cropId: id });
  if (usedBy > 0) {
    throw badRequest("This crop is used by one or more batches. Deactivate it instead of deleting.");
  }
  const deleted = await Crop.findByIdAndDelete(id).lean();
  if (!deleted) throw notFound("Crop not found");
  return deleted;
}
