import { useCallback, useEffect, useRef, useState } from "react";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  where,
} from "firebase/firestore";
import AuthModal from "./components/AuthModal";
import CustomCursor from "./components/CustomCursor";
import Footer from "./components/Footer";
import HeroSection from "./components/HeroSection";
import InfoDrawer from "./components/InfoDrawer";
import Navbar from "./components/Navbar";
import PropertyDetailModal, { type BookingRecord } from "./components/PropertyDetailModal";
import SearchBar from "./components/SearchBar";
import StaysSection from "./components/StaysSection";
import WorldDestinationsSection from "./components/WorldDestinationsSection";
import { useAuth } from "./contexts/AuthContext";
import { STAY_PROPERTIES, type StayProperty } from "./data/properties";
import { db, handleFirestoreError, OperationType } from "./lib/firebase";
import {
  easeInOutCubic,
  generateBookingRef,
  toDateKey,
  type CurrencyCode,
} from "./utils/booking";
import type { GuestReview } from "./utils/reviews";

interface FlightState {
  photo: string;
  from: DOMRect;
  to: DOMRect | null;
  progress: number;
}

const FLIGHT_DURATION_MS = 900;
const FAV_KEY = "modern_travel_favorites_v1";
const BOOKINGS_KEY = "modern_travel_bookings_v1";
const CURRENCY_KEY = "modern_travel_currency_v1";
const REVIEWS_KEY = "modern_travel_reviews_v1";
const HELPFUL_KEY = "modern_travel_helpful_reviews_v1";

