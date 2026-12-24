import React, { useState } from "react";
import { ChileCompany, ChileErpFile } from "../types";
import {
  escanearCabeceraLibro,
  extraerMesNombreRegex,
  OPCIONES_MESES,
} from "../chileLogic";
import { readFileToRawMatrix, extractSpreadsheetsFromZip } from "../utils/fileReader";
import {
  Calendar,
  Upload,
  Trash2,
  FileSpreadsheet,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  AlertCircle,
  Sparkles,
  Building2,
} from "lucide-react";

interface Props {
  companies: ChileCompany[];
  erpFiles: ChileErpFile[];
  setErpFiles: React.Dispatch<React.SetStateAction<ChileErpFile[]>>;
  onBack: () => void;
  onNext: () => void;
}

export default function StepErpUpload({
  companies,
  erpFiles,
  setErpFiles,
  onBack,
  onNext,
}: Props) {
  const [processingCompId, setProcessingCompId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const detectMonthWithFallback = async (fileName: string): Promise<string> => {
    const regexMatch = extraerMesNombreRegex(fileName);
    if (regexMatch) {
      return regexMatch;
    }
    try {
      const resp = await fetch("/api/detect-month", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          filename: fileName,
          opcionesMeses: OPCIONES_MESES,
        }),
      });
      if (resp.ok) {
        const data = await resp.json();
        if (
          data?.detectedMonth &&
          OPCIONES_MESES.includes(data.detectedMonth)
        ) {
          return data.detectedMonth;
        }
      }
    } catch {
      // Fallback silently to "No detectado"
    }
    return "No detectado";
  };

  const handleUploadFiles = async (
    comp: ChileCompany,
    fileList: FileList | File[] | null
  ) => {
    if (!fileList || fileList.length === 0) return;
    setProcessingCompId(comp.id);
    setErrorMsg(null);

    const inputFiles: File[] = [];
    const listArray = Array.from(fileList);
    for (const f of listArray) {
      if (f.name.toLowerCase().endsWith(".zip")) {
        try {
          const unzipped = await extractSpreadsheetsFromZip(f);
          inputFiles.push(...unzipped);
        } catch (zipErr: any) {
          setErrorMsg(
            `Error al descomprimir "${f.name}": ${zipErr.message || "Archivo ZIP inválido"}`
          );
        }
      } else {
        inputFiles.push(f);
      }
    }

    if (inputFiles.length === 0) {
      setProcessingCompId(null);
      return;
    }

    const newFiles: ChileErpFile[] = [];
    try {
      for (let i = 0; i < inputFiles.length; i++) {
        const file = inputFiles[i];
        const rawMatrix = await readFileToRawMatrix(file);
        const scanned = escanearCabeceraLibro(rawMatrix);
        if (scanned.headers.length === 0 || scanned.rows.length === 0) {
          console.warn(`Archivo "${file.name}" no contiene filas de datos válidas.`);
          continue;
        }

        const detectedMonth = await detectMonthWithFallback(file.name);
        newFiles.push({
          id: `erp-${comp.id}-${Date.now()}-${i}`,
          fileName: file.name,
          companyId: comp.id,
          companyName: comp.name,
          companyRut: comp.rut,
          month: detectedMonth,
          headers: scanned.headers,
          rows: scanned.rows,
          headerRowIndex: scanned.headerRowIndex,
          isInvertedLre: scanned.isInvertedLre,
        });
      }

      if (newFiles.length > 0) {
        setErpFiles((prev) => [...prev, ...newFiles]);
      }
    } catch (err: any) {
      setErrorMsg(
        err?.message || "Error al procesar los libros de remuneraciones."
      );
    } finally {
      setProcessingCompId(null);
    }
  };

  const handleChangeMonth = (fileId: string, newMonth: string) => {
    setErpFiles((prev) =>
      prev.map((f) => (f.id === fileId ? { ...f, month: newMonth } : f))
    );
  };

  const handleRemoveFile = (fileId: string) => {
    setErpFiles((prev) => prev.filter((f) => f.id !== fileId));
  };

  const filesWithoutMonth = erpFiles.filter(
    (f) => !f.month || f.month === "No detectado"
  );
  const canContinue = erpFiles.length > 0 && filesWithoutMonth.length === 0;

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600 shrink-0">
            <Calendar className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900 font-display">
              Carga de Libros de Remuneraciones (ERP / LRE) por Empresa
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Sube de 1 a 12 libros mensuales (`.xlsx`, `.xls`, `.csv`) para
              cada empresa. El escáner detecta automáticamente el mes, limpia
              filas basura superiores, renombra cabeceras duplicadas y corrige
              archivos LRE invertidos.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="px-3 py-1.5 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold">
            Total Archivos:{" "}
            <span className="text-indigo-600">{erpFiles.length}</span>
          </span>
        </div>
      </div>

      {errorMsg && (
        <div className="flex items-center gap-2 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl p-3.5 text-xs font-medium">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Company Upload Cards */}
      <div className="space-y-5">
        {companies.map((comp) => {
          const compFiles = erpFiles.filter((f) => f.companyId === comp.id);
          const isProcessing = processingCompId === comp.id;

          return (
            <div
              key={comp.id}
              className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-4"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
                <div className="flex items-center gap-2.5">
                  <Building2 className="w-4 h-4 text-indigo-600" />
                  <span className="text-sm font-bold text-slate-900">
                    {comp.name}
                  </span>
                  <span className="px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 font-mono text-xs font-bold text-slate-700">
                    RUT: {comp.rut}
                  </span>
                  <span className="text-xs text-slate-400">
                    ({compFiles.length} archivo
                    {compFiles.length === 1 ? "" : "s"})
                  </span>
                </div>

                <div>
                  <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    <span>
                      {isProcessing
                        ? "Escaneando Libros..."
                        : "Subir Libros Mensuales"}
                    </span>
                    <input
                      type="file"
                      multiple
                      accept=".xlsx,.xls,.csv,.zip"
                      disabled={isProcessing}
                      onChange={(e) => {
                        handleUploadFiles(comp, e.target.files);
                        e.target.value = "";
                      }}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>

              {compFiles.length === 0 ? (
                <label
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    handleUploadFiles(comp, e.dataTransfer.files);
                  }}
                  className="border-2 border-dashed border-slate-300 hover:border-indigo-500 bg-slate-50/50 hover:bg-indigo-50/20 rounded-xl p-8 text-center text-xs text-slate-500 flex flex-col items-center justify-center gap-2 cursor-pointer transition-all"
                >
                  <Upload className="w-6 h-6 text-indigo-500 mb-0.5" />
                  <span className="font-semibold text-slate-700 text-sm">
                    Arrastra aquí tus libros Excel (.xlsx, .csv) o tu archivo .ZIP
                  </span>
                  <span className="text-[11px] text-slate-400">
                    O haz clic aquí para seleccionar uno o varios archivos a la vez
                  </span>
                  <input
                    type="file"
                    multiple
                    accept=".xlsx,.xls,.csv,.zip"
                    disabled={isProcessing}
                    onChange={(e) => {
                      handleUploadFiles(comp, e.target.files);
                      e.target.value = "";
                    }}
                    className="hidden"
                  />
                </label>
              ) : (
                <div className="divide-y divide-slate-100">
                  {compFiles.map((f) => {
                    const isMonthMissing =
                      !f.month || f.month === "No detectado";
                    return (
                      <div
                        key={f.id}
                        className="py-3 flex flex-col md:flex-row md:items-center justify-between gap-3"
                      >
                        <div className="flex items-start gap-3 min-w-0">
                          <FileSpreadsheet className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-slate-900 truncate">
                              {f.fileName}
                            </div>
                            <div className="flex flex-wrap items-center gap-2 mt-1">
                              <span className="text-[11px] text-slate-500">
                                <strong>{f.rows.length}</strong> trabajadores ·{" "}
                                <strong>{f.headers.length}</strong> columnas
                              </span>
                              {f.headerRowIndex > 0 && !f.isInvertedLre && (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                                  🧹 Cabecera detectada en fila #
                                  {f.headerRowIndex + 1}
                                </span>
                              )}
                              {f.isInvertedLre && (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-50 text-purple-700 border border-purple-200">
                                  🔄 LRE Invertido Auto-Corregido
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-3 self-end md:self-center shrink-0">
                          <div className="flex items-center gap-2">
                            <span className="text-[11px] font-semibold text-slate-500">
                              Periodo:
                            </span>
                            <select
                              value={f.month}
                              onChange={(e) =>
                                handleChangeMonth(f.id, e.target.value)
                              }
                              className={`px-3 py-1.5 rounded-lg border text-xs font-bold focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                                isMonthMissing
                                  ? "border-rose-400 bg-rose-50 text-rose-800"
                                  : "border-slate-300 bg-white text-slate-800"
                              }`}
                            >
                              <option value="No detectado">
                                -- Seleccionar Mes --
                              </option>
                              {OPCIONES_MESES.map((m) => (
                                <option key={m} value={m}>
                                  {m}
                                </option>
                              ))}
                            </select>
                          </div>

                          {isMonthMissing ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-600">
                              <AlertCircle className="w-3.5 h-3.5" />
                              Asignar mes
                            </span>
                          ) : (
                            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                          )}

                          <button
                            type="button"
                            onClick={() => handleRemoveFile(f.id)}
                            title="Quitar archivo"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Navigation Footer */}
      <div className="flex items-center justify-between pt-2">
        <button
          type="button"
          onClick={onBack}
          className="flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Volver a Configuración</span>
        </button>

        <div className="flex items-center gap-3">
          {filesWithoutMonth.length > 0 && (
            <span className="text-xs text-rose-600 font-semibold">
              ⚠️ Selecciona el mes en los {filesWithoutMonth.length} archivo(s)
              marcados antes de continuar.
            </span>
          )}
          <button
            type="button"
            disabled={!canContinue}
            onClick={onNext}
            className={`flex items-center gap-2 px-6 py-3 rounded-xl text-xs font-bold transition-all ${
              canContinue
                ? "bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm cursor-pointer"
                : "bg-slate-200 text-slate-400 cursor-not-allowed"
            }`}
          >
            <Sparkles className="w-4 h-4" />
            <span>Ejecutar Pre-Clasificación y Mapeo IA (Paso 3)</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
