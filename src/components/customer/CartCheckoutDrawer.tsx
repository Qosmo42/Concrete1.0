import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  CreditCard,
  Download,
  Minus,
  Plus,
  ShoppingBag,
  Smartphone,
  Sparkles,
  Trash2,
  UserCheck,
  Wallet,
  X,
} from 'lucide-react';
import type {
  Cafe,
  CafeSettings,
  CustomerProfile,
  Order,
  OrderItem,
  OrderStatus,
  OrderType,
  PaymentMethod,
} from '../../types/models';
import {
  findOrCreateCustomerByUsername,
  isValidUsernameWithDigits,
  lookupCustomerByUsername,
  normalizeUsername,
  placeCustomerOrder,
  updateOrderStatus,
} from '../../services/database';
import { downloadOrderBillPdf, formatDateTime, formatMoney } from '../../lib/formatters';
import { VegIndicator } from '../common/VegIndicator';

interface CartCheckoutDrawerProps {
  open: boolean;
  onClose: () => void;
  cafe: Cafe;
  settings: CafeSettings;
  tableNumber?: string;
  cart: OrderItem[];
  onUpdateCart: (next: OrderItem[]) => void;
  customerProfile: CustomerProfile | null;
  onCustomerCreated: (profile: CustomerProfile) => void;
  activeTrackedOrder: Order | null;
  onOrderPlaced: (order: Order) => void;
  onToast: (msg: string, type?: 'success' | 'error') => void;
}

const STATUS_STEPS: OrderStatus[] = ['Received', 'Accepted', 'Preparing', 'Ready', 'Completed'];

