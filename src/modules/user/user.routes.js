import { Router } from "express";
import { updateMyProfile, listAllUsers, verifyOperatorAccount } from "./user.controller.js";
import { verifyToken } from "../../middleware/verifyToken.js";
import { verifyAnyRole, verifyAdmin } from "../../middleware/verifyRoles.js";

export const userRouter = Router();

userRouter.patch("/profile", verifyToken, verifyAnyRole, updateMyProfile);
userRouter.get("/admin/users", verifyToken, verifyAdmin, listAllUsers);
userRouter.patch("/admin/users/:id/verify", verifyToken, verifyAdmin, verifyOperatorAccount);
