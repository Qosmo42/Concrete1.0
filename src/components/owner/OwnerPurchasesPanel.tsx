import React, { useMemo, useState } from 'react';
import { Check, Plus, Search } from 'lucide-react';
import type { CafeSettings, InventoryItem, PurchaseRecord, Supplier } from '../../types/models';
import { patchDocument, recordPurchaseWithStock } from '../../services/database';
import { formatMoney } from '../../lib/formatters';

interface OwnerPurchasesPanelProps {
  cafeId: string;
  settings: CafeSettings;
  purchases: PurchaseRecord[];
  inventory: InventoryItem[];
  suppliers: Supplier[];
  onToast: (msg: string, type?: 'success' | 'error') => void;
}

export const OwnerPurchasesPanel: React.FC<OwnerPurchasesPanelProps> = ({
  cafeId,
  settings,
  purchases,
  inventory,
  suppliers,
  onToast,
}) => {
  const sym = settings.currencySymbol || '₹';
  const [supplierId, setSupplierId] = useState(suppliers[0]?.id || '');
  const [customSupplier, setCustomSupplier] = useState('');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [inventoryItemId, setInventoryItemId] = useState('');
  const [itemName, setItemName] = useState('');
  const [quantity, setQuantity] = useState('10');
  const [unit, setUnit] = useState('kg');
  const [unitCost, setUnitCost] = useState('100');
  const [paidAmount, setPaidAmount] = useState('0');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const [statusFilter, setStatusFilter] = useState<'all' | PurchaseRecord['paymentStatus']>('all');
  const [query, setQuery] = useState('');

  const totalAmount = Number(((Number(quantity) || 0) * (Number(unitCost) || 0)).toFixed(2));

  const handleSelectInventory = (id: string) => {
    setInventoryItemId(id);
    const inv = inventory.find((i) => i.id === id);
    if (inv) {
      setItemName(inv.name);
      setUnit(inv.unit);
      setUnitCost(String(inv.unitCost));
      if (inv.supplierId) setSupplierId(inv.supplierId);
    }
  };

  const handleSavePurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    const qty = Number(quantity) || 0;
    const cost = Number(unitCost) || 0;
    const paid = Math.min(totalAmount, Math.max(0, Number(paidAmount) || 0));
    const sup = suppliers.find((s) => s.id === supplierId);
    const resolvedSupplier = customSupplier.trim() || sup?.name || '';

    if (!resolvedSupplier || !itemName.trim() || qty <= 0 || totalAmount <= 0) {
      onToast('Enter supplier, item name, positive quantity, and unit cost.', 'error');
      return;
    }

    setBusy(true);
    try {
      const paymentStatus: PurchaseRecord['paymentStatus'] =
        paid >= totalAmount ? 'paid' : paid > 0 ? 'partial' : 'pending';

      await recordPurchaseWithStock(
        {
          cafeId,
          supplierId: customSupplier.trim() ? undefined : sup?.id,
          supplierName: resolvedSupplier,
          invoiceNumber: invoiceNumber.trim() || undefined,
          itemName: itemName.trim(),
          inventoryItemId: inventoryItemId || undefined,
          quantity: qty,
          unit: unit.trim() || 'pcs',
          unitCost: cost,
          totalAmount,
          paidAmount: paid,
          paymentStatus,
          date,
          note: note.trim() || undefined,
        },
        inventory,
        suppliers
      );

      setInvoiceNumber('');
      setInventoryItemId('');
      setItemName('');
      setPaidAmount('0');
      setNote('');
      onToast(
        inventoryItemId
          ? `Purchase saved & +${qty} ${unit} added to inventory automatically.`
          : `Purchase of ${formatMoney(totalAmount, sym)} recorded.`
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to save purchase', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSettleBalance = async (p: PurchaseRecord) => {
    await patchDocument('purchases', p.id, {
      paidAmount: p.totalAmount,
      paymentStatus: 'paid',
    });
    onToast(`Settled balance for invoice ${p.invoiceNumber || p.itemName}.`);
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return purchases
      .filter((p) => {
        if (statusFilter !== 'all' && p.paymentStatus !== statusFilter) return false;
        if (q) {
          const hay = `${p.supplierName} ${p.itemName} ${p.invoiceNumber || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [purchases, statusFilter, query]);

  const totalPurchases = purchases.reduce((s, p) => s + p.totalAmount, 0);
  const totalPaid = purchases.reduce((s, p) => s + p.paidAmount, 0);
  const totalDue = Math.max(0, totalPurchases - totalPaid);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-[#E8DFD3] rounded-xl p-4">
          <p className="text-xs text-[#8B654B]">Total Purchases</p>
          <p className="font-mono text-2xl font-semibold text-[#2C1E16] mt-1 tabular-nums">
            {formatMoney(totalPurchases, sym)}
          </p>
        </div>
        <div className="bg-white border border-[#E8DFD3] rounded-xl p-4">
          <p className="text-xs text-[#8B654B]">Paid to Suppliers</p>
          <p className="font-mono text-2xl font-semibold text-[#2E6F4E] mt-1 tabular-nums">
            {formatMoney(totalPaid, sym)}
          </p>
        </div>
        <div className="bg-white border border-[#E8DFD3] rounded-xl p-4">
          <p className="text-xs text-[#8B654B]">Balance Payable</p>
          <p className="font-mono text-2xl font-semibold text-[#9B3426] mt-1 tabular-nums">
            {formatMoney(totalDue, sym)}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* History Table */}
        <div className="xl:col-span-8 bg-white border border-[#E8DFD3] rounded-xl overflow-hidden">
          <div className="p-4 border-b border-[#E8DFD3] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {(['all', 'paid', 'partial', 'pending'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize cursor-pointer ${
                    statusFilter === st
                      ? 'bg-[#4A2E1B] text-[#FAF6F0]'
                      : 'bg-[#FAF6F0] text-[#6B472E]'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
            <div className="relative">
              <Search className="w-4 h-4 text-[#8B654B] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search supplier, item, invoice..."
                className="pl-9 pr-3 py-1.5 rounded-lg border border-[#E8DFD3] text-xs"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-[#E8DFD3] bg-[#FAF6F0] text-xs text-[#6B472E]">
                  <th className="py-3 px-4 font-semibold">Date & Invoice</th>
                  <th className="py-3 px-4 font-semibold">Supplier & Item</th>
                  <th className="py-3 px-4 font-semibold text-right">Qty</th>
                  <th className="py-3 px-4 font-semibold text-right">Total / Paid</th>
                  <th className="py-3 px-4 font-semibold text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F2EAE0]">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="p-8 text-center text-xs text-[#8B654B]">
                      No supplier purchases match your filter.
                    </td>
                  </tr>
                ) : (
                  filtered.map((p) => {
                    const due = Math.max(0, p.totalAmount - p.paidAmount);
                    return (
                      <tr key={p.id} className="hover:bg-[#FDFBF7]">
                        <td className="py-3 px-4">
                          <span className="font-mono text-xs text-[#2C1E16]">{p.date}</span>
                          <span className="block text-[11px] font-mono text-[#8B654B]">
                            {p.invoiceNumber || 'No Invoice #'}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          <p className="font-semibold text-xs text-[#2C1E16]">{p.itemName}</p>
                          <p className="text-[11px] text-[#6B472E]">{p.supplierName}</p>
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">
                          {p.quantity} {p.unit}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">
                          <span className="font-semibold text-[#2C1E16]">
                            {formatMoney(p.totalAmount, sym)}
                          </span>
                          <span className="block text-[11px] text-[#8B654B]">
                            Paid {formatMoney(p.paidAmount, sym)}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right">
                          {due > 0 ? (
                            <button
                              type="button"
                              onClick={() => handleSettleBalance(p)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#2E6F4E] text-white text-[11px] font-semibold hover:bg-[#23593D] cursor-pointer"
                            >
                              <Check className="w-3 h-3" />
                              Pay {formatMoney(due, sym)}
                            </button>
                          ) : (
                            <span className="text-xs font-semibold text-[#2E6F4E]">Paid</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* New Purchase Form */}
        <form
          onSubmit={handleSavePurchase}
          className="xl:col-span-4 bg-white border border-[#E8DFD3] rounded-xl p-5 space-y-3"
        >
          <h3 className="font-display text-lg font-semibold text-[#2C1E16]">
            Record Supplier Purchase
          </h3>
          <p className="text-xs text-[#8B654B]">
            Linking an inventory item automatically updates its stock and supplier payable balance.
          </p>

          <div>
            <label className="block text-xs font-semibold text-[#6B472E] mb-1">
              Link Raw Material (optional)
            </label>
            <select
              value={inventoryItemId}
              onChange={(e) => handleSelectInventory(e.target.value)}
              className="w-full rounded-lg border border-[#E8DFD3] px-3 py-2 text-xs bg-white"
            >
              <option value="">Custom purchase item...</option>
              {inventory.map((inv) => (
                <option key={inv.id} value={inv.id}>
                  {inv.name} ({inv.currentStock} {inv.unit})
                </option>
              ))}
            </select>
          </div>

          <input
            type="text"
            required
            value={itemName}
            onChange={(e) => setItemName(e.target.value)}
            placeholder="Purchased item name *"
            className="w-full rounded-lg border border-[#E8DFD3] px-3 py-2 text-xs"
          />

          <div className="grid grid-cols-2 gap-2">
            <select
              value={supplierId}
              onChange={(e) => setSupplierId(e.target.value)}
              className="rounded-lg border border-[#E8DFD3] px-2.5 py-2 text-xs bg-white"
            >
              <option value="">Choose supplier...</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={customSupplier}
              onChange={(e) => setCustomSupplier(e.target.value)}
              placeholder="Or type new supplier"
              className="rounded-lg border border-[#E8DFD3] px-2.5 py-2 text-xs"
            />
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block text-[11px] text-[#6B472E] mb-0.5">Qty</label>
              <input
                type="number"
                required
                min={0.01}
                step="any"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="w-full rounded-lg border border-[#E8DFD3] px-2 py-1.5 text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[#6B472E] mb-0.5">Unit</label>
              <input
                type="text"
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                className="w-full rounded-lg border border-[#E8DFD3] px-2 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[#6B472E] mb-0.5">Cost/{unit}</label>
              <input
                type="number"
                required
                min={0}
                step="any"
                value={unitCost}
                onChange={(e) => setUnitCost(e.target.value)}
                className="w-full rounded-lg border border-[#E8DFD3] px-2 py-1.5 text-xs font-mono"
              />
            </div>
          </div>

          <div className="bg-[#FAF6F0] border border-[#E8DFD3] rounded-lg px-3 py-2 flex items-center justify-between text-xs">
            <span className="text-[#6B472E]">Calculated Total</span>
            <span className="font-mono font-semibold text-[#2C1E16] tabular-nums">
              {formatMoney(totalAmount, sym)}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] text-[#6B472E] mb-0.5">Paid Now ({sym})</label>
              <input
                type="number"
                min={0}
                max={totalAmount}
                step="0.01"
                value={paidAmount}
                onChange={(e) => setPaidAmount(e.target.value)}
                className="w-full rounded-lg border border-[#E8DFD3] px-2.5 py-1.5 text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[#6B472E] mb-0.5">Invoice #</label>
              <input
                type="text"
                value={invoiceNumber}
                onChange={(e) => setInvoiceNumber(e.target.value)}
                placeholder="INV-104"
                className="w-full rounded-lg border border-[#E8DFD3] px-2.5 py-1.5 text-xs font-mono"
              />
            </div>
          </div>

          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="w-full rounded-lg border border-[#E8DFD3] px-3 py-2 text-xs font-mono"
          />

          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Delivery note (optional)"
            className="w-full rounded-lg border border-[#E8DFD3] px-3 py-2 text-xs"
          />

          <button
            type="submit"
            disabled={busy}
            className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-[#4A2E1B] text-[#FAF6F0] text-xs font-semibold hover:bg-[#2C1E16] disabled:opacity-60 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Save Purchase
          </button>
        </form>
      </div>
    </div>
  );
};