function loadStringArray(key: string): string[] {
  try {
    const raw = localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function loadBookings(): BookingRecord[] {
  try {
    const raw = localStorage.getItem(BOOKINGS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function loadCurrency(): CurrencyCode {
  try {
    const raw = localStorage.getItem(CURRENCY_KEY);
    return raw === "USD" ? "USD" : "INR";
  } catch {
    return "INR";
  }
}

function loadReviews(): GuestReview[] {
  try {
    const raw = localStorage.getItem(REVIEWS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export default function App() {
  const {
    user,
    authReady,
    signingIn,
    authError,
    signInWithGoogle,
    signOutUser,
    clearAuthError,
    updateUserCurrency,
  } = useAuth();

  const [activeSlide, setActiveSlide] = useState(0);
  const [scrollY, setScrollY] = useState(0);
  const [viewportH, setViewportH] = useState(() =>
    typeof window !== "undefined" ? window.innerHeight : 900
  );

  // Currency (defaults to Indian Rupees ₹)
  const [currency, setCurrency] = useState<CurrencyCode>(loadCurrency);

  // Search state
  const [destination, setDestination] = useState("Bangkok");
  const [checkIn, setCheckIn] = useState<Date | null>(null);
  const [checkOut, setCheckOut] = useState<Date | null>(null);
  const [adults, setAdults] = useState(2);
  const [childrenCount, setChildrenCount] = useState(0);

  // User persisted state
  const [favorites, setFavorites] = useState<string[]>(() => loadStringArray(FAV_KEY));
  const [bookings, setBookings] = useState<BookingRecord[]>(loadBookings);
  const [userReviews, setUserReviews] = useState<GuestReview[]>(loadReviews);
  const [cloudReviews, setCloudReviews] = useState<GuestReview[]>([]);
  const [helpfulReviewIds, setHelpfulReviewIds] = useState<string[]>(() =>
    loadStringArray(HELPFUL_KEY)
  );

  // Detail modal & shared-element flight
  const [selectedProperty, setSelectedProperty] = useState<StayProperty | null>(null);
  const [flight, setFlight] = useState<FlightState | null>(null);
  const [flightLanded, setFlightLanded] = useState(true);
  const flightRafRef = useRef<number | null>(null);

  // Side drawer & Auth modal
  const [activePanel, setActivePanel] = useState<"contact" | "host" | "account" | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);

  const isVerifiedSignedIn = Boolean(user && user.emailVerified);

  // Load owner-scoped data from Firestore when authenticated
  useEffect(() => {
    if (!authReady || !user || !user.emailVerified) return;
    let cancelled = false;

    const loadCloudAccountData = async () => {
      const uid = user.uid;
      try {
        const profileRef = doc(db, "users", uid);
        const profileSnap = await getDoc(profileRef);
        if (!cancelled && profileSnap.exists()) {
          const cur = profileSnap.data()?.currency;
          if (cur === "INR" || cur === "USD") {
            setCurrency(cur);
          }
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, `users/${uid}`);
      }

      try {
        const favQ = query(
          collection(db, "users", uid, "favorites"),
          where("ownerId", "==", uid),
          limit(50)
        );
        const favSnap = await getDocs(favQ);
        if (!cancelled) {
          setFavorites(favSnap.docs.map((d) => String(d.data().propertyId)));
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, `users/${uid}/favorites`);
      }

      try {
        const bookQ = query(
          collection(db, "users", uid, "bookings"),
          where("ownerId", "==", uid),
          limit(50)
        );
        const bookSnap = await getDocs(bookQ);
        if (!cancelled) {
          setBookings(
            bookSnap.docs.map((d) => {
              const data = d.data();
              return {
                propertyId: String(data.propertyId),
                reference: String(data.reference),
                checkInIso: String(data.checkInIso),
                checkOutIso: String(data.checkOutIso),
                guests: Number(data.guests),
                days: Number(data.days),
                totalUsd: Number(data.totalUsd),
                promoCode: data.promoCode ? String(data.promoCode) : undefined,
              };
            })
          );
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, `users/${uid}/bookings`);
      }

      try {
        const helpQ = query(
          collection(db, "users", uid, "helpful"),
          where("ownerId", "==", uid),
          limit(100)
        );
        const helpSnap = await getDocs(helpQ);
        if (!cancelled) {
          setHelpfulReviewIds(helpSnap.docs.map((d) => String(d.data().reviewId)));
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, `users/${uid}/helpful`);
      }
    };

    loadCloudAccountData().catch(() => {
      // Structured errors logged by handleFirestoreError
    });

    return () => {
      cancelled = true;
    };
  }, [authReady, user]);

  // Load public non-PII guest reviews for the opened property
  useEffect(() => {
    if (!selectedProperty) return;
    let cancelled = false;

    const loadPropertyReviews = async () => {
      try {
        const revQ = query(
          collection(db, "reviews"),
          where("propertyId", "==", selectedProperty.id),
          limit(50)
        );
        const snap = await getDocs(revQ);
        if (!cancelled) {
          const fetched: GuestReview[] = snap.docs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              propertyId: String(data.propertyId),
              authorName: String(data.authorName),
              authorCountry: String(data.authorCountry),
              authorAvatar: data.authorAvatar ? String(data.authorAvatar) : undefined,
              rating: Number(data.rating),
              title: String(data.title),
              comment: String(data.comment),
              dateIso: String(data.dateIso),
              stayType: String(data.stayType),
              verifiedStay: Boolean(data.verifiedStay),
              photos: [],
              helpfulCount: 0,
            };
          });
          setCloudReviews(fetched);
        }
      } catch {
        // Gracefully fall back to seeded + local reviews if offline
      }
    };

    loadPropertyReviews();
    return () => {
      cancelled = true;
    };
  }, [selectedProperty]);

  useEffect(() => {
    localStorage.setItem(FAV_KEY, JSON.stringify(favorites));
  }, [favorites]);

  useEffect(() => {
    localStorage.setItem(BOOKINGS_KEY, JSON.stringify(bookings));
  }, [bookings]);

  useEffect(() => {
    localStorage.setItem(CURRENCY_KEY, currency);
  }, [currency]);

  useEffect(() => {
    try {
      localStorage.setItem(REVIEWS_KEY, JSON.stringify(userReviews));
    } catch {
      // Ignore storage quota errors if large photo data URLs are uploaded
    }
  }, [userReviews]);

  useEffect(() => {
    localStorage.setItem(HELPFUL_KEY, JSON.stringify(helpfulReviewIds));
  }, [helpfulReviewIds]);

  // Track scroll & viewport for hero choreography and navbar solid transition
  useEffect(() => {
    let ticking = false;
    const onScroll = () => {
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(() => {
          setScrollY(window.scrollY);
          ticking = false;
        });
      }
    };
    const onResize = () => setViewportH(window.innerHeight);

    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onResize, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onResize);
    };
  }, []);

  useEffect(() => {
    if (selectedProperty) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [selectedProperty]);

  useEffect(() => {
    return () => {
      if (flightRafRef.current) cancelAnimationFrame(flightRafRef.current);
    };
  }, []);

  const handleCurrencyChange = useCallback(
    (next: CurrencyCode) => {
      setCurrency(next);
      if (isVerifiedSignedIn) {
        updateUserCurrency(next).catch(() => {});
      }
    },
    [isVerifiedSignedIn, updateUserCurrency]
  );

  const handleToggleFavorite = useCallback(
    (id: string) => {
      const willAdd = !favorites.includes(id);
      setFavorites((prev) =>
        willAdd ? [...prev, id] : prev.filter((item) => item !== id)
      );
      if (user && user.emailVerified) {
        const ref = doc(db, "users", user.uid, "favorites", id);
        if (willAdd) {
          setDoc(ref, {
            ownerId: user.uid,
            propertyId: id,
            createdAt: serverTimestamp(),
          }).catch((err) => {
            handleFirestoreError(err, OperationType.CREATE, `users/${user.uid}/favorites/${id}`);
          });
        } else {
          deleteDoc(ref).catch((err) => {
            handleFirestoreError(err, OperationType.DELETE, `users/${user.uid}/favorites/${id}`);
          });
        }
      }
    },
    [favorites, user]
  );

  const handleBookProperty = useCallback(
    (payload: {
      propertyId: string;
      checkIn: Date;
      checkOut: Date;
      guests: number;
      days: number;
      totalUsd: number;
      promoCode?: string;
    }) => {
      const record: BookingRecord = {
        propertyId: payload.propertyId,
        reference: generateBookingRef(payload.propertyId),
        checkInIso: toDateKey(payload.checkIn),
        checkOutIso: toDateKey(payload.checkOut),
        guests: payload.guests,
        days: payload.days,
        totalUsd: payload.totalUsd,
        promoCode: payload.promoCode,
      };
      setBookings((prev) => [
        ...prev.filter((b) => b.propertyId !== payload.propertyId),
        record,
      ]);
      if (user && user.emailVerified) {
        const ref = doc(db, "users", user.uid, "bookings", payload.propertyId);
        setDoc(ref, {
          ownerId: user.uid,
          propertyId: payload.propertyId,
          reference: record.reference,
          checkInIso: record.checkInIso,
          checkOutIso: record.checkOutIso,
          guests: record.guests,
          days: record.days ?? 1,
          totalUsd: record.totalUsd,
          promoCode: (record.promoCode || "").slice(0, 32),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }).catch((err) => {
          handleFirestoreError(
            err,
            OperationType.CREATE,
            `users/${user.uid}/bookings/${payload.propertyId}`
          );
        });
      }
    },
    [user]
  );

  const handleCancelBooking = useCallback(
    (propertyId: string) => {
      setBookings((prev) => prev.filter((b) => b.propertyId !== propertyId));
      if (user && user.emailVerified) {
        const ref = doc(db, "users", user.uid, "bookings", propertyId);
        deleteDoc(ref).catch((err) => {
          handleFirestoreError(
            err,
            OperationType.DELETE,
            `users/${user.uid}/bookings/${propertyId}`
          );
        });
      }
    },
    [user]
  );

  const handleAddReview = useCallback(
    (payload: Omit<GuestReview, "id" | "dateIso" | "helpfulCount" | "verifiedStay">) => {
      const verifiedStay = bookings.some((b) => b.propertyId === payload.propertyId);
      const id = `rev-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const dateIso = toDateKey(new Date());
      const newReview: GuestReview = {
        ...payload,
        id,
        dateIso,
        helpfulCount: 0,
        verifiedStay,
      };
      setUserReviews((prev) => [newReview, ...prev]);

      // Persist non-PII review metadata in Firestore for signed-in verified users
      if (user && user.emailVerified) {
        const ref = doc(db, "reviews", id);
        setDoc(ref, {
          authorUid: user.uid,
          propertyId: payload.propertyId.slice(0, 64),
          authorName: payload.authorName.trim().slice(0, 80),
          authorCountry: payload.authorCountry.trim().slice(0, 80),
          authorAvatar: (user.photoURL || "").slice(0, 1024),
          rating: Math.max(1, Math.min(5, Math.round(payload.rating))),
          title: payload.title.trim().slice(0, 120),
          comment: payload.comment.trim().slice(0, 2000),
          stayType: payload.stayType.trim().slice(0, 40),
          dateIso,
          verifiedStay,
          createdAt: serverTimestamp(),
        }).catch((err) => {
          handleFirestoreError(err, OperationType.CREATE, `reviews/${id}`);
        });
      }
    },
    [bookings, user]
  );

  const handleToggleHelpful = useCallback(
    (reviewId: string) => {
      const willAdd = !helpfulReviewIds.includes(reviewId);
      setHelpfulReviewIds((prev) =>
        willAdd ? [...prev, reviewId] : prev.filter((id) => id !== reviewId)
      );
      if (user && user.emailVerified) {
        const ref = doc(db, "users", user.uid, "helpful", reviewId);
        if (willAdd) {
          setDoc(ref, {
            ownerId: user.uid,
            reviewId,
            createdAt: serverTimestamp(),
          }).catch((err) => {
            handleFirestoreError(
              err,
              OperationType.CREATE,
              `users/${user.uid}/helpful/${reviewId}`
            );
          });
        } else {
          deleteDoc(ref).catch((err) => {
            handleFirestoreError(
              err,
              OperationType.DELETE,
              `users/${user.uid}/helpful/${reviewId}`
            );
          });
        }
      }
    },
    [helpfulReviewIds, user]
  );

  const startFlightAnimation = useCallback((fromRect: DOMRect, toRect: DOMRect) => {
    if (flightRafRef.current) cancelAnimationFrame(flightRafRef.current);
    const startTime = performance.now();

    const step = (now: number) => {
      const t = Math.min(1, (now - startTime) / FLIGHT_DURATION_MS);
      const eased = easeInOutCubic(t);
      setFlight((prev) => (prev ? { ...prev, to: toRect, progress: eased } : null));
      if (t < 1) {
        flightRafRef.current = requestAnimationFrame(step);
      } else {
        setFlightLanded(true);
        setFlight(null);
        flightRafRef.current = null;
      }
    };

    flightRafRef.current = requestAnimationFrame(step);
  }, []);

  const handleOpenProperty = useCallback((property: StayProperty, cardRect: DOMRect) => {
    setFlightLanded(false);
    setFlight({
      photo: property.photo700,
      from: cardRect,
      to: null,
      progress: 0,
    });
    setSelectedProperty(property);
  }, []);

  const handleMeasureMainImage = useCallback(
    (targetRect: DOMRect) => {
      setFlight((prev) => {
        if (!prev) {
          setFlightLanded(true);
          return null;
        }
        startFlightAnimation(prev.from, targetRect);
        return { ...prev, to: targetRect };
      });
    },
    [startFlightAnimation]
  );

  const handleCloseDetail = useCallback(() => {
    if (flightRafRef.current) {
      cancelAnimationFrame(flightRafRef.current);
      flightRafRef.current = null;
    }
    setFlight(null);
    setFlightLanded(true);
    setSelectedProperty(null);
  }, []);

  const handleGoHome = useCallback(() => {
    handleCloseDetail();
    setActivePanel(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [handleCloseDetail]);

  const handleScrollToStays = useCallback(() => {
    handleCloseDetail();
    setActivePanel(null);
    const el = document.getElementById("stays");
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [handleCloseDetail]);

  const handleJumpToSlide = useCallback(
    (slideIndex: number) => {
      handleCloseDetail();
      setActivePanel(null);
      setActiveSlide(slideIndex);
      window.scrollTo({ top: 0, behavior: "smooth" });
    },
    [handleCloseDetail]
  );

  const navSolid = Boolean(selectedProperty) || scrollY > viewportH * 0.3;

  const flightStyle: React.CSSProperties | null =
    flight && flight.to
      ? (() => {
          const p = flight.progress;
          const left = flight.from.left + (flight.to.left - flight.from.left) * p;
          const top = flight.from.top + (flight.to.top - flight.from.top) * p;
          const width = flight.from.width + (flight.to.width - flight.from.width) * p;
          const height = flight.from.height + (flight.to.height - flight.from.height) * p;
          const radius = 12 + (10 - 12) * p;
          return {
            position: "fixed",
            left: `${left}px`,
            top: `${top}px`,
            width: `${width}px`,
            height: `${height}px`,
            borderRadius: `${radius}px`,
            overflow: "hidden",
            zIndex: 70,
            pointerEvents: "none",
            boxShadow: `0 ${12 + 12 * (1 - p)}px ${30 + 20 * (1 - p)}px rgba(90, 50, 40, ${
              0.22 * (1 - p * 0.4)
            })`,
            willChange: "left, top, width, height",
          };
        })()
      : null;

  return (
    <div className="min-h-screen w-full overflow-x-hidden relative">
      <CustomCursor />

      <Navbar
        solid={navSolid}
        user={user}
        currency={currency}
        onCurrencyChange={handleCurrencyChange}
        onGoHome={handleGoHome}
        onScrollToStays={handleScrollToStays}
        onJumpToSlide={handleJumpToSlide}
        onOpenPanel={setActivePanel}
        onOpenAuth={() => setAuthModalOpen(true)}
        bookingsCount={bookings.length}
        favoritesCount={favorites.length}
      />

      <main>
        <HeroSection
          activeSlide={activeSlide}
          onChangeSlide={setActiveSlide}
          scrollY={scrollY}
          searchBarSlot={
            <SearchBar
              destination={destination}
              onDestinationChange={setDestination}
              checkIn={checkIn}
              checkOut={checkOut}
              onDatesChange={(ci, co) => {
                setCheckIn(ci);
                setCheckOut(co);
              }}
              adults={adults}
              childrenCount={childrenCount}
              onGuestsChange={(a, c) => {
                setAdults(a);
                setChildrenCount(c);
              }}
              onSubmitSearch={handleScrollToStays}
            />
          }
        />

        <StaysSection
          properties={STAY_PROPERTIES}
          currency={currency}
          favorites={favorites}
          onToggleFavorite={handleToggleFavorite}
          onOpenProperty={handleOpenProperty}
          activeDestination={destination}
          onResetDestination={() => setDestination("Bangkok")}
        />

        <WorldDestinationsSection
          activeDestination={destination}
          onSelectDestination={(countryName) => {
            setDestination(countryName);
            const el = document.getElementById("stays");
            if (el) {
              el.scrollIntoView({ behavior: "smooth", block: "start" });
            }
          }}
        />
      </main>

      <Footer
        onGoHome={handleGoHome}
        onScrollToStays={handleScrollToStays}
        onOpenPanel={setActivePanel}
      />

      {selectedProperty && (
        <PropertyDetailModal
          property={selectedProperty}
          currency={currency}
          isFavorite={favorites.includes(selectedProperty.id)}
          bookingRecord={bookings.find((b) => b.propertyId === selectedProperty.id)}
          checkIn={checkIn}
          checkOut={checkOut}
          adults={adults}
          childrenCount={childrenCount}
          favorites={favorites}
          flightLanded={flightLanded}
          onMeasureMainImage={handleMeasureMainImage}
          onClose={handleCloseDetail}
          onToggleFavorite={handleToggleFavorite}
          onBook={handleBookProperty}
          onCancelBooking={handleCancelBooking}
          onDatesChange={(ci, co) => {
            setCheckIn(ci);
            setCheckOut(co);
          }}
          onGuestsChange={(a, c) => {
            setAdults(a);
            setChildrenCount(c);
          }}
          onOpenSimilar={(sim, rect) => handleOpenProperty(sim, rect)}
          userReviews={[
            ...userReviews,
            ...cloudReviews.filter((cr) => !userReviews.some((ur) => ur.id === cr.id)),
          ]}
          helpfulReviewIds={helpfulReviewIds}
          onAddReview={handleAddReview}
          onToggleHelpful={handleToggleHelpful}
        />
      )}

      {flight && flightStyle && (
        <div aria-hidden="true" style={flightStyle}>
          <img src={flight.photo} alt="" className="w-full h-full object-cover" />
        </div>
      )}

      {activePanel && (
        <InfoDrawer
          panel={activePanel}
          user={user}
          currency={currency}
          onClose={() => setActivePanel(null)}
          onOpenAuth={() => setAuthModalOpen(true)}
          onSignOut={async () => {
            await signOutUser();
            setActivePanel(null);
          }}
          favorites={favorites}
          bookings={bookings}
          onCancelBooking={handleCancelBooking}
          onSelectProperty={(id) => {
            const prop = STAY_PROPERTIES.find((p) => p.id === id);
            if (prop) {
              setFlightLanded(true);
              setSelectedProperty(prop);
            }
          }}
        />
      )}

      <AuthModal
        open={authModalOpen}
        signingIn={signingIn}
        errorMessage={authError}
        onClose={() => setAuthModalOpen(false)}
        onGoogleSignIn={signInWithGoogle}
        onClearError={clearAuthError}
      />
    </div>
  );
}
