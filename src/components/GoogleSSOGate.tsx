import React, { useState } from "react";
import { ShieldCheck, AlertCircle, RefreshCw, Lock } from "lucide-react";
import { signInWithGoogleBuk } from "../services/googleAuth";
import { logSSOLoginToGoogleSheet } from "../services/sheetsService";

interface GoogleSSOGateProps {
  onAuthenticate: (userEmail: string) => void;
}

export default function GoogleSSOGate({ onAuthenticate }: GoogleSSOGateProps) {
  const [googleLoading, setGoogleLoading] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleGoogleSignIn = async () => {
    setError(null);
    setStatusMessage(null);
    setGoogleLoading(true);

    try {
      setStatusMessage("Iniciando conexión con Google SSO Buk (@buk.cl)...");
      const authResult = await signInWithGoogleBuk();
      const { email, displayName, accessToken } = authResult;

      setStatusMessage("Verificando acceso corporativo y registrando sesión...");

      try {
        await fetch("/api/sso-log", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email,
            displayName,
            userAgent: navigator.userAgent,
            authMethod: "google_sso",
          }),
        });
      } catch (logErr) {
        console.warn("Could not log to backend:", logErr);
      }

      try {
        setStatusMessage("Sincronizando métricas en Google Sheet...");
        await logSSOLoginToGoogleSheet(accessToken, email, displayName);
      } catch (sheetErr) {
        console.warn("Google sheet logging notice:", sheetErr);
      }

      setStatusMessage("¡Bienvenido! Cargando Historiador Chile...");
      onAuthenticate(email);
    } catch (err: any) {
      console.error("SSO Error:", err);
      let msg = err.message || "Error al iniciar sesión con Google.";
      if (msg.includes("popup-closed-by-user")) {
        msg = "Se cerró la ventana de autenticación de Google. Por favor, intenta de nuevo.";
      }
      setError(msg);
    } finally {
      setGoogleLoading(false);
      setStatusMessage(null);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center p-4 font-sans antialiased text-slate-100">
      <div className="fixed inset-0 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-blue-900/25 via-slate-950 to-slate-950 pointer-events-none" />

      <div className="relative w-full max-w-md bg-slate-900/90 border border-slate-800 rounded-2xl p-8 shadow-2xl backdrop-blur-xl space-y-6">
        <div className="text-center space-y-3">
          <div className="mx-auto w-14 h-14 bg-gradient-to-tr from-blue-600 to-indigo-500 rounded-2xl flex items-center justify-center shadow-lg shadow-blue-500/20 ring-1 ring-white/20">
            <Lock className="w-7 h-7 text-white" />
          </div>

          <div>
            <span className="text-[10px] bg-blue-500/10 text-blue-400 border border-blue-500/20 px-2.5 py-0.5 rounded-full font-bold uppercase tracking-widest font-mono">
              Acceso Corporativo Buk Chile
            </span>
            <h1 className="text-2xl font-black text-white font-display tracking-tight mt-2">
              Historiador <span className="text-blue-400">Chile v8.0</span>
            </h1>
            <p className="text-xs text-slate-400 mt-1 leading-relaxed">
              Inicia sesión con tu cuenta corporativa de Buk (<span className="text-slate-200 font-mono">@buk.cl</span>) para acceder al homologador de Cargas Históricas.
            </p>
          </div>
        </div>

        <div className="space-y-4">
          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={googleLoading}
            className="w-full flex items-center justify-center gap-3 bg-white hover:bg-slate-50 text-slate-800 font-semibold py-3.5 px-4 rounded-xl shadow-lg hover:shadow-xl transition-all cursor-pointer border border-slate-200 active:scale-[0.99] disabled:opacity-60 text-sm"
          >
            {googleLoading ? (
              <RefreshCw className="w-5 h-5 text-blue-600 animate-spin" />
            ) : (
              <svg className="w-5 h-5 flex-shrink-0" viewBox="0 0 24 24">
                <path
                  fill="#4285F4"
                  d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.1-6.72-4.93H1.25v3.15C3.26 21.36 7.33 24 12 24z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.28 14.27c-.25-.72-.38-1.49-.38-2.27s.13-1.55.38-2.27V6.58H1.25C.45 8.18 0 10.03 0 12s.45 3.82 1.25 5.42l4.03-3.15z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.33 0 3.26 2.64 1.25 6.58l4.03 3.15c.95-2.83 3.6-4.98 6.72-4.98z"
                />
              </svg>
            )}
            <span className="text-slate-800 font-bold">
              {googleLoading ? "Autenticando..." : "Iniciar sesión con Google (SSO Buk)"}
            </span>
          </button>

          {statusMessage && (
            <div className="flex items-center gap-2 text-xs text-blue-400 bg-blue-950/40 border border-blue-800/40 px-3 py-2.5 rounded-lg">
              <RefreshCw className="w-3.5 h-3.5 animate-spin flex-shrink-0" />
              <span>{statusMessage}</span>
            </div>
          )}

          {error && (
            <div className="flex items-start gap-2.5 bg-red-950/60 border border-red-500/30 text-red-200 text-xs p-3 rounded-xl">
              <AlertCircle className="w-4 h-4 text-red-400 flex-shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}
        </div>

        <div className="pt-3 border-t border-slate-800/80">
          <div className="flex items-center justify-between text-[11px] text-slate-500">
            <span className="flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
              Google SSO Buk & Sheets Live Sync
            </span>
            <span className="font-mono text-[10px] text-slate-500">COE Cargas Históricas CL</span>
          </div>
        </div>
      </div>
    </div>
  );
}
