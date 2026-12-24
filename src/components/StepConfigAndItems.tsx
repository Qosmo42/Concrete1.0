import React, { useState, useRef } from "react";
import {
  ChileCompany,
  ChileCompanyMode,
  ChileLoadLevel,
  EstructuraItemsSets,
} from "../types";
import {
  limpiarRut,
  parseEstructuraItems,
  validarRutChileno,
} from "../chileLogic";
import { readFileToRowObjects, extractEstructuraFromZip } from "../utils/fileReader";
import {
  Building2,
  CheckCircle2,
  AlertCircle,
  Plus,
  Trash2,
  Upload,
  FileSpreadsheet,
  Layers,
  ClipboardPaste,
  ArrowRight,
  Info,
} from "lucide-react";

interface Props {
  companyMode: ChileCompanyMode;
  setCompanyMode: (mode: ChileCompanyMode) => void;
  companies: ChileCompany[];
  setCompanies: React.Dispatch<React.SetStateAction<ChileCompany[]>>;
  loadLevel: ChileLoadLevel;
  setLoadLevel: (level: ChileLoadLevel) => void;
  estructuraItems: EstructuraItemsSets;
  setEstructuraItems: (sets: EstructuraItemsSets) => void;
  estructuraFileName: string;
  setEstructuraFileName: (name: string) => void;
  onNext: () => void;
}

