export type ChileLoadLevel = "1" | "2" | "3";
export type ChileCompanyMode = "single" | "multi";

export type ChileCategory =
  | "Ignorar"
  | "Auxiliar"
  | "Liquidación Concepto"
  | "Descuento Legal"
  | "Aporte Patronal"
  | "Haber Imponible"
  | "Haber No Imponible"
  | "Otro Descuento"
  | "Línea Finiquito";

export interface ChileCompany {
  id: string;
  rut: string;
  name: string;
}

export interface EstructuraItemsSets {
  codigosImp: string[];
  codigosNoImp: string[];
  codigosDesc: string[];
  codigosFini: string[];
  rawItemCount: number;
  fileName?: string;
}

export interface CustomBukCode {
  code: string;
  name: string;
  category: "Haber Imponible" | "Haber No Imponible" | "Otro Descuento";
}

export interface ChileErpFile {
  id: string;
  fileName: string;
  companyId: string;
  companyRut: string;
  companyName: string;
  month: string;
  headers: string[];
  rows: Record<string, any>[];
  headerRowIndex: number;
  isInvertedLre: boolean;
}

export interface ChileConceptMapping {
  colName: string;
  cat: ChileCategory;
  sub: string;
  source: "Portero / LRE" | "Escáner Horas Extras" | "Gemini IA" | "Manual" | "Fallback";
  reason: string;
  origins: string[];
  samples: string[];
}

export interface ChileMathDiscrepancy {
  Mes: string;
  "RUT Empresa": string;
  "RUT Empleado": string;
  Concepto: "Sueldo Líquido" | "Haber Imponible" | "Desc. Legal" | "Otros Descuentos";
  "Original ERP": number;
  "Calculado Buk": number;
  Diferencia: number;
}

export interface ChileInvalidRutEntry {
  Mes: string;
  "Archivo Origen": string;
  "RUT Empresa": string;
  "RUT Empleado Detectado": string;
  Estado: string;
}

export interface ChileMonthlyWorkbookData {
  monthName: string;
  fileName: string;
  liquidaciones: Record<string, any>[];
  haberesImponibles: Record<string, any>[];
  haberesNoImponibles: Record<string, any>[];
  descuentos: Record<string, any>[];
  lineasFiniquito: Record<string, any>[];
}

export interface ChileClosureResult {
  monthlyWorkbooks: ChileMonthlyWorkbookData[];
  discrepancies: ChileMathDiscrepancy[];
  invalidRuts: ChileInvalidRutEntry[];
  auditLogText: string;
  summary: {
    totalMonths: number;
    totalUniqueEmployees: number;
    totalLiquidacionesRows: number;
    discrepanciesCount: number;
    invalidRutsCount: number;
  };
}

// SSO Types (compatible with Peru SSO / Metrics modal)
export interface SSOLogEntry {
  id: string;
  timestamp: string;
  email: string;
  displayName: string;
  userAgent: string;
  authMethod: string;
}

export interface SSOUserMetric {
  email: string;
  displayName: string;
  accessCount: number;
  firstLogin: string;
  lastLogin: string;
  userAgent?: string;
  authMethod?: string;
}

export interface SSOSheetConfig {
  spreadsheetId: string | null;
  spreadsheetUrl: string | null;
}
