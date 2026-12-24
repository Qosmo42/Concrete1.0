<script setup lang="ts">
import { Form, Head, Link } from '@inertiajs/vue3';
import InputError from '@/components/InputError.vue';
import { Button } from '@/components/ui/button';
import ParticipantLayout from '@/layouts/ParticipantLayout.vue';

defineOptions({ layout: ParticipantLayout });

defineProps<{
    missing: { privacy: boolean; terms: boolean };
    versions: { privacy: string | null; terms: string | null };
    documentIds: { privacy: number | null; terms: number | null };
}>();
</script>

<template>
    <Head title="Persetujuan dokumen terbaru" />
    <section
        aria-labelledby="legal-acceptance-title"
        class="mx-auto max-w-2xl px-5 py-12 sm:py-16"
    >
        <p
            class="text-sm font-bold tracking-widest text-brand-purple uppercase"
        >
            Dokumen layanan
        </p>
        <h1
            id="legal-acceptance-title"
            class="mt-3 font-display text-3xl text-brand-deep-purple sm:text-4xl"
        >
            Tinjau dokumen terbaru
        </h1>
        <p class="mt-4 leading-relaxed text-brand-ink">
            Sebelum melanjutkan kegiatan peserta, baca dokumen yang berlaku.
            Persetujuan sebelumnya tetap tersimpan dalam riwayat akun Anda.
        </p>

        <Form
            action="/legal/acceptance"
            method="post"
            v-slot="{ errors, processing }"
            class="mt-8 space-y-6 rounded-2xl border-2 border-brand-deep-purple bg-white p-6 shadow-[6px_6px_0_#FBB83B] sm:p-8"
        >
            <div v-if="missing.privacy">
                <input type="hidden" name="privacy_document_id" :value="documentIds.privacy ?? ''" />
                <label class="flex items-start gap-3 leading-relaxed">
                    <input
                        type="checkbox"
                        name="privacy_acknowledged"
                        value="1"
                        required
                        class="mt-1"
                    />
                    <span>
                        Saya telah membaca dan memahami
                        <Link
                            href="/privacy-policy"
                            class="font-bold underline underline-offset-4"
                        >
                            Kebijakan Privasi versi {{ versions.privacy }}
                        </Link>
                        yang berlaku.
                    </span>
                </label>
                <InputError :message="errors.privacy_acknowledged" />
                <InputError
                    :message="errors.privacy_document_id"
                />
            </div>
            <div v-if="missing.terms">
                <input type="hidden" name="terms_document_id" :value="documentIds.terms ?? ''" />
                <label class="flex items-start gap-3 leading-relaxed">
                    <input
                        type="checkbox"
                        name="terms_accepted"
                        value="1"
                        required
                        class="mt-1"
                    />
                    <span>
                        Saya menyetujui
                        <Link
                            href="/terms-of-service"
                            class="font-bold underline underline-offset-4"
                        >
                            Syarat dan Ketentuan versi {{ versions.terms }}
                        </Link>
                        yang berlaku.
                    </span>
                </label>
                <InputError :message="errors.terms_accepted" />
                <InputError
                    :message="errors.terms_document_id"
                />
            </div>
            <Button type="submit" :disabled="processing"
                >Simpan dan lanjutkan</Button
            >
        </Form>
        <p class="mt-8 text-sm leading-relaxed">
            Perlu bantuan?
            <Link href="/contact" class="underline">Hubungi panitia</Link>. Anda
            juga dapat
            <Link href="/privacy-policy" class="underline"
                >membaca hak privasi</Link
            >
            atau keluar melalui menu akun.
        </p>
    </section>
</template>
