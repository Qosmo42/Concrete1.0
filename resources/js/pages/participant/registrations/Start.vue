<script setup lang="ts">
import { Head, Link, useForm } from '@inertiajs/vue3';
import ParticipantLayout from '@/layouts/ParticipantLayout.vue';

defineOptions({ layout: ParticipantLayout });

const props = defineProps<{
    competition: {
        id: number;
        name: string;
        slug: string;
        eventYear: number | null;
        registrationType: string | null;
    };
    availability: { available: boolean; status: string; reason: string | null };
    existingRegistration: { id: number; sameCompetition: boolean } | null;
}>();

const form = useForm({ registration: '', school_consent_confirmed: false });
const start = () =>
    form.post(`/competitions/${props.competition.id}/registrations`);
</script>

<template>
    <Head :title="`Mulai Pendaftaran — ${competition.name}`" />
    <section
        class="mx-auto max-w-3xl rounded-3xl border border-brand-ink/10 bg-white p-6 shadow-sm sm:p-9"
    >
        <p class="text-sm font-bold text-brand-purple uppercase">
            PLAI COLLECTIVA {{ competition.eventYear ?? '' }}
        </p>
        <h1 class="mt-2 font-display text-3xl text-brand-deep-purple">
            {{ competition.name }}
        </h1>
        <p class="mt-4 leading-7">
            Pendaftaran dimulai setelah kamu menekan tombol di bawah. Kamu bisa
            menyimpan data sedikit demi sedikit selama periode pendaftaran.
        </p>
        <p class="mt-3 leading-7">
            Cukup ketua tim yang membuat akun dan mengisi pendaftaran. Anggota
            tidak perlu membuat akun; data anggota diisi pada formulir tim.
        </p>
        <div
            v-if="existingRegistration"
            class="mt-6 border-2 border-brand-ink bg-brand-lavender p-4"
            role="status"
        >
            <p class="font-bold">Satu lomba untuk setiap akun per edisi</p>
            <p class="mt-2">
                Kamu sudah punya pendaftaran di edisi ini. Lanjutkan atau lihat
                pendaftaran tersebut sebelum memilih tindakan berikutnya.
            </p>
            <Link
                :href="`/registrations/${existingRegistration.id}`"
                class="mt-3 inline-flex font-bold underline underline-offset-4"
                >Lihat pendaftaran saya</Link
            >
        </div>
        <div
            v-else-if="!availability.available"
            class="mt-6 border-2 border-brand-ink bg-brand-lavender p-4"
            role="status"
        >
            <p class="font-bold">Pendaftaran belum dibuka</p>
            <p class="mt-2">
                {{
                    availability.reason ||
                    'Pantau pengumuman resmi untuk kabar berikutnya.'
                }}
            </p>
        </div>
        <label
            v-if="availability.available && !existingRegistration"
            class="mt-6 flex items-start gap-3 text-sm"
        >
            <input
                v-model="form.school_consent_confirmed"
                type="checkbox"
                class="mt-1"
            />
            <span
                >Saya memastikan sekolah telah memfasilitasi persetujuan wali
                yang sah bagi peserta di bawah 18 tahun, dan peserta dewasa
                telah menyetujui pemrosesan datanya, sebelum saya memasukkan
                data peserta.</span
            >
        </label>
        <p
            v-if="form.errors.school_consent_confirmed"
            class="mt-2 text-sm text-red-800"
            role="alert"
        >
            {{ form.errors.school_consent_confirmed }}
        </p>
        <button
            v-else
            type="button"
            class="public-button public-button--gold mt-6"
            :disabled="form.processing"
            @click="start"
        >
            {{ form.processing ? 'Memproses…' : 'Mulai pendaftaran' }}
        </button>
        <p
            v-if="form.errors.registration"
            class="mt-3 text-sm font-semibold text-red-800"
            role="alert"
        >
            {{ form.errors.registration }}
        </p>
        <Link
            href="/participant/competitions"
            class="mt-6 inline-flex font-bold underline"
            >Kembali ke perlombaan</Link
        >
    </section>
</template>
