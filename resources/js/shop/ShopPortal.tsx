import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import axios from 'axios';
import {
    AlertTriangle,
    ArrowRight,
    Banknote,
    BarChart3,
    Barcode,
    Boxes,
    Building2,
    CheckCircle2,
    ClipboardList,
    Cpu,
    CreditCard,
    Eye,
    EyeOff,
    ImagePlus,
    LayoutDashboard,
    Loader2,
    Lock,
    LogOut,
    MapPin,
    Menu,
    Minus,
    Package,
    Phone,
    Plus,
    Printer,
    Receipt,
    RefreshCw,
    RotateCcw,
    Save,
    ShoppingBag,
    ShoppingCart,
    Store,
    Trash2,
    Truck,
    User,
    Volume2,
    VolumeX,
    Wallet,
    X,
} from 'lucide-react';
import {
    matchesBarcode,
    playPosScanBeep,
} from './barcodeUtils';
import {
    cleanBarcodeWithSettings,
    useDeviceSettings,
    useHardwareBarcodeScanner,
} from './deviceSettings';
import {
    CatalogBrand,
    CatalogCategory,
    CatalogProduct,
    CartItem,
    ConnectedDistributor,
    DashboardPosTrendDay,
    DashboardRecentPosSale,
    DashboardStockWatchItem,
    DashboardTopProduct,
    OverviewSummary,
    PosProduct,
    PosSaleRecord,
    PosSalesSummary,
    ShopAccountsData,
    ShopAuthUser,
    ShopOrder,
    ShopPaymentRecord,
    ShopReturnRecord,
    ShopStockProduct,
    ShopStockSummary,
    formatLkr,
    formatQty,
} from './types';
import { ShopStockTab } from './ShopStockTab';
import { ShopPosTab } from './ShopPosTab';
import { ShopSalesTab } from './ShopSalesTab';
import { ShopAccountsTab } from './ShopAccountsTab';
import { ShopDashboardTab } from './ShopDashboardTab';
import { ShopOrderPaymentsSummaryTab } from './ShopOrderPaymentsSummaryTab';
import { ShopDeviceManagementTab } from './ShopDeviceManagementTab';

type ShopTab =
    | 'dashboard'
    | 'pos'
    | 'sales'
    | 'accounts'
    | 'distributors'
    | 'catalog'
    | 'stock'
    | 'orders'
    | 'payments'
    | 'order_payments_summary'
    | 'returns'
    | 'devices'
    | 'profile';

interface ShopPortalProps {
    user: ShopAuthUser;
    csrfToken: string;
}

const ORDER_STEPS = [
    { key: 'pending', label: 'Placed' },
    { key: 'accepted', label: 'Accepted' },
    { key: 'ready_for_delivery', label: 'Packed' },
    { key: 'out_for_delivery', label: 'On Lorry' },
    { key: 'delivered', label: 'Received' },
] as const;

function getStepIndex(status: ShopOrder['status']): number {
    return ORDER_STEPS.findIndex((s) => s.key === status);
}

function hasProductPack(product: CatalogProduct): boolean {
    return product.selling_packaging_type !== 'unit' && product.items_per_pack > 1;
}

function pluralizeLabel(label: string, count: number): string {
    if (count === 1) return label;
    if (/(s|x|ch|sh)$/i.test(label)) return `${label}es`;
    return `${label}s`;
}

function formatCartBreakdown(
    product: CatalogProduct,
    units: number,
    packs: number
): string {
    const parts: string[] = [];
    if (packs > 0 && hasProductPack(product)) {
        parts.push(`${formatQty(packs)} ${pluralizeLabel(product.packaging_label, packs)}`);
    }
    if (units > 0) {
        parts.push(`${formatQty(units)} ${units === 1 ? 'Unit' : 'Units'}`);
    }
    return parts.join(' + ');
}

function statusBadgeClass(status: string): string {
    switch (status) {
        case 'approved':
        case 'delivered':
        case 'paid':
            return 'bg-emerald-50 text-emerald-700 border-emerald-200';
        case 'out_for_delivery':
        case 'ready_for_delivery':
            return 'bg-sky-50 text-sky-700 border-sky-200';
        case 'accepted':
            return 'bg-navy/10 text-navy border-navy/20';
        case 'rejected':
        case 'cancelled':
        case 'suspended':
            return 'bg-rose-50 text-rose-700 border-rose-200';
        default:
            return 'bg-amber-50 text-amber-800 border-amber-200';
    }
}

