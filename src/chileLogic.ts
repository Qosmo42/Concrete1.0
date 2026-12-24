import * as XLSX from "xlsx";
import JSZip from "jszip";
import {
  ChileCategory,
  ChileClosureResult,
  ChileConceptMapping,
  ChileErpFile,
  ChileInvalidRutEntry,
  ChileLoadLevel,
  ChileMathDiscrepancy,
  ChileMonthlyWorkbookData,
  CustomBukCode,
  EstructuraItemsSets,
} from "./types";

// ============================================================================
// 1. CONSTANTES Y DICCIONARIOS OFICIALES BUK CHILE (v8.0)
// ============================================================================

export const MESES_NOMBRES = [
  "Enero",
  "Febrero",
  "Marzo",
  "Abril",
  "Mayo",
  "Junio",
  "Julio",
  "Agosto",
  "Septiembre",
  "Octubre",
  "Noviembre",
  "Diciembre",
];

export const ANOS_DISPONIBLES = ["2024", "2025", "2026"];

export const OPCIONES_MESES: string[] = ANOS_DISPONIBLES.flatMap((ano) =>
  MESES_NOMBRES.map((mes) => `${mes} ${ano}`)
);

export const MESES_MAP_ABREV: Record<string, string> = {
  ene: "Enero",
  feb: "Febrero",
  mar: "Marzo",
  abr: "Abril",
  may: "Mayo",
  jun: "Junio",
  jul: "Julio",
  ago: "Agosto",
  sep: "Septiembre",
  oct: "Octubre",
  nov: "Noviembre",
  dic: "Diciembre",
};

export const CATEGORIAS_PERMITIDAS: ChileCategory[] = [
  "Ignorar",
  "Auxiliar",
  "Liquidación Concepto",
  "Descuento Legal",
  "Aporte Patronal",
  "Haber Imponible",
  "Haber No Imponible",
  "Otro Descuento",
  "Línea Finiquito",
];

export const OPCIONES_AUXILIAR: string[] = [
  "Número de Documento*",
  "Código de Ficha",
  "RUT Empresa*",
  "Días Laborales*",
  "Días Trabajados*",
  "Días Licencias*",
  "Días Permisos*",
  "Días Ausencias*",
  "Días Suspendidos*",
  "Número Horas No Trabajadas*",
  "Sobretiempo horas extras*",
];

export const OPCIONES_CONCEPTO: string[] = [
  "Costo Empresa*",
  "Total Haberes Imponibles*",
  "Total Haberes No Imponibles No Tributables*",
  "Total Haberes No Imponibles Tributables*",
  "Total Descuentos Legales*",
  "Total Otros Descuentos*",
  "Sueldo Líquido*",
  "Base Tributable*",
  "Rebaja Zona Extrema*",
];

export const OPCIONES_DESC_LEGAL: string[] = [
  "Impuesto*",
  "Pago Previsión*",
  "Pago Salud Obligatoria*",
  "Pago Salud Voluntaria*",
  "Pago Previsión Voluntaria*",
  "Seguro Cesantía (Trabajador)*",
  "Trabajo Pesado (Trabajador)*",
];

export const OPCIONES_PATRONAL: string[] = [
  "Seguro Cesantia (Empleador)",
  "Mutual Empleador",
  "Pago SIS (Empleador)",
  "Trabajo Pesado (Empleador)",
  "AFP prevision empleador",
  "Cotización Expectativa de Vida",
  "Previsión (Ley protección empleo)",
  "Salud Obligatoria (Ley protección empleo)",
  "Salud Voluntaria (Ley protección empleo)",
  "Seguro Cesantía Trabajador (Ley protección empleo)",
  "Seguro Cesantía Empleador (Ley protección empleo)",
  "Ley Sanna (Ley protección empleo)",
  "Trabajo Pesado Trabajador (Ley protección empleo)",
  "Trabajo Pesado Empleador (Ley protección empleo)",
  "SIS (Ley protección empleo)",
  "Otros Aportes Patronales",
  "Saldo Sobregiro*",
];

export const OPCIONES_FINIQUITO: string[] = [
  "buk_finiquito_indemnizacion_sustitutiva_previo_aviso",
  "buk_finiquito_indemnizacion_legal_por_meses_obra",
  "buk_finiquito_indemnizacion_pactada_contractualmente",
  "buk_finiquito_indemnizacion_voluntaria",
  "buk_finiquito_reajustes",
  "buk_finiquito_intereses",
  "buk_finiquito_feriado",
  "buk_finiquito_indemnizacion_tributable",
  "buk_finiquito_indemnizacion_legal_por_anos_servicios",
];

export const COLUMNAS_OBVIAS_IGNORAR: string[] = [
  "nombre",
  "apellido",
  "materno",
  "paterno",
  "cargo",
  "centro de costo",
  "sucursal",
  "sindicato",
  "correo",
  "email",
  "banco",
  "cuenta",
  "forma de pago",
  "estado",
  "fecha ingreso",
  "fecha retiro",
  "fecha nacimiento",
  "sexo",
  "nacionalidad",
  "estado civil",
  "dirección",
  "comuna",
  "ciudad",
  "región",
  "teléfono",
  "celular",
  "afp",
  "isapre",
  "fonasa",
  "cargas",
  "tramo",
  "jornada",
  "tipo contrato",
  "causal",
];

export const BUK_PERMITIDOS: string[] = [
  "buk_viaticos",
  "buk_gratificacion",
  "buk_cuenta2_pesos",
  "credito_personal",
];

export const PALABRAS_CLAVE_CABECERA: string[] = [
  "rut",
  "fecha",
  "monto",
  "total",
  "nombre",
  "sueldo",
  "haber",
  "descuento",
  "código",
  "codigo",
  "causal",
  "comuna",
  "región",
  "region",
  "trabajador",
  "ficha",
  "documento",
  "imponible",
];

export const COLS_LIQUIDACIONES: string[] = [
  "Número de Documento*",
  "Código de Ficha",
  "RUT Empresa*",
  "Días Laborales*",
  "Días Trabajados*",
  "Días Licencias*",
  "Días Permisos*",
  "Días Ausencias*",
  "Días Suspendidos*",
  "Número Horas No Trabajadas*",
  "Sobretiempo horas extras*",
  "Costo Empresa*",
  "Sueldo Base*",
  "Total Haberes Imponibles*",
  "Total Haberes No Imponibles No Tributables*",
  "Total Haberes No Imponibles Tributables*",
  "Total Descuentos Legales*",
  "Total Otros Descuentos*",
  "Sueldo Líquido*",
  "Base Tributable*",
  "Impuesto*",
  "Rebaja Zona Extrema*",
  "Pago Previsión*",
  "Pago Salud Obligatoria*",
  "Pago Salud Voluntaria*",
  "Pago Previsión Voluntaria*",
  "Seguro Cesantía (Trabajador)*",
  "Seguro Cesantia (Empleador)",
  "Mutual Empleador",
  "Pago SIS (Empleador)",
  "Trabajo Pesado (Trabajador)*",
  "Trabajo Pesado (Empleador)",
  "AFP prevision empleador",
  "Cotización Expectativa de Vida",
  "Previsión (Ley protección empleo)",
  "Salud Obligatoria (Ley protección empleo)",
  "Salud Voluntaria (Ley protección empleo)",
  "Seguro Cesantía Trabajador (Ley protección empleo)",
  "Seguro Cesantía Empleador (Ley protección empleo)",
  "Ley Sanna (Ley protección empleo)",
  "Trabajo Pesado Trabajador (Ley protección empleo)",
  "Trabajo Pesado Empleador (Ley protección empleo)",
  "SIS (Ley protección empleo)",
  "Otros Aportes Patronales",
  "Saldo Sobregiro*",
];

export const COLS_ITEMS: string[] = [
  "Número de Documento*",
  "Código de Ficha",
  "Rut empresa",
  "Nombre",
  "Monto",
  "Codigo item",
];

export const COLUMNAS_CON_DECIMALES: string[] = [
  "Días Trabajados*",
  "Días Licencias*",
  "Días Permisos*",
  "Días Ausencias*",
  "Días Suspendidos*",
  "Número Horas No Trabajadas*",
  "Sobretiempo horas extras*",
];

