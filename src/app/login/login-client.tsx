"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { DemoAccountSwitcher } from "@/app/_components/demo-account-switcher";
import { loginCustomMember } from "@/lib/membership-storage";
import type { MembershipTier } from "@/lib/membership-types";

export function LoginClient() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("");
  const [city, setCity] = useState("");
  const [tier, setTier] = useState<Exclude<MembershipTier, "guest">>("free");
  const [error, setError] = useState("");

  const handleSubmit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (!name.trim() || !email.trim()) {
      setError("Mohon lengkapi nama lengkap dan alamat email Anda.");
      return;
    }
    setError("");
    loginCustomMember({ name, email, role, city, tier });
    router.push("/member");
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6 sm:py-16">
      <div className="grid gap-10 lg:grid-cols-12">
        <div className="space-y-5 lg:col-span-6">
          <div>
            <p className="text-xs font-semibold tracking-wider text-primary uppercase">
              Akses Cepat Demo
            </p>
            <h1 className="mt-2 text-3xl font-bold tracking-tight text-foreground">
              Masuk ke LingkarKarya Club
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              Pilih salah satu akun demo di bawah untuk menguji perbedaan akses
              paywall konten eksklusif, badge forum, dan dashboard anggota.
            </p>
          </div>

          <DemoAccountSwitcher
            onSwitched={(selectedTier) => {
              if (selectedTier !== "guest") {
                router.push("/member");
              }
            }}
          />
        </div>

        <div className="lg:col-span-6">
          <form
            onSubmit={handleSubmit}
            className="space-y-4 rounded-2xl border border-border bg-card p-6 sm:p-8"
          >
            <div>
              <h2 className="text-lg font-bold text-foreground">
                Buat profil anggota simulasi
              </h2>
              <p className="mt-1 text-xs text-muted-foreground">
                Data disimpan lokal di browser tanpa autentikasi backend.
              </p>
            </div>

            {error && (
              <p
                role="alert"
                className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive"
              >
                {error}
              </p>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="login-name"
                className="block text-xs font-semibold text-foreground"
              >
                Nama Lengkap *
              </label>
              <input
                id="login-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Contoh: Arif Rahman"
                className="w-full rounded-xl border border-input bg-background px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted-foreground/70"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="login-email"
                className="block text-xs font-semibold text-foreground"
              >
                Email *
              </label>
              <input
                id="login-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="arif@studio.id"
                className="w-full rounded-xl border border-input bg-background px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted-foreground/70"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label
                  htmlFor="login-role"
                  className="block text-xs font-semibold text-foreground"
                >
                  Peran / Usaha
                </label>
                <input
                  id="login-role"
                  type="text"
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                  placeholder="Founder Studio"
                  className="w-full rounded-xl border border-input bg-background px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted-foreground/70"
                />
              </div>
              <div className="space-y-1.5">
                <label
                  htmlFor="login-city"
                  className="block text-xs font-semibold text-foreground"
                >
                  Kota
                </label>
                <input
                  id="login-city"
                  type="text"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="Bandung"
                  className="w-full rounded-xl border border-input bg-background px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted-foreground/70"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="login-tier"
                className="block text-xs font-semibold text-foreground"
              >
                Pilih Status Keanggotaan Awal
              </label>
              <select
                id="login-tier"
                value={tier}
                onChange={(e) =>
                  setTier(e.target.value as Exclude<MembershipTier, "guest">)
                }
                className="w-full rounded-xl border border-input bg-background px-3.5 py-2.5 text-sm text-foreground"
              >
                <option value="free">Member Gratis</option>
                <option value="pro_monthly">Member Pro Bulanan</option>
                <option value="pro_yearly">Member Pro Tahunan</option>
              </select>
            </div>

            <button
              type="submit"
              className="w-full rounded-xl bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90"
            >
              Masuk &amp; Buka Dashboard
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
