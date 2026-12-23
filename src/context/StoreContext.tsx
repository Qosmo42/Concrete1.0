import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import {
  calculateCartSummary,
  DELIVERY_ZONES,
  type CartItem,
  type CartSummary,
} from '../utils/commerce';
import { type Product, type ProductReview } from '../data/catalog';
import { INITIAL_REVIEWS } from '../data/stores';

export interface OrderRecord {
  orderNumber: string;
  type: 'standard' | 'custom';
  createdAt: string;
  customerName: string;
  email: string;
  phone: string;
  fulfillment: 'delivery' | 'pickup';
  addressOrOutlet: string;
  deliveryDate: string;
  deliveryWindow: string;
  paymentMethod: string;
  paymentStatus: string;
  status: string;
  items: Array<{
    title: string;
    size?: string;
    flavour?: string;
    quantity: number;
    unitPrice: number;
    inscription?: string;
  }>;
  subtotal: number;
  discountAmount: number;
  deliveryFee: number;
  total: number;
  specialInstructions?: string;
}

interface StoreContextValue {
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  items: CartItem[];
  summary: CartSummary;
  fulfillment: 'delivery' | 'pickup';
  setFulfillment: (mode: 'delivery' | 'pickup') => void;
  zoneId: string;
  setZoneId: (id: string) => void;
  discountCode: string;
  setDiscountCode: (code: string) => void;
  specialInstructions: string;
  setSpecialInstructions: (notes: string) => void;
  addToCart: (item: Omit<CartItem, 'id'>) => void;
  updateQuantity: (id: string, quantity: number) => void;
  removeItem: (id: string) => void;
  clearCart: () => void;
  isCartOpen: boolean;
  setIsCartOpen: (open: boolean) => void;
  isSearchOpen: boolean;
  setIsSearchOpen: (open: boolean) => void;
  quickViewProduct: Product | null;
  setQuickViewProduct: (product: Product | null) => void;
  reviews: ProductReview[];
  addReview: (review: Omit<ProductReview, 'id' | 'date'>) => Promise<void>;
  recentOrders: OrderRecord[];
  saveRecentOrder: (order: OrderRecord) => void;
}

const StoreContext = createContext<StoreContextValue | undefined>(undefined);

const CART_KEY = 'onebakevilla_cart_v1';
const NOTES_KEY = 'onebakevilla_notes_v1';
const ORDERS_KEY = 'onebakevilla_orders_v1';
const THEME_KEY = 'onebakevilla_theme_v1';

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      const saved = localStorage.getItem(THEME_KEY);
      if (saved === 'dark' || saved === 'light') return saved;
      if (typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches) {
        return 'dark';
      }
    } catch {
      // ignore
    }
    return 'light';
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // ignore
    }
  }, [theme]);

  const toggleTheme = () => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));

  const [items, setItems] = useState<CartItem[]>(() => {
    try {
      const saved = localStorage.getItem(CART_KEY);
      return saved ? (JSON.parse(saved) as CartItem[]) : [];
    } catch {
      return [];
    }
  });

  const [fulfillment, setFulfillment] = useState<'delivery' | 'pickup'>('delivery');
  const [zoneId, setZoneId] = useState<string>(DELIVERY_ZONES[0].id);
  const [discountCode, setDiscountCode] = useState<string>('');
  const [specialInstructions, setSpecialInstructions] = useState<string>(() => {
    try {
      return localStorage.getItem(NOTES_KEY) ?? '';
    } catch {
      return '';
    }
  });
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [quickViewProduct, setQuickViewProduct] = useState<Product | null>(null);
  const [reviews, setReviews] = useState<ProductReview[]>(INITIAL_REVIEWS);

  const [recentOrders, setRecentOrders] = useState<OrderRecord[]>(() => {
    try {
      const saved = localStorage.getItem(ORDERS_KEY);
      return saved ? (JSON.parse(saved) as OrderRecord[]) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(CART_KEY, JSON.stringify(items));
    } catch {
      // ignore storage quota errors
    }
  }, [items]);

  useEffect(() => {
    try {
      localStorage.setItem(NOTES_KEY, specialInstructions);
    } catch {
      // ignore storage quota errors
    }
  }, [specialInstructions]);

  useEffect(() => {
    fetch('/api/reviews')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && Array.isArray(data.reviews) && data.reviews.length > 0) {
          setReviews([...data.reviews, ...INITIAL_REVIEWS]);
        }
      })
      .catch(() => {
        // Keep seeded initial reviews
      });
  }, []);

  const summary = useMemo(
    () => calculateCartSummary(items, { fulfillment, zoneId, discountCode }),
    [items, fulfillment, zoneId, discountCode]
  );

  const addToCart = (incoming: Omit<CartItem, 'id'>) => {
    setItems((prev) => {
      const existingIdx = prev.findIndex(
        (item) =>
          item.productId === incoming.productId &&
          item.size === incoming.size &&
          item.flavour === incoming.flavour &&
          (item.decoration ?? '') === (incoming.decoration ?? '') &&
          (item.inscription ?? '') === (incoming.inscription ?? '')
      );
      if (existingIdx >= 0) {
        const next = [...prev];
        next[existingIdx] = {
          ...next[existingIdx],
          quantity: next[existingIdx].quantity + incoming.quantity,
        };
        return next;
      }
      return [
        ...prev,
        {
          ...incoming,
          id: `${incoming.productId}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        },
      ];
    });
    setIsCartOpen(true);
  };

  const updateQuantity = (id: string, quantity: number) => {
    if (quantity <= 0) {
      removeItem(id);
      return;
    }
    setItems((prev) => prev.map((item) => (item.id === id ? { ...item, quantity } : item)));
  };

  const removeItem = (id: string) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
  };

  const clearCart = () => {
    setItems([]);
    setDiscountCode('');
    setSpecialInstructions('');
  };

  const addReview = async (incoming: Omit<ProductReview, 'id' | 'date'>) => {
    const res = await fetch('/api/reviews', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(incoming),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Could not save review');
    }
    const { review } = await res.json();
    setReviews((prev) => [review, ...prev]);
  };

  const saveRecentOrder = (order: OrderRecord) => {
    setRecentOrders((prev) => {
      const next = [order, ...prev.filter((o) => o.orderNumber !== order.orderNumber)];
      try {
        localStorage.setItem(ORDERS_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  return (
    <StoreContext.Provider
      value={{
        theme,
        toggleTheme,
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
        addToCart,
        updateQuantity,
        removeItem,
        clearCart,
        isCartOpen,
        setIsCartOpen,
        isSearchOpen,
        setIsSearchOpen,
        quickViewProduct,
        setQuickViewProduct,
        reviews,
        addReview,
        recentOrders,
        saveRecentOrder,
      }}
    >
      {children}
    </StoreContext.Provider>
  );
}

export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used inside StoreProvider');
  return ctx;
}

export function usePageMeta(title: string, description?: string) {
  useEffect(() => {
    document.title = title;
    if (description) {
      const meta = document.querySelector('meta[name="description"]');
      if (meta) meta.setAttribute('content', description);
      const ogTitle = document.querySelector('meta[property="og:title"]');
      if (ogTitle) ogTitle.setAttribute('content', title);
      const ogDesc = document.querySelector('meta[property="og:description"]');
      if (ogDesc) ogDesc.setAttribute('content', description);
    }
  }, [title, description]);
}
