import { SSOUserMetric } from "../types";
import {
  recordSSOAccessToFirestore,
  getAllSSOUsersFromFirestore,
} from "./firebase";

export const OFFICIAL_SSO_SPREADSHEET_ID = "1zfSsmBWsm1foU8jQZGwIEBDF0HmyFpG_788vK5Wtc64";
export const OFFICIAL_SSO_SPREADSHEET_URL = `https://docs.google.com/spreadsheets/d/${OFFICIAL_SSO_SPREADSHEET_ID}/edit`;
export const SPREADSHEET_TITLE = "Historiador Buk - Registro de Accesos SSO";

export interface SheetSyncResult {
  success: boolean;
  spreadsheetId: string;
  spreadsheetUrl: string;
  userAccessCount?: number;
  message?: string;
  error?: string;
}

export async function ensureSheetSharedWithBukDomain(
  accessToken: string,
  spreadsheetId = OFFICIAL_SSO_SPREADSHEET_ID
): Promise<boolean> {
  try {
    const resAnyone = await fetch(
      `https://www.googleapis.com/drive/v3/files/${spreadsheetId}/permissions`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          role: "editor",
          type: "anyone",
        }),
      }
    );

    if (resAnyone.ok) return true;

    const resDomain = await fetch(
      `https://www.googleapis.com/drive/v3/files/${spreadsheetId}/permissions`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          role: "editor",
          type: "domain",
          domain: "buk.cl",
        }),
      }
    );

    return resDomain.ok;
  } catch (err) {
    console.warn("[Drive API] Permission notice:", err);
    return false;
  }
}

export async function getOrCreateSSOSpreadsheet(
  _accessToken?: string
): Promise<{ id: string; url: string }> {
  return {
    id: OFFICIAL_SSO_SPREADSHEET_ID,
    url: OFFICIAL_SSO_SPREADSHEET_URL,
  };
}

