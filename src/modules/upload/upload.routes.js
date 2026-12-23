import { Router } from "express";
import { uploadImage } from "./upload.controller.js";
import { verifyToken } from "../../middleware/verifyToken.js";
import { verifyAnyRole } from "../../middleware/verifyRoles.js";

export const uploadRouter = Router();

uploadRouter.post("/image", verifyToken, verifyAnyRole, uploadImage);
