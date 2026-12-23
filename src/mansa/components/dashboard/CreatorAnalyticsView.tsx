import React, { useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowDownUp,
  BarChart3,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Filter,
  Layers3,
  MapPin,
  Package,
  RotateCcw,
  ShoppingCart,
  SlidersHorizontal,
  Sparkles,
  TrendingUp,
  X,
} from "lucide-react";
import type { FirestoreTransaction } from "../../services/dbService";
import type { CurrencyCode } from "../../utils/currency";
import { convertBetweenCurrencies, formatCurrency } from "../../utils/currency";

export type AnalyticsSimulation = "real" | "loading" | "error" | "mockup";
type Period = "7j" | "30j" | "90j" | "12m" | "all" | "custom";
type OfferType = "all" | "course" | "ebook" | "membership" | "community";
type SortKey = "date" | "product" | "category" | "amount" | "status";
type ChartMetric = "revenue" | "orders";

type AnalyticsProduct = {
  id: string;
  name: string;
  productType?: string;
  priceAmount?: number;
  currency?: string;
};

interface CreatorAnalyticsViewProps {
  lang: "fr" | "en";
  currentCurrency: CurrencyCode;
  transactions: FirestoreTransaction[];
  products: AnalyticsProduct[];
}

type ConfirmedSale = FirestoreTransaction & {
  amountUSD: number;
  category: string;
  productLabel: string;
  countryLabel: string;
};

type ChartPoint = {
  label: string;
  fullLabel: string;
  value: number;
  orders: number;
};

const periodOptions: Array<{ value: Period; label: string }> = [
  { value: "7j", label: "7j" },
  { value: "30j", label: "30j" },
  { value: "90j", label: "90j" },
  { value: "12m", label: "12m" },
  { value: "all", label: "Tout" },
  { value: "custom", label: "Plage personnalisée" },
];

const offerTypeOptions: Array<{ value: OfferType; label: string }> = [
  { value: "all", label: "Tous les types" },
  { value: "course", label: "Formations" },
  { value: "ebook", label: "Ebooks" },
  { value: "membership", label: "Abonnements" },
  { value: "community", label: "Communautés" },
];

const mockChartPoints: ChartPoint[] = [
  { label: "01", fullLabel: "1 juin", value: 240, orders: 3 },
  { label: "05", fullLabel: "5 juin", value: 520, orders: 5 },
  { label: "09", fullLabel: "9 juin", value: 390, orders: 4 },
  { label: "13", fullLabel: "13 juin", value: 760, orders: 8 },
  { label: "17", fullLabel: "17 juin", value: 610, orders: 6 },
  { label: "21", fullLabel: "21 juin", value: 960, orders: 10 },
  { label: "25", fullLabel: "25 juin", value: 820, orders: 8 },
  { label: "30", fullLabel: "30 juin", value: 1_120, orders: 12 },
];

const categoryLabels: Record<string, string> = {
  course: "Formation",
  ebook: "Ebook",
  membership: "Abonnement",
  community: "Communauté",
  digital: "Produit numérique",
};

const normalize = (value?: string | null) => (value || "").trim().toLowerCase();

const getCategory = (transaction: FirestoreTransaction, product?: AnalyticsProduct): string => {
  const explicit = normalize(product?.productType);
  if (explicit && categoryLabels[explicit]) return categoryLabels[explicit];
  const source = normalize(`${transaction.productName} ${transaction.type || ""}`);
  if (source.includes("formation") || source.includes("cours") || source.includes("academy")) {
    return "Formation";
  }
  if (source.includes("ebook") || source.includes("guide") || source.includes("pdf")) {
    return "Ebook";
  }
  if (
    source.includes("abonnement") ||
    source.includes("membership") ||
    source.includes("mensuel")
  ) {
    return "Abonnement";
  }
  if (source.includes("communauté") || source.includes("community") || source.includes("vip")) {
    return "Communauté";
  }
  return "Produit numérique";
};

const getCountry = (transaction: FirestoreTransaction) => {
  const raw = transaction.buyerLocation?.trim();
  if (!raw) return "Non renseigné";
  const parts = raw.split(",");
  return parts.at(-1)?.trim() || "Non renseigné";
};

const amountToUSD = (transaction: FirestoreTransaction) => {
  const amount = Number(transaction.amountNumber || 0);
  if (!Number.isFinite(amount)) return 0;
  return convertBetweenCurrencies(amount, (transaction.currency || "USD") as CurrencyCode, "USD");
};

const formatDate = (value: string, withYear = false) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Date inconnue";
  return new Intl.DateTimeFormat("fr-FR", {
    day: "2-digit",
    month: "short",
    ...(withYear ? { year: "numeric" } : {}),
  }).format(date);
};

const formatFullDate = (value: string) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Date inconnue";
  return new Intl.DateTimeFormat("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(date);
};

const toDateInputValue = (date: Date) => date.toISOString().slice(0, 10);

const getPeriodStart = (period: Period, customStart: string) => {
  if (period === "all") return null;
  if (period === "custom") return customStart ? new Date(`${customStart}T00:00:00`) : null;
  const days = period === "7j" ? 7 : period === "30j" ? 30 : period === "90j" ? 90 : 365;
  const date = new Date();
  date.setDate(date.getDate() - days + 1);
  date.setHours(0, 0, 0, 0);
  return date;
};

