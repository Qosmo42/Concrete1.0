import React, { useMemo, useState } from 'react';
import { Download, Printer, Search, Send } from 'lucide-react';
import type {
  Cafe,
  CafeSettings,
  InventoryItem,
  MenuItem,
  Order,
  OrderStatus,
} from '../../types/models';
import { patchDocument, updateOrderStatus } from '../../services/database';
import {
  downloadOrderBillPdf,
  formatDateTime,
  formatMoney,
} from '../../lib/formatters';
import { printKotSmart } from '../../lib/printer';

interface OwnerOrdersPanelProps {
  cafe: Cafe;
  settings: CafeSettings;
  orders: Order[];
  menuItems: MenuItem[];
  inventory: InventoryItem[];
  onToast: (msg: string, type?: 'success' | 'error') => void;
}

const ALL_STATUSES: ('All' | OrderStatus)[] = [
  'All',
  'Received',
  'Accepted',
  'Preparing',
  'Ready',
  'Completed',
  'Cancelled',
];

export const OwnerOrdersPanel: React.FC<OwnerOrdersPanelProps> = ({
  cafe,
  settings,
  orders,
  menuItems,
  inventory,
  onToast,
}) => {
  const [statusFilter, setStatusFilter] = useState<'All' | OrderStatus>('All');
  const [query, setQuery] = useState('');
  const [cancelWindow, setCancelWindow] = useState(String(settings.cancellationWindowMinutes || 10));
  const [busyId, setBusyId] = useState<string | null>(null);
  const [optimisticStatuses, setOptimisticStatuses] = useState<Record<string, OrderStatus>>({});
  const sym = settings.currencySymbol || '₹';

  const mergedOrders = useMemo(
    () =>
      orders.map((o) =>
        optimisticStatuses[o.id] ? { ...o, status: optimisticStatuses[o.id] } : o
      ),
    [orders, optimisticStatuses]
  );

  const sortedOrders = useMemo(() => {
    const q = query.trim().toLowerCase();
    return mergedOrders
      .filter((o) => {
        if (statusFilter !== 'All' && o.status !== statusFilter) return false;
        if (q) {
          const hay = `${o.orderNumber} ${o.customerName} ${o.customerUsername || ''} ${o.tableNumber || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [mergedOrders, statusFilter, query]);

  const liveOrders = sortedOrders.filter(
    (o) => o.status !== 'Completed' && o.status !== 'Cancelled'
  );

  const handleStatusChange = async (order: Order, next: OrderStatus) => {
    // Instant optimistic UI feedback
    setOptimisticStatuses((prev) => ({ ...prev, [order.id]: next }));
    setBusyId(order.id);
    const willAutoStamp =
      (next === 'Accepted' || next === 'Preparing' || next === 'Ready' || next === 'Completed') &&
      !order.stampApproved &&
      Boolean(order.customerId || order.customerUsername) &&
      order.total >= (settings.minPurchaseForStamp || 0);
    try {
      await updateOrderStatus(
        order,
        next,
        settings.autoDeductInventory ? menuItems : undefined,
        settings.autoDeductInventory ? inventory : undefined,
        settings.minPurchaseForStamp || 0
      );
      onToast(
        `Order ${order.orderNumber} → ${next}${willAutoStamp ? ' · +1 Stamp auto-added!' : ''}`
      );
    } catch (err) {
      setOptimisticStatuses((prev) => {
        const copy = { ...prev };
        delete copy[order.id];
        return copy;
      });
      onToast(err instanceof Error ? err.message : 'Status update failed', 'error');
    } finally {
      setOptimisticStatuses((prev) => {
        const copy = { ...prev };
        delete copy[order.id];
        return copy;
      });
      setBusyId(null);
    }
  };

  const handleSaveCancelWindow = async () => {
    const mins = Math.max(0, Number(cancelWindow) || 0);
    await patchDocument('cafeSettings', settings.id, {
      cancellationWindowMinutes: mins,
    });
    onToast(`Customer cancellation window set to ${mins} minutes.`);
  };

  const handleSendToKot = async (order: Order) => {
    setBusyId(order.id);
    try {
      const [, printMethod] = await Promise.all([
        patchDocument('orders', order.id, {
          kotSent: true,
          kotStatus: order.kotStatus || 'new',
        }),
        printKotSmart(order, cafe, settings.printerMode),
      ]);
      onToast(
        `Sent ${order.orderNumber} to KOT (${printMethod === 'pdf' ? 'PDF preview' : `printed via ${printMethod.toUpperCase()}`}).`
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to send KOT', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const nextActionFor = (status: OrderStatus): { label: string; next: OrderStatus } | null => {
    switch (status) {
      case 'Received':
        return { label: 'Accept Order', next: 'Accepted' };
      case 'Accepted':
        return { label: 'Start Preparing', next: 'Preparing' };
      case 'Preparing':
        return { label: 'Mark Ready', next: 'Ready' };
      case 'Ready':
        return { label: 'Complete Order', next: 'Completed' };
      default:
        return null;
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Toolbar: Filter + Search + Cancellation Window Config */}
      <div className="bg-white border border-[#E8DFD3] rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          {ALL_STATUSES.map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                statusFilter === st
                  ? 'bg-[#4A2E1B] text-[#FAF6F0]'
                  : 'bg-[#FAF6F0] text-[#6B472E] hover:bg-[#F2EAE0]'
              }`}
            >
              {st}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-[#8B654B] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search order #, guest, table..."
              className="pl-9 pr-3 py-1.5 rounded-lg border border-[#E8DFD3] text-xs focus:outline-none focus:border-[#4A2E1B]"
            />
          </div>
          <div className="flex items-center gap-1.5 text-xs text-[#6B472E]">
            <label htmlFor="cancel-window">Cancel window (min):</label>
            <input
              id="cancel-window"
              type="number"
              min={0}
              max={60}
              value={cancelWindow}
              onChange={(e) => setCancelWindow(e.target.value)}
              className="w-16 rounded-lg border border-[#E8DFD3] px-2 py-1 text-xs font-mono tabular-nums"
            />
            <button
              type="button"
              onClick={handleSaveCancelWindow}
              className="px-2.5 py-1.5 rounded-lg bg-[#F2EAE0] text-[#4A2E1B] font-semibold hover:bg-[#E8DFD3] cursor-pointer"
            >
              Save
            </button>
          </div>
        </div>
      </div>

      {/* Live Kitchen & Counter Queue */}
      {liveOrders.length > 0 && (
        <div>
          <h3 className="font-display text-lg font-semibold text-[#2C1E16] mb-3">
            Live Active Orders ({liveOrders.length})
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {liveOrders.map((ord) => {
              const primary = nextActionFor(ord.status);
              return (
                <div
                  key={ord.id}
                  className="bg-white border border-[#E8DFD3] rounded-xl p-4 flex flex-col justify-between gap-4"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-[#F2EAE0]">
                      <div>
                        <p className="font-mono text-sm font-semibold text-[#2C1E16]">
                          {ord.orderNumber}
                        </p>
                        <p className="text-xs text-[#6B472E] mt-0.5">
                          {ord.customerName}
                          {ord.customerUsername ? (
                            <span className="font-mono text-[#2E6F4E]"> (@{ord.customerUsername})</span>
                          ) : null}
                          {ord.stampApproved && (
                            <span className="ml-1.5 text-[#2E6F4E] font-semibold">· Auto-stamped</span>
                          )}
                        </p>
                      </div>
                      <span className="text-xs font-semibold text-[#2E6F4E]">{ord.status}</span>
                    </div>

                    <div className="py-2 text-xs text-[#8B654B] flex items-center justify-between">
                      <span>
                        {ord.orderType.replace('_', ' ').toUpperCase()}
                        {ord.tableNumber ? ` · Table ${ord.tableNumber}` : ''}
                      </span>
                      <span className="font-mono">{formatDateTime(ord.createdAt)}</span>
                    </div>

                    <ul className="space-y-1.5 text-sm border-t border-[#F2EAE0] pt-2.5">
                      {ord.items.map((item, idx) => (
                        <li key={idx} className="flex items-start justify-between gap-2">
                          <span className="text-[#2C1E16]">
                            <strong className="font-mono">{item.quantity}×</strong> {item.name}
                            {item.selectedCustomisations.length > 0 && (
                              <span className="block text-xs text-[#8B654B]">
                                {item.selectedCustomisations.map((c) => c.optionLabel).join(', ')}
                              </span>
                            )}
                          </span>
                          <span className="font-mono text-xs tabular-nums text-[#6B472E]">
                            {formatMoney(item.lineTotal, sym)}
                          </span>
                        </li>
                      ))}
                    </ul>

                    {ord.specialInstructions && (
                      <p className="mt-2.5 text-xs italic text-[#7A5238] bg-[#FAF6F0] rounded-lg px-2.5 py-1.5">
                        Note: {ord.specialInstructions}
                      </p>
                    )}
                  </div>

                  <div className="pt-3 border-t border-[#F2EAE0] space-y-2.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[#6B472E]">
                        {ord.paymentMethod.toUpperCase()} · {ord.paymentStatus}
                      </span>
                      <span className="font-mono text-sm font-semibold text-[#2C1E16] tabular-nums">
                        {formatMoney(ord.total, sym)}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {primary && (
                        <button
                          type="button"
                          disabled={busyId === ord.id}
                          onClick={() => handleStatusChange(ord, primary.next)}
                          className="flex-1 py-2 px-3 rounded-lg bg-[#2E6F4E] text-white text-xs font-semibold hover:bg-[#23593D] disabled:opacity-60 cursor-pointer"
                        >
                          {primary.label}
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busyId === ord.id}
                        onClick={() => handleSendToKot(ord)}
                        title={ord.kotSent ? 'Reprint Thermal KOT' : 'Send to Kitchen KOT'}
                        className="inline-flex items-center gap-1 py-2 px-2.5 rounded-lg border border-[#CFE4D7] bg-[#F3F9F5] text-[#23593D] text-xs font-semibold hover:bg-[#E8F3EC] cursor-pointer"
                      >
                        <Send className="w-3.5 h-3.5" />
                        {ord.kotSent ? 'KOT' : 'Send KOT'}
                      </button>
                      <button
                        type="button"
                        disabled={busyId === ord.id}
                        onClick={() => handleStatusChange(ord, 'Cancelled')}
                        className="py-2 px-2.5 rounded-lg border border-[#E7B8B2] text-[#9B3426] text-xs font-semibold hover:bg-[#FFF5F5] cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => downloadOrderBillPdf(ord, cafe, settings)}
                        aria-label="Download Bill PDF"
                        className="p-2 rounded-lg border border-[#E8DFD3] text-[#4A2E1B] hover:bg-[#FAF6F0] cursor-pointer"
                      >
                        <Download className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Full Order History Table */}
      <div className="bg-white border border-[#E8DFD3] rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E8DFD3] flex items-center justify-between">
          <h3 className="font-display text-lg font-semibold text-[#2C1E16]">
            Order History ({sortedOrders.length})
          </h3>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E8DFD3] text-xs font-semibold text-[#4A2E1B] hover:bg-[#FAF6F0] cursor-pointer no-print"
          >
            <Printer className="w-3.5 h-3.5" />
            Print Register
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-[#E8DFD3] bg-[#FAF6F0] text-xs text-[#6B472E]">
                <th className="py-3 px-4 font-semibold">Order</th>
                <th className="py-3 px-4 font-semibold">Customer</th>
                <th className="py-3 px-4 font-semibold">Type</th>
                <th className="py-3 px-4 font-semibold">Status</th>
                <th className="py-3 px-4 font-semibold">Payment</th>
                <th className="py-3 px-4 font-semibold text-right">Total</th>
                <th className="py-3 px-4 font-semibold text-right">Bill</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F2EAE0]">
              {sortedOrders.map((ord) => (
                <tr key={ord.id} className="hover:bg-[#FDFBF7]">
                  <td className="py-3 px-4">
                    <span className="font-mono font-semibold text-[#2C1E16]">
                      {ord.orderNumber}
                    </span>
                    <span className="block text-xs text-[#8B654B]">
                      {formatDateTime(ord.createdAt)}
                    </span>
                  </td>
                  <td className="py-3 px-4">
                    <span className="font-medium text-[#2C1E16]">{ord.customerName}</span>
                    <span className="block text-xs font-mono text-[#8B654B]">
                      {ord.customerUsername ? `@${ord.customerUsername}` : 'Guest'}
                      {ord.stampApproved ? ' · ★ Stamped' : ''}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-xs text-[#6B472E]">
                    {ord.orderType.replace('_', ' ')}
                    {ord.tableNumber ? ` · ${ord.tableNumber}` : ''}
                  </td>
                  <td className="py-3 px-4">
                    <select
                      value={ord.status}
                      disabled={busyId === ord.id}
                      onChange={(e) => handleStatusChange(ord, e.target.value as OrderStatus)}
                      className="rounded-lg border border-[#E8DFD3] bg-white px-2.5 py-1 text-xs font-medium text-[#2C1E16]"
                    >
                      {ALL_STATUSES.filter((s) => s !== 'All').map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="py-3 px-4 text-xs text-[#6B472E]">
                    {ord.paymentMethod.toUpperCase()} · {ord.paymentStatus}
                  </td>
                  <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums">
                    {formatMoney(ord.total, sym)}
                  </td>
                  <td className="py-3 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => downloadOrderBillPdf(ord, cafe, settings)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E8DFD3] text-xs font-semibold text-[#4A2E1B] hover:bg-[#FAF6F0] cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Bill PDF
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
