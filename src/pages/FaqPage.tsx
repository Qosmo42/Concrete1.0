import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import { ChevronDown } from 'lucide-react';
import { FAQ_ITEMS, type FaqItem } from '../data/stores';
import { usePageMeta } from '../context/StoreContext';

const CATEGORIES: Array<'All' | FaqItem['category']> = [
  'All',
  'Cake Flavours',
  'Custom Orders',
  'Delivery',
  'Pickup',
  'Payments',
  'Cancellations',
  'Advance Bookings',
  'Promotions',
];

export function FaqPage() {
  usePageMeta(
    'Frequently Asked Questions | OneBakeVilla',
    'Answers to common questions about OneBakeVilla flavours, custom orders, same-day delivery, pickup, payments, cancellations, and rewards.'
  );

  const [category, setCategory] = useState<'All' | FaqItem['category']>('All');
  const [openId, setOpenId] = useState<string>(FAQ_ITEMS[0].id);

  const items = category === 'All' ? FAQ_ITEMS : FAQ_ITEMS.filter((i) => i.category === category);

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 space-y-10">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-[#47180e] dark:text-[#E8A889] mb-1.5">
          Help Centre
        </p>
        <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#1A1715] dark:text-[#F5EFEA]">
          Frequently Asked Questions
        </h1>
        <p className="text-sm sm:text-base text-[#6B625B] dark:text-[#BFAEA6] mt-2">
          Everything you need to know about ordering, customising, paying in USD, and receiving your cakes.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {CATEGORIES.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => setCategory(c)}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
              category === c
                ? 'bg-[#47180e] dark:bg-[#7D2E1D] text-white'
                : 'bg-[#F8F4EE] dark:bg-[#1D1310] text-[#6B625B] dark:text-[#BFAEA6] hover:text-[#1A1715] dark:hover:text-[#F5EFEA]'
            }`}
          >
            {c}
          </button>
        ))}
      </div>

      <div className="space-y-3">
        {items.map((item) => {
          const isOpen = openId === item.id;
          return (
            <div
              key={item.id}
              className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#1A110E] overflow-hidden"
            >
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => setOpenId(isOpen ? '' : item.id)}
                className="w-full px-6 py-4 flex items-center justify-between gap-4 text-left cursor-pointer hover:bg-[#F8F4EE]/60 dark:hover:bg-[#271A16]/60 transition-colors"
              >
                <div>
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#47180e] dark:text-[#E8A889] block">
                    {item.category}
                  </span>
                  <span className="font-display text-base font-bold text-[#1A1715] dark:text-[#F5EFEA]">
                    {item.question}
                  </span>
                </div>
                <ChevronDown
                  className={`w-4 h-4 text-[#6B625B] dark:text-[#BFAEA6] shrink-0 transition-transform ${
                    isOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              <AnimatePresence initial={false}>
                {isOpen && (
                  <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.15 }}
                    className="px-6 pb-5 text-sm text-[#6B625B] dark:text-[#BFAEA6] leading-relaxed border-t border-black/[0.06] dark:border-white/[0.08] pt-3"
                  >
                    {item.answer}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          );
        })}
      </div>

      <div className="p-6 rounded-2xl bg-[#F8F4EE] dark:bg-[#1D1310] border border-transparent dark:border-white/[0.08] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <p className="font-display text-base font-bold text-[#1A1715] dark:text-[#F5EFEA]">Still have a question?</p>
          <p className="text-xs text-[#6B625B] dark:text-[#BFAEA6] mt-0.5">
            Speak directly with our OneBakeVilla customer desk or message us on WhatsApp.
          </p>
        </div>
        <Link
          to="/pages/contact"
          className="px-5 py-2.5 rounded-xl bg-[#47180e] hover:bg-[#5E2215] dark:bg-[#7D2E1D] text-white text-xs font-semibold"
        >
          Contact Us
        </Link>
      </div>
    </div>
  );
}
