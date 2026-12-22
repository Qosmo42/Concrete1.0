import { initializeApp } from "firebase/app";
import {
  getAuth,
  onAuthStateChanged,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
} from "firebase/auth";
import { firebaseConfig } from "./firebase-config.js";
import {
  staticCatalog,
  staticItem,
  setLocalProgress,
  staticAdminData,
  staticAdminMembers,
  staticAdminSave,
  staticAdminDelete,
  staticAdminGenerate,
  staticAdminRevoke,
} from "./static-data.js";

const OWNER_HASH =
  "82ad2457b774a03c01438544d34d93d4c924638d23aee271b9c489d780790e05";

async function sha256(value) {
  if (!globalThis.crypto?.subtle) return "";
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(String(value || "").toLowerCase()),
  );
  return Array.from(new Uint8Array(bytes), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}

async function isOwner(user) {
  if (!user?.email || !user.emailVerified) return false;
  if (!globalThis.crypto?.subtle) return false;
  return (await sha256(user.email)) === OWNER_HASH;
}

export const isStatic = true;
export const homeDomain = "kimotechnology.net";

if (
  typeof location !== "undefined" &&
  location.protocol === "http:" &&
  !["localhost", "127.0.0.1"].includes(location.hostname)
) {
  location.replace(location.href.replace(/^http:/, "https:"));
}

export const auth = getAuth(initializeApp(firebaseConfig));
auth.languageCode = "ar";
const provider = new GoogleAuthProvider();
provider.setCustomParameters({ prompt: "select_account" });

export const asset = (path) =>
  (import.meta.env.BASE_URL || "./") + String(path).replace(/^\/+/, "");

export function getRoute() {
  const hash = location.hash.replace(/^#/, "");
  return hash.replace(/\/$/, "") || "/";
}

export const linkTo = (path) => "#" + path;

export function navigate(path) {
  location.hash = path;
}

export const watch = (fn) => onAuthStateChanged(auth, fn);

export function signIn() {
  return signInWithPopup(auth, provider);
}

export function leave() {
  return signOut(auth);
}

async function requireOwner() {
  const u = auth.currentUser;
  if (!u || !(await isOwner(u))) {
    const err = new Error("الحساب غير مصرح له بالإدارة.");
    err.status = 403;
    throw err;
  }
  return u;
}

export async function api(path, body) {
  if (path === "catalog") {
    return { items: staticCatalog(), domain: homeDomain };
  }
  if (path.startsWith("item?slug=")) {
    const slug = decodeURIComponent(path.slice("item?slug=".length));
    return staticItem(slug, auth.currentUser?.uid);
  }
  if (path === "me") {
    const u = auth.currentUser;
    if (!u) {
      const err = new Error("سجّل الدخول بحساب Google الأول.");
      err.status = 401;
      throw err;
    }
    const owner = await isOwner(u);
    return {
      name: u.displayName || u.email?.split("@")[0] || "مستخدم",
      email: u.email || "",
      canManage: owner,
      admin: owner,
      grants: [],
    };
  }
  if (path === "progress" && body) {
    setLocalProgress(
      String(body.id),
      Number(body.idx),
      Boolean(body.done),
      auth.currentUser?.uid,
    );
    return { ok: true };
  }
  if (path === "visit" || path === "view" || path === "logout") {
    return { ok: true };
  }
  if (path === "admin/data") {
    const u = await requireOwner();
    return staticAdminData(u);
  }
  if (path.startsWith("admin/members")) {
    const u = await requireOwner();
    const params = new URLSearchParams(path.split("?")[1] || "");
    return staticAdminMembers(u, params.get("q") || "");
  }
  if (path === "admin/save") {
    await requireOwner();
    return staticAdminSave(body || {});
  }
  if (path === "admin/delete") {
    await requireOwner();
    return staticAdminDelete(body?.id);
  }
  if (path === "admin/generate") {
    await requireOwner();
    return staticAdminGenerate(body?.item, body?.count);
  }
  if (path === "admin/revoke") {
    await requireOwner();
    return staticAdminRevoke(body?.ref);
  }
  const err = new Error("الميزة دي محتاجة خادم Cloudflare Workers.");
  err.status = 501;
  throw err;
}

export function authMessage(err) {
  const messages = {
    "auth/unauthorized-domain":
      "النطاق " +
      location.hostname +
      " غير مضاف في إعدادات تسجيل الدخول بـ Firebase. تواصل مع مسؤول المنصة.",
    "auth/popup-blocked": "اسمح بالنوافذ المنبثقة علشان تقدر تسجّل الدخول.",
    "auth/operation-not-allowed":
      "تسجيل Google غير مفعّل في إعدادات Firebase.",
    "auth/network-request-failed": "راجع اتصال الإنترنت وحاول تاني.",
    "auth/popup-closed-by-user": "تم إغلاق نافذة تسجيل الدخول.",
    "auth/cancelled-popup-request": "تم إلغاء الطلب. اضغط تسجيل الدخول تاني.",
    "auth/web-storage-unsupported":
      "المتصفح مانع التخزين المحلي أو الكوكيز. فعّلها وحاول تاني.",
  };
  if (err?.code && messages[err.code]) return messages[err.code];
  if (err?.code) return "تعذّر تسجيل الدخول (" + err.code + ").";
  return err?.message || "تعذّر تسجيل الدخول. حاول تاني.";
}

export const address = (i) =>
  new URL("#/p/" + i.slug, location.href.split("#")[0]).href;

export const alias = (i) => "https://" + i.slug + "." + homeDomain;

export function saveFile(file, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(file);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}

export async function copy(text, notify) {
  try {
    await navigator.clipboard.writeText(text);
    notify("تم النسخ");
  } catch {
    window.prompt("انسخ الرابط أو النص", text);
  }
}
