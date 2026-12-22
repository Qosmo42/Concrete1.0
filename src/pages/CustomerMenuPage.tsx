import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import {
  Award,
  Bookmark,
  BookmarkCheck,
  Clock,
  MapPin,
  Plus,
  RefreshCw,
  Search,
  ShoppingBag,
  Star,
  WifiOff,
} from 'lucide-react';
import type {
  Cafe,
  CafeSettings,
  LoyaltyCard,
  LoyaltyReward,
  MenuCategory,
  MenuItem,
  Order,
  OrderItem,
  RedemptionRecord,
  RedemptionRequest,
  ReviewSuggestion,
  StampRequest,
} from '../types/models';
import {
  fetchDocument,
  patchDocument,
  subscribeCollection,
} from '../services/database';
import { useAuth } from '../context/AuthContext';
import { SafeImage } from '../components/common/SafeImage';
import { BrandLogo } from '../components/common/BrandLogo';
import { VegIndicator } from '../components/common/VegIndicator';
import { Toast, type ToastMessage } from '../components/common/Toast';
import { GoogleReviewModal } from '../components/customer/GoogleReviewModal';
import { DishCustomizationModal } from '../components/customer/DishCustomizationModal';
import { CartCheckoutDrawer } from '../components/customer/CartCheckoutDrawer';
import { CustomerLoyaltyDrawer } from '../components/customer/CustomerLoyaltyDrawer';
import { formatMoney } from '../lib/formatters';

