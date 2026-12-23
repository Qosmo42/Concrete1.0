import ExcelJS from "exceljs";
import { convertBetweenCurrencies, SUPPORTED_CURRENCIES, type CurrencyCode } from "./currency";

export interface ExportSheet {
  name: "Produits" | "Fichiers" | "Chapitres" | "Anomalies";
  headers: string[];
  rows: string[][];
}

export interface ProductExportTables {
  products: ExportSheet;
  files: ExportSheet;
  chapters: ExportSheet;
  anomalies: ExportSheet;
}

type ExportRecord = Record<string, unknown>;

const PRODUCT_HEADERS = [
  "Nom",
  "Prix",
  "Visibilité",
  "Apps incluses",
  "Lien",
  "Affiliation %",
  "Membres actifs",
  "Conversion",
  "Revenu",
];
const FILE_HEADERS = ["Produit", "Nom du fichier", "Taille", "Type"];
const CHAPTER_HEADERS = ["Produit", "Cours", "N° du chapitre", "Titre", "Texte", "Vidéo (Oui/Non)"];
const ANOMALY_HEADERS = ["Produit", "Où", "Problème", "Correction"];

const toRecord = (value: unknown): ExportRecord =>
  value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as ExportRecord)
    : {};

const toArray = (value: unknown): ExportRecord[] =>
  Array.isArray(value) ? value.map(toRecord) : [];

const firstText = (record: ExportRecord, keys: string[]): string => {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "string" && value.length > 0) return value;
    if (typeof value === "number" && Number.isFinite(value)) return String(value);
  }
  return "";
};

const cleanNumber = (value: unknown, fallback = 0): number => {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const normalizeSpaces = (value: string): string => value.replace(/[\u00a0\u202f]/g, " ");

const formatNumber = (value: number, currency: string): string => {
  const decimals = SUPPORTED_CURRENCIES[currency as CurrencyCode]?.decimals ?? 2;
  return normalizeSpaces(
    new Intl.NumberFormat("fr-FR", {
      minimumFractionDigits: 0,
      maximumFractionDigits: decimals,
    }).format(value),
  );
};

const formatPrice = (product: ExportRecord): string => {
  const amount = cleanNumber(product.priceAmount ?? product.pricingAmount, 0);
  const pricingType = String(product.pricingType ?? "").toLowerCase();
  if (amount === 0 || pricingType === "free") return "Gratuit";

  const currency = String(product.currency || "XOF").toUpperCase();
  const rawCycle = String(product.billingCycle ?? product.pricingModel ?? "").toLowerCase();
  const cycle = rawCycle === "annual" ? "yearly" : rawCycle;
  const suffix = cycle === "monthly" || cycle === "subscription" ? " / mois" : cycle === "yearly" ? " / an" : "";
  return `${formatNumber(amount, currency)} ${currency}${suffix}`;
};

const formatFileSize = (value: unknown): string => {
  if (typeof value === "string" && value.trim()) return value.trim();
  const bytes = cleanNumber(value, -1);
  if (bytes < 0) return "";
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 ** 2) return `${Math.round((bytes / 1024) * 10) / 10} Ko`;
  if (bytes < 1024 ** 3) return `${Math.round((bytes / 1024 ** 2) * 10) / 10} Mo`;
  return `${Math.round((bytes / 1024 ** 3) * 10) / 10} Go`;
};

const ownerIdKeys = [
  "productId",
  "product_id",
  "offerId",
  "offer_id",
  "ownerProductId",
  "owner_product_id",
];

const ownerMismatch = (record: ExportRecord, productId: string): string | null => {
  for (const key of ownerIdKeys) {
    const ownerId = record[key];
    if (typeof ownerId === "string" && ownerId.trim() && ownerId.trim() !== productId) {
      return ownerId.trim();
    }
  }

  return null;
};

const videoOwnerMismatch = (chapter: ExportRecord, productId: string): string | null => {
  const video = toRecord(chapter.video);
  const keys = [
    "videoProductId",
    "video_product_id",
    "videoOfferId",
    "video_offer_id",
    "productId",
    "product_id",
    "offerId",
    "offer_id",
  ];
  for (const record of [chapter, video]) {
    for (const key of keys) {
      const value = record[key];
      if (typeof value === "string" && value.trim() && value.trim() !== productId) {
        return value.trim();
      }
    }
  }
  return null;
};

