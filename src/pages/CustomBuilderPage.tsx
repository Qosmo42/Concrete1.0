import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'motion/react';
import { ArrowLeft, ArrowRight, CheckCircle2, ShoppingBag, Sparkles } from 'lucide-react';
import { calculateCustomCakePrice, DELIVERY_ZONES, formatUsd } from '../utils/commerce';
import { STORE_OUTLETS } from '../data/stores';
import { IMAGES } from '../data/catalog';
import { usePageMeta, useStore } from '../context/StoreContext';

const OCCASIONS = [
  { id: 'birthday', label: 'Birthday' },
  { id: 'wedding', label: 'Wedding' },
  { id: 'anniversary', label: 'Anniversary' },
  { id: 'corporate', label: 'Corporate Event' },
  { id: 'baby-shower', label: 'Baby Shower' },
  { id: 'graduation', label: 'Graduation' },
  { id: 'special', label: 'Special Celebration' },
];

const SIZES = [
  { id: 'single-6', label: 'Single 6" Petite', guests: '4–6 guests' },
  { id: 'single-8', label: 'Single 8" Classic', guests: '8–12 guests' },
  { id: 'single-10', label: 'Single 10" Party', guests: '15–22 guests' },
  { id: 'double-10', label: 'Double 10" Tall', guests: '30–45 guests' },
  { id: 'double-12', label: 'Double 12" Grand', guests: '50–70 guests' },
  { id: 'triple-tier', label: '3-Tier Showpiece', guests: '90–120 guests' },
];

const SHAPES = [
  { id: 'round', label: 'Classic Round' },
  { id: 'square', label: 'Modern Square' },
  { id: 'heart', label: 'Romantic Heart' },
  { id: 'rectangle', label: 'Celebration Sheet' },
];

const FLAVOURS = [
  { id: 'vanilla', label: 'Madagascan Vanilla' },
  { id: 'marble', label: 'Vanilla & Cocoa Marble' },
  { id: 'red-velvet', label: 'Crimson Red Velvet' },
  { id: 'chocolate', label: 'Belgian Chocolate Magic' },
  { id: 'double-delight', label: 'Double Delight' },
  { id: 'fruit', label: 'Traditional Spiced Fruit' },
];

const ICING_TYPES = [
  { id: 'buttercream', label: 'Whipped Buttercream', note: 'Light, silky finish' },
  { id: 'whipped-cream', label: 'Fresh Whipped Cream', note: 'Airy dessert style' },
  { id: 'fondant', label: 'Satin Rolled Fondant', note: 'Crisp sculpted edge' },
];

const COLOURS = [
  { name: 'Ivory Cream', hex: '#FAF3E6' },
  { name: 'Blush Rose', hex: '#F3C6CF' },
  { name: 'Villa Mahogany', hex: '#47180e' },
  { name: 'Champagne Gold', hex: '#E8C56B' },
  { name: 'Sage Mint', hex: '#B9D3C2' },
  { name: 'Sky Pastel', hex: '#BFD9EA' },
  { name: 'Cocoa Espresso', hex: '#3D271E' },
];

const DECORATION_STYLES = [
  { id: 'classic', label: 'Classic Rosettes & Piping' },
  { id: 'floral-drip', label: 'Fresh Roses & Ganache Drip' },
  { id: 'gold-leaf', label: 'Edible Gold Leaf & Pearls' },
  { id: 'themed-sculpt', label: 'Sculpted Bows & Custom Topper' },
];

const STEP_LABELS = [
  'Occasion',
  'Size & Guests',
  'Shape',
  'Flavour',
  'Icing & Colours',
  'Message & Style',
  'Delivery or Pickup',
  'Date & Submit',
];