// ============================================================================
// 2. FUNCIONES DE VALIDACIÓN Y LIMPIEZA (PARIDAD 1:1 CON PYTHON)
// ============================================================================

/**
 * Calcula el Módulo 11 para validar si un RUT chileno es matemáticamente real.
 */
export function validarRutChileno(rut: unknown): boolean {
  if (rut === null || rut === undefined || rut === "") return false;
  const rutLimpio = String(rut)
    .toUpperCase()
    .replace(/-/g, "")
    .replace(/\./g, "")
    .replace(/\s+/g, "");
  if (rutLimpio.length < 2) return false;

  const cuerpo = rutLimpio.slice(0, -1);
  const dv = rutLimpio.slice(-1);

  if (!/^\d+$/.test(cuerpo)) return false;

  let suma = 0;
  let multiplo = 2;
  for (let i = cuerpo.length - 1; i >= 0; i--) {
    suma += parseInt(cuerpo[i], 10) * multiplo;
    multiplo = multiplo < 7 ? multiplo + 1 : 2;
  }

  const esperado = 11 - (suma % 11);
  let dvCalculado = "";
  if (esperado === 11) dvCalculado = "0";
  else if (esperado === 10) dvCalculado = "K";
  else dvCalculado = String(esperado);

  return dv === dvCalculado;
}

/**
 * Limpia y formatea un RUT a formato estándar sin puntos y con guión: 12345678-K
 */
export function limpiarRut(rutRaw: unknown): string {
  if (rutRaw === null || rutRaw === undefined) return "";
  const r = String(rutRaw).replace(/\./g, "").replace(/\s+/g, "").toUpperCase();
  if (r === "NAN" || r === "UNDEFINED" || r === "NULL" || r === "") return "";
  if (!r.includes("-") && r.length > 1) {
    return `${r.slice(0, -1)}-${r.slice(-1)}`;
  }
  return r;
}

/**
 * Replica el método .title() de Python (capitaliza la primera letra tras cualquier carácter no alfabético).
 */
function pythonTitleCase(str: string): string {
  return str
    .toLowerCase()
    .replace(
      /(?:^|[^a-zA-ZáéíóúüñÁÉÍÓÚÜÑ])([a-zA-ZáéíóúüñÁÉÍÓÚÜÑ])/g,
      (match, letter) => match.slice(0, -1) + letter.toUpperCase()
    );
}

/**
 * Elimina códigos numéricos entre paréntesis (ej. '(2101)'), recorta a 45 caracteres
 * y aplica formato Title Case igual que en chile_tool.ipynb.
 */
export function limpiarNombreConcepto(nombreRaw: unknown): string {
  if (nombreRaw === null || nombreRaw === undefined || !String(nombreRaw).trim()) {
    return "Concepto Sin Nombre";
  }
  let limpio = String(nombreRaw).replace(/\(\d+\)/g, "").trim();
  limpio = limpio.slice(0, 45).trim();
  return limpio ? pythonTitleCase(limpio) : "Concepto";
}

// ============================================================================
// 3. PARSEO DE ESTRUCTURA ÍTEMS Y OPCIONES EN CASCADA POR NIVEL
// ============================================================================

export function getDefaultEstructuraSets(): EstructuraItemsSets {
  return {
    codigosImp: ["buk_gratificacion", "horas_extras", "sueldo_base"],
    codigosNoImp: ["asignacion_familiar", "colacion", "movilizacion"],
    codigosDesc: ["credito_personal"],
    codigosFini: [...OPCIONES_FINIQUITO],
    rawItemCount: 0,
  };
}

/**
 * Procesa las filas de Estructura Ítems (.xlsx o .csv) aplicando las semillas por defecto
 * y el filtro estricto de buk_permitidos.
 */
export function parseEstructuraItems(
  rows: Record<string, any>[],
  fileName?: string
): EstructuraItemsSets {
  const codigosImpSet = new Set<string>(["sueldo_base", "buk_gratificacion", "horas_extras"]);
  const codigosNoImpSet = new Set<string>(["asignacion_familiar", "colacion", "movilizacion"]);
  const codigosDescSet = new Set<string>(["credito_personal"]);

  if (!rows || rows.length === 0) {
    return {
      codigosImp: Array.from(codigosImpSet).sort(),
      codigosNoImp: Array.from(codigosNoImpSet).sort(),
      codigosDesc: Array.from(codigosDescSet).sort(),
      codigosFini: [...OPCIONES_FINIQUITO],
      rawItemCount: 0,
      fileName,
    };
  }

  const sampleKeys = Object.keys(rows[0] || {});
  let colCodigo: string | null = null;
  let colTipo: string | null = null;
  let colImponible: string | null = null;

  for (const col of sampleKeys) {
    const cLow = col.toLowerCase();
    if (cLow.includes("código") || cLow.includes("codigo")) colCodigo = col;
    if (cLow.includes("tipo de ítem") || cLow.includes("tipo de item")) colTipo = col;
    if (cLow === "imponible" || cLow.includes("imponible")) colImponible = col;
  }

  let validCount = 0;

  if (colCodigo) {
    for (const row of rows) {
      const rawCod = row[colCodigo];
      if (rawCod === null || rawCod === undefined) continue;
      const cod = String(rawCod).trim();
      if (!cod || cod.toLowerCase() === "nan") continue;

      const codLower = cod.toLowerCase();
      if (codLower.includes("buk") && !BUK_PERMITIDOS.includes(codLower)) {
        continue;
      }

      validCount++;
      const tipo = colTipo && row[colTipo] != null ? String(row[colTipo]).toLowerCase() : "";
      const imp = colImponible && row[colImponible] != null ? String(row[colImponible]).toLowerCase().trim() : "";

      if (tipo.includes("haber")) {
        if (["true", "sí", "si", "verdadero", "1"].includes(imp)) {
          codigosImpSet.add(cod);
        } else {
          codigosNoImpSet.add(cod);
        }
      } else if (tipo.includes("descuento")) {
        codigosDescSet.add(cod);
      } else {
        codigosImpSet.add(cod);
        codigosNoImpSet.add(cod);
        codigosDescSet.add(cod);
      }
    }
  }

  return {
    codigosImp: Array.from(codigosImpSet).sort(),
    codigosNoImp: Array.from(codigosNoImpSet).sort(),
    codigosDesc: Array.from(codigosDescSet).sort(),
    codigosFini: [...OPCIONES_FINIQUITO],
    rawItemCount: validCount,
    fileName,
  };
}

/**
 * Devuelve la lista de subcategorías/códigos permitidos según la Categoría y el Nivel de Carga (1, 2 o 3).
 */
export function getSubcategoryOptions(
  cat: ChileCategory,
  loadLevel: ChileLoadLevel,
  estructuraSets: EstructuraItemsSets,
  customCodes: CustomBukCode[] = []
): string[] {
  if (cat === "Ignorar") return ["Omitir columna"];
  if (cat === "Auxiliar") return OPCIONES_AUXILIAR;
  if (cat === "Liquidación Concepto") return OPCIONES_CONCEPTO;
  if (cat === "Descuento Legal") return OPCIONES_DESC_LEGAL;
  if (cat === "Aporte Patronal") return OPCIONES_PATRONAL;

  if (loadLevel === "1" || loadLevel === "2") {
    if (cat === "Haber Imponible") return ["No Requiere Código", "sueldo_base"];
    if (cat === "Haber No Imponible") return ["No Requiere Código"];
    if (cat === "Otro Descuento") return ["No Requiere Código"];
    if (cat === "Línea Finiquito") return ["No Requiere Código", ...OPCIONES_FINIQUITO];
  }

  // Nivel 3 (Detallado)
  const extraImp = customCodes
    .filter((c) => c.category === "Haber Imponible")
    .map((c) => c.code);
  const extraNoImp = customCodes
    .filter((c) => c.category === "Haber No Imponible")
    .map((c) => c.code);
  const extraDesc = customCodes
    .filter((c) => c.category === "Otro Descuento")
    .map((c) => c.code);

  if (cat === "Haber Imponible") {
    const merged = Array.from(new Set([...estructuraSets.codigosImp, ...extraImp])).sort();
    return ["Requiere Código", ...merged];
  }
  if (cat === "Haber No Imponible") {
    const merged = Array.from(new Set([...estructuraSets.codigosNoImp, ...extraNoImp])).sort();
    return ["Requiere Código", ...merged];
  }
  if (cat === "Otro Descuento") {
    const merged = Array.from(new Set([...estructuraSets.codigosDesc, ...extraDesc])).sort();
    return ["Requiere Código", ...merged];
  }
  if (cat === "Línea Finiquito") {
    return ["Requiere Código", ...OPCIONES_FINIQUITO];
  }

  return ["Omitir columna"];
}

