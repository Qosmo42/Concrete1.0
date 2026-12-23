import { describe, expect, it } from "vitest";
import {
  buildProductExportTables,
  createProductExportWorkbook,
  downloadProductExportJson,
} from "../mansa/utils/productExport";

const products = [
  {
    id: "p1",
    name: "Produit principal",
    priceAmount: 17545,
    currency: "XOF",
    pricingType: "paid",
    billingCycle: "monthly",
    visibility: "Visible",
    includedApps: ["Cours"],
    productUrl: "https://example.test/p1",
    affiliateRate: 10,
    activeUsers: 2,
    conversionRate: "5%",
    totalRevenue: "35 090 XOF",
    digitalFiles: [
      { id: "f1", name: "Support.pdf", size: 2048, type: "application/pdf", storagePath: "private/secret" },
      { id: "f2", name: "Video...mp4", productId: "p2", downloadUrl: "https://secret.test" },
    ],
    courses: [
      {
        title: "Cours public",
        chapters: [
          { title: "  Titre  ", content: "Texte", videoUrl: "https://media.test/v.mp4", videoProductId: "p2" },
          { title: "", content: "" },
        ],
      },
    ],
  },
  {
    id: "p2",
    name: "Autre produit",
    priceAmount: 0,
    currency: "XOF",
    pricingType: "free",
  },
];

describe("product export", () => {
  it("builds the four requested tabular sheets and readable prices", () => {
    const tables = buildProductExportTables(products, "XOF");
    expect(tables.products.headers).toEqual([
      "Nom", "Prix", "Visibilité", "Apps incluses", "Lien", "Affiliation %", "Membres actifs", "Conversion", "Revenu",
    ]);
    expect(tables.files.headers).toEqual(["Produit", "Nom du fichier", "Taille", "Type"]);
    expect(tables.chapters.headers).toEqual([
      "Produit", "Cours", "N° du chapitre", "Titre", "Texte", "Vidéo (Oui/Non)",
    ]);
    expect(tables.anomalies.headers).toEqual(["Produit", "Où", "Problème", "Correction"]);
    expect(tables.products.rows[0][1]).toBe("17 545 XOF / mois");
    expect(tables.products.rows[1][1]).toBe("Gratuit");
    expect(tables.chapters.rows[0][1]).toBe("Cours public");
  });

  it("excludes foreign files and videos and reports anomalous data without identifiers", () => {
    const tables = buildProductExportTables(products, "XOF");
    expect(tables.files.rows).toEqual([["Produit principal", "Support.pdf", "2 Ko", "application/pdf"]]);
    expect(tables.chapters.rows).toHaveLength(2);
    expect(tables.chapters.rows[0][5]).toBe("Non");
    expect(tables.anomalies.rows.map((row) => row[2])).toEqual(
      expect.arrayContaining([
        "Le fichier est associé à Autre produit.",
        "Le nom du fichier semble tronqué.",
        "La vidéo est associée à Autre produit.",
        "Le titre contient des espaces en trop.",
        "Le chapitre est vide.",
        "Le chapitre n’a pas de titre.",
      ]),
    );
    const output = JSON.stringify(tables);
    expect(output).not.toMatch(/storagePath|storageKey|downloadUrl|courseId|private\/secret|secret\.test/i);
  });

  it("creates exactly four frozen worksheets with bold headers and wrapped cells", () => {
    const workbook = createProductExportWorkbook(buildProductExportTables(products, "XOF"));
    expect(workbook.worksheets.map((sheet) => sheet.name)).toEqual([
      "Produits", "Fichiers", "Chapitres", "Anomalies",
    ]);
    for (const sheet of workbook.worksheets) {
      expect(sheet.views[0]).toMatchObject({ state: "frozen", ySplit: 1, topLeftCell: "A2" });
      expect(sheet.getRow(1).font.bold).toBe(true);
      expect(sheet.getCell("A1").alignment.wrapText).toBe(true);
      expect(sheet.getColumn(1).width).toBeGreaterThan(0);
    }
  });

  it("serializes JSON as safe tables and never as raw storage records", () => {
    const originalBlob = globalThis.Blob;
    const originalCreate = URL.createObjectURL;
    const originalRevoke = URL.revokeObjectURL;
    const originalClick = HTMLAnchorElement.prototype.click;
    let downloaded = "";
    class TestBlob {
      parts: BlobPart[];
      type: string;
      constructor(parts: BlobPart[], options?: BlobPropertyBag) {
        this.parts = parts;
        this.type = options?.type || "";
      }
      text() {
        return this.parts.join("");
      }
    }
    globalThis.Blob = TestBlob as unknown as typeof Blob;
    URL.createObjectURL = ((blob: Blob) => {
      downloaded = (blob as unknown as TestBlob).text();
      return "blob:test";
    }) as typeof URL.createObjectURL;
    URL.revokeObjectURL = (() => undefined) as typeof URL.revokeObjectURL;
    HTMLAnchorElement.prototype.click = () => undefined;
    try {
      downloadProductExportJson(buildProductExportTables(products, "XOF"));
    } finally {
      globalThis.Blob = originalBlob;
      URL.createObjectURL = originalCreate;
      URL.revokeObjectURL = originalRevoke;
      HTMLAnchorElement.prototype.click = originalClick;
    }
    expect(downloaded).toContain('"Produits"');
    expect(downloaded).not.toMatch(/storagePath|storageKey|downloadUrl|courseId|private\/secret/i);
  });
});
