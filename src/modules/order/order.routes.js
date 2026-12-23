import { Router } from "express";
import { postOrder, getMyOrders, getOrderById, getPaymentResult, postReview } from "./order.controller.js";
import { verifyToken } from "../../middleware/verifyToken.js";
import { verifyUser } from "../../middleware/verifyRoles.js";

export const orderRouter = Router();

orderRouter.use(verifyToken, verifyUser);
orderRouter.post("/", postOrder);
orderRouter.get("/my", getMyOrders);
orderRouter.get("/result", getPaymentResult);
orderRouter.post("/:id/review", postReview);
orderRouter.get("/:id", getOrderById);
