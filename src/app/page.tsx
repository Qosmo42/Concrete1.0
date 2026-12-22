import Image from "next/image";
import Link from "next/link";
import {
  communityData,
  contentsData,
  forumData,
  countRepliesForThread,
} from "@/lib/membership";
import {
  ArrowRightIcon,
  BookOpenIcon,
  CalendarIcon,
  CrownIcon,
  LockIcon,
  MessageSquareIcon,
  ShieldIcon,
  UsersIcon,
  VideoIcon,
} from "./_components/icons";
import { MemberBadge } from "./_components/member-badge";
import { DemoAccountSwitcher } from "./_components/demo-account-switcher";

export default function HomePage() {
  const featuredContents = contentsData.slice(0, 3);
  const featuredThreads = forumData.threads.slice(0, 3);

  const benefitIcons = {
    book: BookOpenIcon,
    users: UsersIcon,
    video: VideoIcon,
    shield: ShieldIcon,
  } as const;

  return (
    <div>
      {/* Hero */}
      <section className="relative overflow-hidden border-b border-border/70 bg-card">
        <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-14 sm:px-6 lg:grid-cols-12 lg:py-20">
          <div className="space-y-6 lg:col-span-7">
            <div className="inline-flex items-center gap-2 rounded-full border border-primary/25 bg-secondary px-3.5 py-1 text-xs font-semibold text-secondary-foreground">
              <CrownIcon width={13} height={13} className="text-pro" />
              Komunitas &amp; Forum Kreator Kreatif Indonesia
            </div>

            <h1 className="text-3xl font-bold tracking-tight text-foreground sm:text-5xl sm:leading-[1.1]">
              Tumbuh bersama founder indie lewat arsip eksklusif &amp; diskusi
              bermutu.
            </h1>

            <p className="max-w-xl text-base leading-relaxed text-muted-foreground sm:text-lg">
              LingkarKarya Club menggabungkan perpustakaan playbook, rekaman
              bedah kasus, template siap pakai, dan forum terkurasi untuk
              membangun bisnis berlangganan yang sehat.
            </p>

            <div className="flex flex-wrap items-center gap-3">
              <Link
                href="/langganan"
                className="inline-flex items-center gap-2 rounded-xl bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90"
              >
                Lihat Paket Membership
                <ArrowRightIcon width={16} height={16} />
              </Link>
              <Link
                href="/forum"
                className="inline-flex items-center gap-2 rounded-xl border border-border bg-background px-5 py-3 text-sm font-semibold text-foreground transition-colors hover:bg-muted"
              >
                <MessageSquareIcon width={16} height={16} />
                Intip Forum Diskusi
              </Link>
            </div>

            <div className="grid grid-cols-2 gap-4 pt-3 sm:grid-cols-4">
              {communityData.stats.map((stat) => (
                <div
                  key={stat.label}
                  className="rounded-xl border border-border/80 bg-background px-3.5 py-3"
                >
                  <p className="text-lg font-bold tracking-tight text-foreground tabular-nums">
                    {stat.value}
                  </p>
                  <p className="text-xs text-muted-foreground">{stat.label}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-4 lg:col-span-5">
            <div className="overflow-hidden rounded-2xl border border-border bg-background shadow-sm">
              <Image
                src="/images/hero-clubhouse.webp"
                alt="Ilustrasi ruang diskusi dan perpustakaan LingkarKarya Club"
                width={640}
                height={480}
                priority
                className="h-auto w-full object-cover"
              />
            </div>
            <DemoAccountSwitcher compact />
          </div>
        </div>
      </section>

      {/* Benefits */}
      <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
        <div className="max-w-2xl space-y-2">
          <p className="text-xs font-semibold tracking-wider text-primary uppercase">
            Mengapa Bergabung
          </p>
          <h2 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
            Dirancang untuk menjaga loyalitas &amp; kualitas percakapan
          </h2>
          <p className="text-sm leading-relaxed text-muted-foreground sm:text-base">
            Lebih tenang daripada grup chat ramai. Semua insight tersimpan rapi
            dalam topik dan dapat langsung dipraktikkan.
          </p>
        </div>

        <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {communityData.benefits.map((item) => {
            const Icon = benefitIcons[item.icon];
            return (
              <div
                key={item.id}
                className="rounded-2xl border border-border bg-card p-5"
              >
                <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-secondary text-primary">
                  <Icon width={20} height={20} />
                </div>
                <h3 className="mt-4 text-base font-semibold text-foreground">
                  {item.title}
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                  {item.description}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Preview Konten Eksklusif */}
      <section className="border-y border-border/70 bg-card/50">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="space-y-1.5">
              <p className="text-xs font-semibold tracking-wider text-primary uppercase">
                Perpustakaan Anggota
              </p>
              <h2 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
                Pratinjau konten eksklusif &amp; terbuka
              </h2>
            </div>
            <Link
              href="/konten"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:underline"
            >
              Semua materi ({contentsData.length})
              <ArrowRightIcon width={15} height={15} />
            </Link>
          </div>

          <div className="mt-8 grid gap-6 md:grid-cols-3">
            {featuredContents.map((item) => (
              <Link
                key={item.id}
                href={`/konten/${item.slug}`}
                className="group flex flex-col overflow-hidden rounded-2xl border border-border bg-card transition-all hover:border-primary/40 hover:shadow-md"
              >
                <div className="relative aspect-[16/10] w-full overflow-hidden bg-muted">
                  <Image
                    src={item.cover}
                    alt={item.title}
                    width={640}
                    height={400}
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                  />
                  <span
                    className={`absolute top-3 right-3 inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold backdrop-blur-sm ${
                      item.access === "pro"
                        ? "border-pro/30 bg-pro-surface/95 text-pro"
                        : "border-success/30 bg-success-surface/95 text-success"
                    }`}
                  >
                    {item.access === "pro" && (
                      <LockIcon width={11} height={11} />
                    )}
                    {item.access === "pro" ? "Pro" : "Gratis"}
                  </span>
                </div>
                <div className="flex flex-1 flex-col p-5">
                  <p className="text-xs font-medium text-primary">
                    {item.category} · {item.durationOrReadTime}
                  </p>
                  <h3 className="mt-2 text-base font-semibold leading-snug text-foreground group-hover:text-primary">
                    {item.title}
                  </h3>
                  <p className="mt-2 line-clamp-2 text-sm text-muted-foreground">
                    {item.excerpt}
                  </p>
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Forum & Events Split */}
      <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
        <div className="grid gap-10 lg:grid-cols-12">
          <div className="space-y-5 lg:col-span-7">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="text-xs font-semibold tracking-wider text-primary uppercase">
                  Ruang Diskusi
                </p>
                <h2 className="mt-1 text-2xl font-bold tracking-tight text-foreground">
                  Topik hangat minggu ini
                </h2>
              </div>
              <Link
                href="/forum"
                className="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline"
              >
                Buka forum
                <ArrowRightIcon width={14} height={14} />
              </Link>
            </div>

            <div className="space-y-3">
              {featuredThreads.map((thread) => {
                const replies = countRepliesForThread(
                  forumData.replies,
                  thread.id
                );
                return (
                  <Link
                    key={thread.id}
                    href={`/forum/${thread.id}`}
                    className="block rounded-2xl border border-border bg-card p-5 transition-colors hover:border-primary/40"
                  >
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <Image
                        src={thread.authorAvatar}
                        alt={thread.authorName}
                        width={22}
                        height={22}
                        className="h-5 w-5 rounded-full object-cover"
                      />
                      <span className="font-medium text-foreground">
                        {thread.authorName}
                      </span>
                      <MemberBadge
                        tier={thread.authorTier}
                        isMentor={thread.authorIsMentor}
                        compact
                      />
                    </div>
                    <h3 className="mt-2.5 text-base font-semibold leading-snug text-foreground">
                      {thread.title}
                    </h3>
                    <div className="mt-3 flex items-center gap-4 text-xs text-muted-foreground">
                      <span className="tabular-nums">
                        ▲ {thread.upvotes} upvote
                      </span>
                      <span className="tabular-nums">{replies} balasan</span>
                    </div>
                  </Link>
                );
              })}
            </div>
          </div>

          <div className="space-y-5 lg:col-span-5">
            <div>
              <p className="text-xs font-semibold tracking-wider text-primary uppercase">
                Agenda Mendatang
              </p>
              <h2 className="mt-1 text-2xl font-bold tracking-tight text-foreground">
                Sesi live &amp; bedah kasus
              </h2>
            </div>

            <div className="space-y-3">
              {communityData.events.map((event) => (
                <div
                  key={event.id}
                  className="rounded-2xl border border-border bg-card p-5"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="inline-flex items-center gap-1.5 font-medium text-primary">
                      <CalendarIcon width={13} height={13} />
                      {event.dateLabel} · {event.timeLabel}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        event.access === "pro"
                          ? "bg-pro-surface text-pro"
                          : "bg-success-surface text-success"
                      }`}
                    >
                      {event.access === "pro" ? "Pro" : "Terbuka"}
                    </span>
                  </div>
                  <h3 className="mt-2 text-sm font-semibold text-foreground">
                    {event.title}
                  </h3>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Bersama {event.host} · {event.format}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Testimonials */}
      <section className="border-t border-border/70 bg-card/50">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <div className="max-w-xl space-y-1.5">
            <p className="text-xs font-semibold tracking-wider text-primary uppercase">
              Cerita Anggota
            </p>
            <h2 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
              Apa kata mereka yang bertumbuh di dalam klub
            </h2>
          </div>

          <div className="mt-8 grid gap-5 md:grid-cols-3">
            {communityData.testimonials.map((t) => (
              <figure
                key={t.id}
                className="flex flex-col justify-between rounded-2xl border border-border bg-card p-6"
              >
                <blockquote className="text-sm leading-relaxed text-foreground">
                  &ldquo;{t.quote}&rdquo;
                </blockquote>
                <figcaption className="mt-5 flex items-center gap-3 border-t border-border/70 pt-4">
                  <Image
                    src={t.avatar}
                    alt={t.name}
                    width={40}
                    height={40}
                    className="h-10 w-10 rounded-full object-cover"
                  />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-foreground">
                      {t.name}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      {t.role} · {t.city}
                    </p>
                  </div>
                </figcaption>
              </figure>
            ))}
          </div>

          <div className="mt-12 rounded-3xl border border-primary/25 bg-secondary p-8 text-center sm:p-10">
            <h2 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
              Siap bergabung dengan LingkarKarya Club?
            </h2>
            <p className="mx-auto mt-2.5 max-w-xl text-sm leading-relaxed text-muted-foreground sm:text-base">
              Mulai gratis untuk mengenal forum, atau aktifkan Pro Tahunan untuk
              membuka seluruh arsip playbook &amp; template dengan hemat 20%.
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <Link
                href="/langganan"
                className="inline-flex items-center gap-2 rounded-xl bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90"
              >
                <CrownIcon width={16} height={16} />
                Pilih Paket Langganan
              </Link>
              <Link
                href="/login"
                className="inline-flex items-center gap-2 rounded-xl border border-border bg-card px-5 py-3 text-sm font-semibold text-foreground transition-colors hover:bg-muted"
              >
                Coba Akun Demo
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