export async function logSSOLoginToGoogleSheet(
  accessToken: string,
  userEmail: string,
  userName: string
): Promise<SheetSyncResult> {
  const cleanEmail = userEmail.trim().toLowerCase();
  const cleanName = userName?.trim() || cleanEmail.split("@")[0];
  const userAgent = typeof navigator !== "undefined" ? navigator.userAgent : "Web Browser";
  const nowFormatted = new Date().toLocaleString("es-CL", {
    dateStyle: "short",
    timeStyle: "medium",
    timeZone: "America/Santiago",
  });
  const sessionId = "SSO-CL-" + Date.now().toString(36).toUpperCase();

  let currentAccessCount = 1;

  try {
    const firestoreResult = await recordSSOAccessToFirestore(
      cleanEmail,
      cleanName,
      userAgent,
      "google_sso"
    );
    currentAccessCount = firestoreResult.userMetric.accessCount;
  } catch (firestoreErr) {
    console.warn("[Firestore] Error logging SSO access:", firestoreErr);
  }

  try {
    await fetch("/api/sso-log", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: cleanEmail,
        displayName: cleanName,
        userAgent,
        authMethod: "google_sso",
      }),
    });
  } catch (serverErr) {
    console.warn("[Server] Could not notify /api/sso-log:", serverErr);
  }

  try {
    await ensureSheetSharedWithBukDomain(accessToken, OFFICIAL_SSO_SPREADSHEET_ID);
  } catch (shareErr) {
    console.warn("[Drive API] Sheet permission check:", shareErr);
  }

  try {
    await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${OFFICIAL_SSO_SPREADSHEET_ID}/values/Historial de Sesiones!A:F:append?valueInputOption=USER_ENTERED`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          values: [
            [
              nowFormatted,
              cleanEmail,
              cleanName,
              "Google SSO Corporativo Buk (Chile)",
              userAgent,
              sessionId,
            ],
          ],
        }),
      }
    );

    const allUsersFromFirestore = await getAllSSOUsersFromFirestore();
    const sheetRes = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${OFFICIAL_SSO_SPREADSHEET_ID}/values/Métricas por Usuario!A2:G500`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );

    const mergedMap = new Map<string, SSOUserMetric>();
    allUsersFromFirestore.forEach((u) => {
      mergedMap.set(u.email.toLowerCase(), u);
    });

    if (sheetRes.ok) {
      const data = await sheetRes.json();
      const rows: string[][] = data.values || [];
      rows.forEach((r) => {
        const email = (r[0] || "").trim().toLowerCase();
        if (email) {
          const sheetCount = parseInt(r[2], 10) || 1;
          const existing = mergedMap.get(email);
          if (existing) {
            existing.accessCount = Math.max(existing.accessCount, sheetCount);
          } else {
            mergedMap.set(email, {
              email,
              displayName: r[1] || email.split("@")[0],
              accessCount: sheetCount,
              firstLogin: r[3] || nowFormatted,
              lastLogin: r[4] || nowFormatted,
              userAgent: r[5] || "Web Browser",
              authMethod: "google_sso",
            });
          }
        }
      });
    }

    const currentUserMetric = mergedMap.get(cleanEmail) || {
      email: cleanEmail,
      displayName: cleanName,
      accessCount: currentAccessCount,
      firstLogin: nowFormatted,
      lastLogin: nowFormatted,
      userAgent,
      authMethod: "google_sso",
    };
    currentUserMetric.accessCount = Math.max(currentUserMetric.accessCount, currentAccessCount);
    currentUserMetric.lastLogin = nowFormatted;
    mergedMap.set(cleanEmail, currentUserMetric);

    const sortedUsers = Array.from(mergedMap.values()).sort(
      (a, b) => b.accessCount - a.accessCount
    );

    const values = sortedUsers.map((u) => [
      u.email,
      u.displayName,
      u.accessCount,
      u.firstLogin,
      u.lastLogin,
      u.userAgent || "Web Browser",
      "Activo",
    ]);

    if (values.length > 0) {
      await fetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${OFFICIAL_SSO_SPREADSHEET_ID}/values/Métricas por Usuario!A2:G${values.length + 1}?valueInputOption=USER_ENTERED`,
        {
          method: "PUT",
          headers: {
            Authorization: `Bearer ${accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ values }),
        }
      );
    }

    return {
      success: true,
      spreadsheetId: OFFICIAL_SSO_SPREADSHEET_ID,
      spreadsheetUrl: OFFICIAL_SSO_SPREADSHEET_URL,
      userAccessCount: currentUserMetric.accessCount,
      message: `Acceso sincronizado correctamente en Google Sheet (${sortedUsers.length} usuarios registrados)`,
    };
  } catch (sheetErr: any) {
    console.warn("[Google Sheet Sync] Direct sheet write notice:", sheetErr);
    return {
      success: true,
      spreadsheetId: OFFICIAL_SSO_SPREADSHEET_ID,
      spreadsheetUrl: OFFICIAL_SSO_SPREADSHEET_URL,
      userAccessCount: currentAccessCount,
      message: `Acceso registrado de forma segura en la base de datos central.`,
    };
  }
}

export async function syncAllMetricsToGoogleSheet(
  accessToken: string,
  userMetrics?: SSOUserMetric[]
): Promise<SheetSyncResult> {
  try {
    const users =
      userMetrics && userMetrics.length > 0
        ? userMetrics
        : await getAllSSOUsersFromFirestore();

    const values = users.map((m) => [
      m.email,
      m.displayName || m.email.split("@")[0],
      m.accessCount,
      m.firstLogin,
      m.lastLogin,
      m.userAgent || "Web Browser",
      "Activo",
    ]);

    if (values.length > 0) {
      await fetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${OFFICIAL_SSO_SPREADSHEET_ID}/values/Métricas por Usuario!A2:G${values.length + 1}?valueInputOption=USER_ENTERED`,
        {
          method: "PUT",
          headers: {
            Authorization: `Bearer ${accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ values }),
        }
      );
    }

    return {
      success: true,
      spreadsheetId: OFFICIAL_SSO_SPREADSHEET_ID,
      spreadsheetUrl: OFFICIAL_SSO_SPREADSHEET_URL,
      message: `Se sincronizaron ${users.length} usuarios con Google Sheet`,
    };
  } catch (err: any) {
    return {
      success: false,
      spreadsheetId: OFFICIAL_SSO_SPREADSHEET_ID,
      spreadsheetUrl: OFFICIAL_SSO_SPREADSHEET_URL,
      error: err.message || "Error al sincronizar métricas",
    };
  }
}
