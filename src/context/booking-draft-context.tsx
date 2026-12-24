import {
  createContext,
  useCallback,
  useContext,
  useState,
  type ReactNode,
} from 'react';

import type {
  BookingDraft,
  Customer,
  OrderItem,
  PendingDish,
} from '@/types/models';

export type AssignTableInput = {
  date: string;
  time: string;
  guests: number;
  tableId: string;
  tableNumber: number;
  preOrderAllowed: boolean;
};

export type BookingDraftContextValue = {
  draft: BookingDraft | null;
  pendingDish: PendingDish | null;
  lineItemCount: number;
  addDish: (menuItemId: string, quantity: number) => void;
  setItemQuantity: (menuItemId: string, quantity: number) => void;
  assignTable: (details: AssignTableInput) => void;
  updateCustomer: (field: keyof Customer, value: string) => void;
  setNotes: (notes: string) => void;
  queuePendingDish: (dish: PendingDish) => void;
  resetDraft: () => void;
};

const BookingDraftContext = createContext<BookingDraftContextValue | null>(
  null,
);

function addToItems(
  items: OrderItem[],
  menuItemId: string,
  quantity: number,
): OrderItem[] {
  if (quantity < 1) {
    return items;
  }

  const existing = items.find((item) => item.menuItemId === menuItemId);

  if (existing !== undefined) {
    return items.map((item) =>
      item.menuItemId === menuItemId
        ? { ...item, quantity: item.quantity + quantity }
        : item,
    );
  }

  return [
    ...items,
    { id: `item-${menuItemId}`, menuItemId, quantity },
  ];
}

function changeItemQuantity(
  items: OrderItem[],
  menuItemId: string,
  quantity: number,
): OrderItem[] {
  if (quantity < 1) {
    return items.filter((item) => item.menuItemId !== menuItemId);
  }

  return items.map((item) =>
    item.menuItemId === menuItemId ? { ...item, quantity } : item,
  );
}

type BookingDraftProviderProps = {
  children: ReactNode;
};

// Holds the in-memory booking draft while the guest moves between Book a
// table, Menu, Dish details, Pre-order and Booking confirmed. Leaving the
// confirmation screen resets it.
export function BookingDraftProvider({ children }: BookingDraftProviderProps) {
  const [draft, setDraft] = useState<BookingDraft | null>(null);
  const [pendingDish, setPendingDish] = useState<PendingDish | null>(null);

  function addDish(menuItemId: string, quantity: number) {
    if (quantity < 1) {
      return;
    }

    setDraft((current) => {
      if (current === null) {
        return current;
      }

      return {
        ...current,
        items: addToItems(current.items, menuItemId, quantity),
      };
    });
  }

  function setItemQuantity(menuItemId: string, quantity: number) {
    setDraft((current) => {
      if (current === null) {
        return current;
      }

      return {
        ...current,
        items: changeItemQuantity(current.items, menuItemId, quantity),
      };
    });
  }

  function assignTable(details: AssignTableInput) {
    const canAddPending =
      details.preOrderAllowed &&
      pendingDish !== null &&
      pendingDish.quantity > 0;

    setDraft((current) => {
      const base: BookingDraft =
        current !== null
          ? current
          : {
              date: details.date,
              time: details.time,
              guests: details.guests,
              tableId: details.tableId,
              tableNumber: details.tableNumber,
              items: [],
              customer: { name: '', phone: '' },
              notes: '',
            };

      let items = base.items;

      if (canAddPending && pendingDish !== null) {
        items = addToItems(items, pendingDish.menuItemId, pendingDish.quantity);
      }

      return {
        ...base,
        date: details.date,
        time: details.time,
        guests: details.guests,
        tableId: details.tableId,
        tableNumber: details.tableNumber,
        items,
      };
    });

    if (pendingDish !== null) {
      // The pending dish is either added above or dropped because pre-order is
      // closed for this slot, so it must never be added twice later.
      setPendingDish(null);
    }
  }

  function updateCustomer(field: keyof Customer, value: string) {
    setDraft((current) => {
      if (current === null) {
        return current;
      }

      return {
        ...current,
        customer: { ...current.customer, [field]: value },
      };
    });
  }

  function setNotes(notes: string) {
    setDraft((current) => {
      if (current === null) {
        return current;
      }

      return { ...current, notes };
    });
  }

  function queuePendingDish(dish: PendingDish) {
    setPendingDish(dish);
  }

  // Stable identity so the confirmation screen can safely reset it on blur.
  const resetDraft = useCallback(() => {
    setDraft(null);
    setPendingDish(null);
  }, []);

  const lineItemCount = draft !== null ? draft.items.length : 0;

  return (
    <BookingDraftContext.Provider
      value={{
        draft,
        pendingDish,
        lineItemCount,
        addDish,
        setItemQuantity,
        assignTable,
        updateCustomer,
        setNotes,
        queuePendingDish,
        resetDraft,
      }}
    >
      {children}
    </BookingDraftContext.Provider>
  );
}

export function useBookingDraft(): BookingDraftContextValue {
  const value = useContext(BookingDraftContext);

  if (value === null) {
    throw new Error(
      'useBookingDraft must be used inside BookingDraftProvider',
    );
  }

  return value;
}