export default function StepConfigAndItems({
  companyMode,
  setCompanyMode,
  companies,
  setCompanies,
  loadLevel,
  setLoadLevel,
  estructuraItems,
  setEstructuraItems,
  estructuraFileName,
  setEstructuraFileName,
  onNext,
}: Props) {
  const [pasteBoxOpen, setPasteBoxOpen] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isParsingEstructura, setIsParsingEstructura] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleModeChange = (newMode: ChileCompanyMode) => {
    setCompanyMode(newMode);
    if (newMode === "single" && companies.length > 1) {
      setCompanies([companies[0]]);
    } else if (companies.length === 0) {
      setCompanies([
        {
          id: "comp-1",
          name: "Empresa 1",
          rut: "",
        },
      ]);
    }
  };

  const handleUpdateCompany = (
    id: string,
    field: "name" | "rut",
    value: string
  ) => {
    setCompanies((prev) =>
      prev.map((c) => {
        if (c.id !== id) return c;
        if (field === "name") {
          return { ...c, name: value };
        }
        return { ...c, rut: limpiarRut(value) };
      })
    );
  };

  const handleAddCompany = () => {
    const nextIdx = companies.length + 1;
    setCompanies((prev) => [
      ...prev,
      {
        id: `comp-${Date.now()}-${nextIdx}`,
        name: `Empresa ${nextIdx}`,
        rut: "",
      },
    ]);
  };

  const handleRemoveCompany = (id: string) => {
    if (companies.length <= 1) return;
    setCompanies((prev) => prev.filter((c) => c.id !== id));
  };

  const handleApplyPaste = () => {
    const lines = pasteText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) return;

    const parsed: ChileCompany[] = [];
    lines.forEach((line, idx) => {
      const parts = line.split(/\t|;|,/).map((p) => p.trim());
      if (parts.length >= 2) {
        const name = parts[0] || `Empresa ${idx + 1}`;
        const rut = limpiarRut(parts[1]);
        parsed.push({
          id: `comp-paste-${Date.now()}-${idx}`,
          name,
          rut,
        });
      } else if (parts.length === 1) {
        const rut = limpiarRut(parts[0]);
        parsed.push({
          id: `comp-paste-${Date.now()}-${idx}`,
          name: `Empresa ${idx + 1}`,
          rut,
        });
      }
    });

    if (parsed.length > 0) {
      if (parsed.length > 1) {
        setCompanyMode("multi");
      }
      setCompanies(parsed);
      setPasteText("");
      setPasteBoxOpen(false);
    }
  };

  const handleEstructuraUpload = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const originalFile = e.target.files?.[0];
    if (!originalFile) return;

    setIsParsingEstructura(true);
    setUploadError(null);
    try {
      let fileToRead = originalFile;
      if (originalFile.name.toLowerCase().endsWith(".zip")) {
        const extracted = await extractEstructuraFromZip(originalFile);
        if (!extracted) {
          throw new Error(
            "No se encontró el archivo de Estructura Ítems dentro del ZIP. Asegúrate de que contenga un archivo con la palabra 'Estructura' (.xlsx, .xls o .csv)."
          );
        }
        fileToRead = extracted;
      }

      const rows = await readFileToRowObjects(fileToRead);
      const sets = parseEstructuraItems(rows, fileToRead.name);

      if (sets.rawItemCount === 0) {
        setUploadError(
          "No se encontraron ítems válidos en el archivo. Verifique que contenga la columna 'Código' (Estructura Ítems de Buk)."
        );
      } else {
        setEstructuraItems(sets);
        setEstructuraFileName(fileToRead.name);
      }
    } catch (err: any) {
      setUploadError(
        err?.message || "Error al leer el archivo de Estructura Ítems."
      );
    } finally {
      setIsParsingEstructura(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  };

  const allCompaniesHaveRut =
    companies.length > 0 && companies.every((c) => c.rut.trim().length > 0);
  const invalidRutCompanies = companies.filter(
    (c) => c.rut.trim().length > 0 && !validarRutChileno(c.rut)
  );
  const isEstructuraReady =
    loadLevel !== "3" || estructuraItems.rawItemCount > 0;
  const canContinue = allCompaniesHaveRut && isEstructuraReady;

  return (
    <div className="space-y-6">
      {/* Section 1: Configuración de Empresas y RUTs */}
      <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-xs space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600 shrink-0">
              <Building2 className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 font-display">
                1. Configuración de Empresa(s) y Validación RUT (Módulo 11)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Define si cargarás una única razón social o múltiples empresas
                (Holding). El RUT configurado se inyectará en la columna{" "}
                <span className="font-mono text-slate-700 font-semibold">
                  RUT Empresa*
                </span>{" "}
                de las 5 hojas de Buk.
              </p>
            </div>
          </div>

          {/* Selector Single vs Multi */}
          <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl border border-slate-200 self-start">
            <button
              type="button"
              onClick={() => handleModeChange("single")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                companyMode === "single"
                  ? "bg-white text-indigo-700 shadow-xs border border-slate-200"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              🏢 Empresa Única (1 RUT)
            </button>
            <button
              type="button"
              onClick={() => handleModeChange("multi")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                companyMode === "multi"
                  ? "bg-indigo-600 text-white shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              🏛️ Multi-Empresa (Holding)
            </button>
          </div>
        </div>

        {/* Multi-company tools */}
        {companyMode === "multi" && (
          <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 p-3 rounded-lg border border-slate-200/80">
            <span className="text-xs text-slate-600 font-medium">
              Configura cada razón social del Holding o pega una tabla desde
              Excel:
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPasteBoxOpen((v) => !v)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 transition-colors cursor-pointer"
              >
                <ClipboardPaste className="w-3.5 h-3.5 text-indigo-600" />
                <span>Pegar desde Excel</span>
              </button>
              <button
                type="button"
                onClick={handleAddCompany}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Agregar Empresa</span>
              </button>
            </div>
          </div>
        )}

        {/* Excel Paste Area */}
        {pasteBoxOpen && (
          <div className="bg-indigo-50/50 border border-indigo-200 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-indigo-950">
                Pega tus filas desde Excel (Formato: Nombre Empresa [TAB o ;]
                RUT Empresa)
              </span>
              <button
                type="button"
                onClick={() => setPasteBoxOpen(false)}
                className="text-xs text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                Cerrar
              </button>
            </div>
            <textarea
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              rows={4}
              placeholder={
                "Constructora Norte SpA\t76123456-7\nServicios Sur Ltda\t77987654-K"
              }
              className="w-full rounded-lg border border-indigo-200 bg-white p-2.5 text-xs font-mono text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleApplyPaste}
                className="px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer"
              >
                Procesar Filas Pegadas
              </button>
            </div>
          </div>
        )}

        {/* List of Companies */}
        <div className="space-y-3">
          {companies.map((comp, index) => {
            const hasRut = comp.rut.trim().length > 0;
            const isValid = hasRut && validarRutChileno(comp.rut);
            return (
              <div
                key={comp.id}
                className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center bg-slate-50/70 p-3.5 rounded-xl border border-slate-200/80"
              >
                <div className="md:col-span-5">
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Identificador / Razón Social #{index + 1}
                  </label>
                  <input
                    type="text"
                    value={comp.name}
                    onChange={(e) =>
                      handleUpdateCompany(comp.id, "name", e.target.value)
                    }
                    placeholder="Ej: Casa Matriz / Empresa Norte"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div className="md:col-span-4">
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    RUT Empresa (Sin puntos, con guión)
                  </label>
                  <input
                    type="text"
                    value={comp.rut}
                    onChange={(e) =>
                      handleUpdateCompany(comp.id, "rut", e.target.value)
                    }
                    placeholder="Ej: 76123456-7"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-mono font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div className="md:col-span-3 flex items-center justify-between md:justify-end gap-2 pt-4 md:pt-5">
                  {!hasRut ? (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-slate-200/70 text-slate-600">
                      ⚪ Ingrese RUT
                    </span>
                  ) : isValid ? (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                      RUT Válido (Mód 11)
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
                      <AlertCircle className="w-3.5 h-3.5 text-amber-600" />
                      DV Inválido (Mód 11)
                    </span>
                  )}

                  {companyMode === "multi" && companies.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleRemoveCompany(comp.id)}
                      title="Eliminar empresa"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {invalidRutCompanies.length > 0 && (
          <div className="flex items-start gap-2.5 bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs text-amber-900">
            <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <span className="font-bold">Advertencia Módulo 11:</span>{" "}
              {invalidRutCompanies.map((c) => `${c.name} (${c.rut})`).join(", ")}{" "}
              presenta un dígito verificador que no cumple Módulo 11 estándar.
              Verifica que no falte un dígito antes de continuar.
            </div>
          </div>
        )}
      </div>

      {/* Section 2: Nivel de Carga */}
      <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-xs space-y-5">
        <div className="flex items-start gap-3 border-b border-slate-100 pb-4">
          <div className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-100 flex items-center justify-center text-blue-600 shrink-0">
            <Layers className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900 font-display">
              2. Selección del Nivel de Carga Histórica
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Elige la profundidad del template masivo de Buk según el alcance
              contratado por el cliente.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[
            {
              level: "1" as ChileLoadLevel,
              title: "Nivel 1 · Básico",
              subtitle: "Solo Hoja Liquidaciones",
              desc: "Genera las 45 columnas de Liquidaciones (totales imponibles, no imponibles, leyes sociales, impuestos y líquido). No desglosa ítems individuales ni requiere Estructura Ítems.",
            },
            {
              level: "2" as ChileLoadLevel,
              title: "Nivel 2 · Intermedio",
              subtitle: "Liquidaciones + Detalle sin Código",
              desc: "Genera las 5 hojas del template Buk (Liquidaciones, Haberes Imponibles, Haberes No Imponibles, Descuentos y Líneas de Finiquito) dejando la columna Codigo item en blanco.",
            },
            {
              level: "3" as ChileLoadLevel,
              title: "Nivel 3 · Detallado (Completo)",
              subtitle: "5 Hojas + Codigo item Buk",
              desc: "Homologación completa contra la Estructura Ítems de la instancia del cliente en Buk, poblando tanto las 45 columnas de Liquidaciones como cada Codigo item en las hojas de detalle.",
            },
          ].map((card) => {
            const selected = loadLevel === card.level;
            return (
              <div
                key={card.level}
                onClick={() => setLoadLevel(card.level)}
                className={`rounded-xl border p-4 cursor-pointer transition-all flex flex-col justify-between ${
                  selected
                    ? "border-indigo-600 bg-indigo-50/40 ring-2 ring-indigo-600/20"
                    : "border-slate-200 hover:border-slate-300 bg-white"
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span
                      className={`text-xs font-bold px-2.5 py-0.5 rounded-full ${
                        selected
                          ? "bg-indigo-600 text-white"
                          : "bg-slate-100 text-slate-700"
                      }`}
                    >
                      {card.title}
                    </span>
                    {selected && (
                      <CheckCircle2 className="w-4 h-4 text-indigo-600" />
                    )}
                  </div>
                  <h3 className="text-sm font-bold text-slate-900">
                    {card.subtitle}
                  </h3>
                  <p className="text-xs text-slate-500 leading-relaxed">
                    {card.desc}
                  </p>
                </div>
                <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-[11px] font-semibold">
                  <span className="text-slate-400">Estructura Ítems Buk:</span>
                  <span
                    className={
                      card.level === "3"
                        ? "text-indigo-700 font-bold"
                        : "text-emerald-700"
                    }
                  >
                    {card.level === "3" ? "Obligatoria" : "No requerida"}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Section 3: Carga de Estructura Ítems (Requerido en Nivel 3) */}
      <div
        className={`bg-white rounded-xl border p-6 shadow-xs space-y-4 transition-opacity ${
          loadLevel === "3"
            ? "border-slate-200"
            : "border-slate-200/70 opacity-75"
        }`}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-100 flex items-center justify-center text-emerald-600 shrink-0">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold text-slate-900 font-display">
                  3. Archivo Estructura Ítems de Buk
                </h2>
                {loadLevel === "3" ? (
                  <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800">
                    Requerido en Nivel 3
                  </span>
                ) : (
                  <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                    Opcional en Nivel {loadLevel}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Sube el reporte{" "}
                <span className="font-mono text-slate-700">
                  Estructura Ítems (.xlsx o .csv)
                </span>{" "}
                descargado desde Buk. El sistema filtra automáticamente los
                códigos permitidos de{" "}
                <span className="font-semibold text-slate-700">
                  Haberes Imponibles, Haberes No Imponibles y Descuentos
                </span>{" "}
                (`buk_permitidos`).
              </p>
            </div>
          </div>

          <div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv,.zip"
              onChange={handleEstructuraUpload}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isParsingEstructura}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              <span>
                {isParsingEstructura
                  ? "Procesando..."
                  : estructuraFileName
                  ? "Cambiar Estructura Ítems"
                  : "Subir Estructura Ítems"}
              </span>
            </button>
          </div>
        </div>

        {uploadError && (
          <div className="flex items-center gap-2 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl p-3 text-xs font-medium">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{uploadError}</span>
          </div>
        )}

        {estructuraItems.rawItemCount > 0 ? (
          <div className="bg-emerald-50/60 border border-emerald-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
              <div>
                <div className="text-xs font-bold text-emerald-950">
                  Archivo cargado: {estructuraFileName || "Estructura Ítems"}
                </div>
                <div className="text-[11px] text-emerald-700">
                  {estructuraItems.rawItemCount} códigos oficiales leídos desde
                  el archivo (+ semillas estándar Buk).
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-1 rounded-lg bg-white border border-emerald-200 text-xs font-bold text-slate-700">
                Hab. Imponibles:{" "}
                <span className="text-indigo-600">
                  {estructuraItems.codigosImp.length}
                </span>
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-white border border-emerald-200 text-xs font-bold text-slate-700">
                Hab. No Imponibles:{" "}
                <span className="text-indigo-600">
                  {estructuraItems.codigosNoImp.length}
                </span>
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-white border border-emerald-200 text-xs font-bold text-slate-700">
                Otros Descuentos:{" "}
                <span className="text-indigo-600">
                  {estructuraItems.codigosDesc.length}
                </span>
              </span>
            </div>
          </div>
        ) : (
          loadLevel !== "3" && (
            <div className="flex items-center gap-2 bg-slate-50 border border-slate-200/80 text-slate-600 rounded-xl p-3 text-xs">
              <Info className="w-4 h-4 text-slate-400 shrink-0" />
              <span>
                En <strong>Nivel {loadLevel}</strong> no necesitas subir la
                Estructura Ítems para avanzar al Paso 2.
              </span>
            </div>
          )
        )}
      </div>

      {/* Footer Action */}
      <div className="flex items-center justify-between pt-2">
        <div className="text-xs text-slate-500">
          {!allCompaniesHaveRut
            ? "⚠️ Completa el RUT de todas las empresas configuradas para continuar."
            : !isEstructuraReady
            ? "⚠️ En Nivel 3 debes cargar el archivo Estructura Ítems antes de continuar."
            : "✅ Configuración lista para cargar los Libros de Remuneraciones."}
        </div>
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
          <span>Continuar a Libros de Remuneraciones</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
