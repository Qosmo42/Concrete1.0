import { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Clock,
  Copy,
  Edit3,
  MapPin,
  MessageCircle,
  Minus,
  Plus,
  ShoppingBag,
  Trash2,
} from 'lucide-react';
import {
  buildWhatsAppBookingUrl,
  DELIVERY_ZONES,
  formatUsd,
  formatWhatsAppBookingMessage,
  generateOrderReference,
  validateWhatsAppBooking,
} from '../utils/commerce';
import { STORE_OUTLETS } from '../data/stores';
import { usePageMeta, useStore } from '../context/StoreContext';
import { CakeImage } from '../components/CakeImage';

export function CheckoutPage() {
  usePageMeta(
    'Complete Your Order on WhatsApp | OneBakeVilla',
    'Review your cake selections and send your order booking directly to OneBakeVilla on WhatsApp for availability confirmation.'
  );

  const {
    items,
    summary,
    fulfillment,
    setFulfillment,
    zoneId,
    setZoneId,
    discountCode,
    setDiscountCode,
    specialInstructions,
    setSpecialInstructions,
    updateQuantity,
    removeItem,
    clearCart,
    saveRecentOrder,
  } = useStore();

  const [step, setStep] = useState<'form' | 'summary'>('form');
  const [fullName, setFullName] = useState('');
  const [whatsappPhone, setWhatsappPhone] = useState('');
  const [email, setEmail] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [outletId, setOutletId] = useState(STORE_OUTLETS[0].id);
  const [preferredDate, setPreferredDate] = useState('2026-12-20');
  const [preferredTime, setPreferredTime] = useState('2:00 PM – 4:00 PM');
  const [promoInput, setPromoInput] = useState(discountCode);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [bookingInitiatedRef, setBookingInitiatedRef] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [copied, setCopied] = useState(false);

  // Keep a stable booking reference per cart/form session to avoid duplicate backend logs
  const draftOrderRef = useRef<string>(generateOrderReference('OBV'));

  const selectedZone = DELIVERY_ZONES.find((z) => z.id === zoneId) ?? DELIVERY_ZONES[0];
  const selectedOutlet = STORE_OUTLETS.find((o) => o.id === outletId) ?? STORE_OUTLETS[0];
  const pickupLocationLabel = `${selectedOutlet.name} — ${selectedOutlet.address}`;

  const whatsappMessage = useMemo(
    () =>
      formatWhatsAppBookingMessage({
        orderNumber: draftOrderRef.current,
        fullName,
        whatsappPhone,
        email,
        items,
        specialInstructions,
        fulfillment,
        deliveryAddress,
        deliveryZoneName: selectedZone.name,
        pickupLocation: pickupLocationLabel,
        preferredDate,
        preferredTime,
        summary,
      }),
    [
      fullName,
      whatsappPhone,
      email,
      items,
      specialInstructions,
      fulfillment,
      deliveryAddress,
      selectedZone.name,
      pickupLocationLabel,
      preferredDate,
      preferredTime,
      summary,
    ]
  );

  const whatsappUrl = useMemo(
    () => buildWhatsAppBookingUrl(whatsappMessage),
    [whatsappMessage]
  );

  if (items.length === 0) {
    return (
      <div className="max-w-xl mx-auto px-4 py-20 text-center space-y-4">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-[#F8F4EE] dark:bg-[#1D1310] flex items-center justify-center text-[#47180e] dark:text-[#E8A889]">
          <ShoppingBag className="w-6 h-6" />
        </div>
        <h1 className="font-display text-2xl font-bold text-[#1A1715] dark:text-[#F5EFEA]">
          Your shopping bag is empty
        </h1>
        <p className="text-sm text-[#6B625B] dark:text-[#BFAEA6]">
          Add a celebration cake or bakery treat before booking your order on WhatsApp.
        </p>
        <Link
          to="/collections/all"
          className="inline-block px-6 py-3 rounded-xl bg-[#47180e] hover:bg-[#5E2215] dark:bg-[#7D2E1D] text-white text-sm font-semibold"
        >
          Browse Cakes
        </Link>
      </div>
    );
  }

  const handleReviewSummary = (e: React.FormEvent) => {
    e.preventDefault();
    const check = validateWhatsAppBooking({
      fullName,
      whatsappPhone,
      email,
      fulfillment,
      deliveryAddress,
      pickupLocation: pickupLocationLabel,
      preferredDate,
      preferredTime,
      itemCount: items.length,
    });
    if (!check.valid) {
      setErrors(check.errors);
      return;
    }
    setErrors({});
    setStep('summary');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleConfirmWhatsAppBooking = () => {
    const orderNumber = draftOrderRef.current;

    // Prevent duplicate booking submissions if the user re-clicks the WhatsApp link
    if (bookingInitiatedRef === orderNumber || submitting) {
      return;
    }

    setSubmitting(true);
    setBookingInitiatedRef(orderNumber);

    const addressOrOutlet =
      fulfillment === 'pickup'
        ? pickupLocationLabel
        : `${deliveryAddress.trim()} (${selectedZone.name})`;

    // Persist booking record as Awaiting Business Confirmation (cart preserved intentionally)
    fetch('/api/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orderNumber,
        customerName: fullName.trim(),
        email: email.trim(),
        phone: whatsappPhone.trim(),
        fulfillment,
        addressOrOutlet,
        deliveryDate: preferredDate,
        deliveryWindow: preferredTime,
        specialInstructions: specialInstructions.trim(),
        paymentMethod: 'WhatsApp Booking',
        items: items.map((i) => ({
          title: i.title,
          size: i.size,
          flavour: i.flavour,
          decoration: i.decoration,
          quantity: i.quantity,
          unitPrice: i.unitPrice,
          inscription: i.inscription,
        })),
        subtotal: summary.subtotal,
        discountAmount: summary.discount.amount,
        deliveryFee: summary.deliveryFee,
        total: summary.total,
      }),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.order) {
          saveRecentOrder(data.order);
        }
      })
      .catch(() => {
        // Save locally even if offline so customer keeps reference
        saveRecentOrder({
          orderNumber,
          type: 'standard',
          createdAt: new Date().toISOString(),
          customerName: fullName.trim(),
          email: email.trim(),
          phone: whatsappPhone.trim(),
          fulfillment,
          addressOrOutlet,
          deliveryDate: preferredDate,
          deliveryWindow: preferredTime,
          paymentMethod: 'WhatsApp Booking',
          paymentStatus: 'Awaiting Confirmation',
          status: 'Awaiting Business Confirmation',
          specialInstructions: specialInstructions.trim(),
          items: items.map((i) => ({
            title: i.title,
            size: i.size,
            flavour: i.flavour,
            quantity: i.quantity,
            unitPrice: i.unitPrice,
            inscription: i.inscription,
          })),
          subtotal: summary.subtotal,
          discountAmount: summary.discount.amount,
          deliveryFee: summary.deliveryFee,
          total: summary.total,
        });
      })
      .finally(() => {
        setSubmitting(false);
      });
  };

  const handleCopyMessage = async () => {
    try {
      await navigator.clipboard.writeText(whatsappMessage);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14 space-y-8">
      {/* Header & Progress */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-6 border-b border-black/[0.08] dark:border-white/[0.08]">
        <div className="max-w-2xl space-y-2">
          <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#15803D] dark:text-[#4ADE80]">
            <MessageCircle className="w-3.5 h-3.5" />
            <span>Direct WhatsApp Order Booking · No Account or Card Needed</span>
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#1A1715] dark:text-[#F5EFEA]">
            Complete Your Order on WhatsApp
          </h1>
          <p className="text-sm sm:text-base text-[#6B625B] dark:text-[#BFAEA6] leading-relaxed">
            Your cake is just a message away! Review your order details and send your booking directly to our team on WhatsApp. We&apos;ll confirm availability and guide you through the next steps.
          </p>
        </div>

        {/* Step Progress Indicator */}
        <nav aria-label="Booking steps" className="flex items-center gap-2 shrink-0">
          {[
            { id: 'form', num: '1', label: 'Booking Details' },
            { id: 'summary', num: '2', label: 'Review & Send' },
          ].map((s, idx) => {
            const active = step === s.id;
            const completed = step === 'summary' && idx === 0;
            return (
              <div key={s.id} className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (s.id === 'form') setStep('form');
                  }}
                  className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-[#47180e] dark:bg-[#7D2E1D] text-white'
                      : completed
                      ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 cursor-pointer'
                      : 'bg-[#F8F4EE] dark:bg-[#1D1310] text-[#6B625B] dark:text-[#BFAEA6]'
                  }`}
                >
                  <span className="tabular-nums w-5 h-5 rounded-full bg-black/15 dark:bg-white/15 flex items-center justify-center text-[11px]">
                    {completed ? <Check className="w-3 h-3" /> : s.num}
                  </span>
                  <span>{s.label}</span>
                </button>
                {idx === 0 && <span className="text-[#6B625B] dark:text-[#BFAEA6] text-xs">→</span>}
              </div>
            );
          })}
        </nav>
      </div>

      <AnimatePresence mode="wait">
        {step === 'form' ? (
          <motion.div
            key="booking-form-step"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.18 }}
            className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start"
          >
            <form onSubmit={handleReviewSummary} noValidate className="lg:col-span-7 space-y-6">
              {/* 1. Customer Information */}
              <section className="bg-white dark:bg-[#1A110E] rounded-2xl border border-black/10 dark:border-white/10 p-6 space-y-4">
                <h2 className="font-display text-lg font-bold text-[#1A1715] dark:text-[#F5EFEA]">
                  1. Customer Information
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="sm:col-span-2">
                    <label htmlFor="wb-name" className="block text-xs font-semibold text-[#1A1715] dark:text-[#F5EFEA] mb-1.5">
                      Full Name <span className="text-[#47180e] dark:text-[#E8A889]">*</span>
                    </label>
                    <input
                      id="wb-name"
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => {
                        setFullName(e.target.value);
                        setErrors((prev) => ({ ...prev, fullName: '' }));
                      }}
                      placeholder="Amaka Okafor"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-black/15 dark:border-white/15 bg-white dark:bg-[#120B09] text-[#1A1715] dark:text-[#F5EFEA] text-sm"
                    />
                    {errors.fullName && (
                      <p className="text-xs text-[#B91C1C] dark:text-[#FCA5A5] mt-1">{errors.fullName}</p>
                    )}
                  </div>

                  <div>
                    <label htmlFor="wb-phone" className="block text-xs font-semibold text-[#1A1715] dark:text-[#F5EFEA] mb-1.5">
                      WhatsApp Phone Number <span className="text-[#47180e] dark:text-[#E8A889]">*</span>
                    </label>
                    <input
                      id="wb-phone"
                      type="tel"
                      required
                      value={whatsappPhone}
                      onChange={(e) => {
                        setWhatsappPhone(e.target.value);
                        setErrors((prev) => ({ ...prev, whatsappPhone: '' }));
                      }}
                      placeholder="+61-430-401-154"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-black/15 dark:border-white/15 bg-white dark:bg-[#120B09] text-[#1A1715] dark:text-[#F5EFEA] text-sm"
                    />
                    {errors.whatsappPhone && (
                      <p className="text-xs text-[#B91C1C] dark:text-[#FCA5A5] mt-1">{errors.whatsappPhone}</p>
                    )}
                  </div>

                  <div>
                    <label htmlFor="wb-email" className="block text-xs font-semibold text-[#1A1715] dark:text-[#F5EFEA] mb-1.5">
                      Email Address (Optional)
                    </label>
                    <input
                      id="wb-email"
                      type="email"
                      value={email}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        setErrors((prev) => ({ ...prev, email: '' }));
                      }}
                      placeholder="amaka@example.com"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-black/15 dark:border-white/15 bg-white dark:bg-[#120B09] text-[#1A1715] dark:text-[#F5EFEA] text-sm"
                    />
                    {errors.email && (
                      <p className="text-xs text-[#B91C1C] dark:text-[#FCA5A5] mt-1">{errors.email}</p>
                    )}
                  </div>
                </div>
              </section>

              {/* 2. Fulfilment & Schedule */}
              <section className="bg-white dark:bg-[#1A110E] rounded-2xl border border-black/10 dark:border-white/10 p-6 space-y-4">
                <h2 className="font-display text-lg font-bold text-[#1A1715] dark:text-[#F5EFEA]">
                  2. Delivery or Store Pickup
                </h2>

                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setFulfillment('delivery')}
                    className={`p-3.5 rounded-xl border text-left text-sm font-semibold cursor-pointer transition-colors ${
                      fulfillment === 'delivery'
                        ? 'border-[#47180e] dark:border-[#E8A889] bg-[#47180e]/5 dark:bg-[#7D2E1D]/20'
                        : 'border-black/10 dark:border-white/10'
                    }`}
                  >
                    Delivery to Address
                  </button>
                  <button
                    type="button"
                    onClick={() => setFulfillment('pickup')}
                    className={`p-3.5 rounded-xl border text-left text-sm font-semibold cursor-pointer transition-colors ${
                      fulfillment === 'pickup'
                        ? 'border-[#47180e] dark:border-[#E8A889] bg-[#47180e]/5 dark:bg-[#7D2E1D]/20'
                        : 'border-black/10 dark:border-white/10'
                    }`}
                  >
                    Store Pickup (Free)
                  </button>
                </div>

                {fulfillment === 'delivery' ? (
                  <div className="space-y-4">
                    <div>
                      <label htmlFor="wb-zone" className="block text-xs font-semibold text-[#1A1715] dark:text-[#F5EFEA] mb-1.5">
                        Delivery Zone
                      </label>
                      <select
                        id="wb-zone"
                        value={zoneId}
                        onChange={(e) => setZoneId(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-black/15 dark:border-white/15 text-sm bg-white dark:bg-[#120B09] text-[#1A1715] dark:text-[#F5EFEA]"
                      >
                        {DELIVERY_ZONES.map((z) => (
                          <option key={z.id} value={z.id}>
                            {z.name} — {formatUsd(z.fee)} ({z.eta})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label htmlFor="wb-address" className="block text-xs font-semibold text-[#1A1715] dark:text-[#F5EFEA] mb-1.5">
                        Delivery Address &amp; Landmark <span className="text-[#47180e] dark:text-[#E8A889]">*</span>
                      </label>
                      <input
                        id="wb-address"
                        type="text"
                        required
                        value={deliveryAddress}
                        onChange={(e) => {
                          setDeliveryAddress(e.target.value);
                          setErrors((prev) => ({ ...prev, deliveryAddress: '' }));
                        }}
                        placeholder="12 Guroman Drive, Everleigh Estate, Greenbank QLD 4124"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-black/15 dark:border-white/15 bg-white dark:bg-[#120B09] text-[#1A1715] dark:text-[#F5EFEA] text-sm"
                      />
                      {errors.deliveryAddress && (
                        <p className="text-xs text-[#B91C1C] dark:text-[#FCA5A5] mt-1">{errors.deliveryAddress}</p>
                      )}
                    </div>
                  </div>
                ) : (
                  <div>
                    <label htmlFor="wb-outlet" className="block text-xs font-semibold text-[#1A1715] dark:text-[#F5EFEA] mb-1.5">
                      Preferred Pickup Location <span className="text-[#47180e] dark:text-[#E8A889]">*</span>
                    </label>
                    <select
                      id="wb-outlet"
                      value={outletId}
                      onChange={(e) => setOutletId(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-black/15 dark:border-white/15 text-sm bg-white dark:bg-[#120B09] text-[#1A1715] dark:text-[#F5EFEA]"
                    >
                      {STORE_OUTLETS.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.name} — {o.address}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="wb-date" className="block text-xs font-semibold text-[#1A1715] dark:text-[#F5EFEA] mb-1.5">
                      Preferred {fulfillment === 'pickup' ? 'Pickup' : 'Delivery'} Date{' '}
                      <span className="text-[#47180e] dark:text-[#E8A889]">*</span>
                    </label>
                    <input
                      id="wb-date"
                      type="date"
                      required
                      value={preferredDate}
                      onChange={(e) => {
                        setPreferredDate(e.target.value);
                        setErrors((prev) => ({ ...prev, preferredDate: '' }));
                      }}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-black/15 dark:border-white/15 bg-white dark:bg-[#120B09] text-[#1A1715] dark:text-[#F5EFEA] text-sm"
                    />
                    {errors.preferredDate && (
                      <p className="text-xs text-[#B91C1C] dark:text-[#FCA5A5] mt-1">{errors.preferredDate}</p>
                    )}
                  </div>
                  <div>
                    <label htmlFor="wb-time" className="block text-xs font-semibold text-[#1A1715] dark:text-[#F5EFEA] mb-1.5">
                      Preferred Time Window <span className="text-[#47180e] dark:text-[#E8A889]">*</span>
                    </label>
                    <select
                      id="wb-time"
                      value={preferredTime}
                      onChange={(e) => setPreferredTime(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-black/15 dark:border-white/15 text-sm bg-white dark:bg-[#120B09] text-[#1A1715] dark:text-[#F5EFEA]"
                    >
                      <option>10:00 AM – 12:00 PM</option>
                      <option>12:00 PM – 2:00 PM</option>
                      <option>2:00 PM – 4:00 PM</option>
                      <option>4:00 PM – 6:30 PM</option>
                    </select>
                  </div>
                </div>
              </section>

              {/* 3. Special Instructions */}
              <section className="bg-white dark:bg-[#1A110E] rounded-2xl border border-black/10 dark:border-white/10 p-6 space-y-3">
                <h2 className="font-display text-lg font-bold text-[#1A1715] dark:text-[#F5EFEA]">
                  3. Special Instructions (Optional)
                </h2>
                <label htmlFor="wb-instructions" className="block text-xs text-[#6B625B] dark:text-[#BFAEA6]">
                  Add colour notes, cake inscription requests, allergy details, or gate directions for our team.
                </label>
                <textarea
                  id="wb-instructions"
                  rows={3}
                  value={specialInstructions}
                  onChange={(e) => setSpecialInstructions(e.target.value)}
                  placeholder="e.g. Please write 'Happy Birthday Amaka' in gold icing and call on arrival."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-black/15 dark:border-white/15 bg-white dark:bg-[#120B09] text-[#1A1715] dark:text-[#F5EFEA] text-sm"
                />
              </section>

              <button
                type="submit"
                className="w-full py-4 px-6 rounded-xl bg-[#47180e] hover:bg-[#5E2215] dark:bg-[#7D2E1D] dark:hover:bg-[#943824] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer shadow-xs"
              >
                <span>Review Order Summary</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>

            {/* Live Bag Overview */}
            <aside className="lg:col-span-5 bg-[#F8F4EE] dark:bg-[#1D1310] rounded-2xl border border-black/[0.08] dark:border-white/[0.08] p-6 space-y-5 lg:sticky lg:top-28">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-bold text-[#1A1715] dark:text-[#F5EFEA]">
                  Your Selected Cakes ({summary.itemCount})
                </h2>
                <Link
                  to="/collections/all"
                  className="text-xs font-semibold text-[#47180e] dark:text-[#E8A889] hover:underline"
                >
                  + Add more
                </Link>
              </div>

              <ul className="divide-y divide-black/10 dark:divide-white/10">
                {items.map((item) => (
                  <li key={item.id} className="py-3.5 first:pt-0 flex gap-3 items-start">
                    <div className="w-16 h-14 rounded-xl overflow-hidden bg-white dark:bg-[#271A16] shrink-0">
                      <CakeImage src={item.image} alt={item.title} className="w-full h-full object-cover" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm font-bold text-[#1A1715] dark:text-[#F5EFEA] truncate">
                          {item.title}
                        </p>
                        <button
                          type="button"
                          onClick={() => removeItem(item.id)}
                          aria-label={`Remove ${item.title}`}
                          className="p-1 text-[#6B625B] dark:text-[#BFAEA6] hover:text-[#47180e] dark:hover:text-[#E8A889] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <p className="text-xs text-[#6B625B] dark:text-[#BFAEA6] truncate">
                        {item.size} · {item.flavour}
                      </p>
                      {item.decoration && (
                        <p className="text-xs text-[#6B625B] dark:text-[#BFAEA6] truncate">
                          Customisation: {item.decoration}
                        </p>
                      )}
                      {item.inscription && (
                        <p className="text-xs text-[#6B625B] dark:text-[#BFAEA6] italic truncate">
                          “{item.inscription}”
                        </p>
                      )}
                      <div className="mt-2 flex items-center justify-between">
                        <div className="inline-flex items-center border border-black/15 dark:border-white/15 rounded-lg bg-white dark:bg-[#120B09]">
                          <button
                            type="button"
                            onClick={() => updateQuantity(item.id, item.quantity - 1)}
                            aria-label={`Decrease quantity for ${item.title}`}
                            className="p-1 hover:bg-[#F8F4EE] dark:hover:bg-[#271A16] cursor-pointer"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <span className="tabular-nums px-2 text-xs font-semibold">{item.quantity}</span>
                          <button
                            type="button"
                            onClick={() => updateQuantity(item.id, item.quantity + 1)}
                            aria-label={`Increase quantity for ${item.title}`}
                            className="p-1 hover:bg-[#F8F4EE] dark:hover:bg-[#271A16] cursor-pointer"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>
                        <span className="tabular-nums text-sm font-semibold text-[#1A1715] dark:text-[#F5EFEA]">
                          {formatUsd(item.unitPrice * item.quantity)}
                        </span>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>

              <div className="flex gap-2 pt-2">
                <input
                  type="text"
                  value={promoInput}
                  onChange={(e) => setPromoInput(e.target.value)}
                  placeholder="Promo code (e.g. VILLA10)"
                  aria-label="Promo code"
                  className="flex-1 px-3 py-2 text-xs rounded-lg bg-white dark:bg-[#120B09] text-[#1A1715] dark:text-[#F5EFEA] border border-black/15 dark:border-white/15"
                />
                <button
                  type="button"
                  onClick={() => setDiscountCode(promoInput)}
                  className="px-3.5 py-2 rounded-lg bg-[#47180e] dark:bg-[#7D2E1D] text-white text-xs font-semibold cursor-pointer"
                >
                  Apply
                </button>
              </div>
              {summary.discount.message && (
                <p
                  className={`text-xs ${
                    summary.discount.valid
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-[#47180e] dark:text-[#E8A889]'
                  }`}
                >
                  {summary.discount.message}
                </p>
              )}

              <div className="space-y-2 pt-3 border-t border-black/10 dark:border-white/10 text-sm">
                <div className="flex justify-between text-[#6B625B] dark:text-[#BFAEA6]">
                  <span>Subtotal</span>
                  <span className="tabular-nums font-medium text-[#1A1715] dark:text-[#F5EFEA]">
                    {formatUsd(summary.subtotal)}
                  </span>
                </div>
                {summary.discount.amount > 0 && (
                  <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                    <span>Discount ({summary.discount.code})</span>
                    <span className="tabular-nums font-medium">-{formatUsd(summary.discount.amount)}</span>
                  </div>
                )}
                <div className="flex justify-between text-[#6B625B] dark:text-[#BFAEA6]">
                  <span>{fulfillment === 'pickup' ? 'Store Pickup' : 'Estimated Delivery Fee'}</span>
                  <span className="tabular-nums font-medium text-[#1A1715] dark:text-[#F5EFEA]">
                    {summary.deliveryFee === 0 ? 'Free' : formatUsd(summary.deliveryFee)}
                  </span>
                </div>
                <div className="flex justify-between pt-2 border-t border-black/10 dark:border-white/10 text-base font-bold text-[#1A1715] dark:text-[#F5EFEA]">
                  <span>Estimated Total</span>
                  <span className="tabular-nums text-[#47180e] dark:text-[#E8A889]">
                    {formatUsd(summary.total)}
                  </span>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-white dark:bg-[#120B09] border border-black/[0.06] dark:border-white/[0.08] text-xs text-[#6B625B] dark:text-[#BFAEA6] leading-relaxed">
                No online card payment is collected here. Once you send your booking on WhatsApp, our team confirms cake availability and shares payment options directly.
              </div>
            </aside>
          </motion.div>
        ) : (
          <motion.div
            key="booking-summary-step"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.18 }}
            className="max-w-4xl mx-auto space-y-6"
          >
            {bookingInitiatedRef && (
              <div className="p-6 rounded-2xl bg-emerald-50 dark:bg-emerald-950/35 border border-emerald-600/30 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
                      Status: Awaiting Business Confirmation
                    </p>
                    <h2 className="font-display text-xl font-bold text-[#1A1715] dark:text-[#F5EFEA] mt-0.5">
                      WhatsApp Booking Initiated · Ref {bookingInitiatedRef}
                    </h2>
                  </div>
                  <span className="px-3 py-1 rounded-full bg-amber-100 dark:bg-amber-900/50 text-amber-900 dark:text-amber-200 text-xs font-semibold">
                    Awaiting Availability &amp; Payment Steps
                  </span>
                </div>
                <p className="text-sm text-[#1A1715]/85 dark:text-[#F5EFEA]/85 leading-relaxed">
                  Please send the pre-filled message inside WhatsApp. Your order is not marked as paid or confirmed until our bakery team replies to your message on WhatsApp. Your shopping bag is preserved in case you need to adjust anything.
                </p>
                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <Link
                    to="/collections/all"
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#47180e] dark:bg-[#7D2E1D] text-white text-xs font-semibold"
                  >
                    Browse More Cakes →
                  </Link>
                  <button
                    type="button"
                    onClick={clearCart}
                    className="px-4 py-2 rounded-xl border border-black/15 dark:border-white/15 bg-white dark:bg-[#120B09] text-xs font-semibold text-[#1A1715] dark:text-[#F5EFEA] cursor-pointer"
                  >
                    Clear Shopping Bag
                  </button>
                </div>
              </div>
            )}

            <div className="bg-white dark:bg-[#1A110E] rounded-3xl border border-black/10 dark:border-white/10 p-6 sm:p-8 space-y-8">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-black/10 dark:border-white/10">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#47180e] dark:text-[#E8A889]">
                    Step 2 · Final Review
                  </p>
                  <h2 className="font-display text-2xl font-bold text-[#1A1715] dark:text-[#F5EFEA] mt-0.5">
                    Order Summary
                  </h2>
                </div>
                <span className="tabular-nums text-xs font-semibold text-[#6B625B] dark:text-[#BFAEA6]">
                  Ref: {draftOrderRef.current}
                </span>
              </div>

              {/* Customer & Fulfilment Details */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="p-5 rounded-2xl bg-[#F8F4EE] dark:bg-[#1D1310] space-y-2 text-sm">
                  <p className="font-display font-bold text-[#1A1715] dark:text-[#F5EFEA]">Customer Details</p>
                  <p className="text-[#1A1715] dark:text-[#F5EFEA] font-medium">{fullName}</p>
                  <p className="text-xs text-[#6B625B] dark:text-[#BFAEA6]">WhatsApp: {whatsappPhone}</p>
                  <p className="text-xs text-[#6B625B] dark:text-[#BFAEA6]">
                    Email: {email.trim() || 'Not provided'}
                  </p>
                </div>

                <div className="p-5 rounded-2xl bg-[#F8F4EE] dark:bg-[#1D1310] space-y-2 text-sm">
                  <p className="font-display font-bold text-[#1A1715] dark:text-[#F5EFEA]">
                    {fulfillment === 'pickup' ? 'Store Pickup Details' : 'Delivery Details'}
                  </p>
                  <p className="text-xs text-[#1A1715] dark:text-[#F5EFEA] flex items-start gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-[#47180e] dark:text-[#E8A889] shrink-0 mt-0.5" />
                    <span>
                      {fulfillment === 'pickup'
                        ? pickupLocationLabel
                        : `${deliveryAddress} (${selectedZone.name})`}
                    </span>
                  </p>
                  <p className="text-xs text-[#6B625B] dark:text-[#BFAEA6] flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-[#47180e] dark:text-[#E8A889] shrink-0" />
                    <span>
                      {preferredDate} · {preferredTime}
                    </span>
                  </p>
                </div>
              </div>

              {/* Products List */}
              <div className="space-y-3">
                <h3 className="font-display text-base font-bold text-[#1A1715] dark:text-[#F5EFEA]">
                  Selected Items ({summary.itemCount})
                </h3>
                <ul className="divide-y divide-black/10 dark:divide-white/10 border-y border-black/10 dark:border-white/10">
                  {items.map((item) => (
                    <li key={item.id} className="py-4 flex items-center gap-4">
                      <div className="w-20 h-16 rounded-xl overflow-hidden bg-[#F8F4EE] dark:bg-[#271A16] shrink-0">
                        <CakeImage src={item.image} alt={item.title} className="w-full h-full object-cover" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="font-display font-bold text-sm sm:text-base text-[#1A1715] dark:text-[#F5EFEA]">
                          {item.title}
                        </p>
                        <p className="text-xs text-[#6B625B] dark:text-[#BFAEA6] mt-0.5">
                          Size: {item.size} · Flavour: {item.flavour}
                          {item.decoration ? ` · Customisation: ${item.decoration}` : ''}
                        </p>
                        {item.inscription && (
                          <p className="text-xs text-[#6B625B] dark:text-[#BFAEA6] italic mt-0.5">
                            Cake Message: “{item.inscription}”
                          </p>
                        )}
                        <p className="tabular-nums text-xs text-[#6B625B] dark:text-[#BFAEA6] mt-1">
                          Qty: {item.quantity} × {formatUsd(item.unitPrice)}
                        </p>
                      </div>
                      <span className="tabular-nums font-bold text-sm sm:text-base text-[#1A1715] dark:text-[#F5EFEA]">
                        {formatUsd(item.unitPrice * item.quantity)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Special Instructions & Totals */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
                <div className="md:col-span-6 p-4 rounded-2xl bg-[#F8F4EE] dark:bg-[#1D1310] space-y-1.5 text-xs">
                  <p className="font-semibold text-[#1A1715] dark:text-[#F5EFEA]">Special Instructions</p>
                  <p className="text-[#6B625B] dark:text-[#BFAEA6] leading-relaxed">
                    {specialInstructions.trim() || 'None provided'}
                  </p>
                </div>

                <div className="md:col-span-6 space-y-2 text-sm bg-[#F8F4EE] dark:bg-[#1D1310] p-5 rounded-2xl">
                  <div className="flex justify-between text-[#6B625B] dark:text-[#BFAEA6]">
                    <span>Subtotal</span>
                    <span className="tabular-nums font-medium text-[#1A1715] dark:text-[#F5EFEA]">
                      {formatUsd(summary.subtotal)}
                    </span>
                  </div>
                  {summary.discount.amount > 0 && (
                    <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                      <span>Discount ({summary.discount.code})</span>
                      <span className="tabular-nums font-medium">-{formatUsd(summary.discount.amount)}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-[#6B625B] dark:text-[#BFAEA6]">
                    <span>{fulfillment === 'pickup' ? 'Store Pickup' : 'Delivery Fee'}</span>
                    <span className="tabular-nums font-medium text-[#1A1715] dark:text-[#F5EFEA]">
                      {summary.deliveryFee === 0 ? 'Free' : formatUsd(summary.deliveryFee)}
                    </span>
                  </div>
                  <div className="flex justify-between pt-2.5 border-t border-black/10 dark:border-white/10 text-base font-bold text-[#1A1715] dark:text-[#F5EFEA]">
                    <span>Total Estimated Order Value</span>
                    <span className="tabular-nums text-lg text-[#47180e] dark:text-[#E8A889]">
                      {formatUsd(summary.total)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Message Preview */}
              <details className="rounded-2xl border border-black/10 dark:border-white/10 bg-[#F8F4EE]/60 dark:bg-[#120B09] p-4 text-xs">
                <summary className="cursor-pointer font-semibold text-[#1A1715] dark:text-[#F5EFEA] flex items-center justify-between">
                  <span>Preview WhatsApp Booking Message</span>
                </summary>
                <div className="mt-3 space-y-2">
                  <pre className="whitespace-pre-wrap font-sans text-xs text-[#1A1715] dark:text-[#F5EFEA] bg-white dark:bg-[#1A110E] p-4 rounded-xl border border-black/10 dark:border-white/10 overflow-x-auto">
                    {whatsappMessage}
                  </pre>
                  <button
                    type="button"
                    onClick={handleCopyMessage}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-black/15 dark:border-white/15 bg-white dark:bg-[#1A110E] text-xs font-semibold cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>{copied ? 'Copied!' : 'Copy Message'}</span>
                  </button>
                </div>
              </details>

              {/* Two Action Buttons: Edit Order & Confirm & Book on WhatsApp */}
              <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between gap-4 pt-2">
                <button
                  type="button"
                  onClick={() => setStep('form')}
                  className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl border border-black/15 dark:border-white/15 hover:bg-[#F8F4EE] dark:hover:bg-[#271A16] text-sm font-semibold text-[#1A1715] dark:text-[#F5EFEA] transition-colors cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <Edit3 className="w-4 h-4" />
                  <span>Edit Order</span>
                </button>

                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={handleConfirmWhatsAppBooking}
                  className="inline-flex items-center justify-center gap-2.5 px-8 py-4 rounded-xl bg-[#25D366] hover:bg-[#1EBE5B] text-white text-sm sm:text-base font-bold shadow-md transition-colors"
                >
                  <MessageCircle className="w-5 h-5" />
                  <span>
                    {bookingInitiatedRef ? 'Open WhatsApp Again' : 'Confirm & Book on WhatsApp'}
                  </span>
                </a>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
