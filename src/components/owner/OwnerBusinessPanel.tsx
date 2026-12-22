import React, { useMemo } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import {
  Award,
  Bell,
  Boxes,
  Calculator,
  Check,
  ExternalLink,
  Gift,
  QrCode,
  ShoppingBag,
  Users,
  UtensilsCrossed,
  Volume2,
  X,
} from 'lucide-react';
import { playNotificationSound } from '../../lib/sound';
import type {
  CafeSettings,
  ExpenseRecord,
  InventoryItem,
  Order,
  PaymentTransaction,
  RedemptionRecord,
  RedemptionRequest,
  StampRequest,
  SubscriptionRecord,
} from '../../types/models';
import { formatDateTime, formatMoney } from '../../lib/formatters';
import { AccessCountdownTimer } from './AccessCountdownTimer';

interface OwnerBusinessPanelProps {
  settings: CafeSettings;
  orders: Order[];
  expenses: ExpenseRecord[];
  payments: PaymentTransaction[];
  redemptions: RedemptionRecord[];
  redemptionRequests: RedemptionRequest[];
  inventory: InventoryItem[];
  stampRequests: StampRequest[];
  onNavigateTab: (tab: string) => void;
  onAcceptOrder: (order: Order) => Promise<void> | void;
  onRejectOrder: (order: Order) => Promise<void> | void;
  onApproveGift: (req: RedemptionRequest) => Promise<void> | void;
  onEnableDeviceAlerts?: () => void;
  deviceAlertsEnabled?: boolean;
  deviceAlertStatus?: 'granted' | 'default' | 'denied' | 'iframe' | 'unsupported';
  subscription?: SubscriptionRecord | null;
}