const findForeignProductInLocator = (
  locator: string,
  currentProductId: string,
  products: ExportRecord[],
): ExportRecord | undefined => {
  for (const candidate of products) {
    const candidateId = firstText(candidate, ["id"]);
    if (!candidateId || candidateId === currentProductId) continue;
    const escapedId = candidateId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (new RegExp(`(^|[/?#=&])${escapedId}($|[/?#&])`).test(locator)) return candidate;
  }
  return undefined;
};

const collectFiles = (product: ExportRecord): ExportRecord[] => {
  const directFiles = ["digitalFiles", "files", "ebooks"].flatMap((key) => toArray(product[key]));
  const uniqueFiles = new Map<string, ExportRecord>();
  for (const file of directFiles) {
    const name = firstText(file, ["name", "fileName", "filename", "title", "originalName"]);
    const id = firstText(file, ["id"]);
    const size = firstText(file, ["size", "fileSize", "file_size"]);
    const key = id || `${name}|${size}`;
    if (key && !uniqueFiles.has(key)) uniqueFiles.set(key, file);
  }
  return [...uniqueFiles.values()];
};

interface ChapterEntry {
  chapter: ExportRecord;
  courseName: string;
  parentOwnerId: string;
}

const collectChapters = (product: ExportRecord, productName: string): ChapterEntry[] => {
  const directModules = ["courseModules", "chapters", "modules"].flatMap((key) =>
    toArray(product[key]),
  );
  if (directModules.length > 0) {
    return directModules.map((chapter) => ({
      chapter,
      courseName:
        firstText(chapter, ["courseName", "courseTitle"]) ||
        firstText(product, ["courseName", "courseTitle"]) ||
        `Formation ${productName}`,
      parentOwnerId: "",
    }));
  }

  return toArray(product.courses).flatMap((course) => {
    const courseName = firstText(course, ["title", "name"]) || `Formation ${productName}`;
    const parentOwnerId = ownerMismatch(course, firstText(product, ["id"])) || "";
    const chapters = ["chapters", "courseModules", "modules"].flatMap((key) =>
      toArray(course[key]),
    );
    return chapters.map((chapter) => ({ chapter, courseName, parentOwnerId }));
  });
};

const isTruncatedFileName = (name: string, file: ExportRecord): boolean =>
  file.isTruncated === true ||
  file.truncated === true ||
  /…|\.{3}/.test(name.trim());

const makeSheet = (
  name: ExportSheet["name"],
  headers: string[],
  rows: string[][],
): ExportSheet => ({ name, headers, rows });

