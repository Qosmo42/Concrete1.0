import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Minus,
  Plus,
  Printer,
  Search,
  Send,
  Trash2,
} from 'lucide-react';
import type {
  Cafe,
  CafeSettings,
  MenuCategory,
  MenuItem,
  Order,
  OrderItem,
  OrderType,
  PaymentMethod,
  PaymentStatus,
} from '../../types/models';
import {
  findOrCreateCustomerByUsername,
  isValidUsernameWithDigits,
  normalizeUsername,
  placeCustomerOrder,
} from '../../services/database';
import {
  downloadOrderBillPdf,
  formatDateTime,
  formatMoney,
} from '../../lib/formatters';
import { printKotSmart } from '../../lib/printer';
import { VegIndicator } from '../common/VegIndicator';

interface OwnerPosPanelProps {
  cafe: Cafe;
  settings: CafeSettings;
  categories: MenuCategory[];
  menuItems: MenuItem[];
  orders: Order[];
  onToast: (msg: string, type?: 'success' | 'error') => void;
}

export const OwnerPosPanel: React.FC<OwnerPosPanelProps> = ({
  cafe,
  settings,
  categories,
  menuItems,
  orders,
  onToast,
}) => {
  const sym = settings.currencySymbol || '₹';
  const [selectedCat, setSelectedCat] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [cart, setCart] = useState<OrderItem[]>([]);

  // Counter Guest & Billing Options
  const [username, setUsername] = useState('');
  const [customerName, setCustomerName] = useState('Walk-in Guest');
  const [orderType, setOrderType] = useState<OrderType>('dine_in');
  const [tableNumber, setTableNumber] = useState('');
  const [applyGst, setApplyGst] = useState(Boolean(settings.gstEnabled));
  const [discountType, setDiscountType] = useState<'flat' | 'percent'>('flat');
  const [discountValue, setDiscountValue] = useState('0');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus>('paid');
  const [orderNote, setOrderNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [lastCreated, setLastCreated] = useState<Order | null>(null);

  const visibleDishes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return menuItems.filter((item) => {
      if (!item.available) return false;
      if (selectedCat !== 'all' && item.categoryId !== selectedCat) return false;
      if (q && !item.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [menuItems, selectedCat, searchQuery]);

  const posHistory = useMemo(
    () =>
      orders
        .filter((o) => o.source === 'pos')
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, 12),
    [orders]
  );

  const addDishToBill = (dish: MenuItem, portion?: 'half' | 'full') => {
    const unitPrice =
      portion === 'half' && dish.halfPrice
        ? dish.halfPrice
        : portion === 'full' && dish.fullPrice
        ? dish.fullPrice
        : dish.price;
    const unitCost =
      portion === 'half' && dish.halfCostPrice !== undefined
        ? dish.halfCostPrice
        : portion === 'full' && dish.fullCostPrice !== undefined
        ? dish.fullCostPrice
        : dish.costPrice;
    const unitProfit =
      portion === 'half' && dish.halfProfit !== undefined
        ? dish.halfProfit
        : portion === 'full' && dish.fullProfit !== undefined
        ? dish.fullProfit
        : dish.profitPerUnit;

    setCart((prev) => {
      const idx = prev.findIndex(
        (i) => i.menuItemId === dish.id && (i.portion || undefined) === portion
      );
      if (idx >= 0) {
        const next = [...prev];
        const qty = next[idx].quantity + 1;
        next[idx] = {
          ...next[idx],
          quantity: qty,
          lineTotal: Number((unitPrice * qty).toFixed(2)),
        };
        return next;
      }
      return [
        ...prev,
        {
          menuItemId: dish.id,
          name: dish.name,
          basePrice: unitPrice,
          unitCost,
          unitProfit,
          portion,
          quantity: 1,
          isVeg: dish.isVeg,
          imageUrl: dish.imageUrl,
          selectedCustomisations: [],
          selectedAddOns: [],
          lineTotal: unitPrice,
        },
      ];
    });
  };

  const updateQty = (index: number, delta: number) => {
    setCart((prev) =>
      prev
        .map((item, i) => {
          if (i !== index) return item;
          const nextQty = item.quantity + delta;
          if (nextQty <= 0) return null;
          return {
            ...item,
            quantity: nextQty,
            lineTotal: Number((item.basePrice * nextQty).toFixed(2)),
          };
        })
        .filter(Boolean) as OrderItem[]
    );
  };

  const subtotal = cart.reduce((s, i) => s + i.lineTotal, 0);
  const numericDiscount = Math.max(0, Number(discountValue) || 0);
  const discountAmount = Number(
    Math.min(
      subtotal,
      discountType === 'percent' ? (subtotal * numericDiscount) / 100 : numericDiscount
    ).toFixed(2)
  );
  const taxableBase = Math.max(0, subtotal - discountAmount);
  const taxAmount = applyGst ? Number(((taxableBase * (settings.taxPercent || 5)) / 100).toFixed(2)) : 0;
  const serviceChargeAmount = Number(
    ((taxableBase * (settings.serviceChargePercent || 0)) / 100).toFixed(2)
  );
  const total = Number((taxableBase + taxAmount + serviceChargeAmount).toFixed(2));

  const handleCreateBill = async (sendKot: boolean) => {
    if (cart.length === 0) {
      onToast('Add at least one dish to create a POS bill.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      let customerId: string | undefined;
      let cleanUsername: string | undefined;
      if (username.trim()) {
        cleanUsername = normalizeUsername(username);
        if (!isValidUsernameWithDigits(cleanUsername)) {
          onToast('Username must include both letters and numbers (e.g. rahul42).', 'error');
          setSubmitting(false);
          return;
        }
        const profile = await findOrCreateCustomerByUsername({
          username: cleanUsername,
          name: customerName.trim() || cleanUsername,
          cafeId: cafe.id,
        });
        customerId = profile.id;
      }

      const created = await placeCustomerOrder({
        cafeId: cafe.id,
        source: 'pos',
        customerId,
        customerUsername: cleanUsername,
        customerName: customerName.trim() || 'Walk-in Guest',
        customerMobile: '',
        orderType,
        tableNumber: orderType === 'dine_in' ? tableNumber.trim() || undefined : undefined,
        items: cart,
        subtotal,
        discountAmount,
        taxAmount,
        serviceChargeAmount,
        deliveryFee: 0,
        total,
        paymentMethod,
        paymentStatus,
        status: sendKot ? 'Preparing' : 'Completed',
        kotSent: sendKot,
        kotStatus: sendKot ? 'new' : 'served',
        specialInstructions: orderNote.trim() || undefined,
      });

      setLastCreated(created);
      setCart([]);
      setDiscountValue('0');
      setOrderNote('');
      setTableNumber('');
      setUsername('');
      setCustomerName('Walk-in Guest');
      onToast(
        sendKot
          ? `POS Bill ${created.orderNumber} created & sent to Kitchen (${created.kotNumber}).`
          : `POS Bill ${created.orderNumber} created (${formatMoney(created.total, sym)}).`
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to create POS bill', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {lastCreated && (
        <div className="bg-[#F3F9F5] border border-[#CFE4D7] rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="w-5 h-5 text-[#2E6F4E] shrink-0" />
            <div className="text-xs sm:text-sm">
              <p className="font-semibold text-[#23593D]">
                Bill {lastCreated.orderNumber} saved ({formatMoney(lastCreated.total, sym)})
              </p>
              <p className="text-[#2E6F4E]">
                {lastCreated.paymentMethod.toUpperCase()} · {lastCreated.paymentStatus}
                {lastCreated.kotSent ? ` · KOT ${lastCreated.kotNumber} queued` : ''}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => downloadOrderBillPdf(lastCreated, cafe, settings)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-[#CFE4D7] text-[#23593D] text-xs font-semibold hover:bg-[#E8F3EC] cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Bill PDF
            </button>
            <button
              type="button"
              onClick={() => printKotSmart(lastCreated, cafe, settings.printerMode)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#2E6F4E] text-white text-xs font-semibold hover:bg-[#23593D] cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              Print KOT
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Left: Fast Counter Menu Picker */}
        <div className="xl:col-span-7 space-y-4">
          <div className="bg-white border border-[#E8DFD3] rounded-xl p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[#8B654B] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search dishes for counter billing..."
                  className="w-full pl-9 pr-3 py-2 rounded-lg border border-[#E8DFD3] text-sm focus:outline-none focus:border-[#4A2E1B]"
                />
              </div>
              <span className="text-xs text-[#8B654B] whitespace-nowrap">
                {visibleDishes.length} available items
              </span>
            </div>
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
              <button
                type="button"
                onClick={() => setSelectedCat('all')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                  selectedCat === 'all'
                    ? 'bg-[#4A2E1B] text-[#FAF6F0]'
                    : 'bg-[#FAF6F0] text-[#6B472E] border border-[#E8DFD3]'
                }`}
              >
                All
              </button>
              {categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCat(cat.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                    selectedCat === cat.id
                      ? 'bg-[#4A2E1B] text-[#FAF6F0]'
                      : 'bg-[#FAF6F0] text-[#6B472E] border border-[#E8DFD3]'
                  }`}
                >
                  {cat.name}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {visibleDishes.map((dish) => (
              <div
                key={dish.id}
                className="bg-white border border-[#E8DFD3] rounded-xl p-3 flex flex-col justify-between gap-2.5"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <VegIndicator isVeg={dish.isVeg} />
                    <span className="font-mono text-xs font-semibold text-[#2C1E16] tabular-nums">
                      {dish.hasPortions && dish.halfPrice
                        ? `${formatMoney(dish.halfPrice, sym)}/${formatMoney(dish.fullPrice || dish.price, sym)}`
                        : formatMoney(dish.price, sym)}
                    </span>
                  </div>
                  <p className="text-sm font-semibold text-[#2C1E16] leading-snug line-clamp-2">
                    {dish.name}
                  </p>
                </div>

                {dish.hasPortions && dish.halfPrice ? (
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => addDishToBill(dish, 'half')}
                      className="py-1.5 rounded-lg bg-[#FAF6F0] border border-[#E8DFD3] text-[11px] font-semibold text-[#4A2E1B] hover:bg-[#F2EAE0] cursor-pointer"
                    >
                      + Half
                    </button>
                    <button
                      type="button"
                      onClick={() => addDishToBill(dish, 'full')}
                      className="py-1.5 rounded-lg bg-[#4A2E1B] text-[#FAF6F0] text-[11px] font-semibold hover:bg-[#2C1E16] cursor-pointer"
                    >
                      + Full
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => addDishToBill(dish)}
                    className="w-full py-1.5 rounded-lg bg-[#4A2E1B] text-[#FAF6F0] text-xs font-semibold hover:bg-[#2C1E16] cursor-pointer"
                  >
                    + Add to Bill
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Right: Active Bill & Checkout */}
        <div className="xl:col-span-5 bg-white border border-[#E8DFD3] rounded-xl p-5 space-y-4 sticky top-20">
          <div className="flex items-center justify-between border-b border-[#F2EAE0] pb-3">
            <div>
              <h3 className="font-display text-lg font-semibold text-[#2C1E16]">Counter Bill</h3>
              <p className="text-xs text-[#8B654B]">
                {cart.reduce((s, i) => s + i.quantity, 0)} items selected
              </p>
            </div>
            {cart.length > 0 && (
              <button
                type="button"
                onClick={() => setCart([])}
                className="text-xs font-semibold text-[#9B3426] hover:underline cursor-pointer"
              >
                Clear
              </button>
            )}
          </div>

          {/* Cart Lines */}
          {cart.length === 0 ? (
            <p className="py-6 text-center text-xs text-[#8B654B]">
              Tap any dish on the left to build a counter bill.
            </p>
          ) : (
            <div className="divide-y divide-[#F2EAE0] max-h-56 overflow-y-auto pr-1">
              {cart.map((item, idx) => (
                <div key={`${item.menuItemId}_${item.portion || 'std'}`} className="py-2 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#2C1E16] truncate">
                      {item.name}
                      {item.portion ? ` (${item.portion.toUpperCase()})` : ''}
                    </p>
                    <p className="text-[11px] font-mono text-[#8B654B] tabular-nums">
                      {formatMoney(item.basePrice, sym)} each
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => updateQty(idx, -1)}
                      aria-label="Decrease quantity"
                      className="p-1 rounded border border-[#E8DFD3] hover:bg-[#FAF6F0] cursor-pointer"
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    <span className="font-mono text-xs w-5 text-center tabular-nums">
                      {item.quantity}
                    </span>
                    <button
                      type="button"
                      onClick={() => updateQty(idx, 1)}
                      aria-label="Increase quantity"
                      className="p-1 rounded border border-[#E8DFD3] hover:bg-[#FAF6F0] cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                    <span className="font-mono text-xs font-semibold w-14 text-right tabular-nums">
                      {formatMoney(item.lineTotal, sym)}
                    </span>
                    <button
                      type="button"
                      onClick={() => updateQty(idx, -item.quantity)}
                      aria-label="Remove item"
                      className="p-1 text-[#9B3426] hover:bg-[#FFF5F5] rounded cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Guest Details (Username-only, NO mobile number) */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 border-t border-[#F2EAE0]">
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value.replace(/\s/g, ''))}
              placeholder="@username (w/ digits)"
              className="rounded-lg border border-[#E8DFD3] px-2.5 py-2 text-xs font-mono"
            />
            <input
              type="text"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="Guest name"
              className="rounded-lg border border-[#E8DFD3] px-2.5 py-2 text-xs"
            />
            <input
              type="text"
              value={tableNumber}
              disabled={orderType !== 'dine_in'}
              onChange={(e) => setTableNumber(e.target.value)}
              placeholder={orderType === 'dine_in' ? 'Table # (optional)' : 'No table'}
              className="rounded-lg border border-[#E8DFD3] px-2.5 py-2 text-xs disabled:bg-[#FAF6F0]"
            />
          </div>

          {/* Order Type + Payment Mode */}
          <div className="grid grid-cols-3 gap-1.5">
            {(['dine_in', 'takeaway', 'delivery'] as OrderType[]).map((tp) => (
              <button
                key={tp}
                type="button"
                onClick={() => setOrderType(tp)}
                className={`py-1.5 rounded-lg text-xs font-semibold capitalize border cursor-pointer ${
                  orderType === tp
                    ? 'bg-[#4A2E1B] text-white border-[#4A2E1B]'
                    : 'bg-[#FAF6F0] text-[#6B472E] border-[#E8DFD3]'
                }`}
              >
                {tp.replace('_', ' ')}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-semibold text-[#6B472E] mb-1">
                Payment Mode (Record)
              </label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                className="w-full rounded-lg border border-[#E8DFD3] px-2.5 py-2 text-xs bg-white"
              >
                <option value="cash">Cash</option>
                <option value="upi">UPI</option>
                <option value="card">Card</option>
                <option value="online">Online</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#6B472E] mb-1">
                Payment Status
              </label>
              <select
                value={paymentStatus}
                onChange={(e) => setPaymentStatus(e.target.value as PaymentStatus)}
                className="w-full rounded-lg border border-[#E8DFD3] px-2.5 py-2 text-xs bg-white"
              >
                <option value="paid">Paid</option>
                <option value="pending">Pending</option>
              </select>
            </div>
          </div>

          {/* Discount & GST */}
          <div className="flex items-center gap-2">
            <select
              value={discountType}
              onChange={(e) => setDiscountType(e.target.value as 'flat' | 'percent')}
              className="rounded-lg border border-[#E8DFD3] px-2 py-1.5 text-xs bg-white"
            >
              <option value="flat">Discount {sym}</option>
              <option value="percent">Discount %</option>
            </select>
            <input
              type="number"
              min={0}
              value={discountValue}
              onChange={(e) => setDiscountValue(e.target.value)}
              className="w-20 rounded-lg border border-[#E8DFD3] px-2 py-1.5 text-xs font-mono"
            />
            <label className="ml-auto inline-flex items-center gap-1.5 text-xs font-semibold text-[#2C1E16] cursor-pointer">
              <input
                type="checkbox"
                checked={applyGst}
                onChange={(e) => setApplyGst(e.target.checked)}
                className="accent-[#2E6F4E]"
              />
              GST ({settings.taxPercent}%)
            </label>
          </div>

          <input
            type="text"
            value={orderNote}
            onChange={(e) => setOrderNote(e.target.value)}
            placeholder="Kitchen note (e.g., Less sugar, extra hot)..."
            className="w-full rounded-lg border border-[#E8DFD3] px-2.5 py-2 text-xs"
          />

          {/* Totals Breakdown */}
          <div className="bg-[#FAF6F0] border border-[#E8DFD3] rounded-xl p-3 space-y-1 text-xs">
            <div className="flex justify-between text-[#6B472E]">
              <span>Subtotal</span>
              <span className="font-mono tabular-nums">{formatMoney(subtotal, sym)}</span>
            </div>
            {discountAmount > 0 && (
              <div className="flex justify-between text-[#2E6F4E]">
                <span>Discount</span>
                <span className="font-mono tabular-nums">-{formatMoney(discountAmount, sym)}</span>
              </div>
            )}
            {applyGst && (
              <div className="flex justify-between text-[#6B472E]">
                <span>GST ({settings.taxPercent}%)</span>
                <span className="font-mono tabular-nums">{formatMoney(taxAmount, sym)}</span>
              </div>
            )}
            {serviceChargeAmount > 0 && (
              <div className="flex justify-between text-[#6B472E]">
                <span>Service ({settings.serviceChargePercent}%)</span>
                <span className="font-mono tabular-nums">
                  {formatMoney(serviceChargeAmount, sym)}
                </span>
              </div>
            )}
            <div className="flex justify-between text-sm font-semibold text-[#2C1E16] pt-1.5 border-t border-[#E8DFD3]">
              <span>Total Bill</span>
              <span className="font-mono tabular-nums">{formatMoney(total, sym)}</span>
            </div>
          </div>

          {/* Primary Actions */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={submitting || cart.length === 0}
              onClick={() => handleCreateBill(true)}
              className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-[#2E6F4E] text-white text-xs font-semibold hover:bg-[#23593D] disabled:opacity-50 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              Bill & Send KOT
            </button>
            <button
              type="button"
              disabled={submitting || cart.length === 0}
              onClick={() => handleCreateBill(false)}
              className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-[#4A2E1B] text-[#FAF6F0] text-xs font-semibold hover:bg-[#2C1E16] disabled:opacity-50 cursor-pointer"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              Settle Bill Only
            </button>
          </div>
        </div>
      </div>

      {/* Recent POS Billing History */}
      <div className="bg-white border border-[#E8DFD3] rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E8DFD3]">
          <h3 className="font-display text-lg font-semibold text-[#2C1E16]">
            Recent POS Bills ({posHistory.length})
          </h3>
        </div>
        {posHistory.length === 0 ? (
          <p className="p-6 text-center text-xs text-[#8B654B]">
            Counter POS bills created here will appear in this log.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-[#E8DFD3] bg-[#FAF6F0] text-xs text-[#6B472E]">
                  <th className="py-2.5 px-4 font-semibold">Bill #</th>
                  <th className="py-2.5 px-4 font-semibold">Guest</th>
                  <th className="py-2.5 px-4 font-semibold">Mode</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Total</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Print</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F2EAE0]">
                {posHistory.map((ord) => (
                  <tr key={ord.id} className="hover:bg-[#FDFBF7]">
                    <td className="py-2.5 px-4">
                      <span className="font-mono font-semibold text-xs">{ord.orderNumber}</span>
                      <span className="block text-[11px] text-[#8B654B]">
                        {formatDateTime(ord.createdAt)}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-xs">
                      {ord.customerName}
                      {ord.customerUsername ? (
                        <span className="font-mono text-[#8B654B]"> (@{ord.customerUsername})</span>
                      ) : null}
                    </td>
                    <td className="py-2.5 px-4 text-xs text-[#6B472E]">
                      {ord.paymentMethod.toUpperCase()} · {ord.paymentStatus}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono font-semibold text-xs tabular-nums">
                      {formatMoney(ord.total, sym)}
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => printKotSmart(ord, cafe, settings.printerMode)}
                          className="px-2 py-1 rounded border border-[#E8DFD3] text-[11px] font-semibold text-[#4A2E1B] hover:bg-[#FAF6F0] cursor-pointer"
                        >
                          KOT
                        </button>
                        <button
                          type="button"
                          onClick={() => downloadOrderBillPdf(ord, cafe, settings)}
                          className="px-2 py-1 rounded border border-[#E8DFD3] text-[11px] font-semibold text-[#2E6F4E] hover:bg-[#F3F9F5] cursor-pointer"
                        >
                          Bill
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
