import React, { useState } from "react";
import {
  ChileConceptMapping,
  ChileCompany,
  ChileCompanyMode,
  CustomBukCode,
  ChileErpFile,
  EstructuraItemsSets,
  ChileLoadLevel,
} from "./types";
import { getDefaultEstructuraSets } from "./chileLogic";
import PasswordAuthGate from "./components/PasswordAuthGate";
import SSOMetricsModal from "./components/SSOMetricsModal";
import StepConfigAndItems from "./components/StepConfigAndItems";
import StepErpUpload from "./components/StepErpUpload";
import StepChileMapping from "./components/StepChileMapping";
import StepChileExport from "./components/StepChileExport";
import { logoutGoogleBuk } from "./services/googleAuth";
import {
  ClipboardList,
  Calendar,
  BrainCircuit,
  ArrowUpRight,
  HelpCircle,
  Lock,
  BarChart3,
} from "lucide-react";

export default function App() {
  const [authUser, setAuthUser] = useState<string | null>(() => {
    return sessionStorage.getItem("buk_auth_user") || null;
  });
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => {
    return sessionStorage.getItem("buk_sso_auth") === "true";
  });
  const [isSSOModalOpen, setIsSSOModalOpen] = useState<boolean>(false);

  const [step, setStep] = useState<number>(1);
  const [companyMode, setCompanyMode] = useState<ChileCompanyMode>("single");
  const [companies, setCompanies] = useState<ChileCompany[]>([
    {
      id: "comp-1",
      name: "Empresa 1",
      rut: "",
    },
  ]);
  const [loadLevel, setLoadLevel] = useState<ChileLoadLevel>("3");
  const [estructuraItems, setEstructuraItems] = useState<EstructuraItemsSets>(
    () => getDefaultEstructuraSets()
  );
  const [estructuraFileName, setEstructuraFileName] = useState<string>("");
  const [customCodes, setCustomCodes] = useState<CustomBukCode[]>([]);
  const [erpFiles, setErpFiles] = useState<ChileErpFile[]>([]);
  const [mappings, setMappings] = useState<ChileConceptMapping[]>([]);
  const [auditBypassLogs, setAuditBypassLogs] = useState<string[]>([]);
  const [auditAiLogs, setAuditAiLogs] = useState<string[]>([]);

  const handleAuthenticate = (userEmail?: string) => {
    sessionStorage.setItem("buk_sso_auth", "true");
    const mail = userEmail || "consultor.chile@buk.cl";
    sessionStorage.setItem("buk_auth_user", mail);
    setAuthUser(mail);
    setIsAuthenticated(true);
  };

  const handleLogout = async () => {
    try {
      await logoutGoogleBuk();
    } catch {
      // ignore
    }
    sessionStorage.removeItem("buk_sso_auth");
    sessionStorage.removeItem("buk_auth_user");
    setAuthUser(null);
    setIsAuthenticated(false);
  };

  const handleChangeLoadLevel = (newLevel: ChileLoadLevel) => {
    setLoadLevel(newLevel);
    // Reset mappings so Step 3 re-runs with the new LoadLevel options
    setMappings([]);
  };

  const handleUpdateErpFiles: React.Dispatch<
    React.SetStateAction<ChileErpFile[]>
  > = (updater) => {
    setErpFiles(updater);
    setMappings([]);
  };

  const handleResetAll = () => {
    setStep(1);
    setErpFiles([]);
    setMappings([]);
    setAuditBypassLogs([]);
    setAuditAiLogs([]);
  };

  const stepsList = [
    {
      num: 1,
      name: "Empresas y Nivel",
      icon: ClipboardList,
      desc: "RUTs Mód 11 y Estructura Ítems",
    },
    {
      num: 2,
      name: "Libros ERP / LRE",
      icon: Calendar,
      desc: "Carga de 1 a 12 periodos",
    },
    {
      num: 3,
      name: "Tabla de Control IA",
      icon: BrainCircuit,
      desc: "Bypass LRE + Escáner + Gemini",
    },
    {
      num: 4,
      name: "Cierre y ZIP Buk",
      icon: ArrowUpRight,
      desc: "5 Hojas + Auditoría 4 Frentes",
    },
  ];

  if (!isAuthenticated) {
    return <PasswordAuthGate onAuthenticate={handleAuthenticate} />;
  }

  return (
    <div
      className="min-h-screen bg-slate-50/55 flex flex-col font-sans antialiased"
      id="app-viewport"
    >
      {/* Corporate Header */}
      <header className="bg-slate-950 text-white border-b border-slate-900 shadow-md py-4 px-6 sticky top-0 z-40">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="bg-blue-600 rounded-lg p-2.5 flex items-center justify-center shadow-inner w-9 h-9">
              <span className="font-display font-black text-white text-lg leading-none tracking-tight">
                H
              </span>
            </div>
            <div>
              <h1 className="text-base font-bold tracking-tight font-display flex items-center gap-2 text-white">
                Historiador Chile
                <span className="text-[10px] bg-indigo-550/60 text-indigo-200 border border-indigo-500/30 px-2 py-0.5 rounded-full font-bold uppercase tracking-widest font-mono">
                  Buk Copiloto v8.0
                </span>
              </h1>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Homologación de Libros de Remuneraciones (ERP / LRE) y Cierre
                Matemático en 5 Hojas Oficiales Buk
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setIsSSOModalOpen(true)}
              className="flex items-center gap-1.5 text-xs text-indigo-300 hover:text-white bg-slate-900 hover:bg-slate-800 border border-slate-800 px-3 py-1.5 rounded-lg transition-colors cursor-pointer"
            >
              <BarChart3 className="w-3.5 h-3.5 text-indigo-400" />
              <span className="hidden md:inline">Métricas SSO</span>
            </button>

            {authUser && (
              <div className="hidden sm:flex items-center gap-2 bg-slate-900 border border-slate-800 px-3 py-1.5 rounded-lg text-xs">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
                <span className="text-slate-300 font-mono text-[11px]">
                  {authUser}
                </span>
              </div>
            )}

            <button
              type="button"
              onClick={handleLogout}
              title="Cerrar sesión"
              className="flex items-center gap-1.5 text-xs text-slate-400 hover:text-white bg-slate-900 hover:bg-slate-800 border border-slate-800 px-3 py-1.5 rounded-lg transition-colors cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5 text-slate-400" />
              <span>Salir</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 py-8 space-y-6">
        {/* 4-Step Progress Tracker */}
        <div
          className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs"
          id="progress-tracker"
        >
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 relative">
            {stepsList.map((s) => {
              const isActive = step === s.num;
              const isCompleted = step > s.num;

              return (
                <div
                  key={s.num}
                  onClick={() => {
                    if (s.num === 1) setStep(1);
                    else if (s.num === 2 && companies.every((c) => c.rut))
                      setStep(2);
                    else if (s.num === 3 && erpFiles.length > 0) setStep(3);
                    else if (s.num === 4 && mappings.length > 0) setStep(4);
                  }}
                  className={`flex items-start gap-3 p-3 rounded-lg border transition-all cursor-pointer select-none ${
                    isActive
                      ? "border-indigo-200 bg-indigo-50/40 shadow-xs"
                      : isCompleted
                      ? "border-emerald-100 bg-emerald-50/20"
                      : "border-slate-50 bg-transparent hover:bg-slate-50/50"
                  }`}
                >
                  <div
                    className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                      isActive
                        ? "bg-indigo-600 text-white font-bold"
                        : isCompleted
                        ? "bg-emerald-600 text-white"
                        : "bg-slate-100 text-slate-400 font-bold"
                    }`}
                  >
                    {isCompleted ? "✓" : s.num}
                  </div>
                  <div className="min-w-0">
                    <span
                      className={`block text-xs font-bold leading-none ${
                        isActive
                          ? "text-indigo-900"
                          : isCompleted
                          ? "text-slate-800"
                          : "text-slate-500"
                      }`}
                    >
                      {s.name}
                    </span>
                    <span className="block text-[10px] text-slate-400 mt-1 font-medium truncate">
                      {s.desc}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Active Step Container */}
        <div className="transition-all duration-300">
          {step === 1 && (
            <StepConfigAndItems
              companyMode={companyMode}
              setCompanyMode={setCompanyMode}
              companies={companies}
              setCompanies={setCompanies}
              loadLevel={loadLevel}
              setLoadLevel={handleChangeLoadLevel}
              estructuraItems={estructuraItems}
              setEstructuraItems={(sets) => {
                setEstructuraItems(sets);
                setMappings([]);
              }}
              estructuraFileName={estructuraFileName}
              setEstructuraFileName={setEstructuraFileName}
              onNext={() => setStep(2)}
            />
          )}

          {step === 2 && (
            <StepErpUpload
              companies={companies}
              erpFiles={erpFiles}
              setErpFiles={handleUpdateErpFiles}
              onBack={() => setStep(1)}
              onNext={() => setStep(3)}
            />
          )}

          {step === 3 && (
            <StepChileMapping
              erpFiles={erpFiles}
              loadLevel={loadLevel}
              estructuraItems={estructuraItems}
              customCodes={customCodes}
              setCustomCodes={setCustomCodes}
              mappings={mappings}
              setMappings={setMappings}
              auditBypassLogs={auditBypassLogs}
              setAuditBypassLogs={setAuditBypassLogs}
              auditAiLogs={auditAiLogs}
              setAuditAiLogs={setAuditAiLogs}
              onBack={() => setStep(2)}
              onNext={() => setStep(4)}
            />
          )}

          {step === 4 && (
            <StepChileExport
              erpFiles={erpFiles}
              mappings={mappings}
              loadLevel={loadLevel}
              auditBypassLogs={auditBypassLogs}
              auditAiLogs={auditAiLogs}
              onBack={() => setStep(3)}
              onReset={handleResetAll}
            />
          )}
        </div>
      </main>

      {/* Footer */}
      <footer className="bg-white border-t border-slate-200 py-6 mt-12 text-slate-400 text-xs">
        <div className="max-w-7xl mx-auto px-4 flex flex-col md:flex-row items-center justify-between gap-4">
          <div className="flex items-center flex-wrap gap-2">
            <HelpCircle className="w-4 h-4 text-slate-400" />
            <span>Hojas del template oficial Buk Chile:</span>
            <span className="bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded font-mono text-[10px]">
              Liquidaciones (45 cols)
            </span>
            <span className="bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded font-mono text-[10px]">
              Haberes Imponibles
            </span>
            <span className="bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded font-mono text-[10px]">
              Haberes No Imponibles
            </span>
            <span className="bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded font-mono text-[10px]">
              Descuentos
            </span>
            <span className="bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded font-mono text-[10px]">
              Líneas de Finiquito
            </span>
          </div>
          <div>
            <span>Historiador Chile &copy; 2026 · Buk Copiloto</span>
          </div>
        </div>
      </footer>

      <SSOMetricsModal
        isOpen={isSSOModalOpen}
        onClose={() => setIsSSOModalOpen(false)}
        currentUserEmail={authUser}
      />
    </div>
  );
}
