<script setup lang="ts">
import { Head, Link, useForm } from '@inertiajs/vue3';
import ParticipantLayout from '@/layouts/ParticipantLayout.vue';
import RegistrationStatusBadge from '@/components/participant/RegistrationStatusBadge.vue';
import RevisionNotice from '@/components/participant/RevisionNotice.vue';

defineOptions({ layout: ParticipantLayout });

const props = defineProps<{
    registration: {
        id: number;
        code: string;
        teamName: string | null;
        contactEmail: string | null;
        contactPhone: string | null;
        status: string;
        reviewNotes: string | null;
        members: {
            id: number;
            fullName: string;
            schoolName: string | null;
            schoolLevel: string | null;
            role: string;
        }[];
        documents: {
            id: number;
            requirementName: string;
            filename: string;
            memberId: number | null;
        }[];
        competition: {
            name: string;
            registrationType: string | null;
            minimumMembers: number | null;
            maximumMembers: number | null;
        };
    };
    editable: boolean;
    availability: { available: boolean; reason: string | null };
}>();
const form = useForm({ registration: '', members: '', documents: '', competitionAgreement: false });
const submit = () =>
    form.post(`/registrations/${props.registration.id}/submit`);
</script>

<template>
    <Head title="Tinjau Pendaftaran" />
    <section class="mx-auto max-w-4xl space-y-5">
        <header>
            <p class="text-sm font-bold text-brand-purple uppercase">
                LANGKAH 4
            </p>
            <h1 class="mt-2 font-display text-3xl text-brand-deep-purple">
                Tinjau pendaftaran
            </h1>
            <p class="mt-2">
                Pastikan semua informasi sudah benar sebelum dikirim ke panitia.
            </p>
        </header>
        <RevisionNotice
            v-if="registration.status === 'revision_required'"
            :notes="registration.reviewNotes"
        />
        <div
            v-if="!availability.available"
            class="border-2 border-brand-ink bg-brand-gold/30 p-4 text-sm"
            role="status"
        >
            <p class="font-bold">Pendaftaran belum dapat dikirim</p>
            <p class="mt-1">
                {{
                    availability.reason ||
                    'Informasi pendaftaran belum lengkap.'
                }}
            </p>
        </div>
        <div class="registration-panel">
            <h2 class="font-display text-xl">
                {{ registration.competition.name }}
            </h2>
            <dl class="mt-4 grid gap-3 sm:grid-cols-2">
                <div>
                    <dt class="text-sm font-bold">Kode</dt>
                    <dd>{{ registration.code }}</dd>
                </div>
                <div>
                    <dt class="text-sm font-bold">Status</dt>
                    <dd class="mt-1">
                        <RegistrationStatusBadge
                            :status="registration.status"
                        />
                    </dd>
                </div>
                <div>
                    <dt class="text-sm font-bold">Email kontak</dt>
                    <dd>{{ registration.contactEmail }}</dd>
                </div>
                <div v-if="registration.teamName">
                    <dt class="text-sm font-bold">Nama tim</dt>
                    <dd>{{ registration.teamName }}</dd>
                </div>
                <div v-if="registration.contactPhone">
                    <dt class="text-sm font-bold">Nomor kontak</dt>
                    <dd>{{ registration.contactPhone }}</dd>
                </div>
            </dl>
        </div>
        <div class="registration-panel">
            <h2 class="font-display text-xl">Data peserta</h2>
            <ul class="mt-4 divide-y">
                <li
                    v-for="member in registration.members"
                    :key="member.id"
                    class="py-3"
                >
                    <strong>{{ member.fullName }}</strong> ·
                    {{ member.role === 'leader' ? 'Ketua' : 'Anggota' }}
                    <p>
                        {{ member.schoolName || 'Sekolah belum diisi'
                        }}<span v-if="member.schoolLevel">
                            · {{ member.schoolLevel.toUpperCase() }}</span
                        >
                    </p>
                </li>
            </ul>
        </div>
        <div class="registration-panel">
            <h2 class="font-display text-xl">Dokumen</h2>
            <p class="mt-2 text-sm" role="status">
                {{ registration.documents.length }} berkas tercatat dalam draf.
                Sistem akan memeriksa kelengkapan dan keamanan berkas saat
                pendaftaran dikirim; berkas yang tercatat belum otomatis
                dinyatakan aman atau diterima panitia.
            </p>
            <ul
                v-if="registration.documents.length"
                class="mt-3 list-inside list-disc"
            >
                <li
                    v-for="document in registration.documents"
                    :key="document.id"
                >
                    {{ document.requirementName }} — {{ document.filename }}
                </li>
            </ul>
            <p v-else class="mt-2">
                Belum ada dokumen dalam draf ini. Daftar persyaratan tersedia di
                langkah Dokumen.
            </p>
        </div>
        <div
            v-if="editable"
            class="border-2 border-brand-ink bg-brand-lavender p-4"
        >
            <p>
                Setelah dikirim, pendaftaran menunggu verifikasi penyelenggara.
                Perubahan hanya dapat dilakukan jika penyelenggara meminta
                revisi.
            </p>
        </div>
        <label v-if="editable" class="flex items-start gap-2">
            <input v-model="form.competitionAgreement" type="checkbox" />
            <span>Saya menyetujui ketentuan mengikuti perlombaan.</span>
        </label>
        <p v-if="form.errors.competitionAgreement" class="font-semibold text-red-800" role="alert">
            {{ form.errors.competitionAgreement }}
        </p>
        <p
            v-if="
                form.errors.registration ||
                form.errors.members ||
                form.errors.documents
            "
            class="font-semibold text-red-800"
            role="alert"
        >
            {{
                form.errors.registration ||
                form.errors.members ||
                form.errors.documents
            }}
        </p>
        <div class="flex flex-wrap justify-between gap-4">
            <Link
                v-if="editable"
                :href="`/registrations/${registration.id}/edit`"
                class="public-button public-button--secondary"
                >Kembali mengedit</Link
            ><button
                v-if="editable"
                class="public-button public-button--gold"
                type="button"
                :disabled="form.processing"
                @click="submit"
            >
                {{ form.processing ? 'Mengirim…' : 'Kirim pendaftaran' }}
            </button>
        </div>
    </section>
</template>
