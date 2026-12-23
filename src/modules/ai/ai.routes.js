import { Router } from "express";
import { assistant, describeBatch, cropTips } from "./ai.controller.js";
import { verifyToken } from "../../middleware/verifyToken.js";
import { verifyUser, verifyOperator } from "../../middleware/verifyRoles.js";

export const aiRouter = Router();

aiRouter.post("/harvest-assistant", verifyToken, verifyUser, assistant);
aiRouter.post("/describe-batch", verifyToken, verifyOperator, describeBatch);
aiRouter.get("/tips", cropTips);
