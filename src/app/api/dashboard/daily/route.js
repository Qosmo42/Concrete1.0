import { BUSINESS_TIME_ZONE } from "@/config/business-time";
import {
  getBusinessDateKey,
  getBusinessDayRange,
  getBusinessDayRangeForKey,
  getRecentBusinessDateKeys,
} from "@/lib/business-time";
import { roundAverageMinorUnits } from "@/lib/daily-sales";
import { json } from "@/server/api-response";
import { SalesApiError, salesErrorResponse } from "@/server/sales-api-response";
import { prisma } from "@/server/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function safeTotal(value, name) {
  const normalized = value ?? 0;
  if (!Number.isSafeInteger(normalized) || normalized < 0) {
    throw new SalesApiError("daily_report_out_of_range", 500, { field: name });
  }
  return normalized;
}

export async function GET() {
  const now = new Date();
  const today = getBusinessDayRange(now, BUSINESS_TIME_ZONE);
  const dateKeys = getRecentBusinessDateKeys(now, BUSINESS_TIME_ZONE, 7);
  const weekStart = getBusinessDayRangeForKey(dateKeys[0], BUSINESS_TIME_ZONE).start;

  try {
    const [dailyTotals, paymentRows, topRows, weekSales, recentRows, unitTotals] = await Promise.all([
      prisma.sale.aggregate({
        where: { createdAt: { gte: today.start, lt: today.end } },
        _count: { _all: true },
        _sum: { totalMinor: true, discountMinor: true },
      }),
      prisma.sale.groupBy({
        by: ["paymentMethod"],
        where: { createdAt: { gte: today.start, lt: today.end } },
        _count: { _all: true },
        _sum: { totalMinor: true },
      }),
      prisma.saleItem.groupBy({
        by: ["productId"],
        where: { sale: { is: { createdAt: { gte: today.start, lt: today.end } } } },
        _sum: { quantity: true, lineTotalMinor: true },
        orderBy: { _sum: { quantity: "desc" } },
        take: 5,
      }),
      prisma.sale.findMany({
        where: { createdAt: { gte: weekStart, lt: today.end } },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        select: { createdAt: true, totalMinor: true },
      }),
      prisma.sale.findMany({
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 8,
        select: {
          id: true,
          invoiceNumber: true,
          createdAt: true,
          totalMinor: true,
          paymentMethod: true,
          items: { select: { quantity: true } },
        },
      }),
      prisma.saleItem.aggregate({
        where: { sale: { is: { createdAt: { gte: today.start, lt: today.end } } } },
        _sum: { quantity: true },
      }),
    ]);

    const salesCount = safeTotal(dailyTotals._count._all, "salesCount");
    const revenueMinor = safeTotal(dailyTotals._sum.totalMinor, "revenueMinor");
    const discountsMinor = safeTotal(dailyTotals._sum.discountMinor, "discountsMinor");
    const itemsSold = safeTotal(unitTotals._sum.quantity, "itemsSold");
    const weeklyMap = new Map(dateKeys.map((dateKey) => [dateKey, 0]));
    for (const sale of weekSales) {
      const dateKey = getBusinessDateKey(sale.createdAt, BUSINESS_TIME_ZONE);
      weeklyMap.set(dateKey, safeTotal((weeklyMap.get(dateKey) ?? 0) + sale.totalMinor, "weeklyRevenue"));
    }

    const productIds = topRows.map(({ productId }) => productId);
    const topProducts = productIds.length
      ? await prisma.product.findMany({
          where: { id: { in: productIds } },
          select: { id: true, name: true, nameAr: true, sku: true },
        })
      : [];
    const productById = new Map(topProducts.map((product) => [product.id, product]));
    const paymentByMethod = new Map(paymentRows.map((row) => [row.paymentMethod, row]));

    return json({
      dateKey: today.dateKey,
      timeZone: BUSINESS_TIME_ZONE,
      stats: {
        revenueMinor,
        salesCount,
        itemsSold,
        discountsMinor,
        averageTransactionMinor: roundAverageMinorUnits(revenueMinor, salesCount),
      },
      paymentMethods: ["CASH", "CARD", "OTHER"].map((method) => {
        const row = paymentByMethod.get(method);
        return {
          method,
          salesCount: safeTotal(row?._count._all, `${method}SalesCount`),
          totalMinor: safeTotal(row?._sum.totalMinor, `${method}Total`),
        };
      }),
      topProducts: topRows.flatMap((row) => {
        const product = productById.get(row.productId);
        return product ? [{
          productId: product.id,
          name: product.name,
          nameAr: product.nameAr,
          sku: product.sku,
          quantity: safeTotal(row._sum.quantity, "topProductQuantity"),
          totalMinor: safeTotal(row._sum.lineTotalMinor, "topProductTotal"),
        }] : [];
      }),
      recentSales: recentRows.map((sale) => ({
        id: sale.id,
        invoiceNumber: sale.invoiceNumber,
        createdAt: sale.createdAt,
        totalMinor: sale.totalMinor,
        paymentMethod: sale.paymentMethod,
        itemCount: sale.items.reduce((total, item) => total + item.quantity, 0),
      })),
      salesByDay: dateKeys.map((dateKey) => ({
        dateKey,
        totalMinor: weeklyMap.get(dateKey) ?? 0,
      })),
    });
  } catch (error) {
    return salesErrorResponse(error, "daily sales dashboard");
  }
}