export const OwnerBusinessPanel: React.FC<OwnerBusinessPanelProps> = ({
  settings,
  orders,
  expenses,
  payments,
  redemptions,
  redemptionRequests,
  inventory,
  stampRequests,
  onNavigateTab,
  onAcceptOrder,
  onRejectOrder,
  onApproveGift,
  onEnableDeviceAlerts,
  deviceAlertsEnabled,
  deviceAlertStatus = 'default',
  subscription,
}) => {
  const sym = settings.currencySymbol || '₹';

  const metrics = useMemo(() => {
    const activeOrders = orders.filter((o) => o.status !== 'Cancelled');
    const cancelledOrders = orders.filter((o) => o.status === 'Cancelled');
    const totalSales = activeOrders.reduce((s, o) => s + o.total, 0);
    const totalRevenue = activeOrders
      .filter((o) => o.paymentStatus === 'paid')
      .reduce((s, o) => s + o.total, 0);
    const pendingPayments = activeOrders
      .filter((o) => o.paymentStatus === 'pending')
      .reduce((s, o) => s + o.total, 0);
    const totalExpenses = expenses.reduce((s, e) => s + e.amount, 0);
    const payables = payments
      .filter((p) => p.type === 'payable' && p.status === 'pending')
      .reduce((s, p) => s + p.amount, 0);
    const receivables = payments
      .filter((p) => p.type === 'receivable' && p.status === 'pending')
      .reduce((s, p) => s + p.amount, 0);
    const grossProfit = totalSales - totalExpenses;
    const avgOrderValue = activeOrders.length > 0 ? totalSales / activeOrders.length : 0;
    const cashPayments = activeOrders
      .filter((o) => o.paymentMethod === 'cash')
      .reduce((s, o) => s + o.total, 0);
    const onlinePayments = activeOrders
      .filter((o) => o.paymentMethod !== 'cash')
      .reduce((s, o) => s + o.total, 0);

    let dishMargin = 0;
    activeOrders.forEach((o) => {
      o.items.forEach((i) => {
        if (i.unitProfit !== undefined) {
          dishMargin += i.unitProfit * i.quantity;
        } else if (i.unitCost !== undefined && i.unitCost >= 0) {
          dishMargin += i.lineTotal - i.unitCost * i.quantity;
        }
      });
    });

    return {
      totalSales,
      totalOrders: orders.length,
      pendingPayments,
      totalExpenses,
      payables,
      receivables,
      totalRevenue,
      grossProfit,
      dishMargin,
      giftsRedeemed: redemptions.length,
      avgOrderValue,
      cancelledCount: cancelledOrders.length,
      cashPayments,
      onlinePayments,
    };
  }, [orders, expenses, payments, redemptions]);

  const chartData = useMemo(() => {
    const map = new Map<string, { date: string; sales: number; expenses: number }>();
    const ensureDay = (d: string) => {
      if (!map.has(d)) map.set(d, { date: d.slice(5), sales: 0, expenses: 0 });
      return map.get(d)!;
    };
    orders
      .filter((o) => o.status !== 'Cancelled')
      .forEach((o) => {
        const entry = ensureDay(o.createdAt.slice(0, 10));
        entry.sales = Number((entry.sales + o.total).toFixed(2));
      });
    expenses.forEach((e) => {
      const entry = ensureDay(e.date.slice(0, 10));
      entry.expenses = Number((entry.expenses + e.amount).toFixed(2));
    });
    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([, v]) => v);
  }, [orders, expenses]);

  const lowStockItems = inventory.filter((i) => i.currentStock <= i.reorderLevel);
  const pendingStamps = stampRequests.filter((r) => r.status === 'pending');
  const incomingOrders = useMemo(
    () =>
      orders
        .filter((o) => o.status === 'Received')
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [orders]
  );
  const pendingGifts = useMemo(
    () =>
      redemptionRequests
        .filter((r) => r.status === 'pending')
        .sort((a, b) => b.requestedAt.localeCompare(a.requestedAt)),
    [redemptionRequests]
  );

  const kpiCards = [
    { label: 'Total Sales', value: formatMoney(metrics.totalSales, sym) },
    { label: 'Collected Revenue', value: formatMoney(metrics.totalRevenue, sym) },
    { label: 'Total Expenses', value: formatMoney(metrics.totalExpenses, sym) },
    {
      label: 'Net Profit (Sales − Exp)',
      value: formatMoney(metrics.grossProfit, sym),
      tone: metrics.grossProfit >= 0 ? 'text-[#2E6F4E]' : 'text-[#9B3426]',
    },
    {
      label: 'Dish Margin (Owner Profit)',
      value: formatMoney(metrics.dishMargin, sym),
      tone: metrics.dishMargin >= 0 ? 'text-[#2E6F4E]' : 'text-[#9B3426]',
    },
    { label: 'Total Orders', value: String(metrics.totalOrders) },
    { label: 'Average Order Value', value: formatMoney(metrics.avgOrderValue, sym) },
    { label: 'Cash Payments', value: formatMoney(metrics.cashPayments, sym) },
    { label: 'UPI / Card / Online', value: formatMoney(metrics.onlinePayments, sym) },
    { label: 'Pending Payments', value: formatMoney(metrics.pendingPayments, sym) },
    { label: 'Payables', value: formatMoney(metrics.payables, sym) },
    { label: 'Receivables', value: formatMoney(metrics.receivables, sym) },
    { label: 'Loyalty Gifts Redeemed', value: String(metrics.giftsRedeemed) },
    { label: 'Cancelled Orders', value: String(metrics.cancelledCount) },
  ];

  return (
    <div className="space-y-6">
      {subscription && <AccessCountdownTimer subscription={subscription} variant="banner" />}

      {/* Live Order Notifications — ALWAYS visible on the Home Screen */}
      {incomingOrders.length > 0 ? (
        <div className="bg-[#F3F9F5] border-2 border-[#2E6F4E] rounded-2xl p-4 sm:p-5 space-y-3 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="w-8 h-8 rounded-full bg-[#2E6F4E] text-white flex items-center justify-center shrink-0">
                <Bell className="w-4 h-4" />
              </span>
              <div>
                <h3 className="font-display text-base sm:text-lg font-semibold text-[#1B422E]">
                  {incomingOrders.length} New Order{incomingOrders.length === 1 ? '' : 's'} Waiting for Approval
                </h3>
                <p className="text-xs text-[#2E6F4E]">
                  Accepting an order immediately confirms it and auto-credits 1 stamp if eligible.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => playNotificationSound('order', true)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#23593D] hover:underline cursor-pointer"
              >
                <Volume2 className="w-3.5 h-3.5" />
                Test Sound
              </button>
              <button
                type="button"
                onClick={() => onNavigateTab('orders')}
                className="text-xs font-semibold text-[#23593D] underline cursor-pointer"
              >
                Open Orders Tab →
              </button>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {incomingOrders.slice(0, 6).map((ord) => (
              <div
                key={ord.id}
                className="bg-white border border-[#CFE4D7] rounded-xl p-3.5 flex flex-col justify-between gap-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#2C1E16] truncate">
                      {ord.orderNumber} · {ord.customerName}
                      {ord.customerUsername ? (
                        <span className="font-mono text-xs font-normal text-[#2E6F4E] ml-1.5">
                          @{ord.customerUsername}
                        </span>
                      ) : null}
                    </p>
                    <p className="text-xs text-[#8B654B] mt-0.5">
                      {ord.tableNumber ? `Table ${ord.tableNumber} · ` : ''}
                      {ord.orderType.replace('_', ' ')} · {ord.paymentMethod.toUpperCase()} ·{' '}
                      {formatDateTime(ord.createdAt)}
                    </p>
                    <p className="text-xs text-[#6B472E] mt-1.5 line-clamp-2">
                      {ord.items.map((i) => `${i.quantity}× ${i.name}`).join(', ')}
                    </p>
                  </div>
                  <span className="font-mono text-sm font-semibold text-[#2C1E16] tabular-nums shrink-0">
                    {formatMoney(ord.total, sym)}
                  </span>
                </div>
                <div className="flex items-center gap-2 pt-2 border-t border-[#F2EAE0]">
                  <button
                    type="button"
                    onClick={() => onAcceptOrder(ord)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-[#2E6F4E] text-white text-xs font-semibold hover:bg-[#23593D] cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                    Accept Order
                  </button>
                  <button
                    type="button"
                    onClick={() => onRejectOrder(ord)}
                    className="inline-flex items-center justify-center gap-1 py-2 px-3 rounded-lg border border-[#E7B8B2] text-[#9B3426] text-xs font-semibold hover:bg-[#FFF5F5] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                    Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="bg-white border border-[#E8DFD3] rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs text-[#4A2E1B] min-w-0">
            <Bell className="w-4 h-4 text-[#2E6F4E] shrink-0 mt-0.5" />
            <div>
              <p>
                <strong>Live Order Popups &amp; Sound Active:</strong> New orders and gift requests pop up right on this screen with an alert chime.
              </p>
              {deviceAlertStatus === 'denied' && (
                <p className="text-[11px] text-[#8B654B] mt-0.5">
                  Optional desktop OS notifications are muted in browser settings. In-app popups &amp; sound still work normally.
                </p>
              )}
              {deviceAlertStatus === 'iframe' && (
                <p className="text-[11px] text-[#8B654B] mt-0.5">
                  Desktop OS popups are paused inside this preview frame — in-app popups &amp; sound work right here.
                </p>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            {deviceAlertStatus === 'iframe' && typeof window !== 'undefined' && (
              <a
                href={window.location.href}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F3F9F5] border border-[#CFE4D7] text-[#23593D] text-xs font-semibold hover:bg-[#E8F3EC]"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Open in New Tab
              </a>
            )}
            {onEnableDeviceAlerts && !deviceAlertsEnabled && deviceAlertStatus === 'default' && (
              <button
                type="button"
                onClick={onEnableDeviceAlerts}
                className="px-3 py-1.5 rounded-lg bg-[#F3F9F5] border border-[#CFE4D7] text-[#23593D] text-xs font-semibold hover:bg-[#E8F3EC] cursor-pointer"
              >
                Enable Device Alerts
              </button>
            )}
            <button
              type="button"
              onClick={() => playNotificationSound('order', true)}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#2E6F4E] hover:underline cursor-pointer"
            >
              <Volume2 className="w-3.5 h-3.5" />
              Test Sound
            </button>
          </div>
        </div>
      )}

      {/* One-Tap Quick Actions for Daily Operations */}
      <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-7 gap-2.5">
        {(
          [
            { tab: 'pos', label: 'POS Billing', icon: Calculator },
            { tab: 'orders', label: 'Orders', icon: ShoppingBag },
            { tab: 'menu', label: 'Menu', icon: UtensilsCrossed },
            { tab: 'inventory', label: 'Inventory', icon: Boxes },
            { tab: 'staff', label: 'Staff', icon: Users },
            { tab: 'loyalty', label: 'Loyalty', icon: Award },
            { tab: 'qr', label: 'QR Codes', icon: QrCode },
          ] as const
        ).map(({ tab, label, icon: Icon }) => (
          <button
            key={tab}
            type="button"
            onClick={() => onNavigateTab(tab)}
            className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-white border border-[#E8DFD3] text-[#4A2E1B] hover:border-[#2E6F4E] hover:bg-[#F3F9F5] hover:text-[#1B422E] transition-colors text-xs font-semibold whitespace-nowrap cursor-pointer"
          >
            <Icon className="w-4 h-4 shrink-0" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {/* Pending Gift Redemption Requests on Home Screen */}
      {pendingGifts.length > 0 && (
        <div className="bg-[#FFF9F2] border border-[#EAD4BA] rounded-2xl p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#7A4419]">
              <Gift className="w-4 h-4" />
              {pendingGifts.length} Gift Redemption Request{pendingGifts.length === 1 ? '' : 's'}
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('loyalty')}
              className="text-xs font-semibold text-[#7A4419] underline cursor-pointer"
            >
              Open Loyalty →
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {pendingGifts.slice(0, 4).map((req) => (
              <div
                key={req.id}
                className="bg-white border border-[#EAD4BA] rounded-xl p-3 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#2C1E16] truncate">
                    @{req.customerUsername} wants {req.rewardTitle}
                  </p>
                  <p className="text-[11px] text-[#8B654B]">
                    Uses {req.stampsRequired} stamps · {formatDateTime(req.requestedAt)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onApproveGift(req)}
                  className="px-3 py-1.5 rounded-lg bg-[#4A2E1B] text-[#FAF6F0] text-xs font-semibold hover:bg-[#2C1E16] whitespace-nowrap cursor-pointer"
                >
                  Approve Gift
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Actionable Operational Alerts */}
      {(lowStockItems.length > 0 || pendingStamps.length > 0) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {pendingStamps.length > 0 && (
            <div className="bg-[#F3F9F5] border border-[#CFE4D7] rounded-xl p-4 flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-[#23593D]">
                  {pendingStamps.length} pending loyalty stamp request
                  {pendingStamps.length === 1 ? '' : 's'}
                </p>
                <p className="text-xs text-[#2E6F4E] mt-0.5">
                  Verify customer purchases to credit digital stamp cards.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigateTab('loyalty')}
                className="px-3.5 py-2 rounded-lg bg-[#2E6F4E] text-white text-xs font-semibold hover:bg-[#23593D] whitespace-nowrap cursor-pointer"
              >
                Review Stamps
              </button>
            </div>
          )}
          {lowStockItems.length > 0 && (
            <div className="bg-[#FFF9F2] border border-[#EAD4BA] rounded-xl p-4 flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-[#7A4419]">
                  {lowStockItems.length} ingredient{lowStockItems.length === 1 ? '' : 's'} below
                  reorder threshold
                </p>
                <p className="text-xs text-[#8B654B] mt-0.5 truncate max-w-sm">
                  {lowStockItems.map((i) => i.name).join(', ')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigateTab('inventory')}
                className="px-3.5 py-2 rounded-lg bg-[#4A2E1B] text-[#FAF6F0] text-xs font-semibold hover:bg-[#2C1E16] whitespace-nowrap cursor-pointer"
              >
                Restock
              </button>
            </div>
          )}
        </div>
      )}

      {/* 13 Complete Business KPI Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3.5">
        {kpiCards.map((card) => (
          <div
            key={card.label}
            className="bg-white border border-[#E8DFD3] rounded-xl p-4 flex flex-col justify-between"
          >
            <span className="text-xs text-[#8B654B]">{card.label}</span>
            <span
              className={`font-mono text-xl font-semibold mt-2 tabular-nums ${
                card.tone || 'text-[#2C1E16]'
              }`}
            >
              {card.value}
            </span>
          </div>
        ))}
      </div>

      {/* Chart + Recent Live Orders */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 bg-white border border-[#E8DFD3] rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="font-display text-lg font-semibold text-[#2C1E16]">
                Sales vs Expenses
              </h3>
              <p className="text-xs text-[#8B654B]">Daily financial pulse from live records</p>
            </div>
          </div>
          <div className="h-64 w-full">
            {chartData.length === 0 ? (
              <div className="h-full flex items-center justify-center text-sm text-[#8B654B]">
                Orders and expenses will chart here automatically.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#F2EAE0" />
                  <XAxis dataKey="date" tick={{ fontSize: 12, fill: '#8B654B' }} />
                  <YAxis tick={{ fontSize: 12, fill: '#8B654B' }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      borderColor: '#E8DFD3',
                      borderRadius: 10,
                      fontSize: 12,
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="sales"
                    name="Sales"
                    stroke="#2E6F4E"
                    fill="#2E6F4E"
                    fillOpacity={0.14}
                    strokeWidth={2}
                  />
                  <Area
                    type="monotone"
                    dataKey="expenses"
                    name="Expenses"
                    stroke="#7A5238"
                    fill="#7A5238"
                    fillOpacity={0.12}
                    strokeWidth={2}
                  />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="lg:col-span-5 bg-white border border-[#E8DFD3] rounded-xl p-5 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-display text-lg font-semibold text-[#2C1E16]">Recent Orders</h3>
            <button
              type="button"
              onClick={() => onNavigateTab('orders')}
              className="text-xs font-semibold text-[#2E6F4E] hover:underline cursor-pointer"
            >
              Manage all →
            </button>
          </div>
          <div className="divide-y divide-[#F2EAE0] flex-1">
            {orders
              .slice()
              .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
              .slice(0, 6)
              .map((ord) => (
                <div key={ord.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#2C1E16] truncate">
                      {ord.orderNumber} · {ord.customerName}
                    </p>
                    <p className="text-xs text-[#8B654B]">
                      {ord.status} · {ord.paymentMethod.toUpperCase()} ·{' '}
                      {formatDateTime(ord.createdAt)}
                    </p>
                  </div>
                  <span className="font-mono text-sm font-semibold text-[#2C1E16] tabular-nums shrink-0">
                    {formatMoney(ord.total, sym)}
                  </span>
                </div>
              ))}
          </div>
        </div>
      </div>
    </div>
  );
};
