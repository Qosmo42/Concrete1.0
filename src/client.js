import { initializeApp } from "firebase/app";
import {
  getAuth,
  onAuthStateChanged,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
} from "firebase/auth";
import { firebaseConfig } from "./firebase-config.js";

export const isStatic = false;
export const asset = (path) =>
  (import.meta.env.BASE_URL || "/") + String(path).replace(/^\/+/, "");
export const getRoute = () => location.pathname.replace(/\/$/, "") || "/";
export const linkTo = (path) => path;
export const navigate = (path) => location.assign(path);
export const auth = getAuth(initializeApp(firebaseConfig));
auth.languageCode = "ar";
const provider = new GoogleAuthProvider();
provider.setCustomParameters({ prompt: "select_account" });
export const watch = (fn) => onAuthStateChanged(auth, fn);
export function signIn() {
  return signInWithPopup(auth, provider);
}
export async function leave() {
  try {
    await api("logout", {});
  } finally {
    await signOut(auth);
  }
}
export async function api(path, body, anonymous = false) {
  const headers = {};
  if (!anonymous && auth.currentUser)
    headers.Authorization = "Bearer " + (await auth.currentUser.getIdToken());
  if (body) headers["Content-Type"] = "application/json";
  const r = await fetch("/api/" + path, {
    headers,
    method: body ? "POST" : "GET",
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
  });
  const value = await r
    .json()
    .catch(() => ({ error: "تأكد من تشغيل خادم المنصة." }));
  if (!r.ok || value.error) {
    let e = Error(value.error || "تعذّر إتمام الطلب.");
    e.status = r.status;
    throw e;
  }
  return value;
}
export function authMessage(err) {
  return (
    {
      "auth/unauthorized-domain":
        "النطاق " +
        location.hostname +
        " غير مضاف في إعدادات تسجيل الدخول بـ Firebase. تواصل مع مسؤول المنصة.",
      "auth/popup-blocked": "اسمح بالنوافذ المنبثقة علشان تقدر تسجّل الدخول.",
      "auth/operation-not-allowed":
        "تسجيل Google غير مفعّل في إعدادات Firebase.",
      "auth/network-request-failed": "راجع اتصال الإنترنت وحاول تاني.",
      "auth/popup-closed-by-user": "تم إغلاق نافذة تسجيل الدخول.",
    }[err.code] || "تعذّر تسجيل الدخول. حاول تاني."
  );
}
export const homeDomain = "kimotechnology.net";
export const address = (i) => location.origin + "/p/" + i.slug;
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
