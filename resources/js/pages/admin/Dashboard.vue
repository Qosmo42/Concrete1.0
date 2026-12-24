<script setup lang="ts">
import { Head, Link, router } from '@inertiajs/vue3';
import AdminLayout from '@/layouts/AdminLayout.vue';
import {
    adminAuditActionLabel,
    adminAuditSubjectLabel,
} from '@/lib/adminAuditLabels';

defineOptions({ layout: AdminLayout });
type EventOption = { id: number; name: string; year: number; status: string };
type TimelineItem = { id: number; title: string; starts_at: string };
type Activity = {
    id: number;
    action: string;
    subject_type: string;
    subject_id: number | null;
    created_at: string;
    user: { name: string } | null;
};
type Readiness = {
    id: number;
    name: string;
    published: boolean;
    registration: { available: boolean; status: string; reason: string | null };
};
defineProps<{
    events: EventOption[];
    selectedEventId: number | null;
    summary: Record<string, number>;
    competitionCount: number;
    publishedCompetitions: number;
    queueCount: number;
    upcoming: TimelineItem[] | null;
    activity: Activity[];
    readiness: Readiness[];
}>();
const cards = [
    { key: 'total', label: 'Total pendaftaran' },
    { key: 'draft', label: 'Draf' },
    { key: 'submitted', label: 'Menunggu pemeriksaan' },
    { key: 'revision_required', label: 'Perlu dilengkapi' },
    { key: 'approved', label: 'Diterima' },
    { key: 'rejected', label: 'Ditolak' },
];
function formatDate(value: string): string {
    return new Intl.DateTimeFormat('id-ID', {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: 'Asia/Jakarta',
    }).format(new Date(value));
}
function changeEvent(event: Event): void {
    router.get(
        '/admin',
        { event: (event.target as HTMLSelectElement).value },
        { preserveState: true, replace: true },
    );
}
function queueHref(eventId: number | null): string {
    const params = new URLSearchParams({ status: 'submitted' });
    if (eventId) params.set('event', String(eventId));
    return `/admin/registrations?${params.toString()}`;
}
</script>