export function buildProductExportTables(
  rawProducts: readonly unknown[],
  displayCurrency: string,
): ProductExportTables {
  const products = rawProducts.map(toRecord);
  const productRows: string[][] = [];
  const fileRows: string[][] = [];
  const chapterRows: string[][] = [];
  const anomalyRows: string[][] = [];

  for (const product of products) {
    const productId = firstText(product, ["id"]);
    const productName = firstText(product, ["name"]) || "Produit sans nom";
    const apps = Array.isArray(product.includedApps)
      ? product.includedApps
      : Array.isArray(product.apps)
        ? product.apps
        : [];
    const appsText = apps.map((app) => String(app).trim()).filter(Boolean).join(", ");
    const visibility =
      firstText(product, ["visibility"]) ||
      (firstText(product, ["status"]).toLowerCase() === "active" ? "Visible" : "Caché");
    const baseCurrency = String(product.currency || "XOF").toUpperCase();
    const priceAmount = cleanNumber(product.priceAmount ?? product.pricingAmount, 0);
    const activeMembers = cleanNumber(product.activeUsers ?? product.membersCount, 0);
    const revenueAmount = convertBetweenCurrencies(
      priceAmount * activeMembers,
      (baseCurrency in SUPPORTED_CURRENCIES ? baseCurrency : "XOF") as CurrencyCode,
      (displayCurrency in SUPPORTED_CURRENCIES ? displayCurrency : baseCurrency) as CurrencyCode,
    );
    const revenueCurrency =
      displayCurrency in SUPPORTED_CURRENCIES ? displayCurrency : baseCurrency;
    const conversion = firstText(product, ["conversionRate"]);
    const affiliateRate = cleanNumber(
      product.affiliateRate ?? product.affiliateCommissionRate,
      0,
    );
    const rawLink = firstText(product, ["productUrl", "storeUrl", "url", "link"]);
    const link = rawLink
      ? /^https?:\/\//i.test(rawLink)
        ? rawLink
        : `https://${rawLink}`
      : "";
    const recordedRevenue = firstText(product, ["totalRevenue", "revenue"]);
    const revenue = recordedRevenue || `${formatNumber(revenueAmount, revenueCurrency)} ${revenueCurrency}`;

    productRows.push([
      productName,
      formatPrice(product),
      visibility,
      appsText,
      link,
      `${formatNumber(affiliateRate, "XOF")}%`,
      String(activeMembers),
      conversion,
      revenue,
    ]);

    for (const file of collectFiles(product)) {
      const fileName = firstText(file, ["name", "fileName", "filename", "title", "originalName"]);
      const foreignOwnerId = ownerMismatch(file, productId);
      const foreignOwner = foreignOwnerId
        ? products.find((candidate) => firstText(candidate, ["id"]) === foreignOwnerId)
        : undefined;
      const ownerName = foreignOwner ? firstText(foreignOwner, ["name"]) : "un autre produit";
      if (isTruncatedFileName(fileName, file)) {
        anomalyRows.push([
          productName,
          fileName ? `Fichier « ${fileName} »` : "Fichier",
          "Le nom du fichier semble tronqué.",
          "Renommer le fichier avec son nom complet.",
        ]);
      }
      if (foreignOwnerId) {
        anomalyRows.push([
          productName,
          fileName ? `Fichier « ${fileName} »` : "Fichier",
          `Le fichier est associé à ${ownerName}.`,
          "Lier le fichier au bon produit.",
        ]);
        continue;
      }

      const size = file.size ?? file.fileSize ?? file.file_size;
      const type = firstText(file, ["type", "mimeType", "mime_type", "fileType"]) ||
        (fileName.includes(".") ? fileName.split(".").pop()?.toUpperCase() || "" : "");
      fileRows.push([productName, fileName, formatFileSize(size), type]);
    }

    const chapters = collectChapters(product, productName);
    chapters.forEach(({ chapter, courseName, parentOwnerId }, index) => {
      const chapterNumber = index + 1;
      const chapterTitle = firstText(chapter, ["title"]);
      const chapterText = firstText(chapter, ["content", "text", "body", "description"]);
      const chapterOwnerId = parentOwnerId || ownerMismatch(chapter, productId);
      const foreignChapterOwner = chapterOwnerId
        ? products.find((candidate) => firstText(candidate, ["id"]) === chapterOwnerId)
        : undefined;
      if (chapterOwnerId) {
        anomalyRows.push([
          productName,
          `Chapitre n°${chapterNumber}`,
          `Le chapitre est associé à ${foreignChapterOwner ? firstText(foreignChapterOwner, ["name"]) : "un autre produit"}.`,
          "Lier le chapitre au bon produit.",
        ]);
        return;
      }

      const video = toRecord(chapter.video);
      const videoReference =
        firstText(chapter, ["videoUrl", "video_url", "videoPath", "videoStorageKey", "videoStoragePath"]) ||
        firstText(video, ["url", "videoUrl", "downloadUrl", "storagePath", "storageKey"]);
      const foreignVideoOwnerId = videoOwnerMismatch(chapter, productId);
      const foreignVideoOwner = foreignVideoOwnerId
        ? products.find((candidate) => firstText(candidate, ["id"]) === foreignVideoOwnerId)
        : undefined;
      const foreignVideoByUrl = !foreignVideoOwnerId && videoReference
        ? findForeignProductInLocator(videoReference, productId, products)
        : undefined;
      const foreignVideo = Boolean(foreignVideoOwnerId || foreignVideoByUrl);
      if (foreignVideo) {
        const foreignProductName = foreignVideoOwner
          ? firstText(foreignVideoOwner, ["name"])
          : foreignVideoByUrl
            ? firstText(foreignVideoByUrl, ["name"])
            : "un autre produit";
        anomalyRows.push([
          productName,
          `Vidéo du chapitre n°${chapterNumber}`,
          `La vidéo est associée à ${foreignProductName}.`,
          "Associer la vidéo au bon produit.",
        ]);
      }

      if (!chapterTitle.trim()) {
        anomalyRows.push([
          productName,
          `Chapitre n°${chapterNumber}`,
          "Le chapitre n’a pas de titre.",
          "Ajouter un titre au chapitre.",
        ]);
      } else if (chapterTitle !== chapterTitle.trim()) {
        anomalyRows.push([
          productName,
          `Chapitre n°${chapterNumber}`,
          "Le titre contient des espaces en trop.",
          "Retirer les espaces au début ou à la fin du titre.",
        ]);
      }

      const hasVideo = Boolean(videoReference) && !foreignVideo;
      if (!chapterText.trim() && !hasVideo) {
        anomalyRows.push([
          productName,
          `Chapitre n°${chapterNumber}`,
          "Le chapitre est vide.",
          "Ajouter du texte ou une vidéo au chapitre.",
        ]);
      }

      chapterRows.push([
        productName,
        courseName,
        String(chapterNumber),
        chapterTitle,
        chapterText,
        hasVideo ? "Oui" : "Non",
      ]);
    });
  }

  return {
    products: makeSheet("Produits", PRODUCT_HEADERS, productRows),
    files: makeSheet("Fichiers", FILE_HEADERS, fileRows),
    chapters: makeSheet("Chapitres", CHAPTER_HEADERS, chapterRows),
    anomalies: makeSheet("Anomalies", ANOMALY_HEADERS, anomalyRows),
  };
}

