import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import {
  Award,
  BarChart3,
  Bell,
  Boxes,
  Calculator,
  ChefHat,
  Clock,
  CreditCard,
  ExternalLink,
  LayoutDashboard,
  LogOut,
  Menu,
  PackagePlus,
  QrCode,
  Receipt,
  Settings,
  ShoppingBag,
  Star,
  Users,
  UtensilsCrossed,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type {
  Cafe,
  CafeSettings,
  ExpenseRecord,
  InventoryItem,
  LoyaltyCard,
  LoyaltyReward,
  MenuCategory,
  MenuItem,
  Order,
  PaymentTransaction,
  PurchaseRecord,
  RedemptionRecord,
  RedemptionRequest,
  ReviewSuggestion,
  StaffMember,
  StampRequest,
  SubscriptionRecord,
  Supplier,
} from '../types/models';
import {
  patchDocument,
  reviewRedemptionRequest,
  subscribeCollection,
  updateOrderStatus,
} from '../services/database';
import { useAuth } from '../context/AuthContext';
import { OwnerAuthPage } from './OwnerAuthPage';
import { OwnerBusinessPanel } from '../components/owner/OwnerBusinessPanel';
import { OwnerPosPanel } from '../components/owner/OwnerPosPanel';
import { OwnerKotPanel } from '../components/owner/OwnerKotPanel';
import { OwnerOrdersPanel } from '../components/owner/OwnerOrdersPanel';
import { OwnerMenuPanel } from '../components/owner/OwnerMenuPanel';
import { OwnerInventoryPanel } from '../components/owner/OwnerInventoryPanel';
import { OwnerPurchasesPanel } from '../components/owner/OwnerPurchasesPanel';
import { OwnerExpensesPanel } from '../components/owner/OwnerExpensesPanel';
import { OwnerPaymentsPanel } from '../components/owner/OwnerPaymentsPanel';
import { OwnerStaffPanel } from '../components/owner/OwnerStaffPanel';
import { OwnerLoyaltyPanel } from '../components/owner/OwnerLoyaltyPanel';
import { OwnerReviewsPanel } from '../components/owner/OwnerReviewsPanel';
import { OwnerAnalyticsPanel } from '../components/owner/OwnerAnalyticsPanel';
import { OwnerQrSettingsPanel } from '../components/owner/OwnerQrSettingsPanel';
import {
  AccessCountdownTimer,
  useAccessCountdown,
} from '../components/owner/AccessCountdownTimer';
import { Toast, type ToastMessage } from '../components/common/Toast';
import { BrandLogo } from '../components/common/BrandLogo';
import { formatDateTime } from '../lib/formatters';
import { isPlatformAdminUser } from '../lib/constants';
import {
  initSoundUnlockListeners,
  isNotificationSoundEnabled,
  playNotificationSound,
  setNotificationSoundEnabled,
} from '../lib/sound';

type OwnerTab =
  | 'dashboard'
  | 'pos'
  | 'kot'
  | 'orders'
  | 'menu'
  | 'inventory'
  | 'purchases'
  | 'expenses'
  | 'payments'
  | 'staff'
  | 'loyalty'
  | 'reviews'
  | 'analytics'
  | 'qr'
  | 'settings';

const NAV_ITEMS: { id: OwnerTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'dashboard', label: 'Business Dashboard', icon: LayoutDashboard },
  { id: 'pos', label: 'POS Billing', icon: Calculator },
  { id: 'kot', label: 'Kitchen & KOT', icon: ChefHat },
  { id: 'orders', label: 'Order Management', icon: ShoppingBag },
  { id: 'menu', label: 'Menu & Recipes', icon: UtensilsCrossed },
  { id: 'inventory', label: 'Inventory & Stock', icon: Boxes },
  { id: 'purchases', label: 'Purchases', icon: PackagePlus },
  { id: 'expenses', label: 'Expenses', icon: Receipt },
  { id: 'payments', label: 'Payments & Accounts', icon: CreditCard },
  { id: 'staff', label: 'Staff & Payroll', icon: Users },
  { id: 'loyalty', label: 'Loyalty & Stamps', icon: Award },
  { id: 'reviews', label: 'Google Reviews', icon: Star },
  { id: 'analytics', label: 'Reports & Analytics', icon: BarChart3 },
  { id: 'qr', label: 'QR Code Studio', icon: QrCode },
  { id: 'settings', label: 'Cafe & Settings', icon: Settings },
];

type DeviceAlertStatus = 'granted' | 'default' | 'denied' | 'iframe' | 'unsupported';

function isInsideIframe(): boolean {
  try {
    return typeof window !== 'undefined' && window.self !== window.top;
  } catch {
    return true;
  }
}

function getDeviceNotificationStatus(): DeviceAlertStatus {
  if (typeof window === 'undefined') return 'unsupported';
  if (isInsideIframe()) return 'iframe';
  if (!('Notification' in window)) return 'unsupported';
  return Notification.permission;
}

