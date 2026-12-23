import { listUsers, setOperatorVerification, updateProfile, adminUserStats } from "./user.service.js";
import { parseOrThrow } from "../../utils/validation.js";
import { profileSchema } from "../../utils/schemas.js";
import { sendData } from "../../utils/http.js";
import { asyncHandler } from "../../utils/asyncHandler.js";

export const updateMyProfile = asyncHandler(async (req, res) => {
  const input = parseOrThrow(profileSchema, req.body);
  const account = await updateProfile(req.user.email, input);
  sendData(res, account, "Profile updated");
});

export const listAllUsers = asyncHandler(async (req, res) => {
  const role = ["user", "operator", "admin"].includes(req.query.role) ? req.query.role : undefined;
  const users = await listUsers(role);
  sendData(res, { users, stats: await adminUserStats() }, "Users loaded");
});

export const verifyOperatorAccount = asyncHandler(async (req, res) => {
  const isVerified = req.body.isVerified !== false;
  const account = await setOperatorVerification(req.params.id, isVerified);
  sendData(res, account, isVerified ? "Operator verified" : "Operator verification removed");
});