const toTabularObject = (sheet: ExportSheet): Record<string, string>[] =>
  sheet.rows.map((row) =>
    Object.fromEntries(
      sheet.headers.map((header, index) => [header, row[index] ?? ""]).filter(([key]) =>
        !/storagepath|storagekey|downloadurl|courseid|(^|[._])(?:name|title)$/i.test(String(key)),
      ),
    ),
  );

export function downloadProductExportJson(tables: ProductExportTables): void {
  const safeData = {
    Produits: toTabularObject(tables.products),
    Fichiers: toTabularObject(tables.files),
    Chapitres: toTabularObject(tables.chapters),
    Anomalies: toTabularObject(tables.anomalies),
  };
  const blob = new Blob([JSON.stringify(safeData, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "mansa-produits.json";
  anchor.click();
  URL.revokeObjectURL(url);
}

const estimateColumnWidth = (sheet: ExportSheet, columnIndex: number): number => {
  const headerLength = sheet.headers[columnIndex]?.length ?? 0;
  const longestValue = sheet.rows.reduce(
    (longest, row) => Math.max(longest, (row[columnIndex] ?? "").split("\n")[0].length),
    0,
  );
  return Math.min(60, Math.max(14, headerLength + 3, longestValue + 2));
};

export function createProductExportWorkbook(tables: ProductExportTables): ExcelJS.Workbook {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "AFHub";
  workbook.created = new Date();

  for (const sheet of [tables.products, tables.files, tables.chapters, tables.anomalies]) {
    const worksheet = workbook.addWorksheet(sheet.name);
    worksheet.columns = sheet.headers.map((header, index) => ({
      header,
      key: `column-${index}`,
      width: estimateColumnWidth(sheet, index),
    }));
    worksheet.addRows(sheet.rows);
    worksheet.views = [{ state: "frozen", ySplit: 1, topLeftCell: "A2" }];
    worksheet.autoFilter = {
      from: { row: 1, column: 1 },
      to: { row: 1, column: sheet.headers.length },
    };
    const header = worksheet.getRow(1);
    header.font = { bold: true };
    header.alignment = { vertical: "middle", wrapText: true };
    header.height = 24;
    worksheet.eachRow((row) => {
      row.eachCell((cell) => {
        cell.alignment = { ...cell.alignment, vertical: "top", wrapText: true };
      });
    });
  }

  return workbook;
}

export async function downloadProductExportExcel(tables: ProductExportTables): Promise<void> {
  const workbook = createProductExportWorkbook(tables);
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([new Uint8Array(buffer)], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "mansa-produits.xlsx";
  anchor.click();
  URL.revokeObjectURL(url);
}
