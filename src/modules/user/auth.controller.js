import { fromNodeHeaders } from "better-auth/node";
import { getAuth } from "../../config/auth.js";
import { signAccessToken } from "../../config/jwt.js";
import { getAccount } from "./user.service.js";
import { parseOrThrow } from "../../utils/validation.js";
import { registerSchema, loginSchema } from "../../utils/schemas.js";
import { sendData } from "../../utils/http.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import { badRequest, unauthorized } from "../../utils/ApiError.js";

function publicUser(account) {
  return {
    id: String(account._id),
    name: account.name,
    email: account.email,
    image: account.image || "",
    role: account.role,
    phone: account.phone || "",
    district: account.district || "",
    address: account.address || "",
    farmName: account.farmName || "",
    isVerified: Boolean(account.isVerified),
  };
}

function sessionPayload(account) {
  return { token: signAccessToken(account), user: publicUser(account) };
}

export const register = asyncHandler(async (req, res) => {
  const input = parseOrThrow(registerSchema, req.body);
  // Only 'operator' is accepted from the client. Everything else becomes 'user',
  // so nobody can self-register as an admin.
  const role = input.role === "operator" ? "operator" : "user";
  if (role === "operator" && !input.farmName) {
    throw badRequest("Farm / group name is required for operators");
  }

  const result = await getAuth().api.signUpEmail({
    body: {
      name: input.name,
      email: input.email,
      password: input.password,
      role,
      phone: input.phone,
      district: input.district,
      address: "",
      farmName: role === "operator" ? input.farmName : "",
    },
    headers: fromNodeHeaders(req.headers),
  });

  const account = await getAccount(result.user.email);
  sendData(res, sessionPayload(account), "Welcome to KrishiHaat!", 201);
});

export const login = asyncHandler(async (req, res) => {
  const input = parseOrThrow(loginSchema, req.body);
  await getAuth().api.signInEmail({
    body: { email: input.email, password: input.password },
    headers: fromNodeHeaders(req.headers),
  });

  const account = await getAccount(input.email);
  if (!account) throw unauthorized("Invalid email or password");
  sendData(res, sessionPayload(account), "Signed in successfully");
});

/** Hydrates the client session from either the JWT or a BetterAuth cookie
 * (the cookie path is what makes Google sign-in work). */
export const session = asyncHandler(async (req, res) => {
  let account = null;

  const header = req.headers.authorization || "";
  const [scheme, token] = header.split(" ");
  if (scheme?.toLowerCase() === "bearer" && token) {
    try {
      const { verifyAccessToken } = await import("../../config/jwt.js");
      const payload = verifyAccessToken(token);
      account = await getAccount(payload.email);
    } catch {
      account = null;
    }
  }

  if (!account) {
    const authSession = await getAuth().api.getSession({ headers: fromNodeHeaders(req.headers) });
    if (authSession?.user?.email) account = await getAccount(authSession.user.email);
  }

  if (!account) return res.status(401).json({ success: false, message: "Not signed in" });
  sendData(res, sessionPayload(account), "Session active");
});

export const logout = asyncHandler(async (req, res) => {
  try {
    await getAuth().api.signOut({ headers: fromNodeHeaders(req.headers) });
  } catch {
    // A missing cookie is harmless: the client always clears its JWT too.
  }
  sendData(res, { signedOut: true }, "Signed out");
});

export const googleSignInUrl = asyncHandler(async (req, res) => {
  const { env } = await import("../../config/env.js");
  if (!env.googleClientId || !env.googleClientSecret) {
    throw badRequest("Google sign-in is not configured yet");
  }
  const callbackURL = `${env.clientUrl}/auth/google/callback`;
  // returnHeaders exposes BetterAuth's Set-Cookie (OAuth state + PKCE). The
  // cookie must reach the browser before Google redirects back to
  // /api/auth/callback/google, otherwise the callback fails with state_mismatch.
  const { headers, response } = await getAuth().api.signInSocial({
    body: { provider: "google", callbackURL },
    headers: fromNodeHeaders(req.headers),
    returnHeaders: true,
  });
  const setCookies =
    typeof headers.getSetCookie === "function"
      ? headers.getSetCookie()
      : [headers.get("set-cookie")].filter(Boolean);
  for (const cookie of setCookies) res.append("Set-Cookie", cookie);

  // The client navigates here directly, so continue to Google in the browser:
  // the state cookie is then set first-party on the API domain.
  return res.redirect(302, response.url);
});