const SkeletonBlock = ({ className = "" }: { className?: string }) => (
  <div className={`animate-pulse rounded-lg bg-white/[0.07] ${className}`} />
);

const EmptyBlock = ({ title, description }: { title: string; description: string }) => (
  <div className="flex min-h-[190px] flex-col items-center justify-center rounded-xl border border-dashed border-white/10 px-6 text-center">
    <div className="mb-3 flex size-10 items-center justify-center rounded-xl border border-white/10 bg-white/[0.03] text-zinc-500">
      <BarChart3 className="size-5" />
    </div>
    <p className="text-sm font-semibold text-zinc-200">{title}</p>
    <p className="mt-1 max-w-sm text-xs leading-relaxed text-zinc-500">{description}</p>
  </div>
);

const SectionHeader = ({
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  action?: React.ReactNode;
}) => (
  <div className="flex flex-wrap items-start justify-between gap-3">
    <div>
      {eyebrow && (
        <p className="mb-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-[#00C805]">
          {eyebrow}
        </p>
      )}
      <h2 className="text-base font-bold text-white sm:text-lg">{title}</h2>
      {description && (
        <p className="mt-1 max-w-2xl text-xs leading-relaxed text-zinc-500">{description}</p>
      )}
    </div>
    {action}
  </div>
);

const InfoLabel = ({ label, description }: { label: string; description: string }) => (
  <span className="inline-flex items-center gap-1">
    {label}
    <span className="group relative inline-flex">
      <CircleHelp className="size-3.5 text-zinc-600 transition-colors group-hover:text-zinc-300" />
      <span className="pointer-events-none absolute bottom-full left-1/2 z-20 mb-2 hidden w-52 -translate-x-1/2 rounded-lg border border-white/10 bg-[#17191d] px-3 py-2 text-[11px] font-normal leading-relaxed text-zinc-300 shadow-2xl group-hover:block">
        {description}
      </span>
    </span>
  </span>
);

