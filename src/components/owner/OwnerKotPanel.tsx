import React, { useEffect, useMemo, useState } from 'react';
import { Download, Printer, Settings } from 'lucide-react';
import type { Cafe, CafeSettings, KotStatus, Order } from '../../types/models';
import { patchDocument } from '../../services/database';
import { downloadOrderBillPdf, formatDateTime } from '../../lib/formatters';
import { printKotSmart, subscribePrinterState, type ActivePrinterState } from '../../lib/printer';

interface OwnerKotPanelProps {
  cafe: Cafe;
  settings: CafeSettings;
  orders: Order[];
  onOpenPrinterSettings: () => void;
  onToast: (msg: string, type?: 'success' | 'error') => void;
}

const KOT_COLUMNS: { id: KotStatus; title: string; next?: KotStatus; actionLabel?: string }[] = [
  { id: 'new', title: 'New Tickets', next: 'preparing', actionLabel: 'Start Preparing' },
  { id: 'preparing', title: 'Preparing', next: 'ready', actionLabel: 'Mark Ready' },
  { id: 'ready', title: 'Ready to Serve', next: 'served', actionLabel: 'Mark Served' },
  { id: 'served', title: 'Served' },
];

export const OwnerKotPanel: React.FC<OwnerKotPanelProps> = ({
  cafe,
  settings,
  orders,
  onOpenPrinterSettings,
  onToast,
}) => {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [showServed, setShowServed] = useState(false);
  const [optimisticKot, setOptimisticKot] = useState<Record<string, KotStatus>>({});
  const [printerState, setPrinterState] = useState<ActivePrinterState>({
    mode: 'none',
    deviceName: '',
    connected: false,
  });

  useEffect(() => subscribePrinterState(setPrinterState), []);

  const kotOrders = useMemo(
    () =>
      orders
        .filter((o) => o.kotSent && o.status !== 'Cancelled')
        .map((o) => (optimisticKot[o.id] ? { ...o, kotStatus: optimisticKot[o.id] } : o))
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    [orders, optimisticKot]
  );

  const handleTransition = async (order: Order, nextStatus: KotStatus) => {
    setOptimisticKot((prev) => ({ ...prev, [order.id]: nextStatus }));
    setBusyId(order.id);
    try {
      const orderStatusMap: Record<KotStatus, Order['status']> = {
        new: 'Accepted',
        preparing: 'Preparing',
        ready: 'Ready',
        served: 'Completed',
      };
      await patchDocument('orders', order.id, {
        kotStatus: nextStatus,
        status: orderStatusMap[nextStatus],
      });
      onToast(`KOT ${order.kotNumber || order.orderNumber} → ${nextStatus}.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to update KOT status', 'error');
    } finally {
      setOptimisticKot((prev) => {
        const copy = { ...prev };
        delete copy[order.id];
        return copy;
      });
      setBusyId(null);
    }
  };

  const handlePrint = async (ord: Order) => {
    const method = await printKotSmart(ord, cafe, settings.printerMode);
    if (method === 'pdf') {
      onToast('Downloaded 58mm thermal KOT PDF.');
    } else {
      onToast(`Printed KOT on ${method.toUpperCase()} printer.`);
    }
  };

  const printerLabel = printerState.connected
    ? `Connected (${printerState.mode.toUpperCase()}: ${printerState.deviceName})`
    : settings.printerMode === 'bluetooth'
    ? 'Bluetooth Printer (Not Paired)'
    : settings.printerMode === 'usb'
    ? 'USB Printer (Not Paired)'
    : 'No Thermal Printer (PDF Preview)';

  const visibleColumns = showServed ? KOT_COLUMNS : KOT_COLUMNS.slice(0, 3);

  return (
    <div className="space-y-5">
      {/* Printer Mode Bar */}
      <div className="bg-white border border-[#E8DFD3] rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-lg font-semibold text-[#2C1E16]">
            Kitchen Order Ticket (KOT) Queue
          </h3>
          <p className="text-xs text-[#6B472E]">
            Active Printer: <strong>{printerLabel}</strong>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#6B472E] cursor-pointer">
            <input
              type="checkbox"
              checked={showServed}
              onChange={(e) => setShowServed(e.target.checked)}
              className="accent-[#2E6F4E]"
            />
            Show Served
          </label>
          <button
            type="button"
            onClick={onOpenPrinterSettings}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#E8DFD3] text-xs font-semibold text-[#4A2E1B] hover:bg-[#FAF6F0] cursor-pointer"
          >
            <Settings className="w-3.5 h-3.5" />
            Printer Setup
          </button>
        </div>
      </div>

      {/* Kitchen Columns */}
      <div
        className={`grid grid-cols-1 ${
          showServed ? 'lg:grid-cols-4' : 'lg:grid-cols-3'
        } gap-4 items-start`}
      >
        {visibleColumns.map((col) => {
          const items = kotOrders.filter((o) => (o.kotStatus || 'new') === col.id);
          return (
            <div key={col.id} className="bg-white border border-[#E8DFD3] rounded-xl overflow-hidden">
              <div className="px-4 py-3 bg-[#FAF6F0] border-b border-[#E8DFD3] flex items-center justify-between">
                <h4 className="text-xs font-semibold uppercase tracking-wide text-[#4A2E1B]">
                  {col.title}
                </h4>
                <span className="font-mono text-xs font-semibold text-[#2E6F4E] tabular-nums">
                  {items.length}
                </span>
              </div>

              <div className="p-3 space-y-3 min-h-[160px]">
                {items.length === 0 ? (
                  <p className="py-8 text-center text-xs text-[#A08672]">No tickets</p>
                ) : (
                  items.map((ord) => (
                    <div
                      key={ord.id}
                      className="rounded-xl border border-[#E8DFD3] bg-[#FDFBF7] p-3.5 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2 border-b border-[#F2EAE0] pb-2">
                        <div>
                          <p className="font-mono text-sm font-semibold text-[#2C1E16]">
                            {ord.kotNumber || ord.orderNumber}
                          </p>
                          <p className="text-[11px] text-[#8B654B]">
                            {ord.orderNumber} · {ord.orderType.replace('_', ' ').toUpperCase()}
                            {ord.tableNumber ? ` · T${ord.tableNumber}` : ''}
                          </p>
                        </div>
                        <span className="font-mono text-[11px] text-[#6B472E]">
                          {formatDateTime(ord.createdAt).split(',')[1] || formatDateTime(ord.createdAt)}
                        </span>
                      </div>

                      <ul className="space-y-1.5 text-xs">
                        {ord.items.map((item, idx) => (
                          <li key={idx} className="text-[#2C1E16]">
                            <span className="font-mono font-semibold">{item.quantity}×</span>{' '}
                            {item.name}
                            {item.portion ? (
                              <span className="text-[#7A5238] font-semibold">
                                {' '}
                                ({item.portion.toUpperCase()})
                              </span>
                            ) : null}
                            {item.selectedCustomisations?.length > 0 && (
                              <span className="block text-[11px] text-[#8B654B] pl-4">
                                {item.selectedCustomisations.map((c) => c.optionLabel).join(', ')}
                              </span>
                            )}
                            {item.specialInstructions && (
                              <span className="block text-[11px] italic text-[#9B3426] pl-4">
                                {item.specialInstructions}
                              </span>
                            )}
                          </li>
                        ))}
                      </ul>

                      {ord.specialInstructions && (
                        <p className="text-[11px] italic bg-[#FFF9F2] border border-[#EAD4BA] rounded-lg px-2 py-1 text-[#7A4419]">
                          Order Note: {ord.specialInstructions}
                        </p>
                      )}

                      <div className="pt-2 border-t border-[#F2EAE0] flex items-center gap-1.5">
                        {col.next && col.actionLabel && (
                          <button
                            type="button"
                            disabled={busyId === ord.id}
                            onClick={() => handleTransition(ord, col.next!)}
                            className="flex-1 py-1.5 px-2 rounded-lg bg-[#2E6F4E] text-white text-xs font-semibold hover:bg-[#23593D] disabled:opacity-50 cursor-pointer"
                          >
                            {col.actionLabel}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handlePrint(ord)}
                          aria-label="Print thermal KOT"
                          title="Print 58mm Thermal KOT"
                          className="p-1.5 rounded-lg border border-[#E8DFD3] bg-white text-[#4A2E1B] hover:bg-[#FAF6F0] cursor-pointer"
                        >
                          <Printer className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => downloadOrderBillPdf(ord, cafe, settings)}
                          aria-label="Download bill PDF"
                          title="Download Customer Bill PDF"
                          className="p-1.5 rounded-lg border border-[#E8DFD3] bg-white text-[#2E6F4E] hover:bg-[#F3F9F5] cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
