<script setup lang="ts">
import { Head, Link, router, useForm } from '@inertiajs/vue3';
import { ref } from 'vue';
import AdminLayout from '@/layouts/AdminLayout.vue';
import ConfirmActionDialog from '@/components/ConfirmActionDialog.vue';
import FormValidationSummary from '@/components/FormValidationSummary.vue';
defineOptions({ layout: AdminLayout });
type Option = {
    id: number;
    name: string;
    year?: number;
    event_id?: number;
    event?: { year: number; name: string };
};
type Item = {
    id: number;
    competition_id?: number;
    event_id?: number;
    name?: string;
    title?: string;
    type?: string;
    applies_to?: string;
    is_required?: boolean;
    allowed_mime_types?: string[] | null;
    maximum_file_size_kb?: number | null;
    group_key?: string | null;
    group_option?: string | null;
    group_part?: string | null;
    description?: string | null;
    starts_at?: string | null;
    ends_at?: string | null;
    location?: string | null;
    sort_order?: number;
    slug?: string;
    content?: string;
    status?: string;
    category?: string;
    summary?: string | null;
    is_important?: boolean;
    is_pinned?: boolean;
    published_at?: string | null;
    competition?: { name: string };
    event?: { name: string; year: number };
};
const props = defineProps<{
    kind: 'requirements' | 'timelines' | 'announcements';
    title: string;
    items: {
        data: Item[];
        links: { url: string | null; label: string; active: boolean }[];
    };
    events: Option[];
    competitions: Option[];
    filters: { event?: number; competition?: number };
}>();
const form = useForm({
    competition_id: props.filters.competition ?? '',
    event_id: props.filters.event ?? props.events[0]?.id ?? '',
    name: '',
    title: '',
    description: '',
    type: 'document',
    applies_to: 'registration',
    is_required: false,
    allowed_mime_types: [] as string[],
    maximum_file_size_kb: null as number | null,
    group_key: '',
    group_option: '',
    group_part: '',
    starts_at: '',
    ends_at: '',
    location: '',
    sort_order: 0,
    competition_id_timeline: '',
    competition_id_announcement: '',
    slug: '',
    content: '',
    status: 'draft',
    category: 'general',
    summary: '',
    is_important: false,
    is_pinned: false,
    published_at: '',
});
const input = 'min-h-11 w-full border-2 border-brand-ink bg-white px-3';
function endpoint(kind: string): string {
    return kind === 'requirements'
        ? '/admin/requirements'
        : kind === 'timelines'
          ? '/admin/timelines'
          : '/admin/announcements';
}
const statusLabel = (value: string): string =>
    value === 'published'
        ? 'Dipublikasikan'
        : value === 'draft'
          ? 'Draf'
          : 'Status tidak diketahui';
const requirementTypeLabel = (value: string): string =>
    value === 'document'
        ? 'Dokumen'
        : value === 'information'
          ? 'Informasi'
          : 'Persyaratan';
const scopeLabel = (value: string): string =>
    ({
        registration: 'Pendaftaran',
        participant: 'Peserta',
        member: 'Anggota',
        advisor: 'Guru pendamping',
        substitute: 'Cadangan',
    })[value] ?? 'Cakupan lain';
