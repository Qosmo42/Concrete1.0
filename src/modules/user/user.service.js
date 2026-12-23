import { User } from "./user.model.js";
import { badRequest, notFound } from "../../utils/ApiError.js";
import { isValidDistrict } from "../../utils/districts.js";

const PROFILE_FIELDS = ["name", "phone", "district", "address", "farmName", "image"];

export async function getAccount(email) {
  return User.findOne({ email: email.toLowerCase() }).lean();
}

export async function getSafeAccount(email) {
  return User.findOne({ email: email.toLowerCase() })
    .select("-__v")
    .lean();
}

export async function updateProfile(email, input) {
  const updates = {};
  for (const field of PROFILE_FIELDS) {
    if (input[field] !== undefined) updates[field] = String(input[field]).trim();
  }
  if (updates.district && !isValidDistrict(updates.district)) {
    throw badRequest("Please choose a valid district");
  }
  if (updates.farmName !== undefined && updates.farmName.length > 120) {
    throw badRequest("Farm name is too long");
  }
  if (!Object.keys(updates).length) throw badRequest("Nothing to update");

  const account = await User.findOneAndUpdate(
    { email: email.toLowerCase() },
    { $set: updates },
    { new: true, runValidators: true },
  ).lean();

  if (!account) throw notFound("Account not found");
  return account;
}

export async function listUsers(role) {
  const filter = role ? { role } : {};
  return User.find(filter)
    .select("name email image role phone district address farmName isVerified createdAt")
    .sort({ createdAt: -1 })
    .lean();
}

export async function setOperatorVerification(id, isVerified) {
  const account = await User.findByIdAndUpdate(
    id,
    { $set: { isVerified: Boolean(isVerified) } },
    { new: true },
  ).lean();

  if (!account) throw notFound("User not found");
  if (account.role !== "operator") throw badRequest("Only operators can be verified");
  return account;
}

export async function adminUserStats() {
  const [result] = await User.aggregate([
    {
      $group: {
        _id: null,
        totalUsers: { $sum: 1 },
        totalOperators: { $sum: { $cond: [{ $eq: ["$role", "operator"] }, 1, 0] } },
        pendingOperators: {
          $sum: {
            $cond: [
              { $and: [{ $eq: ["$role", "operator"] }, { $eq: ["$isVerified", false] }] },
              1,
              0,
            ],
          },
        },
      },
    },
  ]);

  return {
    totalUsers: result?.totalUsers || 0,
    totalOperators: result?.totalOperators || 0,
    pendingOperators: result?.pendingOperators || 0,
  };
}
