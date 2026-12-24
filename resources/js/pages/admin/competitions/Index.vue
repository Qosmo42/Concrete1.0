<script setup lang="ts">
import { Head, Link, router, useForm } from '@inertiajs/vue3';
import { ref } from 'vue';
import ConfirmActionDialog from '@/components/ConfirmActionDialog.vue';
import AdminLayout from '@/layouts/AdminLayout.vue';
import FormValidationSummary from '@/components/FormValidationSummary.vue';
defineOptions({ layout: AdminLayout });
type EventOption = { id: number; name: string; year: number };
type CompetitionRow = {
    id: number;
    event_id: number;
    name: string;
    slug: string;
    short_description: string | null;
    description: string | null;
    registration_type: string | null;
    minimum_members: number | null;
    maximum_members: number | null;
    quota: number | null;
    quota_policy: string;
    registration_fee_idr: number;
    team_size_configured: boolean;
    minimum_members_configured: boolean;
    eligibility_configured: boolean;
    eligible_school_levels: string[];
    duplicate_registration_policy: string;
    registration_requirements_confirmed: boolean;
    maximum_members_includes_leader: boolean | null;
    substitute_limit: number | null;
    substitutes_required: boolean | null;
    substitute_documents_required: boolean | null;
    teacher_advisor_required: boolean;
    game_id_required: boolean;
    server_zone_id_required: boolean | null;
    instrument_roles_required: boolean;
    finalist_limit: number | null;
    registration_opens_at: string | null;
    registration_closes_at: string | null;
    competition_starts_at: string | null;
    competition_ends_at: string | null;
    status: string;
    sort_order: number;
    registrations_count: number;
    registration_enabled: boolean;
    event: EventOption;
};
const props = defineProps<{
    competitions: {
        data: CompetitionRow[];
        links: { url: string | null; label: string; active: boolean }[];
    };
    events: EventOption[];
    filters: { event?: number };
}>();
const form = useForm({
    event_id: props.filters.event ?? props.events[0]?.id ?? '',
    name: '',
    slug: '',
    short_description: '',
    description: '',
    registration_type: '',
    minimum_members: null as number | null,
    maximum_members: null as number | null,
    quota: null as number | null,
    quota_policy: 'unconfigured',
    registration_fee_idr: 0,
    team_size_configured: false,
    minimum_members_configured: false,
    eligibility_configured: false,
    eligible_school_levels: [] as string[],
    duplicate_registration_policy: 'unconfigured',
    registration_requirements_confirmed: false,
    maximum_members_includes_leader: null as boolean | null,
    substitute_limit: null as number | null,
    substitutes_required: null as boolean | null,
    substitute_documents_required: null as boolean | null,
    teacher_advisor_required: false,
    game_id_required: false,
    server_zone_id_required: null as boolean | null,
    instrument_roles_required: false,
    finalist_limit: null as number | null,
    registration_opens_at: '',
    registration_closes_at: '',
    competition_starts_at: '',
    competition_ends_at: '',
    sort_order: 0,
});
const input = 'min-h-11 w-full border-2 border-brand-ink bg-white px-3';
function save(item: CompetitionRow) {
    useForm({
        event_id: item.event_id,
        name: item.name,
        slug: item.slug,
        short_description: item.short_description ?? '',
        description: item.description ?? '',
        registration_type: item.registration_type ?? '',
        minimum_members: item.minimum_members,
        maximum_members: item.maximum_members,
        quota: item.quota,
        quota_policy: item.quota_policy,
        registration_fee_idr: item.registration_fee_idr,
        team_size_configured: item.team_size_configured,
        minimum_members_configured: item.minimum_members_configured,
        eligibility_configured: item.eligibility_configured,
        eligible_school_levels: item.eligible_school_levels,
        duplicate_registration_policy: item.duplicate_registration_policy,
        registration_requirements_confirmed:
            item.registration_requirements_confirmed,
        maximum_members_includes_leader: item.maximum_members_includes_leader,
        substitute_limit: item.substitute_limit,
        substitutes_required: item.substitutes_required,
        substitute_documents_required: item.substitute_documents_required,
        teacher_advisor_required: item.teacher_advisor_required,
        game_id_required: item.game_id_required,
        server_zone_id_required: item.server_zone_id_required,
        instrument_roles_required: item.instrument_roles_required,
        finalist_limit: item.finalist_limit,
        registration_opens_at: item.registration_opens_at?.slice(0, 16) ?? '',
        registration_closes_at: item.registration_closes_at?.slice(0, 16) ?? '',
        competition_starts_at: item.competition_starts_at?.slice(0, 16) ?? '',
        competition_ends_at: item.competition_ends_at?.slice(0, 16) ?? '',
        sort_order: item.sort_order,
    }).patch(`/admin/competitions/${item.id}`);
}
const pendingAction = ref<{
    item: CompetitionRow;
    action:
        | 'publish'
        | 'unpublish'
        | 'activate-registration'
        | 'deactivate-registration';
} | null>(null);
const actionForm = useForm({});
function transition(
    item: CompetitionRow,
    action: 'publish' | 'unpublish',
): void {
    pendingAction.value = { item, action };
}
function registrationActivation(item: CompetitionRow, activate: boolean): void {
    pendingAction.value = {
        item,
        action: activate ? 'activate-registration' : 'deactivate-registration',
    };
}
function confirmAction(): void {
    if (!pendingAction.value) return;
    actionForm.post(
        `/admin/competitions/${pendingAction.value.item.id}/${pendingAction.value.action}`,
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
function filter(event: Event): void {
    router.get(
        '/admin/competitions',
        { event: (event.target as HTMLSelectElement).value || undefined },
        { preserveState: true, replace: true },
    );
}
</script>
<template>
    <Head title="Perlombaan" />
    <section class="space-y-5">
        <header>
            <h1 class="font-display text-3xl text-brand-deep-purple">
                Perlombaan
            </h1>
            <p class="mt-1 text-slate-700">
                Atur publikasi informasi dan konfigurasi yang benar-benar telah
                disetujui.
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
            class="grid gap-3 border-2 border-brand-ink bg-white p-5 shadow-brutal md:grid-cols-2"
            @submit.prevent="form.post('/admin/competitions')"
        >
            <h2 class="font-display text-xl md:col-span-2">
                Buat perlombaan sebagai draf
            </h2>
            <label class="grid gap-1 text-sm font-semibold"
                >Edisi event<select
                    v-model.number="form.event_id"
                    :class="input"
                    required
                >
                    <option
                        v-for="event in events"
                        :key="event.id"
                        :value="event.id"
                    >
                        {{ event.name }} · {{ event.year }}
                    </option>
                </select></label
            ><label class="grid gap-1 text-sm font-semibold"
                >Nama perlombaan<input
                    v-model="form.name"
                    :class="input"
                    required
                /><span class="text-red-700">{{
                    form.errors.name
                }}</span></label
            ><label class="grid gap-1 text-sm font-semibold"
                >Slug (opsional)<input
                    v-model="form.slug"
                    :class="input" /></label
            ><label class="grid gap-1 text-sm font-semibold"
                >Format pendaftaran<select
                    v-model="form.registration_type"
                    :class="input"
                >
                    <option value="">Belum dikonfigurasi</option>
                    <option value="individual">Individu</option>
                    <option value="team">Tim</option>
                </select></label
            ><label class="grid gap-1 text-sm font-semibold"
                >Minimum anggota<input
                    v-model.number="form.minimum_members"
                    type="number"
                    min="1"
                    :class="input" /></label
            ><label class="grid gap-1 text-sm font-semibold"
                >Kebijakan kapasitas<select
                    v-model="form.quota_policy"
                    :class="input"
                >
                    <option value="unconfigured">Belum dikonfigurasi</option>
                    <option value="unlimited">Tidak terbatas</option>
                    <option value="finite">Terbatas</option>
                </select></label
            ><label class="grid gap-1 text-sm font-semibold"
                >Biaya pendaftaran (IDR)<input
                    v-model.number="form.registration_fee_idr"
                    type="number"
                    min="0"
                    max="0"
                    :class="input" /></label
            ><label class="flex items-center gap-2"
                ><input
                    v-model="form.team_size_configured"
                    type="checkbox"
                />Aturan ukuran tim telah ditetapkan</label
            ><label class="flex items-center gap-2"
                ><input
                    v-model="form.minimum_members_configured"
                    type="checkbox"
                />Aturan minimum jumlah peserta telah diputuskan</label
            ><label class="flex items-center gap-2"
                ><input
                    v-model="form.eligibility_configured"
                    type="checkbox"
                />Persyaratan kelayakan peserta telah diputuskan</label
            ><label class="grid gap-1 text-sm font-semibold"
                >Jenjang yang memenuhi syarat<select
                    v-model="form.eligible_school_levels"
                    multiple
                    class="min-h-24 border-2 border-brand-ink bg-white p-2"
                >
                    <option value="sma">SMA</option>
                    <option value="smk">SMK</option>
                    <option value="ma">MA</option>
                    <option value="sederajat">Sederajat</option>
                </select></label
            ><label class="grid gap-1 text-sm font-semibold"
                >Kebijakan pendaftaran per akun dan perlombaan<select
                    v-model="form.duplicate_registration_policy"
                    :class="input"
                >
                    <option value="unconfigured">Belum diputuskan</option>
                    <option value="one_per_account_per_competition">
                        Satu pendaftaran
                    </option>
                    <option value="multiple_per_account_per_competition">
                        Beberapa pendaftaran
                    </option>
                </select></label
            ><label class="flex items-center gap-2"
                ><input
                    v-model="form.registration_requirements_confirmed"
                    type="checkbox"
                />Seluruh persyaratan pendaftaran telah dikonfirmasi</label
            ><label class="grid gap-1 text-sm font-semibold"
                >Maksimum anggota menghitung ketua?<select
                    v-model="form.maximum_members_includes_leader"
                    :class="input"
                >
                    <option :value="null">Belum dikonfirmasi</option>
                    <option :value="true">Ya</option>
                    <option :value="false">Tidak</option>
                </select></label
            ><label class="grid gap-1 text-sm font-semibold"
                >Batas cadangan<input
                    v-model.number="form.substitute_limit"
                    type="number"
                    min="0"
                    max="99"
                    :class="input" /></label
            ><label class="grid gap-1 text-sm font-semibold"
                >Cadangan wajib?<select
                    v-model="form.substitutes_required"
                    :class="input"
                >
                    <option :value="null">Belum dikonfirmasi</option>
                    <option :value="true">Ya</option>
                    <option :value="false">Tidak</option>
                </select></label
            ><label class="grid gap-1 text-sm font-semibold"
                >Dokumen cadangan wajib?<select
                    v-model="form.substitute_documents_required"
                    :class="input"
                >
                    <option :value="null">Belum dikonfirmasi</option>
                    <option :value="true">Ya</option>
                    <option :value="false">Tidak</option>
                </select></label
            ><label class="flex items-center gap-2"
                ><input
                    v-model="form.teacher_advisor_required"
                    type="checkbox"
                />Guru pembimbing wajib</label
            ><label class="flex items-center gap-2"
                ><input v-model="form.game_id_required" type="checkbox" />Game
                ID wajib</label
            ><label class="grid gap-1 text-sm font-semibold"
                >Server/zona game wajib?<select
                    v-model="form.server_zone_id_required"
                    :class="input"
                >
                    <option :value="null">Belum dikonfirmasi</option>
                    <option :value="true">Ya</option>
                    <option :value="false">Tidak</option>
                </select></label
            ><label class="flex items-center gap-2"
                ><input
                    v-model="form.instrument_roles_required"
                    type="checkbox"
                />Instrumen/peran anggota wajib</label
            ><label class="grid gap-1 text-sm font-semibold"
                >Batas finalis (maks. 10)<input
                    v-model.number="form.finalist_limit"
                    type="number"
                    min="1"
                    max="10"
                    :class="input" /></label
            ><label class="grid gap-1 text-sm font-semibold"
                >Maksimum anggota<input
                    v-model.number="form.maximum_members"
                    type="number"
                    min="1"
                    :class="input" /></label
            ><label class="grid gap-1 text-sm font-semibold"
                >Kuota (kebijakannya belum lengkap)<input
                    v-model.number="form.quota"
                    type="number"
                    min="1"
                    :class="input" /></label
            ><label class="grid gap-1 text-sm font-semibold"
                >Urutan tampilan<input
                    v-model.number="form.sort_order"
                    type="number"
                    min="0"
                    :class="input" /></label
            ><label class="grid gap-1 text-sm font-semibold"
                >Pendaftaran dibuka<input
                    v-model="form.registration_opens_at"
                    type="datetime-local"
                    :class="input" /></label
            ><label class="grid gap-1 text-sm font-semibold"
                >Pendaftaran ditutup<input
                    v-model="form.registration_closes_at"
                    type="datetime-local"
                    :class="input" /></label
            ><label class="grid gap-1 text-sm font-semibold"
                >Perlombaan dimulai<input
                    v-model="form.competition_starts_at"
                    type="datetime-local"
                    :class="input" /></label
            ><label class="grid gap-1 text-sm font-semibold"
                >Perlombaan berakhir<input
                    v-model="form.competition_ends_at"
                    type="datetime-local"
                    :class="input" /></label
            ><label class="grid gap-1 text-sm font-semibold md:col-span-2"
                >Deskripsi singkat<textarea
                    v-model="form.short_description"
                    :class="input"
                    rows="2"
                /></label
            ><label class="grid gap-1 text-sm font-semibold md:col-span-2"
                >Deskripsi<textarea
                    v-model="form.description"
                    :class="input"
                    rows="4"
                /></label
            ><button
                class="min-h-11 border-2 border-brand-ink bg-brand-gold px-4 font-bold md:col-span-2"
                :disabled="form.processing"
            >
                Simpan sebagai draf
            </button>
            <p class="text-sm text-amber-900 md:col-span-2">
                Pendaftaran tetap tertutup: kebijakan kuota, duplikasi,
                persetujuan dan privasi belum disepakati.
            </p>
        </form>
        <label class="flex flex-wrap items-center gap-3 font-semibold"
            >Filter edisi<select
                :value="filters.event ?? ''"
                class="min-h-11 border-2 border-brand-ink bg-white px-3"
                @change="filter"
            >
                <option value="">Semua edisi</option>
                <option
                    v-for="event in events"
                    :key="event.id"
                    :value="event.id"
                >
                    {{ event.year }} · {{ event.name }}
                </option>
            </select></label
        >
        <p
            v-if="!competitions.data.length"
            class="border-2 border-brand-ink bg-white p-6"
        >
            Belum ada perlombaan pada filter ini.
        </p>
        <article
            v-for="item in competitions.data"
            :key="item.id"
            class="border-2 border-brand-ink bg-white p-5"
        >
            <div class="flex flex-wrap justify-between gap-3">
                <div>
                    <h2 class="font-display text-xl">{{ item.name }}</h2>
                    <p>
                        {{ item.event.year }} · {{ item.status }} ·
                        {{ item.registrations_count }} pendaftaran tercatat
                    </p>
                </div>
                <div class="flex gap-2">
                    <button
                        v-if="item.status === 'draft'"
                        class="min-h-11 border-2 border-brand-ink bg-brand-gold px-3 font-bold"
                        @click="transition(item, 'publish')"
                    >
                        Publikasikan info</button
                    ><button
                        v-else-if="item.status === 'published'"
                        class="min-h-11 border-2 border-brand-ink px-3 font-bold"
                        @click="transition(item, 'unpublish')"
                    >
                        Tarik publikasi
                    </button>
                    <button
                        v-if="
                            item.event.year === 2027 &&
                            item.status === 'published'
                        "
                        class="min-h-11 border-2 border-brand-ink bg-brand-gold px-3 font-bold"
                        @click="
                            registrationActivation(
                                item,
                                !item.registration_enabled,
                            )
                        "
                    >
                        {{
                            item.registration_enabled
                                ? 'Tutup pendaftaran'
                                : 'Aktifkan pendaftaran'
                        }}
                    </button>
                </div>
            </div>
            <details class="mt-4">
                <summary class="cursor-pointer font-bold underline">
                    Edit informasi dan konfigurasi
                </summary>
                <form
                    class="mt-3 grid gap-3 md:grid-cols-2"
                    @submit.prevent="save(item)"
                >
                    <label class="grid gap-1 text-sm"
                        >Nama<input
                            v-model="item.name"
                            :class="input"
                            required /></label
                    ><label class="grid gap-1 text-sm"
                        >Edisi<select
                            v-model.number="item.event_id"
                            :class="input"
                            :disabled="item.registrations_count > 0"
                        >
                            <option
                                v-for="event in events"
                                :key="event.id"
                                :value="event.id"
                            >
                                {{ event.name }} · {{ event.year }}
                            </option>
                        </select></label
                    ><label class="grid gap-1 text-sm"
                        >Slug<input v-model="item.slug" :class="input" /></label
                    ><label class="grid gap-1 text-sm"
                        >Format<select
                            v-model="item.registration_type"
                            :class="input"
                        >
                            <option value="">Belum dikonfigurasi</option>
                            <option value="individual">Individu</option>
                            <option value="team">Tim</option>
                        </select></label
                    ><label class="grid gap-1 text-sm"
                        >Minimum anggota<input
                            v-model.number="item.minimum_members"
                            type="number"
                            min="1"
                            :class="input" /></label
                    ><label class="grid gap-1 text-sm"
                        >Kebijakan kapasitas<select
                            v-model="item.quota_policy"
                            :class="input"
                        >
                            <option value="unconfigured">
                                Belum dikonfigurasi
                            </option>
                            <option value="unlimited">Tidak terbatas</option>
                            <option value="finite">Terbatas</option>
                        </select></label
                    ><label class="grid gap-1 text-sm"
                        >Biaya pendaftaran (IDR)<input
                            v-model.number="item.registration_fee_idr"
                            type="number"
                            min="0"
                            max="0"
                            :class="input" /></label
                    ><label class="flex items-center gap-2"
                        ><input
                            v-model="item.team_size_configured"
                            type="checkbox"
                        />Aturan ukuran tim telah ditetapkan</label
                    ><label class="flex items-center gap-2"
                        ><input
                            v-model="item.minimum_members_configured"
                            type="checkbox"
                        />Aturan minimum peserta telah diputuskan</label
                    ><label class="flex items-center gap-2"
                        ><input
                            v-model="item.eligibility_configured"
                            type="checkbox"
                        />Kelayakan peserta telah diputuskan</label
                    ><label class="grid gap-1 text-sm"
                        >Jenjang yang memenuhi syarat<select
                            v-model="item.eligible_school_levels"
                            multiple
                            class="min-h-24 border-2 border-brand-ink bg-white p-2"
                        >
                            <option value="sma">SMA</option>
                            <option value="smk">SMK</option>
                            <option value="ma">MA</option>
                            <option value="sederajat">Sederajat</option>
                        </select></label
                    ><label class="grid gap-1 text-sm"
                        >Kebijakan pendaftaran per akun dan perlombaan<select
                            v-model="item.duplicate_registration_policy"
                            :class="input"
                        >
                            <option value="unconfigured">
                                Belum diputuskan
                            </option>
                            <option value="one_per_account_per_competition">
                                Satu pendaftaran
                            </option>
                            <option
                                value="multiple_per_account_per_competition"
                            >
                                Beberapa pendaftaran
                            </option>
                        </select></label
                    ><label class="flex items-center gap-2"
                        ><input
                            v-model="item.registration_requirements_confirmed"
                            type="checkbox"
                        />Persyaratan pendaftaran telah dikonfirmasi</label
                    ><label class="grid gap-1 text-sm"
                        >Maksimum anggota menghitung ketua?<select
                            v-model="item.maximum_members_includes_leader"
                            :class="input"
                        >
                            <option :value="null">Belum dikonfirmasi</option>
                            <option :value="true">Ya</option>
                            <option :value="false">Tidak</option>
                        </select></label
                    ><label class="grid gap-1 text-sm"
                        >Batas cadangan<input
                            v-model.number="item.substitute_limit"
                            type="number"
                            min="0"
                            max="99"
                            :class="input" /></label
                    ><label class="grid gap-1 text-sm"
                        >Cadangan wajib?<select
                            v-model="item.substitutes_required"
                            :class="input"
                        >
                            <option :value="null">Belum dikonfirmasi</option>
                            <option :value="true">Ya</option>
                            <option :value="false">Tidak</option>
                        </select></label
                    ><label class="grid gap-1 text-sm"
                        >Dokumen cadangan wajib?<select
                            v-model="item.substitute_documents_required"
                            :class="input"
                        >
                            <option :value="null">Belum dikonfirmasi</option>
                            <option :value="true">Ya</option>
                            <option :value="false">Tidak</option>
                        </select></label
                    ><label class="flex items-center gap-2"
                        ><input
                            v-model="item.teacher_advisor_required"
                            type="checkbox"
                        />Guru pembimbing wajib</label
                    ><label class="flex items-center gap-2"
                        ><input
                            v-model="item.game_id_required"
                            type="checkbox"
                        />Game ID wajib</label
                    ><label class="grid gap-1 text-sm"
                        >Server/zona game wajib?<select
                            v-model="item.server_zone_id_required"
                            :class="input"
                        >
                            <option :value="null">Belum dikonfirmasi</option>
                            <option :value="true">Ya</option>
                            <option :value="false">Tidak</option>
                        </select></label
                    ><label class="flex items-center gap-2"
                        ><input
                            v-model="item.instrument_roles_required"
                            type="checkbox"
                        />Instrumen/peran anggota wajib</label
                    ><label class="grid gap-1 text-sm"
                        >Batas finalis (maks. 10)<input
                            v-model.number="item.finalist_limit"
                            type="number"
                            min="1"
                            max="10"
                            :class="input" /></label
                    ><label class="grid gap-1 text-sm"
                        >Maksimum anggota<input
                            v-model.number="item.maximum_members"
                            type="number"
                            min="1"
                            :class="input" /></label
                    ><label class="grid gap-1 text-sm"
                        >Kuota<input
                            v-model.number="item.quota"
                            type="number"
                            min="1"
                            :class="input" /></label
                    ><label class="grid gap-1 text-sm"
                        >Urutan<input
                            v-model.number="item.sort_order"
                            type="number"
                            min="0"
                            :class="input" /></label
                    ><label class="grid gap-1 text-sm"
                        >Buka<input
                            v-model="item.registration_opens_at"
                            type="datetime-local"
                            :class="input" /></label
                    ><label class="grid gap-1 text-sm"
                        >Tutup<input
                            v-model="item.registration_closes_at"
                            type="datetime-local"
                            :class="input" /></label
                    ><label class="grid gap-1 text-sm"
                        >Kompetisi mulai<input
                            v-model="item.competition_starts_at"
                            type="datetime-local"
                            :class="input" /></label
                    ><label class="grid gap-1 text-sm"
                        >Kompetisi selesai<input
                            v-model="item.competition_ends_at"
                            type="datetime-local"
                            :class="input" /></label
                    ><label class="grid gap-1 text-sm md:col-span-2"
                        >Deskripsi singkat<textarea
                            v-model="item.short_description"
                            :class="input"
                            rows="2"
                        /></label
                    ><label class="grid gap-1 text-sm md:col-span-2"
                        >Deskripsi<textarea
                            v-model="item.description"
                            :class="input"
                            rows="4"
                        /></label
                    ><button
                        class="min-h-11 border-2 border-brand-ink bg-brand-lavender px-3 font-bold md:col-span-2"
                    >
                        Simpan perubahan
                    </button>
                </form>
            </details>
        </article>
        <nav class="flex flex-wrap gap-2" aria-label="Halaman perlombaan">
            <Link
                v-for="link in competitions.links"
                :key="link.label"
                :href="link.url ?? '/admin/competitions'"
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
                    ? 'Publikasikan kompetisi?'
                    : pendingAction?.action === 'unpublish'
                      ? 'Tarik publikasi kompetisi?'
                      : pendingAction?.action === 'activate-registration'
                        ? 'Aktifkan pendaftaran kompetisi?'
                        : 'Tutup pendaftaran kompetisi?'
            "
            :description="
                pendingAction?.action === 'activate-registration'
                    ? 'Lakukan hanya setelah seluruh gerbang resmi disetujui. Server tetap memeriksa kesiapan sebelum aktivasi.'
                    : pendingAction?.action === 'deactivate-registration'
                      ? 'Pendaftaran baru akan ditutup; riwayat peserta tetap tersimpan.'
                      : pendingAction?.action === 'publish'
                        ? 'Informasi kompetisi tampil publik, tetapi pendaftaran tetap tertutup.'
                        : 'Informasi kompetisi akan ditarik dari tampilan publik.'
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