function sendDeviceNotification(title: string, body: string) {
  try {
    if (
      typeof window !== 'undefined' &&
      !isInsideIframe() &&
      'Notification' in window &&
      Notification.permission === 'granted'
    ) {
      new Notification(title, { body });
    }
  } catch {
    // Ignore in restricted iframe or unsupported browser
  }
}

function triggerDeviceVibration() {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate([180, 90, 180]);
    }
  } catch {
    // Ignore unsupported vibration APIs
  }
}

export const OwnerDashboardPage: React.FC = () => {
  const { staffUser, authReady, signOutStaff } = useAuth();
  const [activeTab, setActiveTab] = useState<OwnerTab>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [soundEnabled, setSoundEnabled] = useState(() => isNotificationSoundEnabled());
  const [notifOpen, setNotifOpen] = useState(false);
  const [deviceAlertStatus, setDeviceAlertStatus] = useState<DeviceAlertStatus>(() =>
    getDeviceNotificationStatus()
  );
  const [inAppPopupsEnabled, setInAppPopupsEnabled] = useState(() => {
    try {
      return typeof window === 'undefined'
        ? true
        : window.localStorage.getItem('cremastamp_inapp_popups') !== 'off';
    } catch {
      return true;
    }
  });
  const [alertOrders, setAlertOrders] = useState<Order[]>([]);
  const [popupDismissedIds, setPopupDismissedIds] = useState<string[]>([]);
  const knownOrderIdsRef = useRef<Set<string> | null>(null);
  const knownGiftIdsRef = useRef<Set<string> | null>(null);
  const knownStampIdsRef = useRef<Set<string> | null>(null);
  const baseTitleRef = useRef<string>(
    typeof document !== 'undefined'
      ? document.title
      : 'CremaStamp — Cafe QR Menu, Ordering & Loyalty Platform'
  );

  useEffect(() => {
    initSoundUnlockListeners();
  }, []);

  useEffect(() => {
    setNotificationSoundEnabled(soundEnabled);
  }, [soundEnabled]);

  const cafeId = staffUser?.role === 'cafe_owner' ? staffUser.cafeId : undefined;

  const [cafe, setCafe] = useState<Cafe | null>(null);
  const [settings, setSettings] = useState<CafeSettings | null>(null);
  const [categories, setCategories] = useState<MenuCategory[]>([]);
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [purchases, setPurchases] = useState<PurchaseRecord[]>([]);
  const [expenses, setExpenses] = useState<ExpenseRecord[]>([]);
  const [payments, setPayments] = useState<PaymentTransaction[]>([]);
  const [loyaltyCards, setLoyaltyCards] = useState<LoyaltyCard[]>([]);
  const [stampRequests, setStampRequests] = useState<StampRequest[]>([]);
  const [rewards, setRewards] = useState<LoyaltyReward[]>([]);
  const [redemptions, setRedemptions] = useState<RedemptionRecord[]>([]);
  const [redemptionRequests, setRedemptionRequests] = useState<RedemptionRequest[]>([]);
  const [reviewSuggestions, setReviewSuggestions] = useState<ReviewSuggestion[]>([]);
  const [staffMembers, setStaffMembers] = useState<StaffMember[]>([]);
  const [subscription, setSubscription] = useState<SubscriptionRecord | null>(null);

  const dismissToast = useCallback(() => setToast(null), []);

  const showToast = useCallback(
    (text: string, type: 'success' | 'error' = 'success', silent = false) => {
      setToast({ id: `${Date.now()}_${Math.random()}`, text, type, silent });
    },
    []
  );

  useEffect(() => {
    if (!cafeId) return;
    knownOrderIdsRef.current = null;
    knownGiftIdsRef.current = null;
    knownStampIdsRef.current = null;
    const unsubs = [
      subscribeCollection('cafes', (rows) => setCafe(rows.find((c) => c.id === cafeId) || null), undefined, cafeId),
      subscribeCollection('cafeSettings', (rows) => setSettings(rows[0] || null), undefined, cafeId),
      subscribeCollection('categories', (rows) => setCategories(rows.sort((a, b) => a.sortOrder - b.sortOrder)), undefined, cafeId),
      subscribeCollection('menuItems', setMenuItems, undefined, cafeId),
      subscribeCollection(
        'orders',
        (rows) => {
          setOrders(rows);
          if (knownOrderIdsRef.current === null) {
            knownOrderIdsRef.current = new Set(rows.map((o) => o.id));
            return;
          }
          const newlyReceived = rows.filter((o) => {
            if (knownOrderIdsRef.current!.has(o.id) || o.status !== 'Received') return false;
            const createdMs = new Date(o.createdAt).getTime();
            return Number.isFinite(createdMs) && Date.now() - createdMs < 5 * 60 * 1000;
          });
          rows.forEach((o) => knownOrderIdsRef.current!.add(o.id));
          if (newlyReceived.length > 0) {
            setAlertOrders((prev) => {
              const seen = new Set(prev.map((p) => p.id));
              return [...newlyReceived.filter((n) => !seen.has(n.id)), ...prev].slice(0, 15);
            });
            setPopupDismissedIds((prev) =>
              prev.filter((id) => !newlyReceived.some((n) => n.id === id))
            );
            playNotificationSound('order');
            triggerDeviceVibration();
            const freshOrd = newlyReceived[0];
            sendDeviceNotification(
              `New Order ${freshOrd.orderNumber}`,
              `${freshOrd.customerName}${freshOrd.tableNumber ? ` (Table ${freshOrd.tableNumber})` : ''} · ${freshOrd.items.length} items`
            );
            showToast(
              `New order ${freshOrd.orderNumber} from ${freshOrd.customerName}!`,
              'success',
              true
            );
          }
        },
        undefined,
        cafeId
      ),
      subscribeCollection('inventory', setInventory, undefined, cafeId),
      subscribeCollection('suppliers', setSuppliers, undefined, cafeId),
      subscribeCollection('purchases', setPurchases, undefined, cafeId),
      subscribeCollection('expenses', setExpenses, undefined, cafeId),
      subscribeCollection('payments', setPayments, undefined, cafeId),
      subscribeCollection('loyaltyCards', setLoyaltyCards, undefined, cafeId),
      subscribeCollection(
        'stampRequests',
        (rows) => {
          setStampRequests(rows);
          if (knownStampIdsRef.current === null) {
            knownStampIdsRef.current = new Set(rows.map((r) => r.id));
            return;
          }
          const fresh = rows.filter((r) => {
            if (knownStampIdsRef.current!.has(r.id) || r.status !== 'pending') return false;
            const ts = new Date(r.requestedAt).getTime();
            return Number.isFinite(ts) && Date.now() - ts < 5 * 60 * 1000;
          });
          rows.forEach((r) => knownStampIdsRef.current!.add(r.id));
          if (fresh.length > 0) {
            playNotificationSound('gift');
            showToast(`New stamp request from @${fresh[0].customerUsername || fresh[0].customerName}`, 'success', true);
          }
        },
        undefined,
        cafeId
      ),
      subscribeCollection('loyaltyRewards', setRewards, undefined, cafeId),
      subscribeCollection('redemptions', setRedemptions, undefined, cafeId),
      subscribeCollection(
        'redemptionRequests',
        (rows) => {
          setRedemptionRequests(rows);
          if (knownGiftIdsRef.current === null) {
            knownGiftIdsRef.current = new Set(rows.map((r) => r.id));
            return;
          }
          const fresh = rows.filter((r) => {
            if (knownGiftIdsRef.current!.has(r.id) || r.status !== 'pending') return false;
            const ts = new Date(r.requestedAt).getTime();
            return Number.isFinite(ts) && Date.now() - ts < 5 * 60 * 1000;
          });
          rows.forEach((r) => knownGiftIdsRef.current!.add(r.id));
          if (fresh.length > 0) {
            playNotificationSound('gift');
            triggerDeviceVibration();
            sendDeviceNotification(
              'Gift Redemption Request',
              `@${fresh[0].customerUsername} wants ${fresh[0].rewardTitle}`
            );
            showToast(`Gift request: @${fresh[0].customerUsername} wants ${fresh[0].rewardTitle}`, 'success', true);
          }
        },
        undefined,
        cafeId
      ),
      subscribeCollection('reviewSuggestions', setReviewSuggestions, undefined, cafeId),
      subscribeCollection('staffMembers', setStaffMembers, undefined, cafeId),
      subscribeCollection('subscriptions', (rows) => setSubscription(rows[0] || null), undefined, cafeId),
    ];
    return () => unsubs.forEach((u) => u());
  }, [cafeId, showToast]);

  const pendingTabBadgeCount =
    cafeId && staffUser?.role === 'cafe_owner'
      ? orders.filter((o) => o.status === 'Received').length +
        redemptionRequests.filter((r) => r.status === 'pending').length
      : 0;

  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (pendingTabBadgeCount > 0) {
      document.title = `(${pendingTabBadgeCount}) New Alert · CremaStamp`;
    } else {
      document.title = baseTitleRef.current;
    }
    return () => {
      document.title = baseTitleRef.current;
    };
  }, [pendingTabBadgeCount]);

  // Live countdown hook — ALWAYS called before any early return
  const accessRemaining = useAccessCountdown(subscription);

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#FAF6F0] flex flex-col items-center justify-center gap-4 text-sm text-[#6B472E] p-6">
        <BrandLogo variant="header" />
        <p>Loading cafe workspace...</p>
      </div>
    );
  }

  if (isPlatformAdminUser(staffUser)) {
    return <Navigate to="/admin" replace />;
  }

  if (!staffUser || staffUser.role !== 'cafe_owner' || !cafeId) {
    return <OwnerAuthPage initialMode="login" />;
  }

  if (cafe && (cafe.approvalStatus !== 'approved' || !cafe.active)) {
    const isPending = cafe.approvalStatus === 'pending';
    const isRejected = cafe.approvalStatus === 'rejected';
    return (
      <div className="min-h-screen bg-[#FAF6F0] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border-2 border-[#EAD4BA] rounded-2xl p-8 text-center space-y-4">
          <div className="flex justify-center">
            <BrandLogo variant="header" />
          </div>
          <div className="w-12 h-12 rounded-full bg-[#FFF9F2] border border-[#EAD4BA] flex items-center justify-center mx-auto">
            <Clock className="w-6 h-6 text-[#B45309]" />
          </div>
          <h1 className="font-display text-2xl font-semibold text-[#2C1E16]">
            {isPending
              ? 'Waiting for Admin Approval'
              : isRejected
              ? 'Registration Declined'
              : 'Account Deactivated'}
          </h1>
          <p className="text-sm text-[#6B472E] leading-relaxed">
            {isPending
              ? `Your cafe "${cafe.name}" is awaiting Admin approval. You can access your dashboard once the Admin approves your request.`
              : isRejected
              ? `Your registration request for "${cafe.name}" was declined by the Admin. Please contact support.`
              : `Your cafe account "${cafe.name}" has been deactivated by the Admin. Please contact support.`}
          </p>
          <div className="pt-2 flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2.5 rounded-xl bg-[#4A2E1B] text-[#FAF6F0] text-xs font-semibold hover:bg-[#2C1E16] cursor-pointer"
            >
              Check Status
            </button>
            <button
              type="button"
              onClick={signOutStaff}
              className="px-4 py-2.5 rounded-xl border border-[#E8DFD3] text-xs font-semibold text-[#9B3426] hover:bg-[#FFF5F5] cursor-pointer"
            >
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (cafe && subscription && accessRemaining.expired) {
    return (
      <div className="min-h-screen bg-[#FAF6F0] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border-2 border-[#E7B8B2] rounded-2xl p-8 text-center space-y-4">
          <div className="flex justify-center">
            <BrandLogo variant="header" />
          </div>
          <div className="w-12 h-12 rounded-full bg-[#FFF5F5] border border-[#E7B8B2] flex items-center justify-center mx-auto">
            <Clock className="w-6 h-6 text-[#9B3426]" />
          </div>
          <h1 className="font-display text-2xl font-semibold text-[#2C1E16]">
            Access Duration Expired
          </h1>
          <p className="text-sm text-[#6B472E] leading-relaxed">
            The access period for <strong>{cafe.name}</strong> has ended. All your menu items,
            orders, staff records, and customer loyalty data are safely preserved. Please contact
            Admin to extend your duration.
          </p>
          <div className="pt-2 flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2.5 rounded-xl bg-[#4A2E1B] text-[#FAF6F0] text-xs font-semibold hover:bg-[#2C1E16] cursor-pointer"
            >
              Check Status
            </button>
            <button
              type="button"
              onClick={signOutStaff}
              className="px-4 py-2.5 rounded-xl border border-[#E8DFD3] text-xs font-semibold text-[#9B3426] hover:bg-[#FFF5F5] cursor-pointer"
            >
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  const effectiveSettings: CafeSettings = settings || {
    id: `settings_${cafeId}`,
    cafeId,
    currencySymbol: '₹',
    gstEnabled: false,
    taxPercent: 5,
    serviceChargePercent: 5,
    deliveryEnabled: true,
    deliveryFee: 40,
    dineInEnabled: true,
    takeawayEnabled: true,
    cancellationWindowMinutes: 10,
    stampsRequiredForReward: 5,
    minPurchaseForStamp: 200,
    autoDeductInventory: true,
    printerMode: 'none',
    tableCount: 10,
    googleReviewUrl: cafe?.googleReviewUrl || '',
    updatedAt: new Date().toISOString(),
  };

  const receivedOrders = orders
    .filter((o) => o.status === 'Received')
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const pendingGiftRequests = redemptionRequests.filter((r) => r.status === 'pending');
  const liveOrderCount = orders.filter(
    (o) => o.status !== 'Completed' && o.status !== 'Cancelled'
  ).length;
  const openKotCount = orders.filter(
    (o) => o.kotSent && o.kotStatus !== 'served' && o.status !== 'Cancelled'
  ).length;
  const pendingLoyaltyCount =
    pendingGiftRequests.length + stampRequests.filter((r) => r.status === 'pending').length;

  const badgeCount = receivedOrders.length + pendingGiftRequests.length;

  const handleQuickAcceptOrder = async (order: Order) => {
    setOrders((prev) => prev.map((o) => (o.id === order.id ? { ...o, status: 'Accepted' } : o)));
    setAlertOrders((prev) => prev.filter((o) => o.id !== order.id));
    try {
      await updateOrderStatus(order, 'Accepted', menuItems, inventory, effectiveSettings.minPurchaseForStamp);
      const stampAdded =
        Boolean(order.customerId || order.customerUsername) &&
        !order.stampApproved &&
        order.total >= (effectiveSettings.minPurchaseForStamp ?? 0);
      showToast(
        stampAdded
          ? `Order ${order.orderNumber} accepted & +1 stamp auto-credited!`
          : `Order ${order.orderNumber} accepted.`
      );
    } catch (err) {
      setOrders((prev) => prev.map((o) => (o.id === order.id ? order : o)));
      showToast(err instanceof Error ? err.message : 'Unable to accept order', 'error');
    }
  };

  const handleQuickRejectOrder = async (order: Order) => {
    setOrders((prev) => prev.map((o) => (o.id === order.id ? { ...o, status: 'Cancelled' } : o)));
    setAlertOrders((prev) => prev.filter((o) => o.id !== order.id));
    try {
      await updateOrderStatus(order, 'Cancelled', menuItems, inventory, effectiveSettings.minPurchaseForStamp);
      showToast(`Order ${order.orderNumber} rejected.`);
    } catch (err) {
      setOrders((prev) => prev.map((o) => (o.id === order.id ? order : o)));
      showToast(err instanceof Error ? err.message : 'Unable to reject order', 'error');
    }
  };

  const handleQuickApproveGift = async (req: RedemptionRequest) => {
    setRedemptionRequests((prev) =>
      prev.map((r) => (r.id === req.id ? { ...r, status: 'approved' } : r))
    );
    try {
      await reviewRedemptionRequest(req, 'approved');
      showToast(`Approved "${req.rewardTitle}" for @${req.customerUsername}.`);
    } catch (err) {
      setRedemptionRequests((prev) => prev.map((r) => (r.id === req.id ? req : r)));
      showToast(err instanceof Error ? err.message : 'Unable to approve gift', 'error');
    }
  };

  const handleEnableDeviceAlerts = async () => {
    // Built-in in-app live popups + sound + vibration ALWAYS work without browser permission
    setInAppPopupsEnabled(true);
    try {
      window.localStorage.setItem('cremastamp_inapp_popups', 'on');
    } catch {
      // ignore storage restrictions
    }
    playNotificationSound('order', true);

    const status = getDeviceNotificationStatus();
    setDeviceAlertStatus(status);

    if (status === 'granted') {
      sendDeviceNotification(
        'CremaStamp Alerts Ready',
        'Both in-app live popups and device notifications are active.'
      );
      showToast('In-app popups, sound & device alerts are all active!');
      return;
    }

    if (status === 'iframe') {
      showToast(
        'In-app live popups & sound are active here! Open in a new tab if you also want desktop OS notifications.'
      );
      return;
    }

    if (status === 'unsupported') {
      showToast('In-app live popups & sound alerts are active on this device.');
      return;
    }

    if (status === 'denied') {
      showToast(
        'In-app popups & sound are active! To also allow OS notifications, allow Notifications in your browser address bar settings.'
      );
      return;
    }

    try {
      const perm = await Notification.requestPermission();
      setDeviceAlertStatus(perm);
      if (perm === 'granted') {
        showToast('Device popup notifications & sound alerts enabled!');
        sendDeviceNotification(
          'CremaStamp Alerts Ready',
          'You will be notified for every new order and gift request.'
        );
      } else {
        showToast(
          'In-app live popups & sound alerts are active right here on your screen.'
        );
      }
    } catch {
      setDeviceAlertStatus(getDeviceNotificationStatus());
      showToast(
        'In-app live popups & sound alerts are active right here on your screen.'
      );
    }
  };

  const toggleCafeOpenStatus = async () => {
    if (!cafe) return;
    await patchDocument('cafes', cafe.id, { isOpen: !cafe.isOpen });
    showToast(!cafe.isOpen ? 'Cafe is now Open for live ordering.' : 'Cafe marked Temporarily Closed.');
  };

  const currentTitle = NAV_ITEMS.find((n) => n.id === activeTab)?.label || 'Dashboard';

  const SidebarContent = (
    <div className="flex flex-col h-full bg-white border-r border-[#E8DFD3]">
      <div className="px-4 py-3.5 border-b border-[#E8DFD3] space-y-2">
        <div className="flex items-start justify-between gap-2">
          <div className="flex-1 min-w-0">
            <BrandLogo variant="sidebar" />
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="lg:hidden p-1.5 rounded-lg text-[#6B472E] hover:bg-[#F2EAE0] shrink-0"
            aria-label="Close navigation"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <p className="text-xs font-semibold text-[#4A2E1B] truncate px-0.5">
          {cafe?.name || 'Loading cafe...'}
        </p>
      </div>

      <nav className="flex-1 overflow-y-auto p-3 space-y-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          const count =
            item.id === 'orders'
              ? liveOrderCount
              : item.id === 'kot'
              ? openKotCount
              : item.id === 'loyalty'
              ? pendingLoyaltyCount
              : 0;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setActiveTab(item.id);
                setMobileMenuOpen(false);
              }}
              className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                active
                  ? 'bg-[#4A2E1B] text-[#FAF6F0]'
                  : 'text-[#6B472E] hover:bg-[#FAF6F0] hover:text-[#2C1E16]'
              }`}
            >
              <span className="flex items-center gap-2.5 truncate">
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </span>
              {count > 0 && (
                <span
                  className={`font-mono text-[11px] tabular-nums ${
                    active ? 'text-[#9CE3BC]' : 'text-[#2E6F4E]'
                  }`}
                >
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="p-3 border-t border-[#E8DFD3] space-y-2">
        <AccessCountdownTimer subscription={subscription} variant="sidebar" />
        <Link
          to={`/cafe/${cafeId}`}
          className="w-full flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-[#F3F9F5] border border-[#CFE4D7] text-[#23593D] text-xs font-semibold hover:bg-[#E8F3EC]"
        >
          <ExternalLink className="w-3.5 h-3.5" />
          Open Live QR Menu
        </Link>
        <button
          type="button"
          onClick={signOutStaff}
          className="w-full flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-xs font-semibold text-[#6B472E] hover:bg-[#FAF6F0] cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          Sign Out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#FAF6F0] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen no-print">
        {SidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex bg-[#1F140E]/50">
          <div className="w-72 max-w-[85vw] h-full">{SidebarContent}</div>
          <div className="flex-1" onClick={() => setMobileMenuOpen(false)} />
        </div>
      )}

      {/* Main Workspace */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar */}
        <header className="sticky top-0 z-20 bg-white border-b border-[#E8DFD3] px-4 sm:px-6 h-16 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation"
              className="lg:hidden p-2 rounded-lg text-[#4A2E1B] hover:bg-[#FAF6F0]"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="font-display text-lg sm:text-xl font-semibold text-[#2C1E16] truncate">
                {currentTitle}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <AccessCountdownTimer subscription={subscription} variant="header" />
            <button
              type="button"
              onClick={() => {
                const next = !soundEnabled;
                setSoundEnabled(next);
                setNotificationSoundEnabled(next);
                if (next) playNotificationSound('order', true);
              }}
              title={soundEnabled ? 'Mute notification sounds' : 'Unmute notification sounds'}
              aria-label={soundEnabled ? 'Mute sound' : 'Unmute sound'}
              className="p-2 rounded-lg border border-[#E8DFD3] text-[#4A2E1B] hover:bg-[#FAF6F0] cursor-pointer"
            >
              {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4 text-[#A08672]" />}
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((o) => !o)}
                aria-label="Order notifications"
                className="relative p-2 rounded-lg border border-[#E8DFD3] text-[#4A2E1B] hover:bg-[#FAF6F0] cursor-pointer"
              >
                <Bell className="w-4 h-4" />
                {badgeCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-4 h-4 px-1 rounded-full bg-[#9B3426] text-white font-mono text-[10px] flex items-center justify-center">
                    {badgeCount}
                  </span>
                )}
              </button>
              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 bg-white border border-[#E8DFD3] rounded-xl shadow-xl p-3 z-40">
                  <div className="flex items-center justify-between pb-2 border-b border-[#F2EAE0]">
                    <span className="text-xs font-semibold text-[#2C1E16]">
                      Live Alerts ({badgeCount})
                    </span>
                    <button
                      type="button"
                      onClick={() => playNotificationSound('order', true)}
                      className="text-[11px] font-semibold text-[#2E6F4E] hover:underline cursor-pointer"
                    >
                      Test Sound
                    </button>
                  </div>
                  <div className="max-h-64 overflow-y-auto divide-y divide-[#F2EAE0]">
                    {receivedOrders.length === 0 && pendingGiftRequests.length === 0 ? (
                      <p className="py-4 text-center text-xs text-[#8B654B]">
                        All caught up — no pending orders or gift requests.
                      </p>
                    ) : (
                      <>
                        {receivedOrders.map((ord) => (
                          <button
                            key={ord.id}
                            type="button"
                            onClick={() => {
                              setActiveTab('orders');
                              setNotifOpen(false);
                            }}
                            className="w-full text-left py-2.5 px-1 hover:bg-[#FAF6F0] cursor-pointer"
                          >
                            <p className="text-xs font-semibold text-[#2C1E16]">
                              Order {ord.orderNumber} · {ord.customerName}
                            </p>
                            <p className="text-[11px] text-[#6B472E]">
                              {ord.tableNumber ? `Table ${ord.tableNumber} · ` : ''}
                              {ord.items.length} items · {formatDateTime(ord.createdAt)}
                            </p>
                          </button>
                        ))}
                        {pendingGiftRequests.map((req) => (
                          <button
                            key={req.id}
                            type="button"
                            onClick={() => {
                              setActiveTab('loyalty');
                              setNotifOpen(false);
                            }}
                            className="w-full text-left py-2.5 px-1 hover:bg-[#FAF6F0] cursor-pointer"
                          >
                            <p className="text-xs font-semibold text-[#7A4419]">
                              Gift Request: {req.rewardTitle}
                            </p>
                            <p className="text-[11px] text-[#8B654B]">
                              @{req.customerUsername} · {req.stampsRequired} stamps
                            </p>
                          </button>
                        ))}
                      </>
                    )}
                  </div>
                </div>
              )}
            </div>

            {cafe && (
              <button
                type="button"
                onClick={toggleCafeOpenStatus}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border whitespace-nowrap cursor-pointer ${
                  cafe.isOpen
                    ? 'bg-[#F3F9F5] border-[#CFE4D7] text-[#23593D]'
                    : 'bg-[#FFF5F5] border-[#E7B8B2] text-[#9B3426]'
                }`}
              >
                {cafe.isOpen ? 'Status: Open' : 'Status: Closed'}
              </button>
            )}
          </div>
        </header>

        {/* Persistent Live Order & Gift Alert Bar (visible on Home Screen and all sections) */}
        {(receivedOrders.length > 0 || alertOrders.length > 0) && (
          <div className="bg-[#E8F3EC] border-b border-[#CFE4D7] px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs text-[#23593D] no-print">
            <span>
              <strong>
                {receivedOrders.length > 0
                  ? `${receivedOrders.length} order${receivedOrders.length === 1 ? '' : 's'} waiting:`
                  : 'New order received:'}
              </strong>{' '}
              {(receivedOrders[0] || alertOrders[0]).orderNumber} from{' '}
              {(receivedOrders[0] || alertOrders[0]).customerName}
              {(receivedOrders[0] || alertOrders[0]).tableNumber
                ? ` (Table ${(receivedOrders[0] || alertOrders[0]).tableNumber})`
                : ''}{' '}
              · {(receivedOrders[0] || alertOrders[0]).items.length} items.
            </span>
            <div className="flex items-center gap-3 shrink-0">
              {receivedOrders[0] && (
                <button
                  type="button"
                  onClick={() => handleQuickAcceptOrder(receivedOrders[0])}
                  className="px-2.5 py-1 rounded-md bg-[#2E6F4E] text-white font-semibold hover:bg-[#23593D] cursor-pointer"
                >
                  Accept Now
                </button>
              )}
              <button
                type="button"
                onClick={() => setActiveTab('orders')}
                className="font-semibold underline cursor-pointer"
              >
                View Orders →
              </button>
              {receivedOrders.length === 0 && (
                <button
                  type="button"
                  onClick={() => setAlertOrders([])}
                  className="text-[#2E6F4E] hover:text-[#1B422E] cursor-pointer"
                  aria-label="Dismiss new order alert"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        )}



        {/* Active Module Content */}
        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          {!cafe ? (
            <div className="bg-white border border-[#E8DFD3] rounded-xl p-8 text-center space-y-3">
              <p className="text-sm text-[#6B472E]">Synchronizing cafe data...</p>
              <div className="flex items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => window.location.reload()}
                  className="px-4 py-2 rounded-lg border border-[#E8DFD3] text-xs font-semibold text-[#4A2E1B] hover:bg-[#FAF6F0] cursor-pointer"
                >
                  Retry
                </button>
                <button
                  type="button"
                  onClick={signOutStaff}
                  className="px-4 py-2 rounded-lg text-xs font-semibold text-[#9B3426] hover:bg-[#FFF5F5] cursor-pointer"
                >
                  Sign Out
                </button>
              </div>
            </div>
          ) : (
            <>
              {activeTab === 'dashboard' && (
                <OwnerBusinessPanel
                  settings={effectiveSettings}
                  orders={orders}
                  expenses={expenses}
                  payments={payments}
                  redemptions={redemptions}
                  redemptionRequests={redemptionRequests}
                  inventory={inventory}
                  stampRequests={stampRequests}
                  onNavigateTab={(t) => setActiveTab(t as OwnerTab)}
                  onAcceptOrder={handleQuickAcceptOrder}
                  onRejectOrder={handleQuickRejectOrder}
                  onApproveGift={handleQuickApproveGift}
                  onEnableDeviceAlerts={handleEnableDeviceAlerts}
                  deviceAlertsEnabled={inAppPopupsEnabled && deviceAlertStatus === 'granted'}
                  deviceAlertStatus={deviceAlertStatus}
                  subscription={subscription}
                />
              )}
              {activeTab === 'pos' && (
                <OwnerPosPanel
                  cafe={cafe}
                  settings={effectiveSettings}
                  categories={categories}
                  menuItems={menuItems}
                  orders={orders}
                  onToast={showToast}
                />
              )}
              {activeTab === 'kot' && (
                <OwnerKotPanel
                  cafe={cafe}
                  settings={effectiveSettings}
                  orders={orders}
                  onOpenPrinterSettings={() => setActiveTab('settings')}
                  onToast={showToast}
                />
              )}
              {activeTab === 'orders' && (
                <OwnerOrdersPanel
                  cafe={cafe}
                  settings={effectiveSettings}
                  orders={orders}
                  menuItems={menuItems}
                  inventory={inventory}
                  onToast={showToast}
                />
              )}
              {activeTab === 'menu' && (
                <OwnerMenuPanel
                  cafeId={cafe.id}
                  settings={effectiveSettings}
                  categories={categories}
                  menuItems={menuItems}
                  inventory={inventory}
                  onToast={showToast}
                />
              )}
              {activeTab === 'inventory' && (
                <OwnerInventoryPanel
                  cafeId={cafe.id}
                  settings={effectiveSettings}
                  inventory={inventory}
                  suppliers={suppliers}
                  onToast={showToast}
                />
              )}
              {activeTab === 'purchases' && (
                <OwnerPurchasesPanel
                  cafeId={cafe.id}
                  settings={effectiveSettings}
                  purchases={purchases}
                  inventory={inventory}
                  suppliers={suppliers}
                  onToast={showToast}
                />
              )}
              {activeTab === 'expenses' && (
                <OwnerExpensesPanel
                  cafeId={cafe.id}
                  settings={effectiveSettings}
                  expenses={expenses}
                  onToast={showToast}
                />
              )}
              {activeTab === 'payments' && (
                <OwnerPaymentsPanel
                  cafeId={cafe.id}
                  settings={effectiveSettings}
                  payments={payments}
                  onToast={showToast}
                />
              )}
              {activeTab === 'staff' && (
                <OwnerStaffPanel
                  cafeId={cafe.id}
                  settings={effectiveSettings}
                  staffMembers={staffMembers}
                  payments={payments}
                  onToast={showToast}
                />
              )}
              {activeTab === 'loyalty' && (
                <OwnerLoyaltyPanel
                  cafeId={cafe.id}
                  settings={effectiveSettings}
                  stampRequests={stampRequests}
                  loyaltyCards={loyaltyCards}
                  rewards={rewards}
                  redemptions={redemptions}
                  redemptionRequests={redemptionRequests}
                  onToast={showToast}
                />
              )}
              {activeTab === 'reviews' && (
                <OwnerReviewsPanel
                  cafe={cafe}
                  settings={effectiveSettings}
                  suggestions={reviewSuggestions}
                  onToast={showToast}
                />
              )}
              {activeTab === 'analytics' && (
                <OwnerAnalyticsPanel
                  settings={effectiveSettings}
                  orders={orders}
                  menuItems={menuItems}
                  expenses={expenses}
                  inventory={inventory}
                  loyaltyCards={loyaltyCards}
                  redemptions={redemptions}
                />
              )}
              {activeTab === 'qr' && (
                <OwnerQrSettingsPanel
                  mode="qr"
                  cafe={cafe}
                  settings={effectiveSettings}
                  subscription={subscription}
                  onToast={showToast}
                />
              )}
              {activeTab === 'settings' && (
                <OwnerQrSettingsPanel
                  mode="settings"
                  cafe={cafe}
                  settings={effectiveSettings}
                  subscription={subscription}
                  staffMembers={staffMembers}
                  ownerUserId={staffUser.id}
                  onToast={showToast}
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* Floating In-App Live Order Popup Card (always works without browser popup permission) */}
      {inAppPopupsEnabled &&
        (() => {
          const activePopupOrder = receivedOrders.find(
            (o) => !popupDismissedIds.includes(o.id)
          );
          if (!activePopupOrder) return null;
          return (
            <div className="fixed top-20 right-4 z-50 w-[calc(100vw-2rem)] max-w-sm bg-white border-2 border-[#2E6F4E] rounded-2xl shadow-2xl p-4 space-y-3 no-print">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-8 h-8 rounded-full bg-[#2E6F4E] text-white flex items-center justify-center shrink-0">
                    <Bell className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold uppercase tracking-wide text-[#2E6F4E]">
                      Live New Order
                    </p>
                    <p className="text-sm font-semibold text-[#2C1E16] truncate">
                      {activePopupOrder.orderNumber} · {activePopupOrder.customerName}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setPopupDismissedIds((prev) => [...prev, activePopupOrder.id])
                  }
                  aria-label="Dismiss live order popup"
                  className="p-1 rounded-lg text-[#8B654B] hover:bg-[#FAF6F0] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="text-xs text-[#6B472E] space-y-1">
                <p>
                  {activePopupOrder.tableNumber
                    ? `Table ${activePopupOrder.tableNumber} · `
                    : ''}
                  {activePopupOrder.orderType.replace('_', ' ')} ·{' '}
                  {activePopupOrder.paymentMethod.toUpperCase()}
                </p>
                <p className="line-clamp-2 text-[#2C1E16]">
                  {activePopupOrder.items
                    .map((i) => `${i.quantity}× ${i.name}`)
                    .join(', ')}
                </p>
                <p className="font-mono font-semibold text-[#2C1E16] tabular-nums">
                  Total: {effectiveSettings.currencySymbol || '₹'}
                  {activePopupOrder.total.toLocaleString('en-IN')}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleQuickAcceptOrder(activePopupOrder)}
                  className="flex-1 py-2 px-3 rounded-lg bg-[#2E6F4E] text-white text-xs font-semibold hover:bg-[#23593D] cursor-pointer"
                >
                  Accept Order
                </button>
                <button
                  type="button"
                  onClick={() => handleQuickRejectOrder(activePopupOrder)}
                  className="py-2 px-3 rounded-lg border border-[#E7B8B2] text-[#9B3426] text-xs font-semibold hover:bg-[#FFF5F5] cursor-pointer"
                >
                  Reject
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('orders');
                    setPopupDismissedIds((prev) => [...prev, activePopupOrder.id]);
                  }}
                  className="py-2 px-2.5 rounded-lg border border-[#E8DFD3] text-[#4A2E1B] text-xs font-semibold hover:bg-[#FAF6F0] cursor-pointer"
                >
                  View
                </button>
              </div>
            </div>
          );
        })()}

      <Toast toast={toast} onDismiss={dismissToast} />
    </div>
  );
};
