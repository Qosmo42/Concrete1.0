import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowRight, Search, X } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { OCCASION_COLLECTIONS, PRODUCT_CATEGORIES, PRODUCTS } from '../data/catalog';
import { formatUsd } from '../utils/commerce';
import { CakeImage } from './CakeImage';

export function SearchModal() {
  const { isSearchOpen, setIsSearchOpen } = useStore();
  const [query, setQuery] = useState('');
  const navigate = useNavigate();

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return PRODUCTS.slice(0, 4);
    return PRODUCTS.filter((p) =>
      `${p.title} ${p.subtitle} ${p.description} ${p.categories.join(' ')} ${p.occasions.join(' ')}`
        .toLowerCase()
        .includes(q)
    ).slice(0, 6);
  }, [query]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setIsSearchOpen(false);
    navigate(`/collections/all?q=${encodeURIComponent(query.trim())}`);
  };

  return (
    <AnimatePresence>
      {isSearchOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-start justify-center pt-16 px-4"
          role="dialog"
          aria-modal="true"
          aria-label="Search OneBakeVilla"
        >
          <div
            className="fixed inset-0 bg-black/55 backdrop-blur-[2px]"
            onClick={() => setIsSearchOpen(false)}
          />
          <motion.div
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="relative w-full max-w-2xl bg-white dark:bg-[#1A110E] text-[#1A1715] dark:text-[#F5EFEA] rounded-2xl shadow-2xl overflow-hidden border border-black/10 dark:border-white/10"
          >
            <form onSubmit={handleSubmit} className="flex items-center px-5 py-4 border-b border-black/10 dark:border-white/10 gap-3">
              <Search className="w-5 h-5 text-[#6B625B] dark:text-[#BFAEA6] shrink-0" />
              <input
                type="search"
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search Marble Cake, Chocolate Magic, Banana Loaves, Wedding..."
                aria-label="Search cakes and treats"
                className="flex-1 bg-transparent text-sm sm:text-base text-[#1A1715] dark:text-[#F5EFEA] placeholder:text-[#6B625B] dark:placeholder:text-[#8E7D75] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setIsSearchOpen(false)}
                aria-label="Close search"
                className="p-1.5 rounded-lg hover:bg-[#F8F4EE] dark:hover:bg-[#271A16] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </form>

            <div className="p-5 max-h-[70vh] overflow-y-auto space-y-6">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-[#6B625B] dark:text-[#BFAEA6] mb-3">
                  {query.trim() ? `Matching Cakes (${matches.length})` : 'Popular Bestsellers'}
                </p>
                {matches.length === 0 ? (
                  <p className="text-sm text-[#6B625B] dark:text-[#BFAEA6] py-4">
                    No cakes found matching “{query}”. Try Marble, Velvet, Cupcakes, or{' '}
                    <Link
                      to="/collections/all"
                      onClick={() => setIsSearchOpen(false)}
                      className="text-[#47180e] dark:text-[#E8A889] font-semibold underline"
                    >
                      browse all cakes
                    </Link>
                    .
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {matches.map((p) => (
                      <Link
                        key={p.id}
                        to={`/products/${p.handle}`}
                        onClick={() => setIsSearchOpen(false)}
                        className="flex items-center gap-3 p-2.5 rounded-xl hover:bg-[#F8F4EE] dark:hover:bg-[#271A16] transition-colors"
                      >
                        <div className="w-16 h-12 rounded-lg overflow-hidden bg-[#F8F4EE] dark:bg-[#271A16] shrink-0">
                          <CakeImage src={p.image} alt={p.title} className="w-full h-full object-cover" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="font-display text-sm font-bold truncate">{p.title}</p>
                          <p className="tabular-nums text-xs text-[#6B625B] dark:text-[#BFAEA6]">{formatUsd(p.price)}</p>
                        </div>
                      </Link>
                    ))}
                  </div>
                )}
              </div>

              <div className="pt-4 border-t border-black/10 dark:border-white/10 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap gap-3 text-xs text-[#6B625B] dark:text-[#BFAEA6]">
                  {[...PRODUCT_CATEGORIES.slice(0, 3), ...OCCASION_COLLECTIONS.slice(0, 2)].map((c) => (
                    <Link
                      key={c.slug}
                      to={`/collections/${c.slug}`}
                      onClick={() => setIsSearchOpen(false)}
                      className="hover:text-[#47180e] dark:hover:text-[#E8A889] font-medium"
                    >
                      {c.title}
                    </Link>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={handleSubmit}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#47180e] dark:text-[#E8A889] hover:underline cursor-pointer"
                >
                  <span>View all results</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
