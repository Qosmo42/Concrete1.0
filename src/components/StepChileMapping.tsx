import React, { useEffect, useMemo, useRef, useState } from "react";
import * as XLSX from "xlsx";
import {
  ChileCategory,
  ChileConceptMapping,
  ChileErpFile,
  ChileLoadLevel,
  CustomBukCode,
  EstructuraItemsSets,
} from "../types";
import {
  buildFinalMappings,
  buildMasterColumnsAndSamples,
  CATEGORIAS_PERMITIDAS,
  computeDuplicateSubCounts,
  getMappingStatus,
  getSubcategoryOptions,
  OPCIONES_AUXILIAR,
  OPCIONES_CONCEPTO,
  OPCIONES_DESC_LEGAL,
  OPCIONES_FINIQUITO,
  OPCIONES_PATRONAL,
  runPreClassification,
} from "../chileLogic";
import {
  ArrowLeft,
  ArrowRight,
  BrainCircuit,
  Download,
  Eye,
  Plus,
  RefreshCw,
  Search,
  Upload,
  X,
  AlertTriangle,
  CheckCircle2,
  Sparkles,
} from "lucide-react";

interface Props {
  erpFiles: ChileErpFile[];
  loadLevel: ChileLoadLevel;
  estructuraItems: EstructuraItemsSets;
  customCodes: CustomBukCode[];
  setCustomCodes: React.Dispatch<React.SetStateAction<CustomBukCode[]>>;
  mappings: ChileConceptMapping[];
  setMappings: React.Dispatch<React.SetStateAction<ChileConceptMapping[]>>;
  auditBypassLogs: string[];
  setAuditBypassLogs: React.Dispatch<React.SetStateAction<string[]>>;
  auditAiLogs: string[];
  setAuditAiLogs: React.Dispatch<React.SetStateAction<string[]>>;
  onBack: () => void;
  onNext: () => void;
}

type StatusFilter = "all" | "ready" | "missing" | "duplicate" | "ignored";

