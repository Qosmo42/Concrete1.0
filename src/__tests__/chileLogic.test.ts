import { describe, it, expect } from "vitest";
import {
  COLS_LIQUIDACIONES,
  COLS_ITEMS,
  escanearCabeceraLibro,
  executeMathematicalClosureAndAudit,
  extraerMesNombreRegex,
  limpiarNombreConcepto,
  limpiarRut,
  parseEstructuraItems,
  runPreClassification,
  validarRutChileno,
  buildMasterColumnsAndSamples,
  buildFinalMappings,
} from "../chileLogic";
import { ChileErpFile, EstructuraItemsSets } from "../types";

describe("Chile Historical Load Business Logic Parity (v8.0)", () => {
  it("validates and cleans Chilean RUTs with Modulo 11 accurately", () => {
    expect(limpiarRut("76.123.456-7")).toBe("76123456-7");
    expect(limpiarRut("12.345.678k")).toBe("12345678-K");
    expect(validarRutChileno("12.345.678-5")).toBe(true);
    expect(validarRutChileno("12345678-9")).toBe(false);
    expect(validarRutChileno("11.111.111-1")).toBe(true);
  });

  it("cleans LRE numeric prefixes in parentheses and applies Python title case", () => {
    expect(limpiarNombreConcepto("(2101) bono producción")).toBe(
      "Bono Producción"
    );
    expect(limpiarNombreConcepto("(2302) ASIGNACIÓN MOVILIZACIÓN")).toBe(
      "Asignación Movilización"
    );
    expect(limpiarNombreConcepto("Aguinaldo Fiestas Patrias")).toBe(
      "Aguinaldo Fiestas Patrias"
    );
  });

  it("detects months across all 3 regex layers", () => {
    expect(extraerMesNombreRegex("Libro_Remuneraciones_Enero_2025.xlsx")).toBe(
      "Enero 2025"
    );
    expect(extraerMesNombreRegex("LRE_2025-11_Empresa.csv")).toBe(
      "Noviembre 2025"
    );
    expect(extraerMesNombreRegex("Nomina_08_2024.xlsx")).toBe("Agosto 2024");
    expect(extraerMesNombreRegex("LRE_202601.xlsx")).toBe("Enero 2026");
  });

  it("scans normal and inverted LRE headers and renames duplicate columns", () => {
    // Inverted LRE where the header row with "RUT" and "Sueldo Base" is at the bottom
    const invertedMatrix = [
      ["12345678-5", 1000000, 50000, 50000],
      ["11111111-1", 800000, 40000, 40000],
      ["RUT Trabajador", "Sueldo Base", "Bono", "Bono"],
    ];
    const res = escanearCabeceraLibro(invertedMatrix);
    expect(res.isInvertedLre).toBe(true);
    expect(res.headers).toEqual([
      "RUT Trabajador",
      "Sueldo Base",
      "Bono",
      "Bono (2)",
    ]);
    expect(res.rows.length).toBe(2);
    expect(res.rows[0]["Bono (2)"]).toBe(50000);
  });

  it("filters Estructura Items strictly by buk_permitidos", () => {
    const rawEstructura = [
      {
        "Código": "bono_produccion",
        "Tipo de Ítem": "Haber",
        Imponible: "Sí",
      },
      {
        "Código": "buk_viaticos",
        "Tipo de Ítem": "Haber",
        Imponible: "No",
      },
      {
        "Código": "buk_interno_bloqueado",
        "Tipo de Ítem": "Haber",
        Imponible: "Sí",
      },
      {
        "Código": "descuento_casino",
        "Tipo de Ítem": "Descuento",
        Imponible: "No",
      },
    ];
    const sets = parseEstructuraItems(rawEstructura, "Estructura_Items.xlsx");
    expect(sets.codigosImp).toContain("bono_produccion");
    expect(sets.codigosNoImp).toContain("buk_viaticos");
    expect(sets.codigosImp).not.toContain("buk_interno_bloqueado");
    expect(sets.codigosDesc).toContain("descuento_casino");
  });

  it("distinguishes Overtime Quantity (<=500h) vs Overtime Money (>$500) and LRE codes", () => {
    const erpFile: ChileErpFile = {
      id: "f1",
      fileName: "Libro_Enero_2025.xlsx",
      companyId: "c1",
      companyName: "Empresa Test",
      companyRut: "76123456-7",
      month: "Enero 2025",
      headers: [
        "(1101) Rut Trabajador",
        "Cantidad Horas Extras 50%",
        "Monto Horas Extras 50%",
      ],
      rows: [
        {
          "(1101) Rut Trabajador": "12345678-5",
          "Cantidad Horas Extras 50%": 12.5,
          "Monto Horas Extras 50%": 85000,
        },
      ],
      headerRowIndex: 0,
      isInvertedLre: false,
    };

    const estructura: EstructuraItemsSets = {
      codigosImp: ["sueldo_base", "horas_extras", "buk_gratificacion"],
      codigosNoImp: ["colacion", "movilizacion"],
      codigosDesc: ["credito_personal"],
      codigosFini: [],
      rawItemCount: 3,
    };

    const { uniqueColumns, columnMaxNumeric } = buildMasterColumnsAndSamples([
      erpFile,
    ]);
    const pre = runPreClassification(
      uniqueColumns,
      columnMaxNumeric,
      "3",
      estructura,
      []
    );

    expect(pre.preMap["(1101) Rut Trabajador"].cat).toBe("Auxiliar");
    expect(pre.preMap["(1101) Rut Trabajador"].sub).toBe(
      "Número de Documento*"
    );
    expect(pre.preMap["Cantidad Horas Extras 50%"].cat).toBe("Auxiliar");
    expect(pre.preMap["Cantidad Horas Extras 50%"].sub).toBe(
      "Sobretiempo horas extras*"
    );
    expect(pre.preMap["Monto Horas Extras 50%"].cat).toBe("Haber Imponible");
    expect(pre.preMap["Monto Horas Extras 50%"].sub).toBe("horas_extras");
  });

  it("executes mathematical closure and 4-front audit across all 5 Buk sheets", () => {
    const erpFile: ChileErpFile = {
      id: "f1",
      fileName: "Libro_Enero_2025.xlsx",
      companyId: "c1",
      companyName: "Empresa Test",
      companyRut: "11111111-1",
      month: "Enero 2025",
      headers: [
        "(1101) RUT",
        "(1115) Dias Trabajados",
        "(2101) Sueldo Base",
        "(5210) Total Haberes Imponibles",
        "(2302) Movilizacion",
        "(5230) Total Haberes No Imponibles",
        "(3141) Cotizacion AFP",
        "(5501) Sueldo Liquido",
      ],
      rows: [
        {
          "(1101) RUT": "12345678-5",
          "(1115) Dias Trabajados": 30,
          "(2101) Sueldo Base": 1000000,
          "(5210) Total Haberes Imponibles": 1000000,
          "(2302) Movilizacion": 50000,
          "(5230) Total Haberes No Imponibles": 50000,
          "(3141) Cotizacion AFP": 114400,
          "(5501) Sueldo Liquido": 935600,
        },
      ],
      headerRowIndex: 0,
      isInvertedLre: false,
    };

    const estructura: EstructuraItemsSets = {
      codigosImp: ["sueldo_base", "horas_extras", "buk_gratificacion"],
      codigosNoImp: ["colacion", "movilizacion", "asignacion_familiar"],
      codigosDesc: ["credito_personal"],
      codigosFini: [],
      rawItemCount: 3,
    };

    const {
      uniqueColumns,
      columnOrigins,
      columnSamples,
      columnMaxNumeric,
    } = buildMasterColumnsAndSamples([erpFile]);
    const pre = runPreClassification(
      uniqueColumns,
      columnMaxNumeric,
      "3",
      estructura,
      []
    );
    const { mappings } = buildFinalMappings(
      uniqueColumns,
      pre.preMap,
      [],
      "3",
      estructura,
      columnOrigins,
      columnSamples,
      []
    );

    const closure = executeMathematicalClosureAndAudit(
      [erpFile],
      mappings,
      "3",
      pre.auditBypassLogs,
      []
    );

    expect(closure.summary.totalMonths).toBe(1);
    expect(closure.summary.totalUniqueEmployees).toBe(1);
    expect(closure.summary.discrepanciesCount).toBe(0);
    expect(closure.summary.invalidRutsCount).toBe(0);

    const monthData = closure.monthlyWorkbooks[0];
    expect(monthData).toBeDefined();
    expect(monthData.monthName).toBe("Enero 2025");
    expect(Object.keys(monthData.liquidaciones[0])).toEqual(COLS_LIQUIDACIONES);
    expect(monthData.liquidaciones[0]["Sueldo Líquido*"]).toBe(935600);
    expect(monthData.liquidaciones[0]["Total Haberes Imponibles*"]).toBe(
      1000000
    );
    expect(monthData.liquidaciones[0]["Total Descuentos Legales*"]).toBe(
      114400
    );
    expect(monthData.haberesImponibles.length).toBe(1);
    expect(Object.keys(monthData.haberesImponibles[0])).toEqual(COLS_ITEMS);
    expect(monthData.haberesImponibles[0]["Codigo item"]).toBe("sueldo_base");
    expect(monthData.haberesImponibles[0]["Monto"]).toBe(1000000);
    expect(monthData.haberesNoImponibles.length).toBe(1);
    expect(monthData.haberesNoImponibles[0]["Codigo item"]).toBe(
      "movilizacion"
    );
    expect(monthData.haberesNoImponibles[0]["Monto"]).toBe(50000);
  });
});