export function CustomBuilderPage() {
  usePageMeta(
    'Custom Cake Builder | Design Your Cake Online – OneBakeVilla',
    'Build your own celebration cake in 8 steps: choose occasion, size, shape, flavour, icing, colours, inscription, and delivery or pickup.'
  );

  const { addToCart, saveRecentOrder } = useStore();
  const [step, setStep] = useState(1);

  const [occasionId, setOccasionId] = useState('birthday');
  const [sizeId, setSizeId] = useState('single-10');
  const [shapeId, setShapeId] = useState('round');
  const [flavourId, setFlavourId] = useState('double-delight');
  const [icingId, setIcingId] = useState('buttercream');
  const [baseColour, setBaseColour] = useState(COLOURS[0]);
  const [accentColour, setAccentColour] = useState(COLOURS[2]);
  const [decorationStyleId, setDecorationStyleId] = useState('floral-drip');
  const [message, setMessage] = useState('');
  const [notes, setNotes] = useState('');

  const [fulfillment, setFulfillment] = useState<'delivery' | 'pickup'>('delivery');
  const [zoneId, setZoneId] = useState(DELIVERY_ZONES[0].id);
  const [outletId, setOutletId] = useState(STORE_OUTLETS[0].id);
  const [address, setAddress] = useState('');
  const [deliveryDate, setDeliveryDate] = useState('2026-12-16');
  const [deliveryWindow, setDeliveryWindow] = useState('12:00 PM – 2:00 PM');

  const [customerName, setCustomerName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [submittedOrder, setSubmittedOrder] = useState<string | null>(null);

  const pricing = useMemo(
    () =>
      calculateCustomCakePrice({
        sizeId,
        shapeId,
        flavourId,
        icingId,
        decorationStyleId,
        fulfillment,
        zoneId,
      }),
    [sizeId, shapeId, flavourId, icingId, decorationStyleId, fulfillment, zoneId]
  );

  const occasionLabel = OCCASIONS.find((o) => o.id === occasionId)?.label ?? 'Celebration';
  const sizeMeta = SIZES.find((s) => s.id === sizeId) ?? SIZES[2];
  const shapeLabel = SHAPES.find((s) => s.id === shapeId)?.label ?? 'Round';
  const flavourLabel = FLAVOURS.find((f) => f.id === flavourId)?.label ?? 'Vanilla';
  const icingLabel = ICING_TYPES.find((i) => i.id === icingId)?.label ?? 'Buttercream';
  const decoLabel = DECORATION_STYLES.find((d) => d.id === decorationStyleId)?.label ?? 'Classic';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!customerName.trim() || !email.trim() || !phone.trim()) {
      setError('Please enter your name, email address, and phone number.');
      return;
    }
    if (fulfillment === 'delivery' && !address.trim()) {
      setError('Please provide your delivery street address.');
      return;
    }

    setSubmitting(true);
    try {
      const selectedOutlet = STORE_OUTLETS.find((o) => o.id === outletId);
      const selectedZone = DELIVERY_ZONES.find((z) => z.id === zoneId);
      const addressOrOutlet =
        fulfillment === 'pickup'
          ? `${selectedOutlet?.name} — ${selectedOutlet?.address}`
          : `${address.trim()} (${selectedZone?.name})`;

      const res = await fetch('/api/custom-orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName,
          email,
          phone,
          occasionLabel,
          sizeLabel: `${sizeMeta.label} (${sizeMeta.guests})`,
          flavourLabel,
          message,
          fulfillment,
          addressOrOutlet,
          deliveryDate,
          deliveryWindow,
          basePrice: pricing.basePrice,
          deliveryFee: pricing.deliveryFee,
          total: pricing.total,
          specs: {
            occasion: occasionLabel,
            size: sizeMeta.label,
            shape: shapeLabel,
            flavour: flavourLabel,
            icing: icingLabel,
            baseColour: baseColour.name,
            accentColour: accentColour.name,
            decorationStyle: decoLabel,
            notes,
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not submit custom cake request.');
      }
      saveRecentOrder(data.order);
      setSubmittedOrder(data.order.orderNumber);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddCustomToBag = () => {
    addToCart({
      productId: `custom-${occasionId}-${sizeId}`,
      handle: 'onebakevilla-premium',
      title: `Custom ${occasionLabel} Cake`,
      image: IMAGES.customFondant,
      size: `${sizeMeta.label} · ${shapeLabel}`,
      flavour: `${flavourLabel} (${icingLabel})`,
      decoration: `${baseColour.name} & ${accentColour.name} · ${decoLabel}`,
      inscription: message.trim() || undefined,
      unitPrice: pricing.basePrice,
      quantity: 1,
    });
  };

  if (submittedOrder) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-16 text-center space-y-6">
        <div className="w-16 h-16 mx-auto rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 flex items-center justify-center">
          <CheckCircle2 className="w-8 h-8" />
        </div>
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#47180e] dark:text-[#E8A889]">
            Custom Cake Request Received
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#1A1715] dark:text-[#F5EFEA] mt-2">
            Reference #{submittedOrder}
          </h1>
          <p className="text-sm sm:text-base text-[#6B625B] dark:text-[#BFAEA6] mt-3 leading-relaxed">
            Our OneBakeVilla Cake Studio team has received your {sizeMeta.label} {flavourLabel} design for {deliveryDate}. You can track your request anytime using your order number and email ({email}).
          </p>
        </div>
        <div className="bg-[#F8F4EE] dark:bg-[#1D1310] rounded-2xl p-6 text-left text-sm space-y-2 border border-black/[0.06] dark:border-white/[0.08]">
          <div className="flex justify-between">
            <span className="text-[#6B625B] dark:text-[#BFAEA6]">Estimated Total</span>
            <span className="tabular-nums font-bold text-[#1A1715] dark:text-[#F5EFEA]">{formatUsd(pricing.total)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#6B625B] dark:text-[#BFAEA6]">Schedule</span>
            <span className="font-medium text-[#1A1715] dark:text-[#F5EFEA]">{deliveryDate} · {deliveryWindow}</span>
          </div>
        </div>
        <div className="flex flex-wrap justify-center gap-3">
          <Link
            to={`/pages/track-order?order=${encodeURIComponent(submittedOrder)}&contact=${encodeURIComponent(email)}`}
            className="px-6 py-3 rounded-xl bg-[#47180e] hover:bg-[#5E2215] dark:bg-[#7D2E1D] dark:hover:bg-[#943824] text-white text-sm font-semibold"
          >
            Track Custom Order
          </Link>
          <button
            type="button"
            onClick={() => {
              setSubmittedOrder(null);
              setStep(1);
            }}
            className="px-6 py-3 rounded-xl border border-black/15 dark:border-white/15 text-sm font-semibold cursor-pointer"
          >
            Design Another Cake
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14">
      <div className="max-w-2xl mb-8">
        <p className="text-xs font-semibold uppercase tracking-wider text-[#47180e] dark:text-[#E8A889] mb-1.5">
          Bespoke Cake Studio
        </p>
        <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#1A1715] dark:text-[#F5EFEA]">
          Build Your Own Cake
        </h1>
        <p className="text-sm sm:text-base text-[#6B625B] dark:text-[#BFAEA6] mt-2">
          Design your celebration cake in 8 guided steps with live USD pricing.
        </p>
      </div>

      {/* Step Indicator */}
      <div className="mb-8 overflow-x-auto pb-2">
        <ol className="flex items-center gap-2 min-w-max">
          {STEP_LABELS.map((label, idx) => {
            const num = idx + 1;
            const active = step === num;
            const done = step > num;
            return (
              <li key={label}>
                <button
                  type="button"
                  onClick={() => setStep(num)}
                  className={`inline-flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#47180e] dark:bg-[#7D2E1D] text-white'
                      : done
                      ? 'bg-[#F8F4EE] dark:bg-[#271A16] text-[#1A1715] dark:text-[#F5EFEA]'
                      : 'bg-white dark:bg-[#1A110E] border border-black/10 dark:border-white/10 text-[#6B625B] dark:text-[#BFAEA6]'
                  }`}
                >
                  <span className="tabular-nums">{num}.</span>
                  <span>{label}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Main Step Area */}
        <div className="lg:col-span-8 bg-white dark:bg-[#1A110E] rounded-3xl border border-black/[0.08] dark:border-white/[0.08] p-6 sm:p-8">
          <motion.div
            key={step}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.14 }}
            className="space-y-6"
          >
            {step === 1 && (
              <div>
                <h2 className="font-display text-2xl font-bold text-[#1A1715] dark:text-[#F5EFEA] mb-2">
                  Step 1: What are we celebrating?
                </h2>
                <p className="text-sm text-[#6B625B] dark:text-[#BFAEA6] mb-5">Select the occasion for your custom cake.</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {OCCASIONS.map((occ) => (
                    <button
                      key={occ.id}
                      type="button"
                      onClick={() => setOccasionId(occ.id)}
                      className={`p-4 rounded-xl border text-left text-sm font-semibold transition-colors cursor-pointer ${
                        occasionId === occ.id
                          ? 'border-[#47180e] dark:border-[#E8A889] bg-[#47180e]/5 dark:bg-[#7D2E1D]/20 text-[#47180e] dark:text-[#E8A889]'
                          : 'border-black/10 dark:border-white/10 hover:border-black/25 dark:hover:border-white/25 text-[#1A1715] dark:text-[#F5EFEA]'
                      }`}
                    >
                      {occ.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {step === 2 && (
              <div>
                <h2 className="font-display text-2xl font-bold text-[#1A1715] dark:text-[#F5EFEA] mb-2">
                  Step 2: Select Cake Size &amp; Guest Capacity
                </h2>
                <p className="text-sm text-[#6B625B] dark:text-[#BFAEA6] mb-5">Choose the tier height and portion count.</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {SIZES.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setSizeId(s.id)}
                      className={`p-4 rounded-xl border text-left transition-colors cursor-pointer ${
                        sizeId === s.id
                          ? 'border-[#47180e] dark:border-[#E8A889] bg-[#47180e]/5 dark:bg-[#7D2E1D]/20'
                          : 'border-black/10 dark:border-white/10 hover:border-black/25 dark:hover:border-white/25'
                      }`}
                    >
                      <p className="font-display text-sm font-bold text-[#1A1715] dark:text-[#F5EFEA]">{s.label}</p>
                      <p className="text-xs text-[#6B625B] dark:text-[#BFAEA6] mt-0.5">Serves {s.guests}</p>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {step === 3 && (
              <div>
                <h2 className="font-display text-2xl font-bold text-[#1A1715] dark:text-[#F5EFEA] mb-2">
                  Step 3: Select Cake Shape
                </h2>
                <p className="text-sm text-[#6B625B] dark:text-[#BFAEA6] mb-5">Pick the silhouette for your cake tiers.</p>
                <div className="grid grid-cols-2 gap-3">
                  {SHAPES.map((sh) => (
                    <button
                      key={sh.id}
                      type="button"
                      onClick={() => setShapeId(sh.id)}
                      className={`p-5 rounded-xl border text-left transition-colors cursor-pointer ${
                        shapeId === sh.id
                          ? 'border-[#47180e] dark:border-[#E8A889] bg-[#47180e]/5 dark:bg-[#7D2E1D]/20 text-[#47180e] dark:text-[#E8A889]'
                          : 'border-black/10 dark:border-white/10 hover:border-black/25 dark:hover:border-white/25 text-[#1A1715] dark:text-[#F5EFEA]'
                      }`}
                    >
                      <span className="font-display text-base font-bold">{sh.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {step === 4 && (
              <div>
                <h2 className="font-display text-2xl font-bold text-[#1A1715] dark:text-[#F5EFEA] mb-2">
                  Step 4: Select Sponge Flavour
                </h2>
                <p className="text-sm text-[#6B625B] dark:text-[#BFAEA6] mb-5">All sponges are baked fresh to order.</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {FLAVOURS.map((fl) => (
                    <button
                      key={fl.id}
                      type="button"
                      onClick={() => setFlavourId(fl.id)}
                      className={`p-4 rounded-xl border text-left text-sm font-semibold transition-colors cursor-pointer ${
                        flavourId === fl.id
                          ? 'border-[#47180e] dark:border-[#E8A889] bg-[#47180e]/5 dark:bg-[#7D2E1D]/20 text-[#47180e] dark:text-[#E8A889]'
                          : 'border-black/10 dark:border-white/10 hover:border-black/25 dark:hover:border-white/25 text-[#1A1715] dark:text-[#F5EFEA]'
                      }`}
                    >
                      {fl.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {step === 5 && (
              <div className="space-y-6">
                <div>
                  <h2 className="font-display text-2xl font-bold text-[#1A1715] dark:text-[#F5EFEA] mb-2">
                    Step 5: Icing Type, Base &amp; Decoration Colours
                  </h2>
                  <p className="text-sm text-[#6B625B] dark:text-[#BFAEA6]">Choose your frosting finish and colour palette.</p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {ICING_TYPES.map((ic) => (
                    <button
                      key={ic.id}
                      type="button"
                      onClick={() => setIcingId(ic.id)}
                      className={`p-4 rounded-xl border text-left transition-colors cursor-pointer ${
                        icingId === ic.id
                          ? 'border-[#47180e] dark:border-[#E8A889] bg-[#47180e]/5 dark:bg-[#7D2E1D]/20'
                          : 'border-black/10 dark:border-white/10 hover:border-black/25 dark:hover:border-white/25'
                      }`}
                    >
                      <p className="font-display text-sm font-bold text-[#1A1715] dark:text-[#F5EFEA]">{ic.label}</p>
                      <p className="text-xs text-[#6B625B] dark:text-[#BFAEA6] mt-0.5">{ic.note}</p>
                    </button>
                  ))}
                </div>

                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#1A1715] dark:text-[#F5EFEA] mb-2.5">
                    Base Icing Colour: {baseColour.name}
                  </p>
                  <div className="flex flex-wrap gap-3">
                    {COLOURS.map((c) => (
                      <button
                        key={`base-${c.name}`}
                        type="button"
                        onClick={() => setBaseColour(c)}
                        aria-label={`Base colour ${c.name}`}
                        className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-medium cursor-pointer ${
                          baseColour.name === c.name
                            ? 'border-[#47180e] dark:border-[#E8A889] ring-1 ring-[#47180e] dark:ring-[#E8A889]'
                            : 'border-black/10 dark:border-white/15'
                        }`}
                      >
                        <span
                          className="w-4 h-4 rounded-full border border-black/15 dark:border-white/20"
                          style={{ backgroundColor: c.hex }}
                        />
                        <span>{c.name}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#1A1715] dark:text-[#F5EFEA] mb-2.5">
                    Decoration Accent Colour: {accentColour.name}
                  </p>
                  <div className="flex flex-wrap gap-3">
                    {COLOURS.map((c) => (
                      <button
                        key={`accent-${c.name}`}
                        type="button"
                        onClick={() => setAccentColour(c)}
                        aria-label={`Accent colour ${c.name}`}
                        className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-medium cursor-pointer ${
                          accentColour.name === c.name
                            ? 'border-[#47180e] dark:border-[#E8A889] ring-1 ring-[#47180e] dark:ring-[#E8A889]'
                            : 'border-black/10 dark:border-white/15'
                        }`}
                      >
                        <span
                          className="w-4 h-4 rounded-full border border-black/15 dark:border-white/20"
                          style={{ backgroundColor: c.hex }}
                        />
                        <span>{c.name}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {step === 6 && (
              <div className="space-y-5">
                <div>
                  <h2 className="font-display text-2xl font-bold text-[#1A1715] dark:text-[#F5EFEA] mb-2">
                    Step 6: Cake Message &amp; Decoration Style
                  </h2>
                  <p className="text-sm text-[#6B625B] dark:text-[#BFAEA6]">Add your inscription and finishing style.</p>
                </div>

                <div>
                  <label htmlFor="custom-msg" className="block text-xs font-semibold text-[#1A1715] dark:text-[#F5EFEA] mb-1.5">
                    Inscription on Cake
                  </label>
                  <input
                    id="custom-msg"
                    type="text"
                    maxLength={60}
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder="e.g. Happy 30th Birthday Chioma!"
                    className="w-full px-4 py-2.5 rounded-xl border border-black/15 dark:border-white/15 bg-white dark:bg-[#120B09] text-[#1A1715] dark:text-[#F5EFEA] text-sm focus:outline-none focus:border-[#47180e] dark:focus:border-[#E8A889]"
                  />
                </div>

                <div>
                  <p className="text-xs font-semibold text-[#1A1715] dark:text-[#F5EFEA] mb-2">Decoration Style</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {DECORATION_STYLES.map((d) => (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => setDecorationStyleId(d.id)}
                        className={`p-3.5 rounded-xl border text-left text-sm font-semibold transition-colors cursor-pointer ${
                          decorationStyleId === d.id
                            ? 'border-[#47180e] dark:border-[#E8A889] bg-[#47180e]/5 dark:bg-[#7D2E1D]/20 text-[#47180e] dark:text-[#E8A889]'
                            : 'border-black/10 dark:border-white/10 text-[#1A1715] dark:text-[#F5EFEA]'
                        }`}
                      >
                        {d.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label htmlFor="custom-notes" className="block text-xs font-semibold text-[#1A1715] dark:text-[#F5EFEA] mb-1.5">
                    Extra Design Notes (Optional)
                  </label>
                  <textarea
                    id="custom-notes"
                    rows={3}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Any dietary notes, ribbon details, or theme requests..."
                    className="w-full px-4 py-2.5 rounded-xl border border-black/15 dark:border-white/15 bg-white dark:bg-[#120B09] text-[#1A1715] dark:text-[#F5EFEA] text-sm focus:outline-none focus:border-[#47180e] dark:focus:border-[#E8A889]"
                  />
                </div>
              </div>
            )}

            {step === 7 && (
              <div className="space-y-5">
                <div>
                  <h2 className="font-display text-2xl font-bold text-[#1A1715] dark:text-[#F5EFEA] mb-2">
                    Step 7: Select Delivery or Store Pickup
                  </h2>
                  <p className="text-sm text-[#6B625B] dark:text-[#BFAEA6]">
                    Chilled delivery around Greenbank &amp; Brisbane South, or free pickup at Everleigh Estate Greenbank, Australia.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setFulfillment('delivery')}
                    className={`p-5 rounded-xl border text-left cursor-pointer ${
                      fulfillment === 'delivery'
                        ? 'border-[#47180e] dark:border-[#E8A889] bg-[#47180e]/5 dark:bg-[#7D2E1D]/20'
                        : 'border-black/10 dark:border-white/10'
                    }`}
                  >
                    <p className="font-display text-base font-bold text-[#1A1715] dark:text-[#F5EFEA]">Dedicated Delivery</p>
                    <p className="text-xs text-[#6B625B] dark:text-[#BFAEA6] mt-1">Chilled van delivery to your doorstep</p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setFulfillment('pickup')}
                    className={`p-5 rounded-xl border text-left cursor-pointer ${
                      fulfillment === 'pickup'
                        ? 'border-[#47180e] dark:border-[#E8A889] bg-[#47180e]/5 dark:bg-[#7D2E1D]/20'
                        : 'border-black/10 dark:border-white/10'
                    }`}
                  >
                    <p className="font-display text-base font-bold text-[#1A1715] dark:text-[#F5EFEA]">Store Pickup (Free)</p>
                    <p className="text-xs text-[#6B625B] dark:text-[#BFAEA6] mt-1">Collect from any OneBakeVilla outlet</p>
                  </button>
                </div>
              </div>
            )}

            {step === 8 && (
              <form id="custom-cake-form" onSubmit={handleSubmit} className="space-y-5">
                <div>
                  <h2 className="font-display text-2xl font-bold text-[#1A1715] dark:text-[#F5EFEA] mb-2">
                    Step 8: Date, Location &amp; Contact Details
                  </h2>
                  <p className="text-sm text-[#6B625B] dark:text-[#BFAEA6]">
                    Confirm when and where you need your cake, then submit your custom request.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="cb-date" className="block text-xs font-semibold text-[#1A1715] dark:text-[#F5EFEA] mb-1.5">
                      Celebration Date
                    </label>
                    <input
                      id="cb-date"
                      type="date"
                      required
                      value={deliveryDate}
                      onChange={(e) => setDeliveryDate(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-black/15 dark:border-white/15 bg-white dark:bg-[#120B09] text-[#1A1715] dark:text-[#F5EFEA] text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="cb-window" className="block text-xs font-semibold text-[#1A1715] dark:text-[#F5EFEA] mb-1.5">
                      Preferred Time Window
                    </label>
                    <select
                      id="cb-window"
                      value={deliveryWindow}
                      onChange={(e) => setDeliveryWindow(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-black/15 dark:border-white/15 text-sm bg-white dark:bg-[#120B09] text-[#1A1715] dark:text-[#F5EFEA]"
                    >
                      <option>9:00 AM – 11:00 AM</option>
                      <option>12:00 PM – 2:00 PM</option>
                      <option>2:00 PM – 4:00 PM</option>
                      <option>4:00 PM – 6:30 PM</option>
                    </select>
                  </div>
                </div>

                {fulfillment === 'delivery' ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="cb-zone" className="block text-xs font-semibold text-[#1A1715] dark:text-[#F5EFEA] mb-1.5">
                        Delivery Zone
                      </label>
                      <select
                        id="cb-zone"
                        value={zoneId}
                        onChange={(e) => setZoneId(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-black/15 dark:border-white/15 text-sm bg-white dark:bg-[#120B09] text-[#1A1715] dark:text-[#F5EFEA]"
                      >
                        {DELIVERY_ZONES.map((z) => (
                          <option key={z.id} value={z.id}>
                            {z.name} ({formatUsd(z.fee)})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label htmlFor="cb-addr" className="block text-xs font-semibold text-[#1A1715] dark:text-[#F5EFEA] mb-1.5">
                        Delivery Street Address
                      </label>
                      <input
                        id="cb-addr"
                        type="text"
                        required
                        value={address}
                        onChange={(e) => setAddress(e.target.value)}
                        placeholder="House number, street, landmark"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-black/15 dark:border-white/15 bg-white dark:bg-[#120B09] text-[#1A1715] dark:text-[#F5EFEA] text-sm"
                      />
                    </div>
                  </div>
                ) : (
                  <div>
                    <label htmlFor="cb-outlet" className="block text-xs font-semibold text-[#1A1715] dark:text-[#F5EFEA] mb-1.5">
                      Select Pickup Outlet
                    </label>
                    <select
                      id="cb-outlet"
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

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-black/10 dark:border-white/10">
                  <div>
                    <label htmlFor="cb-name" className="block text-xs font-semibold text-[#1A1715] dark:text-[#F5EFEA] mb-1.5">
                      Full Name
                    </label>
                    <input
                      id="cb-name"
                      type="text"
                      required
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="Adaobi Nwosu"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-black/15 dark:border-white/15 bg-white dark:bg-[#120B09] text-[#1A1715] dark:text-[#F5EFEA] text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="cb-email" className="block text-xs font-semibold text-[#1A1715] dark:text-[#F5EFEA] mb-1.5">
                      Email Address
                    </label>
                    <input
                      id="cb-email"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-black/15 dark:border-white/15 bg-white dark:bg-[#120B09] text-[#1A1715] dark:text-[#F5EFEA] text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="cb-phone" className="block text-xs font-semibold text-[#1A1715] dark:text-[#F5EFEA] mb-1.5">
                      Phone / WhatsApp
                    </label>
                    <input
                      id="cb-phone"
                      type="tel"
                      required
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+61-430-401-154"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-black/15 dark:border-white/15 bg-white dark:bg-[#120B09] text-[#1A1715] dark:text-[#F5EFEA] text-sm"
                    />
                  </div>
                </div>

                {error && (
                  <p className="text-xs font-medium text-[#47180e] dark:text-[#E8A889] bg-[#47180e]/5 dark:bg-[#7D2E1D]/20 p-3 rounded-lg">
                    {error}
                  </p>
                )}

                <div className="flex flex-wrap gap-3 pt-2">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="flex-1 min-w-[200px] py-3.5 px-6 rounded-xl bg-[#47180e] hover:bg-[#5E2215] dark:bg-[#7D2E1D] dark:hover:bg-[#943824] text-white text-sm font-semibold transition-colors cursor-pointer disabled:opacity-60"
                  >
                    {submitting ? 'Submitting Request...' : 'Submit Custom Cake Request'}
                  </button>
                  <button
                    type="button"
                    onClick={handleAddCustomToBag}
                    className="inline-flex items-center justify-center gap-2 py-3.5 px-5 rounded-xl border border-black/15 dark:border-white/15 hover:border-[#47180e] dark:hover:border-[#E8A889] text-sm font-semibold cursor-pointer"
                  >
                    <ShoppingBag className="w-4 h-4" />
                    <span>Add to Bag Instead</span>
                  </button>
                </div>
              </form>
            )}
          </motion.div>

          {/* Step Navigation Controls */}
          <div className="mt-8 pt-6 border-t border-black/10 dark:border-white/10 flex items-center justify-between">
            <button
              type="button"
              disabled={step === 1}
              onClick={() => setStep((s) => Math.max(1, s - 1))}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-black/15 dark:border-white/15 text-xs font-semibold disabled:opacity-40 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Previous Step</span>
            </button>

            {step < 8 && (
              <button
                type="button"
                onClick={() => setStep((s) => Math.min(8, s + 1))}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#47180e] hover:bg-[#5E2215] dark:bg-[#7D2E1D] dark:hover:bg-[#943824] text-white text-xs font-semibold transition-colors cursor-pointer"
              >
                <span>Next: {STEP_LABELS[step]}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Live Cake Preview & Summary Sidebar */}
        <aside className="lg:col-span-4 bg-[#F8F4EE] dark:bg-[#1D1310] rounded-3xl border border-black/[0.08] dark:border-white/[0.08] p-6 space-y-5 lg:sticky lg:top-28">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-lg font-bold text-[#1A1715] dark:text-[#F5EFEA] inline-flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#47180e] dark:text-[#E8A889]" />
              <span>Live Cake Summary</span>
            </h3>
            <span className="tabular-nums text-xs font-semibold text-[#6B625B] dark:text-[#BFAEA6]">Step {step} of 8</span>
          </div>

          {/* Dynamic Cake Preview Illustration */}
          <div className="bg-white dark:bg-[#120B09] rounded-2xl p-5 flex flex-col items-center justify-center border border-black/[0.06] dark:border-white/[0.08]">
            <svg viewBox="0 0 220 150" className="w-44 h-32" aria-hidden="true">
              <ellipse cx="110" cy="134" rx="76" ry="10" fill="#E6DDD0" />
              {sizeId.includes('double') || sizeId.includes('triple') ? (
                <>
                  <rect x="48" y="84" width="124" height="44" rx={shapeId === 'round' ? 16 : 4} fill={baseColour.hex} stroke="#1A1715" strokeOpacity="0.15" />
                  <rect x="66" y="46" width="88" height="38" rx={shapeId === 'round' ? 14 : 4} fill={baseColour.hex} stroke="#1A1715" strokeOpacity="0.15" />
                  <path d="M66 56 Q80 68 92 56 Q110 68 128 56 Q142 68 154 56" fill="none" stroke={accentColour.hex} strokeWidth="5" strokeLinecap="round" />
                  <circle cx="110" cy="36" r="8" fill={accentColour.hex} />
                </>
              ) : (
                <>
                  <rect x="52" y="64" width="116" height="62" rx={shapeId === 'round' ? 18 : 4} fill={baseColour.hex} stroke="#1A1715" strokeOpacity="0.15" />
                  <path d="M52 74 Q72 88 92 74 Q110 88 128 74 Q148 88 168 74" fill="none" stroke={accentColour.hex} strokeWidth="5" strokeLinecap="round" />
                  <circle cx="110" cy="54" r="9" fill={accentColour.hex} />
                </>
              )}
            </svg>
            {message && (
              <p className="text-xs font-display font-bold text-[#1A1715] dark:text-[#F5EFEA] mt-2 text-center">
                “{message}”
              </p>
            )}
          </div>

          <dl className="space-y-2 text-xs">
            {[
              ['Occasion', occasionLabel],
              ['Size & Capacity', `${sizeMeta.label} (${sizeMeta.guests})`],
              ['Shape', shapeLabel],
              ['Flavour', flavourLabel],
              ['Icing', icingLabel],
              ['Palette', `${baseColour.name} + ${accentColour.name}`],
              ['Decoration', decoLabel],
              ['Fulfillment', fulfillment === 'pickup' ? 'Store Pickup (Free)' : 'Chilled Delivery'],
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between gap-3 py-1 border-b border-black/[0.06] dark:border-white/[0.08]">
                <dt className="text-[#6B625B] dark:text-[#BFAEA6]">{k}</dt>
                <dd className="font-semibold text-[#1A1715] dark:text-[#F5EFEA] text-right">{v}</dd>
              </div>
            ))}
          </dl>

          <div className="pt-2 space-y-1.5 text-sm">
            <div className="flex justify-between text-[#6B625B] dark:text-[#BFAEA6]">
              <span>Custom Cake Estimate</span>
              <span className="tabular-nums font-semibold text-[#1A1715] dark:text-[#F5EFEA]">
                {formatUsd(pricing.basePrice)}
              </span>
            </div>
            <div className="flex justify-between text-[#6B625B] dark:text-[#BFAEA6]">
              <span>Delivery Fee</span>
              <span className="tabular-nums font-semibold text-[#1A1715] dark:text-[#F5EFEA]">
                {pricing.deliveryFee === 0 ? 'Free' : formatUsd(pricing.deliveryFee)}
              </span>
            </div>
            <div className="flex justify-between pt-2 border-t border-black/10 dark:border-white/10 text-base font-bold text-[#1A1715] dark:text-[#F5EFEA]">
              <span>Estimated Total</span>
              <span className="tabular-nums text-[#47180e] dark:text-[#E8A889]">{formatUsd(pricing.total)}</span>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
