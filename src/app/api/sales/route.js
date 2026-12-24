import { BUSINESS_TIME_ZONE } from "@/config/business-time";
import { getBusinessDayRangeForKey } from "@/lib/business-time";
import { validateCheckoutInput } from "@/lib/sale-validation";
import { json, readJsonBody, validationError } from "@/server/api-response";
import { createCheckoutSale, hashCheckoutRequest, SALE_INCLUDE } from "@/server/sales-service";
import { salesErrorResponse } from "@/server/sales-api-response";
import { prisma } from "@/server/db";
import { serializeSale, serializeSaleSummary } from "@/server/sales-serialization";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const paymentMethods = ["CASH", "CARD", "OTHER"];
const allowedQueryKeys = new Set(["search", "startDate", "endDate", "paymentMethod", "page", "pageSize", "sort"]);

function parseBusinessDate(value, field) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value ?? "")) return { error: `${field}_invalid` };
  const dateKey = value.replaceAll("-", "");
  try {
    return { range: getBusinessDayRangeForKey(dateKey, BUSINESS_TIME_ZONE) };
  } catch {
    return { error: `${field}_invalid` };
  }
}

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  for (const key of searchParams.keys()) {
    if (!allowedQueryKeys.has(key)) return validationError({ [key]: "unknown_field" });
  }

  const search = (searchParams.get("search") ?? "").trim();
  const paymentMethod = searchParams.get("paymentMethod") ?? "";
  const sort = searchParams.get("sort") ?? "newest";
  const page = Number(searchParams.get("page") ?? 1);
  const pageSize = Number(searchParams.get("pageSize") ?? 20);
  const startDate = searchParams.get("startDate");
  const endDate = searchParams.get("endDate");
  const errors = {};

  if (search.length > 100) errors.search = "too_long";
  if (paymentMethod && !paymentMethods.includes(paymentMethod)) errors.paymentMethod = "invalid_payment_method";
  if (!["newest", "oldest"].includes(sort)) errors.sort = "invalid_sort";
  if (!Number.isSafeInteger(page) || page < 1 || page > 1_000_000) errors.page = "invalid_page";
  if (!Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > 100) errors.pageSize = "invalid_page_size";

  const start = startDate ? parseBusinessDate(startDate, "startDate") : null;
  const end = endDate ? parseBusinessDate(endDate, "endDate") : null;
  if (start?.error) errors.startDate = start.error;
  if (end?.error) errors.endDate = end.error;
  if (start?.range && end?.range && start.range.dateKey > end.range.dateKey) {
    errors.dateRange = "invalid_date_range";
  }
  if (Object.keys(errors).length) return validationError(errors);

  const where = {
    ...(search ? { invoiceNumber: { contains: search, mode: "insensitive" } } : {}),
    ...(paymentMethod ? { paymentMethod } : {}),
    ...((start || end) ? {
      createdAt: {
        ...(start ? { gte: start.range.start } : {}),
        ...(end ? { lt: end.range.end } : {}),
      },
    } : {}),
  };
  const direction = sort === "oldest" ? "asc" : "desc";

  try {
    const [rows, total] = await Promise.all([
      prisma.sale.findMany({
        where,
        orderBy: [{ createdAt: direction }, { id: direction }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: {
          id: true,
          invoiceNumber: true,
          createdAt: true,
          subtotalMinor: true,
          discountMinor: true,
          totalMinor: true,
          paymentMethod: true,
          items: { select: { quantity: true } },
        },
      }),
      prisma.sale.count({ where }),
    ]);

    return json({
      sales: rows.map(serializeSaleSummary),
      total,
      page,
      pageSize,
      totalPages: Math.ceil(total / pageSize),
      timeZone: BUSINESS_TIME_ZONE,
    });
  } catch (error) {
    return salesErrorResponse(error, "sales history");
  }
}

export async function POST(request) {
  const { body, error } = await readJsonBody(request);
  if (error) return json({ error }, 400);

  const validation = validateCheckoutInput(body);
  if (Object.keys(validation.errors).length) return validationError(validation.errors);

  try {
    const requestHash = hashCheckoutRequest(validation.data);
    const result = await createCheckoutSale(validation.data, requestHash);
    return json(
      { sale: serializeSale(result.sale), replayed: result.replayed },
      result.replayed ? 200 : 201,
    );
  } catch (saleError) {
    return salesErrorResponse(saleError, "checkout");
  }
}
