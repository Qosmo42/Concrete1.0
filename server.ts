import express from "express";
import { createServer as createViteServer } from "vite";
import path from "path";
import fs from "fs";
import { GoogleGenAI, Type } from "@google/genai";
import "dotenv/config";

// Persistent file storage for SSO Access Logs & Metrics
const SSO_DB_FILE = path.join(process.cwd(), ".sso-metrics-db.json");

interface SSOLogEntry {
  id: string;
  timestamp: string;
  email: string;
  displayName: string;
  userAgent: string;
  authMethod: "google_sso" | "password";
}

interface SSOUserMetric {
  email: string;
  displayName: string;
  accessCount: number;
  firstLogin: string;
  lastLogin: string;
  userAgent: string;
  authMethod: "google_sso" | "password";
}

interface SSODatabase {
  logs: SSOLogEntry[];
  userMetrics: Record<string, SSOUserMetric>;
  sheetConfig: {
    spreadsheetId: string | null;
    spreadsheetUrl: string | null;
  };
}

const DEFAULT_OFFICIAL_SHEET_ID = "1zfSsmBWsm1foU8jQZGwIEBDF0HmyFpG_788vK5Wtc64";
const DEFAULT_OFFICIAL_SHEET_URL = `https://docs.google.com/spreadsheets/d/${DEFAULT_OFFICIAL_SHEET_ID}/edit`;

function loadSSODatabase(): SSODatabase {
  try {
    if (fs.existsSync(SSO_DB_FILE)) {
      const raw = fs.readFileSync(SSO_DB_FILE, "utf-8");
      const parsed = JSON.parse(raw);
      return {
        logs: Array.isArray(parsed.logs) ? parsed.logs : [],
        userMetrics: parsed.userMetrics || {},
        sheetConfig: parsed.sheetConfig?.spreadsheetId
          ? parsed.sheetConfig
          : {
              spreadsheetId: DEFAULT_OFFICIAL_SHEET_ID,
              spreadsheetUrl: DEFAULT_OFFICIAL_SHEET_URL,
            },
      };
    }
  } catch (e) {
    console.warn("Could not read SSO database file, initializing empty DB:", e);
  }
  return {
    logs: [],
    userMetrics: {},
    sheetConfig: {
      spreadsheetId: DEFAULT_OFFICIAL_SHEET_ID,
      spreadsheetUrl: DEFAULT_OFFICIAL_SHEET_URL,
    },
  };
}