export const CartCheckoutDrawer: React.FC<CartCheckoutDrawerProps> = ({
  open,
  onClose,
  cafe,
  settings,
  tableNumber,
  cart,
  onUpdateCart,
  customerProfile,
  onCustomerCreated,
  activeTrackedOrder,
  onOrderPlaced,
  onToast,
}) => {
  const [viewMode, setViewMode] = useState<'cart' | 'tracking'>(
    cart.length === 0 && activeTrackedOrder ? 'tracking' : 'cart'
  );
  const [orderType, setOrderType] = useState<OrderType>('dine_in');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [username, setUsername] = useState(customerProfile?.username || '');
  const [customerName, setCustomerName] = useState(customerProfile?.name || '');
  const [recognizedCustomer, setRecognizedCustomer] = useState<CustomerProfile | null>(null);
  const [specialNote, setSpecialNote] = useState('');
  const [discountInput, setDiscountInput] = useState('');
  const [appliedDiscountCode, setAppliedDiscountCode] = useState<string | null>(null);
  // Record-only payment mode (no in-app payment!)
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('upi');
  const [submitting, setSubmitting] = useState(false);

  const sym = settings.currencySymbol || '₹';
  const minForStamp = settings.minPurchaseForStamp || 0;
  const detectedTable = tableNumber?.trim() || '';

  React.useEffect(() => {
    if (customerProfile) {
      setUsername((prev) => prev || customerProfile.username || '');
      setCustomerName((prev) => prev || customerProfile.name);
    }
  }, [customerProfile]);

  React.useEffect(() => {
    if (cart.length > 0) setViewMode('cart');
    else if (activeTrackedOrder) setViewMode('tracking');
  }, [cart.length, activeTrackedOrder]);

  // Automatic recognition of returning customer by username
  const handleUsernameBlur = async () => {
    const clean = normalizeUsername(username);
    if (clean.length < 3) {
      setRecognizedCustomer(null);
      return;
    }
    const existing = await lookupCustomerByUsername(clean);
    if (existing) {
      setRecognizedCustomer(existing);
      if (!customerName) setCustomerName(existing.name);
    } else {
      setRecognizedCustomer(null);
    }
  };

  const totals = useMemo(() => {
    const subtotal = cart.reduce((s, item) => s + item.lineTotal, 0);
    const discountAmount =
      appliedDiscountCode && settings.discountPercent
        ? Number(((subtotal * settings.discountPercent) / 100).toFixed(2))
        : 0;
    const taxable = Math.max(0, subtotal - discountAmount);
    const taxAmount = settings.gstEnabled
      ? Number(((taxable * (settings.taxPercent || 0)) / 100).toFixed(2))
      : 0;
    const serviceChargeAmount =
      orderType === 'dine_in'
        ? Number(((taxable * (settings.serviceChargePercent || 0)) / 100).toFixed(2))
        : 0;
    const deliveryFee =
      orderType === 'delivery' && settings.deliveryEnabled ? settings.deliveryFee || 0 : 0;
    const total = Number(
      (taxable + taxAmount + serviceChargeAmount + deliveryFee).toFixed(2)
    );
    return { subtotal, discountAmount, taxAmount, serviceChargeAmount, deliveryFee, total };
  }, [cart, appliedDiscountCode, settings, orderType]);

  if (!open) return null;

  const updateItemQty = (index: number, delta: number) => {
    const next = [...cart];
    const target = next[index];
    const newQty = target.quantity + delta;
    if (newQty <= 0) {
      next.splice(index, 1);
    } else {
      const unitPrice = target.lineTotal / target.quantity;
      next[index] = {
        ...target,
        quantity: newQty,
        lineTotal: Number((unitPrice * newQty).toFixed(2)),
      };
    }
    onUpdateCart(next);
  };

  const handleApplyDiscount = () => {
    const entered = discountInput.trim().toUpperCase();
    if (!entered) return;
    if (settings.discountCode && entered === settings.discountCode.toUpperCase()) {
      setAppliedDiscountCode(entered);
      onToast(`Promo ${entered} applied (${settings.discountPercent}% off).`, 'success');
    } else {
      onToast('Promo code is invalid or expired.', 'error');
    }
  };

  const suggestUsernameFromName = () => {
    const base = customerName.trim().toLowerCase().replace(/[^a-z]/g, '').slice(0, 8) || 'guest';
    const num = Math.floor(10 + Math.random() * 89);
    setUsername(`${base}${num}`);
  };

  const handlePlaceOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cafe.isOpen) {
      onToast(`${cafe.name} is currently closed and not accepting new orders.`, 'error');
      return;
    }
    if (cart.length === 0) return;
    const cleanUser = normalizeUsername(username);
    if (!isValidUsernameWithDigits(cleanUser)) {
      onToast('Username must include letters AND numbers (e.g. rahul42).', 'error');
      return;
    }
    if (orderType === 'delivery' && !deliveryAddress.trim()) {
      onToast('Please enter your delivery address.', 'error');
      return;
    }

    setSubmitting(true);
    try {
      // Reuse existing session profile instantly if username matches
      let linkedCustomer: CustomerProfile;
      if (
        customerProfile &&
        normalizeUsername(customerProfile.username || '') === cleanUser &&
        customerProfile.savedCafeIds?.includes(cafe.id) &&
        (!customerName.trim() || customerName.trim() === customerProfile.name)
      ) {
        linkedCustomer = customerProfile;
      } else {
        linkedCustomer = await findOrCreateCustomerByUsername({
          username: cleanUser,
          name: customerName.trim() || recognizedCustomer?.name || cleanUser,
          cafeId: cafe.id,
        });
        onCustomerCreated(linkedCustomer);
      }

      const created = await placeCustomerOrder({
        cafeId: cafe.id,
        source: 'qr_menu',
        customerId: linkedCustomer.id,
        customerUsername: linkedCustomer.username,
        customerName: linkedCustomer.name,
        customerMobile: '',
        orderType,
        tableNumber: orderType === 'dine_in' && detectedTable ? detectedTable : undefined,
        deliveryAddress: orderType === 'delivery' ? deliveryAddress.trim() : undefined,
        items: cart,
        subtotal: totals.subtotal,
        discountCode: appliedDiscountCode || undefined,
        discountAmount: totals.discountAmount,
        taxAmount: totals.taxAmount,
        serviceChargeAmount: totals.serviceChargeAmount,
        deliveryFee: totals.deliveryFee,
        total: totals.total,
        // RECORD ONLY — NO IN-APP PAYMENT
        paymentMethod,
        paymentStatus: 'pending',
        status: 'Received',
        specialInstructions: specialNote.trim() || undefined,
        inventoryDeducted: false,
      });

      onUpdateCart([]);
      onOrderPlaced(created);
      setViewMode('tracking');
      onToast(`Order ${created.orderNumber} sent to ${cafe.name}!`, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to place order.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const canCancelTrackedOrder = (order: Order): boolean => {
    if (order.status === 'Completed' || order.status === 'Cancelled') return false;
    const elapsedMin = (Date.now() - new Date(order.createdAt).getTime()) / 60000;
    return elapsedMin <= (settings.cancellationWindowMinutes || 10);
  };

  const handleCancelOrder = async () => {
    if (!activeTrackedOrder) return;
    try {
      await updateOrderStatus(activeTrackedOrder, 'Cancelled');
      onToast(`Order ${activeTrackedOrder.orderNumber} cancelled.`, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to cancel order.', 'error');
    }
  };

  const eligibleForStamp = (orderTotal: number) =>
    minForStamp <= 0 || orderTotal >= minForStamp;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#1F140E]/50 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-lg h-full bg-[#FAF6F0] flex flex-col border-l border-[#E8DFD3] shadow-2xl">
        {/* Drawer Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-4 bg-white border-b border-[#E8DFD3]">
          <div className="flex items-center gap-2">
            <ShoppingBag className="w-5 h-5 text-[#4A2E1B]" />
            <h2 className="font-display text-lg font-semibold text-[#2C1E16]">
              {viewMode === 'tracking' && activeTrackedOrder
                ? `Order ${activeTrackedOrder.orderNumber}`
                : `Your Order (${cart.reduce((s, i) => s + i.quantity, 0)})`}
            </h2>
          </div>
          <div className="flex items-center gap-2">
            {activeTrackedOrder && cart.length > 0 && (
              <div className="flex items-center p-0.5 bg-[#F2EAE0] rounded-lg text-xs">
                <button
                  type="button"
                  onClick={() => setViewMode('cart')}
                  className={`px-2.5 py-1 rounded-md font-medium whitespace-nowrap ${
                    viewMode === 'cart' ? 'bg-white text-[#2C1E16] shadow-xs' : 'text-[#6B472E]'
                  }`}
                >
                  Cart
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('tracking')}
                  className={`px-2.5 py-1 rounded-md font-medium whitespace-nowrap ${
                    viewMode === 'tracking' ? 'bg-white text-[#2C1E16] shadow-xs' : 'text-[#6B472E]'
                  }`}
                >
                  Track Live
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close drawer"
              className="p-2 rounded-lg text-[#6B472E] hover:bg-[#F2EAE0]"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Drawer Content */}
        <div className="flex-1 overflow-y-auto px-5 py-4">
          {viewMode === 'tracking' && activeTrackedOrder ? (
            <div className="space-y-5">
              {/* Order Status Banner */}
              <div className="bg-white border border-[#E8DFD3] rounded-xl p-5">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <div>
                    <p className="text-xs text-[#8B654B]">
                      Live status{activeTrackedOrder.customerUsername ? ` · @${activeTrackedOrder.customerUsername}` : ''}
                    </p>
                    <p className="font-display text-xl font-semibold text-[#2C1E16]">
                      {activeTrackedOrder.status}
                    </p>
                  </div>
                  <span className="font-mono text-xs text-[#6B472E] tabular-nums">
                    {formatDateTime(activeTrackedOrder.createdAt)}
                  </span>
                </div>

                {activeTrackedOrder.status === 'Cancelled' ? (
                  <p className="text-sm text-[#9B3426] bg-[#FFF5F5] border border-[#F0D3CF] rounded-lg px-3.5 py-2.5">
                    This order was cancelled.
                  </p>
                ) : (
                  <div className="space-y-3 mt-4">
                    {STATUS_STEPS.map((step, idx) => {
                      const currentIndex = STATUS_STEPS.indexOf(activeTrackedOrder.status);
                      const reached = idx <= currentIndex;
                      const isCurrent = idx === currentIndex;
                      return (
                        <div key={step} className="flex items-center gap-3">
                          <div
                            className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-semibold shrink-0 ${
                              reached
                                ? 'bg-[#2E6F4E] text-white'
                                : 'bg-[#F2EAE0] text-[#8B654B]'
                            }`}
                          >
                            {reached ? <CheckCircle2 className="w-3.5 h-3.5" /> : idx + 1}
                          </div>
                          <div className="flex-1 flex items-center justify-between text-sm">
                            <span
                              className={
                                isCurrent
                                  ? 'font-semibold text-[#2C1E16]'
                                  : reached
                                  ? 'text-[#2C1E16]'
                                  : 'text-[#A08672]'
                              }
                            >
                              {step}
                            </span>
                            {isCurrent && (
                              <span className="text-xs font-medium text-[#2E6F4E]">Current</span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Automatic Loyalty Stamp Status (no manual request needed!) */}
              {activeTrackedOrder.status !== 'Cancelled' && (
                <div className="bg-[#F3F9F5] border border-[#CFE4D7] rounded-xl p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-[#23593D]">
                        Digital Loyalty Stamp
                      </p>
                      <p className="text-xs text-[#2E6F4E] mt-0.5">
                        {activeTrackedOrder.stampApproved
                          ? '1 stamp has been automatically added to your loyalty card!'
                          : !eligibleForStamp(activeTrackedOrder.total)
                          ? `Minimum bill of ${formatMoney(minForStamp, sym)} is required to earn a stamp (this order: ${formatMoney(activeTrackedOrder.total, sym)}).`
                          : 'Eligible! 1 stamp will be added automatically as soon as the cafe approves your order.'}
                      </p>
                    </div>
                    <Sparkles className="w-5 h-5 text-[#2E6F4E] shrink-0" />
                  </div>
                </div>
              )}

              {/* Order Summary */}
              <div className="bg-white border border-[#E8DFD3] rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between text-xs text-[#6B472E]">
                  <span>
                    {activeTrackedOrder.orderType.replace('_', ' ').toUpperCase()}
                    {activeTrackedOrder.tableNumber
                      ? ` · Table ${activeTrackedOrder.tableNumber}`
                      : ''}
                  </span>
                  <span>
                    Mode: {activeTrackedOrder.paymentMethod.toUpperCase()} ·{' '}
                    {activeTrackedOrder.paymentStatus}
                  </span>
                </div>
                <div className="divide-y divide-[#F2EAE0]">
                  {activeTrackedOrder.items.map((item, idx) => (
                    <div key={idx} className="py-2 flex items-start justify-between gap-3 text-sm">
                      <div>
                        <p className="font-medium text-[#2C1E16]">
                          {item.quantity} × {item.name}
                          {item.portion ? ` (${item.portion.toUpperCase()})` : ''}
                        </p>
                        {item.selectedCustomisations.length > 0 && (
                          <p className="text-xs text-[#8B654B]">
                            {item.selectedCustomisations.map((c) => c.optionLabel).join(' · ')}
                          </p>
                        )}
                      </div>
                      <span className="font-mono text-sm tabular-nums text-[#2C1E16]">
                        {formatMoney(item.lineTotal, sym)}
                      </span>
                    </div>
                  ))}
                </div>
                <div className="border-t border-[#E8DFD3] pt-3 flex items-center justify-between font-semibold text-[#2C1E16]">
                  <span>Pay at Counter / Table</span>
                  <span className="font-mono tabular-nums">
                    {formatMoney(activeTrackedOrder.total, sym)}
                  </span>
                </div>
                <div className="flex flex-wrap gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => downloadOrderBillPdf(activeTrackedOrder, cafe, settings)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-lg border border-[#E8DFD3] text-xs font-semibold text-[#4A2E1B] hover:bg-[#FAF6F0] cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download Bill PDF
                  </button>
                  {canCancelTrackedOrder(activeTrackedOrder) && (
                    <button
                      type="button"
                      onClick={handleCancelOrder}
                      className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-lg border border-[#E7B8B2] text-xs font-semibold text-[#9B3426] hover:bg-[#FFF5F5] cursor-pointer"
                    >
                      <Clock className="w-3.5 h-3.5" />
                      Cancel Order
                    </button>
                  )}
                </div>
              </div>
            </div>
          ) : cart.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center py-16">
              <ShoppingBag className="w-10 h-10 text-[#CBBBA8] mb-3" />
              <p className="font-display text-lg font-semibold text-[#2C1E16]">Your tray is empty</p>
              <p className="text-sm text-[#6B472E] mt-1 max-w-xs">
                Browse {cafe.name}’s menu and tap Add on any coffee, pastry, or kitchen dish.
              </p>
            </div>
          ) : (
            <form id="checkout-form" onSubmit={handlePlaceOrder} className="space-y-5">
              {/* Cart Items */}
              <div className="bg-white border border-[#E8DFD3] rounded-xl divide-y divide-[#F2EAE0]">
                {cart.map((item, idx) => (
                  <div key={`${item.menuItemId}_${idx}`} className="p-3.5 flex items-start gap-3">
                    <div className="mt-0.5">
                      <VegIndicator isVeg={item.isVeg} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold text-[#2C1E16]">
                        {item.name}
                        {item.portion && (
                          <span className="ml-1.5 text-xs font-normal text-[#8B654B]">
                            ({item.portion.toUpperCase()})
                          </span>
                        )}
                      </p>
                      {item.selectedCustomisations.length > 0 && (
                        <p className="text-xs text-[#6B472E]">
                          {item.selectedCustomisations.map((c) => c.optionLabel).join(' · ')}
                        </p>
                      )}
                      {item.selectedAddOns.length > 0 && (
                        <p className="text-xs text-[#8B654B]">
                          Add-ons: {item.selectedAddOns.map((a) => a.name).join(', ')}
                        </p>
                      )}
                      {item.specialInstructions && (
                        <p className="text-xs italic text-[#8B654B] mt-0.5">
                          “{item.specialInstructions}”
                        </p>
                      )}
                      <p className="font-mono text-xs font-semibold text-[#2C1E16] mt-1 tabular-nums">
                        {formatMoney(item.lineTotal, sym)}
                      </p>
                    </div>
                    <div className="flex items-center border border-[#E8DFD3] rounded-lg bg-[#FAF6F0]">
                      <button
                        type="button"
                        onClick={() => updateItemQty(idx, -1)}
                        className="p-1.5 text-[#4A2E1B] hover:bg-[#F2EAE0] rounded-l-lg"
                        aria-label="Decrease quantity"
                      >
                        {item.quantity === 1 ? (
                          <Trash2 className="w-3.5 h-3.5 text-[#9B3426]" />
                        ) : (
                          <Minus className="w-3.5 h-3.5" />
                        )}
                      </button>
                      <span className="w-7 text-center font-mono text-xs font-semibold tabular-nums">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => updateItemQty(idx, 1)}
                        className="p-1.5 text-[#4A2E1B] hover:bg-[#F2EAE0] rounded-r-lg"
                        aria-label="Increase quantity"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {/* Order Type */}
              <div>
                <p className="text-xs font-semibold text-[#6B472E] mb-2">Order Type</p>
                <div className="grid grid-cols-3 gap-2">
                  {settings.dineInEnabled && (
                    <button
                      type="button"
                      onClick={() => setOrderType('dine_in')}
                      className={`py-2.5 px-3 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                        orderType === 'dine_in'
                          ? 'bg-[#4A2E1B] text-white border-[#4A2E1B]'
                          : 'bg-white text-[#4A2E1B] border-[#E8DFD3] hover:bg-[#F2EAE0]'
                      }`}
                    >
                      Dine-in
                    </button>
                  )}
                  {settings.takeawayEnabled && (
                    <button
                      type="button"
                      onClick={() => setOrderType('takeaway')}
                      className={`py-2.5 px-3 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                        orderType === 'takeaway'
                          ? 'bg-[#4A2E1B] text-white border-[#4A2E1B]'
                          : 'bg-white text-[#4A2E1B] border-[#E8DFD3] hover:bg-[#F2EAE0]'
                      }`}
                    >
                      Takeaway
                    </button>
                  )}
                  {settings.deliveryEnabled && (
                    <button
                      type="button"
                      onClick={() => setOrderType('delivery')}
                      className={`py-2.5 px-3 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                        orderType === 'delivery'
                          ? 'bg-[#4A2E1B] text-white border-[#4A2E1B]'
                          : 'bg-white text-[#4A2E1B] border-[#E8DFD3] hover:bg-[#F2EAE0]'
                      }`}
                    >
                      Delivery
                    </button>
                  )}
                </div>
              </div>

              {/* Customer Username ONLY (Name + Numbers required, NO mobile number) */}
              <div className="bg-white border border-[#E8DFD3] rounded-xl p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-[#6B472E]">
                      Your Username (Orders & Stamps)
                    </p>
                    <p className="text-[11px] text-[#8B654B] mt-0.5">
                      Use letters + numbers (e.g. <span className="font-mono">rahul42</span>). No mobile number needed!
                    </p>
                  </div>
                  {orderType === 'dine_in' && detectedTable && (
                    <span className="text-xs font-mono font-semibold text-[#2E6F4E] bg-[#F3F9F5] border border-[#CFE4D7] px-2.5 py-1 rounded-lg whitespace-nowrap shrink-0">
                      Table {detectedTable}
                    </span>
                  )}
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs text-[#6B472E] font-medium">
                      Username (must include numbers) *
                    </label>
                    {customerName.trim() && !username && (
                      <button
                        type="button"
                        onClick={suggestUsernameFromName}
                        className="text-[11px] font-semibold text-[#2E6F4E] hover:underline cursor-pointer"
                      >
                        Auto-generate
                      </button>
                    )}
                  </div>
                  <input
                    type="text"
                    required
                    value={username}
                    onChange={(e) => setUsername(e.target.value.replace(/\s/g, ''))}
                    onBlur={handleUsernameBlur}
                    placeholder="e.g. ananya24 or rahul42"
                    className="w-full rounded-lg border border-[#E8DFD3] px-3 py-2 text-sm font-mono focus:outline-none focus:border-[#4A2E1B]"
                  />
                  {username && !isValidUsernameWithDigits(username) && (
                    <p className="mt-1 text-[11px] text-[#9B3426]">
                      Include both letters and at least one number (e.g. {username.replace(/[^a-zA-Z]/g, '') || 'guest'}24).
                    </p>
                  )}
                  {recognizedCustomer && (
                    <p className="mt-1.5 inline-flex items-center gap-1.5 text-xs text-[#2E6F4E] font-medium">
                      <UserCheck className="w-3.5 h-3.5" />
                      Welcome back, {recognizedCustomer.name}! Orders & stamps linked.
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-xs text-[#6B472E] mb-1">
                    Your Name (optional)
                  </label>
                  <input
                    type="text"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Your display name"
                    className="w-full rounded-lg border border-[#E8DFD3] px-3 py-2 text-sm focus:outline-none focus:border-[#4A2E1B]"
                  />
                </div>

                {orderType === 'delivery' && (
                  <div>
                    <label className="block text-xs text-[#6B472E] mb-1">Delivery Address *</label>
                    <textarea
                      required
                      rows={2}
                      value={deliveryAddress}
                      onChange={(e) => setDeliveryAddress(e.target.value)}
                      placeholder="Flat / Street / Landmark"
                      className="w-full rounded-lg border border-[#E8DFD3] px-3 py-2 text-sm focus:outline-none focus:border-[#4A2E1B]"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs text-[#6B472E] mb-1">
                    Kitchen / Order Note (optional)
                  </label>
                  <input
                    type="text"
                    value={specialNote}
                    onChange={(e) => setSpecialNote(e.target.value)}
                    placeholder="Cutlery, timing, dietary note..."
                    className="w-full rounded-lg border border-[#E8DFD3] px-3 py-2 text-sm focus:outline-none focus:border-[#4A2E1B]"
                  />
                </div>
              </div>

              {/* Promo Code */}
              {settings.discountCode && (
                <div className="bg-white border border-[#E8DFD3] rounded-xl p-3.5">
                  <div className="flex items-center justify-between text-xs text-[#6B472E] mb-2">
                    <span>Promo Code</span>
                    <span className="text-[#2E6F4E] font-medium">
                      Use {settings.discountCode} for {settings.discountPercent}% off
                    </span>
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={discountInput}
                      onChange={(e) => setDiscountInput(e.target.value)}
                      placeholder="Enter promo code"
                      className="flex-1 rounded-lg border border-[#E8DFD3] px-3 py-2 text-sm uppercase focus:outline-none focus:border-[#4A2E1B]"
                    />
                    <button
                      type="button"
                      onClick={handleApplyDiscount}
                      className="px-4 py-2 rounded-lg bg-[#F2EAE0] text-[#4A2E1B] text-xs font-semibold hover:bg-[#E8DFD3] whitespace-nowrap cursor-pointer"
                    >
                      Apply
                    </button>
                  </div>
                </div>
              )}

              {/* Payment Mode (RECORD ONLY — NO IN-APP PAYMENT) */}
              <div className="bg-white border border-[#E8DFD3] rounded-xl p-4 space-y-2.5">
                <div>
                  <p className="text-xs font-semibold text-[#6B472E]">
                    How will you pay? (For record only)
                  </p>
                  <p className="text-[11px] text-[#8B654B] mt-0.5">
                    No online payment is charged here. Pay directly to the cafe when served or at the counter.
                  </p>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('upi')}
                    className={`flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                      paymentMethod === 'upi'
                        ? 'bg-[#2E6F4E] text-white border-[#2E6F4E]'
                        : 'bg-[#FAF6F0] text-[#4A2E1B] border-[#E8DFD3]'
                    }`}
                  >
                    <Smartphone className="w-3.5 h-3.5" />
                    UPI
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('cash')}
                    className={`flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                      paymentMethod === 'cash'
                        ? 'bg-[#2E6F4E] text-white border-[#2E6F4E]'
                        : 'bg-[#FAF6F0] text-[#4A2E1B] border-[#E8DFD3]'
                    }`}
                  >
                    <Wallet className="w-3.5 h-3.5" />
                    Cash
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('card')}
                    className={`flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                      paymentMethod === 'card'
                        ? 'bg-[#2E6F4E] text-white border-[#2E6F4E]'
                        : 'bg-[#FAF6F0] text-[#4A2E1B] border-[#E8DFD3]'
                    }`}
                  >
                    <CreditCard className="w-3.5 h-3.5" />
                    Card
                  </button>
                </div>
              </div>

              {/* Bill Breakdown + Stamp Eligibility */}
              <div className="bg-white border border-[#E8DFD3] rounded-xl p-4 space-y-2 text-sm">
                <div className="flex justify-between text-[#6B472E]">
                  <span>Item Subtotal</span>
                  <span className="font-mono tabular-nums">
                    {formatMoney(totals.subtotal, sym)}
                  </span>
                </div>
                {totals.discountAmount > 0 && (
                  <div className="flex justify-between text-[#2E6F4E]">
                    <span>Discount ({appliedDiscountCode})</span>
                    <span className="font-mono tabular-nums">
                      -{formatMoney(totals.discountAmount, sym)}
                    </span>
                  </div>
                )}
                {settings.gstEnabled && (
                  <div className="flex justify-between text-[#6B472E]">
                    <span>GST ({settings.taxPercent}%)</span>
                    <span className="font-mono tabular-nums">
                      {formatMoney(totals.taxAmount, sym)}
                    </span>
                  </div>
                )}
                {totals.serviceChargeAmount > 0 && (
                  <div className="flex justify-between text-[#6B472E]">
                    <span>Service Charge ({settings.serviceChargePercent}%)</span>
                    <span className="font-mono tabular-nums">
                      {formatMoney(totals.serviceChargeAmount, sym)}
                    </span>
                  </div>
                )}
                {totals.deliveryFee > 0 && (
                  <div className="flex justify-between text-[#6B472E]">
                    <span>Delivery Fee</span>
                    <span className="font-mono tabular-nums">
                      {formatMoney(totals.deliveryFee, sym)}
                    </span>
                  </div>
                )}
                <div className="border-t border-[#E8DFD3] pt-2.5 flex justify-between font-semibold text-base text-[#2C1E16]">
                  <span>Grand Total</span>
                  <span className="font-mono tabular-nums">
                    {formatMoney(totals.total, sym)}
                  </span>
                </div>
                {minForStamp > 0 && (
                  <p
                    className={`text-xs pt-1 ${
                      totals.total >= minForStamp ? 'text-[#2E6F4E]' : 'text-[#8B654B]'
                    }`}
                  >
                    {totals.total >= minForStamp
                      ? 'This order qualifies for 1 loyalty stamp after owner verification!'
                      : `Add ${formatMoney(minForStamp - totals.total, sym)} more to qualify for a loyalty stamp (min ${formatMoney(minForStamp, sym)}).`}
                  </p>
                )}
              </div>
            </form>
          )}
        </div>

        {/* Sticky Confirm Button */}
        {viewMode === 'cart' && cart.length > 0 && (
          <div className="p-4 bg-white border-t border-[#E8DFD3]">
            {!cafe.isOpen && (
              <p className="text-xs text-[#9B3426] font-medium mb-2 text-center">
                This cafe is currently closed. Ordering resumes during open hours.
              </p>
            )}
            <button
              type="submit"
              form="checkout-form"
              disabled={submitting || !cafe.isOpen}
              className="w-full py-3.5 px-5 rounded-xl bg-[#4A2E1B] text-[#FAF6F0] text-sm font-semibold hover:bg-[#2C1E16] disabled:opacity-50 transition-colors flex items-center justify-between cursor-pointer"
            >
              <span>
                {submitting
                  ? 'Sending order...'
                  : `Confirm Order (${paymentMethod.toUpperCase()})`}
              </span>
              <span className="font-mono tabular-nums">
                {formatMoney(totals.total, sym)}
              </span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
