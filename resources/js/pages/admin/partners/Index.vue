<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue';
import { Head, Link, router, useForm } from '@inertiajs/vue3';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import PartnerShowcase from '@/components/public/PartnerShowcase.vue';
import ConfirmActionDialog from '@/components/ConfirmActionDialog.vue';
type Category = {
    id: number;
    name: string;
    display_order: number;
    visual_priority: number;
    is_active: boolean;
};
type Partner = {
    id: number;
    name: string;
    partnership_category_id: number;
    description: string | null;
    website_url: string | null;
    display_order: number;
    is_published: boolean;
};
const props = defineProps<{
    events: { id: number; name: string }[];
    eventId: number | null;
    categories: Category[];
    partners: {
        data: Partner[];
        prev_page_url: string | null;
        next_page_url: string | null;
        current_page: number;
        last_page: number;
    } | null;
    filters: { q?: string; visibility?: string; category?: string };
    maxKb: number;
    maxDimension: number;
}>();
const base = computed(() => `/admin/events/${props.eventId}/partnerships`);
const q = ref(props.filters.q ?? '');
const visibility = ref(props.filters.visibility ?? '');
const filterCategory = ref(props.filters.category ?? '');
function filter(eventId: number | null, reset = false) {
    router.get(
        '/admin/partners',
        reset
            ? { event: eventId }
            : {
                  event: eventId,
                  q: q.value,
                  visibility: visibility.value,
                  category: filterCategory.value,
              },
        { preserveState: false },
    );
}
const categoryId = ref<number | null>(null);
const category = useForm({
    name: '',
    display_order: 0,
    visual_priority: 1,
    is_active: true,
});
function editCategory(row?: Category) {
    categoryId.value = row?.id ?? null;
    category.reset();
    category.clearErrors();
    if (row)
        Object.assign(category, {
            name: row.name,
            display_order: row.display_order,
            visual_priority: row.visual_priority,
            is_active: row.is_active,
        });
}
const partnerId = ref<number | null>(null);
const partner = useForm({
    name: '',
    website_url: '',
    description: '',
    display_order: 0,
    partnership_category_id: props.categories[0]?.id ?? 0,
    is_published: false,
    logo: null as File | null,
});
const fileInput = ref<HTMLInputElement | null>(null);
function editPartner(row?: Partner) {
    partnerId.value = row?.id ?? null;
    partner.reset();
    partner.clearErrors();
    if (fileInput.value) fileInput.value.value = '';
    partner.partnership_category_id = props.categories[0]?.id ?? 0;
    if (row)
        Object.assign(partner, {
            name: row.name,
            website_url: row.website_url ?? '',
            description: row.description ?? '',
            display_order: row.display_order,
            partnership_category_id: row.partnership_category_id,
            is_published: row.is_published,
        });
}
watch(
    () => props.categories,
    (categories) => {
        if (!categories.some((c) => c.id === partner.partnership_category_id)) {
            partner.partnership_category_id = categories[0]?.id ?? 0;
        }
    },
);
const localLogo = ref('');
watch(
    () => partner.logo,
    (file) => {
        if (localLogo.value) URL.revokeObjectURL(localLogo.value);
        localLogo.value =
            file &&
            ['image/png', 'image/jpeg', 'image/webp'].includes(file.type)
                ? URL.createObjectURL(file)
                : '';
    },
);
onUnmounted(() => {
    if (localLogo.value) URL.revokeObjectURL(localLogo.value);
});
const selectedCategory = computed(() =>
    props.categories.find((c) => c.id === partner.partnership_category_id),
);
const logoVersion = ref(0);
const preview = computed(() => {
    const logo =
        localLogo.value ||
        (partnerId.value
            ? `${base.value}/partners/${partnerId.value}/logo?v=${logoVersion.value}`
            : '');
    if (!logo || !selectedCategory.value) return [];
    return [
        {
            name: selectedCategory.value.name,
            priority: selectedCategory.value.visual_priority,
            partners: [
                {
                    name: partner.name || 'Nama partner',
                    logo,
                    website: null,
                    description: partner.description,
                },
            ],
        },
    ];
});
function savePartner() {
    partner.post(
        base.value +
            '/partners' +
            (partnerId.value ? '/' + partnerId.value : ''),
        {
            forceFormData: true,
            preserveScroll: true,
            onSuccess: () => {
                logoVersion.value++;
                editPartner();
            },
        },
    );
}
const pendingRemoval = ref<{
    kind: 'partners' | 'categories';
    row: Partner | Category;
} | null>(null);
const removing = ref(false);
function remove(
    kind: 'partners' | 'categories',
    row: Partner | Category,
): void {
    pendingRemoval.value = { kind, row };
}
function confirmRemoval(): void {
    if (!pendingRemoval.value) return;
    removing.value = true;
    router.delete(
        `${base.value}/${pendingRemoval.value.kind}/${pendingRemoval.value.row.id}`,
        {
            preserveScroll: true,
            onSuccess: () => {
                pendingRemoval.value = null;
                editCategory();
                editPartner();
            },
            onFinish: () => {
                removing.value = false;
            },
        },
    );
}
function setRemovalOpen(open: boolean): void {
    if (!open) pendingRemoval.value = null;
}
</script>
<template>
    <Head title="Sponsor &amp; Partner" />
    <section class="partner-workspace space-y-8">
        <header>
            <h1 class="font-display text-3xl text-brand-deep-purple">
                Sponsor &amp; Partner
            </h1>
            <p class="mt-2">
                Kelola kategori, urutan logo, dan publikasi untuk tiap edisi
                acara.
            </p>
        </header>
        <label v-if="events.length"
            >Edisi acara<select
                :value="eventId"
                @change="
                    filter(
                        Number(($event.target as HTMLSelectElement).value),
                        true,
                    )
                "
            >
                <option v-for="e in events" :key="e.id" :value="e.id">
                    {{ e.name }}
                </option>
            </select></label
        >
        <p v-else>
            <Link href="/admin/events" class="underline">Buat edisi acara</Link>
            untuk mulai menambahkan partner.
        </p>
        <template v-if="eventId">
            <section class="space-y-4">
                <h2>Kategori kemitraan</h2>
                <ul class="divide-y">
                    <li
                        v-for="row in categories"
                        :key="row.id"
                        class="flex flex-wrap items-center gap-3 py-2"
                    >
                        <strong>{{ row.name }}</strong
                        ><span
                            >{{ row.is_active ? 'Aktif' : 'Tersembunyi' }} ·
                            Urutan {{ row.display_order }}</span
                        ><Button variant="outline" @click="editCategory(row)"
                            >Edit kategori</Button
                        ><Button
                            variant="ghost"
                            @click="remove('categories', row)"
                            >Hapus</Button
                        >
                    </li>
                </ul>
                <form
                    class="partner-form"
                    @submit.prevent="
                        category.post(
                            base +
                                '/categories' +
                                (categoryId ? '/' + categoryId : ''),
                            {
                                preserveScroll: true,
                                onSuccess: () => editCategory(),
                            },
                        )
                    "
                >
                    <h3>
                        {{ categoryId ? 'Edit kategori' : 'Tambah kategori' }}
                    </h3>
                    <label
                        >Nama kategori<Input
                            v-model="category.name"
                            maxlength="120"
                            required
                            placeholder="Misalnya Media Partner"
                    /></label>
                    <label
                        >Ukuran logo<select
                            v-model.number="category.visual_priority"
                        >
                            <option :value="1">Standar</option>
                            <option :value="2">Besar</option>
                            <option :value="3">Utama</option>
                        </select></label
                    >
                    <label
                        >Urutan kategori<Input
                            v-model.number="category.display_order"
                            type="number"
                            min="0"
                            max="9999"
                            required
                    /></label>
                    <label
                        ><span
                            ><input
                                v-model="category.is_active"
                                type="checkbox"
                            />
                            Kategori aktif</span
                        ></label
                    >
                    <div
                        v-if="Object.keys(category.errors).length"
                        role="alert"
                    >
                        <p v-for="error in category.errors" :key="error">
                            {{ error }}
                        </p>
                    </div>
                    <p v-if="$page.props.errors.category" role="alert">
                        {{ $page.props.errors.category }}
                    </p>
                    <div class="flex flex-wrap gap-2">
                        <Button :disabled="category.processing"
                            >Simpan kategori</Button
                        ><Button
                            v-if="categoryId"
                            type="button"
                            variant="outline"
                            @click="editCategory()"
                            >Batal</Button
                        >
                    </div>
                </form>
            </section>
            <section class="space-y-4">
                <h2>Daftar partner</h2>
                <form
                    class="flex flex-wrap items-end gap-3"
                    @submit.prevent="filter(eventId)"
                >
                    <label
                        >Nama partner<Input
                            v-model="q"
                            type="search"
                            maxlength="160" /></label
                    ><label
                        >Kategori<select v-model="filterCategory">
                            <option value="">Semua kategori</option>
                            <option
                                v-for="c in categories"
                                :key="c.id"
                                :value="c.id"
                            >
                                {{ c.name }}
                            </option>
                        </select></label
                    ><label
                        >Status<select v-model="visibility">
                            <option value="">Semua status</option>
                            <option value="published">Dipublikasikan</option>
                            <option value="draft">Draf</option>
                        </select></label
                    ><Button variant="outline">Tampilkan</Button>
                </form>
                <ul class="divide-y">
                    <li
                        v-for="row in partners?.data"
                        :key="row.id"
                        class="flex flex-wrap items-center gap-3 py-3"
                    >
                        <img
                            :src="`${base}/partners/${row.id}/logo?v=${logoVersion}`"
                            alt=""
                            width="64"
                            height="48"
                            loading="lazy"
                            class="h-12 w-16 bg-white object-contain"
                        />
                        <div class="min-w-0 flex-1">
                            <strong class="break-words">{{ row.name }}</strong>
                            <p class="text-sm">
                                {{
                                    categories.find(
                                        (c) =>
                                            c.id ===
                                            row.partnership_category_id,
                                    )?.name
                                }}
                                ·
                                {{
                                    row.is_published ? 'Dipublikasikan' : 'Draf'
                                }}
                                · Urutan {{ row.display_order }}
                            </p>
                        </div>
                        <a
                            href="#partner-form"
                            class="underline"
                            @click="editPartner(row)"
                            >Edit partner</a
                        ><Button
                            variant="ghost"
                            @click="remove('partners', row)"
                            >Hapus</Button
                        >
                    </li>
                </ul>
                <p v-if="!partners?.data.length">
                    Belum ada partner yang sesuai.
                </p>
                <nav
                    v-if="partners && partners.last_page > 1"
                    class="flex gap-4"
                    aria-label="Halaman daftar partner"
                >
                    <Link
                        v-if="partners.prev_page_url"
                        :href="partners.prev_page_url"
                        >Sebelumnya</Link
                    >{{ partners.current_page }} / {{ partners.last_page
                    }}<Link
                        v-if="partners.next_page_url"
                        :href="partners.next_page_url"
                        >Berikutnya</Link
                    >
                </nav>
            </section>
            <form
                v-if="categories.length"
                id="partner-form"
                class="partner-form scroll-mt-20"
                @submit.prevent="savePartner"
            >
                <h2>{{ partnerId ? 'Edit partner' : 'Tambah partner' }}</h2>
                <label
                    >Nama partner<Input
                        v-model="partner.name"
                        required
                        maxlength="160" /></label
                ><label
                    >Kategori<select
                        v-model.number="partner.partnership_category_id"
                        required
                    >
                        <option
                            v-for="c in categories"
                            :key="c.id"
                            :value="c.id"
                        >
                            {{ c.name }}
                        </option>
                    </select></label
                >
                <label
                    >Situs web (opsional)<Input
                        v-model="partner.website_url"
                        type="url"
                        placeholder="https://"
                        maxlength="2048" /></label
                ><label
                    >Urutan logo<Input
                        v-model.number="partner.display_order"
                        type="number"
                        min="0"
                        max="9999"
                        required
                /></label>
                <label
                    >Deskripsi (opsional)<textarea
                        v-model="partner.description"
                        maxlength="500"
                    /></label
                ><label
                    >Logo {{ partnerId ? 'pengganti (opsional)' : ''
                    }}<input
                        ref="fileInput"
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        :required="!partnerId"
                        @change="
                            partner.logo =
                                ($event.target as HTMLInputElement)
                                    .files?.[0] ?? null
                        "
                    /><small
                        >PNG, JPEG, atau WebP. Maksimal {{ maxKb }} KB dan
                        {{ maxDimension }} piksel per sisi.</small
                    ></label
                >
                <label
                    ><span
                        ><input
                            v-model="partner.is_published"
                            type="checkbox"
                        />
                        Publikasikan partner</span
                    ><small
                        >Logo tampil pada beranda edisi publik jika kategorinya
                        aktif.</small
                    ></label
                >
                <div
                    v-if="preview.length"
                    class="bg-brand-lavender/50 p-4 md:col-span-2"
                >
                    <h3>Pratinjau di beranda</h3>
                    <PartnerShowcase :groups="preview" />
                </div>
                <div v-if="Object.keys(partner.errors).length" role="alert">
                    <p v-for="error in partner.errors" :key="error">
                        {{ error }}
                    </p>
                </div>
                <div class="flex flex-wrap gap-2">
                    <Button :disabled="partner.processing"
                        >Simpan partner</Button
                    ><Button
                        v-if="partnerId"
                        type="button"
                        variant="outline"
                        @click="editPartner()"
                        >Batal</Button
                    >
                </div>
            </form>
            <p v-else>
                Tambahkan kategori untuk mengunggah logo partner pertama.
            </p>
        </template>
        <ConfirmActionDialog
            :open="pendingRemoval !== null"
            title="Hapus data partner?"
            :description="`Hapus ${pendingRemoval?.row.name ?? 'data ini'} dari edisi terpilih? Periksa dampaknya pada tampilan publik sebelum melanjutkan.`"
            confirm-label="Ya, hapus"
            :processing="removing"
            destructive
            @update:open="setRemovalOpen"
            @confirm="confirmRemoval"
        />
    </section>
</template>
<style scoped>
.partner-workspace h2 {
    font: 1.45rem var(--font-display);
    color: var(--color-brand-deep-purple);
}
.partner-workspace h3 {
    font-weight: 800;
}
.partner-workspace label {
    display: grid;
    align-content: start;
    gap: 0.35rem;
    font-size: 0.9rem;
    font-weight: 600;
}
.partner-workspace select,
.partner-workspace textarea,
.partner-workspace input[type='file'] {
    min-width: 0;
    max-width: 100%;
    padding: 0.5rem;
    border: 1px solid #a9a2b4;
    background: white;
    border-radius: 0.375rem;
}
.partner-form {
    display: grid;
    align-items: start;
    gap: 1rem;
    background: white;
    padding: 1.25rem;
    border: 1px solid var(--color-brand-lavender);
}
.partner-form > h2,
.partner-form > h3,
.partner-form > [role='alert'],
.partner-form > div:last-child {
    grid-column: 1/-1;
}
.partner-workspace [role='alert'] {
    color: #922e23;
}
@media (min-width: 768px) {
    .partner-form {
        grid-template-columns: repeat(2, minmax(0, 1fr));
    }
}
</style>