// ============================================================================
// 4. DETECCIÓN DE MES Y ESCÁNER DE CABECERAS (CON SOPORTE LRE INVERTIDO)
// ============================================================================

/**
 * Extrae el mes y año del nombre del archivo mediante las 3 Regex del Colab de Chile.
 * Si retorna null, el frontend puede consultar /api/detect-month como Fallback 4.
 */
export function extraerMesNombreRegex(nombreArchivo: string): string | null {
  const nombreLimpio = nombreArchivo.toLowerCase().replace(/\.(xlsx|xls|csv)$/i, "");

  // INTENTO 1: Formato YYYY-MM o YYYYMM (Ej: "2025-10", "202510")
  const matchYm = nombreLimpio.match(/(20\d{2})[-_\s]?(0[1-9]|1[0-2])/);
  if (matchYm) {
    const ano = matchYm[1];
    const mesNum = parseInt(matchYm[2], 10);
    const candidato = `${MESES_NOMBRES[mesNum - 1]} ${ano}`;
    if (OPCIONES_MESES.includes(candidato)) return candidato;
  }

  // INTENTO 2: Formato MM-YYYY o MM-YY (Ej: "10-2025", "10_25")
  const matchMy = nombreLimpio.match(/(0[1-9]|1[0-2])[-_\s]+(20\d{2}|\d{2})\b/);
  if (matchMy) {
    const mesNum = parseInt(matchMy[1], 10);
    let ano = matchMy[2];
    if (ano.length === 2) ano = "20" + ano;
    const candidato = `${MESES_NOMBRES[mesNum - 1]} ${ano}`;
    if (OPCIONES_MESES.includes(candidato)) return candidato;
  }

  // INTENTO 3: Texto en Español (Ej: "octubre 2025", "oct_25", "ene26")
  const matchTxt = nombreLimpio.match(
    /(ene|feb|mar|abr|may|jun|jul|ago|sep|oct|nov|dic)[a-z]*[-_\s]*(20\d{2}|\d{2})\b/
  );
  if (matchTxt) {
    const mesPrefijo = matchTxt[1];
    let ano = matchTxt[2];
    if (ano.length === 2) ano = "20" + ano;
    const mesNombre = MESES_MAP_ABREV[mesPrefijo];
    const candidato = `${mesNombre} ${ano}`;
    if (OPCIONES_MESES.includes(candidato)) return candidato;
  }

  return null;
}

/**
 * Escáner Inteligente de Cabeceras (Soporta LRE Invertido donde la cabecera está en la última fila).
 * También aplica el Escudo de Columnas Duplicadas: Nombre (2), Nombre (3)...
 * y el Escudo de Filas Vacías.
 */
export function escanearCabeceraLibro(rawMatrix: unknown[][]): {
  headers: string[];
  rows: Record<string, any>[];
  headerRowIndex: number;
  isInvertedLre: boolean;
} {
  if (!rawMatrix || rawMatrix.length === 0) {
    return { headers: [], rows: [], headerRowIndex: 0, isInvertedLre: false };
  }

  const totalFilas = rawMatrix.length;
  const indicesAEvaluar: number[] = [];

  const topLimit = Math.min(30, totalFilas);
  for (let i = 0; i < topLimit; i++) {
    indicesAEvaluar.push(i);
  }
  if (totalFilas > 30) {
    const bottomStart = Math.max(30, totalFilas - 5);
    for (let i = bottomStart; i < totalFilas; i++) {
      indicesAEvaluar.push(i);
    }
  }

  let mejorFila = 0;
  let maxCoincidencias = -1;

  for (const idx of indicesAEvaluar) {
    const row = rawMatrix[idx] || [];
    const filaStr = row
      .filter((val) => val !== null && val !== undefined && String(val).trim() !== "")
      .map((val) => String(val).toLowerCase())
      .join(" ");

    let coincidencias = 0;
    for (const palabra of PALABRAS_CLAVE_CABECERA) {
      if (filaStr.includes(palabra)) coincidencias++;
    }

    if (coincidencias > maxCoincidencias) {
      maxCoincidencias = coincidencias;
      mejorFila = idx;
    }
  }

  const idxCabeceraReal = maxCoincidencias >= 2 ? mejorFila : 0;
  const isInvertedLre = idxCabeceraReal === totalFilas - 1 && totalFilas > 1;

  const rawHeaderRow = rawMatrix[idxCabeceraReal] || [];
  const dataMatrix = isInvertedLre
    ? rawMatrix.slice(0, totalFilas - 1)
    : rawMatrix.slice(idxCabeceraReal + 1);

  // Escudo de Columnas Duplicadas: Nombre, Nombre (2), Nombre (3)...
  const colsLimpias: string[] = [];
  const conteoCols: Record<string, number> = {};

  const maxCols = Math.max(
    rawHeaderRow.length,
    ...dataMatrix.slice(0, 50).map((r) => (Array.isArray(r) ? r.length : 0))
  );

  for (let c = 0; c < maxCols; c++) {
    const rawCol = rawHeaderRow[c];
    const cStr =
      rawCol !== null && rawCol !== undefined && String(rawCol).trim() !== ""
        ? String(rawCol).trim()
        : `Columna_Sin_Nombre_${c}`;

    if (conteoCols[cStr] !== undefined) {
      conteoCols[cStr] += 1;
      colsLimpias.push(`${cStr} (${conteoCols[cStr]})`);
    } else {
      conteoCols[cStr] = 1;
      colsLimpias.push(cStr);
    }
  }

  // Construir filas y aplicar Escudo de Filas Vacías (dropna how='all')
  const rows: Record<string, any>[] = [];
  for (const rawRow of dataMatrix) {
    if (!Array.isArray(rawRow)) continue;
    let hasAnyValue = false;
    const rowObj: Record<string, any> = {};

    for (let c = 0; c < colsLimpias.length; c++) {
      const val = rawRow[c];
      if (val !== null && val !== undefined && String(val).trim() !== "") {
        hasAnyValue = true;
      }
      rowObj[colsLimpias[c]] = val !== undefined ? val : null;
    }

    if (hasAnyValue) {
      rows.push(rowObj);
    }
  }

  return {
    headers: colsLimpias,
    rows,
    headerRowIndex: idxCabeceraReal,
    isInvertedLre,
  };
}

/**
 * Verifica si una columna tiene datos reales (distintos de 0, vacío, '-', 'nan', 'none').
 */
export function tieneDatosReales(valores: unknown[]): boolean {
  const validos = valores.filter(
    (v) => v !== null && v !== undefined && String(v).trim() !== ""
  );
  if (validos.length === 0) return false;

  let hasNonZeroNum = false;
  let allNumericOrZero = true;

  for (const v of validos) {
    const s = String(v).trim();
    const num = Number(s.replace(/\s+/g, ""));
    if (!Number.isNaN(num)) {
      if (num !== 0) hasNonZeroNum = true;
    } else {
      allNumericOrZero = false;
    }
  }

  if (hasNonZeroNum) return true;
  if (allNumericOrZero) return false;

  const sClean = validos
    .map((v) => String(v).trim())
    .filter((s) => !["", "0", "0.0", "-", "nan", "none", "null", "undefined"].includes(s.toLowerCase()));

  return sClean.length > 0;
}

/**
 * Parsea un valor numérico de celda ERP aplicando la misma limpieza que el Colab de Chile.
 */
