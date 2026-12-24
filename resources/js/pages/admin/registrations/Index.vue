<script setup lang="ts">
import { Head, Link, router } from '@inertiajs/vue3';
import AdminLayout from '@/layouts/AdminLayout.vue';
import RegistrationStatusBadge from '@/components/participant/RegistrationStatusBadge.vue';
import { registrationStatusLabel } from '@/lib/registrationStatus';
defineOptions({ layout: AdminLayout });
type Row = {
    id: number;
    registration_code: string;
    status: string;
    submitted_at: string | null;
    team_name: string | null;
    competition: {
        id: number;
        name: string;
        event: { name: string; year: number };
    };
    members: { full_name: string; school_name: string | null }[];
};
type Option = { id: number; name: string; year?: number; event_id?: number };
const props = defineProps<{
    registrations: {
        data: Row[];
        links: { url: string | null; label: string; active: boolean }[];
    };
    events: Option[];
    competitions: Option[];
    filters: {
        event?: number;
        competition?: number;
        status?: string;
        q?: string;
    };
}>();
const activeFilters = () =>
    [
        props.filters.event
            ? `Edisi: ${props.events.find((item) => item.id === Number(props.filters.event))?.year ?? props.filters.event}`
            : null,
        props.filters.competition
            ? `Lomba: ${props.competitions.find((item) => item.id === Number(props.filters.competition))?.name ?? props.filters.competition}`
            : null,
        props.filters.status
            ? `Status: ${registrationStatusLabel(props.filters.status)}`
            : null,
        props.filters.q ? `Cari: ${props.filters.q}` : null,
    ].filter((value): value is string => Boolean(value));
function updateFilters(event: Event): void {
    const form = new FormData(event.currentTarget as HTMLFormElement);
    const params = Object.fromEntries(form.entries());
    router.get('/admin/registrations', params, {
        preserveState: true,
        replace: true,
    });
}
function date(value: string | null): string {
    return value
        ? new Intl.DateTimeFormat('id-ID', {
              dateStyle: 'medium',
              timeStyle: 'short',
              timeZone: 'Asia/Jakarta',
          }).format(new Date(value))
        : '—';
}
</script>
<template>
    <Head title="Pendaftaran" />
    <section class="space-y-5">
        <header>
            <h1 class="font-display text-3xl text-brand-deep-purple">
                Pendaftaran peserta
            </h1>
            <p class="mt-1 text-slate-700">
                Data peserta ditampilkan seperlunya. Buka detail untuk memeriksa
                pendaftaran dan berkas.
            </p>
        </header>
        <form
            class="grid gap-3 border-2 border-brand-ink bg-white p-4 sm:grid-cols-2 xl:grid-cols-5"
            @submit.prevent="updateFilters"
        >
            <label class="grid gap-1 text-sm font-semibold"
                >Edisi<select
                    name="event"
                    class="min-h-11 border-2 border-brand-ink bg-white px-2"
                >
                    <option value="">Semua edisi</option>
                    <option
                        v-for="item in events"
                        :key="item.id"
                        :value="item.id"
                        :selected="filters.event === item.id"
                    >
                        {{ item.year }} · {{ item.name }}
                    </option>
                </select></label
            ><label class="grid gap-1 text-sm font-semibold"
                >Perlombaan<select
                    name="competition"
                    class="min-h-11 border-2 border-brand-ink bg-white px-2"
                >
                    <option value="">Semua perlombaan</option>
                    <option
                        v-for="item in competitions"
                        :key="item.id"
                        :value="item.id"
                        :selected="filters.competition === item.id"
                    >
                        {{ item.name }}
                    </option>
                </select></label
            ><label class="grid gap-1 text-sm font-semibold"
                >Status<select
                    name="status"
                    class="min-h-11 border-2 border-brand-ink bg-white px-2"
                >
                    <option value="">Semua status</option>
                    <option
                        v-for="status in [
                            'draft',
                            'submitted',
                            'revision_required',
                            'approved',
                            'rejected',
                            'withdrawn',
                        ]"
                        :key="status"
                        :value="status"
                        :selected="filters.status === status"
                    >
                        {{ registrationStatusLabel(status) }}
                    </option>
                </select></label
            ><label class="grid gap-1 text-sm font-semibold sm:col-span-2"
                >Cari kode, tim, nama, atau sekolah<input
                    name="q"
                    :value="filters.q"
                    maxlength="100"
                    class="min-h-11 border-2 border-brand-ink bg-white px-3" /></label
            ><button
                type="submit"
                class="min-h-11 border-2 border-brand-ink bg-brand-gold px-4 font-bold"
            >
                Terapkan filter
            </button>
        </form>
        <div
            v-if="activeFilters().length"
            class="flex flex-wrap items-center gap-2 text-sm"
            aria-label="Filter aktif"
        >
            <span class="font-bold">Filter aktif:</span>
            <span
                v-for="label in activeFilters()"
                :key="label"
                class="rounded-full bg-brand-lavender px-3 py-1"
                >{{ label }}</span
            >
            <Link
                href="/admin/registrations"
                class="min-h-11 px-2 py-2 font-bold underline underline-offset-4"
                >Hapus semua filter</Link
            >
        </div>
        <p
            v-if="!registrations.data.length"
            class="border-2 border-brand-ink bg-white p-6"
        >
            Belum ada pendaftaran yang cocok. Coba ubah pilihan filter.
        </p>
        <div v-else class="space-y-3">
            <article
                v-for="item in registrations.data"
                :key="item.id"
                class="grid gap-3 border-2 border-brand-ink bg-white p-4 md:grid-cols-[1fr_auto] md:items-center"
            >
                <div class="min-w-0">
                    <p class="font-mono text-sm break-all">
                        {{ item.registration_code }}
                    </p>
                    <h2 class="mt-1 font-bold">
                        {{ item.competition.name }} ·
                        {{ item.competition.event.year }}
                    </h2>
                    <p>
                        {{
                            item.team_name ||
                            item.members[0]?.full_name ||
                            'Pendaftaran individu'
                        }}<span v-if="item.members[0]?.school_name">
                            · {{ item.members[0].school_name }}</span
                        >
                    </p>
                    <p class="text-sm text-slate-600">
                        Dikirim: {{ date(item.submitted_at) }}
                    </p>
                </div>
                <div class="flex flex-wrap items-center gap-3">
                    <RegistrationStatusBadge :status="item.status" /><Link
                        :href="`/admin/registrations/${item.id}`"
                        class="min-h-11 border-2 border-brand-ink px-3 py-2 font-bold"
                        >Lihat detail</Link
                    >
                </div>
            </article>
        </div>
        <nav class="flex flex-wrap gap-2" aria-label="Halaman pendaftaran">
            <Link
                v-for="link in registrations.links"
                :key="link.label"
                :href="link.url ?? '/admin/registrations'"
                class="border-2 border-brand-ink px-3 py-2"
                :class="link.active ? 'bg-brand-gold font-bold' : 'bg-white'"
                >{{
                    link.label
                        .replace('&laquo; Previous', '← Sebelumnya')
                        .replace('Next &raquo;', 'Berikutnya →')
                }}</Link
            >
        </nav>
    </section>
</template>