const pendingAnnouncement = ref<Item | 'create' | null>(null);
function submit(): void {
    if (props.kind === 'announcements' && form.status === 'published') {
        pendingAnnouncement.value = 'create';
        return;
    }
    submitNow();
}
function submitNow(): void {
    form.transform((data) => ({
        ...data,
        competition_id:
            props.kind === 'timelines'
                ? data.competition_id_timeline || null
                : props.kind === 'announcements'
                  ? data.competition_id_announcement || null
                  : data.competition_id,
    })).post(endpoint(props.kind));
}
function update(item: Item): void {
    if (props.kind === 'announcements' && item.status === 'published') {
        pendingAnnouncement.value = item;
        return;
    }
    updateNow(item);
}
function updateNow(item: Item): void {
    const data = { ...item };
    if (props.kind === 'requirements')
        useForm({
            name: item.name ?? '',
            description: item.description ?? '',
            type: item.type ?? 'document',
            applies_to: item.applies_to ?? 'registration',
            is_required: item.is_required ?? true,
            allowed_mime_types: item.allowed_mime_types ?? [],
            maximum_file_size_kb: item.maximum_file_size_kb,
            group_key: item.group_key ?? '',
            group_option: item.group_option ?? '',
            group_part: item.group_part ?? '',
            sort_order: item.sort_order ?? 0,
        }).patch(
            `/admin/competitions/${item.competition_id}/requirements/${item.id}`,
        );
    else if (props.kind === 'timelines')
        useForm({
            event_id: item.event_id,
            competition_id: item.competition_id,
            title: item.title ?? '',
            description: item.description ?? '',
            starts_at: item.starts_at?.slice(0, 16) ?? '',
            ends_at: item.ends_at?.slice(0, 16) ?? '',
            location: item.location ?? '',
            sort_order: item.sort_order ?? 0,
        }).patch(`/admin/timelines/${item.id}`);
    else
        useForm({
            event_id: item.event_id,
            competition_id: item.competition_id,
            title: item.title ?? '',
            slug: item.slug ?? '',
            content: item.content ?? '',
            category: item.category ?? 'general',
            summary: item.summary ?? '',
            is_important: item.is_important ?? false,
            is_pinned: item.is_pinned ?? false,
            status: item.status ?? 'draft',
            published_at: item.published_at?.slice(0, 16) ?? '',
        }).patch(`/admin/announcements/${item.id}`);
}
function confirmAnnouncement(): void {
    const pending = pendingAnnouncement.value;
    pendingAnnouncement.value = null;
    if (pending === 'create') submitNow();
    else if (pending) updateNow(pending);
}
function setAnnouncementOpen(open: boolean): void {
    if (!open) pendingAnnouncement.value = null;
}
function filter(event: Event): void {
    const formData = new FormData(event.currentTarget as HTMLFormElement);
    router.get(endpoint(props.kind), Object.fromEntries(formData.entries()), {
        preserveState: true,
        replace: true,
    });
}
</script>
<template>
    <Head :title="title" />
    <section class="space-y-5">
        <header>
            <h1 class="font-display text-3xl text-brand-deep-purple">
                {{ title }}
            </h1>
            <p class="mt-1 text-slate-700">
                Perubahan segera digunakan pada tampilan publik sesuai aturan
                publikasi yang berlaku.
            </p>
        </header>
        <p
            v-if="filters.event"
            class="border-l-4 border-brand-purple bg-brand-lavender/40 px-4 py-2 text-sm font-semibold"
        >
            Edisi yang dilihat:
            {{
                events.find((item) => item.id === Number(filters.event))
                    ?.name ?? filters.event
            }}
        </p>
        <FormValidationSummary :errors="$page.props.errors" />
        <form
            v-if="kind !== 'requirements'"
            class="grid gap-3 border-2 border-brand-ink bg-white p-5 shadow-brutal md:grid-cols-2"
            @submit.prevent="submit"
        >
            <h2 class="font-display text-xl md:col-span-2">
                {{ kind === 'timelines' ? 'Tambah jadwal' : 'Buat pengumuman' }}
            </h2>
            <label class="grid gap-1 text-sm font-semibold"
                >Edisi acara<select
                    v-model="form.event_id"
                    :class="input"
                    required
                >
                    <option
                        v-for="event in events"
                        :key="event.id"
                        :value="event.id"
                    >
                        {{ event.year }} · {{ event.name }}
                    </option>
                </select></label
            ><label
                v-if="kind === 'announcements'"
                class="grid gap-1 text-sm font-semibold"
                >Kategori<select v-model="form.category" :class="input">
                    <option value="general">Pengumuman Umum</option>
                    <option value="registration">Pendaftaran & Seleksi</option>
                    <option value="schedule">Technical Meeting & Jadwal</option>
                    <option value="competition">Informasi Perlombaan</option>
                    <option value="results">Hasil & Pemenang</option>
                </select></label
            ><label
                v-if="kind === 'announcements'"
                class="grid gap-1 text-sm font-semibold"
                >Ringkasan<input
                    v-model="form.summary"
                    maxlength="300"
                    :class="input" /></label
            ><label
                v-if="kind === 'announcements'"
                class="grid gap-1 text-sm font-semibold"
                >Status<select v-model="form.status" :class="input">
                    <option value="draft">Draf</option>
                    <option value="published">Publikasikan</option>
                    <option value="archived">Arsip</option>
                </select></label
            ><label
                v-if="kind === 'announcements'"
                class="grid gap-1 text-sm font-semibold"
                >Perlombaan (opsional)<select
                    v-model="form.competition_id_announcement"
                    :class="input"
                >
                    <option value="">Umum untuk event</option>
                    <option
                        v-for="competition in competitions.filter(
                            (item) => item.event_id === Number(form.event_id),
                        )"
                        :key="competition.id"
                        :value="competition.id"
                    >
                        {{ competition.name }}
                    </option>
                </select></label
            ><label
                v-if="kind === 'announcements'"
                class="flex items-center gap-2 text-sm font-semibold"
                ><input v-model="form.is_important" type="checkbox" /> Kabar
                penting</label
            ><label
                v-if="kind === 'announcements'"
                class="flex items-center gap-2 text-sm font-semibold"
                ><input v-model="form.is_pinned" type="checkbox" /> Sematkan
                pengumuman</label
            ><label
                v-if="kind === 'timelines'"
                class="grid gap-1 text-sm font-semibold"
                >Perlombaan (opsional)<select
                    v-model="form.competition_id_timeline"
                    :class="input"
                >
                    <option value="">Jadwal seluruh event</option>
                    <option
                        v-for="competition in competitions.filter(
                            (item) => item.event_id === Number(form.event_id),
                        )"
                        :key="competition.id"
                        :value="competition.id"
                    >
                        {{ competition.name }}
                    </option>
                </select></label
            ><label class="grid gap-1 text-sm font-semibold"
                >{{ kind === 'timelines' ? 'Judul jadwal' : 'Judul pengumuman'
                }}<input
                    v-model="form.title"
                    :class="input"
                    required
                    maxlength="200" /></label
            ><label
                v-if="kind === 'announcements'"
                class="grid gap-1 text-sm font-semibold"
                >Slug (opsional)<input
                    v-model="form.slug"
                    :class="input" /></label
            ><label
                v-if="kind === 'announcements'"
                class="grid gap-1 text-sm font-semibold"
                >Waktu publikasi<input
                    v-model="form.published_at"
                    type="datetime-local"
                    :class="input"
                /><span class="font-normal"
                    >Kosong berarti dipublikasikan sekarang jika status
                    Publikasikan.</span
                ></label
            ><label
                v-if="kind === 'timelines'"
                class="grid gap-1 text-sm font-semibold"
                >Mulai<input
                    v-model="form.starts_at"
                    type="datetime-local"
                    :class="input" /></label
            ><label
                v-if="kind === 'timelines'"
                class="grid gap-1 text-sm font-semibold"
                >Selesai<input
                    v-model="form.ends_at"
                    type="datetime-local"
                    :class="input" /></label
            ><label
                v-if="kind === 'timelines'"
                class="grid gap-1 text-sm font-semibold"
                >Lokasi<input v-model="form.location" :class="input" /></label
            ><label
                v-if="kind === 'timelines'"
                class="grid gap-1 text-sm font-semibold"
                >Urutan<input
                    v-model.number="form.sort_order"
                    type="number"
                    min="0"
                    :class="input" /></label
            ><label
                v-if="kind === 'timelines'"
                class="grid gap-1 text-sm font-semibold md:col-span-2"
                >Deskripsi<textarea
                    v-model="form.description"
                    :class="input"
                    rows="5"
                /></label
            ><label
                v-else
                class="grid gap-1 text-sm font-semibold md:col-span-2"
                >Isi pengumuman (teks biasa)<textarea
                    v-model="form.content"
                    :class="input"
                    rows="5"
                    required
                /></label
            ><button
                class="min-h-11 border-2 border-brand-ink bg-brand-gold px-4 font-bold md:col-span-2"
                :disabled="form.processing"
            >
                Simpan
            </button>
        </form>
        <form
            v-else
            class="grid gap-3 border-2 border-brand-ink bg-white p-5 shadow-brutal md:grid-cols-2"
            @submit.prevent="submit"
        >
            <h2 class="font-display text-xl md:col-span-2">
                Tambah persyaratan
            </h2>
            <label class="grid gap-1 text-sm font-semibold"
                >Perlombaan<select
                    v-model="form.competition_id"
                    :class="input"
                    required
                >
                    <option value="">Pilih perlombaan</option>
                    <option
                        v-for="competition in competitions"
                        :key="competition.id"
                        :value="competition.id"
                    >
                        {{ competition.event?.year }} · {{ competition.name }}
                    </option>
                </select></label
            ><label class="grid gap-1 text-sm font-semibold"
                >Nama<input
                    v-model="form.name"
                    :class="input"
                    required /></label
            ><label class="grid gap-1 text-sm font-semibold"
                >Jenis<select v-model="form.type" :class="input">
                    <option value="document">Dokumen</option>
                    <option value="information">Informasi</option>
                    <option value="declaration">Pernyataan</option>
                </select></label
            ><label class="grid gap-1 text-sm font-semibold"
                >Berlaku untuk<select v-model="form.applies_to" :class="input">
                    <option value="registration">Pendaftaran</option>
                    <option value="member">Anggota</option>
                    <option value="participant">Peserta utama</option>
                    <option value="advisor">Guru pembimbing</option>
                    <option value="substitute">Pemain cadangan</option>
                </select></label
            ><label class="flex min-h-11 items-center gap-2 font-semibold"
                ><input v-model="form.is_required" type="checkbox" /> Wajib
                (tetapkan hanya jika disetujui)</label
            ><label class="grid gap-1 text-sm font-semibold"
                >Maksimum berkas (KB)<input
                    v-model.number="form.maximum_file_size_kb"
                    type="number"
                    min="1"
                    max="512000"
                    :class="input" /></label
            ><label class="grid gap-1 text-sm font-semibold"
                >Kunci grup alternatif (opsional)<input
                    v-model="form.group_key"
                    :class="input"
                    placeholder="hackathon_integrity" /></label
            ><label class="grid gap-1 text-sm font-semibold"
                >Opsi lampiran<select
                    v-model="form.group_option"
                    :class="input"
                >
                    <option value="">Tanpa grup</option>
                    <option value="combined">Gabungan</option>
                    <option value="separate">Terpisah</option>
                </select></label
            ><label class="grid gap-1 text-sm font-semibold"
                >Bagian opsi<select v-model="form.group_part" :class="input">
                    <option value="">—</option>
                    <option value="combined">Gabungan</option>
                    <option value="pact">Pakta Integritas</option>
                    <option value="ai_usage_log">AI Usage Log</option>
                </select></label
            ><label class="grid gap-1 text-sm font-semibold"
                >Format yang diizinkan<select
                    v-model="form.allowed_mime_types"
                    multiple
                    class="min-h-24 border-2 border-brand-ink bg-white p-2"
                >
                    <option value="application/pdf">PDF</option>
                    <option value="image/jpeg">JPEG</option>
                    <option value="image/png">PNG</option>
                    <option value="video/mp4">MP4</option>
                    <option value="video/quicktime">MOV</option>
                </select></label
            ><label class="grid gap-1 text-sm font-semibold"
                >Urutan<input
                    v-model.number="form.sort_order"
                    type="number"
                    min="0"
                    :class="input" /></label
            ><label class="grid gap-1 text-sm font-semibold md:col-span-2"
                >Instruksi<textarea
                    v-model="form.description"
                    :class="input"
                    rows="3"
                /></label
            ><button
                class="min-h-11 border-2 border-brand-ink bg-brand-gold px-4 font-bold md:col-span-2"
                :disabled="form.processing"
            >
                Simpan
            </button>
        </form>
        <form class="flex flex-wrap items-end gap-3" @change="filter">
            <label class="grid gap-1 text-sm font-semibold"
                >Filter event<select
                    name="event"
                    class="min-h-11 border-2 border-brand-ink bg-white px-2"
                >
                    <option value="">Semua</option>
                    <option
                        v-for="event in events"
                        :key="event.id"
                        :value="event.id"
                        :selected="filters.event === event.id"
                    >
                        {{ event.year }} · {{ event.name }}
                    </option>
                </select></label
            ><label
                v-if="kind === 'requirements'"
                class="grid gap-1 text-sm font-semibold"
                >Filter perlombaan<select
                    name="competition"
                    class="min-h-11 border-2 border-brand-ink bg-white px-2"
                >
                    <option value="">Semua</option>
                    <option
                        v-for="competition in competitions"
                        :key="competition.id"
                        :value="competition.id"
                        :selected="filters.competition === competition.id"
                    >
                        {{ competition.name }}
                    </option>
                </select></label
            >
        </form>
        <p
            v-if="!items.data.length"
            class="border-2 border-brand-ink bg-white p-5"
        >
            Belum ada data.
        </p>
        <article
            v-for="item in items.data"
            :key="item.id"
            class="border-2 border-brand-ink bg-white p-5"
        >
            <div class="flex flex-wrap justify-between gap-3">
                <div>
                    <h2 class="font-display text-xl">
                        {{ item.title || item.name }}
                    </h2>
                    <p>
                        {{ item.event?.year }} ·
                        {{
                            item.competition?.name ||
                            (item.competition_id
                                ? 'Perlombaan terkait'
                                : 'Event umum')
                        }}<span v-if="item.status">
                            · {{ statusLabel(item.status) }}</span
                        >
                    </p>
                    <p v-if="item.type" class="text-sm">
                        {{ requirementTypeLabel(item.type) }} ·
                        {{ scopeLabel(item.applies_to ?? '') }} ·
                        {{ item.is_required ? 'Wajib' : 'Opsional' }}
                    </p>
                    <p v-if="item.starts_at" class="text-sm">
                        {{
                            new Date(item.starts_at).toLocaleString('id-ID', {
                                timeZone: 'Asia/Jakarta',
                            })
                        }}
                    </p>
                </div>
            </div>
            <details class="mt-3">
                <summary class="cursor-pointer font-bold underline">
                    Edit
                </summary>
                <form
                    class="mt-3 grid gap-3 md:grid-cols-2"
                    @submit.prevent="update(item)"
                >
                    <template v-if="kind === 'requirements'"
                        ><label class="grid gap-1 text-sm"
                            >Nama<input
                                v-model="item.name"
                                :class="input" /></label
                        ><label class="grid gap-1 text-sm"
                            >Jenis<select v-model="item.type" :class="input">
                                <option value="document">Dokumen</option>
                                <option value="information">Informasi</option>
                                <option value="declaration">Pernyataan</option>
                            </select></label
                        ><label class="grid gap-1 text-sm"
                            >Cakupan<select
                                v-model="item.applies_to"
                                :class="input"
                            >
                                <option value="registration">
                                    Pendaftaran
                                </option>
                                <option value="member">Anggota</option>
                                <option value="participant">
                                    Peserta utama
                                </option>
                                <option value="advisor">Guru pembimbing</option>
                                <option value="substitute">
                                    Pemain cadangan
                                </option>
                            </select></label
                        ><label class="flex items-center gap-2"
                            ><input
                                v-model="item.is_required"
                                type="checkbox"
                            />
                            Wajib</label
                        ><label class="grid gap-1 text-sm"
                            >MIME types (pisahkan koma)<input
                                :value="item.allowed_mime_types?.join(', ')"
                                class="min-h-11 border-2 border-brand-ink px-3"
                                @change="
                                    item.allowed_mime_types = (
                                        $event.target as HTMLInputElement
                                    ).value
                                        .split(',')
                                        .map((value) => value.trim())
                                        .filter(Boolean)
                                " /></label
                        ><label class="grid gap-1 text-sm"
                            >Ukuran maksimum KB<input
                                v-model.number="item.maximum_file_size_kb"
                                type="number"
                                min="1"
                                max="512000"
                                :class="input" /></label
                        ><label class="grid gap-1 text-sm"
                            >Kunci grup alternatif<input
                                v-model="item.group_key"
                                :class="input"
                                placeholder="hackathon_integrity" /></label
                        ><label class="grid gap-1 text-sm"
                            >Opsi lampiran<select
                                v-model="item.group_option"
                                :class="input"
                            >
                                <option :value="null">Tanpa grup</option>
                                <option value="combined">Gabungan</option>
                                <option value="separate">Terpisah</option>
                            </select></label
                        ><label class="grid gap-1 text-sm"
                            >Bagian opsi<select
                                v-model="item.group_part"
                                :class="input"
                            >
                                <option :value="null">—</option>
                                <option value="combined">Gabungan</option>
                                <option value="pact">Pakta Integritas</option>
                                <option value="ai_usage_log">
                                    AI Usage Log
                                </option>
                            </select></label
                        ><label class="grid gap-1 text-sm md:col-span-2"
                            >Instruksi<textarea
                                v-model="item.description"
                                :class="input"
                                rows="3"
                            /></label></template
                    ><template v-else-if="kind === 'timelines'"
                        ><label class="grid gap-1 text-sm"
                            >Judul<input
                                v-model="item.title"
                                :class="input" /></label
                        ><label class="grid gap-1 text-sm"
                            >Lokasi<input
                                v-model="item.location"
                                :class="input" /></label
                        ><label class="grid gap-1 text-sm"
                            >Mulai<input
                                v-model="item.starts_at"
                                type="datetime-local"
                                :class="input" /></label
                        ><label class="grid gap-1 text-sm"
                            >Selesai<input
                                v-model="item.ends_at"
                                type="datetime-local"
                                :class="input" /></label
                        ><label class="grid gap-1 text-sm md:col-span-2"
                            >Deskripsi<textarea
                                v-model="item.description"
                                :class="input"
                                rows="3"
                            /></label></template
                    ><template v-else
                        ><label class="grid gap-1 text-sm"
                            >Judul<input
                                v-model="item.title"
                                :class="input" /></label
                        ><label class="grid gap-1 text-sm"
                            >Slug<input
                                v-model="item.slug"
                                :class="input" /></label
                        ><label class="grid gap-1 text-sm"
                            >Status<select v-model="item.status" :class="input">
                                <option value="draft">Draf</option>
                                <option value="published">Publikasikan</option>
                                <option value="archived">Arsip</option>
                            </select></label
                        ><label class="grid gap-1 text-sm"
                            >Waktu publikasi<input
                                v-model="item.published_at"
                                type="datetime-local"
                                :class="input" /></label
                        ><label class="grid gap-1 text-sm md:col-span-2"
                            >Isi teks<textarea
                                v-model="item.content"
                                :class="input"
                                rows="6"
                            /></label></template
                    ><button
                        class="min-h-11 border-2 border-brand-ink bg-brand-lavender px-3 font-bold md:col-span-2"
                    >
                        Simpan perubahan
                    </button>
                </form>
            </details>
        </article>
        <nav class="flex flex-wrap gap-2">
            <Link
                v-for="link in items.links"
                :key="link.label"
                :href="link.url ?? endpoint(kind)"
                class="border-2 border-brand-ink px-3 py-2"
                :class="link.active ? 'bg-brand-gold font-bold' : 'bg-white'"
                >{{
                    link.label
                        .replace('&laquo; Previous', '← Sebelumnya')
                        .replace('Next &raquo;', 'Berikutnya →')
                }}</Link
            >
        </nav>
        <ConfirmActionDialog
            :open="pendingAnnouncement !== null"
            title="Publikasikan pengumuman?"
            description="Konten berstatus dipublikasikan dapat segera tampil di website sesuai waktu publikasi. Periksa kembali judul, isi, dan edisi terkait."
            confirm-label="Simpan dan publikasikan"
            @update:open="setAnnouncementOpen"
            @confirm="confirmAnnouncement"
        />
    </section>
</template>