export function parseMontoBrutoChile(valRaw: unknown): number | null {
  if (valRaw === null || valRaw === undefined) return null;
  if (typeof valRaw === "number") {
    return Number.isNaN(valRaw) ? null : valRaw;
  }
  const valStr = String(valRaw).trim();
  if (valStr === "" || valStr === "-") return null;

  const valClean = valStr
    .replace(/\$/g, "")
    .replace(/\s+/g, "")
    .replace(/\./g, "")
    .replace(/,/g, ".");
  const num = parseFloat(valClean);
  return Number.isNaN(num) ? null : num;
}

/**
 * Redondeo Half-Up Away From Zero de Chile:
 * int(monto_bruto + 0.5) if monto_bruto > 0 else int(monto_bruto - 0.5)
 */
export function redondearMontoChile(montoBruto: number): number {
  const truncated =
    montoBruto > 0 ? Math.trunc(montoBruto + 0.5) : Math.trunc(montoBruto - 0.5);
  return truncated === 0 ? 0 : truncated;
}

/**
 * Consolida el Orden Maestro de Columnas, orígenes, muestras (hasta 5 valores reales != 0)
 * y máximo valor numérico por columna (para el escáner de horas extras).
 */
export function buildMasterColumnsAndSamples(erpFiles: ChileErpFile[]): {
  uniqueColumns: string[];
  columnOrigins: Record<string, string[]>;
  columnSamples: Record<string, string[]>;
  columnMaxNumeric: Record<string, number>;
} {
  const ordenMaestroColumnas: string[] = [];
  const columnasConDatosSet = new Set<string>();
  const columnOrigins: Record<string, string[]> = {};
  const columnSamples: Record<string, string[]> = {};
  const columnMaxNumeric: Record<string, number> = {};

  for (const file of erpFiles) {
    let idxInsert = 0;
    for (const col of file.headers) {
      if (col.startsWith("Unnamed") || col.startsWith("Columna_Sin_Nombre")) {
        continue;
      }

      if (!ordenMaestroColumnas.includes(col)) {
        ordenMaestroColumnas.splice(idxInsert, 0, col);
        idxInsert += 1;
      } else {
        idxInsert = ordenMaestroColumnas.indexOf(col) + 1;
      }

      const colValues = file.rows.map((r) => r[col]);
      if (tieneDatosReales(colValues)) {
        columnasConDatosSet.add(col);

        if (!columnOrigins[col]) columnOrigins[col] = [];
        const originLabel = `${file.companyName} (${file.month})`;
        if (!columnOrigins[col].includes(originLabel)) {
          columnOrigins[col].push(originLabel);
        }

        if (!columnSamples[col]) columnSamples[col] = [];
        if (columnSamples[col].length < 5) {
          for (const v of colValues) {
            if (v === null || v === undefined) continue;
            const s = String(v).trim();
            if (!["", "0", "0.0", "-", "nan", "none"].includes(s.toLowerCase())) {
              if (!columnSamples[col].includes(s)) {
                columnSamples[col].push(s);
              }
            }
            if (columnSamples[col].length >= 5) break;
          }
        }

        // Calcular máximo numérico para el escáner de horas extras
        for (const v of colValues) {
          const num = parseMontoBrutoChile(v);
          if (num !== null) {
            if (columnMaxNumeric[col] === undefined || num > columnMaxNumeric[col]) {
              columnMaxNumeric[col] = num;
            }
          }
        }
      }
    }
  }

  const uniqueColumns = ordenMaestroColumnas.filter((c) => columnasConDatosSet.has(c));

  return {
    uniqueColumns,
    columnOrigins,
    columnSamples,
    columnMaxNumeric,
  };
}

// ============================================================================
// 5. PRE-CLASIFICACIÓN EN 3 CAPAS (PORTERO/LRE + HORAS EXTRAS + GEMINI IA)
// ============================================================================

export function adaptSubForLoadLevel(
  cat: ChileCategory,
  rawSub: string,
  loadLevel: ChileLoadLevel,
  estructuraSets: EstructuraItemsSets,
  customCodes: CustomBukCode[] = []
): string {
  const validOptions = getSubcategoryOptions(cat, loadLevel, estructuraSets, customCodes);

  if (loadLevel === "1" || loadLevel === "2") {
    if (cat === "Haber Imponible" && rawSub !== "sueldo_base") {
      return "No Requiere Código";
    }
    if (cat === "Haber No Imponible" || cat === "Otro Descuento") {
      return "No Requiere Código";
    }
    if (cat === "Línea Finiquito" && rawSub === "Requiere Código") {
      return "No Requiere Código";
    }
  }

  if (validOptions.includes(rawSub)) {
    return rawSub;
  }

  if ( ["Haber Imponible", "Haber No Imponible", "Otro Descuento", "Línea Finiquito"].includes(cat) ) {
    return loadLevel === "3" ? "Requiere Código" : "No Requiere Código";
  }

  return validOptions[0] || "Omitir columna";
}

/**
 * Ejecuta las Capas 1 (El Portero + Códigos LRE) y 2 (Escáner de Horas Extras).
 * Devuelve el mapa parcial, la lista de columnas que aún requieren Gemini IA y el log de auditoría.
 */
