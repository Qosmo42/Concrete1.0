import { User } from "../modules/user/user.model.js";
import { forbidden, notFound, unauthorized } from "../utils/ApiError.js";

async function loadAccount(req) {
  // Always re-read the role from the database. The token only identifies the
  // account; it is never trusted as the source of truth for authorization.
  const account = await User.findOne({ email: req.user.email }).lean();
  if (!account) throw unauthorized("Account no longer exists");
  req.account = account;
  return account;
}

export async function verifyUser(req, _res, next) {
  try {
    const account = await loadAccount(req);
    if (account.role !== "user") return next(forbidden("Only buyers can do this"));
    return next();
  } catch (error) {
    return next(error);
  }
}

export async function verifyOperator(req, _res, next) {
  try {
    const account = await loadAccount(req);
    if (account.role !== "operator") return next(forbidden("Only operators can do this"));
    return next();
  } catch (error) {
    return next(error);
  }
}

export async function verifyAdmin(req, _res, next) {
  try {
    const account = await loadAccount(req);
    if (account.role !== "admin") return next(forbidden("Admins only"));
    return next();
  } catch (error) {
    return next(error);
  }
}

export async function requireVerifiedOperator(req, _res, next) {
  try {
    const account = req.account || (await loadAccount(req));
    if (!account.isVerified) {
      return next(forbidden("Your account is waiting for admin verification"));
    }
    return next();
  } catch (error) {
    return next(error);
  }
}

export async function verifyAnyRole(req, _res, next) {
  try {
    await loadAccount(req);
    return next();
  } catch (error) {
    return next(error);
  }
}

export { notFound };
