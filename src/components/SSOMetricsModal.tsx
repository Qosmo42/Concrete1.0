import React, { useState, useEffect } from "react";
import {
  X,
  FileSpreadsheet,
  ExternalLink,
  RefreshCw,
  Users,
  Activity,
  Search,
  Download,
  CheckCircle2,
  AlertCircle,
  ShieldCheck,
  Clock,
  Copy,
  Check,
  Link2,
  Edit3,
} from "lucide-react";
import * as XLSX from "xlsx";
import { SSOUserMetric, SSOLogEntry, SSOSheetConfig } from "../types";
import { getAccessToken, signInWithGoogleBuk } from "../services/googleAuth";
import { syncAllMetricsToGoogleSheet } from "../services/sheetsService";
import {
  getAllSSOUsersFromFirestore,
  getRecentSSOLogsFromFirestore,
} from "../services/firebase";

interface SSOMetricsModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUserEmail?: string | null;
}

export default function SSOMetricsModal({
  isOpen,
  onClose,
  currentUserEmail,
}: SSOMetricsModalProps) {
  const [activeTab, setActiveTab] = useState<"users" | "logs">("users");
  const [searchTerm, setSearchTerm] = useState("");
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncStatus, setSyncStatus] = useState<{
    type: "success" | "error" | "info";
    text: string;
  } | null>(null);

  const [metrics, setMetrics] = useState<SSOUserMetric[]>([]);
  const [logs, setLogs] = useState<SSOLogEntry[]>([]);
  const [totalLogins, setTotalLogins] = useState(0);
  const [sheetConfig, setSheetConfig] = useState<SSOSheetConfig>({
    spreadsheetId: null,
    spreadsheetUrl: null,
  });

  const [copied, setCopied] = useState(false);
  const [showConfigUrl, setShowConfigUrl] = useState(false);
  const [customUrlInput, setCustomUrlInput] = useState("");

  const fetchMetrics = async () => {
    setLoading(true);
    try {
      let apiUsers: SSOUserMetric[] = [];
      let apiLogs: SSOLogEntry[] = [];
      try {
        const res = await fetch("/api/sso-metrics");
        if (res.ok) {
          const data = await res.json();
          apiUsers = data.userMetrics || [];
          apiLogs = data.logs || [];
          if (data.sheetConfig) {
            setSheetConfig(data.sheetConfig);
          }
        }
      } catch (e) {
        console.warn("Backend fetch metrics warning:", e);
      }

      let firestoreUsers: SSOUserMetric[] = [];
      let firestoreLogs: SSOLogEntry[] = [];
      try {
        firestoreUsers = await getAllSSOUsersFromFirestore();
        firestoreLogs = await getRecentSSOLogsFromFirestore();
      } catch (fErr) {
        console.warn("Firestore fetch metrics warning:", fErr);
      }

      const userMap = new Map<string, SSOUserMetric>();
      [...apiUsers, ...firestoreUsers].forEach((u) => {
        const key = u.email.toLowerCase().trim();
        const existing = userMap.get(key);
        if (existing) {
          existing.accessCount = Math.max(existing.accessCount, u.accessCount);
        } else {
          userMap.set(key, { ...u });
        }
      });
      const combinedUsers = Array.from(userMap.values()).sort(
        (a, b) => b.accessCount - a.accessCount
      );
      const combinedLogs = [...firestoreLogs, ...apiLogs].slice(0, 100);

      setMetrics(combinedUsers);
      setLogs(combinedLogs);
      setTotalLogins(combinedUsers.reduce((acc, u) => acc + u.accessCount, 0));
    } catch (err) {
      console.error("Error fetching SSO metrics:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      fetchMetrics();
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const filteredMetrics = metrics.filter(
    (m) =>
      m.email.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (m.displayName && m.displayName.toLowerCase().includes(searchTerm.toLowerCase()))
  );

  const filteredLogs = logs.filter(
    (l) =>
      l.email.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (l.displayName && l.displayName.toLowerCase().includes(searchTerm.toLowerCase()))
  );

  const handleManualSyncToSheet = async () => {
    setSyncing(true);
    setSyncStatus({
      type: "info",
      text: "Conectando con Google y preparando la hoja de cálculo...",
    });

    try {
      let token = await getAccessToken();

      if (!token) {
        setSyncStatus({
          type: "info",
          text: "Autorizando con tu cuenta de Google Buk para sincronizar el Google Sheet...",
        });
        const authResult = await signInWithGoogleBuk();
        token = authResult.accessToken;
      }

      const result = await syncAllMetricsToGoogleSheet(token, metrics);
      if (result.success && result.spreadsheetUrl) {
        setSheetConfig({
          spreadsheetId: result.spreadsheetId,
          spreadsheetUrl: result.spreadsheetUrl,
        });
        setSyncStatus({
          type: "success",
          text: "¡Google Sheet sincronizado con éxito!",
        });
        fetchMetrics();
      } else {
        setSyncStatus({
          type: "error",
          text: result.error || "No se pudo sincronizar con Google Sheet.",
        });
      }
    } catch (err: any) {
      setSyncStatus({
        type: "error",
        text: err.message || "Error al sincronizar con Google Sheet.",
      });
    } finally {
      setSyncing(false);
    }
  };

  const handleCopyUrl = () => {
    if (sheetConfig.spreadsheetUrl) {
      navigator.clipboard.writeText(sheetConfig.spreadsheetUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
  };

  const handleSaveCustomUrl = async () => {
    if (!customUrlInput.trim()) return;
    try {
      let sheetId = customUrlInput.trim();
      let fullUrl = customUrlInput.trim();
      const match = customUrlInput.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
      if (match && match[1]) {
        sheetId = match[1];
        fullUrl = `https://docs.google.com/spreadsheets/d/${sheetId}/edit`;
      } else {
        fullUrl = `https://docs.google.com/spreadsheets/d/${sheetId}/edit`;
      }

      const res = await fetch("/api/sso-sheet-config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ spreadsheetId: sheetId, spreadsheetUrl: fullUrl }),
      });
      if (res.ok) {
        setSheetConfig({ spreadsheetId: sheetId, spreadsheetUrl: fullUrl });
        setShowConfigUrl(false);
        setSyncStatus({
          type: "success",
          text: "Enlace de Google Sheet vinculado correctamente.",
        });
      }
    } catch (e: any) {
      setSyncStatus({ type: "error", text: "No se pudo guardar el enlace de Google Sheet." });
    }
  };

  const handleExportExcel = () => {
    const wb = XLSX.utils.book_new();
    const usersData = metrics.map((m) => ({
      "Correo Buk": m.email,
      "Nombre de Usuario": m.displayName,
      "Cantidad de Accesos": m.accessCount,
      "Primer Ingreso": m.firstLogin,
      "Último Ingreso": m.lastLogin,
      Método: "Google SSO",
      Navegador: m.userAgent || "",
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(usersData), "Métricas por Usuario");

    const logsData = logs.map((l) => ({
      "Fecha y Hora": l.timestamp,
      Correo: l.email,
      Nombre: l.displayName,
      Método: l.authMethod,
      "ID Registro": l.id,
      Navegador: l.userAgent,
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(logsData), "Historial de Sesiones");

    XLSX.writeFile(wb, `Reporte_Accesos_SSO_Buk_CL_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="bg-slate-900 text-white p-5 flex items-center justify-between border-b border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-600/30 border border-blue-500/40 flex items-center justify-center text-blue-400">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold flex items-center gap-2">
                Panel de Métricas de Uso SSO (Buk Chile)
                <span className="text-[10px] bg-blue-500/20 text-blue-300 border border-blue-400/30 px-2 py-0.5 rounded-full font-mono uppercase tracking-wider">
                  Google Sheets Live
                </span>
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Registro automático de ingresos corporativos (@buk.cl) y frecuencia de uso
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-white p-1.5 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="bg-slate-50 border-b border-slate-200 p-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="bg-white p-3 rounded-xl border border-slate-200/80 shadow-xs flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
              <Activity className="w-5 h-5" />
            </div>
            <div>
              <div className="text-[11px] text-slate-500 font-medium">Total de Ingresos</div>
              <div className="text-xl font-bold text-slate-900 leading-tight">{totalLogins}</div>
            </div>
          </div>

          <div className="bg-white p-3 rounded-xl border border-slate-200/80 shadow-xs flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <div className="text-[11px] text-slate-500 font-medium">Usuarios Únicos Buk</div>
              <div className="text-xl font-bold text-slate-900 leading-tight">{metrics.length}</div>
            </div>
          </div>

          <div className="bg-white p-3 rounded-xl border border-slate-200/80 shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-[11px] text-slate-500 font-medium">Google Sheet Vinculado</div>
                <div className="text-xs font-semibold text-emerald-700 flex items-center gap-1 mt-0.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                  <span className="truncate max-w-[140px]">
                    {sheetConfig.spreadsheetUrl ? "Hoja Activa en Drive" : "Sin vincular"}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                {sheetConfig.spreadsheetUrl ? (
                  <>
                    <button
                      onClick={handleCopyUrl}
                      className="inline-flex items-center gap-1 text-[11px] bg-slate-100 hover:bg-slate-200 text-slate-700 px-2 py-1 rounded-md transition-colors cursor-pointer"
                    >
                      {copied ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                      <span>{copied ? "¡Copiado!" : "Copiar"}</span>
                    </button>
                    <a
                      href={sheetConfig.spreadsheetUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs bg-emerald-600 hover:bg-emerald-500 text-white font-semibold px-2.5 py-1 rounded-md shadow-xs transition-colors"
                    >
                      <span>Abrir</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </>
                ) : (
                  <button
                    onClick={handleManualSyncToSheet}
                    disabled={syncing}
                    className="inline-flex items-center gap-1 text-xs bg-blue-600 hover:bg-blue-500 text-white font-semibold px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer"
                  >
                    <span>Sincronizar</span>
                  </button>
                )}
                <button
                  onClick={() => setShowConfigUrl(!showConfigUrl)}
                  className="p-1 text-slate-400 hover:text-slate-600 rounded hover:bg-slate-100 transition-colors cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>

        {showConfigUrl && (
          <div className="bg-blue-50/70 border-b border-blue-200 p-3.5 flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <div className="text-xs text-blue-900 font-medium flex items-center gap-1.5 whitespace-nowrap">
              <Link2 className="w-4 h-4 text-blue-600" />
              <span>URL o ID de Google Sheet:</span>
            </div>
            <input
              type="text"
              placeholder="https://docs.google.com/spreadsheets/d/TU_ID_AQUI/edit"
              value={customUrlInput}
              onChange={(e) => setCustomUrlInput(e.target.value)}
              className="flex-1 px-3 py-1.5 text-xs bg-white border border-blue-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono"
            />
            <div className="flex items-center gap-1.5">
              <button
                onClick={handleSaveCustomUrl}
                className="px-3 py-1.5 text-xs font-semibold bg-blue-600 hover:bg-blue-500 text-white rounded-lg transition-colors cursor-pointer"
              >
                Vincular
              </button>
              <button
                onClick={() => setShowConfigUrl(false)}
                className="px-2.5 py-1.5 text-xs text-slate-500 hover:text-slate-700 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
              >
                Cancelar
              </button>
            </div>
          </div>
        )}

        {syncStatus && (
          <div
            className={`px-4 py-2.5 text-xs flex items-center justify-between border-b ${
              syncStatus.type === "success"
                ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                : syncStatus.type === "info"
                ? "bg-blue-50 text-blue-800 border-blue-200"
                : "bg-red-50 text-red-800 border-red-200"
            }`}
          >
            <div className="flex items-center gap-2">
              {syncStatus.type === "success" ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              ) : syncStatus.type === "info" ? (
                <RefreshCw className="w-4 h-4 text-blue-600 animate-spin" />
              ) : (
                <AlertCircle className="w-4 h-4 text-red-600" />
              )}
              <span>{syncStatus.text}</span>
            </div>
            <button onClick={() => setSyncStatus(null)} className="text-slate-400 hover:text-slate-600">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-white">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setActiveTab("users")}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                activeTab === "users"
                  ? "bg-blue-600 text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              Métricas por Usuario ({filteredMetrics.length})
            </button>
            <button
              onClick={() => setActiveTab("logs")}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                activeTab === "logs"
                  ? "bg-blue-600 text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              Historial de Sesiones ({logs.length})
            </button>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative w-56">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
              <input
                type="text"
                placeholder="Buscar por correo o nombre..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>

            <button
              onClick={fetchMetrics}
              disabled={loading}
              className="p-1.5 text-slate-500 hover:text-slate-800 border border-slate-300 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
            </button>

            <button
              onClick={handleManualSyncToSheet}
              disabled={syncing}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? "animate-spin" : ""}`} />
              <span>Sincronizar Sheet</span>
            </button>

            <button
              onClick={handleExportExcel}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 rounded-lg transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Excel</span>
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-auto p-4 bg-slate-50/50">
          {activeTab === "users" ? (
            filteredMetrics.length === 0 ? (
              <div className="text-center py-12 text-slate-400">
                <Users className="w-10 h-10 mx-auto text-slate-300 mb-2" />
                <p className="text-sm font-medium">No se encontraron usuarios registrados.</p>
              </div>
            ) : (
              <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-100 text-slate-700 font-semibold border-b border-slate-200">
                    <tr>
                      <th className="py-2.5 px-4">Usuario Buk</th>
                      <th className="py-2.5 px-4 text-center">N° de Accesos</th>
                      <th className="py-2.5 px-4">Primer Ingreso</th>
                      <th className="py-2.5 px-4">Último Ingreso</th>
                      <th className="py-2.5 px-4 text-center">Estado</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredMetrics.map((user) => {
                      const isCurrent =
                        currentUserEmail &&
                        user.email.toLowerCase() === currentUserEmail.toLowerCase();
                      return (
                        <tr
                          key={user.email}
                          className={`hover:bg-slate-50 ${isCurrent ? "bg-blue-50/40" : ""}`}
                        >
                          <td className="py-3 px-4">
                            <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                              <span>{user.displayName || user.email.split("@")[0]}</span>
                              {isCurrent && (
                                <span className="text-[10px] bg-blue-100 text-blue-700 px-1.5 py-0.2 rounded font-mono font-medium">
                                  Tú
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500 font-mono mt-0.5">
                              {user.email}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-center">
                            <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold bg-blue-100 text-blue-800 font-mono">
                              {user.accessCount} {user.accessCount === 1 ? "vez" : "veces"}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-slate-600 text-[11px]">{user.firstLogin}</td>
                          <td className="py-3 px-4 text-slate-900 font-medium text-[11px]">
                            {user.lastLogin}
                          </td>
                          <td className="py-3 px-4 text-center">
                            <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full font-medium">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                              Activo
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )
          ) : filteredLogs.length === 0 ? (
            <div className="text-center py-12 text-slate-400">
              <Clock className="w-10 h-10 mx-auto text-slate-300 mb-2" />
              <p className="text-sm font-medium">No hay registros de sesiones aún.</p>
            </div>
          ) : (
            <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-100 text-slate-700 font-semibold border-b border-slate-200">
                  <tr>
                    <th className="py-2.5 px-4">Fecha y Hora</th>
                    <th className="py-2.5 px-4">Usuario</th>
                    <th className="py-2.5 px-4">Método</th>
                    <th className="py-2.5 px-4">ID de Sesión</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-4 text-slate-700 font-mono text-[11px]">
                        {log.timestamp}
                      </td>
                      <td className="py-2.5 px-4">
                        <span className="font-semibold text-slate-900">{log.displayName}</span>
                        <span className="text-[11px] text-slate-500 block font-mono">
                          {log.email}
                        </span>
                      </td>
                      <td className="py-2.5 px-4">
                        <span className="inline-flex items-center gap-1 text-[11px] text-blue-700 bg-blue-50 px-2 py-0.5 rounded font-medium">
                          <ShieldCheck className="w-3 h-3 text-blue-600" />
                          Google SSO
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-slate-400 font-mono text-[10px]">{log.id}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="bg-slate-50 p-4 border-t border-slate-200 flex items-center justify-between text-xs text-slate-500">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-500" />
            <span>Google Sheets API v4 & Firestore sincronizados.</span>
          </div>
          <button
            onClick={onClose}
            className="bg-slate-900 hover:bg-slate-800 text-white font-semibold px-4 py-1.5 rounded-lg transition-colors cursor-pointer"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
}