export function runPreClassification(
  uniqueColumns: string[],
  columnMaxNumeric: Record<string, number>,
  loadLevel: ChileLoadLevel,
  estructuraSets: EstructuraItemsSets,
  customCodes: CustomBukCode[] = []
): {
  preMap: Record<
    string,
    {
      cat: ChileCategory | "Pendiente";
      sub: string;
      source: ChileConceptMapping["source"];
      reason: string;
    }
  >;
  pendingForAi: string[];
  auditBypassLogs: string[];
} {
  const preMap: Record<
    string,
    {
      cat: ChileCategory | "Pendiente";
      sub: string;
      source: ChileConceptMapping["source"];
      reason: string;
    }
  > = {};
  const auditBypassLogs: string[] = [];

  // CAPA 1: El Portero (Reglas fijas y Códigos LRE)
  const codigosIgnorar = [
    "(1110)",
    "(1141)",
    "(1143)",
    "(1151)",
    "(1155)",
    "(1157)",
    "(5341)",
    "(5201)",
    "(5301)",
  ];
  const palabrasIgnorar = [...COLUMNAS_OBVIAS_IGNORAR, "fecha"];

  for (const col of uniqueColumns) {
    const colLower = col.toLowerCase().trim();

    if (codigosIgnorar.some((c) => colLower.includes(c))) {
      preMap[col] = {
        cat: "Ignorar",
        sub: "Omitir columna",
        source: "Portero / LRE",
        reason: "Código LRE informativo / base no requeridos",
      };
      auditBypassLogs.push(`[Auto-Ignorar] '${col}' -> Omitida por regla de negocio / LRE.`);
    } else if (colLower.includes("(1101)")) {
      preMap[col] = {
        cat: "Auxiliar",
        sub: "Número de Documento*",
        source: "Portero / LRE",
        reason: "Código LRE (1101) RUT Trabajador",
      };
    } else if (colLower.includes("(1115)")) {
      preMap[col] = {
        cat: "Auxiliar",
        sub: "Días Trabajados*",
        source: "Portero / LRE",
        reason: "Código LRE (1115) Días Trabajados",
      };
    } else if (colLower.includes("(1116)")) {
      preMap[col] = {
        cat: "Auxiliar",
        sub: "Días Licencias*",
        source: "Portero / LRE",
        reason: "Código LRE (1116) Días Licencias",
      };
    } else if (colLower.includes("(2101)")) {
      preMap[col] = {
        cat: "Haber Imponible",
        sub: "sueldo_base",
        source: "Portero / LRE",
        reason: "Código LRE (2101) Sueldo Base",
      };
    } else if (colLower.includes("(2102)")) {
      preMap[col] = {
        cat: "Haber Imponible",
        sub: adaptSubForLoadLevel("Haber Imponible", "horas_extras", loadLevel, estructuraSets, customCodes),
        source: "Portero / LRE",
        reason: "Código LRE (2102) Horas Extras",
      };
    } else if (colLower.includes("(2106)")) {
      preMap[col] = {
        cat: "Haber Imponible",
        sub: adaptSubForLoadLevel("Haber Imponible", "buk_gratificacion", loadLevel, estructuraSets, customCodes),
        source: "Portero / LRE",
        reason: "Código LRE (2106) Gratificación Legal",
      };
    } else if (colLower.includes("(2301)")) {
      preMap[col] = {
        cat: "Haber No Imponible",
        sub: adaptSubForLoadLevel("Haber No Imponible", "colacion", loadLevel, estructuraSets, customCodes),
        source: "Portero / LRE",
        reason: "Código LRE (2301) Asignación Colación",
      };
    } else if (colLower.includes("(2302)")) {
      preMap[col] = {
        cat: "Haber No Imponible",
        sub: adaptSubForLoadLevel("Haber No Imponible", "movilizacion", loadLevel, estructuraSets, customCodes),
        source: "Portero / LRE",
        reason: "Código LRE (2302) Asignación Movilización",
      };
    } else if (colLower.includes("(2311)")) {
      preMap[col] = {
        cat: "Haber No Imponible",
        sub: adaptSubForLoadLevel("Haber No Imponible", "asignacion_familiar", loadLevel, estructuraSets, customCodes),
        source: "Portero / LRE",
        reason: "Código LRE (2311) Asignación Familiar",
      };
    } else if (colLower.includes("(3141)")) {
      preMap[col] = {
        cat: "Descuento Legal",
        sub: "Pago Previsión*",
        source: "Portero / LRE",
        reason: "Código LRE (3141) Cotización Obligatoria AFP",
      };
    } else if (colLower.includes("(3143)")) {
      preMap[col] = {
        cat: "Descuento Legal",
        sub: "Pago Salud Obligatoria*",
        source: "Portero / LRE",
        reason: "Código LRE (3143) Cotización Obligatoria Salud",
      };
    } else if (colLower.includes("(3144)")) {
      preMap[col] = {
        cat: "Descuento Legal",
        sub: "Pago Salud Voluntaria*",
        source: "Portero / LRE",
        reason: "Código LRE (3144) Cotización Voluntaria Salud",
      };
    } else if (colLower.includes("(3151)")) {
      preMap[col] = {
        cat: "Descuento Legal",
        sub: "Seguro Cesantía (Trabajador)*",
        source: "Portero / LRE",
        reason: "Código LRE (3151) AFC Trabajador",
      };
    } else if (colLower.includes("(3161)")) {
      preMap[col] = {
        cat: "Descuento Legal",
        sub: "Impuesto*",
        source: "Portero / LRE",
        reason: "Código LRE (3161) Impuesto Único",
      };
    } else if (colLower.includes("(3110)")) {
      preMap[col] = {
        cat: "Otro Descuento",
        sub: adaptSubForLoadLevel("Otro Descuento", "prestamos_ccaf", loadLevel, estructuraSets, customCodes),
        source: "Portero / LRE",
        reason: "Código LRE (3110) Crédito CCAF",
      };
    } else if (colLower.includes("(4151)")) {
      preMap[col] = {
        cat: "Aporte Patronal",
        sub: "Seguro Cesantia (Empleador)",
        source: "Portero / LRE",
        reason: "Código LRE (4151) AFC Empleador",
      };
    } else if (colLower.includes("(4152)")) {
      preMap[col] = {
        cat: "Aporte Patronal",
        sub: "Mutual Empleador",
        source: "Portero / LRE",
        reason: "Código LRE (4152) Cotización Accidentes del Trabajo",
      };
    } else if (colLower.includes("(4154)")) {
      preMap[col] = {
        cat: "Aporte Patronal",
        sub: "Trabajo Pesado (Empleador)",
        source: "Portero / LRE",
        reason: "Código LRE (4154) Trabajo Pesado Empleador",
      };
    } else if (colLower.includes("(4155)")) {
      preMap[col] = {
        cat: "Aporte Patronal",
        sub: "Pago SIS (Empleador)",
        source: "Portero / LRE",
        reason: "Código LRE (4155) Seguro Invalidez y Sobrevivencia",
      };
    } else if (colLower.includes("(41")) {
      preMap[col] = {
        cat: "Aporte Patronal",
        sub: "Otros Aportes Patronales",
        source: "Portero / LRE",
        reason: "Código LRE (41xx) Otros Aportes Empleador",
      };
    } else if (colLower.includes("(5210)")) {
      preMap[col] = {
        cat: "Liquidación Concepto",
        sub: "Total Haberes Imponibles*",
        source: "Portero / LRE",
        reason: "Código LRE (5210) Total Haberes Imponibles",
      };
    } else if (colLower.includes("(5230)")) {
      preMap[col] = {
        cat: "Liquidación Concepto",
        sub: "Total Haberes No Imponibles No Tributables*",
        source: "Portero / LRE",
        reason: "Código LRE (5230) Total Haberes No Imponibles",
      };
    } else if (colLower.includes("(5302)")) {
      preMap[col] = {
        cat: "Liquidación Concepto",
        sub: "Total Otros Descuentos*",
        source: "Portero / LRE",
        reason: "Código LRE (5302) Total Otros Descuentos",
      };
    } else if (colLower.includes("(5501)")) {
      preMap[col] = {
        cat: "Liquidación Concepto",
        sub: "Sueldo Líquido*",
        source: "Portero / LRE",
        reason: "Código LRE (5501) Sueldo Líquido",
      };
    } else if (
      palabrasIgnorar.some((p) => colLower.includes(p)) ||
      (colLower.includes("total") && !colLower.includes("líquido") && !colLower.includes("liquido"))
    ) {
      preMap[col] = {
        cat: "Ignorar",
        sub: "Omitir columna",
        source: "Portero / LRE",
        reason: "Columna demográfica, fecha o subtotal intermedio",
      };
      auditBypassLogs.push(`[Auto-Ignorar] '${col}' -> Omitida por regla de negocio / LRE.`);
    } else {
      preMap[col] = {
        cat: "Pendiente",
        sub: "",
        source: "Portero / LRE",
        reason: "",
      };
    }

    if (preMap[col].cat !== "Pendiente" && preMap[col].cat !== "Ignorar") {
      auditBypassLogs.push(
        `[Auto-Mapeo LRE] '${col}' -> ${preMap[col].cat} | ${preMap[col].sub}`
      );
    }
  }

  // CAPA 2: Escáner Inteligente de Horas Extras (Tiempo vs Dinero)
  for (const col of uniqueColumns) {
    if (preMap[col].cat !== "Pendiente") continue;
    const colLower = col.toLowerCase();
    if (["extra", "sobretiempo", "hrs", "hora"].some((p) => colLower.includes(p))) {
      const maxVal = columnMaxNumeric[col] ?? 0;
      if (maxVal > 0 && maxVal <= 500) {
        preMap[col] = {
          cat: "Auxiliar",
          sub: "Sobretiempo horas extras*",
          source: "Escáner Horas Extras",
          reason: `Escáner numérico detectó cantidad de horas (Máx: ${maxVal} <= 500)`,
        };
        auditBypassLogs.push(
          `[Escáner Horas Extras] '${col}' -> Detectado como CANTIDAD DE HORAS (Máx: ${maxVal}). Mapeado a Auxiliar.`
        );
      } else if (maxVal > 500) {
        const subHe = adaptSubForLoadLevel(
          "Haber Imponible",
          "horas_extras",
          loadLevel,
          estructuraSets,
          customCodes
        );
        preMap[col] = {
          cat: "Haber Imponible",
          sub: subHe,
          source: "Escáner Horas Extras",
          reason: `Escáner numérico detectó monto en dinero CLP (Máx: $${maxVal.toLocaleString("es-CL")})`,
        };
        auditBypassLogs.push(
          `[Escáner Horas Extras] '${col}' -> Detectado como DINERO ($${maxVal}). Mapeado a Haber Imponible (${subHe}).`
        );
      }
    }
  }

  const pendingForAi = uniqueColumns.filter((col) => preMap[col].cat === "Pendiente");

  return {
    preMap,
    pendingForAi,
    auditBypassLogs,
  };
}

/**
 * Combina los resultados de la Pre-Clasificación con la respuesta de Gemini IA
 * y construye la lista final de ChileConceptMapping respetando el Nivel de Carga.
 */