function saveSSODatabase(db: SSODatabase) {
  try {
    fs.writeFileSync(SSO_DB_FILE, JSON.stringify(db, null, 2), "utf-8");
  } catch (e) {
    console.warn("Could not write SSO database file:", e);
  }
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json({ limit: "50mb" }));

  // In-memory OTP storage: email -> { code: string, expiresAt: number }
  const otpStore = new Map<string, { code: string; expiresAt: number }>();

  // ============================================================================
  // PASSWORD & OTP AUTHENTICATION ENDPOINTS (IFRAME AI STUDIO RESILIENT)
  // ============================================================================
  app.post("/api/verify-password", (req: any, res: any) => {
    try {
      const { password } = req.body;
      const adminPassword = process.env.PASSWORD_ADMIN;
      const validDefaults = ["buk2024", "buk2025", "buk2026", "historiador2025", "historiador2026", "bukchile2025", "bukchile2026"];

      if (!password) {
        return res.status(400).json({ error: "Por favor, ingresa la contraseña de acceso." });
      }

      const isAuthorized = (adminPassword && password === adminPassword) || validDefaults.includes(password.trim().toLowerCase());

      if (!isAuthorized) {
        return res.status(401).json({ error: "Contraseña incorrecta. Verifica e intenta nuevamente." });
      }

      res.json({ success: true, message: "Acceso autorizado" });
    } catch (err: any) {
      res.status(500).json({ error: "Error interno al verificar la contraseña." });
    }
  });

  app.post("/api/send-otp", (req: any, res: any) => {
    try {
      const { email } = req.body;
      if (!email || typeof email !== "string") {
        return res.status(400).json({ error: "Correo no válido" });
      }

      const cleanEmail = email.trim().toLowerCase();
      const generalBukRegex = /^[a-zA-Z0-9._%+-]+@buk\.[a-z.]{2,8}$/i;
      if (!generalBukRegex.test(cleanEmail)) {
        return res.status(400).json({ error: "El correo debe pertenecer a la organización Buk (@buk.cl, @buk.pe, etc.)" });
      }

      const code = Math.floor(100000 + Math.random() * 900000).toString();
      const expiresAt = Date.now() + 10 * 60 * 1000;
      otpStore.set(cleanEmail, { code, expiresAt });

      console.log(`[AUTH OTP CHILE] Code generated for ${cleanEmail}: ${code}`);

      res.json({
        success: true,
        message: `Código de verificación generado para ${cleanEmail}.`,
        simulatedCode: code,
      });
    } catch (err: any) {
      res.status(500).json({ error: "Error al generar código de verificación." });
    }
  });

  app.post("/api/verify-otp", (req: any, res: any) => {
    try {
      const { email, code } = req.body;
      if (!email || !code) {
        return res.status(400).json({ error: "Correo y código son requeridos." });
      }

      const cleanEmail = email.trim().toLowerCase();
      const record = otpStore.get(cleanEmail);

      if (!record) {
        return res.status(400).json({ error: "No se encontró un código generado para este correo. Solicita uno nuevo." });
      }

      if (Date.now() > record.expiresAt) {
        otpStore.delete(cleanEmail);
        return res.status(400).json({ error: "El código ha expirado. Por favor, solicita uno nuevo." });
      }

      if (record.code !== code.trim()) {
        return res.status(400).json({ error: "Código de verificación incorrecto. Revisa el código ingresado." });
      }

      otpStore.delete(cleanEmail);
      res.json({ success: true, email: cleanEmail, message: "Verificación exitosa" });
    } catch (err: any) {
      res.status(500).json({ error: "Error al verificar código." });
    }
  });

  // ============================================================================
  // SSO LOGGING & METRICS ENDPOINTS
  // ============================================================================
  app.post("/api/sso-log", (req, res) => {
    try {
      const { email, displayName, userAgent, authMethod } = req.body;
      if (!email) {
        return res.status(400).json({ error: "Email es requerido para registrar el acceso." });
      }

      const cleanEmail = String(email).trim().toLowerCase();
      const cleanName = displayName ? String(displayName).trim() : cleanEmail.split("@")[0];
      const nowIso = new Date().toLocaleString("es-CL", {
        timeZone: "America/Santiago",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      });

      const db = loadSSODatabase();

      const logEntry: SSOLogEntry = {
        id: `SSO-${Date.now()}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`,
        timestamp: nowIso,
        email: cleanEmail,
        displayName: cleanName,
        userAgent: userAgent || req.headers["user-agent"] || "Desconocido",
        authMethod: authMethod || "google_sso",
      };

      db.logs.unshift(logEntry);
      if (db.logs.length > 500) {
        db.logs = db.logs.slice(0, 500);
      }

      const existing = db.userMetrics[cleanEmail];
      if (existing) {
        existing.accessCount += 1;
        existing.lastLogin = nowIso;
        existing.displayName = cleanName || existing.displayName;
        existing.userAgent = logEntry.userAgent;
      } else {
        db.userMetrics[cleanEmail] = {
          email: cleanEmail,
          displayName: cleanName,
          accessCount: 1,
          firstLogin: nowIso,
          lastLogin: nowIso,
          userAgent: logEntry.userAgent,
          authMethod: authMethod || "google_sso",
        };
      }

      saveSSODatabase(db);

      return res.json({
        success: true,
        logEntry,
        userMetric: db.userMetrics[cleanEmail],
        allMetrics: Object.values(db.userMetrics).sort((a, b) => b.accessCount - a.accessCount),
        sheetConfig: db.sheetConfig,
      });
    } catch (error: any) {
      console.error("Error in /api/sso-log:", error);
      return res.status(500).json({ error: "No se pudo registrar el acceso SSO." });
    }
  });

  app.get("/api/sso-metrics", (_req, res) => {
    try {
      const db = loadSSODatabase();
      const metricsList = Object.values(db.userMetrics).sort((a, b) => b.accessCount - a.accessCount);
      return res.json({
        success: true,
        totalLogins: db.logs.length,
        uniqueUsers: metricsList.length,
        userMetrics: metricsList,
        logs: db.logs.slice(0, 100),
        sheetConfig: db.sheetConfig,
      });
    } catch (error: any) {
      console.error("Error in /api/sso-metrics:", error);
      return res.status(500).json({ error: "No se pudieron obtener las métricas SSO." });
    }
  });

  app.get("/api/sso-sheet-config", (_req, res) => {
    try {
      const db = loadSSODatabase();
      return res.json({ success: true, sheetConfig: db.sheetConfig });
    } catch (error: any) {
      return res.status(500).json({ error: "No se pudo obtener la configuración de Google Sheet." });
    }
  });

  app.post("/api/sso-sheet-config", (req, res) => {
    try {
      const { spreadsheetId, spreadsheetUrl } = req.body;
      const db = loadSSODatabase();
      db.sheetConfig = {
        spreadsheetId: spreadsheetId || null,
        spreadsheetUrl: spreadsheetUrl || null,
      };
      saveSSODatabase(db);
      return res.json({ success: true, sheetConfig: db.sheetConfig });
    } catch (error: any) {
      return res.status(500).json({ error: "No se pudo guardar la configuración de Google Sheet." });
    }
  });

  // ============================================================================
  // CHILE AI ENDPOINT 1: MONTH DETECTION FALLBACK (extraer_mes_nombre Fallback 4)
  // ============================================================================
  app.post("/api/detect-month", async (req, res) => {
    try {
      const { filename, opcionesMeses } = req.body;
      if (!filename) {
        return res.json({ detectedMonth: null });
      }

      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
        return res.json({ detectedMonth: null });
      }

      const nombreLimpio = String(filename).replace(/\.(xlsx|xls|csv)$/i, "");
      const ai = new GoogleGenAI({ apiKey });

      const prompt = `
Analiza este nombre de archivo de nómina: '${nombreLimpio}'
Extrae el mes y el año al que corresponde.
Responde ÚNICAMENTE en formato 'Mes AAAA' (Ejemplo: 'Octubre 2025', 'Enero 2026').
La primera letra del mes en mayúscula y el año en 4 dígitos.
Si es totalmente imposible deducirlo porque no hay números ni pistas, responde 'NO_DETECTADO'.
      `.trim();

      const response = await ai.models.generateContent({
        model: "gemini-2.5-flash",
        contents: prompt,
        config: {
          temperature: 0.0,
        },
      });

      const respLimpia = (response.text || "").trim().replace(/['"]/g, "");
      if (Array.isArray(opcionesMeses) && opcionesMeses.includes(respLimpia)) {
        return res.json({ detectedMonth: respLimpia });
      }
      return res.json({ detectedMonth: null });
    } catch (error: any) {
      console.warn("Fallback AI month detection error:", error);
      return res.json({ detectedMonth: null });
    }
  });

  // ============================================================================
  // CHILE AI ENDPOINT 2: 9-RULE STATUTORY CONCEPT CLASSIFICATION (/api/map-items)
  // ============================================================================
  app.post("/api/map-items", async (req, res) => {
    try {
      const {
        columnasParaIa,
        opcionesAuxiliar,
        opcionesConcepto,
        opcionesDescLegal,
        opcionesPatronal,
        opcionesFiniquito,
        codigosImp,
        codigosNoImp,
        codigosDesc,
      } = req.body;

      if (!Array.isArray(columnasParaIa) || columnasParaIa.length === 0) {
        return res.json({ mappings: [] });
      }

      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
        return res.status(500).json({
          error: "La clave GEMINI_API_KEY no está configurada en el servidor.",
        });
      }

      const ai = new GoogleGenAI({ apiKey });

      const prompt = `
Eres un consultor experto en nómina chilena para Buk. Clasifica las siguientes columnas de un libro de remuneraciones:
${JSON.stringify(columnasParaIa)}

REGLAS ESTRICTAS DE CLASIFICACIÓN:
1. "Ignorar": Datos demográficos, fechas, nombres de AFP/Isapre, sucursales, centros de costo, tramos, topes, tasas o porcentajes. El campo 'sub' debe ser "Omitir columna".
2. "Auxiliar": Identificadores de empleado/empresa, días trabajados/licencias y CANTIDAD DE HORAS (ej. Nro Horas Extras). Elige el 'sub' de: ${JSON.stringify(opcionesAuxiliar)}.
3. "Liquidación Concepto": Totales sumarizados o bases de cálculo (Total haberes, Total descuentos, Costo empresa, Base tributable, Sueldo líquido). Elige el 'sub' de: ${JSON.stringify(opcionesConcepto)}.
4. "Descuento Legal": Descuentos obligatorios de ley y sus adicionales voluntarios de salud/pensión (Cotización AFP, Salud/Isapre/Fonasa, Adicional de Salud, APV, Seguro de Cesantía trabajador, Impuesto Único). Elige el 'sub' de: ${JSON.stringify(opcionesDescLegal)}.
5. "Aporte Patronal": Costos de cargo del empleador (SIS, Mutual, AFC empleador). Elige el 'sub' de: ${JSON.stringify(opcionesPatronal)}.
6. "Haber Imponible": Pagos en dinero afectos a cotizaciones (Sueldo base, Gratificación, Bonos de producción/metas, Comisiones, MONTO pagado por Horas Extras, Semana Corrida). Elige el 'sub' de esta lista de Buk: ${JSON.stringify(codigosImp)}. Si ninguno coincide semánticamente, usa "Requiere Código".
7. "Haber No Imponible": Asignaciones compensatorias exentas de cotización (Colación, Movilización, Viáticos, Asignación Familiar, Teletrabajo, Cargas, Desgaste herramientas). Elige el 'sub' de esta lista de Buk: ${JSON.stringify(codigosNoImp)}. Si ninguno coincide semánticamente, usa "Requiere Código".
8. "Otro Descuento": Descuentos no previsionales o privados (Anticipos de sueldo, Préstamos empresa, Préstamos CCAF, Créditos, Sindicato, Seguros complementarios, Aguinaldos ya pagados). Elige el 'sub' de esta lista de Buk: ${JSON.stringify(codigosDesc)}. Si ninguno coincide semánticamente, usa "Requiere Código".
9. "Línea Finiquito": Pagos exclusivos por término de contrato (Indemnización años de servicio, mes de aviso, vacaciones proporcionales / feriado). Elige el 'sub' de: ${JSON.stringify(opcionesFiniquito)}.

Devuelve ÚNICAMENTE un arreglo JSON válido.
      `.trim();

      const response = await ai.models.generateContent({
        model: "gemini-2.5-flash",
        contents: prompt,
        config: {
          temperature: 0.0,
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                col: { type: Type.STRING, description: "Nombre exacto de la columna evaluada" },
                cat: { type: Type.STRING, description: "Categoría asignada" },
                sub: { type: Type.STRING, description: "Subcategoría o código Buk asignado" },
                razon: { type: Type.STRING, description: "Explicación breve de la decisión" },
              },
              required: ["col", "cat", "sub", "razon"],
            },
          },
        },
      });

      const textOutput = response.text || "[]";
      const parsedMappings = JSON.parse(textOutput);
      return res.json({ mappings: parsedMappings });
    } catch (error: any) {
      console.error("Error in /api/map-items (Chile):", error);
      return res.status(500).json({
        error: `Error al procesar el mapeo con Gemini AI: ${error.message || "Error interno"}`,
      });
    }
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
