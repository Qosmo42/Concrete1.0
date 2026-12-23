import { Router } from "express";
import {
  getMyPayments,
  getAllPayments,
  adminStats,
  paymentSuccess,
  paymentFail,
  paymentCancel,
  paymentIpn,
} from "./payment.controller.js";
import { verifyToken } from "../../middleware/verifyToken.js";
import { verifyUser, verifyAdmin } from "../../middleware/verifyRoles.js";

export const paymentRouter = Router();

paymentRouter.get("/my", verifyToken, verifyUser, getMyPayments);
paymentRouter.get("/admin/all", verifyToken, verifyAdmin, getAllPayments);
paymentRouter.get("/admin/stats", verifyToken, verifyAdmin, adminStats);

// SSLCommerz posts form data to these callbacks. They are intentionally
// unauthenticated: the gateway is validated with val_id + amount + tran_id.
paymentRouter.post("/success", paymentSuccess);
paymentRouter.post("/fail", paymentFail);
paymentRouter.post("/cancel", paymentCancel);
paymentRouter.post("/ipn", paymentIpn);

// Convenience for browser checks and simulated checkout links.
paymentRouter.get("/success", (req, res) =>
  res.redirect(303, `${process.env.CLIENT_URL || "http://localhost:3000"}/payment/success?${new URLSearchParams(req.query).toString()}`),
);
paymentRouter.get("/fail", (req, res) =>
  res.redirect(303, `${process.env.CLIENT_URL || "http://localhost:3000"}/payment/fail?${new URLSearchParams(req.query).toString()}`),
);
paymentRouter.get("/cancel", (req, res) =>
  res.redirect(303, `${process.env.CLIENT_URL || "http://localhost:3000"}/payment/cancel?${new URLSearchParams(req.query).toString()}`),
);
