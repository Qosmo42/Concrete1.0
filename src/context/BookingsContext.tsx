import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useContext, useEffect, useState } from 'react';

import { Booking } from '@/models/types';

const STORAGE_KEY = '@silk_road_kitchen/bookings_v1';

interface BookingsContextValue {
  bookings: Booking[];
  isLoaded: boolean;
  addBooking: (booking: Booking) => void;
  cancelBooking: (bookingId: string) => void;
  getBookingById: (bookingId: string) => Booking | undefined;
}

const BookingsContext = createContext<BookingsContextValue | undefined>(
  undefined
);

export function BookingsProvider({ children }: { children: React.ReactNode }) {
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [isLoaded, setIsLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(STORAGE_KEY)
      .then((raw) => {
        if (!active) return;
        if (raw) {
          const parsed = JSON.parse(raw) as Booking[];
          if (Array.isArray(parsed)) {
            setBookings(parsed);
          }
        }
      })
      .catch((err) => {
        console.warn('Could not load saved bookings:', err);
      })
      .finally(() => {
        if (active) setIsLoaded(true);
      });

    return () => {
      active = false;
    };
  }, []);

  const persist = (nextBookings: Booking[]) => {
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(nextBookings)).catch(
      (err) => {
        console.warn('Could not save bookings:', err);
      }
    );
  };

  const addBooking = (booking: Booking) => {
    setBookings((prev) => {
      const next = [booking, ...prev];
      persist(next);
      return next;
    });
  };

  const cancelBooking = (bookingId: string) => {
    setBookings((prev) => {
      const next: Booking[] = prev.map((b) =>
        b.id === bookingId ? { ...b, status: 'cancelled' } : b
      );
      persist(next);
      return next;
    });
  };

  const getBookingById = (bookingId: string) => {
    return bookings.find((b) => b.id === bookingId);
  };

  return (
    <BookingsContext.Provider
      value={{
        bookings,
        isLoaded,
        addBooking,
        cancelBooking,
        getBookingById,
      }}
    >
      {children}
    </BookingsContext.Provider>
  );
}

export function useBookings(): BookingsContextValue {
  const ctx = useContext(BookingsContext);
  if (!ctx) {
    throw new Error('useBookings must be used inside BookingsProvider');
  }
  return ctx;
}
