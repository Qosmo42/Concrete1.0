<script setup lang="ts">
import { Head, Link, useForm } from '@inertiajs/vue3';
import { ref } from 'vue';
import ConfirmActionDialog from '@/components/ConfirmActionDialog.vue';
import AdminLayout from '@/layouts/AdminLayout.vue';
import FormValidationSummary from '@/components/FormValidationSummary.vue';
defineOptions({ layout: AdminLayout });
type EventRow = {
    id: number;
    name: string;
    slug: string;
    year: number;
    organizer: string | null;
    description: string | null;
    venue: string | null;
    start_at: string | null;
    end_at: string | null;
    status: string;
    published_at: string | null;
    competitions_count: number;
};
const props = defineProps<{
    events: {
        data: EventRow[];
        links: { url: string | null; label: string; active: boolean }[];
    };
}>();
const create = useForm({
    name: '',
    slug: '',
    year: '' as number | string,
    organizer: 'Politeknik Artificial Intelligence Budi Mulia Dua',
    description: '',
    venue: '',
    start_at: '',
    end_at: '',
});
function edit(row: EventRow) {
    const form = useForm({
        name: row.name,
        slug: row.slug,
        year: row.year,
        organizer: row.organizer ?? '',
        description: row.description ?? '',
        venue: row.venue ?? '',
        start_at: row.start_at?.slice(0, 16) ?? '',
        end_at: row.end_at?.slice(0, 16) ?? '',
    });
    form.patch(`/admin/events/${row.id}`);
}
const pendingAction = ref<{
    row: EventRow;
    action: 'publish' | 'unpublish';
} | null>(null);
const actionForm = useForm({});
function publish(row: EventRow, action: 'publish' | 'unpublish'): void {
    pendingAction.value = { row, action };
}
function confirmAction(): void {
    if (!pendingAction.value) return;
    actionForm.post(
        `/admin/events/${pendingAction.value.row.id}/${pendingAction.value.action}`,
        {
            onSuccess: () => {
                pendingAction.value = null;
            },
        },
    );
}
function setActionOpen(open: boolean): void {
    if (!open) pendingAction.value = null;
}
const input = 'min-h-11 w-full border-2 border-brand-ink bg-white px-3';
</script>
<template>
    <Head title="Edisi Event" />
    <section class="space-y-5">
        <header>
            <h1 class="font-display text-3xl text-brand-deep-purple">
                Edisi event
            </h1>
            <p class="mt-1 text-slate-700">
                Kelola informasi setiap edisi. Publikasi tidak mengaktifkan
                pendaftaran.
            </p>
        </header>
        <FormValidationSummary :errors="$page.props.errors" />
        <form
            class="grid gap-3 border-2 border-brand-ink bg-white p-5 shadow-brutal md:grid-cols-2"
            @submit.prevent="create.post('/admin/events')"
        >
            <h2 class="font-display text-xl md:col-span-2">
                Buat edisi sebagai draf
            </h2>
            <label class="grid gap-1 text-sm font-semibold"
                >Nama event<input
                    v-model="create.name"
                    :class="input"
                    required
                    maxlength="160"
                /><span class="text-red-700">{{
                    create.errors.name
                }}</span></label
            ><label class="grid gap-1 text-sm font-semibold"
                >Tahun<input
                    v-model.number="create.year"
                    type="number"
                    :class="input"
                    required
                /><span class="text-red-700">{{
                    create.errors.year
                }}</span></label
            ><label class="grid gap-1 text-sm font-semibold"
                >Slug (opsional)<input
                    v-model="create.slug"
                    :class="input"
                /><span class="text-red-700">{{
                    create.errors.slug
                }}</span></label
            ><label class="grid gap-1 text-sm font-semibold"
                >Penyelenggara<input
                    v-model="create.organizer"
                    :class="input" /></label
            ><label class="grid gap-1 text-sm font-semibold"
                >Mulai<input
                    v-model="create.start_at"
                    type="datetime-local"
                    :class="input" /></label
            ><label class="grid gap-1 text-sm font-semibold"
                >Selesai<input
                    v-model="create.end_at"
                    type="datetime-local"
                    :class="input" /></label
            ><label class="grid gap-1 text-sm font-semibold md:col-span-2"
                >Lokasi<input v-model="create.venue" :class="input" /></label
            ><label class="grid gap-1 text-sm font-semibold md:col-span-2"
                >Deskripsi<textarea
                    v-model="create.description"
                    :class="input"
                    rows="3"
                /></label
            ><button
                class="min-h-11 border-2 border-brand-ink bg-brand-gold px-4 font-bold md:col-span-2"
                :disabled="create.processing"
            >
                Simpan sebagai draf
            </button>
        </form>
        <div
            v-if="!events.data.length"
            class="border-2 border-brand-ink bg-white p-6"
        >
            Belum ada edisi event.
        </div>
        <article
            v-for="event in events.data"
            :key="event.id"
            class="border-2 border-brand-ink bg-white p-5"
        >
            <div class="flex flex-wrap items-start justify-between gap-3">
                <div>
                    <h2 class="font-display text-xl">
                        {{ event.name }} · {{ event.year }}
                    </h2>
                    <p class="mt-1 text-sm">
                        {{
                            event.status === 'published'
                                ? 'Dipublikasikan'
                                : 'Draf'
                        }}
                        · {{ event.competitions_count }} perlombaan
                    </p>
                </div>
                <div class="flex gap-2">
                    <button
                        v-if="event.status === 'draft'"
                        class="min-h-11 border-2 border-brand-ink bg-brand-gold px-3 font-bold"
                        @click="publish(event, 'publish')"
                    >
                        Publikasikan</button
                    ><button
                        v-else-if="event.status === 'published'"
                        class="min-h-11 border-2 border-brand-ink px-3 font-bold"
                        @click="publish(event, 'unpublish')"
                    >
                        Kembalikan ke draf
                    </button>
                </div>
            </div>
            <details class="mt-4">
                <summary class="cursor-pointer font-bold underline">
                    Ubah informasi event
                </summary>
                <form
                    class="mt-3 grid gap-3 md:grid-cols-2"
                    @submit.prevent="edit(event)"
                >
                    <label class="grid gap-1 text-sm"
                        >Nama<input
                            v-model="event.name"
                            :class="input" /></label
                    ><label class="grid gap-1 text-sm"
                        >Tahun<input
                            v-model.number="event.year"
                            type="number"
                            :class="input" /></label
                    ><label class="grid gap-1 text-sm"
                        >Slug<input
                            v-model="event.slug"
                            :class="input" /></label
                    ><label class="grid gap-1 text-sm"
                        >Penyelenggara<input
                            v-model="event.organizer"
                            :class="input" /></label
                    ><label class="grid gap-1 text-sm"
                        >Tanggal mulai<input
                            v-model="event.start_at"
                            type="datetime-local"
                            :class="input" /></label
                    ><label class="grid gap-1 text-sm"
                        >Tanggal selesai<input
                            v-model="event.end_at"
                            type="datetime-local"
                            :class="input" /></label
                    ><label class="grid gap-1 text-sm md:col-span-2"
                        >Lokasi<input
                            v-model="event.venue"
                            :class="input" /></label
                    ><label class="grid gap-1 text-sm md:col-span-2"
                        >Deskripsi<textarea
                            v-model="event.description"
                            :class="input"
                            rows="3"
                        /></label
                    ><button
                        class="min-h-11 border-2 border-brand-ink bg-brand-lavender px-3 font-bold md:col-span-2"
                    >
                        Simpan perubahan
                    </button>
                </form>
            </details>
        </article>
        <nav class="flex flex-wrap gap-2" aria-label="Halaman event">
            <Link
                v-for="link in events.links"
                :key="link.label"
                :href="link.url ?? '#admin-main'"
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
            :open="pendingAction !== null"
            :title="
                pendingAction?.action === 'publish'
                    ? 'Publikasikan edisi?'
                    : pendingAction?.action === 'unpublish'
                      ? 'Tarik publikasi edisi?'
                      : 'Catat kesiapan kebijakan?'
            "
            :description="
                pendingAction?.action === 'publish'
                    ? 'Informasi edisi akan tampil publik; pendaftaran tetap tertutup.'
                    : pendingAction?.action === 'unpublish'
                      ? 'Informasi edisi tidak lagi tampil publik. Riwayat tetap tersimpan.'
                      : 'Catat hanya setelah persetujuan resmi telah diverifikasi. Tindakan ini tidak membuka pendaftaran.'
            "
            confirm-label="Konfirmasi tindakan"
            :processing="actionForm.processing"
            @update:open="setActionOpen"
            @confirm="confirmAction"
        >
            <FormValidationSummary :errors="actionForm.errors" />
        </ConfirmActionDialog>
    </section>
</template>