export default function StepChileMapping({
  erpFiles,
  loadLevel,
  estructuraItems,
  customCodes,
  setCustomCodes,
  mappings,
  setMappings,
  setAuditBypassLogs,
  setAuditAiLogs,
  onBack,
  onNext,
}: Props) {
  const [isClassifying, setIsClassifying] = useState(false);
  const [classifyProgress, setClassifyProgress] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("TODOS");
  const [inspectedRow, setInspectedRow] = useState<{
    colName: string;
    origins: string[];
    samples: string[];
  } | null>(null);

  // Modal state for creating a manual Buk code in Level 3
  const [isCustomCodeModalOpen, setIsCustomCodeModalOpen] = useState(false);
  const [newCodeVal, setNewCodeVal] = useState("");
  const [newNameVal, setNewNameVal] = useState("");
  const [newTargetCategory, setNewTargetCategory] = useState<
    "Haber Imponible" | "Haber No Imponible" | "Otro Descuento"
  >("Haber Imponible");

  const importInputRef = useRef<HTMLInputElement | null>(null);
  const inspectorRef = useRef<HTMLDivElement | null>(null);

  const runHybridClassification = async () => {
    if (erpFiles.length === 0) return;
    setIsClassifying(true);
    setClassifyProgress(
      "Escaneando columnas maestras y ejecutando Portero LRE..."
    );

    try {
      const {
        uniqueColumns,
        columnOrigins,
        columnSamples,
        columnMaxNumeric,
      } = buildMasterColumnsAndSamples(erpFiles);

      const pre = runPreClassification(
        uniqueColumns,
        columnMaxNumeric,
        loadLevel,
        estructuraItems,
        customCodes
      );
      setAuditBypassLogs(pre.auditBypassLogs);

      const aiMappingsList: {
        col: string;
        cat: string;
        sub: string;
        razon?: string;
      }[] = [];

      if (pre.pendingForAi.length > 0) {
        const chunkSize = 45;
        const totalChunks = Math.ceil(pre.pendingForAi.length / chunkSize);

        const extraImp = customCodes
          .filter((c) => c.category === "Haber Imponible")
          .map((c) => c.code);
        const extraNoImp = customCodes
          .filter((c) => c.category === "Haber No Imponible")
          .map((c) => c.code);
        const extraDesc = customCodes
          .filter((c) => c.category === "Otro Descuento")
          .map((c) => c.code);

        const codigosImp = Array.from(
          new Set([...estructuraItems.codigosImp, ...extraImp])
        );
        const codigosNoImp = Array.from(
          new Set([...estructuraItems.codigosNoImp, ...extraNoImp])
        );
        const codigosDesc = Array.from(
          new Set([...estructuraItems.codigosDesc, ...extraDesc])
        );

        for (let i = 0; i < pre.pendingForAi.length; i += chunkSize) {
          const chunkIdx = Math.floor(i / chunkSize) + 1;
          setClassifyProgress(
            `Clasificando con Gemini IA (Lote ${chunkIdx} de ${totalChunks})...`
          );
          const batch = pre.pendingForAi.slice(i, i + chunkSize);

          try {
            const resp = await fetch("/api/map-items", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                columnasParaIa: batch,
                opcionesAuxiliar: OPCIONES_AUXILIAR,
                opcionesConcepto: OPCIONES_CONCEPTO,
                opcionesDescLegal: OPCIONES_DESC_LEGAL,
                opcionesPatronal: OPCIONES_PATRONAL,
                opcionesFiniquito: OPCIONES_FINIQUITO,
                codigosImp,
                codigosNoImp,
                codigosDesc,
              }),
            });

            if (resp.ok) {
              const data = await resp.json();
              if (Array.isArray(data?.mappings)) {
                aiMappingsList.push(...data.mappings);
              }
            }
          } catch {
            // Fallback handled in buildFinalMappings
          }
        }
      }

      const finalBuilt = buildFinalMappings(
        uniqueColumns,
        pre.preMap,
        aiMappingsList,
        loadLevel,
        estructuraItems,
        columnOrigins,
        columnSamples,
        customCodes
      );
      setMappings(finalBuilt.mappings);
      setAuditAiLogs(finalBuilt.auditAiLogs);
    } finally {
      setIsClassifying(false);
      setClassifyProgress("");
    }
  };

  useEffect(() => {
    if (mappings.length === 0 && erpFiles.length > 0) {
      runHybridClassification();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const duplicateSubCounts = useMemo(
    () => computeDuplicateSubCounts(mappings),
    [mappings]
  );

  const handleCategoryChange = (colName: string, newCat: ChileCategory) => {
    const validSubs = getSubcategoryOptions(
      newCat,
      loadLevel,
      estructuraItems,
      customCodes
    );
    setMappings((prev) =>
      prev.map((row) =>
        row.colName === colName
          ? {
              ...row,
              cat: newCat,
              sub: validSubs[0] || "Omitir columna",
              source: "Manual",
              reason: "Modificado manualmente por el consultor.",
            }
          : row
      )
    );
  };

  const handleSubcategoryChange = (colName: string, newSub: string) => {
    setMappings((prev) =>
      prev.map((row) =>
        row.colName === colName
          ? {
              ...row,
              sub: newSub,
              source: "Manual",
              reason: "Modificado manualmente por el consultor.",
            }
          : row
      )
    );
  };

  const handleInspectSample = (row: ChileConceptMapping) => {
    setInspectedRow({
      colName: row.colName,
      origins: row.origins,
      samples: row.samples,
    });
    setTimeout(() => {
      inspectorRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
    }, 60);
  };

  const handleCreateCustomCode = () => {
    const code = newCodeVal.trim();
    const name = newNameVal.trim() || code;
    if (!code) return;

    setCustomCodes((prev) => [
      ...prev,
      { code, name, category: newTargetCategory },
    ]);
    setNewCodeVal("");
    setNewNameVal("");
    setIsCustomCodeModalOpen(false);
  };

  const handleExportMappings = (format: "json" | "xlsx") => {
    const exportData = mappings.map((m) => ({
      Columna_ERP: m.colName,
      Tipo_Concepto: m.cat,
      Concepto_Codigo_Buk: m.sub,
      Origen: m.source,
      Razon: m.reason,
    }));

    if (format === "json") {
      const blob = new Blob([JSON.stringify(exportData, null, 2)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `Mapeo_Chile_Nivel${loadLevel}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } else {
      const wb = XLSX.utils.book_new();
      const ws = XLSX.utils.json_to_sheet(exportData);
      XLSX.utils.book_append_sheet(wb, ws, "Mapeo_Universal");
      XLSX.writeFile(wb, `Mapeo_Chile_Nivel${loadLevel}.xlsx`);
    }
  };

  const handleImportMappings = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      let importedRows: any[] = [];
      if (file.name.toLowerCase().endsWith(".json")) {
        const text = await file.text();
        importedRows = JSON.parse(text);
      } else {
        const buf = await file.arrayBuffer();
        const wb = XLSX.read(buf, { type: "array" });
        const ws = wb.Sheets[wb.SheetNames[0]];
        importedRows = XLSX.utils.sheet_to_json(ws);
      }

      if (Array.isArray(importedRows) && importedRows.length > 0) {
        const mapByCol = new Map<string, { cat: ChileCategory; sub: string }>();
        for (const r of importedRows) {
          const col = String(r.Columna_ERP || r.colName || "").trim();
          const cat = String(
            r.Tipo_Concepto || r.cat || ""
          ).trim() as ChileCategory;
          const sub = String(
            r.Concepto_Codigo_Buk || r.sub || ""
          ).trim();
          if (col && CATEGORIAS_PERMITIDAS.includes(cat)) {
            mapByCol.set(col, { cat, sub });
          }
        }

        setMappings((prev) =>
          prev.map((row) => {
            const found = mapByCol.get(row.colName);
            if (!found) return row;
            const validSubs = getSubcategoryOptions(
              found.cat,
              loadLevel,
              estructuraItems,
              customCodes
            );
            const finalSub = validSubs.includes(found.sub)
              ? found.sub
              : validSubs[0];
            return {
              ...row,
              cat: found.cat,
              sub: finalSub,
              source: "Manual",
              reason: "Importado desde archivo de respaldo.",
            };
          })
        );
      }
    } catch {
      // Ignore invalid import file
    } finally {
      if (importInputRef.current) {
        importInputRef.current.value = "";
      }
    }
  };

  const enrichedMappings = useMemo(() => {
    return mappings.map((row) => ({
      ...row,
      status: getMappingStatus(row.cat, row.sub, duplicateSubCounts),
    }));
  }, [mappings, duplicateSubCounts]);

  const counts = useMemo(() => {
    let ready = 0;
    let missing = 0;
    let duplicate = 0;
    let ignored = 0;
    for (const r of enrichedMappings) {
      if (r.status.code === "ready") ready++;
      else if (r.status.code === "missing_code") missing++;
      else if (r.status.code === "duplicate") duplicate++;
      else if (r.status.code === "ignored") ignored++;
    }
    return {
      total: enrichedMappings.length,
      ready,
      missing,
      duplicate,
      ignored,
    };
  }, [enrichedMappings]);

  const filteredMappings = useMemo(() => {
    return enrichedMappings.filter((r) => {
      if (categoryFilter !== "TODOS" && r.cat !== categoryFilter) {
        return false;
      }
      if (statusFilter === "ready" && r.status.code !== "ready") return false;
      if (statusFilter === "missing" && r.status.code !== "missing_code")
        return false;
      if (statusFilter === "duplicate" && r.status.code !== "duplicate")
        return false;
      if (statusFilter === "ignored" && r.status.code !== "ignored")
        return false;

      if (searchQuery.trim() !== "") {
        const q = searchQuery.toLowerCase();
        const matchCol = r.colName.toLowerCase().includes(q);
        const matchSub = r.sub.toLowerCase().includes(q);
        const matchCat = r.cat.toLowerCase().includes(q);
        if (!matchCol && !matchSub && !matchCat) return false;
      }
      return true;
    });
  }, [enrichedMappings, categoryFilter, statusFilter, searchQuery]);

  // Preventive Guard: Sueldo Líquido* must be mapped
  const hasSueldoLiquidoMapped = useMemo(() => {
    return mappings.some(
      (m) => m.cat === "Liquidación Concepto" && m.sub === "Sueldo Líquido*"
    );
  }, [mappings]);

  return (
    <div className="space-y-6">
      {/* Top Header & Power-Tools */}
      <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-xs space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600 shrink-0">
              <BrainCircuit className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold text-slate-900 font-display">
                  Tabla de Control Universal · Homologación Chile (Nivel{" "}
                  {loadLevel})
                </h2>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-100 text-indigo-800">
                  Arquitectura Híbrida 3 Capas
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Revisa y ajusta la clasificación combinada del{" "}
                <strong>Portero / Códigos LRE</strong>,{" "}
                <strong>Escáner de Horas Extras (≤500h vs &gt;$500)</strong> y{" "}
                <strong>Gemini IA</strong>. Haz clic en 👁️ para inspeccionar
                valores reales de cada columna.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {loadLevel === "3" && (
              <button
                type="button"
                onClick={() => setIsCustomCodeModalOpen(true)}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Crear Código Buk</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => handleExportMappings("xlsx")}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-semibold transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-slate-500" />
              <span>Exportar Mapeo</span>
            </button>

            <input
              ref={importInputRef}
              type="file"
              accept=".xlsx,.xls,.json"
              onChange={handleImportMappings}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => importInputRef.current?.click()}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-semibold transition-colors cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5 text-slate-500" />
              <span>Importar Mapeo</span>
            </button>

            <button
              type="button"
              disabled={isClassifying}
              onClick={runHybridClassification}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-xs font-bold transition-colors cursor-pointer"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${isClassifying ? "animate-spin" : ""}`}
              />
              <span>Re-ejecutar IA</span>
            </button>
          </div>
        </div>

        {/* Loading Banner */}
        {isClassifying && (
          <div className="bg-indigo-950 text-white rounded-xl p-4 flex items-center justify-between gap-4 shadow-sm">
            <div className="flex items-center gap-3">
              <Sparkles className="w-5 h-5 text-amber-300 animate-pulse shrink-0" />
              <div>
                <div className="text-xs font-bold">
                  Procesando Pre-Clasificación Híbrida y Mapeo Semántico...
                </div>
                <div className="text-[11px] text-indigo-200 mt-0.5">
                  {classifyProgress}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Preventive Guard Banner for Sueldo Líquido* */}
        {!isClassifying && !hasSueldoLiquidoMapped && (
          <div className="bg-rose-50 border border-rose-200 rounded-xl p-4 flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
            <div className="text-xs text-rose-900">
              <span className="font-bold">
                Candado Preventivo Activo (Sueldo Líquido* no asignado):
              </span>{" "}
              Ninguna columna está mapeada a{" "}
              <code className="font-mono font-bold bg-rose-100 px-1.5 py-0.5 rounded">
                Liquidación Concepto → Sueldo Líquido*
              </code>
              . Asigna la columna de Sueldo Líquido / Alcance Líquido en la
              tabla antes de avanzar al cierre matemático.
            </div>
          </div>
        )}

        {/* Filter Bar: Search + Status Pills + Category Filter */}
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar columna ERP, categoría o código Buk..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-slate-50/70 text-xs text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: "all", label: `Todos (${counts.total})` },
              { id: "ready", label: `🟢 Listos (${counts.ready})` },
              { id: "missing", label: `🔴 Falta Código (${counts.missing})` },
              { id: "duplicate", label: `⚠️ Duplicados (${counts.duplicate})` },
              { id: "ignored", label: `⚪ Ignorados (${counts.ignored})` },
            ].map((pill) => (
              <button
                key={pill.id}
                type="button"
                onClick={() => setStatusFilter(pill.id as StatusFilter)}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                  statusFilter === pill.id
                    ? "bg-slate-900 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200/70"
                }`}
              >
                {pill.label}
              </button>
            ))}

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-[11px] font-bold text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="TODOS">Todas las Categorías (9)</option>
              {CATEGORIAS_PERMITIDAS.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Sample Inspector Card (Auto-scrolled when clicking 👁️) */}
      {inspectedRow && (
        <div
          ref={inspectorRef}
          className="bg-slate-900 text-white rounded-xl border border-slate-800 p-5 shadow-md space-y-3"
        >
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2.5">
              <Eye className="w-4 h-4 text-indigo-400" />
              <span className="text-xs font-bold uppercase tracking-wider text-indigo-300">
                Inspección de Columna ERP:
              </span>
              <span className="font-mono text-sm font-bold text-white bg-slate-800 px-2.5 py-0.5 rounded-md">
                {inspectedRow.colName}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setInspectedRow(null)}
              className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="bg-slate-950/60 border border-slate-800/80 rounded-lg p-3">
              <div className="text-[11px] font-bold text-slate-400 mb-1.5">
                Archivos / Meses donde aparece con datos reales:
              </div>
              {inspectedRow.origins.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {inspectedRow.origins.map((orig, i) => (
                    <span
                      key={i}
                      className="px-2 py-0.5 rounded bg-indigo-950/80 border border-indigo-800/60 text-indigo-200 text-[11px] font-medium"
                    >
                      {orig}
                    </span>
                  ))}
                </div>
              ) : (
                <span className="text-slate-500 italic">
                  Sin orígenes registrados
                </span>
              )}
            </div>

            <div className="bg-slate-950/60 border border-slate-800/80 rounded-lg p-3">
              <div className="text-[11px] font-bold text-slate-400 mb-1.5">
                Muestra de hasta 5 valores reales distintos de cero:
              </div>
              {inspectedRow.samples.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {inspectedRow.samples.map((val, i) => (
                    <span
                      key={i}
                      className="px-2.5 py-1 rounded bg-emerald-950/80 border border-emerald-800/60 text-emerald-200 font-mono text-xs font-bold"
                    >
                      {val}
                    </span>
                  ))}
                </div>
              ) : (
                <span className="text-slate-500 italic">
                  Columna vacía o solo contiene valores 0 en los archivos
                  cargados
                </span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Aligned 5-Column Universal Control Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="overflow-x-auto max-h-[620px] overflow-y-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-slate-900 text-white sticky top-0 z-10 text-[11px] uppercase tracking-wider font-bold">
              <tr>
                <th className="py-3 px-3 w-[72px] text-center">Detalle</th>
                <th className="py-3 px-4 min-w-[240px]">
                  Nombre Concepto ERP
                </th>
                <th className="py-3 px-3 w-[220px]">Tipo Concepto</th>
                <th className="py-3 px-3 min-w-[290px]">
                  Concepto / Código Buk
                </th>
                <th className="py-3 px-4 w-[180px]">Estado</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filteredMappings.map((row) => {
                const subOptions = getSubcategoryOptions(
                  row.cat,
                  loadLevel,
                  estructuraItems,
                  customCodes
                );

                const statusBadgeStyle =
                  row.status.code === "ready"
                    ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                    : row.status.code === "missing_code"
                    ? "bg-rose-50 text-rose-800 border-rose-200"
                    : row.status.code === "duplicate"
                    ? "bg-amber-50 text-amber-800 border-amber-200"
                    : "bg-slate-100 text-slate-600 border-slate-200";

                const sourceBadge =
                  row.source === "Portero / LRE"
                    ? {
                        label: "🔒 Portero / LRE",
                        cls: "bg-blue-50 text-blue-700 border-blue-200",
                      }
                    : row.source === "Escáner Horas Extras"
                    ? {
                        label: "⏱️ Escáner HHEE",
                        cls: "bg-purple-50 text-purple-700 border-purple-200",
                      }
                    : row.source === "Gemini IA"
                    ? {
                        label: "🤖 Gemini IA",
                        cls: "bg-indigo-50 text-indigo-700 border-indigo-200",
                      }
                    : {
                        label: "✍️ Manual",
                        cls: "bg-amber-50 text-amber-800 border-amber-200",
                      };

                return (
                  <tr
                    key={row.colName}
                    className="hover:bg-slate-50/90 transition-colors"
                  >
                    {/* Col 1: Detalle (👁️) */}
                    <td className="py-2.5 px-3 text-center">
                      <button
                        type="button"
                        onClick={() => handleInspectSample(row)}
                        title="Inspeccionar muestras reales y archivos de origen"
                        className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-slate-200 bg-white hover:bg-indigo-50 hover:border-indigo-200 text-slate-700 transition-colors cursor-pointer"
                      >
                        👁️
                      </button>
                    </td>

                    {/* Col 2: Nombre Concepto ERP */}
                    <td className="py-2.5 px-4">
                      <div className="font-bold text-slate-900 break-words">
                        {row.colName}
                      </div>
                      <div className="flex items-center gap-2 mt-1">
                        <span
                          className={`inline-block px-1.5 py-0.2 rounded text-[10px] font-bold border ${sourceBadge.cls}`}
                        >
                          {sourceBadge.label}
                        </span>
                        {row.samples.length > 0 && (
                          <span className="text-[10px] text-slate-400 font-mono truncate max-w-[180px]">
                            Ej: {row.samples.slice(0, 2).join(", ")}
                          </span>
                        )}
                      </div>
                    </td>

                    {/* Col 3: Tipo Concepto */}
                    <td className="py-2.5 px-3">
                      <select
                        value={row.cat}
                        onChange={(e) =>
                          handleCategoryChange(
                            row.colName,
                            e.target.value as ChileCategory
                          )
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      >
                        {CATEGORIAS_PERMITIDAS.map((cat) => (
                          <option key={cat} value={cat}>
                            {cat}
                          </option>
                        ))}
                      </select>
                    </td>

                    {/* Col 4: Concepto / Código Buk */}
                    <td className="py-2.5 px-3">
                      <select
                        value={
                          subOptions.includes(row.sub)
                            ? row.sub
                            : subOptions[0]
                        }
                        onChange={(e) =>
                          handleSubcategoryChange(row.colName, e.target.value)
                        }
                        disabled={row.cat === "Ignorar"}
                        className={`w-full px-2.5 py-1.5 rounded-lg border text-xs font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                          row.cat === "Ignorar"
                            ? "border-slate-200 bg-slate-100 text-slate-400"
                            : "border-slate-300 bg-white text-slate-900"
                        }`}
                      >
                        {subOptions.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    </td>

                    {/* Col 5: Estado */}
                    <td className="py-2.5 px-4">
                      <span
                        className={`inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold border ${statusBadgeStyle}`}
                      >
                        {row.status.label}
                      </span>
                    </td>
                  </tr>
                );
              })}

              {filteredMappings.length === 0 && (
                <tr>
                  <td
                    colSpan={5}
                    className="py-10 text-center text-xs text-slate-400"
                  >
                    No se encontraron conceptos que coincidan con los filtros
                    actuales.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal for Creating Manual Buk Code (Nivel 3) */}
      {isCustomCodeModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-md w-full p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-bold text-slate-900">
                Agregar Código Buk Manualmente (Nivel 3)
              </h3>
              <button
                type="button"
                onClick={() => setIsCustomCodeModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Familia de Concepto Buk
                </label>
                <select
                  value={newTargetCategory}
                  onChange={(e) =>
                    setNewTargetCategory(
                      e.target.value as
                        | "Haber Imponible"
                        | "Haber No Imponible"
                        | "Otro Descuento"
                    )
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white font-semibold text-slate-800"
                >
                  <option value="Haber Imponible">Haber Imponible</option>
                  <option value="Haber No Imponible">Haber No Imponible</option>
                  <option value="Otro Descuento">Otro Descuento</option>
                </select>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Código de Ítem en Buk
                </label>
                <input
                  type="text"
                  value={newCodeVal}
                  onChange={(e) => setNewCodeVal(e.target.value)}
                  placeholder="Ej: bono_produccion"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono text-slate-900"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Nombre descriptivo del Ítem (Opcional)
                </label>
                <input
                  type="text"
                  value={newNameVal}
                  onChange={(e) => setNewNameVal(e.target.value)}
                  placeholder="Ej: Bono Producción Mensual"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-slate-900"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setIsCustomCodeModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleCreateCustomCode}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
              >
                Guardar Código Buk
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Navigation Footer */}
      <div className="flex items-center justify-between pt-2">
        <button
          type="button"
          onClick={onBack}
          className="flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Volver a Libros Mensuales</span>
        </button>

        <div className="flex items-center gap-3">
          {hasSueldoLiquidoMapped && (
            <span className="hidden sm:inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              Sueldo Líquido* verificado
            </span>
          )}
          <button
            type="button"
            disabled={!hasSueldoLiquidoMapped || isClassifying}
            onClick={onNext}
            className={`flex items-center gap-2 px-6 py-3 rounded-xl text-xs font-bold transition-all ${
              hasSueldoLiquidoMapped && !isClassifying
                ? "bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm cursor-pointer"
                : "bg-slate-200 text-slate-400 cursor-not-allowed"
            }`}
          >
            <span>Ejecutar Cierre Matemático y Auditoría (Paso 4)</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
