"use client";

import { createContext, useCallback, useContext, useMemo, useReducer } from "react";
import { MAX_MINOR_UNITS } from "@/lib/currency";

export const CartContext = createContext(null);

function cartFits(items) {
  let subtotal = 0;
  for (const item of items) {
    if (
      !Number.isSafeInteger(item.quantity) ||
      item.quantity < 1 ||
      !Number.isSafeInteger(item.unitPriceMinor) ||
      item.unitPriceMinor < 0 ||
      item.unitPriceMinor > Math.floor(MAX_MINOR_UNITS / item.quantity)
    ) return false;
    const lineTotal = item.unitPriceMinor * item.quantity;
    if (subtotal > MAX_MINOR_UNITS - lineTotal) return false;
    subtotal += lineTotal;
  }
  return true;
}

export function cartReducer(state, action) {
  switch (action.type) {
    case "ADD_PRODUCT": {
      const { productId, availableStock, isActive } = action.product;
      if (!isActive || !Number.isSafeInteger(availableStock) || availableStock <= 0) return state;
      const existing = state.items.find((item) => item.productId === productId);
      if (!existing) {
        const items = [...state.items, { ...action.product, quantity: 1 }];
        return cartFits(items) ? { items } : state;
      }
      const quantity = Math.min(existing.quantity + 1, availableStock);
      const items = state.items.map((item) =>
          item.productId === productId ? { ...item, ...action.product, quantity } : item,
        );
      return cartFits(items) ? { items } : state;
    }
    case "INCREASE": {
      const items = state.items.map((item) =>
          item.productId === action.productId && item.quantity < item.availableStock
            ? { ...item, quantity: item.quantity + 1 }
            : item,
        );
      return cartFits(items) ? { items } : state;
    }
    case "DECREASE": {
      return {
        items: state.items.map((item) =>
          item.productId === action.productId && item.quantity > 1
            ? { ...item, quantity: item.quantity - 1 }
            : item,
        ),
      };
    }
    case "SET_QUANTITY": {
      const { productId, quantity } = action;
      const items = state.items.map((item) =>
          item.productId === productId &&
          Number.isSafeInteger(quantity) &&
          quantity > 0 &&
          quantity <= item.availableStock
            ? { ...item, quantity }
            : item,
        );
      return cartFits(items) ? { items } : state;
    }
    case "REMOVE_PRODUCT":
      return { items: state.items.filter((item) => item.productId !== action.productId) };
    case "CLEAR":
      return state.items.length ? { items: [] } : state;
    case "RECONCILE_STOCK": {
      const latest = new Map(action.products.map((product) => [product.id, product]));
      let subtotal = 0;
      const items = state.items.flatMap((item) => {
        const product = latest.get(item.productId);
        if (
          !product ||
          !product.isActive ||
          !Number.isSafeInteger(product.stockQuantity) ||
          product.stockQuantity < 1
        ) return [];
        if (!Number.isSafeInteger(product.priceMinor) || product.priceMinor < 0) return [];
        const remaining = MAX_MINOR_UNITS - subtotal;
        const maxQuantityByValue = product.priceMinor
          ? Math.floor(remaining / product.priceMinor)
          : product.stockQuantity;
        const quantity = Math.min(item.quantity, product.stockQuantity, maxQuantityByValue);
        if (quantity < 1) return [];
        subtotal += product.priceMinor * quantity;
        return [{
          ...item,
          availableStock: product.stockQuantity,
          unitPriceMinor: product.priceMinor,
          quantity,
        }];
      });
      return { items };
    }
    default:
      return state;
  }
}

export function toCartProduct(product) {
  return {
    productId: product.id,
    name: product.name,
    nameAr: product.nameAr,
    sku: product.sku,
    unitPriceMinor: product.priceMinor,
    availableStock: product.stockQuantity,
    isActive: product.isActive,
  };
}

export function CartProvider({ children }) {
  const [state, dispatch] = useReducer(cartReducer, { items: [] });
  const addProduct = useCallback((product) => dispatch({ type: "ADD_PRODUCT", product: toCartProduct(product) }), []);
  const increase = useCallback((productId) => dispatch({ type: "INCREASE", productId }), []);
  const decrease = useCallback((productId) => dispatch({ type: "DECREASE", productId }), []);
  const setQuantity = useCallback((productId, quantity) => dispatch({ type: "SET_QUANTITY", productId, quantity }), []);
  const removeProduct = useCallback((productId) => dispatch({ type: "REMOVE_PRODUCT", productId }), []);
  const clearCart = useCallback(() => dispatch({ type: "CLEAR" }), []);
  const reconcileStock = useCallback((products) => dispatch({ type: "RECONCILE_STOCK", products }), []);

  const value = useMemo(
    () => ({
      items: state.items,
      addProduct,
      increase,
      decrease,
      setQuantity,
      removeProduct,
      clearCart,
      reconcileStock,
    }),
    [state.items, addProduct, increase, decrease, setQuantity, removeProduct, clearCart, reconcileStock],
  );
  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const value = useContext(CartContext);
  if (!value) throw new Error("useCart must be used within CartProvider.");
  return value;
}