export const CreatorAnalyticsView: React.FC<CreatorAnalyticsViewProps> = ({
  currentCurrency,
  transactions,
  products,
}) => {
  const [simulation] = useState<AnalyticsSimulation>("real");
  const [period, setPeriod] = useState<Period>("30j");
  const [offerType, setOfferType] = useState<OfferType>("all");
  const [productId, setProductId] = useState("all");
  const [customStart, setCustomStart] = useState(() => {
    const date = new Date();
    date.setDate(date.getDate() - 30);
    return toDateInputValue(date);
  });
  const [customEnd, setCustomEnd] = useState(() => toDateInputValue(new Date()));
  const [chartMetric, setChartMetric] = useState<ChartMetric>("revenue");
  const [sortKey, setSortKey] = useState<SortKey>("date");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("desc");
  const [currentPage, setCurrentPage] = useState(0);
  const [hoveredPoint, setHoveredPoint] = useState<number | null>(null);
  const pageSize = 10;

  const productById = useMemo(
    () => new Map(products.map((product) => [product.id, product])),
    [products],
  );
  const productOptions = useMemo(() => {
    const seen = new Set<string>();
    return products.filter((product) => {
      if (!product.id || seen.has(product.id)) return false;
      seen.add(product.id);
      return true;
    });
  }, [products]);

  const confirmedSales = useMemo<ConfirmedSale[]>(() => {
    const start = getPeriodStart(period, customStart);
    const end = period === "custom" && customEnd ? new Date(`${customEnd}T23:59:59`) : null;
    const normalizedOfferType = offerType === "community" ? "community" : offerType;

    return transactions
      .filter((transaction) => transaction.status === "completed")
      .filter((transaction) => {
        const date = new Date(transaction.createdAt);
        if (start && date < start) return false;
        if (end && date > end) return false;
        return true;
      })
      .map((transaction) => {
        const product = productById.get(transaction.productId);
        return {
          ...transaction,
          amountUSD: amountToUSD(transaction),
          category: getCategory(transaction, product),
          productLabel: product?.name || transaction.productName || "Produit sans nom",
          countryLabel: getCountry(transaction),
        };
      })
      .filter((transaction) => {
        if (normalizedOfferType === "all") return true;
        const product = productById.get(transaction.productId);
        const type = normalize(product?.productType);
        if (normalizedOfferType === "community") {
          return type === "community" || transaction.category === "Communauté";
        }
        return (
          type === normalizedOfferType ||
          transaction.category
            .toLowerCase()
            .includes(categoryLabels[normalizedOfferType].toLowerCase())
        );
      })
      .filter((transaction) => productId === "all" || transaction.productId === productId);
  }, [customEnd, customStart, offerType, period, productById, productId, transactions]);

  useEffect(
    () => setCurrentPage(0),
    [customEnd, customStart, offerType, period, productId, simulation],
  );

  const visibleSales = useMemo(
    () => (simulation === "real" ? confirmedSales : []),
    [confirmedSales, simulation],
  );
  const hasFilters =
    period !== "30j" || offerType !== "all" || productId !== "all" || simulation !== "real";
  const totalRevenueUSD = visibleSales.reduce((total, sale) => total + sale.amountUSD, 0);
  const totalOrders = visibleSales.length;
  const averageBasketUSD = totalOrders > 0 ? totalRevenueUSD / totalOrders : 0;
  const activeProductCount = new Set(visibleSales.map((sale) => sale.productId).filter(Boolean))
    .size;
  const currentPeriodStart = getPeriodStart(period, customStart);
  const hasPreviousPeriod = Boolean(
    currentPeriodStart &&
    transactions.some(
      (transaction) =>
        transaction.status === "completed" &&
        new Date(transaction.createdAt).getTime() < currentPeriodStart.getTime(),
    ),
  );

  const sortedSales = useMemo(() => {
    const rows = [...visibleSales];
    rows.sort((a, b) => {
      let result = 0;
      if (sortKey === "date")
        result = new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      if (sortKey === "product") result = a.productLabel.localeCompare(b.productLabel, "fr");
      if (sortKey === "category") result = a.category.localeCompare(b.category, "fr");
      if (sortKey === "amount") result = a.amountUSD - b.amountUSD;
      if (sortKey === "status") result = a.status.localeCompare(b.status, "fr");
      return sortDirection === "asc" ? result : -result;
    });
    return rows;
  }, [sortDirection, sortKey, visibleSales]);

  const pageCount = Math.max(1, Math.ceil(sortedSales.length / pageSize));
  const paginatedSales = sortedSales.slice(
    currentPage * pageSize,
    currentPage * pageSize + pageSize,
  );

  const chartPoints = useMemo<ChartPoint[]>(() => {
    if (simulation === "mockup") return mockChartPoints;
    if (simulation !== "real" || visibleSales.length === 0) return [];
    const buckets = new Map<string, { date: Date; revenue: number; orders: number }>();
    visibleSales.forEach((sale) => {
      const date = new Date(sale.createdAt);
      const key = date.toISOString().slice(0, 10);
      const bucket = buckets.get(key) || { date, revenue: 0, orders: 0 };
      bucket.revenue += sale.amountUSD;
      bucket.orders += 1;
      buckets.set(key, bucket);
    });
    return [...buckets.values()]
      .sort((a, b) => a.date.getTime() - b.date.getTime())
      .map((bucket) => ({
        label: new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "short" }).format(
          bucket.date,
        ),
        fullLabel: formatFullDate(bucket.date.toISOString()),
        value: chartMetric === "revenue" ? bucket.revenue : bucket.orders,
        orders: bucket.orders,
      }));
  }, [chartMetric, simulation, visibleSales]);

  const chartMax = Math.max(1, ...chartPoints.map((point) => point.value));
  const chartCoordinates = chartPoints.map((point, index) => {
    const x = chartPoints.length === 1 ? 50 : (index / (chartPoints.length - 1)) * 92 + 4;
    const y = 92 - (point.value / chartMax) * 76;
    return { ...point, x, y };
  });
  const chartLine = chartCoordinates.map((point) => `${point.x},${point.y}`).join(" ");
  const chartArea = chartLine ? `4,92 ${chartLine} 96,92` : "";

  const bestDays = useMemo(() => {
    if (visibleSales.length < 4) return [];
    const days = new Map<string, { day: string; revenue: number; orders: number }>();
    visibleSales.forEach((sale) => {
      const date = new Date(sale.createdAt);
      const key = date.toLocaleDateString("fr-FR", { weekday: "long" });
      const row = days.get(key) || { day: key, revenue: 0, orders: 0 };
      row.revenue += sale.amountUSD;
      row.orders += 1;
      days.set(key, row);
    });
    return [...days.values()].sort((a, b) => b.revenue - a.revenue).slice(0, 5);
  }, [visibleSales]);

  const productRanking = useMemo(() => {
    const ranking = new Map<string, { label: string; revenue: number; orders: number }>();
    visibleSales.forEach((sale) => {
      const row = ranking.get(sale.productLabel) || {
        label: sale.productLabel,
        revenue: 0,
        orders: 0,
      };
      row.revenue += sale.amountUSD;
      row.orders += 1;
      ranking.set(sale.productLabel, row);
    });
    return [...ranking.values()].sort((a, b) => b.revenue - a.revenue).slice(0, 5);
  }, [visibleSales]);

  const categoryRanking = useMemo(() => {
    const ranking = new Map<string, { label: string; revenue: number; orders: number }>();
    visibleSales.forEach((sale) => {
      const row = ranking.get(sale.category) || { label: sale.category, revenue: 0, orders: 0 };
      row.revenue += sale.amountUSD;
      row.orders += 1;
      ranking.set(sale.category, row);
    });
    return [...ranking.values()].sort((a, b) => b.revenue - a.revenue).slice(0, 5);
  }, [visibleSales]);

  const geoRanking = useMemo(() => {
    const ranking = new Map<string, { label: string; revenue: number; orders: number }>();
    visibleSales.forEach((sale) => {
      const row = ranking.get(sale.countryLabel) || {
        label: sale.countryLabel,
        revenue: 0,
        orders: 0,
      };
      row.revenue += sale.amountUSD;
      row.orders += 1;
      ranking.set(sale.countryLabel, row);
    });
    return [...ranking.values()].sort((a, b) => b.revenue - a.revenue).slice(0, 5);
  }, [visibleSales]);

  const resetFilters = () => {
    setPeriod("30j");
    setOfferType("all");
    setProductId("all");
    setCustomStart(toDateInputValue(new Date(Date.now() - 30 * 86400000)));
    setCustomEnd(toDateInputValue(new Date()));
  };

  const changeSort = (nextKey: SortKey) => {
    if (nextKey === sortKey) {
      setSortDirection((direction) => (direction === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(nextKey);
      setSortDirection(nextKey === "date" ? "desc" : "asc");
    }
  };

  const amountLabel = (amountUSD: number, compact = false) =>
    formatCurrency(amountUSD, currentCurrency, { compact, includeSuffix: true });

  const renderChart = () => {
    if (simulation === "loading") {
      return (
        <div className="space-y-3" aria-label="Chargement du graphique">
          <SkeletonBlock className="h-6 w-36" />
          <SkeletonBlock className="h-56 w-full" />
        </div>
      );
    }
    if (simulation === "error") {
      return (
        <div className="flex min-h-[250px] flex-col items-center justify-center rounded-xl border border-red-400/20 bg-red-500/[0.06] px-6 text-center">
          <AlertTriangle className="mb-3 size-6 text-red-300" />
          <p className="text-sm font-semibold text-red-100">
            Impossible de charger les données analytiques
          </p>
          <p className="mt-1 max-w-md text-xs leading-relaxed text-red-200/60">
            Le réseau n’a pas répondu. Réessayez plus tard ou repassez sur les données réelles.
          </p>
        </div>
      );
    }
    if (simulation === "mockup") {
      return (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full border border-amber-300/20 bg-amber-300/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.12em] text-amber-200">
              Maquette
            </span>
            <span className="text-xs text-zinc-500">Structure en attente de données réelles</span>
          </div>
          <ChartCanvas
            points={chartCoordinates}
            chartLine={chartLine}
            chartArea={chartArea}
            chartMax={chartMax}
            metric={chartMetric}
            currency={currentCurrency}
            hoveredPoint={hoveredPoint}
            setHoveredPoint={setHoveredPoint}
            amountLabel={amountLabel}
          />
        </div>
      );
    }
    if (!chartPoints.length) {
      return (
        <EmptyBlock
          title="Pas encore de tendance à afficher"
          description="L’évolution apparaîtra dès qu’une vente confirmée sera enregistrée sur la période sélectionnée."
        />
      );
    }
    return (
      <ChartCanvas
        points={chartCoordinates}
        chartLine={chartLine}
        chartArea={chartArea}
        chartMax={chartMax}
        metric={chartMetric}
        currency={currentCurrency}
        hoveredPoint={hoveredPoint}
        setHoveredPoint={setHoveredPoint}
        amountLabel={amountLabel}
      />
    );
  };

  const renderRanking = (
    rows: Array<{ label: string; revenue: number; orders: number }>,
    emptyTitle: string,
    emptyDescription: string,
    icon: React.ReactNode,
  ) => {
    if (simulation === "loading")
      return (
        <div className="space-y-3">
          {[1, 2, 3, 4].map((item) => (
            <SkeletonBlock key={item} className="h-10 w-full" />
          ))}
        </div>
      );
    if (simulation === "error")
      return (
        <div className="flex min-h-[180px] items-center justify-center rounded-xl border border-red-400/15 bg-red-500/[0.04] px-5 text-center text-xs text-red-200/70">
          Données indisponibles pour le moment.
        </div>
      );
    if (simulation === "mockup")
      return (
        <div className="space-y-3">
          {["Produit phare", "Deuxième offre", "Troisième offre"].map((label, index) => (
            <div
              key={label}
              className="flex items-center gap-3 rounded-lg border border-dashed border-white/10 px-3 py-3 opacity-60"
            >
              <span className="text-xs text-zinc-500">0{index + 1}</span>
              <div className="flex-1">
                <div className="h-2.5 w-2/3 rounded bg-white/10" />
                <div className="mt-2 h-2 w-1/3 rounded bg-white/[0.06]" />
              </div>
              <span className="text-[10px] text-amber-200">En attente</span>
            </div>
          ))}
        </div>
      );
    if (!rows.length) return <EmptyBlock title={emptyTitle} description={emptyDescription} />;
    const max = Math.max(...rows.map((row) => row.revenue), 1);
    return (
      <div className="space-y-3">
        {rows.map((row, index) => (
          <div key={row.label} className="group flex items-center gap-3">
            <div className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.03] text-[#00C805]">
              {index === 0 ? (
                icon
              ) : (
                <span className="text-xs font-bold text-zinc-500">
                  {String(index + 1).padStart(2, "0")}
                </span>
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-3 text-xs">
                <span className="truncate font-medium text-zinc-200">{row.label}</span>
                <span className="shrink-0 font-mono text-zinc-300">
                  {amountLabel(row.revenue, true)}
                </span>
              </div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/[0.07]">
                <div
                  className="h-full rounded-full bg-[#00C805] transition-all"
                  style={{ width: `${Math.max(5, (row.revenue / max) * 100)}%` }}
                />
              </div>
              <p className="mt-1 text-[10px] text-zinc-600">
                {row.orders} commande{row.orders > 1 ? "s" : ""}
              </p>
            </div>
          </div>
        ))}
      </div>
    );
  };

  const kpis = [
    {
      label: "Chiffre d’affaires confirmé",
      value: totalOrders ? amountLabel(totalRevenueUSD) : "—",
      description: "Somme des ventes au statut confirmé sur la période et les filtres actifs.",
    },
    {
      label: "Commandes confirmées",
      value: totalOrders ? new Intl.NumberFormat("fr-FR").format(totalOrders) : "—",
      description: "Nombre de ventes confirmées, hors paiements en attente ou échoués.",
    },
    {
      label: "Panier moyen",
      value: totalOrders ? amountLabel(averageBasketUSD) : "—",
      description: "Chiffre d’affaires confirmé divisé par le nombre de commandes confirmées.",
    },
    {
      label: activeProductCount ? "Produits actifs" : "Activité récurrente",
      value: activeProductCount ? String(activeProductCount) : "—",
      description: activeProductCount
        ? "Nombre de produits ayant enregistré au moins une vente confirmée."
        : "Indicateur récurrent affiché uniquement lorsqu’une mesure exploitable est disponible.",
    },
  ];

  return (
    <div
      className="mx-auto min-w-0 w-full max-w-[1440px] space-y-6 pb-8"
      data-testid="creator-analytics-view"
    >
      <section className="space-y-4">
        <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
          <div className="min-w-0">
            <p className="mb-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-[#00C805]">
              Espace créateur
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
                Analytique
              </h1>
            </div>
            <p className="mt-1 max-w-2xl text-xs leading-relaxed text-zinc-500">
              Suivez vos ventes confirmées sans confondre une absence de données avec une erreur de
              chargement.
            </p>
          </div>
        </div>

        <div className="rounded-2xl border border-white/[0.08] bg-[#111316] p-3 sm:p-4">
          <div className="flex flex-col gap-3 xl:flex-row xl:items-center">
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
              <div className="flex max-w-full items-center gap-1 overflow-x-auto rounded-xl border border-white/10 bg-[#0c0d0e] p-1 [scrollbar-width:none]">
                {periodOptions.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => setPeriod(option.value)}
                    className={`shrink-0 rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${period === option.value ? "bg-[#00C805] text-black" : "text-zinc-400 hover:bg-white/[0.06] hover:text-white"}`}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2 text-xs text-zinc-500">
                <CalendarDays className="size-4 shrink-0" />
                <span className="hidden sm:inline">Période</span>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex min-w-0 items-center gap-2 rounded-xl border border-white/10 bg-[#0c0d0e] px-3 py-2.5 text-xs text-zinc-400">
                <Filter className="size-3.5 shrink-0 text-[#00C805]" />
                <select
                  aria-label="Filtrer par type d’offre"
                  value={offerType}
                  onChange={(event) => setOfferType(event.target.value as OfferType)}
                  className="min-w-0 max-w-[150px] bg-transparent text-xs text-zinc-200 outline-none"
                >
                  <option value="all">Tous les types</option>
                  {offerTypeOptions.slice(1).map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex min-w-0 items-center gap-2 rounded-xl border border-white/10 bg-[#0c0d0e] px-3 py-2.5 text-xs text-zinc-400">
                <Package className="size-3.5 shrink-0 text-[#00C805]" />
                <select
                  aria-label="Filtrer par produit"
                  value={productId}
                  onChange={(event) => setProductId(event.target.value)}
                  className="min-w-0 max-w-[180px] bg-transparent text-xs text-zinc-200 outline-none"
                >
                  <option value="all">Tous les produits</option>
                  {productOptions.map((product) => (
                    <option key={product.id} value={product.id}>
                      {product.name}
                    </option>
                  ))}
                </select>
              </div>
              {hasFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 px-3 py-2.5 text-xs font-semibold text-zinc-300 transition-colors hover:border-[#00C805]/40 hover:text-white"
                >
                  <RotateCcw className="size-3.5" /> Réinitialiser
                </button>
              )}
            </div>
          </div>
          {period === "custom" && (
            <div className="mt-3 grid grid-cols-1 gap-2 border-t border-white/[0.07] pt-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1 text-[10px] uppercase tracking-[0.12em] text-zinc-500">
                Du
                <input
                  type="date"
                  value={customStart}
                  onChange={(event) => setCustomStart(event.target.value)}
                  className="rounded-lg border border-white/10 bg-[#0c0d0e] px-3 py-2 text-xs normal-case tracking-normal text-white outline-none focus:border-[#00C805]"
                />
              </label>
              <label className="flex flex-col gap-1 text-[10px] uppercase tracking-[0.12em] text-zinc-500">
                Au
                <input
                  type="date"
                  value={customEnd}
                  onChange={(event) => setCustomEnd(event.target.value)}
                  className="rounded-lg border border-white/10 bg-[#0c0d0e] px-3 py-2 text-xs normal-case tracking-normal text-white outline-none focus:border-[#00C805]"
                />
              </label>
            </div>
          )}
        </div>
      </section>

      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {kpis.map((kpi, index) => (
          <article
            key={kpi.label}
            className="min-w-0 rounded-2xl border border-white/[0.08] bg-[#111316] p-4 sm:p-5"
          >
            <div className="flex items-start justify-between gap-3">
              <p className="min-w-0 text-xs font-medium leading-relaxed text-zinc-400">
                <InfoLabel label={kpi.label} description={kpi.description} />
              </p>
              <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-[#00C805]/10 text-[#00C805]">
                {index === 0 ? (
                  <TrendingUp className="size-4" />
                ) : index === 1 ? (
                  <ShoppingCart className="size-4" />
                ) : index === 2 ? (
                  <Activity className="size-4" />
                ) : (
                  <Sparkles className="size-4" />
                )}
              </span>
            </div>
            <p
              className={`mt-5 break-words text-2xl font-extrabold tracking-tight ${kpi.value === "—" ? "text-zinc-600" : "text-white"}`}
            >
              {kpi.value}
            </p>
            {kpi.value !== "—" && hasPreviousPeriod && (
              <p className="mt-2 text-[10px] text-zinc-600">
                Comparaison temporelle disponible lorsque la période précédente existe.
              </p>
            )}
          </article>
        ))}
      </section>

      <section className="space-y-4">
        <SectionHeader
          eyebrow="Performance"
          title="Évolution dans le temps"
          description="Comparez le chiffre d’affaires confirmé et le volume de commandes sur la période sélectionnée."
          action={
            <div className="flex items-center gap-1 rounded-xl border border-white/10 bg-[#111316] p-1">
              <button
                type="button"
                onClick={() => setChartMetric("revenue")}
                className={`rounded-lg px-3 py-2 text-xs font-semibold ${chartMetric === "revenue" ? "bg-[#00C805] text-black" : "text-zinc-500 hover:text-white"}`}
              >
                Chiffre d’affaires
              </button>
              <button
                type="button"
                onClick={() => setChartMetric("orders")}
                className={`rounded-lg px-3 py-2 text-xs font-semibold ${chartMetric === "orders" ? "bg-[#00C805] text-black" : "text-zinc-500 hover:text-white"}`}
              >
                Commandes
              </button>
            </div>
          }
        />
        <div className="rounded-2xl border border-white/[0.08] bg-[#111316] p-4 sm:p-6">
          {renderChart()}
        </div>
      </section>

      <section className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.35fr)_minmax(280px,0.65fr)]">
        <div className="rounded-2xl border border-white/[0.08] bg-[#111316] p-4 sm:p-6">
          <SectionHeader
            eyebrow="Rythme des ventes"
            title="Meilleurs jours de vente"
            description="Ce bloc apparaît lorsqu’un historique suffisant permet une lecture fiable."
          />
          {bestDays.length ? (
            <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-5">
              {bestDays.map((day, index) => (
                <div
                  key={day.day}
                  className="rounded-xl border border-white/[0.07] bg-[#0c0d0e] p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-bold uppercase text-zinc-500">
                      #{index + 1}
                    </span>
                    <CalendarDays className="size-3.5 text-[#00C805]" />
                  </div>
                  <p className="mt-4 truncate text-xs font-semibold capitalize text-white">
                    {day.day}
                  </p>
                  <p className="mt-1 font-mono text-sm text-zinc-300">
                    {amountLabel(day.revenue, true)}
                  </p>
                  <p className="mt-1 text-[10px] text-zinc-600">
                    {day.orders} commande{day.orders > 1 ? "s" : ""}
                  </p>
                </div>
              ))}
            </div>
          ) : (
            <div className="mt-5">
              <EmptyBlock
                title="Historique insuffisant"
                description="Au moins quatre ventes confirmées sont nécessaires pour comparer les jours de la semaine."
              />
            </div>
          )}
        </div>
        <div className="rounded-2xl border border-white/[0.08] bg-[#111316] p-4 sm:p-6">
          <SectionHeader eyebrow="Lecture rapide" title="À retenir" />
          {simulation === "error" ? (
            <div className="mt-5 rounded-xl border border-red-400/15 bg-red-500/[0.05] p-4 text-xs leading-relaxed text-red-100/70">
              Les tendances et répartitions seront recalculées après le rétablissement du réseau.
            </div>
          ) : simulation === "mockup" ? (
            <div className="mt-5 rounded-xl border border-dashed border-amber-300/20 bg-amber-300/[0.04] p-4 text-xs leading-relaxed text-amber-100/70">
              Cette zone est une structure de maquette. Aucun enseignement métier ne doit être tiré
              de valeurs fictives.
            </div>
          ) : (
            <div className="mt-5 space-y-3 text-xs leading-relaxed text-zinc-400">
              <div className="flex gap-3">
                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-[#00C805]" />
                <span>Seules les commandes confirmées sont incluses dans les indicateurs.</span>
              </div>
              <div className="flex gap-3">
                <Layers3 className="mt-0.5 size-4 shrink-0 text-[#00C805]" />
                <span>
                  Les filtres produit et type d’offre s’appliquent à tous les blocs de la page.
                </span>
              </div>
              <div className="flex gap-3">
                <MapPin className="mt-0.5 size-4 shrink-0 text-[#00C805]" />
                <span>Les origines absentes restent visibles sous « Non renseigné ».</span>
              </div>
            </div>
          )}
        </div>
      </section>

      <section className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <div className="rounded-2xl border border-white/[0.08] bg-[#111316] p-4 sm:p-6">
          <SectionHeader
            eyebrow="Offres"
            title="Produits & catégories performants"
            description="Classement prévu pour comparer les offres et leur catégorie."
          />
          <div className="mt-5 space-y-6">
            <div>
              <div className="mb-3 flex items-center gap-2 text-xs font-semibold text-zinc-300">
                <Package className="size-4 text-[#00C805]" /> Produits
              </div>
              {renderRanking(
                productRanking,
                "Aucun produit à classer",
                "Les produits apparaîtront après les premières ventes confirmées.",
                <Package className="size-4" />,
              )}
            </div>
            <div className="border-t border-white/[0.07] pt-5">
              <div className="mb-3 flex items-center gap-2 text-xs font-semibold text-zinc-300">
                <Layers3 className="size-4 text-[#00C805]" /> Catégories
              </div>
              {renderRanking(
                categoryRanking,
                "Aucune catégorie à classer",
                "Les catégories seront calculées à partir des offres vendues.",
                <Layers3 className="size-4" />,
              )}
            </div>
          </div>
        </div>
        <div className="rounded-2xl border border-white/[0.08] bg-[#111316] p-4 sm:p-6">
          <SectionHeader
            eyebrow="Audience"
            title="Répartition géographique"
            description="Origine des acheteurs par chiffre d’affaires confirmé."
          />
          <div className="mt-5">
            {renderRanking(
              geoRanking,
              "Aucune origine disponible",
              "Les pays seront visibles lorsqu’une origine est renseignée. Les ventes sans origine apparaîtront sous « Non renseigné ».",
              <MapPin className="size-4" />,
            )}
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-white/[0.08] bg-[#111316] p-4 sm:p-6">
        <SectionHeader
          eyebrow="Détail"
          title="Journal des ventes confirmées"
          description="Toutes les lignes restent accessibles par pagination, sans limite visible à 50 ventes."
          action={
            <div className="flex items-center gap-2 text-xs text-zinc-500">
              <SlidersHorizontal className="size-4" /> Tri et pagination
            </div>
          }
        />
        <div className="mt-5 overflow-hidden rounded-xl border border-white/[0.07]">
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full min-w-[760px] text-left text-xs">
              <thead className="bg-[#0c0d0e] text-[10px] uppercase tracking-[0.12em] text-zinc-500">
                <tr>
                  {(
                    [
                      ["date", "Date"],
                      ["product", "Produit"],
                      ["category", "Catégorie"],
                      ["amount", "Montant"],
                      ["status", "Statut"],
                    ] as Array<[SortKey, string]>
                  ).map(([key, label]) => (
                    <th key={key} className="whitespace-nowrap px-4 py-3 font-semibold">
                      <button
                        type="button"
                        onClick={() => changeSort(key)}
                        className="inline-flex items-center gap-1.5 transition-colors hover:text-white"
                      >
                        {label}
                        <ArrowDownUp
                          className={`size-3 ${sortKey === key ? "text-[#00C805]" : "text-zinc-700"}`}
                        />
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {paginatedSales.length ? (
                  paginatedSales.map((sale) => (
                    <tr key={sale.id} className="transition-colors hover:bg-white/[0.025]">
                      <td className="whitespace-nowrap px-4 py-3 text-zinc-400">
                        {formatDate(sale.createdAt, true)}
                      </td>
                      <td className="max-w-[250px] truncate px-4 py-3 font-medium text-zinc-200">
                        {sale.productLabel}
                      </td>
                      <td className="px-4 py-3 text-zinc-500">{sale.category}</td>
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-zinc-200">
                        {amountLabel(sale.amountUSD)}
                      </td>
                      <td className="px-4 py-3">
                        <span className="inline-flex items-center gap-1.5 text-[#00C805]">
                          <CheckCircle2 className="size-3.5" /> Confirmée
                        </span>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={5} className="p-0">
                      <EmptyBlock
                        title={
                          simulation === "real"
                            ? "Aucune vente confirmée"
                            : "Journal non disponible dans cet état"
                        }
                        description={
                          simulation === "real"
                            ? "Les ventes confirmées apparaîtront ici après application des filtres."
                            : "Revenez à l’état réel pour consulter les données enregistrées."
                        }
                      />
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <div className="divide-y divide-white/[0.06] md:hidden">
            {paginatedSales.length ? (
              paginatedSales.map((sale) => (
                <article key={sale.id} className="space-y-3 bg-[#0c0d0e] p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-zinc-100">
                        {sale.productLabel}
                      </p>
                      <p className="mt-1 text-[11px] text-zinc-500">
                        {formatDate(sale.createdAt, true)} · {sale.category}
                      </p>
                    </div>
                    <span className="shrink-0 font-mono text-sm text-zinc-200">
                      {amountLabel(sale.amountUSD)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="inline-flex items-center gap-1.5 text-[#00C805]">
                      <CheckCircle2 className="size-3.5" /> Confirmée
                    </span>
                    <span className="text-zinc-600">Vente enregistrée</span>
                  </div>
                </article>
              ))
            ) : (
              <div className="p-4">
                <EmptyBlock
                  title={
                    simulation === "real"
                      ? "Aucune vente confirmée"
                      : "Journal non disponible dans cet état"
                  }
                  description={
                    simulation === "real"
                      ? "Les ventes confirmées apparaîtront ici après application des filtres."
                      : "Revenez à l’état réel pour consulter les données enregistrées."
                  }
                />
              </div>
            )}
          </div>
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-xs text-zinc-500">
          <span>
            {sortedSales.length
              ? `${currentPage * pageSize + 1}–${Math.min((currentPage + 1) * pageSize, sortedSales.length)} sur ${sortedSales.length}`
              : "0 vente"}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={currentPage === 0}
              onClick={() => setCurrentPage((page) => Math.max(0, page - 1))}
              className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-2.5 py-2 text-xs text-zinc-300 transition-colors hover:bg-white/[0.06] disabled:cursor-not-allowed disabled:opacity-30"
            >
              <ChevronLeft className="size-3.5" /> Précédent
            </button>
            <span className="min-w-16 text-center">
              Page {sortedSales.length ? currentPage + 1 : 0}/{sortedSales.length ? pageCount : 0}
            </span>
            <button
              type="button"
              disabled={currentPage >= pageCount - 1 || !sortedSales.length}
              onClick={() => setCurrentPage((page) => Math.min(pageCount - 1, page + 1))}
              className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-2.5 py-2 text-xs text-zinc-300 transition-colors hover:bg-white/[0.06] disabled:cursor-not-allowed disabled:opacity-30"
            >
              Suivant <ChevronRight className="size-3.5" />
            </button>
          </div>
        </div>
      </section>
    </div>
  );
};

const ChartCanvas = ({
  points,
  chartLine,
  chartArea,
  chartMax,
  metric,
  currency,
  hoveredPoint,
  setHoveredPoint,
  amountLabel,
}: {
  points: Array<ChartPoint & { x: number; y: number }>;
  chartLine: string;
  chartArea: string;
  chartMax: number;
  metric: ChartMetric;
  currency: CurrencyCode;
  hoveredPoint: number | null;
  setHoveredPoint: (value: number | null) => void;
  amountLabel: (value: number, compact?: boolean) => string;
}) => {
  const selected = hoveredPoint !== null ? points[hoveredPoint] : null;
  return (
    <div className="relative">
      <div className="mb-3 flex items-center justify-between gap-3 text-[10px] text-zinc-600">
        <span>
          {metric === "revenue" ? "Montant dans la devise de l’espace" : "Nombre de commandes"}
        </span>
        <span>{metric === "revenue" ? amountLabel(chartMax, true) : `${chartMax} max.`}</span>
      </div>
      <div className="relative h-64 w-full sm:h-72">
        <div className="absolute inset-y-3 left-0 flex flex-col justify-between pr-3 text-[10px] text-zinc-700">
          <span>{metric === "revenue" ? amountLabel(chartMax, true) : chartMax}</span>
          <span>
            {metric === "revenue" ? amountLabel(chartMax / 2, true) : Math.round(chartMax / 2)}
          </span>
          <span>0</span>
        </div>
        <svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className="absolute inset-y-3 left-10 right-0 h-[calc(100%-12px)] w-[calc(100%-40px)] overflow-visible"
        >
          <defs>
            <linearGradient id="analytics-area" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="#00C805" stopOpacity="0.28" />
              <stop offset="100%" stopColor="#00C805" stopOpacity="0" />
            </linearGradient>
          </defs>
          <line
            x1="4"
            x2="96"
            y1="92"
            y2="92"
            stroke="rgba(255,255,255,0.13)"
            strokeDasharray="1.5 2"
            vectorEffect="non-scaling-stroke"
          />
          <line
            x1="4"
            x2="96"
            y1="54"
            y2="54"
            stroke="rgba(255,255,255,0.07)"
            strokeDasharray="1.5 2"
            vectorEffect="non-scaling-stroke"
          />
          <line
            x1="4"
            x2="96"
            y1="16"
            y2="16"
            stroke="rgba(255,255,255,0.07)"
            strokeDasharray="1.5 2"
            vectorEffect="non-scaling-stroke"
          />
          {chartArea && <polygon points={chartArea} fill="url(#analytics-area)" />}
          {chartLine && (
            <polyline
              points={chartLine}
              fill="none"
              stroke="#00C805"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="0.9"
              vectorEffect="non-scaling-stroke"
            />
          )}
          {points.map((point, index) => (
            <g
              key={`${point.fullLabel}-${index}`}
              onMouseEnter={() => setHoveredPoint(index)}
              onMouseLeave={() => setHoveredPoint(null)}
              onClick={() => setHoveredPoint(hoveredPoint === index ? null : index)}
              className="cursor-pointer"
            >
              <circle
                cx={point.x}
                cy={point.y}
                r={hoveredPoint === index ? 2.2 : 1.4}
                fill="#00C805"
                stroke="#0c0d0e"
                strokeWidth="0.8"
                vectorEffect="non-scaling-stroke"
              />
              <circle cx={point.x} cy={point.y} r="4" fill="transparent" />
            </g>
          ))}
        </svg>
        {selected && (
          <div
            className="pointer-events-none absolute top-2 z-10 w-44 -translate-x-1/2 rounded-xl border border-[#00C805]/30 bg-[#17191d] p-3 shadow-2xl"
            style={{ left: `${Math.min(86, Math.max(14, selected.x))}%` }}
          >
            <p className="text-[10px] text-zinc-500">{selected.fullLabel}</p>
            <p className="mt-1 text-sm font-bold text-white">
              {metric === "revenue"
                ? amountLabel(selected.value)
                : `${selected.value} commande${selected.value > 1 ? "s" : ""}`}
            </p>
            <p className="mt-1 text-[10px] text-[#00C805]">
              {selected.orders} vente{selected.orders > 1 ? "s" : ""} confirmée
              {selected.orders > 1 ? "s" : ""}
            </p>
          </div>
        )}
      </div>
      <div className="ml-10 mt-1 flex justify-between gap-2 overflow-hidden text-[10px] text-zinc-600">
        {points.map((point, index) => (
          <span key={`${point.label}-axis-${index}`} className="min-w-0 truncate">
            {point.label}
          </span>
        ))}
      </div>
    </div>
  );
};

export default CreatorAnalyticsView;