<template>
    <Head title="Ringkasan Admin" />
    <section class="space-y-6">
        <header
            class="flex flex-col gap-4 rounded-3xl border border-brand-ink/10 bg-white p-5 shadow-sm sm:flex-row sm:items-end sm:justify-between sm:p-7"
        >
            <div>
                <p
                    class="text-sm font-bold tracking-wide text-brand-purple uppercase"
                >
                    Ruang panitia
                </p>
                <h1 class="mt-2 font-display text-3xl text-brand-deep-purple">
                    Ringkasan pendaftaran
                </h1>
                <p class="mt-2 text-slate-700">
                    Pantau pendaftaran dan kesiapan lomba untuk edisi yang
                    dipilih.
                </p>
            </div>
            <label class="grid min-w-0 gap-1 text-sm font-semibold sm:max-w-xs"
                >Edisi acara<select
                    class="registration-input min-h-11 bg-white px-3"
                    :value="selectedEventId ?? ''"
                    @change="changeEvent"
                >
                    <option
                        v-for="event in events"
                        :key="event.id"
                        :value="event.id"
                    >
                        {{ event.name }} · {{ event.year }}
                    </option>
                </select></label
            >
        </header>
        <dl
            class="grid grid-cols-2 divide-x divide-y divide-brand-purple/15 border-y border-brand-purple/20 bg-white sm:grid-cols-3 xl:grid-cols-6"
        >
            <div
                v-for="card in cards"
                :key="card.key"
                class="grid content-between gap-3 p-4"
            >
                <dt class="text-sm text-slate-700">{{ card.label }}</dt>
                <dd
                    class="font-display text-3xl text-brand-deep-purple tabular-nums"
                >
                    {{ summary[card.key] ?? 0 }}
                </dd>
            </div>
        </dl>
        <div class="grid gap-5 xl:grid-cols-3">
            <section
                class="rounded-2xl border border-brand-ink/10 bg-white p-5 shadow-sm xl:col-span-2"
            >
                <div class="flex flex-wrap items-center justify-between gap-3">
                    <h2 class="font-display text-xl">
                        Kesiapan informasi dan pendaftaran
                    </h2>
                    <Link href="/admin/competitions" class="font-bold underline"
                        >Kelola perlombaan</Link
                    >
                </div>
                <p class="mt-2 text-sm text-slate-700">
                    {{ publishedCompetitions }} dari
                    {{ competitionCount }} perlombaan ditampilkan di website.
                    Menampilkan informasi tidak berarti pendaftaran dibuka.
                </p>
                <div class="mt-4 flex flex-wrap gap-3">
                    <Link
                        :href="queueHref(selectedEventId)"
                        class="rounded-xl bg-brand-lavender p-4 font-semibold underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-brand-purple"
                    >
                        <span class="block text-sm">Menunggu pemeriksaan</span
                        ><strong class="font-display text-2xl">{{
                            queueCount
                        }}</strong>
                        <span class="block text-sm">Buka antrean →</span>
                    </Link>
                </div>
                <ul
                    v-if="readiness.length"
                    class="mt-4 divide-y divide-slate-200"
                >
                    <li v-for="item in readiness" :key="item.id" class="py-3">
                        <p class="font-bold">
                            {{ item.name }} ·
                            {{
                                item.published
                                    ? 'Informasi dipublikasikan'
                                    : 'Informasi masih draf'
                            }}
                        </p>
                        <p class="text-sm text-slate-700">
                            {{
                                item.registration.reason ||
                                item.registration.status
                            }}
                        </p>
                    </li>
                </ul>
                <p v-else class="mt-4 text-sm">
                    Belum ada perlombaan pada edisi ini.
                </p>
            </section>
            <section
                class="rounded-2xl border border-brand-ink/10 bg-white p-5 shadow-sm"
            >
                <h2 class="font-display text-xl">Aksi cepat</h2>
                <div class="mt-4 grid gap-2">
                    <Link
                        href="/admin/events"
                        class="min-h-11 rounded-full bg-brand-gold px-4 py-2 font-bold"
                        >Kelola edisi acara</Link
                    ><Link
                        href="/admin/competitions"
                        class="min-h-11 rounded-full bg-brand-lavender px-4 py-2 font-bold"
                        >Kelola perlombaan</Link
                    ><Link
                        href="/admin/registrations?status=submitted"
                        class="bg-brand-airy-blue/70 min-h-11 rounded-full px-4 py-2 font-bold"
                        >Lihat yang menunggu pemeriksaan</Link
                    >
                </div>
            </section>
            <section
                class="rounded-2xl border border-brand-ink/10 bg-white p-5 shadow-sm"
            >
                <h2 class="font-display text-xl">Jadwal mendatang</h2>
                <p v-if="!upcoming?.length" class="mt-3 text-slate-700">
                    Belum ada jadwal mendatang.
                </p>
                <ul v-else class="mt-3 divide-y divide-slate-200">
                    <li v-for="item in upcoming" :key="item.id" class="py-3">
                        <p class="font-semibold">{{ item.title }}</p>
                        <time class="text-sm text-slate-600">{{
                            formatDate(item.starts_at)
                        }}</time>
                    </li>
                </ul>
            </section>
            <section
                class="rounded-2xl border border-brand-ink/10 bg-white p-5 shadow-sm xl:col-span-2"
            >
                <h2 class="font-display text-xl">
                    Aktivitas administrasi terbaru
                </h2>
                <p v-if="!activity.length" class="mt-3 text-slate-700">
                    Belum ada aktivitas yang tercatat.
                </p>
                <ul v-else class="mt-3 divide-y divide-slate-200">
                    <li
                        v-for="entry in activity"
                        :key="entry.id"
                        class="flex flex-wrap justify-between gap-2 py-3"
                    >
                        <span
                            ><strong>{{
                                entry.user?.name ?? 'Administrator'
                            }}</strong>
                            · {{ adminAuditActionLabel(entry.action) }} ·
                            {{ adminAuditSubjectLabel(entry.subject_type) }} #{{
                                entry.subject_id
                            }}</span
                        ><time class="text-sm text-slate-600">{{
                            formatDate(entry.created_at)
                        }}</time>
                    </li>
                </ul>
            </section>
        </div>
    </section>
</template>