export function ShopPortal({ user, csrfToken }: ShopPortalProps) {
    const [activeTab, setActiveTab] = useState<ShopTab>('dashboard');
    const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
    const [profileUser, setProfileUser] = useState<ShopAuthUser>(user);

    // Profile tab state
    const [profShopName, setProfShopName] = useState(user.shopName || user.name || '');
    const [profOwnerName, setProfOwnerName] = useState(user.ownerName || user.name || '');
    const [profContactNo, setProfContactNo] = useState(user.contactNo || '');
    const [profLocation, setProfLocation] = useState(user.location || '');
    const [profEmail, setProfEmail] = useState(user.email || '');
    const [profLogoFile, setProfLogoFile] = useState<File | null>(null);
    const [profLogoPreview, setProfLogoPreview] = useState<string | null>(user.shopLogo || null);
    const [savingProfile, setSavingProfile] = useState(false);

    const [currentPassword, setCurrentPassword] = useState('');
    const [newPassword, setNewPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [showNewPass, setShowNewPass] = useState(false);
    const [savingPassword, setSavingPassword] = useState(false);

    // Core data
    const [loadingOverview, setLoadingOverview] = useState(true);
    const [summary, setSummary] = useState<OverviewSummary | null>(null);
    const [distributors, setDistributors] = useState<ConnectedDistributor[]>([]);
    const [deliveriesToday, setDeliveriesToday] = useState<ShopOrder[]>([]);
    const [recentOrders, setRecentOrders] = useState<ShopOrder[]>([]);
    const [pos7DayTrend, setPos7DayTrend] = useState<DashboardPosTrendDay[]>([]);
    const [topSellingProducts, setTopSellingProducts] = useState<DashboardTopProduct[]>([]);
    const [recentPosSales, setRecentPosSales] = useState<DashboardRecentPosSale[]>([]);
    const [stockWatchlist, setStockWatchlist] = useState<DashboardStockWatchItem[]>([]);

    // Toast feedback
    const [toast, setToast] = useState<{
        type: 'success' | 'error';
        text: string;
    } | null>(null);

    // Incoming Wholesale Delivery live alert & chime sound state
    const [deliverySoundMuted, setDeliverySoundMuted] = useState<boolean>(() => {
        try {
            return localStorage.getItem('bee2bix_shop_delivery_sound_muted') === '1';
        } catch {
            return false;
        }
    });
    const [deliveryAlert, setDeliveryAlert] = useState<{
        id: number;
        order_number: string;
        distributor_name: string;
        total_amount: number;
        delivery_otp: string | null;
        sales_rep_name: string | null;
        count: number;
    } | null>(null);
    const [desktopNotifPermission, setDesktopNotifPermission] = useState<string>(() =>
        typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported'
    );

    const requestDesktopNotifPermission = useCallback(() => {
        if (typeof window === 'undefined' || !('Notification' in window)) return;
        if (Notification.permission === 'default') {
            Notification.requestPermission()
                .then((perm) => setDesktopNotifPermission(perm))
                .catch(() => {});
        }
    }, []);

    const playDeliveryChime = useCallback((forcePlay = false) => {
        try {
            if (!forcePlay && localStorage.getItem('bee2bix_shop_delivery_sound_muted') === '1') {
                return;
            }
            const AudioCtx =
                window.AudioContext ||
                (window as unknown as { webkitAudioContext?: typeof AudioContext })
                    .webkitAudioContext;
            if (!AudioCtx) return;
            const ctx = new AudioCtx();
            const now = ctx.currentTime;
            // Warm 3-note delivery chime (E5 -> G#5 -> B5)
            const notes = [659.25, 830.61, 987.77];
            notes.forEach((freq, idx) => {
                const osc = ctx.createOscillator();
                const gain = ctx.createGain();
                osc.type = 'sine';
                osc.frequency.setValueAtTime(freq, now + idx * 0.14);
                gain.gain.setValueAtTime(0.001, now + idx * 0.14);
                gain.gain.exponentialRampToValueAtTime(0.18, now + idx * 0.14 + 0.02);
                gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.14 + 0.32);
                osc.connect(gain);
                gain.connect(ctx.destination);
                osc.start(now + idx * 0.14);
                osc.stop(now + idx * 0.14 + 0.35);
            });
        } catch {
            // Browser autoplay policy may silence audio until first interaction
        }
    }, []);

    const toggleDeliverySound = () => {
        requestDesktopNotifPermission();
        setDeliverySoundMuted((prev) => {
            const next = !prev;
            try {
                localStorage.setItem('bee2bix_shop_delivery_sound_muted', next ? '1' : '0');
            } catch {
                // ignore
            }
            if (!next) {
                playDeliveryChime(true);
            }
            return next;
        });
    };

    // Catalog & Cart state
    const [selectedDistributorId, setSelectedDistributorId] = useState<number | null>(null);
    const [catalogLoading, setCatalogLoading] = useState(false);
    const [catalogDistributor, setCatalogDistributor] = useState<ConnectedDistributor | null>(null);
    const [catalogCategories, setCatalogCategories] = useState<CatalogCategory[]>([]);
    const [catalogBrands, setCatalogBrands] = useState<CatalogBrand[]>([]);
    const [catalogProducts, setCatalogProducts] = useState<CatalogProduct[]>([]);
    const [deviceSettings] = useDeviceSettings();
    const [catalogSearch, setCatalogSearch] = useState('');
    const catalogSearchRef = useRef<HTMLInputElement>(null);
    const catalogLastScanRef = useRef<{ code: string; at: number }>({ code: '', at: 0 });
    const catalogNoEnterTimerRef = useRef<number | null>(null);
    const [catalogCategoryId, setCatalogCategoryId] = useState<string>('all');
    const [catalogBrandId, setCatalogBrandId] = useState<string>('all');

    const [cartOpen, setCartOpen] = useState(false);
    const [cartDistributorId, setCartDistributorId] = useState<number | null>(null);
    const [cartItems, setCartItems] = useState<CartItem[]>([]);
    const [productQtyDrafts, setProductQtyDrafts] = useState<
        Record<number, { units: number; packs: number }>
    >({});
    const [checkoutPaymentMethod, setCheckoutPaymentMethod] = useState<'cod' | 'credit'>('cod');
    const [checkoutNotes, setCheckoutNotes] = useState('');
    const [placingOrder, setPlacingOrder] = useState(false);

    // Orders tab
    const [ordersList, setOrdersList] = useState<ShopOrder[]>([]);
    const [ordersLoading, setOrdersLoading] = useState(false);
    const [orderStatusFilter, setOrderStatusFilter] = useState<string>('all');
    const [confirmingOrderId, setConfirmingOrderId] = useState<number | null>(null);

    // Payments tab
    const [paymentsList, setPaymentsList] = useState<ShopPaymentRecord[]>([]);
    const [paymentsLoading, setPaymentsLoading] = useState(false);
    const [payDistributorId, setPayDistributorId] = useState<string>('');
    const [payOrderId, setPayOrderId] = useState<string>('');
    const [payAmount, setPayAmount] = useState<string>('');
    const [payMethod, setPayMethod] = useState<'bank_transfer' | 'cash' | 'cheque'>('bank_transfer');
    const [payDate, setPayDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
    const [payReference, setPayReference] = useState<string>('');
    const [payNotes, setPayNotes] = useState<string>('');
    const [paySlipFile, setPaySlipFile] = useState<File | null>(null);
    const [submittingPayment, setSubmittingPayment] = useState(false);

    // Returns tab
    const [returnsList, setReturnsList] = useState<ShopReturnRecord[]>([]);
    const [returnsLoading, setReturnsLoading] = useState(false);
    const [retDistributorId, setRetDistributorId] = useState<string>('');
    const [retProducts, setRetProducts] = useState<CatalogProduct[]>([]);
    const [retProductId, setRetProductId] = useState<string>('');
    const [retQuantity, setRetQuantity] = useState<string>('1');
    const [retCondition, setRetCondition] = useState<'resellable' | 'damaged' | 'expired'>('damaged');
    const [retReason, setRetReason] = useState<string>('');
    const [submittingReturn, setSubmittingReturn] = useState(false);

    // My Stock (Shop Inventory) tab
    const [stockLoading, setStockLoading] = useState(false);
    const [stockSummary, setStockSummary] = useState<ShopStockSummary | null>(null);
    const [stockProducts, setStockProducts] = useState<ShopStockProduct[]>([]);

    // POS, Sales & Accounts tabs
    const [posLoading, setPosLoading] = useState(false);
    const [posProducts, setPosProducts] = useState<PosProduct[]>([]);
    const [salesLoading, setSalesLoading] = useState(false);
    const [salesSummary, setSalesSummary] = useState<PosSalesSummary | null>(null);
    const [salesList, setSalesList] = useState<PosSaleRecord[]>([]);
    const [accountsLoading, setAccountsLoading] = useState(false);
    const [accountsPeriod, setAccountsPeriod] = useState('month');
    const [accountsData, setAccountsData] = useState<ShopAccountsData | null>(null);

    const showToast = useCallback((type: 'success' | 'error', text: string) => {
        setToast({ type, text });
    }, []);

    useEffect(() => {
        if (!toast) return;
        const timer = setTimeout(() => setToast(null), 5000);
        return () => clearTimeout(timer);
    }, [toast]);

    const loadOverview = useCallback(async () => {
        setLoadingOverview(true);
        try {
            const { data } = await axios.get('/shop/api/overview');
            if (data?.ok) {
                setSummary(data.summary);
                setDistributors(data.distributors || []);
                setDeliveriesToday(data.deliveries_today || []);
                setRecentOrders(data.recent_orders || []);
                setPos7DayTrend(data.pos_7day_trend || []);
                setTopSellingProducts(data.top_selling_products || []);
                setRecentPosSales(data.recent_pos_sales || []);
                setStockWatchlist(data.stock_watchlist || []);

                const approved = (data.distributors || []).filter(
                    (d: ConnectedDistributor) => d.shop_status === 'approved'
                );
                if (!selectedDistributorId && approved.length > 0) {
                    setSelectedDistributorId(approved[0].distributor_id);
                }
                if (!payDistributorId && approved.length > 0) {
                    setPayDistributorId(String(approved[0].distributor_id));
                }
                if (!retDistributorId && approved.length > 0) {
                    setRetDistributorId(String(approved[0].distributor_id));
                }
            }
        } catch {
            showToast('error', 'Could not load shop overview right now.');
        } finally {
            setLoadingOverview(false);
        }
    }, [payDistributorId, retDistributorId, selectedDistributorId, showToast]);

    const loadCatalog = useCallback(
        async (distributorId: number) => {
            setCatalogLoading(true);
            try {
                const { data } = await axios.get(
                    `/shop/api/distributors/${distributorId}/catalog`
                );
                if (data?.ok) {
                    setCatalogDistributor(data.distributor);
                    setCatalogCategories(data.categories || []);
                    setCatalogBrands(data.brands || []);
                    setCatalogProducts(data.products || []);
                }
            } catch (error) {
                if (axios.isAxiosError(error)) {
                    showToast(
                        'error',
                        error.response?.data?.message || 'Unable to load distributor catalog.'
                    );
                }
            } finally {
                setCatalogLoading(false);
            }
        },
        [showToast]
    );

    const loadOrders = useCallback(
        async (status = orderStatusFilter) => {
            setOrdersLoading(true);
            try {
                const { data } = await axios.get('/shop/api/orders', {
                    params: status !== 'all' ? { status } : {},
                });
                if (data?.ok) {
                    setOrdersList(data.orders || []);
                }
            } catch {
                showToast('error', 'Unable to load orders.');
            } finally {
                setOrdersLoading(false);
            }
        },
        [orderStatusFilter, showToast]
    );

    const loadPayments = useCallback(async () => {
        setPaymentsLoading(true);
        try {
            const { data } = await axios.get('/shop/api/payments');
            if (data?.ok) {
                setPaymentsList(data.payments || []);
                if (data.distributors) {
                    setDistributors(data.distributors);
                }
            }
        } catch {
            showToast('error', 'Unable to load payment records.');
        } finally {
            setPaymentsLoading(false);
        }
    }, [showToast]);

    const loadReturns = useCallback(async () => {
        setReturnsLoading(true);
        try {
            const { data } = await axios.get('/shop/api/returns');
            if (data?.ok) {
                setReturnsList(data.returns || []);
            }
        } catch {
            showToast('error', 'Unable to load return requests.');
        } finally {
            setReturnsLoading(false);
        }
    }, [showToast]);

    const loadStock = useCallback(async () => {
        setStockLoading(true);
        try {
            const { data } = await axios.get('/shop/api/stock');
            if (data?.ok) {
                setStockSummary(data.summary || null);
                setStockProducts(data.products || []);
            }
        } catch {
            showToast('error', 'Unable to load your shop stock.');
        } finally {
            setStockLoading(false);
        }
    }, [showToast]);

    const loadPosProducts = useCallback(async () => {
        setPosLoading(true);
        try {
            const { data } = await axios.get('/shop/api/pos/products');
            if (data?.ok) {
                setPosProducts(data.products || []);
            }
        } catch {
            showToast('error', 'Unable to load products for POS.');
        } finally {
            setPosLoading(false);
        }
    }, [showToast]);

    const loadPosSales = useCallback(
        async (params: Record<string, string> = {}) => {
            setSalesLoading(true);
            try {
                const { data } = await axios.get('/shop/api/pos/sales', { params });
                if (data?.ok) {
                    setSalesSummary(data.summary || null);
                    setSalesList(data.sales || []);
                }
            } catch {
                showToast('error', 'Unable to load POS sales.');
            } finally {
                setSalesLoading(false);
            }
        },
        [showToast]
    );

    const loadAccounts = useCallback(
        async (period = accountsPeriod, from?: string, to?: string) => {
            setAccountsPeriod(period);
            setAccountsLoading(true);
            try {
                const params: Record<string, string> = { period };
                if (period === 'custom' && from && to) {
                    params.from = from;
                    params.to = to;
                }
                const { data } = await axios.get('/shop/api/accounts', { params });
                if (data?.ok) {
                    setAccountsData(data);
                }
            } catch {
                showToast('error', 'Unable to load shop accounts.');
            } finally {
                setAccountsLoading(false);
            }
        },
        [accountsPeriod, showToast]
    );

    const loadProfile = useCallback(async () => {
        try {
            const { data } = await axios.get('/shop/api/profile');
            if (data?.ok && data.profile) {
                setProfShopName(data.profile.shop_name || '');
                setProfOwnerName(data.profile.owner_name || '');
                setProfContactNo(data.profile.contact_no || '');
                setProfLocation(data.profile.location || '');
                setProfEmail(data.profile.email || '');
                setProfLogoPreview(data.profile.shop_logo_url || null);
                setProfileUser((prev) => ({
                    ...prev,
                    name: data.profile.name,
                    email: data.profile.email,
                    shopName: data.profile.shop_name,
                    shopLogo: data.profile.shop_logo_url,
                    ownerName: data.profile.owner_name,
                    contactNo: data.profile.contact_no,
                    location: data.profile.location,
                }));
            }
        } catch {
            showToast('error', 'Unable to load shop profile.');
        }
    }, [showToast]);

    useEffect(() => {
        loadOverview();
    }, [loadOverview]);

    useEffect(() => {
        if (activeTab === 'catalog' && selectedDistributorId) {
            loadCatalog(selectedDistributorId);
        } else if (activeTab === 'stock') {
            loadStock();
        } else if (activeTab === 'pos' || activeTab === 'devices') {
            loadPosProducts();
        } else if (activeTab === 'sales') {
            loadPosSales();
        } else if (activeTab === 'accounts') {
            loadAccounts(accountsPeriod);
        } else if (activeTab === 'orders') {
            loadOrders(orderStatusFilter);
        } else if (activeTab === 'payments') {
            loadPayments();
            loadOrders('all');
        } else if (activeTab === 'returns') {
            loadReturns();
        } else if (activeTab === 'profile') {
            loadProfile();
        }
    }, [
        activeTab,
        selectedDistributorId,
        orderStatusFilter,
        accountsPeriod,
        loadCatalog,
        loadStock,
        loadPosProducts,
        loadPosSales,
        loadAccounts,
        loadOrders,
        loadPayments,
        loadReturns,
        loadProfile,
    ]);

    // Live polling for Incoming Wholesale Deliveries Today + Sound Chime Alert
    useEffect(() => {
        let cancelled = false;
        let pendingSoundOnClick = false;
        let titleFlashTimer: number | null = null;
        let flashToggle = false;
        let hasPolledOnce = false;
        let prevActiveIds: number[] = [];
        const baseDocTitle = document.title.replace(/^🚚 \(\d+\) Delivery Today! — /, '');
        const storageKey = 'bee2bix_shop_seen_delivery_ids';

        const stopTitleFlash = () => {
            if (titleFlashTimer !== null) {
                window.clearInterval(titleFlashTimer);
                titleFlashTimer = null;
            }
            document.title = baseDocTitle;
        };

        const startTitleFlash = (count: number) => {
            stopTitleFlash();
            const alertTitle = `🚚 (${Math.max(1, count)}) Delivery Today! — ${baseDocTitle}`;
            flashToggle = true;
            document.title = alertTitle;
            titleFlashTimer = window.setInterval(() => {
                flashToggle = !flashToggle;
                document.title = flashToggle ? alertTitle : baseDocTitle;
            }, 1200);
        };

        const fireDesktopNotification = (delivery: {
            id: number;
            order_number: string;
            distributor_name: string;
            total_amount: number;
            delivery_otp: string | null;
            sales_rep_name: string | null;
        }) => {
            if (typeof window === 'undefined' || !('Notification' in window)) return;
            if (Notification.permission !== 'granted') return;
            try {
                const otpPart = delivery.delivery_otp ? ` • OTP: ${delivery.delivery_otp}` : '';
                const n = new Notification('🚚 Incoming Wholesale Delivery Today — Bee2Bix', {
                    body: `${delivery.distributor_name} dispatched ${delivery.order_number} (${formatLkr(delivery.total_amount)})${otpPart}`,
                    icon: '/images/bee2bix-logo.png',
                    tag: `bee2bix-delivery-${delivery.id}`,
                });
                n.onclick = () => {
                    window.focus();
                    stopTitleFlash();
                    setOrderStatusFilter('out_for_delivery');
                    setActiveTab('orders');
                    setDeliveryAlert(null);
                    n.close();
                };
            } catch {
                // ignore OS notification error
            }
        };

        const readSeenIds = (): number[] => {
            try {
                const raw = sessionStorage.getItem(storageKey);
                const parsed = raw ? JSON.parse(raw) : [];
                return Array.isArray(parsed) ? parsed.map(Number) : [];
            } catch {
                return [];
            }
        };

        const writeSeenIds = (ids: number[]) => {
            try {
                sessionStorage.setItem(storageKey, JSON.stringify(ids));
            } catch {
                // ignore
            }
        };

        const unlockAndReplay = () => {
            requestDesktopNotifPermission();
            if (!pendingSoundOnClick) return;
            pendingSoundOnClick = false;
            playDeliveryChime();
        };
        window.addEventListener('pointerdown', unlockAndReplay, { passive: true });
        window.addEventListener('focus', stopTitleFlash);

        const checkDeliveries = async () => {
            try {
                const { data } = await axios.get('/shop/api/deliveries-pulse');
                if (cancelled || !data?.ok) return;

                const ids: number[] = Array.isArray(data.delivery_ids)
                    ? data.delivery_ids.map(Number)
                    : [];
                const seen = readSeenIds();
                const unseen = ids.filter((id) => !seen.includes(id));
                const completedIds = hasPolledOnce
                    ? prevActiveIds.filter((id) => !ids.includes(id))
                    : [];

                if (unseen.length > 0 && data.latest_delivery) {
                    writeSeenIds(Array.from(new Set([...seen, ...ids])));
                    setDeliveryAlert({
                        ...data.latest_delivery,
                        count: Number(data.count || 1),
                    });
                    playDeliveryChime();
                    pendingSoundOnClick = true;
                    startTitleFlash(Number(data.count || 1));
                    fireDesktopNotification(data.latest_delivery);
                    // Refresh live dashboard & orders so "Incoming Wholesale Deliveries Today" updates immediately
                    loadOverview();
                    if (activeTab === 'orders') {
                        loadOrders(orderStatusFilter);
                    }
                } else if (completedIds.length > 0) {
                    // Sales Rep or Distributor confirmed delivery — auto-dismiss stale banner & sync stock
                    setDeliveryAlert((prev) =>
                        prev && (ids.length === 0 || completedIds.includes(prev.id)) ? null : prev,
                    );
                    if (ids.length === 0) {
                        stopTitleFlash();
                    }
                    showToast('success', 'Delivery confirmed! Your shelf stock has been updated.');
                    loadOverview();
                    loadStock();
                    if (activeTab === 'orders') {
                        loadOrders(orderStatusFilter);
                    }
                }

                prevActiveIds = ids;
                hasPolledOnce = true;
            } catch {
                // Silent retry on transient network error
            }
        };

        checkDeliveries();
        const timer = window.setInterval(checkDeliveries, 10000);

        return () => {
            cancelled = true;
            window.clearInterval(timer);
            stopTitleFlash();
            window.removeEventListener('pointerdown', unlockAndReplay);
            window.removeEventListener('focus', stopTitleFlash);
        };
    }, [playDeliveryChime, requestDesktopNotifPermission, loadOverview, loadStock, loadOrders, activeTab, orderStatusFilter]);

    useEffect(() => {
        if (activeTab === 'returns' && retDistributorId) {
            axios
                .get(`/shop/api/distributors/${retDistributorId}/catalog`)
                .then(({ data }) => {
                    if (data?.ok) {
                        setRetProducts(data.products || []);
                        if ((data.products || []).length > 0) {
                            setRetProductId(String(data.products[0].id));
                        } else {
                            setRetProductId('');
                        }
                    }
                })
                .catch(() => setRetProducts([]));
        }
    }, [activeTab, retDistributorId]);

    const openDistributorCatalog = (distributorId: number) => {
        setSelectedDistributorId(distributorId);
        setCatalogSearch('');
        setCatalogCategoryId('all');
        setCatalogBrandId('all');
        setActiveTab('catalog');
        setMobileMenuOpen(false);
    };

    const getProductDraft = (productId: number) =>
        productQtyDrafts[productId] ?? { units: 0, packs: 0 };

    const setProductDraft = (
        productId: number,
        field: 'units' | 'packs',
        rawValue: number
    ) => {
        const cleanVal = Math.max(0, Math.floor(Number.isFinite(rawValue) ? rawValue : 0));
        setProductQtyDrafts((prev) => {
            const current = prev[productId] ?? { units: 0, packs: 0 };
            return {
                ...prev,
                [productId]: {
                    ...current,
                    [field]: cleanVal,
                },
            };
        });
    };

    const addToCart = (product: CatalogProduct, addUnits: number, addPacks = 0) => {
        if (!catalogDistributor) return;
        const distId = catalogDistributor.distributor_id;
        const cleanUnits = Math.max(0, Math.floor(addUnits));
        const cleanPacks = hasProductPack(product) ? Math.max(0, Math.floor(addPacks)) : 0;
        const packSize = hasProductPack(product) ? product.items_per_pack : 1;
        const addTotalQty = cleanUnits + cleanPacks * packSize;

        if (addTotalQty <= 0) {
            showToast('error', 'Please enter units or packaging quantity to add.');
            return;
        }

        const isSwitchingDistributor =
            cartDistributorId !== null && cartDistributorId !== distId && cartItems.length > 0;
        const existingInCart = isSwitchingDistributor
            ? undefined
            : cartItems.find((i) => i.product.id === product.id);
        const alreadyQty = existingInCart ? existingInCart.quantity : 0;

        if (alreadyQty + addTotalQty > product.stock_quantity) {
            const remaining = Math.max(0, product.stock_quantity - alreadyQty);
            showToast(
                'error',
                `Only ${formatQty(remaining)} unit(s) of ${product.name} remaining in stock.`
            );
            return;
        }

        if (isSwitchingDistributor) {
            setCartItems([
                {
                    product,
                    units: cleanUnits,
                    packs: cleanPacks,
                    quantity: addTotalQty,
                },
            ]);
            setCartDistributorId(distId);
            setProductQtyDrafts((prev) => ({
                ...prev,
                [product.id]: { units: 0, packs: 0 },
            }));
            showToast(
                'success',
                `Started a new cart for ${catalogDistributor.business_name} with ${formatCartBreakdown(product, cleanUnits, cleanPacks)} (${formatQty(addTotalQty)} units).`
            );
            return;
        }

        setCartDistributorId(distId);
        setCartItems((prev) => {
            const existing = prev.find((i) => i.product.id === product.id);
            if (existing) {
                const nextUnits = existing.units + cleanUnits;
                const nextPacks = existing.packs + cleanPacks;
                const nextQty = nextUnits + nextPacks * packSize;
                return prev.map((i) =>
                    i.product.id === product.id
                        ? { ...i, units: nextUnits, packs: nextPacks, quantity: nextQty }
                        : i
                );
            }
            return [
                ...prev,
                {
                    product,
                    units: cleanUnits,
                    packs: cleanPacks,
                    quantity: addTotalQty,
                },
            ];
        });

        setProductQtyDrafts((prev) => ({
            ...prev,
            [product.id]: { units: 0, packs: 0 },
        }));

        showToast(
            'success',
            `Added ${formatCartBreakdown(product, cleanUnits, cleanPacks)} (${formatQty(addTotalQty)} units) of ${product.name} to cart.`
        );
    };

    const removeCartItem = (productId: number) => {
        setCartItems((prev) => prev.filter((i) => i.product.id !== productId));
    };

    const updateCartBreakdown = (
        productId: number,
        nextUnitsRaw: number,
        nextPacksRaw: number
    ) => {
        setCartItems((prev) => {
            const item = prev.find((i) => i.product.id === productId);
            if (!item) return prev;

            const hasPack = hasProductPack(item.product);
            const packSize = hasPack ? item.product.items_per_pack : 1;
            const maxStock = item.product.stock_quantity;

            let nextPacks = hasPack
                ? Math.max(0, Math.floor(Number.isFinite(nextPacksRaw) ? nextPacksRaw : 0))
                : 0;
            let nextUnits = Math.max(
                0,
                Math.floor(Number.isFinite(nextUnitsRaw) ? nextUnitsRaw : 0)
            );

            if (nextPacks * packSize > maxStock) {
                nextPacks = Math.floor(maxStock / packSize);
            }
            const remainingForUnits = Math.max(0, maxStock - nextPacks * packSize);
            if (nextUnits > remainingForUnits) {
                nextUnits = Math.floor(remainingForUnits);
            }

            const totalQty = nextUnits + nextPacks * packSize;
            if (totalQty <= 0) {
                return prev.filter((i) => i.product.id !== productId);
            }

            return prev.map((i) =>
                i.product.id === productId
                    ? { ...i, units: nextUnits, packs: nextPacks, quantity: totalQty }
                    : i
            );
        });
    };

    const handleReorder = async (order: ShopOrder) => {
        setSelectedDistributorId(order.distributor_id);
        setActiveTab('catalog');
        setCatalogLoading(true);
        try {
            const { data } = await axios.get(
                `/shop/api/distributors/${order.distributor_id}/catalog`
            );
            if (data?.ok) {
                setCatalogDistributor(data.distributor);
                setCatalogCategories(data.categories || []);
                setCatalogBrands(data.brands || []);
                const products: CatalogProduct[] = data.products || [];
                setCatalogProducts(products);

                const newCart: CartItem[] = [];
                for (const item of order.items) {
                    const match = products.find((p) => p.id === item.product_id);
                    if (match && match.stock_quantity > 0) {
                        const qty = Math.min(item.quantity, match.stock_quantity);
                        const hasPack = hasProductPack(match);
                        const packs = hasPack ? Math.floor(qty / match.items_per_pack) : 0;
                        const units = hasPack ? qty - packs * match.items_per_pack : qty;
                        newCart.push({
                            product: match,
                            units,
                            packs,
                            quantity: qty,
                        });
                    }
                }

                if (newCart.length === 0) {
                    showToast('error', 'None of the items from that order are currently in stock.');
                    return;
                }

                setCartDistributorId(order.distributor_id);
                setCartItems(newCart);
                setCheckoutPaymentMethod(order.payment_method);
                setCartOpen(true);
                showToast('success', `Loaded ${newCart.length} item(s) from ${order.order_number} into your cart.`);
            }
        } catch {
            showToast('error', 'Could not load distributor catalog for re-order.');
        } finally {
            setCatalogLoading(false);
        }
    };

    const cartDistributor = useMemo(
        () => distributors.find((d) => d.distributor_id === cartDistributorId) || catalogDistributor,
        [distributors, cartDistributorId, catalogDistributor]
    );

    const cartTotals = useMemo(() => {
        let subtotal = 0;
        let discount = 0;
        let totalUnits = 0;

        for (const item of cartItems) {
            const gross = item.product.wholesale_price * item.quantity;
            const disc = gross * (item.product.discount_percentage / 100);
            subtotal += gross;
            discount += disc;
            totalUnits += item.quantity;
        }

        return {
            subtotal: Math.round(subtotal * 100) / 100,
            discount: Math.round(discount * 100) / 100,
            total: Math.round((subtotal - discount) * 100) / 100,
            totalUnits,
        };
    }, [cartItems]);

    const creditLimitExceeded = useMemo(() => {
        if (checkoutPaymentMethod !== 'credit' || !cartDistributor) return false;
        return cartTotals.total > cartDistributor.available_credit;
    }, [checkoutPaymentMethod, cartDistributor, cartTotals.total]);

    const handlePlaceOrder = async () => {
        if (!cartDistributorId || cartItems.length === 0 || placingOrder) return;
        if (creditLimitExceeded) {
            showToast('error', 'Order exceeds your available credit limit with this distributor.');
            return;
        }

        setPlacingOrder(true);
        try {
            const { data } = await axios.post('/shop/api/orders', {
                distributor_id: cartDistributorId,
                payment_method: checkoutPaymentMethod,
                notes: checkoutNotes.trim() || null,
                items: cartItems.map((i) => ({
                    product_id: i.product.id,
                    quantity: i.quantity,
                })),
            });

            if (data?.ok) {
                setCartItems([]);
                setCheckoutNotes('');
                setCartOpen(false);
                showToast('success', data.message || 'Order submitted successfully!');
                await loadOverview();
                setActiveTab('orders');
                await loadOrders('all');
            }
        } catch (error) {
            if (axios.isAxiosError(error)) {
                showToast(
                    'error',
                    error.response?.data?.message || 'Could not submit order. Please try again.'
                );
            }
        } finally {
            setPlacingOrder(false);
        }
    };

    const handleCancelOrder = async (orderId: number, orderNumber: string) => {
        if (confirmingOrderId) return;
        const confirmed = window.confirm(`Cancel pending order ${orderNumber}?`);
        if (!confirmed) return;

        setConfirmingOrderId(orderId);
        try {
            const { data } = await axios.post(`/shop/api/orders/${orderId}/cancel`, {
                reason: 'Cancelled by Shop Owner',
            });
            if (data?.ok) {
                showToast('success', data.message || 'Order cancelled.');
                await Promise.all([loadOverview(), loadOrders(orderStatusFilter)]);
            }
        } catch (error) {
            if (axios.isAxiosError(error)) {
                showToast('error', error.response?.data?.message || 'Could not cancel order.');
            }
        } finally {
            setConfirmingOrderId(null);
        }
    };

    const handleConfirmReceived = async (orderId: number) => {
        if (confirmingOrderId) return;
        setConfirmingOrderId(orderId);
        try {
            const { data } = await axios.post(`/shop/api/orders/${orderId}/confirm-received`);
            if (data?.ok) {
                showToast('success', data.message || 'Order marked as received!');
                setDeliveryAlert((prev) => (prev && prev.id === orderId ? null : prev));
                await Promise.all([
                    loadOverview(),
                    loadStock(),
                    activeTab === 'orders' ? loadOrders(orderStatusFilter) : Promise.resolve(),
                ]);
            }
        } catch (error) {
            // Even if already confirmed by Sales Rep moments earlier, sync UI cleanly
            await Promise.all([
                loadOverview(),
                loadStock(),
                activeTab === 'orders' ? loadOrders(orderStatusFilter) : Promise.resolve(),
            ]);
            if (axios.isAxiosError(error)) {
                showToast('error', error.response?.data?.message || 'Could not confirm receipt.');
            }
        } finally {
            setConfirmingOrderId(null);
        }
    };

    const handleSubmitPayment = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!payDistributorId || !payAmount || submittingPayment) return;

        setSubmittingPayment(true);
        try {
            const formData = new FormData();
            formData.append('distributor_id', payDistributorId);
            if (payOrderId) formData.append('order_id', payOrderId);
            formData.append('amount', payAmount);
            formData.append('payment_method', payMethod);
            formData.append('payment_date', payDate);
            if (payReference.trim()) formData.append('payment_reference', payReference.trim());
            if (payNotes.trim()) formData.append('notes', payNotes.trim());
            if (paySlipFile) formData.append('bank_slip', paySlipFile);

            const { data } = await axios.post('/shop/api/payments', formData);
            if (data?.ok) {
                showToast('success', data.message);
                setPayAmount('');
                setPayOrderId('');
                setPayReference('');
                setPayNotes('');
                setPaySlipFile(null);
                await loadPayments();
                await loadOverview();
            }
        } catch (error) {
            if (axios.isAxiosError(error)) {
                showToast(
                    'error',
                    error.response?.data?.message || 'Failed to upload payment slip.'
                );
            }
        } finally {
            setSubmittingPayment(false);
        }
    };

    const handleSubmitReturn = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!retDistributorId || !retProductId || !retReason.trim() || submittingReturn) return;

        setSubmittingReturn(true);
        try {
            const { data } = await axios.post('/shop/api/returns', {
                distributor_id: Number(retDistributorId),
                product_id: Number(retProductId),
                quantity: Number(retQuantity || 1),
                condition: retCondition,
                reason: retReason.trim(),
            });
            if (data?.ok) {
                showToast('success', data.message);
                setRetQuantity('1');
                setRetReason('');
                await loadReturns();
            }
        } catch (error) {
            if (axios.isAxiosError(error)) {
                showToast('error', error.response?.data?.message || 'Could not submit return.');
            }
        } finally {
            setSubmittingReturn(false);
        }
    };

    const handleSaveProfile = async (e: React.FormEvent) => {
        e.preventDefault();
        if (savingProfile) return;

        setSavingProfile(true);
        try {
            const formData = new FormData();
            formData.append('shop_name', profShopName.trim());
            formData.append('owner_name', profOwnerName.trim());
            formData.append('contact_no', profContactNo.trim());
            formData.append('location', profLocation.trim());
            formData.append('email', profEmail.trim());
            if (profLogoFile) {
                formData.append('shop_logo', profLogoFile);
            }

            const { data } = await axios.post('/shop/api/profile', formData);
            if (data?.ok && data.profile) {
                setProfLogoFile(null);
                setProfLogoPreview(data.profile.shop_logo_url || null);
                setProfileUser((prev) => ({
                    ...prev,
                    name: data.profile.name,
                    email: data.profile.email,
                    shopName: data.profile.shop_name,
                    shopLogo: data.profile.shop_logo_url,
                    ownerName: data.profile.owner_name,
                    contactNo: data.profile.contact_no,
                    location: data.profile.location,
                }));
                showToast('success', data.message || 'Shop profile updated!');
            }
        } catch (error) {
            if (axios.isAxiosError(error)) {
                const errorsObj = error.response?.data?.errors as Record<string, string[]> | undefined;
                const firstFieldError = errorsObj ? Object.values(errorsObj)[0]?.[0] : undefined;
                const msg =
                    error.response?.data?.message ||
                    firstFieldError ||
                    'Could not update profile.';
                showToast('error', String(msg));
            }
        } finally {
            setSavingProfile(false);
        }
    };

    const handleChangePassword = async (e: React.FormEvent) => {
        e.preventDefault();
        if (savingPassword) return;
        if (newPassword !== confirmPassword) {
            showToast('error', 'New password and confirmation do not match.');
            return;
        }

        setSavingPassword(true);
        try {
            const { data } = await axios.post('/shop/api/profile/password', {
                current_password: currentPassword,
                password: newPassword,
                password_confirmation: confirmPassword,
            });
            if (data?.ok) {
                setCurrentPassword('');
                setNewPassword('');
                setConfirmPassword('');
                showToast('success', data.message || 'Password updated successfully!');
            }
        } catch (error) {
            if (axios.isAxiosError(error)) {
                const errorsObj = error.response?.data?.errors as Record<string, string[]> | undefined;
                const firstFieldError = errorsObj ? Object.values(errorsObj)[0]?.[0] : undefined;
                const msg =
                    error.response?.data?.message ||
                    firstFieldError ||
                    'Could not update password.';
                showToast('error', String(msg));
            }
        } finally {
            setSavingPassword(false);
        }
    };

    const filteredProducts = useMemo(() => {
        const q = catalogSearch.trim().toLowerCase();
        const cleanedQ = cleanBarcodeWithSettings(catalogSearch, deviceSettings);
        return catalogProducts.filter((p) => {
            if (catalogCategoryId !== 'all' && String(p.category_id) !== catalogCategoryId) {
                return false;
            }
            if (catalogBrandId !== 'all' && String(p.brand_id) !== catalogBrandId) {
                return false;
            }
            if (!q) return true;
            return (
                p.name.toLowerCase().includes(q) ||
                (p.product_code || '').toLowerCase().includes(q) ||
                (p.barcode || '').toLowerCase().includes(q) ||
                (cleanedQ.length >= 4 && matchesBarcode(p.barcode, cleanedQ)) ||
                (p.brand_name || '').toLowerCase().includes(q)
            );
        });
    }, [catalogProducts, catalogSearch, catalogCategoryId, catalogBrandId, deviceSettings]);

    const applyScannedCatalogBarcode = useCallback(
        (rawInput: string, notifyNotFound = false) => {
            const cleaned = cleanBarcodeWithSettings(rawInput, deviceSettings);
            if (!cleaned) return;

            const now = Date.now();
            const qLower = cleaned.toLowerCase();
            const dedupeMs = Math.max(0, Number(deviceSettings.scanner.dedupeWindowMs ?? 220));
            if (
                dedupeMs > 0 &&
                catalogLastScanRef.current.code === qLower &&
                now - catalogLastScanRef.current.at < dedupeMs
            ) {
                return;
            }

            const matched = catalogProducts.find(
                (p) =>
                    matchesBarcode(p.barcode, cleaned) ||
                    (p.product_code && p.product_code.trim().toLowerCase() === qLower)
            );

            setCatalogCategoryId('all');
            setCatalogBrandId('all');
            setCatalogSearch(cleaned);

            if (matched) {
                catalogLastScanRef.current = { code: qLower, at: now };
                if (deviceSettings.scanner.beepEnabled) {
                    playPosScanBeep(true, deviceSettings.scanner.beepVolume);
                }
                showToast('success', `Found "${matched.name}" in Wholesale Catalog.`);
            } else if (notifyNotFound) {
                if (deviceSettings.scanner.beepEnabled) {
                    playPosScanBeep(false, deviceSettings.scanner.beepVolume);
                }
                showToast('error', `No catalog product matched barcode "${cleaned}".`);
            }
        },
        [catalogProducts, deviceSettings, showToast]
    );

    const handleCatalogSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
        const isCtrlJ = e.ctrlKey && !e.altKey && !e.metaKey && e.key.toLowerCase() === 'j';
        const isEnter = e.key === 'Enter' || e.code === 'NumpadEnter' || isCtrlJ;
        const isTab = e.key === 'Tab';
        if (!isEnter && !isTab) return;

        const liveVal = e.currentTarget.value;
        const cleaned = cleanBarcodeWithSettings(liveVal, deviceSettings);
        if (!cleaned) return;
        e.preventDefault();
        if (catalogNoEnterTimerRef.current !== null) {
            window.clearTimeout(catalogNoEnterTimerRef.current);
            catalogNoEnterTimerRef.current = null;
        }
        applyScannedCatalogBarcode(liveVal, isEnter);
    };

    // No-Enter hardware barcode scanner support inside Wholesale Catalog search bar
    useEffect(() => {
        if (activeTab !== 'catalog' || !deviceSettings.scanner.enabled) return;
        const suffixMode = deviceSettings.scanner.suffixMode || 'auto';
        if (suffixMode === 'enter' || suffixMode === 'tab') return;

        const cleaned = cleanBarcodeWithSettings(catalogSearch, deviceSettings);
        const minLen = Math.max(4, deviceSettings.scanner.minBarcodeLength || 4);
        if (cleaned.length < minLen) return;

        const exact = catalogProducts.find((p) => matchesBarcode(p.barcode, cleaned));
        if (!exact) return;

        const settleMs = Math.max(140, Math.min(280, (deviceSettings.scanner.maxKeystrokeGapMs || 140) + 40));
        catalogNoEnterTimerRef.current = window.setTimeout(() => {
            catalogNoEnterTimerRef.current = null;
            if (catalogSearch !== cleaned) {
                setCatalogSearch(cleaned);
            }
            if (catalogCategoryId !== 'all') setCatalogCategoryId('all');
            if (catalogBrandId !== 'all') setCatalogBrandId('all');
        }, settleMs);

        return () => {
            if (catalogNoEnterTimerRef.current !== null) {
                window.clearTimeout(catalogNoEnterTimerRef.current);
                catalogNoEnterTimerRef.current = null;
            }
        };
    }, [activeTab, catalogSearch, catalogProducts, catalogCategoryId, catalogBrandId, deviceSettings]);

    // Global Hands-Free Capture-Phase Hardware Barcode Scanner listener while browsing Wholesale Catalog
    useHardwareBarcodeScanner({
        enabled: activeTab === 'catalog' && !cartOpen,
        settings: deviceSettings,
        onScan: (rawCode) => {
            applyScannedCatalogBarcode(rawCode, true);
        },
    });

    const approvedDistributors = useMemo(
        () => distributors.filter((d) => d.shop_status === 'approved'),
        [distributors]
    );

    const shopDisplayName = profileUser.shopName || profileUser.name;

    const navGroups: Array<{
        title: string;
        items: Array<{
            id: ShopTab;
            label: string;
            icon: React.ComponentType<{ className?: string }>;
            badge?: number;
        }>;
    }> = [
        {
            title: 'Overview',
            items: [{ id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard }],
        },
        {
            title: 'POS & Accounts',
            items: [
                { id: 'pos', label: 'POS Billing', icon: Receipt },
                { id: 'sales', label: 'POS Sales', icon: Banknote },
                { id: 'accounts', label: 'Accounts', icon: Wallet },
            ],
        },
        {
            title: 'Distributors',
            items: [
                {
                    id: 'distributors',
                    label: 'Distributors',
                    icon: Building2,
                    badge: distributors.length || undefined,
                },
                {
                    id: 'catalog',
                    label: 'Browse & Order',
                    icon: ShoppingBag,
                },
            ],
        },
        {
            title: 'Inventory',
            items: [
                {
                    id: 'stock',
                    label: 'My Stock',
                    icon: Boxes,
                    badge: summary?.low_stock_count || undefined,
                },
            ],
        },
        {
            title: 'Orders & Credit',
            items: [
                {
                    id: 'orders',
                    label: 'My Orders',
                    icon: ClipboardList,
                    badge: summary?.out_for_delivery_count || undefined,
                },
                {
                    id: 'payments',
                    label: 'Payments & Slips',
                    icon: CreditCard,
                },
                {
                    id: 'order_payments_summary',
                    label: 'Order Payments Summary',
                    icon: BarChart3,
                },
                {
                    id: 'returns',
                    label: 'Returns',
                    icon: RotateCcw,
                },
            ],
        },
        {
            title: 'Hardware & Devices',
            items: [{ id: 'devices', label: 'Device Management', icon: Cpu }],
        },
        {
            title: 'Account',
            items: [{ id: 'profile', label: 'My Profile', icon: User }],
        },
    ];

    const renderSidebarNav = () => (
        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
            {navGroups.map((group) => (
                <div key={group.title}>
                    <div className="px-3 mb-2 font-heading text-[11px] font-bold uppercase tracking-wider text-honey">
                        {group.title}
                    </div>
                    <div className="space-y-1">
                        {group.items.map((item) => {
                            const Icon = item.icon;
                            const isActive = activeTab === item.id;
                            return (
                                <button
                                    key={item.id}
                                    type="button"
                                    onClick={() => {
                                        setActiveTab(item.id);
                                        setMobileMenuOpen(false);
                                    }}
                                    className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left text-sm transition ${
                                        isActive
                                            ? 'bg-honey font-bold text-navy-dark shadow-md'
                                            : 'text-light-grey/90 hover:bg-navy-light hover:text-white'
                                    }`}
                                >
                                    <span className="flex items-center gap-2.5">
                                        <Icon
                                            className={`h-4 w-4 ${
                                                isActive ? 'text-navy-dark' : 'text-light-grey/75'
                                            }`}
                                        />
                                        <span>{item.label}</span>
                                    </span>
                                    {item.badge !== undefined && item.badge > 0 && (
                                        <span
                                            className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                                                isActive
                                                    ? 'bg-navy text-white'
                                                    : 'bg-honey/20 text-honey-light'
                                            }`}
                                        >
                                            {item.badge}
                                        </span>
                                    )}
                                </button>
                            );
                        })}
                    </div>
                </div>
            ))}
        </nav>
    );

    return (
        <div className="min-h-screen bg-[#F4F7F9] text-navy flex flex-col">
            {/* Top Bar */}
            <header className="sticky top-0 z-30 h-16 border-b border-[#DCE5EA] bg-white">
                <div className="relative flex h-full items-center justify-between px-4 lg:px-6">
                    {/* Left: Mobile menu + Bee2Bix logo */}
                    <div className="flex items-center gap-3">
                        <button
                            type="button"
                            onClick={() => setMobileMenuOpen(true)}
                            aria-label="Open menu"
                            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-navy/15 text-navy hover:bg-light-grey lg:hidden"
                        >
                            <Menu className="h-5 w-5" />
                        </button>
                        <img
                            src="/images/bee2bix-logo.png"
                            alt="Bee2Bix"
                            className="h-8 w-auto object-contain sm:h-9"
                        />
                    </div>

                    {/* Center: Clickable Shop Logo + Shop Name + Shop Owner Badge */}
                    <button
                        type="button"
                        onClick={() => setActiveTab('profile')}
                        title="Open Shop Owner Profile"
                        className="pointer-events-auto absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 hidden sm:inline-flex items-center gap-2.5 rounded-full border border-[#DCE5EA] bg-[#F4F7F9] py-1 pl-1.5 pr-3 transition hover:border-honey hover:bg-white"
                    >
                        {profileUser.shopLogo ? (
                            <img
                                src={profileUser.shopLogo}
                                alt={shopDisplayName}
                                className="h-7 w-7 rounded-full border border-[#DCE5EA] bg-white object-contain p-0.5"
                            />
                        ) : (
                            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-navy font-heading text-xs font-extrabold text-honey">
                                {shopDisplayName.slice(0, 2).toUpperCase()}
                            </span>
                        )}
                        <span className="max-w-[180px] truncate font-heading text-sm font-extrabold text-navy">
                            {shopDisplayName}
                        </span>
                        <span className="rounded-full bg-honey px-2.5 py-0.5 font-heading text-[10px] font-extrabold uppercase tracking-wider text-navy-dark">
                            Shop Owner
                        </span>
                    </button>

                    {/* Right: Delivery Sound Toggle + Cart Button + Sign Out */}
                    <div className="flex items-center gap-2.5">
                        <button
                            type="button"
                            onClick={toggleDeliverySound}
                            title={
                                deliverySoundMuted
                                    ? 'Incoming Delivery Sound Alert: OFF (Click to enable & test chime)'
                                    : 'Incoming Delivery Sound Alert: ON (Click to mute)'
                            }
                            className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-2.5 font-heading text-[11px] font-bold transition ${
                                deliverySoundMuted
                                    ? 'border-navy/15 bg-white text-navy/50 hover:bg-light-grey'
                                    : 'border-honey bg-honey/15 text-navy hover:bg-honey/30'
                            }`}
                        >
                            {deliverySoundMuted ? (
                                <VolumeX className="h-4 w-4 text-navy/45" />
                            ) : (
                                <Volume2 className="h-4 w-4 text-honey-dark" />
                            )}
                            <span className="hidden xl:inline">
                                {deliverySoundMuted ? 'Alert Off' : 'Alert On'}
                            </span>
                        </button>

                        <button
                            type="button"
                            onClick={() => setCartOpen(true)}
                            className="relative inline-flex items-center gap-2 rounded-xl bg-navy px-3.5 py-2 font-heading text-xs font-bold text-white shadow-sm transition hover:bg-navy-light"
                        >
                            <ShoppingCart className="h-4 w-4 text-honey" />
                            <span className="hidden sm:inline">Cart</span>
                            {cartItems.length > 0 && (
                                <span className="rounded-full bg-honey px-1.5 py-0.5 text-[10px] font-extrabold text-navy-dark">
                                    {cartItems.length}
                                </span>
                            )}
                        </button>

                        <form method="POST" action="/logout">
                            <input type="hidden" name="_token" value={csrfToken} />
                            <button
                                type="submit"
                                className="inline-flex items-center gap-1.5 rounded-xl border border-navy/15 bg-white px-3 py-2 font-heading text-xs font-bold text-navy transition hover:bg-light-grey"
                            >
                                <LogOut className="h-3.5 w-3.5 text-honey-dark" />
                                <span className="hidden md:inline">Sign Out</span>
                            </button>
                        </form>
                    </div>
                </div>
            </header>

            {/* Incoming Wholesale Delivery Live Sound Alert Card */}
            {deliveryAlert && (
                <div
                    className="fixed bottom-5 right-5 z-50 w-[calc(100vw-2rem)] max-w-sm overflow-hidden rounded-2xl border-2 border-honey bg-navy text-white shadow-2xl"
                    role="alert"
                >
                    <div className="flex items-center justify-between border-b border-honey/25 bg-navy-dark px-4 py-2.5">
                        <div className="flex items-center gap-2">
                            <span className="h-2.5 w-2.5 rounded-full bg-honey animate-pulse" />
                            <Truck className="h-4 w-4 text-honey" />
                            <span className="font-heading text-[11px] font-extrabold uppercase tracking-wider text-honey">
                                Incoming Wholesale Delivery Today
                            </span>
                        </div>
                        <button
                            type="button"
                            onClick={() => setDeliveryAlert(null)}
                            className="rounded-md p-0.5 text-light-grey/70 hover:bg-white/10 hover:text-white"
                            aria-label="Dismiss delivery alert"
                        >
                            <X className="h-4 w-4" />
                        </button>
                    </div>
                    <div className="p-4 space-y-2.5">
                        <div>
                            <div className="font-heading text-sm font-extrabold text-white">
                                {deliveryAlert.distributor_name} dispatched your order!
                            </div>
                            <div className="mt-0.5 text-xs text-light-grey/80">
                                {deliveryAlert.order_number} &bull; {formatLkr(deliveryAlert.total_amount)}
                                {deliveryAlert.sales_rep_name ? ` • Rep: ${deliveryAlert.sales_rep_name}` : ''}
                            </div>
                        </div>

                        {deliveryAlert.delivery_otp && (
                            <div className="flex items-center justify-between rounded-xl bg-white/10 px-3 py-2 text-xs">
                                <span className="text-light-grey/80">Delivery OTP</span>
                                <span className="font-heading text-sm font-extrabold tracking-widest text-honey">
                                    {deliveryAlert.delivery_otp}
                                </span>
                            </div>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                            <button
                                type="button"
                                onClick={() => {
                                    setOrderStatusFilter('out_for_delivery');
                                    setActiveTab('orders');
                                    setDeliveryAlert(null);
                                }}
                                className="inline-flex items-center gap-1.5 rounded-xl bg-honey px-3.5 py-2 font-heading text-xs font-extrabold text-navy-dark hover:bg-honey-light"
                            >
                                <span>View Delivery &amp; OTP</span>
                                <ArrowRight className="h-3.5 w-3.5" />
                            </button>
                            <div className="flex items-center gap-1.5">
                                {desktopNotifPermission === 'default' && (
                                    <button
                                        type="button"
                                        onClick={requestDesktopNotifPermission}
                                        className="rounded-xl border border-honey/40 bg-honey/15 px-2.5 py-2 text-[10.5px] font-bold text-honey hover:bg-honey/25"
                                    >
                                        Enable Popup
                                    </button>
                                )}
                                <button
                                    type="button"
                                    onClick={toggleDeliverySound}
                                    className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-white/10 px-2.5 py-2 text-[11px] font-semibold text-white hover:bg-white/15"
                                >
                                    {deliverySoundMuted ? (
                                        <>
                                            <VolumeX className="h-3.5 w-3.5 text-rose-300" />
                                            <span>Muted</span>
                                        </>
                                    ) : (
                                        <>
                                            <Volume2 className="h-3.5 w-3.5 text-honey" />
                                            <span>Sound ON</span>
                                        </>
                                    )}
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* Toast Notification */}
            {toast && (
                <div className="fixed bottom-4 right-4 z-50 max-w-sm">
                    <div
                        className={`flex items-start gap-2.5 rounded-2xl border px-4 py-3 text-xs font-medium shadow-lg ${
                            toast.type === 'success'
                                ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                                : 'border-rose-200 bg-rose-50 text-rose-900'
                        }`}
                    >
                        {toast.type === 'success' ? (
                            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                        ) : (
                            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                        )}
                        <span className="flex-1">{toast.text}</span>
                        <button
                            type="button"
                            onClick={() => setToast(null)}
                            className="text-current/60 hover:text-current"
                        >
                            <X className="h-3.5 w-3.5" />
                        </button>
                    </div>
                </div>
            )}

            <div className="flex flex-1 min-h-0">
                {/* Desktop Navy Left Sidebar */}
                <aside className="hidden lg:flex lg:w-60 lg:shrink-0 lg:flex-col bg-navy border-r border-white/10">
                    {renderSidebarNav()}
                    <button
                        type="button"
                        onClick={() => setActiveTab('profile')}
                        className="w-full border-t border-white/10 p-4 text-left text-[11px] text-light-grey/70 transition hover:bg-navy-light"
                    >
                        <div className="font-heading font-bold text-white truncate">
                            {profileUser.ownerName || profileUser.name}
                        </div>
                        <div className="truncate">{profileUser.email}</div>
                    </button>
                </aside>

                {/* Mobile Slide-Over Sidebar */}
                {mobileMenuOpen && (
                    <div className="fixed inset-0 z-40 flex lg:hidden">
                        <div
                            className="fixed inset-0 bg-navy-dark/60 backdrop-blur-xs"
                            onClick={() => setMobileMenuOpen(false)}
                        />
                        <aside className="relative z-50 flex w-64 max-w-[82vw] flex-col bg-navy shadow-2xl">
                            <div className="flex items-center justify-between border-b-2 border-honey bg-white px-4 py-3.5">
                                <img
                                    src="/images/bee2bix-logo.png"
                                    alt="Bee2Bix"
                                    className="h-8 w-auto"
                                />
                                <button
                                    type="button"
                                    onClick={() => setMobileMenuOpen(false)}
                                    className="rounded-lg p-1 text-navy hover:bg-light-grey"
                                >
                                    <X className="h-5 w-5" />
                                </button>
                            </div>
                            {renderSidebarNav()}
                        </aside>
                    </div>
                )}

                {/* Main Content Area */}
                <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
                    <div className="mx-auto max-w-7xl space-y-6">
                        {/* ==================== DASHBOARD TAB ==================== */}
                        {activeTab === 'dashboard' && (
                            <ShopDashboardTab
                                shopDisplayName={shopDisplayName}
                                loading={loadingOverview}
                                summary={summary}
                                deliveriesToday={deliveriesToday}
                                recentOrders={recentOrders}
                                pos7DayTrend={pos7DayTrend}
                                topSellingProducts={topSellingProducts}
                                recentPosSales={recentPosSales}
                                stockWatchlist={stockWatchlist}
                                confirmingOrderId={confirmingOrderId}
                                onNavigate={(tab) => setActiveTab(tab)}
                                onConfirmReceived={handleConfirmReceived}
                                onReorderOrder={handleReorder}
                                onReorderStockItem={(distributorId, searchTerm) => {
                                    setSelectedDistributorId(distributorId);
                                    setCatalogCategoryId('all');
                                    setCatalogBrandId('all');
                                    setCatalogSearch(searchTerm);
                                    setActiveTab('catalog');
                                }}
                            />
                        )}

                        {/* ==================== DISTRIBUTORS TAB ==================== */}
                        {activeTab === 'distributors' && (
                            <>
                                <div>
                                    <h1 className="font-heading text-2xl font-extrabold text-navy sm:text-3xl">
                                        My Distributors
                                    </h1>
                                    <p className="mt-0.5 text-sm text-navy/65">
                                        Wholesale distributors that have added your shop. Select any approved distributor to browse products and place orders.
                                    </p>
                                </div>

                                {distributors.length === 0 ? (
                                    <div className="rounded-2xl border border-navy/10 bg-white p-10 text-center">
                                        <Building2 className="mx-auto h-10 w-10 text-navy/30" />
                                        <h2 className="mt-3 font-heading text-lg font-bold text-navy">
                                            No Distributors Connected Yet
                                        </h2>
                                        <p className="mt-1 text-sm text-navy/65">
                                            Ask your wholesale distributor to add your shop email ({user.email}) in their Distributor Portal.
                                        </p>
                                    </div>
                                ) : (
                                    <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
                                        {distributors.map((dist) => {
                                            const usagePct =
                                                dist.credit_limit > 0
                                                    ? Math.min(
                                                          100,
                                                          Math.round(
                                                              (dist.credit_balance / dist.credit_limit) *
                                                                  100
                                                          )
                                                      )
                                                    : 0;
                                            return (
                                                <div
                                                    key={dist.shop_id}
                                                    className="flex flex-col justify-between overflow-hidden rounded-2xl border border-navy/10 bg-white shadow-xs transition hover:border-honey hover:shadow-md"
                                                >
                                                    <div>
                                                        <div className="h-1.5 w-full bg-gradient-to-r from-navy via-honey to-navy" />
                                                        <div className="p-5">
                                                            <div className="flex items-start justify-between gap-3">
                                                                <div className="flex items-center gap-3 min-w-0">
                                                                    {dist.business_logo ? (
                                                                        <img
                                                                            src={dist.business_logo}
                                                                            alt={dist.business_name}
                                                                            className="h-12 w-12 shrink-0 rounded-xl border border-light-grey bg-white object-contain p-1"
                                                                        />
                                                                    ) : (
                                                                        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-navy font-heading text-sm font-extrabold text-honey">
                                                                            {dist.business_name.slice(0, 2).toUpperCase()}
                                                                        </div>
                                                                    )}
                                                                    <div className="min-w-0">
                                                                        <h2 className="truncate font-heading text-base font-extrabold text-navy">
                                                                            {dist.business_name}
                                                                        </h2>
                                                                        <p className="truncate text-xs text-navy/60">
                                                                            {dist.industry}
                                                                        </p>
                                                                    </div>
                                                                </div>
                                                                <span
                                                                    className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-bold capitalize ${statusBadgeClass(
                                                                        dist.shop_status
                                                                    )}`}
                                                                >
                                                                    {dist.shop_status}
                                                                </span>
                                                            </div>

                                                            <div className="mt-4 space-y-1.5 text-xs text-navy/70">
                                                                <div className="flex items-center gap-1.5">
                                                                    <Phone className="h-3.5 w-3.5 text-honey-dark" />
                                                                    <span>{dist.business_contact} • {dist.business_email}</span>
                                                                </div>
                                                                <div className="flex items-start gap-1.5">
                                                                    <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-honey-dark" />
                                                                    <span className="line-clamp-2">{dist.location_address}</span>
                                                                </div>
                                                                <div className="flex items-center gap-1.5">
                                                                    <Package className="h-3.5 w-3.5 text-honey-dark" />
                                                                    <span>
                                                                        {dist.in_stock_count} of {dist.products_count} products in stock
                                                                    </span>
                                                                </div>
                                                            </div>

                                                            {/* Credit Limit Summary */}
                                                            <div className="mt-4 rounded-xl bg-[#F4F7F9] p-3.5">
                                                                <div className="flex items-center justify-between text-[11px] font-semibold text-navy/65">
                                                                    <span>Credit Limit</span>
                                                                    <span className="font-bold text-navy">
                                                                        {formatLkr(dist.credit_limit)}
                                                                    </span>
                                                                </div>
                                                                <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-navy/10">
                                                                    <div
                                                                        className={`h-full rounded-full ${
                                                                            usagePct > 85
                                                                                ? 'bg-rose-500'
                                                                                : 'bg-honey-dark'
                                                                        }`}
                                                                        style={{ width: `${usagePct}%` }}
                                                                    />
                                                                </div>
                                                                <div className="mt-2 flex items-center justify-between text-[11px]">
                                                                    <span className="text-amber-700 font-medium">
                                                                        Used: {formatLkr(dist.credit_balance)}
                                                                    </span>
                                                                    <span className="text-emerald-700 font-bold">
                                                                        Avail: {formatLkr(dist.available_credit)}
                                                                    </span>
                                                                </div>
                                                            </div>
                                                        </div>
                                                    </div>

                                                    <div className="border-t border-light-grey bg-[#FAFBFD] px-5 py-3.5">
                                                        {dist.shop_status === 'approved' ? (
                                                            <button
                                                                type="button"
                                                                onClick={() =>
                                                                    openDistributorCatalog(dist.distributor_id)
                                                                }
                                                                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-navy px-4 py-2.5 font-heading text-xs font-bold text-white transition hover:bg-navy-light"
                                                            >
                                                                <ShoppingBag className="h-4 w-4 text-honey" />
                                                                <span>Browse Catalog &amp; Order</span>
                                                                <ArrowRight className="h-3.5 w-3.5 text-honey" />
                                                            </button>
                                                        ) : (
                                                            <div className="text-center text-xs font-semibold text-amber-700">
                                                                Waiting for distributor approval to place orders
                                                            </div>
                                                        )}
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}
                            </>
                        )}

                        {/* ==================== CATALOG & ORDER TAB ==================== */}
                        {activeTab === 'catalog' && (
                            <>
                                <div className="flex flex-wrap items-center justify-between gap-3">
                                    <div>
                                        <h1 className="font-heading text-2xl font-extrabold text-navy sm:text-3xl">
                                            Wholesale Catalog
                                        </h1>
                                        <p className="mt-0.5 text-sm text-navy/65">
                                            Select a distributor, add products to your cart, and place COD or Credit orders.
                                        </p>
                                    </div>

                                    {approvedDistributors.length > 0 && (
                                        <div className="flex items-center gap-2">
                                            <label className="font-heading text-xs font-bold uppercase tracking-wide text-navy/65">
                                                Distributor:
                                            </label>
                                            <select
                                                value={selectedDistributorId ?? ''}
                                                onChange={(e) =>
                                                    setSelectedDistributorId(Number(e.target.value))
                                                }
                                                className="rounded-xl border border-navy/15 bg-white px-3.5 py-2 text-sm font-semibold text-navy outline-none focus:border-honey"
                                            >
                                                {approvedDistributors.map((d) => (
                                                    <option key={d.distributor_id} value={d.distributor_id}>
                                                        {d.business_name}
                                                    </option>
                                                ))}
                                            </select>
                                        </div>
                                    )}
                                </div>

                                {catalogDistributor && (
                                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-navy/10 bg-white px-5 py-3.5 shadow-xs">
                                        <div className="flex items-center gap-3">
                                            <Store className="h-5 w-5 text-honey-dark" />
                                            <div>
                                                <div className="font-heading text-sm font-extrabold text-navy">
                                                    {catalogDistributor.business_name}
                                                </div>
                                                <div className="text-xs text-navy/60">
                                                    Available Credit:{' '}
                                                    <strong className="text-emerald-700">
                                                        {formatLkr(catalogDistributor.available_credit)}
                                                    </strong>{' '}
                                                    of {formatLkr(catalogDistributor.credit_limit)}
                                                </div>
                                            </div>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => setCartOpen(true)}
                                            className="inline-flex items-center gap-2 rounded-xl bg-honey px-4 py-2 font-heading text-xs font-extrabold text-navy-dark shadow-xs hover:bg-honey-light"
                                        >
                                            <ShoppingCart className="h-4 w-4" />
                                            <span>
                                                View Cart ({cartItems.length}) • {formatLkr(cartTotals.total)}
                                            </span>
                                        </button>
                                    </div>
                                )}

                                {/* Search & Category / Brand Filter Bar */}
                                <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-navy/10 bg-white p-3.5 shadow-xs">
                                    <div className="relative flex-1 min-w-[200px]">
                                        <Barcode className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-honey-dark" />
                                        <input
                                            ref={catalogSearchRef}
                                            type="text"
                                            autoComplete="off"
                                            value={catalogSearch}
                                            onChange={(e) => setCatalogSearch(e.target.value)}
                                            onKeyDown={handleCatalogSearchKeyDown}
                                            placeholder="Scan product barcode (Auto-Enter or No-Enter), type code, brand, or name..."
                                            className="w-full rounded-xl border border-navy/15 bg-[#F8FAFC] py-2 pl-10 pr-9 text-sm text-navy outline-none focus:border-honey focus:bg-white"
                                        />
                                        {catalogSearch && (
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setCatalogSearch('');
                                                    catalogSearchRef.current?.focus();
                                                }}
                                                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1 text-navy/45 hover:bg-light-grey hover:text-navy"
                                            >
                                                <X className="h-3.5 w-3.5" />
                                            </button>
                                        )}
                                    </div>
                                    <select
                                        value={catalogCategoryId}
                                        onChange={(e) => setCatalogCategoryId(e.target.value)}
                                        className="rounded-xl border border-navy/15 bg-[#F8FAFC] px-3 py-2 text-xs font-semibold text-navy outline-none focus:border-honey"
                                    >
                                        <option value="all">All Categories</option>
                                        {catalogCategories.map((c) => (
                                            <option key={c.id} value={String(c.id)}>
                                                {c.name}
                                            </option>
                                        ))}
                                    </select>
                                    {catalogBrands.length > 0 && (
                                        <select
                                            value={catalogBrandId}
                                            onChange={(e) => setCatalogBrandId(e.target.value)}
                                            className="rounded-xl border border-navy/15 bg-[#F8FAFC] px-3 py-2 text-xs font-semibold text-navy outline-none focus:border-honey"
                                        >
                                            <option value="all">All Brands</option>
                                            {catalogBrands.map((b) => (
                                                <option key={b.id} value={String(b.id)}>
                                                    {b.name}
                                                </option>
                                            ))}
                                        </select>
                                    )}
                                </div>

                                {catalogLoading ? (
                                    <div className="flex justify-center py-16">
                                        <Loader2 className="h-6 w-6 animate-spin text-honey-dark" />
                                    </div>
                                ) : filteredProducts.length === 0 ? (
                                    <div className="rounded-2xl border border-navy/10 bg-white p-10 text-center text-sm text-navy/60">
                                        No products match your search in this distributor's catalog.
                                    </div>
                                ) : (
                                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                                        {filteredProducts.map((product) => {
                                            const inCart =
                                                cartDistributorId === catalogDistributor?.distributor_id
                                                    ? cartItems.find((i) => i.product.id === product.id)
                                                    : undefined;
                                            const outOfStock = product.stock_quantity <= 0;
                                            const hasPack = hasProductPack(product);
                                            const draft = getProductDraft(product.id);
                                            const draftTotalUnits =
                                                draft.units +
                                                (hasPack ? draft.packs * product.items_per_pack : 0);
                                            const remainingStock = Math.max(
                                                0,
                                                product.stock_quantity - (inCart?.quantity ?? 0)
                                            );
                                            const exceedsStock = draftTotalUnits > remainingStock;
                                            const draftPreviewCost =
                                                draftTotalUnits * product.net_wholesale_price;

                                            return (
                                                <div
                                                    key={product.id}
                                                    className="flex flex-col justify-between overflow-hidden rounded-2xl border border-navy/10 bg-white shadow-xs transition hover:border-honey"
                                                >
                                                    <div>
                                                        <div className="relative h-40 w-full bg-[#F4F7F9] flex items-center justify-center p-3">
                                                            {product.primary_image ? (
                                                                <img
                                                                    src={product.primary_image}
                                                                    alt={product.name}
                                                                    className="max-h-full max-w-full object-contain"
                                                                />
                                                            ) : (
                                                                <Package className="h-12 w-12 text-navy/20" />
                                                            )}
                                                            {product.discount_percentage > 0 && (
                                                                <span className="absolute left-2.5 top-2.5 rounded-full bg-honey px-2.5 py-0.5 font-heading text-[10px] font-extrabold text-navy-dark">
                                                                    -{formatQty(product.discount_percentage)}% OFF
                                                                </span>
                                                            )}
                                                            <span
                                                                className={`absolute right-2.5 top-2.5 rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                                                                    outOfStock
                                                                        ? 'border-rose-200 bg-rose-50 text-rose-700'
                                                                        : 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                                                }`}
                                                            >
                                                                {outOfStock
                                                                    ? 'Out of Stock'
                                                                    : `Stock: ${formatQty(product.stock_quantity)}`}
                                                            </span>
                                                        </div>

                                                        <div className="p-4">
                                                            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                                                                <span className="rounded bg-light-grey px-2 py-0.5 font-semibold text-navy/75">
                                                                    {product.category_name}
                                                                </span>
                                                                {product.brand_name && (
                                                                    <span className="rounded bg-sky-50 px-2 py-0.5 font-semibold text-sky-800">
                                                                        {product.brand_name}
                                                                    </span>
                                                                )}
                                                            </div>
                                                            <h3 className="mt-2 font-heading text-sm font-extrabold text-navy line-clamp-2">
                                                                {product.name}
                                                            </h3>
                                                            {product.size_with_dimension && (
                                                                <div className="mt-0.5 text-xs text-navy/60">
                                                                    Size: {product.size_with_dimension}
                                                                </div>
                                                            )}

                                                            <div className="mt-3">
                                                                <div className="font-heading text-base font-extrabold text-navy">
                                                                    {formatLkr(product.net_wholesale_price)}{' '}
                                                                    <span className="text-[11px] font-normal text-navy/60">
                                                                        / unit
                                                                    </span>
                                                                </div>
                                                                {hasPack && (
                                                                    <div className="text-[11px] font-semibold text-honey-dark">
                                                                        {formatLkr(
                                                                            product.pack_selling_price > 0
                                                                                ? product.pack_selling_price
                                                                                : product.net_wholesale_price *
                                                                                      product.items_per_pack
                                                                        )}{' '}
                                                                        / {product.packaging_label} (
                                                                        {formatQty(product.items_per_pack)} units)
                                                                    </div>
                                                                )}
                                                            </div>
                                                        </div>
                                                    </div>

                                                    <div className="border-t border-light-grey bg-[#FAFBFD] p-3 space-y-2.5">
                                                        {inCart && (
                                                            <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/80 px-2.5 py-1.5 text-[11px]">
                                                                <span className="truncate font-semibold text-emerald-800">
                                                                    In Cart:{' '}
                                                                    <strong>
                                                                        {formatCartBreakdown(
                                                                            product,
                                                                            inCart.units,
                                                                            inCart.packs
                                                                        )}
                                                                    </strong>{' '}
                                                                    ({formatQty(inCart.quantity)})
                                                                </span>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => setCartOpen(true)}
                                                                    className="shrink-0 font-heading font-bold text-navy underline hover:text-honey-dark"
                                                                >
                                                                    Edit
                                                                </button>
                                                            </div>
                                                        )}

                                                        <div
                                                            className={`grid gap-2 ${
                                                                hasPack ? 'grid-cols-2' : 'grid-cols-1'
                                                            }`}
                                                        >
                                                            {/* Single Units Selector */}
                                                            <div>
                                                                <label className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-navy/70">
                                                                    Units
                                                                </label>
                                                                <div className="flex items-center overflow-hidden rounded-xl border border-navy/15 bg-white">
                                                                    <button
                                                                        type="button"
                                                                        disabled={outOfStock || draft.units <= 0}
                                                                        onClick={() =>
                                                                            setProductDraft(
                                                                                product.id,
                                                                                'units',
                                                                                draft.units - 1
                                                                            )
                                                                        }
                                                                        className="flex h-8 w-7 shrink-0 items-center justify-center text-navy hover:bg-light-grey disabled:opacity-35"
                                                                        aria-label="Decrease units"
                                                                    >
                                                                        <Minus className="h-3 w-3" />
                                                                    </button>
                                                                    <input
                                                                        type="number"
                                                                        min={0}
                                                                        step={1}
                                                                        disabled={outOfStock}
                                                                        value={draft.units === 0 ? '' : draft.units}
                                                                        placeholder="0"
                                                                        onChange={(e) =>
                                                                            setProductDraft(
                                                                                product.id,
                                                                                'units',
                                                                                e.target.value === ''
                                                                                    ? 0
                                                                                    : Number(e.target.value)
                                                                            )
                                                                        }
                                                                        className="h-8 w-full min-w-0 bg-transparent text-center font-heading text-xs font-extrabold text-navy outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                                                                    />
                                                                    <button
                                                                        type="button"
                                                                        disabled={outOfStock || remainingStock <= 0}
                                                                        onClick={() =>
                                                                            setProductDraft(
                                                                                product.id,
                                                                                'units',
                                                                                draft.units + 1
                                                                            )
                                                                        }
                                                                        className="flex h-8 w-7 shrink-0 items-center justify-center text-navy hover:bg-honey/40 disabled:opacity-35"
                                                                        aria-label="Increase units"
                                                                    >
                                                                        <Plus className="h-3 w-3" />
                                                                    </button>
                                                                </div>
                                                            </div>

                                                            {/* Packaging Type Selector (Case / Box / Bundle / Card...) */}
                                                            {hasPack && (
                                                                <div>
                                                                    <label
                                                                        className="mb-1 block truncate text-[10px] font-bold uppercase tracking-wide text-honey-dark"
                                                                        title={`${product.packaging_label} (${formatQty(product.items_per_pack)} units each)`}
                                                                    >
                                                                        {pluralizeLabel(product.packaging_label, 2)} (×
                                                                        {formatQty(product.items_per_pack)})
                                                                    </label>
                                                                    <div className="flex items-center overflow-hidden rounded-xl border border-honey/70 bg-amber-50/40">
                                                                        <button
                                                                            type="button"
                                                                            disabled={outOfStock || draft.packs <= 0}
                                                                            onClick={() =>
                                                                                setProductDraft(
                                                                                    product.id,
                                                                                    'packs',
                                                                                    draft.packs - 1
                                                                                )
                                                                            }
                                                                            className="flex h-8 w-7 shrink-0 items-center justify-center text-navy hover:bg-honey/40 disabled:opacity-35"
                                                                            aria-label={`Decrease ${product.packaging_label}`}
                                                                        >
                                                                            <Minus className="h-3 w-3" />
                                                                        </button>
                                                                        <input
                                                                            type="number"
                                                                            min={0}
                                                                            step={1}
                                                                            disabled={outOfStock}
                                                                            value={draft.packs === 0 ? '' : draft.packs}
                                                                            placeholder="0"
                                                                            onChange={(e) =>
                                                                                setProductDraft(
                                                                                    product.id,
                                                                                    'packs',
                                                                                    e.target.value === ''
                                                                                        ? 0
                                                                                        : Number(e.target.value)
                                                                                )
                                                                            }
                                                                            className="h-8 w-full min-w-0 bg-transparent text-center font-heading text-xs font-extrabold text-navy outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                                                                        />
                                                                        <button
                                                                            type="button"
                                                                            disabled={
                                                                                outOfStock ||
                                                                                remainingStock < product.items_per_pack
                                                                            }
                                                                            onClick={() =>
                                                                                setProductDraft(
                                                                                    product.id,
                                                                                    'packs',
                                                                                    draft.packs + 1
                                                                                )
                                                                            }
                                                                            className="flex h-8 w-7 shrink-0 items-center justify-center text-navy hover:bg-honey/60 disabled:opacity-35"
                                                                            aria-label={`Increase ${product.packaging_label}`}
                                                                        >
                                                                            <Plus className="h-3 w-3" />
                                                                        </button>
                                                                    </div>
                                                                </div>
                                                            )}
                                                        </div>

                                                        {draftTotalUnits > 0 && (
                                                            <div
                                                                className={`flex items-center justify-between gap-1 rounded-lg px-2 py-1 text-[11px] ${
                                                                    exceedsStock
                                                                        ? 'bg-rose-50 text-rose-700 font-semibold'
                                                                        : 'bg-navy/5 text-navy/80'
                                                                }`}
                                                            >
                                                                {exceedsStock ? (
                                                                    <span>
                                                                        Max available: {formatQty(remainingStock)} units
                                                                    </span>
                                                                ) : (
                                                                    <>
                                                                        <span className="truncate font-medium">
                                                                            {formatCartBreakdown(
                                                                                product,
                                                                                draft.units,
                                                                                draft.packs
                                                                            )}{' '}
                                                                            = <strong>{formatQty(draftTotalUnits)}</strong>
                                                                        </span>
                                                                        <span className="shrink-0 font-heading font-bold text-navy">
                                                                            {formatLkr(draftPreviewCost)}
                                                                        </span>
                                                                    </>
                                                                )}
                                                            </div>
                                                        )}

                                                        <button
                                                            type="button"
                                                            disabled={
                                                                outOfStock ||
                                                                draftTotalUnits <= 0 ||
                                                                exceedsStock
                                                            }
                                                            onClick={() =>
                                                                addToCart(product, draft.units, draft.packs)
                                                            }
                                                            className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-navy px-3 py-2 font-heading text-xs font-bold text-white transition hover:bg-navy-light disabled:cursor-not-allowed disabled:opacity-45"
                                                        >
                                                            <ShoppingCart className="h-3.5 w-3.5 text-honey" />
                                                            <span>
                                                                {draftTotalUnits > 0
                                                                    ? `Add to Cart (${formatQty(draftTotalUnits)} units)`
                                                                    : 'Add to Cart'}
                                                            </span>
                                                        </button>
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}
                            </>
                        )}

                        {/* ==================== POS BILLING TAB ==================== */}
                        {activeTab === 'pos' && (
                            <ShopPosTab
                                loading={posLoading}
                                products={posProducts}
                                onRefreshProducts={loadPosProducts}
                                onSaleCompleted={async () => {
                                    await loadPosProducts();
                                    await loadOverview();
                                }}
                                onOpenDeviceManagement={() => setActiveTab('devices')}
                                showToast={showToast}
                            />
                        )}

                        {/* ==================== POS SALES TAB ==================== */}
                        {activeTab === 'sales' && (
                            <ShopSalesTab
                                loading={salesLoading}
                                summary={salesSummary}
                                sales={salesList}
                                onFetchSales={loadPosSales}
                                onSaleVoided={async () => {
                                    await loadPosSales();
                                    await loadOverview();
                                }}
                                showToast={showToast}
                            />
                        )}

                        {/* ==================== SHOP ACCOUNTS TAB ==================== */}
                        {activeTab === 'accounts' && (
                            <ShopAccountsTab
                                loading={accountsLoading}
                                data={accountsData}
                                period={accountsPeriod}
                                onChangePeriod={loadAccounts}
                                showToast={showToast}
                            />
                        )}

                        {/* ==================== MY STOCK TAB ==================== */}
                        {activeTab === 'stock' && (
                            <ShopStockTab
                                loading={stockLoading}
                                summary={stockSummary}
                                products={stockProducts}
                                onRefresh={async () => {
                                    await loadStock();
                                    await loadOverview();
                                }}
                                onReorderFromDistributor={(distributorId, searchTerm) => {
                                    setSelectedDistributorId(distributorId);
                                    setCatalogCategoryId('all');
                                    setCatalogBrandId('all');
                                    setCatalogSearch(searchTerm);
                                    setActiveTab('catalog');
                                }}
                                showToast={showToast}
                            />
                        )}

                        {/* ==================== MY ORDERS TAB ==================== */}
                        {activeTab === 'orders' && (
                            <>
                                <div className="flex flex-wrap items-center justify-between gap-3">
                                    <div>
                                        <h1 className="font-heading text-2xl font-extrabold text-navy sm:text-3xl">
                                            My Orders
                                        </h1>
                                        <p className="mt-0.5 text-sm text-navy/65">
                                            Track order status, confirm deliveries, print invoices, or re-order in one click.
                                        </p>
                                    </div>
                                    <div className="flex flex-wrap gap-1.5">
                                        {[
                                            ['all', 'All'],
                                            ['pending', 'Pending'],
                                            ['accepted', 'Accepted'],
                                            ['ready_for_delivery', 'Ready'],
                                            ['out_for_delivery', 'Out for Delivery'],
                                            ['delivered', 'Delivered'],
                                        ].map(([val, label]) => (
                                            <button
                                                key={val}
                                                type="button"
                                                onClick={() => setOrderStatusFilter(val)}
                                                className={`rounded-xl px-3 py-1.5 font-heading text-xs font-bold transition ${
                                                    orderStatusFilter === val
                                                        ? 'bg-navy text-white'
                                                        : 'border border-navy/10 bg-white text-navy hover:bg-light-grey'
                                                }`}
                                            >
                                                {label}
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                {ordersLoading ? (
                                    <div className="flex justify-center py-16">
                                        <Loader2 className="h-6 w-6 animate-spin text-honey-dark" />
                                    </div>
                                ) : ordersList.length === 0 ? (
                                    <div className="rounded-2xl border border-navy/10 bg-white p-10 text-center text-sm text-navy/60">
                                        No orders found for this filter.
                                    </div>
                                ) : (
                                    <div className="space-y-4">
                                        {ordersList.map((order) => {
                                            const stepIdx = getStepIndex(order.status);
                                            return (
                                                <div
                                                    key={order.id}
                                                    className="overflow-hidden rounded-2xl border border-navy/10 bg-white shadow-xs"
                                                >
                                                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-light-grey bg-[#FAFBFD] px-5 py-3.5">
                                                        <div>
                                                            <div className="flex flex-wrap items-center gap-2">
                                                                <span className="font-heading text-base font-extrabold text-navy">
                                                                    {order.order_number}
                                                                </span>
                                                                <span className="rounded-md bg-navy/10 px-2 py-0.5 text-xs font-bold text-navy">
                                                                    {order.distributor_name}
                                                                </span>
                                                                <span
                                                                    className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold capitalize ${statusBadgeClass(
                                                                        order.status
                                                                    )}`}
                                                                >
                                                                    {order.status.replace(/_/g, ' ')}
                                                                </span>
                                                            </div>
                                                            <div className="mt-0.5 text-xs text-navy/60">
                                                                Placed: {order.created_at_human} •{' '}
                                                                {order.payment_method === 'credit'
                                                                    ? 'Credit Account'
                                                                    : 'Cash on Delivery'}{' '}
                                                                ({order.payment_status})
                                                            </div>
                                                        </div>

                                                        <div className="flex flex-wrap items-center gap-2">
                                                            <span className="font-heading text-lg font-extrabold text-navy">
                                                                {formatLkr(order.total_amount)}
                                                            </span>
                                                            {order.invoice_url && (
                                                                <a
                                                                    href={order.invoice_url}
                                                                    target="_blank"
                                                                    rel="noreferrer"
                                                                    className="inline-flex items-center gap-1.5 rounded-xl border border-navy/15 bg-white px-3 py-1.5 font-heading text-xs font-bold text-navy hover:bg-light-grey"
                                                                >
                                                                    <Printer className="h-3.5 w-3.5" />
                                                                    <span>Invoice</span>
                                                                </a>
                                                            )}
                                                            <button
                                                                type="button"
                                                                onClick={() => handleReorder(order)}
                                                                className="inline-flex items-center gap-1.5 rounded-xl bg-honey/35 px-3 py-1.5 font-heading text-xs font-bold text-navy hover:bg-honey"
                                                            >
                                                                <RefreshCw className="h-3.5 w-3.5" />
                                                                <span>Re-order</span>
                                                            </button>
                                                            {order.status === 'pending' && (
                                                                <button
                                                                    type="button"
                                                                    disabled={confirmingOrderId === order.id}
                                                                    onClick={() =>
                                                                        handleCancelOrder(order.id, order.order_number)
                                                                    }
                                                                    className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 font-heading text-xs font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-60"
                                                                >
                                                                    <X className="h-3.5 w-3.5" />
                                                                    <span>Cancel</span>
                                                                </button>
                                                            )}
                                                            {order.status === 'out_for_delivery' && (
                                                                <button
                                                                    type="button"
                                                                    disabled={confirmingOrderId === order.id}
                                                                    onClick={() =>
                                                                        handleConfirmReceived(order.id)
                                                                    }
                                                                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-1.5 font-heading text-xs font-bold text-white hover:bg-emerald-500 disabled:opacity-60"
                                                                >
                                                                    <CheckCircle2 className="h-3.5 w-3.5" />
                                                                    <span>Mark as Received</span>
                                                                </button>
                                                            )}
                                                        </div>
                                                    </div>

                                                    {/* Progress Stepper */}
                                                    {order.status !== 'cancelled' && (
                                                        <div className="border-b border-light-grey px-5 py-3">
                                                            <div className="grid grid-cols-5 gap-2">
                                                                {ORDER_STEPS.map((step, idx) => {
                                                                    const done = idx <= stepIdx;
                                                                    return (
                                                                        <div
                                                                            key={step.key}
                                                                            className="flex flex-col items-center text-center"
                                                                        >
                                                                            <div
                                                                                className={`h-2 w-full rounded-full ${
                                                                                    done
                                                                                        ? 'bg-honey-dark'
                                                                                        : 'bg-light-grey'
                                                                                }`}
                                                                            />
                                                                            <span
                                                                                className={`mt-1 text-[10px] font-bold sm:text-[11px] ${
                                                                                    done
                                                                                        ? 'text-navy'
                                                                                        : 'text-navy/40'
                                                                                }`}
                                                                            >
                                                                                {step.label}
                                                                            </span>
                                                                        </div>
                                                                    );
                                                                })}
                                                            </div>
                                                            {order.status === 'out_for_delivery' &&
                                                                order.delivery_otp && (
                                                                    <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-honey bg-honey/15 px-3.5 py-2.5 text-xs">
                                                                        <div className="min-w-0 flex-1 space-y-1">
                                                                            <div className="font-semibold text-navy">
                                                                                Your order is on the delivery lorry! Share this OTP or let the sales rep scan the QR code, or click &ldquo;Mark as Received&rdquo;.
                                                                            </div>
                                                                            <div className="flex flex-wrap items-center gap-2">
                                                                                <span className="rounded-lg bg-navy px-2.5 py-1 font-heading font-extrabold tracking-widest text-honey">
                                                                                    OTP: {order.delivery_otp}
                                                                                </span>
                                                                                {order.sales_rep_name && (
                                                                                    <span className="text-[11px] font-medium text-navy/70">
                                                                                        Driver / Rep: <strong>{order.sales_rep_name}</strong>
                                                                                    </span>
                                                                                )}
                                                                            </div>
                                                                        </div>
                                                                        {order.delivery_qr_svg && (
                                                                            <div
                                                                                className="shrink-0 rounded-lg border border-navy/15 bg-white p-1.5 text-center shadow-xs"
                                                                                title={order.delivery_qr_payload || 'Delivery Verification QR'}
                                                                            >
                                                                                <div
                                                                                    className="h-[78px] w-[78px] [&>svg]:h-full [&>svg]:w-full"
                                                                                    dangerouslySetInnerHTML={{ __html: order.delivery_qr_svg }}
                                                                                />
                                                                                <div className="mt-0.5 text-[9px] font-extrabold uppercase tracking-wide text-navy/70">
                                                                                    Scan QR
                                                                                </div>
                                                                            </div>
                                                                        )}
                                                                    </div>
                                                                )}
                                                        </div>
                                                    )}

                                                    {/* Line Items */}
                                                    <div className="px-5 py-3 text-xs">
                                                        <div className="space-y-1.5">
                                                            {order.items.map((item) => (
                                                                <div
                                                                    key={item.id}
                                                                    className="flex items-center justify-between text-navy/85"
                                                                >
                                                                    <span>
                                                                        <strong>{item.product_name}</strong> &times;{' '}
                                                                        {formatQty(item.quantity)} @{' '}
                                                                        {formatLkr(item.unit_price)}
                                                                    </span>
                                                                    <span className="font-bold text-navy">
                                                                        {formatLkr(item.line_total)}
                                                                    </span>
                                                                </div>
                                                            ))}
                                                        </div>
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}
                            </>
                        )}

                        {/* ==================== ORDER PAYMENTS SUMMARY TAB ==================== */}
                        {activeTab === 'order_payments_summary' && (
                            <ShopOrderPaymentsSummaryTab
                                showToast={showToast}
                                onGoToUploadPayment={(distId) => {
                                    if (distId) {
                                        setPayDistributorId(String(distId));
                                    }
                                    setActiveTab('payments');
                                }}
                            />
                        )}

                        {/* ==================== PAYMENTS & BANK SLIPS TAB ==================== */}
                        {activeTab === 'payments' && (
                            <>
                                <div>
                                    <h1 className="font-heading text-2xl font-extrabold text-navy sm:text-3xl">
                                        Payments &amp; Bank Slips
                                    </h1>
                                    <p className="mt-0.5 text-sm text-navy/65">
                                        Upload bank deposit slips to settle your credit balance. Once approved by the distributor, your credit updates automatically.
                                    </p>
                                </div>

                                <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                                    {/* Upload Form */}
                                    <form
                                        onSubmit={handleSubmitPayment}
                                        className="lg:col-span-5 rounded-2xl border border-navy/10 bg-white p-5 shadow-xs space-y-4"
                                    >
                                        <h2 className="font-heading text-base font-extrabold text-navy flex items-center gap-2">
                                            <Banknote className="h-4 w-4 text-honey-dark" />
                                            <span>Submit Payment / Bank Slip</span>
                                        </h2>

                                        <div>
                                            <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-navy/75">
                                                Distributor *
                                            </label>
                                            <select
                                                required
                                                value={payDistributorId}
                                                onChange={(e) => setPayDistributorId(e.target.value)}
                                                className="w-full rounded-xl border border-navy/15 px-3.5 py-2.5 text-sm text-navy outline-none focus:border-honey"
                                            >
                                                <option value="">Select distributor</option>
                                                {distributors.map((d) => (
                                                    <option key={d.distributor_id} value={String(d.distributor_id)}>
                                                        {d.business_name} (Due: {formatLkr(d.credit_balance)})
                                                    </option>
                                                ))}
                                            </select>
                                        </div>

                                        <div className="grid grid-cols-2 gap-3">
                                            <div>
                                                <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-navy/75">
                                                    Amount (LKR) *
                                                </label>
                                                <input
                                                    type="number"
                                                    step="0.01"
                                                    min="1"
                                                    required
                                                    value={payAmount}
                                                    onChange={(e) => setPayAmount(e.target.value)}
                                                    placeholder="e.g., 15000"
                                                    className="w-full rounded-xl border border-navy/15 px-3.5 py-2.5 text-sm text-navy outline-none focus:border-honey"
                                                />
                                            </div>
                                            <div>
                                                <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-navy/75">
                                                    Method *
                                                </label>
                                                <select
                                                    value={payMethod}
                                                    onChange={(e) =>
                                                        setPayMethod(
                                                            e.target.value as
                                                                | 'bank_transfer'
                                                                | 'cash'
                                                                | 'cheque'
                                                        )
                                                    }
                                                    className="w-full rounded-xl border border-navy/15 px-3.5 py-2.5 text-sm text-navy outline-none focus:border-honey"
                                                >
                                                    <option value="bank_transfer">Bank Slip / Transfer</option>
                                                    <option value="cash">Cash</option>
                                                    <option value="cheque">Cheque</option>
                                                </select>
                                            </div>
                                        </div>

                                        <div className="grid grid-cols-2 gap-3">
                                            <div>
                                                <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-navy/75">
                                                    Payment Date *
                                                </label>
                                                <input
                                                    type="date"
                                                    required
                                                    value={payDate}
                                                    onChange={(e) => setPayDate(e.target.value)}
                                                    className="w-full rounded-xl border border-navy/15 px-3.5 py-2.5 text-sm text-navy outline-none focus:border-honey"
                                                />
                                            </div>
                                            <div>
                                                <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-navy/75">
                                                    Related Order
                                                </label>
                                                <select
                                                    value={payOrderId}
                                                    onChange={(e) => setPayOrderId(e.target.value)}
                                                    className="w-full rounded-xl border border-navy/15 px-3 py-2.5 text-xs text-navy outline-none focus:border-honey"
                                                >
                                                    <option value="">General Credit Payment</option>
                                                    {ordersList
                                                        .filter(
                                                            (o) =>
                                                                !payDistributorId ||
                                                                String(o.distributor_id) ===
                                                                    payDistributorId
                                                        )
                                                        .map((o) => (
                                                            <option key={o.id} value={String(o.id)}>
                                                                {o.order_number} ({formatLkr(o.total_amount)})
                                                            </option>
                                                        ))}
                                                </select>
                                            </div>
                                        </div>

                                        <div>
                                            <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-navy/75">
                                                Reference / Slip No
                                            </label>
                                            <input
                                                type="text"
                                                value={payReference}
                                                onChange={(e) => setPayReference(e.target.value)}
                                                placeholder="Optional bank deposit reference"
                                                className="w-full rounded-xl border border-navy/15 px-3.5 py-2.5 text-sm text-navy outline-none focus:border-honey"
                                            />
                                        </div>

                                        <div>
                                            <label className="mb-1 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-navy/75">
                                                <ImagePlus className="h-3.5 w-3.5 text-honey-dark" />
                                                <span>Bank Slip Photo (Max 2 MB)</span>
                                            </label>
                                            <input
                                                type="file"
                                                accept="image/png,image/jpeg,image/webp"
                                                onChange={(e) =>
                                                    setPaySlipFile(e.target.files?.[0] ?? null)
                                                }
                                                className="w-full rounded-xl border border-dashed border-navy/25 bg-[#F8FAFC] p-2.5 text-xs text-navy"
                                            />
                                        </div>

                                        <button
                                            type="submit"
                                            disabled={submittingPayment}
                                            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-navy px-5 py-3 font-heading text-xs font-bold text-white transition hover:bg-navy-light disabled:opacity-60"
                                        >
                                            {submittingPayment ? (
                                                <Loader2 className="h-4 w-4 animate-spin text-honey" />
                                            ) : (
                                                <CheckCircle2 className="h-4 w-4 text-honey" />
                                            )}
                                            <span>Submit Payment for Approval</span>
                                        </button>
                                    </form>

                                    {/* Payment History */}
                                    <div className="lg:col-span-7 rounded-2xl border border-navy/10 bg-white shadow-xs overflow-hidden">
                                        <div className="border-b border-light-grey px-5 py-4">
                                            <h2 className="font-heading text-base font-extrabold text-navy">
                                                Submitted Payment History
                                            </h2>
                                        </div>
                                        {paymentsLoading ? (
                                            <div className="flex justify-center py-12">
                                                <Loader2 className="h-6 w-6 animate-spin text-honey-dark" />
                                            </div>
                                        ) : paymentsList.length === 0 ? (
                                            <div className="p-8 text-center text-sm text-navy/60">
                                                No payments submitted yet.
                                            </div>
                                        ) : (
                                            <div className="divide-y divide-light-grey">
                                                {paymentsList.map((p) => (
                                                    <div
                                                        key={p.id}
                                                        className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-xs"
                                                    >
                                                        <div>
                                                            <div className="flex items-center gap-2">
                                                                <span className="font-heading text-sm font-bold text-navy">
                                                                    {p.payment_reference}
                                                                </span>
                                                                <span className="text-navy/60">
                                                                    {p.distributor_name}
                                                                </span>
                                                                <span
                                                                    className={`rounded-full border px-2 py-0.5 text-[10px] font-bold capitalize ${statusBadgeClass(
                                                                        p.status
                                                                    )}`}
                                                                >
                                                                    {p.status}
                                                                </span>
                                                            </div>
                                                            <div className="mt-0.5 text-navy/60">
                                                                {p.payment_date} •{' '}
                                                                {p.payment_method.replace('_', ' ')}
                                                                {p.order_number && ` • ${p.order_number}`}
                                                            </div>
                                                        </div>
                                                        <div className="flex items-center gap-3">
                                                            {p.bank_slip_url && (
                                                                <a
                                                                    href={p.bank_slip_url}
                                                                    target="_blank"
                                                                    rel="noreferrer"
                                                                    className="rounded-lg border border-navy/15 px-2.5 py-1 font-semibold text-navy hover:bg-light-grey"
                                                                >
                                                                    View Slip
                                                                </a>
                                                            )}
                                                            <span className="font-heading text-sm font-extrabold text-navy">
                                                                {formatLkr(p.amount)}
                                                            </span>
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                </div>
                            </>
                        )}

                        {/* ==================== RETURNS TAB ==================== */}
                        {activeTab === 'returns' && (
                            <>
                                <div>
                                    <h1 className="font-heading text-2xl font-extrabold text-navy sm:text-3xl">
                                        Product Returns
                                    </h1>
                                    <p className="mt-0.5 text-sm text-navy/65">
                                        Request returns for damaged, expired, or excess wholesale items directly to your distributor.
                                    </p>
                                </div>

                                <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                                    <form
                                        onSubmit={handleSubmitReturn}
                                        className="lg:col-span-5 rounded-2xl border border-navy/10 bg-white p-5 shadow-xs space-y-4"
                                    >
                                        <h2 className="font-heading text-base font-extrabold text-navy flex items-center gap-2">
                                            <RotateCcw className="h-4 w-4 text-honey-dark" />
                                            <span>New Return Request</span>
                                        </h2>

                                        <div>
                                            <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-navy/75">
                                                Distributor *
                                            </label>
                                            <select
                                                required
                                                value={retDistributorId}
                                                onChange={(e) => setRetDistributorId(e.target.value)}
                                                className="w-full rounded-xl border border-navy/15 px-3.5 py-2.5 text-sm text-navy outline-none focus:border-honey"
                                            >
                                                <option value="">Select distributor</option>
                                                {approvedDistributors.map((d) => (
                                                    <option key={d.distributor_id} value={String(d.distributor_id)}>
                                                        {d.business_name}
                                                    </option>
                                                ))}
                                            </select>
                                        </div>

                                        <div>
                                            <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-navy/75">
                                                Product *
                                            </label>
                                            <select
                                                required
                                                value={retProductId}
                                                onChange={(e) => setRetProductId(e.target.value)}
                                                className="w-full rounded-xl border border-navy/15 px-3.5 py-2.5 text-sm text-navy outline-none focus:border-honey"
                                            >
                                                <option value="">Select product</option>
                                                {retProducts.map((p) => (
                                                    <option key={p.id} value={String(p.id)}>
                                                        {p.name} ({formatLkr(p.net_wholesale_price)})
                                                    </option>
                                                ))}
                                            </select>
                                        </div>

                                        <div className="grid grid-cols-2 gap-3">
                                            <div>
                                                <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-navy/75">
                                                    Quantity *
                                                </label>
                                                <input
                                                    type="number"
                                                    min="1"
                                                    required
                                                    value={retQuantity}
                                                    onChange={(e) => setRetQuantity(e.target.value)}
                                                    className="w-full rounded-xl border border-navy/15 px-3.5 py-2.5 text-sm text-navy outline-none focus:border-honey"
                                                />
                                            </div>
                                            <div>
                                                <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-navy/75">
                                                    Condition *
                                                </label>
                                                <select
                                                    value={retCondition}
                                                    onChange={(e) =>
                                                        setRetCondition(
                                                            e.target.value as
                                                                | 'resellable'
                                                                | 'damaged'
                                                                | 'expired'
                                                        )
                                                    }
                                                    className="w-full rounded-xl border border-navy/15 px-3.5 py-2.5 text-sm text-navy outline-none focus:border-honey"
                                                >
                                                    <option value="damaged">Damaged</option>
                                                    <option value="expired">Expired</option>
                                                    <option value="resellable">Resellable (Unopened)</option>
                                                </select>
                                            </div>
                                        </div>

                                        <div>
                                            <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-navy/75">
                                                Reason *
                                            </label>
                                            <input
                                                type="text"
                                                required
                                                value={retReason}
                                                onChange={(e) => setRetReason(e.target.value)}
                                                placeholder="e.g., Crushed packaging during delivery"
                                                className="w-full rounded-xl border border-navy/15 px-3.5 py-2.5 text-sm text-navy outline-none focus:border-honey"
                                            />
                                        </div>

                                        <button
                                            type="submit"
                                            disabled={submittingReturn}
                                            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-navy px-5 py-3 font-heading text-xs font-bold text-white transition hover:bg-navy-light disabled:opacity-60"
                                        >
                                            {submittingReturn ? (
                                                <Loader2 className="h-4 w-4 animate-spin text-honey" />
                                            ) : (
                                                <RotateCcw className="h-4 w-4 text-honey" />
                                            )}
                                            <span>Submit Return Request</span>
                                        </button>
                                    </form>

                                    <div className="lg:col-span-7 rounded-2xl border border-navy/10 bg-white shadow-xs overflow-hidden">
                                        <div className="border-b border-light-grey px-5 py-4">
                                            <h2 className="font-heading text-base font-extrabold text-navy">
                                                My Return Requests
                                            </h2>
                                        </div>
                                        {returnsLoading ? (
                                            <div className="flex justify-center py-12">
                                                <Loader2 className="h-6 w-6 animate-spin text-honey-dark" />
                                            </div>
                                        ) : returnsList.length === 0 ? (
                                            <div className="p-8 text-center text-sm text-navy/60">
                                                No return requests submitted yet.
                                            </div>
                                        ) : (
                                            <div className="divide-y divide-light-grey">
                                                {returnsList.map((r) => (
                                                    <div
                                                        key={r.id}
                                                        className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-xs"
                                                    >
                                                        <div>
                                                            <div className="flex items-center gap-2">
                                                                <span className="font-heading text-sm font-bold text-navy">
                                                                    {r.return_no}
                                                                </span>
                                                                <span className="font-semibold text-navy/80">
                                                                    {r.product_name} &times; {formatQty(r.quantity)}
                                                                </span>
                                                                <span
                                                                    className={`rounded-full border px-2 py-0.5 text-[10px] font-bold capitalize ${statusBadgeClass(
                                                                        r.status
                                                                    )}`}
                                                                >
                                                                    {r.status}
                                                                </span>
                                                            </div>
                                                            <div className="mt-0.5 text-navy/60">
                                                                {r.distributor_name} • {r.condition} • {r.reason}
                                                            </div>
                                                        </div>
                                                        <span className="font-heading text-sm font-extrabold text-navy">
                                                            {formatLkr(r.total_amount)}
                                                        </span>
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                </div>
                            </>
                        )}

                        {/* ==================== MY PROFILE TAB ==================== */}
                        {activeTab === 'profile' && (
                            <>
                                {/* Bee2Bix Shop Owner Profile Banner */}
                                <div className="overflow-hidden rounded-2xl border border-navy/10 bg-gradient-to-br from-navy to-navy-light text-white shadow-dashboard">
                                    <div className="h-1.5 w-full bg-gradient-to-r from-honey via-honey-light to-honey-dark" />
                                    <div className="flex flex-wrap items-center justify-between gap-4 p-6">
                                        <div className="flex items-center gap-4 min-w-0">
                                            {profLogoPreview ? (
                                                <img
                                                    src={profLogoPreview}
                                                    alt={shopDisplayName}
                                                    className="h-16 w-16 shrink-0 rounded-2xl border-2 border-honey bg-white object-contain p-1"
                                                />
                                            ) : (
                                                <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border-2 border-honey bg-navy-dark font-heading text-xl font-extrabold text-honey">
                                                    {shopDisplayName.slice(0, 2).toUpperCase()}
                                                </div>
                                            )}
                                            <div className="min-w-0">
                                                <div className="flex flex-wrap items-center gap-2">
                                                    <h1 className="truncate font-heading text-xl font-extrabold sm:text-2xl">
                                                        {shopDisplayName}
                                                    </h1>
                                                    <span className="rounded-full bg-honey px-2.5 py-0.5 font-heading text-[10px] font-extrabold uppercase tracking-wider text-navy-dark">
                                                        Shop Owner
                                                    </span>
                                                </div>
                                                <p className="mt-1 text-xs text-light-grey/85">
                                                    Owner: <strong>{profileUser.ownerName || profileUser.name}</strong> • {profileUser.email}
                                                </p>
                                                {profileUser.location && (
                                                    <p className="mt-0.5 text-xs text-honey-light/90">
                                                        {profileUser.location}
                                                    </p>
                                                )}
                                            </div>
                                        </div>

                                        <div className="flex flex-wrap gap-3">
                                            <div className="rounded-xl bg-white/10 px-4 py-2.5 text-center min-w-[110px]">
                                                <div className="text-[10px] uppercase tracking-wider text-light-grey/75">
                                                    Distributors
                                                </div>
                                                <div className="font-heading text-xl font-extrabold text-honey">
                                                    {distributors.length}
                                                </div>
                                            </div>
                                            <div className="rounded-xl bg-white/10 px-4 py-2.5 text-center min-w-[130px]">
                                                <div className="text-[10px] uppercase tracking-wider text-light-grey/75">
                                                    Avail. Credit
                                                </div>
                                                <div className="font-heading text-base font-extrabold text-white mt-0.5">
                                                    {formatLkr(summary?.total_available_credit ?? 0)}
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                </div>

                                <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                                    {/* Edit Shop & Owner Details */}
                                    <form
                                        onSubmit={handleSaveProfile}
                                        className="lg:col-span-7 rounded-2xl border border-navy/10 bg-white p-6 shadow-xs space-y-4"
                                    >
                                        <div className="border-b border-light-grey pb-3">
                                            <h2 className="font-heading text-base font-extrabold text-navy flex items-center gap-2">
                                                <Store className="h-4 w-4 text-honey-dark" />
                                                <span>Shop &amp; Owner Details</span>
                                            </h2>
                                            <p className="mt-0.5 text-xs text-navy/60">
                                                Changes sync automatically across all connected distributors.
                                            </p>
                                        </div>

                                        <div>
                                            <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-navy/75">
                                                <ImagePlus className="h-3.5 w-3.5 text-honey-dark" />
                                                <span>Shop Logo (Under 1 MB)</span>
                                            </label>
                                            <input
                                                type="file"
                                                accept="image/png,image/jpeg,image/webp,image/svg+xml"
                                                onChange={(e) => {
                                                    const file = e.target.files?.[0] ?? null;
                                                    setProfLogoFile(file);
                                                    if (file) {
                                                        setProfLogoPreview(URL.createObjectURL(file));
                                                    }
                                                }}
                                                className="w-full rounded-xl border border-dashed border-navy/25 bg-[#F8FAFC] p-2.5 text-xs text-navy"
                                            />
                                        </div>

                                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                            <div>
                                                <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-navy/75">
                                                    Shop Name *
                                                </label>
                                                <input
                                                    type="text"
                                                    required
                                                    value={profShopName}
                                                    onChange={(e) => setProfShopName(e.target.value)}
                                                    className="w-full rounded-xl border border-navy/15 px-3.5 py-2.5 text-sm text-navy outline-none focus:border-honey"
                                                />
                                            </div>

                                            <div>
                                                <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-navy/75">
                                                    Owner Name *
                                                </label>
                                                <input
                                                    type="text"
                                                    required
                                                    value={profOwnerName}
                                                    onChange={(e) => setProfOwnerName(e.target.value)}
                                                    className="w-full rounded-xl border border-navy/15 px-3.5 py-2.5 text-sm text-navy outline-none focus:border-honey"
                                                />
                                            </div>

                                            <div>
                                                <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-navy/75">
                                                    Contact No *
                                                </label>
                                                <input
                                                    type="tel"
                                                    required
                                                    value={profContactNo}
                                                    onChange={(e) => setProfContactNo(e.target.value)}
                                                    className="w-full rounded-xl border border-navy/15 px-3.5 py-2.5 text-sm text-navy outline-none focus:border-honey"
                                                />
                                            </div>

                                            <div>
                                                <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-navy/75">
                                                    Login Email *
                                                </label>
                                                <input
                                                    type="email"
                                                    required
                                                    value={profEmail}
                                                    onChange={(e) => setProfEmail(e.target.value)}
                                                    className="w-full rounded-xl border border-navy/15 px-3.5 py-2.5 text-sm text-navy outline-none focus:border-honey"
                                                />
                                            </div>
                                        </div>

                                        <div>
                                            <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-navy/75">
                                                Shop Location Address *
                                            </label>
                                            <textarea
                                                rows={2}
                                                required
                                                value={profLocation}
                                                onChange={(e) => setProfLocation(e.target.value)}
                                                className="w-full rounded-xl border border-navy/15 px-3.5 py-2.5 text-sm text-navy outline-none focus:border-honey"
                                            />
                                        </div>

                                        <button
                                            type="submit"
                                            disabled={savingProfile}
                                            className="inline-flex items-center justify-center gap-2 rounded-xl bg-navy px-5 py-2.5 font-heading text-xs font-bold text-white shadow-xs transition hover:bg-navy-light disabled:opacity-60"
                                        >
                                            {savingProfile ? (
                                                <Loader2 className="h-4 w-4 animate-spin text-honey" />
                                            ) : (
                                                <Save className="h-4 w-4 text-honey" />
                                            )}
                                            <span>Save Profile Changes</span>
                                        </button>
                                    </form>

                                    {/* Change Password */}
                                    <form
                                        onSubmit={handleChangePassword}
                                        className="lg:col-span-5 rounded-2xl border border-navy/10 bg-white p-6 shadow-xs space-y-4"
                                    >
                                        <div className="border-b border-light-grey pb-3">
                                            <h2 className="font-heading text-base font-extrabold text-navy flex items-center gap-2">
                                                <Lock className="h-4 w-4 text-honey-dark" />
                                                <span>Security &amp; Password</span>
                                            </h2>
                                            <p className="mt-0.5 text-xs text-navy/60">
                                                Keep your Shop Owner login credentials secure.
                                            </p>
                                        </div>

                                        <div>
                                            <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-navy/75">
                                                Current Password *
                                            </label>
                                            <input
                                                type="password"
                                                required
                                                value={currentPassword}
                                                onChange={(e) => setCurrentPassword(e.target.value)}
                                                className="w-full rounded-xl border border-navy/15 px-3.5 py-2.5 text-sm text-navy outline-none focus:border-honey"
                                            />
                                        </div>

                                        <div>
                                            <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-navy/75">
                                                New Password *
                                            </label>
                                            <div className="relative">
                                                <input
                                                    type={showNewPass ? 'text' : 'password'}
                                                    required
                                                    minLength={8}
                                                    value={newPassword}
                                                    onChange={(e) => setNewPassword(e.target.value)}
                                                    placeholder="Min. 8 characters"
                                                    className="w-full rounded-xl border border-navy/15 px-3.5 py-2.5 pr-10 text-sm text-navy outline-none focus:border-honey"
                                                />
                                                <button
                                                    type="button"
                                                    onClick={() => setShowNewPass((p) => !p)}
                                                    className="absolute right-3 top-1/2 -translate-y-1/2 text-navy/50 hover:text-navy"
                                                >
                                                    {showNewPass ? (
                                                        <EyeOff className="h-4 w-4" />
                                                    ) : (
                                                        <Eye className="h-4 w-4" />
                                                    )}
                                                </button>
                                            </div>
                                        </div>

                                        <div>
                                            <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-navy/75">
                                                Confirm New Password *
                                            </label>
                                            <input
                                                type={showNewPass ? 'text' : 'password'}
                                                required
                                                minLength={8}
                                                value={confirmPassword}
                                                onChange={(e) => setConfirmPassword(e.target.value)}
                                                className="w-full rounded-xl border border-navy/15 px-3.5 py-2.5 text-sm text-navy outline-none focus:border-honey"
                                            />
                                        </div>

                                        <button
                                            type="submit"
                                            disabled={savingPassword}
                                            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-honey px-5 py-2.5 font-heading text-xs font-extrabold text-navy-dark shadow-xs transition hover:bg-honey-light disabled:opacity-60"
                                        >
                                            {savingPassword ? (
                                                <Loader2 className="h-4 w-4 animate-spin" />
                                            ) : (
                                                <Lock className="h-4 w-4" />
                                            )}
                                            <span>Update Password</span>
                                        </button>
                                    </form>
                                </div>
                            </>
                        )}

                        {/* ==================== DEVICE MANAGEMENT TAB ==================== */}
                        {activeTab === 'devices' && (
                            <ShopDeviceManagementTab
                                shopName={shopDisplayName}
                                products={posProducts}
                                showToast={showToast}
                                onGoToPos={() => setActiveTab('pos')}
                            />
                        )}
                    </div>
                </main>
            </div>

            {/* ==================== SLIDE-OVER SHOPPING CART DRAWER ==================== */}
            {cartOpen && (
                <div className="fixed inset-0 z-50 flex justify-end">
                    <div
                        className="fixed inset-0 bg-navy-dark/55 backdrop-blur-xs"
                        onClick={() => setCartOpen(false)}
                    />
                    <div className="relative z-50 flex h-full w-full max-w-md flex-col bg-white shadow-2xl">
                        <div className="flex items-center justify-between border-b border-light-grey bg-navy px-5 py-4 text-white">
                            <div>
                                <h2 className="font-heading text-base font-extrabold flex items-center gap-2">
                                    <ShoppingCart className="h-4 w-4 text-honey" />
                                    <span>Order Cart</span>
                                </h2>
                                {cartDistributor && (
                                    <p className="text-xs text-light-grey/80">
                                        {cartDistributor.business_name}
                                    </p>
                                )}
                            </div>
                            <button
                                type="button"
                                onClick={() => setCartOpen(false)}
                                className="rounded-lg p-1 text-white/80 hover:bg-white/10"
                            >
                                <X className="h-5 w-5" />
                            </button>
                        </div>

                        <div className="flex-1 overflow-y-auto p-5 space-y-3">
                            {cartItems.length === 0 ? (
                                <div className="py-16 text-center text-sm text-navy/55">
                                    Your cart is empty. Add products from a distributor's catalog.
                                </div>
                            ) : (
                                cartItems.map((item) => {
                                    const lineTotal =
                                        item.product.net_wholesale_price * item.quantity;
                                    const hasPack = hasProductPack(item.product);
                                    return (
                                        <div
                                            key={item.product.id}
                                            className="rounded-2xl border border-navy/10 bg-[#FAFBFD] p-3.5 space-y-2.5"
                                        >
                                            <div className="flex items-start justify-between gap-2">
                                                <div>
                                                    <div className="font-heading text-sm font-bold text-navy">
                                                        {item.product.name}
                                                    </div>
                                                    <div className="text-xs text-navy/60">
                                                        {formatLkr(item.product.net_wholesale_price)} / unit
                                                        {hasPack && (
                                                            <span className="ml-1.5 text-honey-dark font-medium">
                                                                • {formatQty(item.product.items_per_pack)} units/{item.product.packaging_label}
                                                            </span>
                                                        )}
                                                    </div>
                                                </div>
                                                <button
                                                    type="button"
                                                    onClick={() => removeCartItem(item.product.id)}
                                                    className="text-rose-500 hover:text-rose-700"
                                                    aria-label="Remove item"
                                                >
                                                    <Trash2 className="h-4 w-4" />
                                                </button>
                                            </div>

                                            <div
                                                className={`grid gap-2 ${
                                                    hasPack ? 'grid-cols-2' : 'grid-cols-1'
                                                }`}
                                            >
                                                {/* Units in Cart */}
                                                <div>
                                                    <label className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-navy/65">
                                                        Units
                                                    </label>
                                                    <div className="flex items-center overflow-hidden rounded-lg border border-navy/15 bg-white">
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                updateCartBreakdown(
                                                                    item.product.id,
                                                                    item.units - 1,
                                                                    item.packs
                                                                )
                                                            }
                                                            className="flex h-7 w-7 shrink-0 items-center justify-center text-navy hover:bg-honey/40"
                                                        >
                                                            <Minus className="h-3 w-3" />
                                                        </button>
                                                        <input
                                                            type="number"
                                                            min={0}
                                                            step={1}
                                                            value={item.units}
                                                            onChange={(e) =>
                                                                updateCartBreakdown(
                                                                    item.product.id,
                                                                    Number(e.target.value),
                                                                    item.packs
                                                                )
                                                            }
                                                            className="h-7 w-full min-w-0 text-center font-heading text-xs font-bold text-navy outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                                                        />
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                updateCartBreakdown(
                                                                    item.product.id,
                                                                    item.units + 1,
                                                                    item.packs
                                                                )
                                                            }
                                                            className="flex h-7 w-7 shrink-0 items-center justify-center text-navy hover:bg-honey/40"
                                                        >
                                                            <Plus className="h-3 w-3" />
                                                        </button>
                                                    </div>
                                                </div>

                                                {/* Packaging Type in Cart */}
                                                {hasPack && (
                                                    <div>
                                                        <label className="mb-1 block truncate text-[10px] font-bold uppercase tracking-wide text-honey-dark">
                                                            {pluralizeLabel(item.product.packaging_label, 2)} (×
                                                            {formatQty(item.product.items_per_pack)})
                                                        </label>
                                                        <div className="flex items-center overflow-hidden rounded-lg border border-honey/70 bg-amber-50/40">
                                                            <button
                                                                type="button"
                                                                onClick={() =>
                                                                    updateCartBreakdown(
                                                                        item.product.id,
                                                                        item.units,
                                                                        item.packs - 1
                                                                    )
                                                                }
                                                                className="flex h-7 w-7 shrink-0 items-center justify-center text-navy hover:bg-honey/40"
                                                            >
                                                                <Minus className="h-3 w-3" />
                                                            </button>
                                                            <input
                                                                type="number"
                                                                min={0}
                                                                step={1}
                                                                value={item.packs}
                                                                onChange={(e) =>
                                                                    updateCartBreakdown(
                                                                        item.product.id,
                                                                        item.units,
                                                                        Number(e.target.value)
                                                                    )
                                                                }
                                                                className="h-7 w-full min-w-0 bg-transparent text-center font-heading text-xs font-bold text-navy outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                                                            />
                                                            <button
                                                                type="button"
                                                                onClick={() =>
                                                                    updateCartBreakdown(
                                                                        item.product.id,
                                                                        item.units,
                                                                        item.packs + 1
                                                                    )
                                                                }
                                                                className="flex h-7 w-7 shrink-0 items-center justify-center text-navy hover:bg-honey/60"
                                                            >
                                                                <Plus className="h-3 w-3" />
                                                            </button>
                                                        </div>
                                                    </div>
                                                )}
                                            </div>

                                            <div className="flex items-center justify-between border-t border-navy/10 pt-2">
                                                <span className="text-[11px] font-semibold text-navy/70">
                                                    {formatCartBreakdown(
                                                        item.product,
                                                        item.units,
                                                        item.packs
                                                    )}{' '}
                                                    = <strong className="text-navy">{formatQty(item.quantity)} units</strong>
                                                </span>
                                                <span className="font-heading text-sm font-extrabold text-navy">
                                                    {formatLkr(lineTotal)}
                                                </span>
                                            </div>
                                        </div>
                                    );
                                })
                            )}
                        </div>

                        {cartItems.length > 0 && (
                            <div className="border-t border-light-grey bg-[#F8FAFC] p-5 space-y-4">
                                {/* Payment Method */}
                                <div>
                                    <label className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-navy/75">
                                        Payment Method
                                    </label>
                                    <div className="grid grid-cols-2 gap-2">
                                        <button
                                            type="button"
                                            onClick={() => setCheckoutPaymentMethod('cod')}
                                            className={`rounded-xl border px-3 py-2.5 text-center font-heading text-xs font-bold transition ${
                                                checkoutPaymentMethod === 'cod'
                                                    ? 'border-navy bg-navy text-white'
                                                    : 'border-navy/15 bg-white text-navy'
                                            }`}
                                        >
                                            Cash on Delivery
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setCheckoutPaymentMethod('credit')}
                                            className={`rounded-xl border px-3 py-2.5 text-center font-heading text-xs font-bold transition ${
                                                checkoutPaymentMethod === 'credit'
                                                    ? 'border-honey-dark bg-honey text-navy-dark'
                                                    : 'border-navy/15 bg-white text-navy'
                                            }`}
                                        >
                                            Credit Account
                                        </button>
                                    </div>
                                </div>

                                {/* Live Credit Limit Guard */}
                                {checkoutPaymentMethod === 'credit' && cartDistributor && (
                                    <div
                                        className={`rounded-xl border p-3 text-xs ${
                                            creditLimitExceeded
                                                ? 'border-rose-300 bg-rose-50 text-rose-800'
                                                : 'border-emerald-200 bg-emerald-50 text-emerald-800'
                                        }`}
                                    >
                                        <div className="font-bold">
                                            {creditLimitExceeded
                                                ? 'Credit Limit Exceeded!'
                                                : 'Within Credit Limit'}
                                        </div>
                                        <div className="mt-0.5">
                                            Available Credit:{' '}
                                            <strong>{formatLkr(cartDistributor.available_credit)}</strong>{' '}
                                            (Limit: {formatLkr(cartDistributor.credit_limit)})
                                        </div>
                                    </div>
                                )}

                                <input
                                    type="text"
                                    value={checkoutNotes}
                                    onChange={(e) => setCheckoutNotes(e.target.value)}
                                    placeholder="Optional delivery note for distributor..."
                                    className="w-full rounded-xl border border-navy/15 bg-white px-3.5 py-2 text-xs text-navy outline-none focus:border-honey"
                                />

                                <div className="space-y-1 text-xs">
                                    <div className="flex justify-between text-navy/65">
                                        <span>Subtotal ({formatQty(cartTotals.totalUnits)} units)</span>
                                        <span>{formatLkr(cartTotals.subtotal)}</span>
                                    </div>
                                    {cartTotals.discount > 0 && (
                                        <div className="flex justify-between text-emerald-700 font-medium">
                                            <span>Wholesale Discount</span>
                                            <span>- {formatLkr(cartTotals.discount)}</span>
                                        </div>
                                    )}
                                    <div className="flex justify-between border-t border-navy/10 pt-2 font-heading text-base font-extrabold text-navy">
                                        <span>Total</span>
                                        <span>{formatLkr(cartTotals.total)}</span>
                                    </div>
                                </div>

                                <button
                                    type="button"
                                    disabled={placingOrder || creditLimitExceeded}
                                    onClick={handlePlaceOrder}
                                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-navy px-5 py-3.5 font-heading text-sm font-bold text-white shadow-sm transition hover:bg-navy-light disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                    {placingOrder ? (
                                        <Loader2 className="h-4 w-4 animate-spin text-honey" />
                                    ) : (
                                        <CheckCircle2 className="h-4 w-4 text-honey" />
                                    )}
                                    <span>Submit Wholesale Order</span>
                                </button>
                            </div>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}
