import { useEffect, useState } from "react";
import type { User as FirebaseUser } from "firebase/auth";
import { Check, Heart, LogIn, LogOut, MapPin, ShieldCheck, X } from "lucide-react";
import { STAY_PROPERTIES } from "../data/properties";
import { formatCurrency, type CurrencyCode } from "../utils/booking";
import type { BookingRecord } from "./PropertyDetailModal";

interface InfoDrawerProps {
  panel: "contact" | "host" | "account";
  user: FirebaseUser | null;
  currency: CurrencyCode;
  onClose: () => void;
  onOpenAuth: () => void;
  onSignOut: () => Promise<void>;
  favorites: string[];
  bookings: BookingRecord[];
  onCancelBooking: (propertyId: string) => void;
  onSelectProperty: (id: string) => void;
}

export default function InfoDrawer({
  panel,
  user,
  currency,
  onClose,
  onOpenAuth,
  onSignOut,
  favorites,
  bookings,
  onCancelBooking,
  onSelectProperty,
}: InfoDrawerProps) {
  const [name, setName] = useState(user?.displayName ?? "");
  const [email, setEmail] = useState(user?.email ?? "");
  const [message, setMessage] = useState("");
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    if (user?.displayName && !name) setName(user.displayName);
    if (user?.email && !email) setEmail(user.email);
  }, [user, name, email]);

  const favProperties = STAY_PROPERTIES.filter((p) => favorites.includes(p.id));

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !name.trim()) return;
    setSubmitted(true);
  };

  return (
    <div
      className="fixed inset-0 flex justify-end bg-black/35 backdrop-blur-[2px]"
      style={{ zIndex: 95 }}
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={
          panel === "contact"
            ? "Contact Modern Travel"
            : panel === "host"
              ? "Become a host"
              : "Account, Saved & Trips"
        }
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[420px] h-full bg-[#fdf0e7] text-[var(--ink)] p-7 overflow-y-auto shadow-2xl flex flex-col"
      >
        <div className="flex items-center justify-between pb-5 border-b border-[var(--ink)]/10">
          <h2 className="font-display text-[28px] leading-tight">
            {panel === "contact"
              ? "Contact Us"
              : panel === "host"
                ? "Become a Host"
                : "Your Bangkok Trips"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close panel"
            className="w-9 h-9 rounded-full bg-white/80 flex items-center justify-center hover:bg-white transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {panel === "account" ? (
          <div className="mt-6 space-y-6 flex-1">
            {/* Authenticated User Profile / Sign-In Prompt */}
            {user ? (
              <div className="rounded-2xl bg-white p-4 shadow-sm border border-[var(--ink)]/8 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  {user.photoURL ? (
                    <img
                      src={user.photoURL}
                      alt={user.displayName || "Profile"}
                      referrerPolicy="no-referrer"
                      className="w-11 h-11 rounded-full object-cover shrink-0 border border-[#f7d9c6]"
                    />
                  ) : (
                    <div className="w-11 h-11 rounded-full bg-[#f7d9c6] text-[var(--ink)] font-semibold flex items-center justify-center shrink-0">
                      {(user.displayName || user.email || "U")[0].toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="text-[14.5px] font-semibold text-[var(--ink)] truncate">
                      {user.displayName || "Traveler"}
                    </p>
                    <p className="text-[12px] text-[var(--ink-light)] truncate">{user.email}</p>
                    <p className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-[#186b40] font-medium">
                      <ShieldCheck size={12} /> Synced with Google
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onSignOut}
                  aria-label="Sign out"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[12px] font-medium border border-[var(--ink)]/15 text-[var(--ink-muted)] hover:text-[#b42318] hover:border-[#fecdca] transition-colors shrink-0"
                >
                  <LogOut size={13} />
                  <span>Sign out</span>
                </button>
              </div>
            ) : (
              <div className="rounded-2xl bg-white p-5 shadow-sm border border-[var(--ink)]/8 space-y-3">
                <div>
                  <p className="text-[15px] font-semibold text-[var(--ink)]">
                    Sign in to Modern Travel
                  </p>
                  <p className="mt-1 text-[12.5px] text-[var(--ink-muted)] leading-snug">
                    Sync your booked trips, favorites, and verified guest reviews securely across devices.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenAuth();
                  }}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-full bg-[var(--ink)] text-white text-[13.5px] font-medium hover:opacity-90 transition-opacity"
                >
                  <LogIn size={15} />
                  <span>Sign in with Google</span>
                </button>
              </div>
            )}

            <div>
              <h3 className="text-[13px] font-semibold uppercase tracking-[0.06em] text-[var(--ink-light)] mb-3">
                Booked Stays ({bookings.length})
              </h3>
              {bookings.length === 0 ? (
                <p className="text-[14px] text-[var(--ink-muted)]">
                  No reservations yet. Open any property to book your Bangkok stay.
                </p>
              ) : (
                <div className="space-y-3">
                  {bookings.map((rec) => {
                    const p = STAY_PROPERTIES.find((item) => item.id === rec.propertyId);
                    if (!p) return null;
                    return (
                      <div
                        key={rec.propertyId}
                        className="rounded-xl bg-white/95 p-3 shadow-sm border border-[var(--ink)]/5"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onSelectProperty(p.id);
                          }}
                          className="w-full text-left flex items-center gap-3"
                        >
                          <img
                            src={p.photo700}
                            alt={p.name}
                            className="w-14 h-14 rounded-lg object-cover shrink-0"
                          />
                          <div className="flex-1 min-w-0">
                            <p className="text-[14.5px] font-semibold truncate">{p.name}</p>
                            <p className="text-[12px] text-[var(--ink-light)] truncate flex items-center gap-1">
                              <MapPin size={11} />
                              {p.area}
                            </p>
                            <p className="text-[11.5px] text-[var(--ink-muted)] mt-0.5 tabular-nums">
                              Ref {rec.reference} · {rec.days ?? rec.nights ?? 1}{" "}
                              {(rec.days ?? rec.nights ?? 1) === 1 ? "day" : "days"} · {rec.guests} guests
                            </p>
                          </div>
                          <span className="text-[#1f8f54] text-[12px] font-semibold flex items-center gap-1 shrink-0">
                            <Check size={14} /> Booked
                          </span>
                        </button>
                        <div className="mt-2.5 pt-2 border-t border-[var(--ink)]/8 flex items-center justify-between text-[12.5px] tabular-nums">
                          <span className="font-semibold text-[var(--ink)]">
                            Total: {formatCurrency(rec.totalUsd, currency)}
                          </span>
                          <button
                            type="button"
                            onClick={() => onCancelBooking(rec.propertyId)}
                            className="text-[#b42318] font-medium hover:underline"
                          >
                            Cancel reservation
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div>
              <h3 className="text-[13px] font-semibold uppercase tracking-[0.06em] text-[var(--ink-light)] mb-3">
                Saved Favorites ({favProperties.length})
              </h3>
              {favProperties.length === 0 ? (
                <p className="text-[14px] text-[var(--ink-muted)]">
                  Tap the heart icon on any stay to save it here.
                </p>
              ) : (
                <div className="space-y-3">
                  {favProperties.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        onClose();
                        onSelectProperty(p.id);
                      }}
                      className="w-full text-left flex items-center gap-3 p-2.5 rounded-xl bg-white/90 hover:bg-white transition-colors"
                    >
                      <img
                        src={p.photo700}
                        alt={p.name}
                        className="w-14 h-14 rounded-lg object-cover shrink-0"
                      />
                      <div className="flex-1 min-w-0">
                        <p className="text-[14.5px] font-semibold truncate">{p.name}</p>
                        <p className="text-[12px] text-[var(--ink-light)] truncate tabular-nums">
                          {formatCurrency(p.price, currency)}/day · {p.area}
                        </p>
                      </div>
                      <Heart
                        size={15}
                        fill="var(--heart-red)"
                        color="var(--heart-red)"
                        className="shrink-0"
                      />
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="mt-6 flex-1">
            {submitted ? (
              <div className="rounded-2xl bg-white p-6 text-center space-y-3">
                <span className="w-12 h-12 rounded-full bg-[#1f8f54]/12 text-[#1f8f54] flex items-center justify-center mx-auto">
                  <Check size={24} />
                </span>
                <h3 className="font-display text-[24px]">Message received</h3>
                <p className="text-[14px] text-[var(--ink-muted)]">
                  Our Bangkok concierge team will reach out to {email} within one business day.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSubmitted(false);
                    onClose();
                  }}
                  className="mt-2 px-6 py-2.5 rounded-full bg-[var(--ink)] text-white text-[13.5px] font-medium"
                >
                  Done
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4">
                <p className="text-[14.5px] text-[var(--ink-muted)] leading-relaxed">
                  {panel === "contact"
                    ? "Planning a riverside stay, private longtail tour, or group villa retreat in Bangkok? Write to our local team."
                    : "Share your teak villa, riverfront residence, or boutique condo with travelers discovering Bangkok."}
                </p>

                <div>
                  <label htmlFor="drawer-name" className="block text-[13px] font-medium mb-1.5">
                    Full Name
                  </label>
                  <input
                    id="drawer-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Aarav Sharma"
                    className="w-full px-4 py-3 rounded-xl bg-white border border-[var(--ink)]/10 text-[14px] focus:border-[var(--ink)] focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="drawer-email" className="block text-[13px] font-medium mb-1.5">
                    Email Address
                  </label>
                  <input
                    id="drawer-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full px-4 py-3 rounded-xl bg-white border border-[var(--ink)]/10 text-[14px] focus:border-[var(--ink)] focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="drawer-message" className="block text-[13px] font-medium mb-1.5">
                    {panel === "contact" ? "How can we help?" : "Tell us about your property"}
                  </label>
                  <textarea
                    id="drawer-message"
                    rows={4}
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder={
                      panel === "contact"
                        ? "Travel dates, neighborhood preference, or questions..."
                        : "Neighborhood, number of bedrooms, river views..."
                    }
                    className="w-full px-4 py-3 rounded-xl bg-white border border-[var(--ink)]/10 text-[14px] focus:border-[var(--ink)] focus:outline-none resize-none"
                  />
                </div>

                <button
                  type="submit"
                  className="w-full py-3.5 rounded-full text-white text-[14.5px] font-semibold transition-all hover:brightness-105"
                  style={{ backgroundColor: "var(--orange)" }}
                >
                  {panel === "contact" ? "Send Message" : "Submit Listing Request"}
                </button>
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