export function buildFinalMappings(
  uniqueColumns: string[],
  preMap: Record<
    string,
    {
      cat: ChileCategory | "Pendiente";
      sub: string;
      source: ChileConceptMapping["source"];
      reason: string;
    }
  >,
  aiMappings: { col: string; cat: string; sub: string; razon?: string }[],
  loadLevel: ChileLoadLevel,
  estructuraSets: EstructuraItemsSets,
  columnOrigins: Record<string, string[]>,
  columnSamples: Record<string, string[]>,
  customCodes: CustomBukCode[] = []
): {
  mappings: ChileConceptMapping[];
  auditAiLogs: string[];
} {
  const aiLookup: Record<string, { cat: string; sub: string; razon: string }> = {};
  const auditAiLogs: string[] = [];

  for (const item of aiMappings || []) {
    if (item && item.col) {
      aiLookup[item.col] = {
        cat: item.cat,
        sub: item.sub,
        razon: item.razon || "Clasificado por Gemini IA",
      };
    }
  }

  const mappings: ChileConceptMapping[] = [];

  for (const col of uniqueColumns) {
    const pre = preMap[col];
    if (pre && pre.cat !== "Pendiente") {
      mappings.push({
        colName: col,
        cat: pre.cat,
        sub: adaptSubForLoadLevel(pre.cat, pre.sub, loadLevel, estructuraSets, customCodes),
        source: pre.source,
        reason: pre.reason,
        origins: columnOrigins[col] || [],
        samples: columnSamples[col] || [],
      });
      continue;
    }

    const aiItem = aiLookup[col];
    if (aiItem && CATEGORIAS_PERMITIDAS.includes(aiItem.cat as ChileCategory)) {
      const cat = aiItem.cat as ChileCategory;
      const adaptedSub = adaptSubForLoadLevel(cat, aiItem.sub, loadLevel, estructuraSets, customCodes);
      auditAiLogs.push(
        `[IA] '${col}' -> ${cat} | ${adaptedSub} (Razón: ${aiItem.razon})`
      );
      mappings.push({
        colName: col,
        cat,
        sub: adaptedSub,
        source: "Gemini IA",
        reason: aiItem.razon,
        origins: columnOrigins[col] || [],
        samples: columnSamples[col] || [],
      });
    } else {
      mappings.push({
        colName: col,
        cat: "Ignorar",
        sub: "Omitir columna",
        source: "Fallback",
        reason: "Sin coincidencia en IA (Omitida por defecto)",
        origins: columnOrigins[col] || [],
        samples: columnSamples[col] || [],
      });
    }
  }

  return { mappings, auditAiLogs };
}

/**
 * Calcula cuántas veces se repite cada código/subcategoría activa para alertar duplicados.
 */
export function computeDuplicateSubCounts(
  mappings: ChileConceptMapping[]
): Record<string, number> {
  const omitidos = new Set(["Omitir columna", "Requiere Código", "No Requiere Código", ""]);
  const counts: Record<string, number> = {};

  for (const m of mappings) {
    if (!omitidos.has(m.sub)) {
      counts[m.sub] = (counts[m.sub] || 0) + 1;
    }
  }
  return counts;
}

export function getMappingStatus(
  cat: ChileCategory,
  sub: string,
  duplicateCounts: Record<string, number>
): {
  code: "ready" | "ignored" | "missing_code" | "duplicate";
  label: string;
} {
  if (cat === "Ignorar" || sub === "Omitir columna") {
    return { code: "ignored", label: "⚪ Ignorado" };
  }
  if (sub === "Requiere Código") {
    return { code: "missing_code", label: "🔴 Falta Código" };
  }
  if (sub === "No Requiere Código") {
    return { code: "ready", label: "🟢 Listo (Sin Código)" };
  }
  if ((duplicateCounts[sub] || 0) > 1) {
    return { code: "duplicate", label: "⚠️ Revisar duplicado" };
  }
  return { code: "ready", label: "🟢 Listo" };
}

// ============================================================================
// 6. MOTOR DE CIERRE MATEMÁTICO, AUDITORÍA EN 4 FRENTES Y EXPORTACIÓN ZIP
// ============================================================================