export const CustomerMenuPage: React.FC = () => {
  const { cafeId: routeCafeId } = useParams<{ cafeId: string }>();
  const [searchParams] = useSearchParams();
  const isQrMode = searchParams.get('qr') === '1';
  const qrTableNumber = searchParams.get('table')?.trim() || '';
  const cafeId = routeCafeId || 'roast-and-bloom';

  const { customerProfile, setCustomerSession } = useAuth();

  const [cafe, setCafe] = useState<Cafe | null>(null);
  const [allCafes, setAllCafes] = useState<Cafe[]>([]);
  const [settings, setSettings] = useState<CafeSettings | null>(null);
  const [categories, setCategories] = useState<MenuCategory[]>([]);
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [reviewSuggestions, setReviewSuggestions] = useState<ReviewSuggestion[]>([]);
  const [rewards, setRewards] = useState<LoyaltyReward[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [loyaltyCards, setLoyaltyCards] = useState<LoyaltyCard[]>([]);
  const [stampRequests, setStampRequests] = useState<StampRequest[]>([]);
  const [redemptions, setRedemptions] = useState<RedemptionRecord[]>([]);
  const [redemptionRequests, setRedemptionRequests] = useState<RedemptionRequest[]>([]);

  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'not_found' | 'network_error'>(
    'loading'
  );
  const [errorMessage, setErrorMessage] = useState('');

  // Menu UI State
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('all');
  const [vegOnly, setVegOnly] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [cart, setCart] = useState<OrderItem[]>([]);
  const [customizingDish, setCustomizingDish] = useState<MenuItem | null>(null);
  const [reviewModalOpen, setReviewModalOpen] = useState(false);
  const [cartDrawerOpen, setCartDrawerOpen] = useState(false);
  const [loyaltyDrawerOpen, setLoyaltyDrawerOpen] = useState(false);
  const [trackedOrderId, setTrackedOrderId] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const dismissToast = useCallback(() => setToast(null), []);

  const showToast = useCallback(
    (
      text: string,
      type: 'success' | 'error' | 'info' = 'success',
      actionLabel?: string,
      actionHref?: string
    ) => {
      setToast({
        id: String(Date.now()),
        text,
        type,
        actionLabel,
        actionHref,
      });
    },
    []
  );

  // Primary Cafe Load + Real-Time Subscriptions
  const loadCafeAndSubscribe = useCallback(() => {
    setLoadState('loading');
    setErrorMessage('');
    let cancelled = false;
    const unsubs: (() => void)[] = [];

    const init = async () => {
      try {
        if (typeof navigator !== 'undefined' && !navigator.onLine) {
          throw new Error('You appear to be offline. Please check your internet connection.');
        }

        const cafeDoc = await fetchDocument('cafes', cafeId);
        if (cancelled) return;

        if (!cafeDoc) {
          setCafe(null);
          setLoadState('not_found');
          return;
        }

        setCafe(cafeDoc);
        setLoadState('ready');

        // Real-time listeners scoped strictly to cafeId
        unsubs.push(
          subscribeCollection(
            'cafes',
            (rows) => {
              setAllCafes(rows);
              const match = rows.find((c) => c.id === cafeId);
              if (match) setCafe(match);
            },
            () => {}
          )
        );
        unsubs.push(
          subscribeCollection(
            'cafeSettings',
            (rows) => {
              const found = rows.find((s) => s.cafeId === cafeId);
              if (found) setSettings(found);
            },
            () => {},
            cafeId
          )
        );
        unsubs.push(
          subscribeCollection(
            'categories',
            (rows) =>
              setCategories(
                rows.filter((c) => c.active).sort((a, b) => a.sortOrder - b.sortOrder)
              ),
            () => {},
            cafeId
          )
        );
        unsubs.push(
          subscribeCollection('menuItems', setMenuItems, () => {}, cafeId)
        );
        unsubs.push(
          subscribeCollection('reviewSuggestions', setReviewSuggestions, () => {}, cafeId)
        );
        unsubs.push(
          subscribeCollection('loyaltyRewards', setRewards, () => {}, cafeId)
        );
        unsubs.push(
          subscribeCollection('orders', setOrders, () => {}, cafeId)
        );
        unsubs.push(
          subscribeCollection('loyaltyCards', setLoyaltyCards, () => {}, cafeId)
        );
        unsubs.push(
          subscribeCollection('stampRequests', setStampRequests, () => {}, cafeId)
        );
        unsubs.push(
          subscribeCollection('redemptions', setRedemptions, () => {}, cafeId)
        );
        unsubs.push(
          subscribeCollection('redemptionRequests', setRedemptionRequests, () => {}, cafeId)
        );
      } catch (err) {
        if (cancelled) return;
        setErrorMessage(
          err instanceof Error
            ? err.message
            : 'Unable to reach menu servers right now. Please try again.'
        );
        setLoadState('network_error');
      }
    };

    init();

    return () => {
      cancelled = true;
      unsubs.forEach((u) => u());
    };
  }, [cafeId]);

  useEffect(() => {
    setCart([]);
    setSelectedCategoryId('all');
    const cleanup = loadCafeAndSubscribe();
    return cleanup;
  }, [loadCafeAndSubscribe]);

  const effectiveSettings: CafeSettings = useMemo(
    () =>
      settings || {
        id: `settings_${cafeId}`,
        cafeId,
        currencySymbol: '₹',
        gstEnabled: false,
        taxPercent: 5,
        serviceChargePercent: 5,
        deliveryEnabled: false,
        deliveryFee: 0,
        dineInEnabled: true,
        takeawayEnabled: true,
        cancellationWindowMinutes: 10,
        stampsRequiredForReward: 5,
        minPurchaseForStamp: 0,
        autoDeductInventory: true,
        printerMode: 'none',
        googleReviewUrl: cafe?.googleReviewUrl || '',
        updatedAt: new Date().toISOString(),
      },
    [settings, cafeId, cafe]
  );

  const sym = effectiveSettings.currencySymbol || '₹';

  const filteredDishes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return menuItems.filter((item) => {
      if (selectedCategoryId !== 'all' && item.categoryId !== selectedCategoryId) return false;
      if (vegOnly && !item.isVeg) return false;
      if (q) {
        const hay = `${item.name} ${item.description}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [menuItems, selectedCategoryId, vegOnly, searchQuery]);

  const myLoyaltyCard = useMemo(() => {
    if (!customerProfile) return null;
    return (
      loyaltyCards.find(
        (c) => c.cafeId === cafeId && c.customerId === customerProfile.id
      ) || null
    );
  }, [loyaltyCards, cafeId, customerProfile]);

  const activeTrackedOrder = useMemo(() => {
    if (!trackedOrderId) return null;
    return orders.find((o) => o.id === trackedOrderId) || null;
  }, [orders, trackedOrderId]);

  const isCafeSaved = Boolean(customerProfile?.savedCafeIds?.includes(cafeId));

  const handleToggleSaveCafe = async () => {
    if (!customerProfile) {
      setLoyaltyDrawerOpen(true);
      showToast('Enter your username (with numbers) to save favourite cafes.', 'info');
      return;
    }
    const current = customerProfile.savedCafeIds || [];
    const next = current.includes(cafeId)
      ? current.filter((id) => id !== cafeId)
      : [...current, cafeId];
    const updated = await patchDocument('customers', customerProfile.id, {
      savedCafeIds: next,
    });
    setCustomerSession(updated);
    showToast(
      next.includes(cafeId) ? `Saved ${cafe?.name}` : `Removed ${cafe?.name} from saved cafes`
    );
  };

  const handleQuickAdd = (dish: MenuItem) => {
    if (!dish.available) return;
    const hasOptions =
      dish.hasPortions ||
      (dish.customisations && dish.customisations.length > 0) ||
      (dish.addOns && dish.addOns.length > 0);
    if (hasOptions) {
      setCustomizingDish(dish);
      return;
    }
    setCart((prev) => {
      const idx = prev.findIndex(
        (i) =>
          i.menuItemId === dish.id &&
          !i.portion &&
          i.selectedAddOns.length === 0 &&
          i.selectedCustomisations.length === 0 &&
          !i.specialInstructions
      );
      if (idx >= 0) {
        const copy = [...prev];
        const qty = copy[idx].quantity + 1;
        copy[idx] = { ...copy[idx], quantity: qty, lineTotal: Number((dish.price * qty).toFixed(2)) };
        return copy;
      }
      return [
        ...prev,
        {
          menuItemId: dish.id,
          name: dish.name,
          basePrice: dish.price,
          unitCost: dish.costPrice,
          unitProfit: dish.profitPerUnit,
          quantity: 1,
          isVeg: dish.isVeg,
          imageUrl: dish.imageUrl,
          selectedCustomisations: [],
          selectedAddOns: [],
          lineTotal: dish.price,
        },
      ];
    });
    showToast(`Added ${dish.name} to your order.`);
  };

  const handleAddCustomizedItem = (orderItem: OrderItem) => {
    setCart((prev) => [...prev, orderItem]);
    showToast(`Added ${orderItem.name} to your order.`);
  };

  const cartCount = cart.reduce((sum, i) => sum + i.quantity, 0);
  const cartSubtotal = cart.reduce((sum, i) => sum + i.lineTotal, 0);

  // Network / Firebase temporary failure state (NEVER falsely claims cafe doesn't exist)
  if (loadState === 'network_error') {
    return (
      <div className="min-h-screen bg-[#FAF6F0] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-[#E8DFD3] rounded-2xl p-7 text-center">
          <WifiOff className="w-10 h-10 text-[#7A5238] mx-auto mb-3" />
          <h1 className="font-display text-2xl font-semibold text-[#2C1E16]">
            Connection Interrupted
          </h1>
          <p className="text-sm text-[#6B472E] mt-2 leading-relaxed">
            {errorMessage || 'We could not load this menu right now due to a network issue.'}
          </p>
          <button
            type="button"
            onClick={() => loadCafeAndSubscribe()}
            className="mt-5 inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#4A2E1B] text-[#FAF6F0] text-sm font-semibold hover:bg-[#2C1E16] cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
            Retry Loading Menu
          </button>
        </div>
      </div>
    );
  }

  if (loadState === 'not_found') {
    return (
      <div className="min-h-screen bg-[#FAF6F0] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-[#E8DFD3] rounded-2xl p-7 text-center space-y-3">
          <div className="flex justify-center">
            <BrandLogo variant="header" />
          </div>
          <h1 className="font-display text-2xl font-semibold text-[#2C1E16]">
            Menu Link Not Found
          </h1>
          <p className="text-sm text-[#6B472E] mt-2">
            We couldn’t find a cafe registered under <span className="font-mono">{cafeId}</span>.
            Please re-scan the QR code on your table.
          </p>
          <div className="mt-5 flex items-center justify-center gap-3">
            <Link
              to="/cafe/roast-and-bloom"
              className="px-4 py-2.5 rounded-xl bg-[#4A2E1B] text-[#FAF6F0] text-sm font-semibold hover:bg-[#2C1E16]"
            >
              View Active Cafe Menu
            </Link>
            <Link
              to="/owner/register"
              className="px-4 py-2.5 rounded-xl border border-[#E8DFD3] text-sm font-semibold text-[#4A2E1B] hover:bg-[#FAF6F0]"
            >
              Register Cafe
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (cafe && (cafe.approvalStatus !== 'approved' || !cafe.active)) {
    return (
      <div className="min-h-screen bg-[#FAF6F0] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-[#E8DFD3] rounded-2xl p-7 text-center space-y-3">
          <div className="flex justify-center">
            <BrandLogo variant="header" />
          </div>
          <h1 className="font-display text-2xl font-semibold text-[#2C1E16]">
            {cafe.approvalStatus === 'pending'
              ? 'Cafe Pending Approval'
              : 'Menu Currently Unavailable'}
          </h1>
          <p className="text-sm text-[#6B472E] leading-relaxed">
            {cafe.approvalStatus === 'pending'
              ? `${cafe.name} has submitted its registration and is waiting for Admin approval before going live.`
              : `${cafe.name} is currently unavailable on CremaStamp.`}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FAF6F0] text-[#2C1E16] pb-28">
      {/* Slim Portal Bar — hidden automatically on scanned QR codes (?qr=1) */}
      {!isQrMode && (
        <div className="bg-[#2C1E16] text-[#EDE3D6] border-b border-[#3E291C] no-print">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 h-11 flex items-center justify-between gap-4 text-xs">
            <span className="inline-flex items-center gap-2 font-semibold tracking-tight text-[#FAF6F0] whitespace-nowrap shrink-0">
              <BrandLogo variant="pill" />
              <span className="hidden sm:inline">CremaStamp</span>
            </span>
            <nav className="flex items-center gap-4 sm:gap-6 overflow-x-auto no-scrollbar">
              <Link
                to="/owner"
                className="text-[#E5D7C6] hover:text-white transition-colors whitespace-nowrap shrink-0"
              >
                Owner Dashboard
              </Link>
              <Link
                to="/owner/register"
                className="text-[#E5D7C6] hover:text-white transition-colors whitespace-nowrap shrink-0"
              >
                Register Cafe
              </Link>
            </nav>
          </div>
        </div>
      )}

      {/* DIRECT CAFE MENU HEADER */}
      <header className="bg-white border-b border-[#E8DFD3]">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-5">
          {loadState === 'loading' || !cafe ? (
            <div className="animate-pulse flex items-center gap-4">
              <div className="w-16 h-16 rounded-2xl bg-[#F2EAE0]" />
              <div className="flex-1 space-y-2">
                <div className="h-5 w-48 bg-[#F2EAE0] rounded" />
                <div className="h-3.5 w-64 bg-[#F2EAE0] rounded" />
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              {/* Top Identity Row */}
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-start gap-3.5 min-w-0">
                  <SafeImage
                    src={cafe.logoUrl}
                    alt={`${cafe.name} logo`}
                    className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl object-cover border border-[#E8DFD3] shrink-0"
                  />
                  <div className="min-w-0">
                    <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#2C1E16] leading-tight">
                      {cafe.name}
                    </h1>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs sm:text-sm mt-1">
                      <span
                        className={`font-semibold ${
                          cafe.isOpen ? 'text-[#2E6F4E]' : 'text-[#9B3426]'
                        }`}
                      >
                        {cafe.isOpen ? 'Open now' : 'Temporarily closed'}
                      </span>
                      <span aria-hidden="true" className="text-[#CBBBA8]">
                        ·
                      </span>
                      <span className="inline-flex items-center gap-1 text-[#6B472E]">
                        <Clock className="w-3.5 h-3.5 shrink-0" />
                        {cafe.openingHours}
                      </span>
                      <span aria-hidden="true" className="text-[#CBBBA8] hidden sm:inline">
                        ·
                      </span>
                      <span className="text-[#8B654B] hidden sm:inline">
                        {cafe.businessCategory}
                      </span>
                    </div>
                    <p className="flex items-center gap-1.5 text-xs text-[#6B472E] mt-1">
                      <MapPin className="w-3.5 h-3.5 shrink-0 text-[#8B654B]" />
                      <span className="truncate">{cafe.address}</span>
                      {qrTableNumber && (
                        <>
                          <span aria-hidden="true" className="text-[#CBBBA8]">·</span>
                          <span className="font-mono font-semibold text-[#2E6F4E] whitespace-nowrap shrink-0">
                            Table {qrTableNumber}
                          </span>
                        </>
                      )}
                    </p>
                  </div>
                </div>

                {/* Compact Customer Controls */}
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={handleToggleSaveCafe}
                    aria-label={isCafeSaved ? 'Remove saved cafe' : 'Save cafe'}
                    className="p-2.5 rounded-xl border border-[#E8DFD3] text-[#4A2E1B] hover:bg-[#FAF6F0] transition-colors cursor-pointer"
                  >
                    {isCafeSaved ? (
                      <BookmarkCheck className="w-4 h-4 text-[#2E6F4E]" />
                    ) : (
                      <Bookmark className="w-4 h-4" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setLoyaltyDrawerOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl border border-[#E8DFD3] text-xs font-semibold text-[#4A2E1B] hover:bg-[#FAF6F0] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Award className="w-4 h-4 text-[#2E6F4E]" />
                    <span className="hidden sm:inline">
                      {customerProfile
                        ? `Stamps (${myLoyaltyCard?.stamps || 0}/${effectiveSettings.stampsRequiredForReward})`
                        : 'Loyalty'}
                    </span>
                  </button>
                </div>
              </div>

              {/* Temporarily Closed Notice (still displays full menu below) */}
              {!cafe.isOpen && (
                <div className="rounded-xl bg-[#FFF6F3] border border-[#E8C5BA] px-4 py-3 text-xs sm:text-sm text-[#7D2419] flex items-center justify-between gap-3">
                  <span>
                    <strong>{cafe.name} is temporarily closed.</strong> You can browse the full
                    menu below — live ordering will resume at {cafe.openingHours}.
                  </span>
                </div>
              )}

              {/* Prominent Google Review Bar right at the top of every cafe's menu */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-[#F2EAE0]">
                <div className="text-xs sm:text-sm text-[#6B472E]">
                  Enjoying your visit at <span className="font-semibold text-[#2C1E16]">{cafe.name}</span>?
                  Tap to pick a quick review & share on Google.
                </div>
                <button
                  type="button"
                  onClick={() => setReviewModalOpen(true)}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#2E6F4E] text-white text-xs sm:text-sm font-semibold hover:bg-[#23593D] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Star className="w-4 h-4 fill-white" />
                  Leave a Google Review
                </button>
              </div>
            </div>
          )}
        </div>
      </header>

      {/* HORIZONTAL CATEGORY NAVIGATION + SEARCH */}
      <div className="sticky top-0 z-20 bg-[#FAF6F0]/95 backdrop-blur-xs border-b border-[#E8DFD3]">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-3 space-y-2.5">
          {/* Category Slider */}
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
            <button
              type="button"
              onClick={() => setSelectedCategoryId('all')}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                selectedCategoryId === 'all'
                  ? 'bg-[#4A2E1B] text-[#FAF6F0]'
                  : 'bg-white text-[#6B472E] border border-[#E8DFD3] hover:text-[#2C1E16]'
              }`}
            >
              All Menu ({menuItems.length})
            </button>
            {categories.map((cat) => {
              const count = menuItems.filter((m) => m.categoryId === cat.id).length;
              const active = selectedCategoryId === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCategoryId(cat.id)}
                  className={`px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#4A2E1B] text-[#FAF6F0]'
                      : 'bg-white text-[#6B472E] border border-[#E8DFD3] hover:text-[#2C1E16]'
                  }`}
                >
                  {cat.name} ({count})
                </button>
              );
            })}
          </div>

          {/* Search & Veg Filter */}
          <div className="flex items-center gap-2.5">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#8B654B] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search coffee, croissants, pasta..."
                className="w-full pl-9 pr-3 py-2 rounded-lg bg-white border border-[#E8DFD3] text-sm text-[#2C1E16] placeholder:text-[#A08672] focus:outline-none focus:border-[#4A2E1B]"
              />
            </div>
            <button
              type="button"
              onClick={() => setVegOnly((v) => !v)}
              aria-pressed={vegOnly}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold border whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                vegOnly
                  ? 'bg-[#E8F3EC] border-[#2E6F4E] text-[#23593D]'
                  : 'bg-white border-[#E8DFD3] text-[#4A2E1B] hover:bg-[#FDFBF7]'
              }`}
            >
              <VegIndicator isVeg={true} />
              Veg Only
            </button>
          </div>
        </div>
      </div>

      {/* SQUARE DISH IMAGE GRID */}
      <main className="max-w-5xl mx-auto px-4 sm:px-6 pt-6">
        {loadState === 'loading' ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div
                key={idx}
                className="bg-white border border-[#E8DFD3] rounded-2xl overflow-hidden animate-pulse"
              >
                <div className="aspect-square bg-[#F2EAE0]" />
                <div className="p-3.5 space-y-2">
                  <div className="h-4 w-3/4 bg-[#F2EAE0] rounded" />
                  <div className="h-3 w-full bg-[#F2EAE0] rounded" />
                  <div className="h-4 w-1/3 bg-[#F2EAE0] rounded" />
                </div>
              </div>
            ))}
          </div>
        ) : filteredDishes.length === 0 ? (
          <div className="bg-white border border-[#E8DFD3] rounded-2xl p-10 text-center">
            <p className="font-display text-lg font-semibold text-[#2C1E16]">
              No matching dishes found
            </p>
            <p className="text-sm text-[#6B472E] mt-1">
              Try clearing your search or switching to another menu category.
            </p>
            <button
              type="button"
              onClick={() => {
                setSelectedCategoryId('all');
                setVegOnly(false);
                setSearchQuery('');
              }}
              className="mt-4 px-4 py-2 rounded-lg bg-[#4A2E1B] text-[#FAF6F0] text-xs font-semibold cursor-pointer"
            >
              Show Full Menu
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6">
            {filteredDishes.map((dish) => {
              const hasCustomisations =
                dish.hasPortions ||
                (dish.customisations && dish.customisations.length > 0) ||
                (dish.addOns && dish.addOns.length > 0);
              const inCartQty = cart
                .filter((c) => c.menuItemId === dish.id)
                .reduce((s, c) => s + c.quantity, 0);

              return (
                <article
                  key={dish.id}
                  className={`bg-white border border-[#E8DFD3] rounded-2xl overflow-hidden flex flex-col transition-transform duration-150 hover:-translate-y-0.5 ${
                    !dish.available ? 'opacity-65' : ''
                  }`}
                >
                  {/* Square Dish Photo */}
                  <div className="relative aspect-square bg-[#F2EAE0] overflow-hidden">
                    <SafeImage
                      src={dish.imageUrl}
                      alt={dish.name}
                      className="w-full h-full object-cover"
                    />
                    {!dish.available && (
                      <div className="absolute inset-0 bg-[#1F140E]/55 flex items-center justify-center">
                        <span className="text-xs font-semibold text-white tracking-wide">
                          Currently Sold Out
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Card Body */}
                  <div className="p-3.5 sm:p-4 flex-1 flex flex-col">
                    <div className="flex items-center justify-between gap-2 text-[11px] mb-1.5">
                      <VegIndicator isVeg={dish.isVeg} />
                      {dish.isBestseller && (
                        <span className="font-semibold text-[#7A5238]">Bestseller</span>
                      )}
                    </div>

                    <h2 className="font-sans text-sm sm:text-[15px] font-semibold text-[#2C1E16] leading-snug line-clamp-2">
                      {dish.name}
                    </h2>
                    <p className="text-xs text-[#6B472E] mt-1 line-clamp-2 leading-relaxed flex-1">
                      {dish.description}
                    </p>

                    <div className="mt-3 pt-2.5 border-t border-[#F2EAE0] flex items-center justify-between gap-2">
                      <div>
                        <p className="font-mono text-sm sm:text-[15px] font-semibold text-[#2C1E16] tabular-nums">
                          {dish.hasPortions && dish.halfPrice
                            ? `${formatMoney(dish.halfPrice, sym)} / ${formatMoney(dish.fullPrice || dish.price, sym)}`
                            : formatMoney(dish.price, sym)}
                        </p>
                        {dish.hasPortions ? (
                          <p className="text-[10px] text-[#8B654B]">Half / Full</p>
                        ) : hasCustomisations ? (
                          <p className="text-[10px] text-[#8B654B]">Customisable</p>
                        ) : null}
                      </div>

                      <button
                        type="button"
                        disabled={!dish.available}
                        onClick={() => handleQuickAdd(dish)}
                        className={`inline-flex items-center justify-center gap-1 px-3 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                          inCartQty > 0
                            ? 'bg-[#2E6F4E] text-white hover:bg-[#23593D]'
                            : 'bg-[#4A2E1B] text-[#FAF6F0] hover:bg-[#2C1E16]'
                        }`}
                      >
                        <Plus className="w-3.5 h-3.5" />
                        {inCartQty > 0 ? `Add (${inCartQty})` : 'Add'}
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>

      {/* STICKY BOTTOM CART / LIVE ORDER BAR (Compact, <=15% mobile height) */}
      {(cartCount > 0 || activeTrackedOrder) && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-30 w-[calc(100%-2rem)] max-w-xl no-print">
          <button
            type="button"
            onClick={() => setCartDrawerOpen(true)}
            className="w-full px-5 py-3.5 rounded-2xl bg-[#2C1E16] text-[#FAF6F0] shadow-xl border border-[#4A2E1B] flex items-center justify-between gap-4 hover:bg-[#1F140E] transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0">
              <ShoppingBag className="w-5 h-5 text-[#9CE3BC] shrink-0" />
              {cartCount > 0 ? (
                <div className="text-left">
                  <p className="text-xs text-[#D6C3B1]">
                    {cartCount} item{cartCount === 1 ? '' : 's'} in tray
                  </p>
                  <p className="font-mono text-sm font-semibold tabular-nums">
                    {formatMoney(cartSubtotal, sym)} + taxes
                  </p>
                </div>
              ) : activeTrackedOrder ? (
                <div className="text-left">
                  <p className="text-xs text-[#D6C3B1]">
                    Live Order {activeTrackedOrder.orderNumber}
                  </p>
                  <p className="text-sm font-semibold text-[#9CE3BC]">
                    Status: {activeTrackedOrder.status}
                  </p>
                </div>
              ) : null}
            </div>
            <span className="text-xs sm:text-sm font-semibold text-[#FAF6F0] whitespace-nowrap shrink-0">
              {cartCount > 0 ? 'View Order →' : 'Track Order →'}
            </span>
          </button>
        </div>
      )}

      {/* MODALS & DRAWERS */}
      {cafe && (
        <>
          <GoogleReviewModal
            open={reviewModalOpen}
            onClose={() => setReviewModalOpen(false)}
            cafe={cafe}
            googleReviewUrl={effectiveSettings.googleReviewUrl || cafe.googleReviewUrl}
            suggestions={reviewSuggestions}
            onCopied={(msg, reviewUrl) =>
              showToast(msg, 'success', 'Open Google Review Page →', reviewUrl)
            }
          />

          <DishCustomizationModal
            dish={customizingDish}
            currencySymbol={sym}
            onClose={() => setCustomizingDish(null)}
            onAddToCart={handleAddCustomizedItem}
          />

          <CartCheckoutDrawer
            open={cartDrawerOpen}
            onClose={() => setCartDrawerOpen(false)}
            cafe={cafe}
            settings={effectiveSettings}
            tableNumber={qrTableNumber}
            cart={cart}
            onUpdateCart={setCart}
            customerProfile={customerProfile}
            onCustomerCreated={(profile) => setCustomerSession(profile)}
            activeTrackedOrder={activeTrackedOrder}
            onOrderPlaced={(created) => setTrackedOrderId(created.id)}
            onToast={(m, t) => showToast(m, t)}
          />

          <CustomerLoyaltyDrawer
            open={loyaltyDrawerOpen}
            onClose={() => setLoyaltyDrawerOpen(false)}
            cafe={cafe}
            allCafes={allCafes}
            settings={effectiveSettings}
            customerProfile={customerProfile}
            onAuthChange={(p) => setCustomerSession(p)}
            loyaltyCard={myLoyaltyCard}
            rewards={rewards}
            redemptions={redemptions}
            redemptionRequests={redemptionRequests}
            orders={orders}
            stampRequests={stampRequests}
            onTrackOrder={(ord) => {
              setTrackedOrderId(ord.id);
              setCartDrawerOpen(true);
            }}
            onToast={(m, t) => showToast(m, t)}
          />
        </>
      )}

      <Toast toast={toast} onDismiss={dismissToast} />
    </div>
  );
};
