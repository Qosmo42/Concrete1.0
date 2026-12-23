import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import { MessageCircle, Minus, Plus, ShoppingBag, Tag, Trash2, X } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { DELIVERY_ZONES, formatUsd } from '../utils/commerce';
import { CakeImage } from './CakeImage';

export function CartDrawer() {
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
    isCartOpen,
    setIsCartOpen,
  } = useStore();

  const [promoInput, setPromoInput] = useState(discountCode);

  const handleApplyPromo = (e: React.FormEvent) => {
    e.preventDefault();
    setDiscountCode(promoInput);
  };

  return (
    <AnimatePresence>
      {isCartOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label="Shopping Bag"
        >
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-[2px]"
            onClick={() => setIsCartOpen(false)}
          />
          <motion.aside
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
            className="relative w-full max-w-md bg-white dark:bg-[#1A110E] text-[#1A1715] dark:text-[#F5EFEA] h-full flex flex-col shadow-2xl"
          >
            <div className="px-6 py-4 border-b border-black/10 dark:border-white/10 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <ShoppingBag className="w-5 h-5 text-[#47180e] dark:text-[#E8A889]" />
                <h2 className="font-display text-lg font-bold">
                  Your Bag ({summary.itemCount})
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setIsCartOpen(false)}
                aria-label="Close shopping bag"
                className="p-2 rounded-lg hover:bg-[#F8F4EE] dark:hover:bg-[#271A16] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
              {items.length === 0 ? (
                <div className="py-16 text-center space-y-4">
                  <div className="w-14 h-14 mx-auto rounded-2xl bg-[#F8F4EE] dark:bg-[#271A16] flex items-center justify-center text-[#47180e] dark:text-[#E8A889]">
                    <ShoppingBag className="w-6 h-6" />
                  </div>
                  <div>
                    <p className="font-display text-lg font-bold">Your bag is empty</p>
                    <p className="text-sm text-[#6B625B] dark:text-[#BFAEA6] mt-1">
                      Explore freshly baked buttercream cakes, dessert cakes, and treats ready for same-day delivery.
                    </p>
                  </div>
                  <Link
                    to="/collections/all"
                    onClick={() => setIsCartOpen(false)}
                    className="inline-block px-5 py-2.5 rounded-lg bg-[#47180e] hover:bg-[#5E2215] dark:bg-[#7D2E1D] dark:hover:bg-[#943824] text-white text-sm font-semibold transition-colors"
                  >
                    Browse Cakes
                  </Link>
                </div>
              ) : (
                <>
                  <ul className="divide-y divide-black/[0.07] dark:divide-white/[0.08]">
                    {items.map((item) => (
                      <li key={item.id} className="py-4 first:pt-0 flex gap-4">
                        <Link
                          to={`/products/${item.handle}`}
                          onClick={() => setIsCartOpen(false)}
                          className="w-20 h-20 rounded-xl overflow-hidden bg-[#F8F4EE] dark:bg-[#271A16] shrink-0"
                        >
                          <CakeImage
                            src={item.image}
                            alt={item.title}
                            className="w-full h-full object-cover"
                          />
                        </Link>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-start justify-between gap-2">
                            <Link
                              to={`/products/${item.handle}`}
                              onClick={() => setIsCartOpen(false)}
                              className="font-display text-sm font-bold hover:text-[#47180e] dark:hover:text-[#E8A889] truncate"
                            >
                              {item.title}
                            </Link>
                            <button
                              type="button"
                              onClick={() => removeItem(item.id)}
                              aria-label={`Remove ${item.title}`}
                              className="p-1 text-[#6B625B] dark:text-[#BFAEA6] hover:text-[#47180e] dark:hover:text-[#E8A889] cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                          <p className="text-xs text-[#6B625B] dark:text-[#BFAEA6] mt-0.5">
                            {item.size} · {item.flavour}
                          </p>
                          {item.decoration && (
                            <p className="text-xs text-[#6B625B] dark:text-[#BFAEA6] mt-0.5">
                              Customisation: {item.decoration}
                            </p>
                          )}
                          {item.inscription && (
                            <p className="text-xs text-[#6B625B] dark:text-[#BFAEA6] mt-0.5 italic truncate">
                              Message: “{item.inscription}”
                            </p>
                          )}
                          <div className="mt-3 flex items-center justify-between">
                            <div className="inline-flex items-center border border-black/15 dark:border-white/15 rounded-lg">
                              <button
                                type="button"
                                onClick={() => updateQuantity(item.id, item.quantity - 1)}
                                aria-label={`Decrease quantity for ${item.title}`}
                                className="p-1.5 hover:bg-[#F8F4EE] dark:hover:bg-[#271A16] cursor-pointer"
                              >
                                <Minus className="w-3.5 h-3.5" />
                              </button>
                              <span className="tabular-nums px-2.5 text-xs font-semibold">
                                {item.quantity}
                              </span>
                              <button
                                type="button"
                                onClick={() => updateQuantity(item.id, item.quantity + 1)}
                                aria-label={`Increase quantity for ${item.title}`}
                                className="p-1.5 hover:bg-[#F8F4EE] dark:hover:bg-[#271A16] cursor-pointer"
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                            </div>
                            <span className="tabular-nums text-sm font-semibold">
                              {formatUsd(item.unitPrice * item.quantity)}
                            </span>
                          </div>
                        </div>
                      </li>
                    ))}
                  </ul>

                  <div className="pt-4 border-t border-black/10 dark:border-white/10 space-y-3">
                    <div className="grid grid-cols-2 gap-1 p-1 bg-[#F8F4EE] dark:bg-[#271A16] rounded-lg">
                      <button
                        type="button"
                        onClick={() => setFulfillment('delivery')}
                        className={`py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                          fulfillment === 'delivery'
                            ? 'bg-white dark:bg-[#120B09] text-[#1A1715] dark:text-[#F5EFEA] shadow-xs'
                            : 'text-[#6B625B] dark:text-[#BFAEA6]'
                        }`}
                      >
                        Delivery
                      </button>
                      <button
                        type="button"
                        onClick={() => setFulfillment('pickup')}
                        className={`py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                          fulfillment === 'pickup'
                            ? 'bg-white dark:bg-[#120B09] text-[#1A1715] dark:text-[#F5EFEA] shadow-xs'
                            : 'text-[#6B625B] dark:text-[#BFAEA6]'
                        }`}
                      >
                        Store Pickup (Free)
                      </button>
                    </div>

                    {fulfillment === 'delivery' && (
                      <div>
                        <label htmlFor="cart-zone" className="block text-xs font-medium text-[#6B625B] dark:text-[#BFAEA6] mb-1">
                          Delivery Zone
                        </label>
                        <select
                          id="cart-zone"
                          value={zoneId}
                          onChange={(e) => setZoneId(e.target.value)}
                          className="w-full px-3 py-2 text-xs rounded-lg border border-black/15 dark:border-white/15 bg-white dark:bg-[#120B09] text-[#1A1715] dark:text-[#F5EFEA]"
                        >
                          {DELIVERY_ZONES.map((zone) => (
                            <option key={zone.id} value={zone.id}>
                              {zone.name} ({formatUsd(zone.fee)})
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    <form onSubmit={handleApplyPromo} className="flex gap-2">
                      <div className="relative flex-1">
                        <Tag className="w-3.5 h-3.5 text-[#6B625B] dark:text-[#BFAEA6] absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={promoInput}
                          onChange={(e) => setPromoInput(e.target.value)}
                          placeholder="Promo code (e.g. VILLA10)"
                          aria-label="Promo code"
                          className="w-full pl-8 pr-3 py-2 text-xs rounded-lg border border-black/15 dark:border-white/15 bg-white dark:bg-[#120B09] text-[#1A1715] dark:text-[#F5EFEA] focus:outline-none focus:border-[#47180e] dark:focus:border-[#E8A889]"
                        />
                      </div>
                      <button
                        type="submit"
                        className="px-3.5 py-2 rounded-lg bg-[#F8F4EE] dark:bg-[#271A16] hover:bg-[#EFE8DC] dark:hover:bg-[#33221D] text-xs font-semibold cursor-pointer"
                      >
                        Apply
                      </button>
                    </form>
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

                    <div>
                      <label htmlFor="cart-instructions" className="block text-xs font-medium text-[#6B625B] dark:text-[#BFAEA6] mb-1">
                        Special Instructions (Optional)
                      </label>
                      <textarea
                        id="cart-instructions"
                        rows={2}
                        value={specialInstructions}
                        onChange={(e) => setSpecialInstructions(e.target.value)}
                        placeholder="Allergies, colour notes, gate code, or delivery requests..."
                        className="w-full px-3 py-2 text-xs rounded-lg border border-black/15 dark:border-white/15 bg-white dark:bg-[#120B09] text-[#1A1715] dark:text-[#F5EFEA] focus:outline-none focus:border-[#47180e] dark:focus:border-[#E8A889]"
                      />
                    </div>
                  </div>
                </>
              )}
            </div>

            {items.length > 0 && (
              <div className="px-6 py-5 border-t border-black/10 dark:border-white/10 bg-[#F8F4EE] dark:bg-[#271A16] space-y-3">
                <div className="space-y-1.5 text-sm">
                  <div className="flex justify-between text-[#6B625B] dark:text-[#BFAEA6]">
                    <span>Subtotal</span>
                    <span className="tabular-nums font-medium text-[#1A1715] dark:text-[#F5EFEA]">
                      {formatUsd(summary.subtotal)}
                    </span>
                  </div>
                  {summary.discount.amount > 0 && (
                    <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                      <span>Discount ({summary.discount.code})</span>
                      <span className="tabular-nums font-medium">
                        -{formatUsd(summary.discount.amount)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between text-[#6B625B] dark:text-[#BFAEA6]">
                    <span>{fulfillment === 'pickup' ? 'Store Pickup' : 'Delivery Fee'}</span>
                    <span className="tabular-nums font-medium text-[#1A1715] dark:text-[#F5EFEA]">
                      {summary.deliveryFee === 0 ? 'Free' : formatUsd(summary.deliveryFee)}
                    </span>
                  </div>
                  <div className="flex justify-between pt-2 border-t border-black/10 dark:border-white/10 text-base font-bold">
                    <span>Total</span>
                    <span className="tabular-nums">{formatUsd(summary.total)}</span>
                  </div>
                </div>

                <Link
                  to="/checkout"
                  onClick={() => setIsCartOpen(false)}
                  className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-[#25D366] hover:bg-[#1EBE5B] text-white text-sm font-semibold transition-colors shadow-xs"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>Book Order via WhatsApp</span>
                </Link>
              </div>
            )}
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