export function executeMathematicalClosureAndAudit(
  erpFiles: ChileErpFile[],
  mappings: ChileConceptMapping[],
  loadLevel: ChileLoadLevel,
  auditBypassLogs: string[] = [],
  auditAiLogs: string[] = []
): ChileClosureResult {
  const mapeoFinal: Record<string, { cat: ChileCategory; sub: string }> = {};
  for (const m of mappings) {
    mapeoFinal[m.colName] = { cat: m.cat, sub: m.sub };
  }

  // Agrupar archivos por mes
  const archivosPorMes: Record<string, ChileErpFile[]> = {};
  for (const file of erpFiles) {
    if (!archivosPorMes[file.month]) {
      archivosPorMes[file.month] = [];
    }
    archivosPorMes[file.month].push(file);
  }

  const discrepancies: ChileMathDiscrepancy[] = [];
  const invalidRuts: ChileInvalidRutEntry[] = [];
  const monthlyWorkbooks: ChileMonthlyWorkbookData[] = [];
  const uniqueEmployeesGlobal = new Set<string>();
  let totalLiquidacionesRows = 0;

  const logLines: string[] = [
    "================================================================================",
    `REGISTRO DE AUDITORÍA Y TRAZABILIDAD - CARGA MASIVA BUK CHILE (NIVEL ${loadLevel})`,
    "================================================================================\n",
    "--- 1. DECISIONES PREVIAS A LA IA (REGLAS DE NEGOCIO Y ESCÁNER) ---",
    ...auditBypassLogs,
    "\n--- 2. RAZONAMIENTO DE INTELIGENCIA ARTIFICIAL (GEMINI) ---",
    ...auditAiLogs,
    "\n--- 3. MAPEO FINAL CONFIRMADO POR EL USUARIO ---",
  ];

  for (const m of mappings) {
    if (m.cat !== "Ignorar") {
      logLines.push(`Columna ERP: '${m.colName}'  --->  [${m.cat}] ${m.sub}`);
    }
  }

  logLines.push("\n--- 4. PROCESAMIENTO, VALIDACIÓN DE RUTS Y CUADRATURA MATEMÁTICA ---");

  for (const [mesStr, listaArchivos] of Object.entries(archivosPorMes)) {
    const datosLiquidaciones: Record<string, any>[] = [];
    const datosImponibles: Record<string, any>[] = [];
    const datosNoImponibles: Record<string, any>[] = [];
    const datosDescuentos: Record<string, any>[] = [];
    const datosFiniquito: Record<string, any>[] = [];

    for (const info of listaArchivos) {
      const rutEmpresaLimpio = limpiarRut(info.companyRut);

      // Identificar la columna de RUT del empleado activa en este archivo
      let colRutEmpleado: string | null = null;
      for (const colName of info.headers) {
        const mapCol = mapeoFinal[colName];
        if (mapCol && mapCol.cat === "Auxiliar" && mapCol.sub === "Número de Documento*") {
          const vals = info.rows.map((r) => r[colName]);
          if (tieneDatosReales(vals)) {
            colRutEmpleado = colName;
            break;
          }
        }
      }

      if (!colRutEmpleado) {
        logLines.push(
          `[Salto Archivo] '${info.fileName}' (${mesStr}) omitido: No se encontró columna de RUT válida.`
        );
        continue;
      }

      for (let idxFila = 0; idxFila < info.rows.length; idxFila++) {
        const row = info.rows[idxFila];
        const rutRaw = row[colRutEmpleado];
        if (
          rutRaw === null ||
          rutRaw === undefined ||
          String(rutRaw).trim() === "" ||
          String(rutRaw).toLowerCase() === "nan"
        ) {
          continue;
        }

        // Filtro Anti-Totales: ignorar filas donde el RUT no tenga ningún número
        const rutStr = String(rutRaw);
        if (!/\d/.test(rutStr)) {
          continue;
        }

        const rutLimpio = limpiarRut(rutRaw);
        if (!rutLimpio || rutLimpio.length < 3) {
          continue;
        }

        uniqueEmployeesGlobal.add(rutLimpio);

        // Auditoría de RUT Chileno (Módulo 11)
        if (!validarRutChileno(rutRaw)) {
          invalidRuts.push({
            Mes: mesStr,
            "Archivo Origen": info.fileName,
            "RUT Empresa": rutEmpresaLimpio,
            "RUT Empleado Detectado": rutLimpio,
            Estado: "Dígito Verificador Inválido (Fallo Módulo 11)",
          });
          logLines.push(
            `[Alerta RUT] ${mesStr} | Arch: ${info.fileName} | RUT Inválido detectado: ${rutLimpio}`
          );
        }

        // Inicializar las 45 columnas de Liquidaciones en 0
        const filaBuk: Record<string, any> = {};
        for (const c of COLS_LIQUIDACIONES) {
          filaBuk[c] = 0;
        }
        filaBuk["Número de Documento*"] = rutLimpio;
        filaBuk["RUT Empresa*"] = rutEmpresaLimpio;
        filaBuk["Código de Ficha"] = "F1";
        filaBuk["Días Laborales*"] = 30;

        let calcHabImp = 0;
        let calcHabNoImp = 0;
        let calcDescLegal = 0;
        let calcOtroDesc = 0;
        let calcPatronal = 0;
        let montoImpuesto = 0;
        const origTotales: Record<string, number> = {};

        for (const colName of info.headers) {
          const mapInfo = mapeoFinal[colName];
          if (!mapInfo) continue;

          const { cat, sub } = mapInfo;
          if (cat === "Ignorar" || sub === "Omitir columna" || sub === "Requiere Código") {
            continue;
          }

          const valRaw = row[colName];
          if (valRaw === null || valRaw === undefined) continue;
          const valStr = String(valRaw).trim();
          if (valStr === "" || valStr === "-") continue;

          if (cat === "Auxiliar" && ["Número de Documento*", "Código de Ficha", "RUT Empresa*"].includes(sub)) {
            if (sub === "Código de Ficha") {
              filaBuk["Código de Ficha"] = valStr;
            } else if (sub === "RUT Empresa*") {
              filaBuk["RUT Empresa*"] = limpiarRut(valStr);
            }
            continue;
          }

          const montoBruto = parseMontoBrutoChile(valRaw);
          if (montoBruto === null) continue;

          const monto = cat !== "Auxiliar" ? redondearMontoChile(montoBruto) : montoBruto;
          if (monto === 0) continue;

          if (cat === "Auxiliar" || cat === "Descuento Legal" || cat === "Aporte Patronal") {
            if (sub in filaBuk) {
              filaBuk[sub] += monto;
            }
            if (cat === "Descuento Legal") {
              calcDescLegal += monto;
              if (sub === "Impuesto*") {
                montoImpuesto += monto;
              }
            } else if (cat === "Aporte Patronal" && sub !== "Saldo Sobregiro*") {
              calcPatronal += monto;
            }
          } else if (cat === "Liquidación Concepto") {
            origTotales[sub] = (origTotales[sub] || 0) + monto;
          } else if (cat === "Haber Imponible") {
            calcHabImp += monto;
            if (sub === "sueldo_base") {
              filaBuk["Sueldo Base*"] += monto;
            }
            if (loadLevel !== "1") {
              const codFinal = loadLevel === "2" || sub === "No Requiere Código" ? "" : sub;
              datosImponibles.push({
                "Número de Documento*": rutLimpio,
                "Código de Ficha": filaBuk["Código de Ficha"],
                "Rut empresa": filaBuk["RUT Empresa*"],
                Nombre: limpiarNombreConcepto(colName),
                Monto: monto,
                "Codigo item": codFinal,
              });
            }
          } else if (cat === "Haber No Imponible") {
            calcHabNoImp += monto;
            if (loadLevel !== "1") {
              const codFinal = loadLevel === "2" || sub === "No Requiere Código" ? "" : sub;
              datosNoImponibles.push({
                "Número de Documento*": rutLimpio,
                "Código de Ficha": filaBuk["Código de Ficha"],
                "Rut empresa": filaBuk["RUT Empresa*"],
                Nombre: limpiarNombreConcepto(colName),
                Monto: monto,
                "Codigo item": codFinal,
              });
            }
          } else if (cat === "Otro Descuento") {
            calcOtroDesc += monto;
            if (loadLevel !== "1") {
              const codFinal = loadLevel === "2" || sub === "No Requiere Código" ? "" : sub;
              datosDescuentos.push({
                "Número de Documento*": rutLimpio,
                "Código de Ficha": filaBuk["Código de Ficha"],
                "Rut empresa": filaBuk["RUT Empresa*"],
                Nombre: limpiarNombreConcepto(colName),
                Monto: monto,
                "Codigo item": codFinal,
              });
            }
          } else if (cat === "Línea Finiquito") {
            calcHabNoImp += monto;
            const codFinal = sub === "No Requiere Código" ? "" : sub;
            datosFiniquito.push({
              "Número de Documento*": rutLimpio,
              "Código de Ficha": filaBuk["Código de Ficha"],
              "Rut empresa": filaBuk["RUT Empresa*"],
              Nombre: limpiarNombreConcepto(colName),
              Monto: monto,
              "Codigo item": codFinal,
            });
          }
        }

        // ====================================================
        // CIERRE MATEMÁTICO BUK
        // ====================================================
        filaBuk["Total Haberes Imponibles*"] = Math.round(calcHabImp);
        filaBuk["Total Haberes No Imponibles No Tributables*"] = Math.round(calcHabNoImp);
        filaBuk["Total Descuentos Legales*"] = Math.round(calcDescLegal);
        filaBuk["Total Otros Descuentos*"] = Math.round(calcOtroDesc);
        filaBuk["Base Tributable*"] = Math.round(calcHabImp - (calcDescLegal - montoImpuesto));

        if ((origTotales["Costo Empresa*"] || 0) > 0) {
          filaBuk["Costo Empresa*"] = Math.round(origTotales["Costo Empresa*"]);
        } else {
          filaBuk["Costo Empresa*"] = Math.round(calcHabImp + calcHabNoImp + calcPatronal);
        }

        const calcLiquidoReal = calcHabImp + calcHabNoImp - calcDescLegal - calcOtroDesc;
        filaBuk["Sueldo Líquido*"] = Math.round(calcLiquidoReal);

        // Si estamos en Nivel 1 y solo mapearon los Totales (sin desglose)
        if (
          calcHabImp === 0 &&
          calcHabNoImp === 0 &&
          calcDescLegal === 0 &&
          calcOtroDesc === 0
        ) {
          for (const [k, v] of Object.entries(origTotales)) {
            filaBuk[k] = Math.round(v);
          }
          if (filaBuk["Base Tributable*"] === 0 && filaBuk["Total Haberes Imponibles*"] > 0) {
            filaBuk["Base Tributable*"] =
              filaBuk["Total Haberes Imponibles*"] -
              (filaBuk["Total Descuentos Legales*"] - montoImpuesto);
          }
        }

        // Asegurar enteros en columnas monetarias
        for (const colKey of Object.keys(filaBuk)) {
          if (
            typeof filaBuk[colKey] === "number" &&
            !COLUMNAS_CON_DECIMALES.includes(colKey)
          ) {
            filaBuk[colKey] = Math.trunc(filaBuk[colKey]);
          }
        }

        // ====================================================
        // AUDITORÍA AUTOMÁTICA DE 4 FRENTES
        // ====================================================
        // 1. Sueldo Líquido
        if ("Sueldo Líquido*" in origTotales) {
          const origLiq = Math.round(origTotales["Sueldo Líquido*"]);
          const diffLiq = filaBuk["Sueldo Líquido*"] - origLiq;
          if (diffLiq !== 0) {
            discrepancies.push({
              Mes: mesStr,
              "RUT Empresa": filaBuk["RUT Empresa*"],
              "RUT Empleado": rutLimpio,
              Concepto: "Sueldo Líquido",
              "Original ERP": origLiq,
              "Calculado Buk": filaBuk["Sueldo Líquido*"],
              Diferencia: diffLiq,
            });
            logLines.push(
              `[Descuadre Líquido] ${mesStr} | Emp: ${filaBuk["RUT Empresa*"]} | RUT: ${rutLimpio} | ERP: $${origLiq} vs Buk: $${filaBuk["Sueldo Líquido*"]} (Dif: $${diffLiq})`
            );
          }
        }

        // 2. Haberes Imponibles
        if ("Total Haberes Imponibles*" in origTotales && calcHabImp > 0) {
          const origImp = Math.round(origTotales["Total Haberes Imponibles*"]);
          const diffImp = filaBuk["Total Haberes Imponibles*"] - origImp;
          if (diffImp !== 0) {
            discrepancies.push({
              Mes: mesStr,
              "RUT Empresa": filaBuk["RUT Empresa*"],
              "RUT Empleado": rutLimpio,
              Concepto: "Haber Imponible",
              "Original ERP": origImp,
              "Calculado Buk": filaBuk["Total Haberes Imponibles*"],
              Diferencia: diffImp,
            });
            logLines.push(
              `[Descuadre Imponible] ${mesStr} | Emp: ${filaBuk["RUT Empresa*"]} | RUT: ${rutLimpio} | ERP: $${origImp} vs Buk: $${filaBuk["Total Haberes Imponibles*"]} (Dif: $${diffImp})`
            );
          }
        }

        // 3. Descuentos Legales
        if ("Total Descuentos Legales*" in origTotales && calcDescLegal > 0) {
          const origLeg = Math.round(origTotales["Total Descuentos Legales*"]);
          const diffLeg = filaBuk["Total Descuentos Legales*"] - origLeg;
          if (diffLeg !== 0) {
            discrepancies.push({
              Mes: mesStr,
              "RUT Empresa": filaBuk["RUT Empresa*"],
              "RUT Empleado": rutLimpio,
              Concepto: "Desc. Legal",
              "Original ERP": origLeg,
              "Calculado Buk": filaBuk["Total Descuentos Legales*"],
              Diferencia: diffLeg,
            });
            logLines.push(
              `[Descuadre Desc. Legal] ${mesStr} | Emp: ${filaBuk["RUT Empresa*"]} | RUT: ${rutLimpio} | ERP: $${origLeg} vs Buk: $${filaBuk["Total Descuentos Legales*"]} (Dif: $${diffLeg})`
            );
          }
        }

        // 4. Otros Descuentos
        if ("Total Otros Descuentos*" in origTotales && calcOtroDesc > 0) {
          const origOtr = Math.round(origTotales["Total Otros Descuentos*"]);
          const diffOtr = filaBuk["Total Otros Descuentos*"] - origOtr;
          if (diffOtr !== 0) {
            discrepancies.push({
              Mes: mesStr,
              "RUT Empresa": filaBuk["RUT Empresa*"],
              "RUT Empleado": rutLimpio,
              Concepto: "Otros Descuentos",
              "Original ERP": origOtr,
              "Calculado Buk": filaBuk["Total Otros Descuentos*"],
              Diferencia: diffOtr,
            });
            logLines.push(
              `[Descuadre Otros Desc.] ${mesStr} | Emp: ${filaBuk["RUT Empresa*"]} | RUT: ${rutLimpio} | ERP: $${origOtr} vs Buk: $${filaBuk["Total Otros Descuentos*"]} (Dif: $${diffOtr})`
            );
          }
        }

        datosLiquidaciones.push(filaBuk);
        totalLiquidacionesRows++;
      }
    }

    if (datosLiquidaciones.length > 0) {
      monthlyWorkbooks.push({
        monthName: mesStr,
        fileName: `Carga_Buk_${mesStr.replace(/\s+/g, "_")}.xlsx`,
        liquidaciones: datosLiquidaciones,
        haberesImponibles: datosImponibles,
        haberesNoImponibles: datosNoImponibles,
        descuentos: datosDescuentos,
        lineasFiniquito: datosFiniquito,
      });
    }
  }

  if (discrepancies.length === 0) {
    logLines.push("¡Cuadratura Matemática Perfecta! 0 descuadres en los 4 frentes.");
  }
  if (invalidRuts.length === 0) {
    logLines.push("¡Validación de RUTs Perfecta! Todos los RUTs cumplen con el Módulo 11.");
  }

  return {
    monthlyWorkbooks,
    discrepancies,
    invalidRuts,
    auditLogText: logLines.join("\n"),
    summary: {
      totalMonths: monthlyWorkbooks.length,
      totalUniqueEmployees: uniqueEmployeesGlobal.size,
      totalLiquidacionesRows,
      discrepanciesCount: discrepancies.length,
      invalidRutsCount: invalidRuts.length,
    },
  };
}

