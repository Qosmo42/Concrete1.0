import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import { Check, Minus, Plus, ShoppingBag, X } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { formatUsd } from '../utils/commerce';
import { CakeImage } from './CakeImage';

export function QuickViewModal() {
  const { quickViewProduct, setQuickViewProduct, addToCart } = useStore();
  const [sizeIdx, setSizeIdx] = useState(0);
  const [flavourIdx, setFlavourIdx] = useState(0);
  const [decoration, setDecoration] = useState('');
  const [inscription, setInscription] = useState('');
  const [quantity, setQuantity] = useState(1);

  useEffect(() => {
    if (quickViewProduct) {
      setSizeIdx(0);
      setFlavourIdx(0);
      setDecoration(quickViewProduct.decorations[0] ?? '');
      setInscription('');
      setQuantity(1);
    }
  }, [quickViewProduct]);

  if (!quickViewProduct) return null;

  const selectedSize = quickViewProduct.sizes[sizeIdx] ?? quickViewProduct.sizes[0];
  const selectedFlavour = quickViewProduct.flavours[flavourIdx] ?? quickViewProduct.flavours[0];
  const unitPrice =
    quickViewProduct.price + (selectedSize?.priceDelta ?? 0) + (selectedFlavour?.priceDelta ?? 0);

  const handleAdd = () => {
    addToCart({
      productId: quickViewProduct.id,
      handle: quickViewProduct.handle,
      title: quickViewProduct.title,
      image: quickViewProduct.image,
      size: selectedSize?.label ?? 'Standard',
      flavour: selectedFlavour?.label ?? 'Vanilla',
      decoration,
      inscription: inscription.trim() || undefined,
      unitPrice,
      quantity,
    });
    setQuickViewProduct(null);
  };

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-50 flex items-center justify-center p-4"
        role="dialog"
        aria-modal="true"
        aria-label={`Quick view ${quickViewProduct.title}`}
      >
        <div
          className="fixed inset-0 bg-black/55 backdrop-blur-[2px]"
          onClick={() => setQuickViewProduct(null)}
        />
        <motion.div
          initial={{ opacity: 0, scale: 0.97 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.97 }}
          transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
          className="relative w-full max-w-3xl bg-white dark:bg-[#1A110E] text-[#1A1715] dark:text-[#F5EFEA] rounded-2xl shadow-2xl overflow-hidden grid grid-cols-1 md:grid-cols-2 max-h-[90vh] border border-black/10 dark:border-white/10"
        >
          <button
            type="button"
            onClick={() => setQuickViewProduct(null)}
            aria-label="Close quick view"
            className="absolute right-3 top-3 z-10 p-2 rounded-full bg-white/90 dark:bg-[#1A110E]/90 hover:bg-white dark:hover:bg-[#271A16] text-[#1A1715] dark:text-[#F5EFEA] shadow-sm cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>

          <div className="bg-[#F8F4EE] dark:bg-[#271A16] aspect-[4/3] md:aspect-auto md:h-full overflow-hidden">
            <CakeImage
              src={quickViewProduct.image}
              alt={quickViewProduct.title}
              className="w-full h-full object-cover"
            />
          </div>

          <div className="p-6 overflow-y-auto space-y-4">
            <div>
              <p className="text-xs font-medium text-[#6B625B] dark:text-[#BFAEA6]">
                {quickViewProduct.availableToday ? '✓ Ready today' : quickViewProduct.availabilityLabel} ·{' '}
                {quickViewProduct.prepTime}
              </p>
              <h2 className="font-display text-2xl font-bold mt-1">
                {quickViewProduct.title}
              </h2>
              <p className="tabular-nums text-xl font-bold text-[#47180e] dark:text-[#E8A889] mt-1">
                {formatUsd(unitPrice)}
              </p>
              <p className="text-xs text-[#6B625B] dark:text-[#BFAEA6] mt-2 leading-relaxed">
                {quickViewProduct.description}
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1.5">Size</label>
              <div className="grid grid-cols-1 gap-1.5">
                {quickViewProduct.sizes.map((s, idx) => (
                  <button
                    key={s.label}
                    type="button"
                    onClick={() => setSizeIdx(idx)}
                    className={`flex items-center justify-between px-3 py-2 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                      sizeIdx === idx
                        ? 'border-[#47180e] dark:border-[#E8A889] bg-[#47180e]/5 dark:bg-[#7D2E1D]/20 text-[#1A1715] dark:text-[#F5EFEA]'
                        : 'border-black/10 dark:border-white/10 text-[#6B625B] dark:text-[#BFAEA6] hover:border-black/25 dark:hover:border-white/25'
                    }`}
                  >
                    <span>{s.label}</span>
                    <span className="tabular-nums font-semibold">
                      {formatUsd(quickViewProduct.price + s.priceDelta + (selectedFlavour?.priceDelta ?? 0))}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label htmlFor="qv-flavour" className="block text-xs font-semibold mb-1.5">
                Flavour
              </label>
              <select
                id="qv-flavour"
                value={flavourIdx}
                onChange={(e) => setFlavourIdx(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg border border-black/15 dark:border-white/15 text-xs bg-white dark:bg-[#120B09] text-[#1A1715] dark:text-[#F5EFEA]"
              >
                {quickViewProduct.flavours.map((f, idx) => (
                  <option key={f.label} value={idx}>
                    {f.label} {f.priceDelta > 0 ? `(+${formatUsd(f.priceDelta)})` : ''}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="qv-inscription" className="block text-xs font-semibold mb-1.5">
                Cake Message (Optional)
              </label>
              <input
                id="qv-inscription"
                type="text"
                maxLength={60}
                value={inscription}
                onChange={(e) => setInscription(e.target.value)}
                placeholder="e.g. Happy Birthday Tolu!"
                className="w-full px-3 py-2 rounded-lg border border-black/15 dark:border-white/15 bg-white dark:bg-[#120B09] text-[#1A1715] dark:text-[#F5EFEA] text-xs focus:outline-none focus:border-[#47180e] dark:focus:border-[#E8A889]"
              />
            </div>

            <div className="flex items-center gap-3 pt-2">
              <div className="inline-flex items-center border border-black/15 dark:border-white/15 rounded-lg">
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  aria-label="Decrease quantity"
                  className="p-2.5 hover:bg-[#F8F4EE] dark:hover:bg-[#271A16] cursor-pointer"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <span className="tabular-nums px-3 text-sm font-semibold">{quantity}</span>
                <button
                  type="button"
                  onClick={() => setQuantity((q) => q + 1)}
                  aria-label="Increase quantity"
                  className="p-2.5 hover:bg-[#F8F4EE] dark:hover:bg-[#271A16] cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
              <button
                type="button"
                onClick={handleAdd}
                className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-[#47180e] hover:bg-[#5E2215] dark:bg-[#7D2E1D] dark:hover:bg-[#943824] text-white text-sm font-semibold transition-colors cursor-pointer"
              >
                <ShoppingBag className="w-4 h-4" />
                <span>Add to Bag · {formatUsd(unitPrice * quantity)}</span>
              </button>
            </div>

            <div className="pt-2 flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                <Check className="w-3.5 h-3.5" /> Freshly baked daily
              </span>
              <Link
                to={`/products/${quickViewProduct.handle}`}
                onClick={() => setQuickViewProduct(null)}
                className="font-semibold text-[#47180e] dark:text-[#E8A889] hover:underline"
              >
                View full details →
              </Link>
            </div>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}
