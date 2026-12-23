import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  ChevronDown,
  Menu,
  Moon,
  Phone,
  Search,
  ShoppingBag,
  Sun,
  X,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { OCCASION_COLLECTIONS, PRODUCT_CATEGORIES } from '../data/catalog';

export function BrandLogo() {
  return (
    <span className="inline-flex items-center gap-2 whitespace-nowrap shrink-0">
      <img
        src="/assets/aistudio/OneBakeVilla_Logo_1b8d84d8.png"
        alt="OneBakeVilla logo"
        className="w-10 h-10 object-contain shrink-0"
      />
      <span className="font-display text-lg font-bold tracking-tight text-[#1A1715] dark:text-[#F5EFEA]">
        OneBakeVilla
      </span>
    </span>
  );
}

export function Header() {
  const { summary, setIsCartOpen, setIsSearchOpen, theme, toggleTheme } = useStore();
  const [announcementVisible, setAnnouncementVisible] = useState(true);
  const [openMenu, setOpenMenu] = useState<'cakes' | 'occasions' | 'more' | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [mobileSection, setMobileSection] = useState<string | null>('cakes');
  const location = useLocation();

  const closeAll = () => {
    setOpenMenu(null);
    setMobileOpen(false);
  };

  return (
    <div className="sticky top-0 z-40 w-full">
      {announcementVisible && (
        <div className="bg-[#F6CE3B] dark:bg-[#E0B528] text-[#1A1715] px-4 h-9 flex items-center justify-center relative text-xs font-medium tracking-wide">
          <p className="truncate pr-8">
            Sweetest memories start here. Made for every celebration
          </p>
          <button
            type="button"
            onClick={() => setAnnouncementVisible(false)}
            aria-label="Close announcement"
            className="absolute right-3 p-1 rounded hover:bg-black/10 transition-colors cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <header
        className="bg-white/95 dark:bg-[#1A110E]/95 backdrop-blur-md border-b border-black/[0.07] dark:border-white/[0.08] transition-colors"
        onMouseLeave={() => setOpenMenu(null)}
      >
        <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4 lg:gap-8">
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-2 rounded-lg text-[#1A1715] dark:text-[#F5EFEA] hover:bg-[#F8F4EE] dark:hover:bg-[#271A16] transition-colors cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <Link
              to="/"
              onClick={closeAll}
              className="focus-visible:outline-2 focus-visible:outline-[#47180e] rounded-lg"
            >
              <BrandLogo />
            </Link>
          </div>

          <nav
            aria-label="Primary navigation"
            className="hidden lg:flex items-center gap-6 text-[13px] font-medium text-[#1A1715] dark:text-[#F5EFEA]"
          >
            <div
              className="relative"
              onMouseEnter={() => setOpenMenu('cakes')}
            >
              <Link
                to="/collections/all"
                onClick={closeAll}
                className={`inline-flex items-center gap-1 py-2 whitespace-nowrap shrink-0 hover:text-[#47180e] dark:hover:text-[#E8A889] transition-colors ${
                  location.pathname.startsWith('/collections/all')
                    ? 'text-[#47180e] dark:text-[#E8A889] font-semibold'
                    : ''
                }`}
              >
                <span>Cakes</span>
                <ChevronDown className="w-3.5 h-3.5 opacity-60" />
              </Link>
            </div>

            <Link
              to="/collections/cake-in-a-can"
              onClick={closeAll}
              className="py-2 whitespace-nowrap shrink-0 hover:text-[#47180e] dark:hover:text-[#E8A889] transition-colors"
            >
              Cake in a Can
            </Link>

            <Link
              to="/collections/dessert-cakes"
              onClick={closeAll}
              className="py-2 whitespace-nowrap shrink-0 hover:text-[#47180e] dark:hover:text-[#E8A889] transition-colors"
            >
              Dessert Cakes
            </Link>

            <div
              className="relative"
              onMouseEnter={() => setOpenMenu('occasions')}
            >
              <Link
                to="/collections/occasions"
                onClick={closeAll}
                className="inline-flex items-center gap-1 py-2 whitespace-nowrap shrink-0 hover:text-[#47180e] dark:hover:text-[#E8A889] transition-colors"
              >
                <span>Occasions</span>
                <ChevronDown className="w-3.5 h-3.5 opacity-60" />
              </Link>
            </div>

            <Link
              to="/pages/find-us"
              onClick={closeAll}
              className="py-2 whitespace-nowrap shrink-0 hover:text-[#47180e] dark:hover:text-[#E8A889] transition-colors"
            >
              Find Us
            </Link>

            <div
              className="relative"
              onMouseEnter={() => setOpenMenu('more')}
            >
              <button
                type="button"
                onClick={() => setOpenMenu(openMenu === 'more' ? null : 'more')}
                aria-expanded={openMenu === 'more'}
                className="inline-flex items-center gap-1 py-2 whitespace-nowrap shrink-0 hover:text-[#47180e] dark:hover:text-[#E8A889] transition-colors cursor-pointer"
              >
                <span>More</span>
                <ChevronDown className="w-3.5 h-3.5 opacity-60" />
              </button>
            </div>
          </nav>

          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle dark mode"
              title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="p-2 rounded-lg text-[#1A1715] dark:text-[#F5EFEA] hover:bg-[#F8F4EE] dark:hover:bg-[#271A16] transition-colors cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="w-4.5 h-4.5 text-[#F6CE3B]" /> : <Moon className="w-4.5 h-4.5" />}
            </button>

            <button
              type="button"
              onClick={() => setIsSearchOpen(true)}
              aria-label="Search cakes"
              className="p-2 rounded-lg text-[#1A1715] dark:text-[#F5EFEA] hover:bg-[#F8F4EE] dark:hover:bg-[#271A16] transition-colors cursor-pointer"
            >
              <Search className="w-4.5 h-4.5" />
            </button>

            <a
              href="tel:+61430401154"
              className="hidden md:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#47180e] hover:bg-[#5E2215] dark:bg-[#7D2E1D] dark:hover:bg-[#943824] text-white text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
            >
              <Phone className="w-3.5 h-3.5" />
              <span>Call Us</span>
            </a>

            <button
              type="button"
              onClick={() => setIsCartOpen(true)}
              aria-label={`Shopping bag with ${summary.itemCount} items`}
              className="relative inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-black/10 dark:border-white/15 hover:border-black/25 dark:hover:border-white/30 bg-white dark:bg-[#271A16] text-[#1A1715] dark:text-[#F5EFEA] text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              <ShoppingBag className="w-4 h-4" />
              <span className="hidden sm:inline">Bag</span>
              <span
                data-testid="cart-count"
                className="tabular-nums inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-[#47180e] dark:bg-[#E8A889] text-white dark:text-[#1A1715] text-[11px] font-semibold"
              >
                {summary.itemCount}
              </span>
            </button>
          </div>
        </div>

        <AnimatePresence>
          {openMenu && (
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              className="hidden lg:block absolute left-0 right-0 bg-white dark:bg-[#1A110E] border-b border-black/10 dark:border-white/10 shadow-lg z-50"
            >
              <div className="max-w-[1320px] mx-auto px-8 py-7">
                {openMenu === 'cakes' && (
                  <div className="grid grid-cols-12 gap-8">
                    <div className="col-span-8">
                      <p className="text-xs font-semibold uppercase tracking-wider text-[#6B625B] dark:text-[#BFAEA6] mb-4">
                        All Bakery Categories
                      </p>
                      <div className="grid grid-cols-3 gap-x-6 gap-y-2.5">
                        {PRODUCT_CATEGORIES.map((cat) => (
                          <Link
                            key={cat.slug}
                            to={`/collections/${cat.slug}`}
                            onClick={closeAll}
                            className="text-sm text-[#1A1715] dark:text-[#F5EFEA] hover:text-[#47180e] dark:hover:text-[#E8A889] py-1 transition-colors"
                          >
                            {cat.title}
                          </Link>
                        ))}
                      </div>
                    </div>
                    <div className="col-span-4 bg-[#F8F4EE] dark:bg-[#271A16] rounded-xl p-5 flex flex-col justify-between">
                      <div>
                        <p className="text-xs font-semibold text-[#47180e] dark:text-[#E8A889] mb-1">
                          Same-day Local Delivery
                        </p>
                        <h3 className="font-display text-lg font-bold text-[#1A1715] dark:text-[#F5EFEA] mb-2">
                          Browse All Celebration Cakes
                        </h3>
                        <p className="text-xs text-[#6B625B] dark:text-[#BFAEA6] leading-relaxed">
                          Order ready-today buttercream, dessert cakes, and loaf cakes before 3:00 PM for chilled delivery.
                        </p>
                      </div>
                      <Link
                        to="/collections/all"
                        onClick={closeAll}
                        className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-[#47180e] dark:text-[#E8A889] hover:underline"
                      >
                        Shop all cakes →
                      </Link>
                    </div>
                  </div>
                )}

                {openMenu === 'occasions' && (
                  <div className="grid grid-cols-4 gap-5">
                    {OCCASION_COLLECTIONS.map((occ) => (
                      <Link
                        key={occ.slug}
                        to={`/collections/${occ.slug}`}
                        onClick={closeAll}
                        className="group p-3.5 rounded-xl hover:bg-[#F8F4EE] dark:hover:bg-[#271A16] transition-colors"
                      >
                        <p className="font-display font-semibold text-sm text-[#1A1715] dark:text-[#F5EFEA] group-hover:text-[#47180e] dark:group-hover:text-[#E8A889] transition-colors">
                          {occ.title}
                        </p>
                        <p className="text-xs text-[#6B625B] dark:text-[#BFAEA6] mt-1 line-clamp-2">{occ.description}</p>
                      </Link>
                    ))}
                  </div>
                )}

                {openMenu === 'more' && (
                  <div className="grid grid-cols-4 gap-6">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wider text-[#6B625B] dark:text-[#BFAEA6] mb-3">
                        Outlets &amp; Shopping
                      </p>
                      <ul className="space-y-2 text-sm text-[#1A1715] dark:text-[#F5EFEA]">
                        <li>
                          <Link to="/pages/find-us" onClick={closeAll} className="hover:text-[#47180e] dark:hover:text-[#E8A889]">
                            Find Us
                          </Link>
                        </li>
                        <li>
                          <Link to="/collections/all" onClick={closeAll} className="hover:text-[#47180e] dark:hover:text-[#E8A889]">
                            Shop All Cakes
                          </Link>
                        </li>
                        <li>
                          <Link to="/collections/cake-in-a-can" onClick={closeAll} className="hover:text-[#47180e] dark:hover:text-[#E8A889]">
                            Cake in a Can
                          </Link>
                        </li>
                      </ul>
                    </div>
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wider text-[#6B625B] dark:text-[#BFAEA6] mb-3">
                        OneBakeVilla Studio
                      </p>
                      <ul className="space-y-2 text-sm text-[#1A1715] dark:text-[#F5EFEA]">
                        <li>
                          <Link to="/pages/about" onClick={closeAll} className="hover:text-[#47180e] dark:hover:text-[#E8A889]">
                            About Us
                          </Link>
                        </li>
                        <li>
                          <Link to="/pages/reviews" onClick={closeAll} className="hover:text-[#47180e] dark:hover:text-[#E8A889]">
                            Customer Reviews (4.8 ★)
                          </Link>
                        </li>
                        <li>
                          <Link to="/blogs/news" onClick={closeAll} className="hover:text-[#47180e] dark:hover:text-[#E8A889]">
                            Bakery Journal
                          </Link>
                        </li>
                      </ul>
                    </div>
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wider text-[#6B625B] dark:text-[#BFAEA6] mb-3">
                        Support
                      </p>
                      <ul className="space-y-2 text-sm text-[#1A1715] dark:text-[#F5EFEA]">
                        <li>
                          <Link to="/pages/faq" onClick={closeAll} className="hover:text-[#47180e] dark:hover:text-[#E8A889]">
                            Frequently Asked Questions
                          </Link>
                        </li>
                        <li>
                          <Link to="/pages/contact" onClick={closeAll} className="hover:text-[#47180e] dark:hover:text-[#E8A889]">
                            Contact Us
                          </Link>
                        </li>
                      </ul>
                    </div>
                    <div className="bg-[#F8F4EE] dark:bg-[#271A16] rounded-xl p-4">
                      <p className="font-display font-bold text-sm text-[#1A1715] dark:text-[#F5EFEA]">
                        Explore by Occasion
                      </p>
                      <p className="text-xs text-[#6B625B] dark:text-[#BFAEA6] mt-1 mb-3">
                        Browse curated cakes for birthdays, weddings, anniversaries, and corporate milestones.
                      </p>
                      <Link
                        to="/collections/occasions"
                        onClick={closeAll}
                        className="inline-block px-3.5 py-2 rounded-lg bg-[#47180e] hover:bg-[#5E2215] dark:bg-[#7D2E1D] dark:hover:bg-[#943824] text-white text-xs font-semibold"
                      >
                        Browse Occasions
                      </Link>
                    </div>
                  </div>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </header>

      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 lg:hidden flex"
          >
            <div
              className="fixed inset-0 bg-black/50"
              onClick={() => setMobileOpen(false)}
              aria-hidden="true"
            />
            <motion.aside
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className="relative w-full max-w-xs bg-white dark:bg-[#1A110E] h-full overflow-y-auto flex flex-col justify-between shadow-2xl"
              aria-label="Mobile menu"
            >
              <div>
                <div className="px-5 h-16 border-b border-black/10 dark:border-white/10 flex items-center justify-between">
                  <Link to="/" onClick={closeAll}>
                    <BrandLogo />
                  </Link>
                  <button
                    type="button"
                    onClick={() => setMobileOpen(false)}
                    aria-label="Close mobile menu"
                    className="p-2 rounded-lg text-[#1A1715] dark:text-[#F5EFEA] hover:bg-[#F8F4EE] dark:hover:bg-[#271A16]"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <div className="p-5 space-y-2">
                  <div>
                    <button
                      type="button"
                      onClick={() => setMobileSection(mobileSection === 'cakes' ? null : 'cakes')}
                      className="w-full flex items-center justify-between py-2.5 text-sm font-semibold text-[#1A1715] dark:text-[#F5EFEA]"
                    >
                      <span>Cakes &amp; Categories</span>
                      <ChevronDown
                        className={`w-4 h-4 transition-transform ${mobileSection === 'cakes' ? 'rotate-180' : ''}`}
                      />
                    </button>
                    {mobileSection === 'cakes' && (
                      <div className="pl-3 pb-2 space-y-1.5 border-l border-black/10 dark:border-white/10">
                        <Link
                          to="/collections/all"
                          onClick={closeAll}
                          className="block py-1 text-sm font-medium text-[#47180e] dark:text-[#E8A889]"
                        >
                          Shop All Cakes
                        </Link>
                        {PRODUCT_CATEGORIES.map((cat) => (
                          <Link
                            key={cat.slug}
                            to={`/collections/${cat.slug}`}
                            onClick={closeAll}
                            className="block py-1 text-sm text-[#6B625B] dark:text-[#BFAEA6] hover:text-[#1A1715] dark:hover:text-[#F5EFEA]"
                          >
                            {cat.title}
                          </Link>
                        ))}
                      </div>
                    )}
                  </div>

                  <div>
                    <button
                      type="button"
                      onClick={() => setMobileSection(mobileSection === 'occasions' ? null : 'occasions')}
                      className="w-full flex items-center justify-between py-2.5 text-sm font-semibold text-[#1A1715] dark:text-[#F5EFEA]"
                    >
                      <span>Occasions</span>
                      <ChevronDown
                        className={`w-4 h-4 transition-transform ${mobileSection === 'occasions' ? 'rotate-180' : ''}`}
                      />
                    </button>
                    {mobileSection === 'occasions' && (
                      <div className="pl-3 pb-2 space-y-1.5 border-l border-black/10 dark:border-white/10">
                        {OCCASION_COLLECTIONS.map((occ) => (
                          <Link
                            key={occ.slug}
                            to={`/collections/${occ.slug}`}
                            onClick={closeAll}
                            className="block py-1 text-sm text-[#6B625B] dark:text-[#BFAEA6] hover:text-[#1A1715] dark:hover:text-[#F5EFEA]"
                          >
                            {occ.title}
                          </Link>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="pt-2 border-t border-black/10 dark:border-white/10 space-y-1">
                    {[
                      { label: 'Find Us', to: '/pages/find-us' },
                      { label: 'Customer Reviews', to: '/pages/reviews' },
                      { label: 'Journal', to: '/blogs/news' },
                      { label: 'FAQ', to: '/pages/faq' },
                      { label: 'About OneBakeVilla', to: '/pages/about' },
                      { label: 'Contact Us', to: '/pages/contact' },
                    ].map((item) => (
                      <Link
                        key={item.to}
                        to={item.to}
                        onClick={closeAll}
                        className="block py-2 text-sm font-medium text-[#1A1715] dark:text-[#F5EFEA] hover:text-[#47180e] dark:hover:text-[#E8A889]"
                      >
                        {item.label}
                      </Link>
                    ))}
                  </div>
                </div>
              </div>

              <div className="p-5 bg-[#F8F4EE] dark:bg-[#271A16] border-t border-black/10 dark:border-white/10 space-y-2.5">
                <a
                  href="tel:+61430401154"
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-[#47180e] hover:bg-[#5E2215] dark:bg-[#7D2E1D] text-white text-sm font-semibold"
                >
                  <Phone className="w-4 h-4" />
                  <span>Call +61-430-401-154</span>
                </a>
              </div>
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
