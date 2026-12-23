import { Router } from "express";
import { userRouter } from "../modules/user/user.routes.js";
import { cropRouter } from "../modules/crop/crop.routes.js";
import { batchRouter } from "../modules/batch/batch.routes.js";
import { orderRouter } from "../modules/order/order.routes.js";
import { paymentRouter } from "../modules/payment/payment.routes.js";
import { aiRouter } from "../modules/ai/ai.routes.js";

/**
 * BetterAuth endpoints are mounted directly in app.js because their handler
 * needs the raw request body. Every other API lives here.
 */
export const apiRouter = Router();

apiRouter.use("/users", userRouter);
apiRouter.use("/crops", cropRouter);
apiRouter.use("/batches", batchRouter);
apiRouter.use("/orders", orderRouter);
apiRouter.use("/payments", paymentRouter);
apiRouter.use("/payment", paymentRouter);
apiRouter.use("/ai", aiRouter);
