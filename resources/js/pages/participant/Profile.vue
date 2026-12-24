<script setup lang="ts">
import { Head, Link } from '@inertiajs/vue3';
import ParticipantLayout from '@/layouts/ParticipantLayout.vue';

defineOptions({ layout: ParticipantLayout });

defineProps<{
    profile: {
        name: string;
        email: string;
        emailVerified: boolean;
        joinedAt: string | null;
        registrationCount: number;
    };
}>();

const dateLabel = (value: string | null) =>
    value
        ? new Intl.DateTimeFormat('id-ID', {
              dateStyle: 'long',
              timeZone: 'Asia/Jakarta',
          }).format(new Date(value))
        : 'Belum tersedia';
</script>

<template>
    <Head title="Profil Saya" />
    <main class="mx-auto max-w-4xl space-y-7">
        <header class="border-l-4 border-brand-gold pl-5">
            <p
                class="text-sm font-bold tracking-wide text-brand-purple uppercase"
            >
                Area peserta
            </p>
            <h1 class="mt-2 font-display text-3xl text-brand-deep-purple">
                Profil saya
            </h1>
            <p class="mt-2 text-brand-ink/75">
                Informasi akun yang kamu gunakan untuk mengelola pendaftaran.
            </p>
        </header>
        <section
            aria-labelledby="account-heading"
            class="border-2 border-brand-ink bg-white p-6 shadow-brutal sm:p-8"
        >
            <h2
                id="account-heading"
                class="font-display text-xl text-brand-deep-purple"
            >
                Identitas akun
            </h2>
            <dl class="mt-5 grid gap-5 sm:grid-cols-2">
                <div>
                    <dt class="text-sm font-bold text-brand-ink/70">
                        Nama lengkap
                    </dt>
                    <dd class="mt-1 font-semibold">{{ profile.name }}</dd>
                </div>
                <div>
                    <dt class="text-sm font-bold text-brand-ink/70">Email</dt>
                    <dd class="mt-1 font-semibold break-all">
                        {{ profile.email }}
                    </dd>
                </div>
                <div>
                    <dt class="text-sm font-bold text-brand-ink/70">
                        Status email
                    </dt>
                    <dd class="mt-1 font-semibold">
                        {{
                            profile.emailVerified
                                ? 'Terverifikasi'
                                : 'Belum terverifikasi'
                        }}
                    </dd>
                </div>
                <div>
                    <dt class="text-sm font-bold text-brand-ink/70">
                        Bergabung
                    </dt>
                    <dd class="mt-1 font-semibold">
                        {{ dateLabel(profile.joinedAt) }}
                    </dd>
                </div>
            </dl>
            <p class="mt-6 text-sm leading-6">
                Untuk pendaftaran tim, cukup ketua yang memakai akun. Anggota
                tidak perlu membuat akun; ketua mengisi data mereka di formulir
                pendaftaran.
            </p>
            <div class="mt-6 flex flex-wrap gap-4">
                <Link
                    href="/registrations"
                    class="public-button public-button--gold inline-flex"
                    >Pendaftaran saya ({{ profile.registrationCount }})</Link
                >
                <Link
                    href="/settings/profile"
                    class="inline-flex min-h-11 items-center font-bold underline underline-offset-4"
                    >Pengaturan akun</Link
                >
            </div>
        </section>
    </main>
</template>
