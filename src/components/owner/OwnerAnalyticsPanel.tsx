import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { Download } from 'lucide-react';
import type {
  CafeSettings,
  ExpenseRecord,
  InventoryItem,
  LoyaltyCard,
  MenuItem,
  Order,
  RedemptionRecord,
} from '../../types/models';
import { downloadCsvReport, formatDateOnly, formatMoney } from '../../lib/formatters';

interface OwnerAnalyticsPanelProps {
  settings: CafeSettings;
  orders: Order[];
  menuItems: MenuItem[];
  expenses: ExpenseRecord[];
  inventory?: InventoryItem[];
  loyaltyCards?: LoyaltyCard[];
  redemptions?: RedemptionRecord[];
}

type PeriodKey = 'daily' | 'weekly' | 'monthly' | 'all';
type ReportTab = 'overview' | 'dishes' | 'customers' | 'inventory' | 'loyalty';

export const OwnerAnalyticsPanel: React.FC<OwnerAnalyticsPanelProps> = ({
  settings,
  orders,
  menuItems,
  expenses,
  inventory = [],
  loyaltyCards = [],
  redemptions = [],
}) => {
  const sym = settings.currencySymbol || '₹';
  const [period, setPeriod] = useState<PeriodKey>('all');
  const [reportTab, setReportTab] = useState<ReportTab>('overview');

  const { filteredOrders, filteredExpenses } = useMemo(() => {
    const now = new Date();
    const todayStr = now.toISOString().slice(0, 10);
    const weekAgo = new Date(now.getTime() - 6 * 86400 * 1000).toISOString().slice(0, 10);
    const monthStr = todayStr.slice(0, 7);

    const matchDate = (iso: string) => {
      const d = iso.slice(0, 10);
      if (period === 'daily') return d === todayStr;
      if (period === 'weekly') return d >= weekAgo;
      if (period === 'monthly') return d.slice(0, 7) === monthStr;
      return true;
    };

    return {
      filteredOrders: orders.filter((o) => matchDate(o.createdAt)),
      filteredExpenses: expenses.filter((e) => matchDate(e.date)),
    };
  }, [orders, expenses, period]);

  const analytics = useMemo(() => {
    const validOrders = filteredOrders.filter((o) => o.status !== 'Cancelled');
    const cancelledOrders = filteredOrders.filter((o) => o.status === 'Cancelled');
    const totalRevenue = validOrders.reduce((s, o) => s + o.total, 0);
    const totalExpenses = filteredExpenses.reduce((s, e) => s + e.amount, 0);
    const grossProfit = totalRevenue - totalExpenses;
    const avgOrderValue = validOrders.length > 0 ? totalRevenue / validOrders.length : 0;

    // Customer history & retention rate
    const customerMap = new Map<
      string,
      { label: string; mobile: string; orders: number; spend: number; lastDate: string }
    >();
    validOrders.forEach((o) => {
      const key = o.customerUsername || o.customerMobile.replace(/\D/g, '').slice(-10) || o.customerName;
      const existing = customerMap.get(key) || {
        label: o.customerUsername ? `${o.customerName} (@${o.customerUsername})` : o.customerName,
        mobile: o.customerMobile,
        orders: 0,
        spend: 0,
        lastDate: o.createdAt,
      };
      existing.orders += 1;
      existing.spend = Number((existing.spend + o.total).toFixed(2));
      if (o.createdAt > existing.lastDate) existing.lastDate = o.createdAt;
      customerMap.set(key, existing);
    });
    const customersList = Array.from(customerMap.values()).sort((a, b) => b.spend - a.spend);
    const uniqueCustomers = customersList.length;
    const repeatCustomers = customersList.filter((c) => c.orders > 1).length;
    const retentionRate =
      uniqueCustomers > 0 ? Math.round((repeatCustomers / uniqueCustomers) * 100) : 0;

    // Dish counts & profitability
    const dishStats = new Map<
      string,
      { name: string; qty: number; revenue: number; cost: number; profit: number }
    >();
    menuItems.forEach((m) =>
      dishStats.set(m.id, { name: m.name, qty: 0, revenue: 0, cost: 0, profit: 0 })
    );
    validOrders.forEach((o) => {
      o.items.forEach((item) => {
        const menuDish = menuItems.find((m) => m.id === item.menuItemId);
        const ownerUnitProfit =
          item.unitProfit !== undefined
            ? item.unitProfit
            : item.portion === 'half' && menuDish?.halfProfit !== undefined
            ? menuDish.halfProfit
            : item.portion === 'full' && menuDish?.fullProfit !== undefined
            ? menuDish.fullProfit
            : menuDish?.profitPerUnit;
        const unitCost =
          item.unitCost !== undefined
            ? item.unitCost
            : item.portion === 'half' && menuDish?.halfCostPrice !== undefined
            ? menuDish.halfCostPrice
            : menuDish?.costPrice || 0;
        const lineProfit =
          ownerUnitProfit !== undefined
            ? ownerUnitProfit * item.quantity
            : item.lineTotal - unitCost * item.quantity;
        const entry = dishStats.get(item.menuItemId) || {
          name: item.name,
          qty: 0,
          revenue: 0,
          cost: 0,
          profit: 0,
        };
        entry.qty += item.quantity;
        entry.revenue = Number((entry.revenue + item.lineTotal).toFixed(2));
        entry.cost = Number((entry.cost + (ownerUnitProfit !== undefined ? item.lineTotal - lineProfit : unitCost * item.quantity)).toFixed(2));
        entry.profit = Number((entry.profit + lineProfit).toFixed(2));
        dishStats.set(item.menuItemId, entry);
      });
    });

    const allDishesSorted = Array.from(dishStats.values()).sort((a, b) => b.qty - a.qty);
    const bestSelling5 = allDishesSorted.slice(0, 5);
    const worstSelling5 = allDishesSorted.slice().reverse().slice(0, 5);

    // Peak Hours (8 AM – 11 PM)
    const hourBuckets = Array.from({ length: 16 }, (_, idx) => {
      const h = idx + 8;
      return {
        hour: `${h > 12 ? h - 12 : h}${h >= 12 ? 'PM' : 'AM'}`,
        rawHour: h,
        orders: 0,
        revenue: 0,
      };
    });
    validOrders.forEach((o) => {
      const h = new Date(o.createdAt).getHours();
      const bucket = hourBuckets.find((b) => b.rawHour === h);
      if (bucket) {
        bucket.orders += 1;
        bucket.revenue = Number((bucket.revenue + o.total).toFixed(2));
      }
    });

    // Payment Mode totals
    const paymentBreakdown = {
      cash: validOrders.filter((o) => o.paymentMethod === 'cash').reduce((s, o) => s + o.total, 0),
      upi: validOrders.filter((o) => o.paymentMethod === 'upi').reduce((s, o) => s + o.total, 0),
      card: validOrders.filter((o) => o.paymentMethod === 'card').reduce((s, o) => s + o.total, 0),
      online: validOrders.filter((o) => o.paymentMethod === 'online').reduce((s, o) => s + o.total, 0),
    };

    // Revenue vs Expense trend by date
    const dayMap = new Map<string, { date: string; revenue: number; expense: number }>();
    const getDay = (d: string) => {
      if (!dayMap.has(d)) dayMap.set(d, { date: d.slice(5), revenue: 0, expense: 0 });
      return dayMap.get(d)!;
    };
    validOrders.forEach((o) => {
      const entry = getDay(o.createdAt.slice(0, 10));
      entry.revenue = Number((entry.revenue + o.total).toFixed(2));
    });
    filteredExpenses.forEach((e) => {
      const entry = getDay(e.date.slice(0, 10));
      entry.expense = Number((entry.expense + e.amount).toFixed(2));
    });
    const trendData = Array.from(dayMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([, v]) => v);

    return {
      totalRevenue,
      totalExpenses,
      grossProfit,
      avgOrderValue,
      cancelledCount: cancelledOrders.length,
      validCount: validOrders.length,
      uniqueCustomers,
      repeatCustomers,
      retentionRate,
      customersList,
      allDishesSorted,
      bestSelling5,
      worstSelling5,
      hourBuckets,
      paymentBreakdown,
      trendData,
    };
  }, [filteredOrders, filteredExpenses, menuItems]);

  const handleExportCsv = () => {
    const stamp = new Date().toISOString().slice(0, 10);
    if (reportTab === 'dishes') {
      downloadCsvReport(
        `cremastamp-dishes-${period}-${stamp}`,
        ['Dish', 'Qty Sold', 'Revenue', 'Est. Cost', 'Profit'],
        analytics.allDishesSorted.map((d) => [d.name, d.qty, d.revenue, d.cost, d.profit])
      );
      return;
    }
    if (reportTab === 'customers') {
      downloadCsvReport(
        `cremastamp-customers-${period}-${stamp}`,
        ['Customer', 'Mobile', 'Orders', 'Total Spend', 'Last Visit'],
        analytics.customersList.map((c) => [c.label, c.mobile, c.orders, c.spend, formatDateOnly(c.lastDate)])
      );
      return;
    }
    if (reportTab === 'inventory') {
      downloadCsvReport(
        `cremastamp-inventory-${stamp}`,
        ['Ingredient', 'Category', 'Current Stock', 'Unit', 'Reorder Level', 'Status'],
        inventory.map((i) => [
          i.name,
          i.category,
          i.currentStock,
          i.unit,
          i.reorderLevel,
          i.currentStock <= i.reorderLevel ? 'Low Stock' : 'Healthy',
        ])
      );
      return;
    }
    if (reportTab === 'loyalty') {
      downloadCsvReport(
        `cremastamp-loyalty-${stamp}`,
        ['Customer', 'Username', 'Mobile', 'Current Stamps', 'Total Earned', 'Rewards Redeemed'],
        loyaltyCards.map((c) => [
          c.customerName,
          c.customerUsername || '',
          c.customerMobile,
          c.stamps,
          c.totalStampsEarned,
          c.rewardsRedeemed,
        ])
      );
      return;
    }
    downloadCsvReport(
      `cremastamp-sales-orders-${period}-${stamp}`,
      ['Order #', 'Date', 'Customer', 'Type', 'Payment Mode', 'Payment Status', 'Order Status', 'Total'],
      filteredOrders.map((o) => [
        o.orderNumber,
        formatDateOnly(o.createdAt),
        o.customerUsername ? `${o.customerName} (@${o.customerUsername})` : o.customerName,
        o.orderType,
        o.paymentMethod,
        o.paymentStatus,
        o.status,
        o.total,
      ])
    );
  };

  return (
    <div className="space-y-6">
      {/* Period Switcher + Report Tabs + CSV Download */}
      <div className="bg-white border border-[#E8DFD3] rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex bg-[#FAF6F0] border border-[#E8DFD3] rounded-lg p-0.5 text-xs font-semibold">
            {(
              [
                { id: 'daily', label: 'Daily' },
                { id: 'weekly', label: 'Weekly' },
                { id: 'monthly', label: 'Monthly' },
                { id: 'all', label: 'All Time' },
              ] as const
            ).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setPeriod(p.id)}
                className={`px-3 py-1.5 rounded-md cursor-pointer ${
                  period === p.id ? 'bg-[#4A2E1B] text-white' : 'text-[#6B472E]'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'overview', label: 'Sales & Trends' },
                { id: 'dishes', label: 'Dish Profit' },
                { id: 'customers', label: 'Customers' },
                { id: 'inventory', label: 'Inventory' },
                { id: 'loyalty', label: 'Loyalty' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setReportTab(t.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                  reportTab === t.id
                    ? 'bg-[#2E6F4E] text-white border-[#2E6F4E]'
                    : 'bg-white text-[#6B472E] border-[#E8DFD3]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={handleExportCsv}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#4A2E1B] text-[#FAF6F0] text-xs font-semibold hover:bg-[#2C1E16] whitespace-nowrap cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          Download CSV Report
        </button>
      </div>

      {/* Top Executive KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E8DFD3] rounded-xl p-4">
          <p className="text-xs text-[#8B654B]">Sales Revenue</p>
          <p className="font-mono text-2xl font-semibold text-[#2C1E16] mt-1.5 tabular-nums">
            {formatMoney(analytics.totalRevenue, sym)}
          </p>
          <p className="text-[11px] text-[#8B654B] mt-0.5">
            {analytics.validCount} active · {analytics.cancelledCount} cancelled
          </p>
        </div>
        <div className="bg-white border border-[#E8DFD3] rounded-xl p-4">
          <p className="text-xs text-[#8B654B]">Net Profit</p>
          <p
            className={`font-mono text-2xl font-semibold mt-1.5 tabular-nums ${
              analytics.grossProfit >= 0 ? 'text-[#2E6F4E]' : 'text-[#9B3426]'
            }`}
          >
            {formatMoney(analytics.grossProfit, sym)}
          </p>
          <p className="text-[11px] text-[#8B654B] mt-0.5">
            Expenses: {formatMoney(analytics.totalExpenses, sym)}
          </p>
        </div>
        <div className="bg-white border border-[#E8DFD3] rounded-xl p-4">
          <p className="text-xs text-[#8B654B]">Avg Order Value</p>
          <p className="font-mono text-2xl font-semibold text-[#2C1E16] mt-1.5 tabular-nums">
            {formatMoney(analytics.avgOrderValue, sym)}
          </p>
        </div>
        <div className="bg-white border border-[#E8DFD3] rounded-xl p-4">
          <p className="text-xs text-[#8B654B]">Customer Retention</p>
          <p className="font-mono text-2xl font-semibold text-[#2E6F4E] mt-1.5 tabular-nums">
            {analytics.retentionRate}%
          </p>
          <p className="text-[11px] text-[#8B654B] mt-0.5">
            {analytics.repeatCustomers} repeat / {analytics.uniqueCustomers} guests
          </p>
        </div>
      </div>

      {reportTab === 'overview' && (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { label: 'Cash Sales', val: analytics.paymentBreakdown.cash },
              { label: 'UPI Sales', val: analytics.paymentBreakdown.upi },
              { label: 'Card Sales', val: analytics.paymentBreakdown.card },
              { label: 'Other Online', val: analytics.paymentBreakdown.online },
            ].map((p) => (
              <div key={p.label} className="bg-white border border-[#E8DFD3] rounded-xl p-3.5">
                <p className="text-xs text-[#8B654B]">{p.label}</p>
                <p className="font-mono text-base font-semibold text-[#2C1E16] mt-1 tabular-nums">
                  {formatMoney(p.val, sym)}
                </p>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="bg-white border border-[#E8DFD3] rounded-xl p-5">
              <h3 className="font-display text-lg font-semibold text-[#2C1E16]">
                Revenue & Expense Trends
              </h3>
              <p className="text-xs text-[#8B654B] mb-4">Revenue compared against logged expenses</p>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={analytics.trendData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#F2EAE0" />
                    <XAxis dataKey="date" tick={{ fontSize: 12, fill: '#8B654B' }} />
                    <YAxis tick={{ fontSize: 12, fill: '#8B654B' }} />
                    <Tooltip />
                    <Line type="monotone" dataKey="revenue" name="Revenue" stroke="#2E6F4E" strokeWidth={2.5} dot={{ r: 3 }} />
                    <Line type="monotone" dataKey="expense" name="Expenses" stroke="#7A5238" strokeWidth={2.5} dot={{ r: 3 }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="bg-white border border-[#E8DFD3] rounded-xl p-5">
              <h3 className="font-display text-lg font-semibold text-[#2C1E16]">Peak Ordering Hours</h3>
              <p className="text-xs text-[#8B654B] mb-4">Order volume across service hours</p>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={analytics.hourBuckets}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#F2EAE0" />
                    <XAxis dataKey="hour" tick={{ fontSize: 11, fill: '#8B654B' }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#8B654B' }} />
                    <Tooltip />
                    <Bar dataKey="orders" name="Orders" fill="#4A2E1B" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="bg-white border border-[#E8DFD3] rounded-xl p-5">
              <h3 className="font-display text-lg font-semibold text-[#2C1E16] mb-3">
                Best-Selling 5 Dishes
              </h3>
              <div className="divide-y divide-[#F2EAE0]">
                {analytics.bestSelling5.map((dish, idx) => (
                  <div key={dish.name} className="py-2.5 flex items-center justify-between gap-3 text-sm">
                    <span className="text-[#2C1E16]">
                      <span className="font-mono text-xs text-[#8B654B] mr-2">0{idx + 1}.</span>
                      <span className="font-medium">{dish.name}</span>
                    </span>
                    <span className="font-mono text-xs tabular-nums text-[#2E6F4E] font-semibold">
                      {dish.qty} sold · {formatMoney(dish.revenue, sym)}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white border border-[#E8DFD3] rounded-xl p-5">
              <h3 className="font-display text-lg font-semibold text-[#2C1E16] mb-3">
                Lowest-Selling 5 Dishes
              </h3>
              <div className="divide-y divide-[#F2EAE0]">
                {analytics.worstSelling5.map((dish, idx) => (
                  <div key={dish.name} className="py-2.5 flex items-center justify-between gap-3 text-sm">
                    <span className="text-[#2C1E16]">
                      <span className="font-mono text-xs text-[#8B654B] mr-2">0{idx + 1}.</span>
                      <span className="font-medium">{dish.name}</span>
                    </span>
                    <span className="font-mono text-xs tabular-nums text-[#7A5238] font-semibold">
                      {dish.qty} sold · {formatMoney(dish.revenue, sym)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </>
      )}

      {reportTab === 'dishes' && (
        <div className="bg-white border border-[#E8DFD3] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E8DFD3]">
            <h3 className="font-display text-lg font-semibold text-[#2C1E16]">
              Dish Sales & Profitability Report
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-[#E8DFD3] bg-[#FAF6F0] text-xs text-[#6B472E]">
                  <th className="py-3 px-4 font-semibold">Dish</th>
                  <th className="py-3 px-4 font-semibold text-right">Qty Sold</th>
                  <th className="py-3 px-4 font-semibold text-right">Revenue</th>
                  <th className="py-3 px-4 font-semibold text-right">Est. Cost</th>
                  <th className="py-3 px-4 font-semibold text-right">Profit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F2EAE0]">
                {analytics.allDishesSorted.map((d) => (
                  <tr key={d.name} className="hover:bg-[#FDFBF7]">
                    <td className="py-3 px-4 font-medium text-[#2C1E16]">{d.name}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">{d.qty}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      {formatMoney(d.revenue, sym)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-[#6B472E] tabular-nums">
                      {formatMoney(d.cost, sym)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-semibold text-[#2E6F4E] tabular-nums">
                      {formatMoney(d.profit, sym)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {reportTab === 'customers' && (
        <div className="bg-white border border-[#E8DFD3] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E8DFD3]">
            <h3 className="font-display text-lg font-semibold text-[#2C1E16]">
              Customer Order History Report
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-[#E8DFD3] bg-[#FAF6F0] text-xs text-[#6B472E]">
                  <th className="py-3 px-4 font-semibold">Customer</th>
                  <th className="py-3 px-4 font-semibold">Mobile</th>
                  <th className="py-3 px-4 font-semibold text-right">Orders</th>
                  <th className="py-3 px-4 font-semibold text-right">Total Spend</th>
                  <th className="py-3 px-4 font-semibold text-right">Last Visit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F2EAE0]">
                {analytics.customersList.map((c) => (
                  <tr key={c.label + c.mobile} className="hover:bg-[#FDFBF7]">
                    <td className="py-3 px-4 font-medium text-[#2C1E16]">{c.label}</td>
                    <td className="py-3 px-4 font-mono text-xs text-[#6B472E]">{c.mobile}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">{c.orders}</td>
                    <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums">
                      {formatMoney(c.spend, sym)}
                    </td>
                    <td className="py-3 px-4 text-right text-xs text-[#8B654B]">
                      {formatDateOnly(c.lastDate)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {reportTab === 'inventory' && (
        <div className="bg-white border border-[#E8DFD3] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E8DFD3]">
            <h3 className="font-display text-lg font-semibold text-[#2C1E16]">
              Inventory Valuation & Reorder Report
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-[#E8DFD3] bg-[#FAF6F0] text-xs text-[#6B472E]">
                  <th className="py-3 px-4 font-semibold">Ingredient</th>
                  <th className="py-3 px-4 font-semibold">Category</th>
                  <th className="py-3 px-4 font-semibold text-right">Current Stock</th>
                  <th className="py-3 px-4 font-semibold text-right">Reorder At</th>
                  <th className="py-3 px-4 font-semibold text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F2EAE0]">
                {inventory.map((i) => (
                  <tr key={i.id} className="hover:bg-[#FDFBF7]">
                    <td className="py-3 px-4 font-medium text-[#2C1E16]">{i.name}</td>
                    <td className="py-3 px-4 text-xs text-[#6B472E]">{i.category}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      {i.currentStock} {i.unit}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs text-[#8B654B] tabular-nums">
                      {i.reorderLevel} {i.unit}
                    </td>
                    <td className="py-3 px-4 text-right text-xs font-semibold">
                      <span
                        className={
                          i.currentStock <= i.reorderLevel ? 'text-[#9B3426]' : 'text-[#2E6F4E]'
                        }
                      >
                        {i.currentStock <= i.reorderLevel ? 'Low Stock' : 'Healthy'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {reportTab === 'loyalty' && (
        <div className="bg-white border border-[#E8DFD3] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E8DFD3]">
            <h3 className="font-display text-lg font-semibold text-[#2C1E16]">
              Loyalty Stamps & Gift Redemptions ({redemptions.length} redeemed)
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-[#E8DFD3] bg-[#FAF6F0] text-xs text-[#6B472E]">
                  <th className="py-3 px-4 font-semibold">Customer</th>
                  <th className="py-3 px-4 font-semibold">Mobile</th>
                  <th className="py-3 px-4 font-semibold text-right">Current Stamps</th>
                  <th className="py-3 px-4 font-semibold text-right">Total Earned</th>
                  <th className="py-3 px-4 font-semibold text-right">Gifts Redeemed</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F2EAE0]">
                {loyaltyCards.map((c) => (
                  <tr key={c.id} className="hover:bg-[#FDFBF7]">
                    <td className="py-3 px-4 font-medium text-[#2C1E16]">
                      {c.customerName}
                      {c.customerUsername ? (
                        <span className="font-mono text-xs text-[#2E6F4E]"> (@{c.customerUsername})</span>
                      ) : null}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-[#6B472E]">{c.customerMobile}</td>
                    <td className="py-3 px-4 text-right font-mono font-semibold text-[#2E6F4E] tabular-nums">
                      {c.stamps}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">{c.totalStampsEarned}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">{c.rewardsRedeemed}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
