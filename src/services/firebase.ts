import { initializeApp, getApps, getApp } from "firebase/app";
import {
  getFirestore,
  doc,
  setDoc,
  getDoc,
  collection,
  addDoc,
  getDocs,
  query,
  orderBy,
  limit,
  serverTimestamp,
  increment,
} from "firebase/firestore";
import firebaseConfig from "../../firebase-applet-config.json";
import { SSOUserMetric, SSOLogEntry } from "../types";

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);

export const db = firebaseConfig.firestoreDatabaseId
  ? getFirestore(app, firebaseConfig.firestoreDatabaseId)
  : getFirestore(app);

export async function recordSSOAccessToFirestore(
  email: string,
  displayName: string,
  userAgent?: string,
  authMethod: "google_sso" | "password" = "google_sso"
): Promise<{ userMetric: SSOUserMetric; sessionId: string }> {
  const cleanEmail = email.trim().toLowerCase();
  const cleanName = displayName?.trim() || cleanEmail.split("@")[0];
  const clientUserAgent =
    userAgent || (typeof navigator !== "undefined" ? navigator.userAgent : "Web Browser");
  const sessionId = "SSO-CL-" + Date.now().toString(36).toUpperCase();
  const nowFormatted = new Date().toLocaleString("es-CL", {
    dateStyle: "short",
    timeStyle: "medium",
    timeZone: "America/Santiago",
  });

  const userRef = doc(db, "sso_users", cleanEmail);
  const userSnap = await getDoc(userRef);

  let updatedMetric: SSOUserMetric;

  if (!userSnap.exists()) {
    updatedMetric = {
      email: cleanEmail,
      displayName: cleanName,
      accessCount: 1,
      firstLogin: nowFormatted,
      lastLogin: nowFormatted,
      userAgent: clientUserAgent,
      authMethod,
    };
    await setDoc(userRef, {
      ...updatedMetric,
      status: "Activo",
      updatedAt: serverTimestamp(),
      createdAt: serverTimestamp(),
    });
  } else {
    const data = userSnap.data();
    const newCount = (data.accessCount || 0) + 1;
    updatedMetric = {
      email: cleanEmail,
      displayName: cleanName || data.displayName || cleanEmail.split("@")[0],
      accessCount: newCount,
      firstLogin: data.firstLogin || nowFormatted,
      lastLogin: nowFormatted,
      userAgent: clientUserAgent,
      authMethod,
    };
    await setDoc(
      userRef,
      {
        ...updatedMetric,
        accessCount: increment(1),
        status: "Activo",
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  }

  try {
    await addDoc(collection(db, "sso_logs"), {
      sessionId,
      timestamp: nowFormatted,
      email: cleanEmail,
      displayName: cleanName,
      authMethod: "Google SSO Corporativo Buk (Chile)",
      userAgent: clientUserAgent,
      createdAt: serverTimestamp(),
    });
  } catch (logErr) {
    console.warn("Could not write audit log entry to Firestore:", logErr);
  }

  return { userMetric: updatedMetric, sessionId };
}

export async function getAllSSOUsersFromFirestore(): Promise<SSOUserMetric[]> {
  try {
    const snap = await getDocs(collection(db, "sso_users"));
    const users: SSOUserMetric[] = [];
    snap.forEach((d) => {
      const data = d.data();
      users.push({
        email: data.email || d.id,
        displayName: data.displayName || data.email?.split("@")[0] || d.id,
        accessCount: data.accessCount || 1,
        firstLogin: data.firstLogin || "N/A",
        lastLogin: data.lastLogin || "N/A",
        userAgent: data.userAgent || "Web Browser",
        authMethod: data.authMethod || "google_sso",
      });
    });
    return users.sort((a, b) => b.accessCount - a.accessCount);
  } catch (err) {
    console.warn("Could not fetch SSO users from Firestore:", err);
    return [];
  }
}

export async function getRecentSSOLogsFromFirestore(maxLimit = 100): Promise<SSOLogEntry[]> {
  try {
    const q = query(collection(db, "sso_logs"), orderBy("createdAt", "desc"), limit(maxLimit));
    const snap = await getDocs(q);
    const logs: SSOLogEntry[] = [];
    snap.forEach((d) => {
      const data = d.data();
      logs.push({
        id: data.sessionId || d.id,
        timestamp: data.timestamp || "N/A",
        email: data.email || "",
        displayName: data.displayName || "",
        authMethod: data.authMethod || "Google SSO Corporativo Buk",
        userAgent: data.userAgent || "Web Browser",
      });
    });
    return logs;
  } catch (err) {
    console.warn("Could not fetch SSO logs from Firestore:", err);
    return [];
  }
}
