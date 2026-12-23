import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  Cake,
  MessageCircle,
  UserRound,
  X,
} from 'lucide-react';

export function SupportWidget() {
  const [open, setOpen] = useState(false);

  return (
    <div className="fixed bottom-4 right-4 z-40 flex flex-col items-end gap-2.5">
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.96 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="w-72 bg-white dark:bg-[#1A110E] rounded-2xl shadow-2xl border border-black/10 dark:border-white/10 overflow-hidden"
            role="dialog"
            aria-label="OneBakeVilla Customer Support"
          >
            <div className="bg-[#47180e] text-white px-4 py-3.5 flex items-center justify-between">
              <div>
                <p className="font-display text-sm font-bold">Need help with an order?</p>
                <p className="text-[11px] text-white/80">Everleigh Estate, Greenbank · Open Daily 8am–8pm</p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close support menu"
                className="p-1 rounded-lg hover:bg-white/15 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 space-y-1.5">
              <Link
                to="/collections/birthday"
                onClick={() => setOpen(false)}
                className="flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-[#F8F4EE] dark:hover:bg-[#271A16] text-sm font-medium text-[#1A1715] dark:text-[#F5EFEA] transition-colors"
              >
                <Cake className="w-4 h-4 text-[#47180e] dark:text-[#E8A889]" />
                <span>Birthday Cakes</span>
              </Link>

              <Link
                to="/pages/contact"
                onClick={() => setOpen(false)}
                className="flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-[#F8F4EE] dark:hover:bg-[#271A16] text-sm font-medium text-[#1A1715] dark:text-[#F5EFEA] transition-colors"
              >
                <UserRound className="w-4 h-4 text-[#47180e] dark:text-[#E8A889]" />
                <span>Talk to a Person</span>
              </Link>

              <a
                href="https://wa.me/61430401154?text=Hello%20OneBakeVilla%2C%20I%20would%20like%20help%20with%20a%20cake%20order."
                target="_blank"
                rel="noopener noreferrer"
                className="mt-2 flex items-center justify-center gap-2 w-full py-2.5 px-3 rounded-xl bg-[#25D366] hover:bg-[#1EBE5B] text-white text-xs font-semibold transition-colors"
              >
                <MessageCircle className="w-4 h-4" />
                <span>Chat on WhatsApp</span>
              </a>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="flex items-center gap-2">
        <a
          href="https://wa.me/61430401154?text=Hello%20OneBakeVilla%2C%20I%27m%20interested%20in%20a%20cake."
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Chat with OneBakeVilla on WhatsApp"
          className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-full bg-[#25D366] hover:bg-[#1EBE5B] text-white text-xs font-semibold shadow-lg transition-transform hover:-translate-y-0.5"
        >
          <MessageCircle className="w-4 h-4" />
          <span className="hidden sm:inline">WhatsApp</span>
        </a>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-label="Open customer support menu"
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-[#47180e] hover:bg-[#5E2215] dark:bg-[#7D2E1D] dark:hover:bg-[#943824] text-white text-xs font-semibold shadow-lg transition-transform hover:-translate-y-0.5 cursor-pointer"
        >
          <span>Support</span>
        </button>
      </div>
    </div>
  );
}
