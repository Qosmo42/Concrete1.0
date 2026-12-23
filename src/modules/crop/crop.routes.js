import { Router } from "express";
import {
  getCrops,
  getCropById,
  postCrop,
  patchCrop,
  toggleCrop,
  removeCrop,
} from "./crop.controller.js";
import { verifyToken } from "../../middleware/verifyToken.js";
import { verifyAdmin } from "../../middleware/verifyRoles.js";

export const cropRouter = Router();

cropRouter.get("/", getCrops);
// Admin sees inactive crops too, through the same module.
cropRouter.get("/all", verifyToken, verifyAdmin, (req, res, next) => {
  req.query.includeInactive = "true";
  next();
}, getCrops);
cropRouter.get("/:id", getCropById);

cropRouter.post("/", verifyToken, verifyAdmin, postCrop);
cropRouter.patch("/:id", verifyToken, verifyAdmin, patchCrop);
cropRouter.patch("/:id/toggle", verifyToken, verifyAdmin, toggleCrop);
cropRouter.delete("/:id", verifyToken, verifyAdmin, removeCrop);
