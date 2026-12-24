import React, { useMemo, useState } from "react";
import { ChileConceptMapping, ChileErpFile, ChileLoadLevel } from "../types";
import {
  executeMathematicalClosureAndAudit,
  generateResultadoCargaMasivaZip,
} from "../chileLogic";
import {
  ArrowLeft,
  CheckCircle2,
  AlertTriangle,
  Download,
  FileArchive,
  FileSpreadsheet,
  FileText,
  RotateCcw,
  Users,
  Calendar,
  ShieldCheck,
} from "lucide-react";

interface Props {
  erpFiles: ChileErpFile[];
  mappings: ChileConceptMapping[];
  loadLevel: ChileLoadLevel;
  auditBypassLogs: string[];
  auditAiLogs: string[];
  onBack: () => void;
  onReset: () => void;
}

export default function StepChileExport({
  erpFiles,
  mappings,
  loadLevel,
  auditBypassLogs,
  auditAiLogs,
  onBack,
  onReset,
}: Props) {
  const [isDownloading, setIsDownloading] = useState(false);

  const closureResult = useMemo(() => {
    return executeMathematicalClosureAndAudit(
      erpFiles,
      mappings,
      loadLevel,
      auditBypassLogs,
      auditAiLogs
    );
  }, [erpFiles, mappings, loadLevel, auditBypassLogs, auditAiLogs]);

  const { summary } = closureResult;

  const handleDownloadZip = async () => {
    setIsDownloading(true);
    try {
      const zipBlob = await generateResultadoCargaMasivaZip(closureResult);
      const url = URL.createObjectURL(zipBlob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "Resultado_Carga_Masiva_Buk.zip";
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setIsDownloading(false);
    }
  };

  const monthNames = closureResult.monthlyWorkbooks.map((w) => w.monthName);

  return (
    <div className="space-y-6">
      {/* Main Hero Card */}
      <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-xs space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-100 pb-5">
          <div className="flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-600 shrink-0">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-bold text-slate-900 font-display">
                  Cierre Matemático y Paquete Oficial Buk Chile (Nivel{" "}
                  {loadLevel})
                </h2>
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800">
                  Listo para Descarga
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-1">
                Se ha completado la consolidación mensual multi-empresa, la
                validación Módulo 11 de RUTs y la auditoría de cuadratura en 4
                frentes.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={isDownloading}
            onClick={handleDownloadZip}
            className="flex items-center justify-center gap-2.5 px-6 py-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold shadow-md transition-all cursor-pointer shrink-0"
          >
            <Download className="w-4 h-4" />
            <span>
              {isDownloading
                ? "Generando paquete ZIP..."
                : "Descargar Resultado_Carga_Masiva_Buk.zip"}
            </span>
          </button>
        </div>

        {/* Executive KPI Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-slate-50/80 border border-slate-200/80 rounded-xl p-4 space-y-1">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
              <span>Meses Consolidados</span>
              <Calendar className="w-4 h-4 text-indigo-600" />
            </div>
            <div className="text-2xl font-black text-slate-900 font-display">
              {summary.totalMonths}
            </div>
            <div className="text-[11px] text-slate-500 truncate">
              {monthNames.join(", ") || "Ninguno"}
            </div>
          </div>

          <div className="bg-slate-50/80 border border-slate-200/80 rounded-xl p-4 space-y-1">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
              <span>Colaboradores Únicos</span>
              <Users className="w-4 h-4 text-indigo-600" />
            </div>
            <div className="text-2xl font-black text-slate-900 font-display">
              {summary.totalUniqueEmployees}
            </div>
            <div className="text-[11px] text-slate-500">
              {summary.totalLiquidacionesRows} liquidaciones generadas
            </div>
          </div>

          <div
            className={`rounded-xl border p-4 space-y-1 ${
              summary.discrepanciesCount === 0
                ? "bg-emerald-50/60 border-emerald-200"
                : "bg-amber-50/70 border-amber-200"
            }`}
          >
            <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
              <span>Auditoría 4 Frentes</span>
              {summary.discrepanciesCount === 0 ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-amber-600" />
              )}
            </div>
            <div
              className={`text-xl font-black font-display ${
                summary.discrepanciesCount === 0
                  ? "text-emerald-900"
                  : "text-amber-900"
              }`}
            >
              {summary.discrepanciesCount === 0
                ? "100% Cuadrado"
                : `${summary.discrepanciesCount} Descuadre(s)`}
            </div>
            <div className="text-[11px] text-slate-600">
              {summary.discrepanciesCount === 0
                ? "Haberes, Descuentos y Líquido sin diferencias"
                : "Incluye Descuadres_Auditoria.xlsx en el ZIP"}
            </div>
          </div>

          <div
            className={`rounded-xl border p-4 space-y-1 ${
              summary.invalidRutsCount === 0
                ? "bg-emerald-50/60 border-emerald-200"
                : "bg-amber-50/70 border-amber-200"
            }`}
          >
            <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
              <span>Validación RUTs (Mód 11)</span>
              {summary.invalidRutsCount === 0 ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-amber-600" />
              )}
            </div>
            <div
              className={`text-xl font-black font-display ${
                summary.invalidRutsCount === 0
                  ? "text-emerald-900"
                  : "text-amber-900"
              }`}
            >
              {summary.invalidRutsCount === 0
                ? "100% Válidos"
                : `${summary.invalidRutsCount} Alerta(s) DV`}
            </div>
            <div className="text-[11px] text-slate-600">
              {summary.invalidRutsCount === 0
                ? "Todos los RUTs cumplen Módulo 11"
                : "Detalle disponible en Log_Auditoria.txt"}
            </div>
          </div>
        </div>

        {/* Contents of the ZIP package */}
        <div className="bg-slate-50 rounded-xl border border-slate-200 p-4 space-y-3">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
            <FileArchive className="w-4 h-4 text-indigo-600" />
            <span>
              Archivos incluidos dentro de{" "}
              <code className="font-mono text-indigo-700">
                Resultado_Carga_Masiva_Buk.zip
              </code>
              :
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
            {closureResult.monthlyWorkbooks.map((w) => (
              <div
                key={w.monthName}
                className="flex items-center justify-between bg-white border border-slate-200/80 rounded-lg px-3 py-2"
              >
                <div className="flex items-center gap-2 font-mono font-semibold text-slate-800">
                  <FileSpreadsheet className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>{w.fileName}</span>
                </div>
                <span className="text-[11px] text-slate-500">
                  5 hojas oficiales Buk
                </span>
              </div>
            ))}

            {summary.discrepanciesCount > 0 && (
              <div className="flex items-center justify-between bg-amber-50/80 border border-amber-200 rounded-lg px-3 py-2">
                <div className="flex items-center gap-2 font-mono font-semibold text-amber-900">
                  <FileSpreadsheet className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>Descuadres_Auditoria.xlsx</span>
                </div>
                <span className="text-[11px] font-bold text-amber-800">
                  {summary.discrepanciesCount} casos detallados
                </span>
              </div>
            )}

            <div className="flex items-center justify-between bg-white border border-slate-200/80 rounded-lg px-3 py-2">
              <div className="flex items-center gap-2 font-mono font-semibold text-slate-800">
                <FileText className="w-4 h-4 text-slate-500 shrink-0" />
                <span>Log_Auditoria.txt</span>
              </div>
              <span className="text-[11px] text-slate-500">
                Trazabilidad técnica e IA
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Navigation Footer */}
      <div className="flex items-center justify-between pt-2">
        <button
          type="button"
          onClick={onBack}
          className="flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Volver a Tabla de Control (Paso 3)</span>
        </button>

        <button
          type="button"
          onClick={onReset}
          className="flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-rose-50 hover:border-rose-200 hover:text-rose-700 text-slate-600 text-xs font-bold transition-colors cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Iniciar Nueva Carga Histórica</span>
        </button>
      </div>
    </div>
  );
}