/**
 * Construye un libro Excel (Uint8Array) con cabeceras planas (sin negritas ni bordes, igual que en chile_tool.ipynb).
 */
function buildSheetWithExactColumns(
  rows: Record<string, any>[],
  columns: string[]
): XLSX.WorkSheet {
  const aoa: any[][] = [columns];
  for (const r of rows) {
    aoa.push(columns.map((col) => (r[col] !== undefined && r[col] !== null ? r[col] : "")));
  }
  return XLSX.utils.aoa_to_sheet(aoa);
}

export function buildMonthlyWorkbookBuffer(wbData: ChileMonthlyWorkbookData): Uint8Array {
  const wb = XLSX.utils.book_new();

  XLSX.utils.book_append_sheet(
    wb,
    buildSheetWithExactColumns(wbData.liquidaciones, COLS_LIQUIDACIONES),
    "Liquidaciones"
  );
  XLSX.utils.book_append_sheet(
    wb,
    buildSheetWithExactColumns(wbData.haberesImponibles, COLS_ITEMS),
    "Haberes Imponibles"
  );
  XLSX.utils.book_append_sheet(
    wb,
    buildSheetWithExactColumns(wbData.haberesNoImponibles, COLS_ITEMS),
    "Haberes No Imponibles"
  );
  XLSX.utils.book_append_sheet(
    wb,
    buildSheetWithExactColumns(wbData.descuentos, COLS_ITEMS),
    "Descuentos"
  );
  XLSX.utils.book_append_sheet(
    wb,
    buildSheetWithExactColumns(wbData.lineasFiniquito, COLS_ITEMS),
    "Líneas de Finiquito"
  );

  const out = XLSX.write(wb, { type: "array", bookType: "xlsx" });
  return new Uint8Array(out);
}

export function buildAuditWorkbookBuffer(
  discrepancies: ChileMathDiscrepancy[],
  invalidRuts: ChileInvalidRutEntry[]
): Uint8Array {
  const wb = XLSX.utils.book_new();

  if (discrepancies.length > 0) {
    const colsDesc = [
      "Mes",
      "RUT Empresa",
      "RUT Empleado",
      "Concepto",
      "Original ERP",
      "Calculado Buk",
      "Diferencia",
    ];
    XLSX.utils.book_append_sheet(
      wb,
      buildSheetWithExactColumns(discrepancies as Record<string, any>[], colsDesc),
      "Descuadres Matemáticos"
    );
  }

  if (invalidRuts.length > 0) {
    const colsRuts = [
      "Mes",
      "Archivo Origen",
      "RUT Empresa",
      "RUT Empleado Detectado",
      "Estado",
    ];
    XLSX.utils.book_append_sheet(
      wb,
      buildSheetWithExactColumns(invalidRuts as Record<string, any>[], colsRuts),
      "RUTs Inválidos"
    );
  }

  const out = XLSX.write(wb, { type: "array", bookType: "xlsx" });
  return new Uint8Array(out);
}

/**
 * Empaqueta Resultado_Carga_Masiva_Buk.zip con todos los libros mensuales,
 * el archivo Descuadres_Auditoria.xlsx (si corresponde) y Log_Auditoria.txt.
 */
export async function generateResultadoCargaMasivaZip(
  closureResult: ChileClosureResult
): Promise<Blob> {
  const zip = new JSZip();

  for (const wbData of closureResult.monthlyWorkbooks) {
    const buffer = buildMonthlyWorkbookBuffer(wbData);
    zip.file(wbData.fileName, buffer);
  }

  if (closureResult.discrepancies.length > 0 || closureResult.invalidRuts.length > 0) {
    const auditBuffer = buildAuditWorkbookBuffer(
      closureResult.discrepancies,
      closureResult.invalidRuts
    );
    zip.file("Descuadres_Auditoria.xlsx", auditBuffer);
  }

  zip.file("Log_Auditoria.txt", closureResult.auditLogText);

  return await zip.generateAsync({ type: "blob", compression: "DEFLATE" });
}
