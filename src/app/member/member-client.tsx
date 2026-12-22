"use client";

import Image from "next/image";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { useAuthSession, useForumState } from "@/app/_hooks/use-membership";
import {
  contentsData,
  formatDateId,
  getTierLabel,
  isProTier,
  membersData,
} from "@/lib/membership";
import {
  switchDemoAccount,
  updateMemberProfile,
} from "@/lib/membership-storage";
import { DemoAccountSwitcher } from "@/app/_components/demo-account-switcher";
import { MemberBadge } from "@/app/_components/member-badge";
import {
  BookmarkIcon,
  CrownIcon,
  LogOutIcon,
  MessageSquareIcon,
} from "@/app/_components/icons";

export function MemberDashboardClient() {
  const session = useAuthSession();
  const forumState = useForumState();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(session.name);
  const [role, setRole] = useState(session.role);
  const [city, setCity] = useState(session.city);
  const [bio, setBio] = useState(session.bio);
  const [savedToast, setSavedToast] = useState(false);

  const savedItems = contentsData.filter((c) =>
    session.savedContentIds.includes(c.id)
  );
  const myThreads = forumState.threads.filter(
    (t) => t.authorId === session.memberId
  );
  const myReplies = forumState.replies.filter(
    (r) => r.authorId === session.memberId
  );

  const handleOpenEdit = (): void => {
    setName(session.name);
    setRole(session.role);
    setCity(session.city);
    setBio(session.bio);
    setEditing(true);
    setSavedToast(false);
  };

  const handleSaveProfile = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    updateMemberProfile({ name, role, city, bio });
    setEditing(false);
    setSavedToast(true);
  };

  return (
    <div className="mx-auto max-w-6xl space-y-10 px-4 py-12 sm:px-6">
      <div className="flex flex-wrap items-start justify-between gap-6 rounded-2xl border border-border bg-card p-6 sm:p-8">
        <div className="flex flex-wrap items-center gap-5">
          <Image
            src={session.avatar}
            alt={session.name}
            width={72}
            height={72}
            className="h-18 w-18 rounded-full border border-border object-cover"
          />
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-bold tracking-tight text-foreground">
                {session.name}
              </h1>
              <MemberBadge tier={session.tier} isMentor={session.isMentor} />
            </div>
            <p className="text-sm text-muted-foreground">
              {session.role} · {session.city}
            </p>
            <p className="max-w-xl text-sm text-foreground/85">{session.bio}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {session.tier !== "guest" && (
            <>
              <button
                type="button"
                onClick={handleOpenEdit}
                className="rounded-xl border border-border bg-background px-4 py-2 text-sm font-medium text-foreground hover:bg-muted"
              >
                Edit Profil
              </button>
              <button
                type="button"
                onClick={() => switchDemoAccount("guest")}
                className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-background px-4 py-2 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <LogOutIcon width={15} height={15} />
                Keluar
              </button>
            </>
          )}
          {!isProTier(session.tier) && (
            <Link
              href="/langganan"
              className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground"
            >
              <CrownIcon width={15} height={15} />
              Upgrade Pro
            </Link>
          )}
        </div>
      </div>

      {savedToast && (
        <p
          role="status"
          className="rounded-xl border border-success/35 bg-success-surface px-4 py-3 text-sm text-success"
        >
          Profil anggota berhasil diperbarui di browser.
        </p>
      )}

      {editing && (
        <form
          onSubmit={handleSaveProfile}
          className="grid gap-4 rounded-2xl border border-border bg-card p-6 sm:grid-cols-2"
        >
          <div className="space-y-1.5">
            <label
              htmlFor="prof-name"
              className="text-xs font-semibold text-foreground"
            >
              Nama
            </label>
            <input
              id="prof-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm text-foreground"
            />
          </div>
          <div className="space-y-1.5">
            <label
              htmlFor="prof-role"
              className="text-xs font-semibold text-foreground"
            >
              Peran
            </label>
            <input
              id="prof-role"
              type="text"
              value={role}
              onChange={(e) => setRole(e.target.value)}
              className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm text-foreground"
            />
          </div>
          <div className="space-y-1.5">
            <label
              htmlFor="prof-city"
              className="text-xs font-semibold text-foreground"
            >
              Kota
            </label>
            <input
              id="prof-city"
              type="text"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm text-foreground"
            />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <label
              htmlFor="prof-bio"
              className="text-xs font-semibold text-foreground"
            >
              Bio Singkat
            </label>
            <textarea
              id="prof-bio"
              rows={2}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm text-foreground"
            />
          </div>
          <div className="flex gap-2 sm:col-span-2">
            <button
              type="submit"
              className="rounded-xl bg-primary px-5 py-2 text-sm font-semibold text-primary-foreground"
            >
              Simpan Perubahan
            </button>
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="rounded-xl border border-border px-4 py-2 text-sm font-medium text-foreground"
            >
              Batal
            </button>
          </div>
        </form>
      )}

      {/* Stats */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-border bg-card p-5">
          <p className="text-xs font-medium text-muted-foreground">
            Status Langganan
          </p>
          <p className="mt-1.5 text-lg font-bold text-foreground">
            {getTierLabel(session.tier)}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {session.validUntil
              ? `Aktif s.d. ${formatDateId(session.validUntil)}`
              : session.tier === "guest"
                ? "Belum aktif"
                : "Berlaku selamanya"}
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-5">
          <p className="text-xs font-medium text-muted-foreground">
            Konten Tersimpan
          </p>
          <p className="mt-1.5 text-2xl font-bold text-foreground tabular-nums">
            {savedItems.length}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Materi dibookmark pribadi
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-5">
          <p className="text-xs font-medium text-muted-foreground">
            Thread Dibuat
          </p>
          <p className="mt-1.5 text-2xl font-bold text-foreground tabular-nums">
            {myThreads.length}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Kontribusi diskusi Anda
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-5">
          <p className="text-xs font-medium text-muted-foreground">
            Balasan Forum
          </p>
          <p className="mt-1.5 text-2xl font-bold text-foreground tabular-nums">
            {myReplies.length}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Tanggapan di berbagai topik
          </p>
        </div>
      </div>

      {/* Switcher */}
      <section className="space-y-3">
        <div>
          <h2 className="text-lg font-bold text-foreground">
            Switcher Akun Demo Cepat
          </h2>
          <p className="text-sm text-muted-foreground">
            Ganti status keanggotaan kapan saja untuk mengecek perilaku paywall
            dan forum.
          </p>
        </div>
        <DemoAccountSwitcher />
      </section>

      {/* Saved Content & Threads */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-border bg-card p-6">
          <div className="flex items-center justify-between gap-2">
            <h2 className="inline-flex items-center gap-2 text-base font-bold text-foreground">
              <BookmarkIcon width={17} height={17} className="text-primary" />
              Konten Tersimpan
            </h2>
            <Link
              href="/konten"
              className="text-xs font-semibold text-primary hover:underline"
            >
              Jelajahi
            </Link>
          </div>
          {savedItems.length === 0 ? (
            <p className="mt-4 text-sm text-muted-foreground">
              Belum ada materi disimpan. Buka halaman konten lalu klik tombol
              Simpan.
            </p>
          ) : (
            <ul className="mt-4 space-y-2.5">
              {savedItems.map((item) => (
                <li key={item.id}>
                  <Link
                    href={`/konten/${item.slug}`}
                    className="block rounded-xl border border-border/80 bg-background px-4 py-3 text-sm font-medium text-foreground hover:border-primary/40"
                  >
                    {item.title}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-2xl border border-border bg-card p-6">
          <div className="flex items-center justify-between gap-2">
            <h2 className="inline-flex items-center gap-2 text-base font-bold text-foreground">
              <MessageSquareIcon
                width={17}
                height={17}
                className="text-primary"
              />
              Aktivitas Diskusi Saya
            </h2>
            <Link
              href="/forum"
              className="text-xs font-semibold text-primary hover:underline"
            >
              Ke Forum
            </Link>
          </div>
          {myThreads.length === 0 ? (
            <p className="mt-4 text-sm text-muted-foreground">
              Belum ada thread atas nama {session.name}. Mulai topik pertama di
              forum.
            </p>
          ) : (
            <ul className="mt-4 space-y-2.5">
              {myThreads.map((t) => (
                <li key={t.id}>
                  <Link
                    href={`/forum/${t.id}`}
                    className="block rounded-xl border border-border/80 bg-background px-4 py-3 text-sm font-medium text-foreground hover:border-primary/40"
                  >
                    {t.title}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Member Directory */}
      <section className="space-y-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-foreground">
            Direktori Anggota Aktif
          </h2>
          <p className="text-sm text-muted-foreground">
            Kenali mentor dan sesama anggota yang rutin berbagi insight.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {membersData.members.map((member) => (
            <div
              key={member.id}
              className="flex flex-col rounded-2xl border border-border bg-card p-5"
            >
              <div className="flex items-center gap-3">
                <Image
                  src={member.avatar}
                  alt={member.name}
                  width={44}
                  height={44}
                  className="h-11 w-11 rounded-full object-cover"
                />
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-foreground">
                    {member.name}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    {member.city} · {member.handle}
                  </p>
                </div>
              </div>
              <div className="mt-3">
                <MemberBadge
                  tier={member.tier}
                  isMentor={member.isMentor}
                  compact
                />
              </div>
              <p className="mt-2.5 flex-1 text-xs leading-relaxed text-muted-foreground">
                {member.bio}
              </p>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {member.skills.map((skill) => (
                  <span
                    key={skill}
                    className="rounded-md bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground"
                  >
                    {skill}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
