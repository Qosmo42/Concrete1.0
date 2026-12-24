<script setup lang="ts">
import { Form, Head } from '@inertiajs/vue3';
import InputError from '@/components/InputError.vue';
import PasswordRequirements from '@/components/PasswordRequirements.vue';
import PasswordInput from '@/components/PasswordInput.vue';
import TextLink from '@/components/TextLink.vue';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Spinner } from '@/components/ui/spinner';
import { login } from '@/routes';
import { ref } from 'vue';

const privacyConsent = ref(false);
const termsConsent = ref(false);

defineProps<{
    passwordRules: string;
    oauthProviders: string[];
    legalDocuments: {
        privacyId: number;
        termsId: number;
    };
}>();

defineOptions({
    layout: {
        title: 'Perjalananmu dimulai di sini.',
        description:
            'Pendaftaran hanya untuk ketua tim, bukan anggota tim. Seluruh pengelolaan dashboard dilakukan oleh ketua tim.',
        mascotPose: 'thinking',
        posterTopAligned: true,
    },
});
</script>

<template>
    <Head title="Daftar Akun" />

    <Form
        action="/register"
        method="post"
        :reset-on-success="['password', 'password_confirmation']"
        v-slot="{ errors, processing }"
        class="flex flex-col gap-6"
    >
        <input
            type="hidden"
            name="privacy_document_id"
            :value="legalDocuments.privacyId"
        />
        <input
            type="hidden"
            name="terms_document_id"
            :value="legalDocuments.termsId"
        />
        <div class="grid gap-6">
            <div class="grid gap-2">
                <Label for="name">Nama lengkap</Label>
                <Input
                    id="name"
                    type="text"
                    required
                    autocomplete="name"
                    name="name"
                    :aria-invalid="Boolean(errors.name)"
                    :aria-describedby="errors.name ? 'name-error' : undefined"
                    placeholder="Nama lengkap"
                />
                <InputError id="name-error" :message="errors.name" />
            </div>

            <div class="grid gap-2">
                <Label for="email">Alamat email</Label>
                <Input
                    id="email"
                    type="email"
                    required
                    autocomplete="email"
                    name="email"
                    :aria-invalid="Boolean(errors.email)"
                    :aria-describedby="errors.email ? 'email-error' : undefined"
                    placeholder="email@example.com"
                />
                <InputError id="email-error" :message="errors.email" />
            </div>

            <div class="grid gap-2">
                <Label for="password">Kata sandi</Label>
                <PasswordInput
                    id="password"
                    required
                    autocomplete="new-password"
                    name="password"
                    :aria-invalid="Boolean(errors.password)"
                    :aria-describedby="
                        errors.password
                            ? 'password-hint password-error'
                            : 'password-hint'
                    "
                    placeholder="Kata sandi"
                    :passwordrules="passwordRules"
                />
                <PasswordRequirements
                    id="password-hint"
                    :rules="passwordRules"
                />
                <InputError id="password-error" :message="errors.password" />
            </div>

            <div class="grid gap-2">
                <Label for="password_confirmation">Ulangi kata sandi</Label>
                <PasswordInput
                    id="password_confirmation"
                    required
                    autocomplete="new-password"
                    name="password_confirmation"
                    :aria-invalid="Boolean(errors.password_confirmation)"
                    :aria-describedby="
                        errors.password_confirmation
                            ? 'password_confirmation-error'
                            : undefined
                    "
                    placeholder="Konfirmasi kata sandi"
                    :passwordrules="passwordRules"
                />
                <InputError
                    id="password_confirmation-error"
                    :message="errors.password_confirmation"
                />
            </div>

            <label class="flex items-start gap-3 text-sm">
                <input
                    type="checkbox"
                    name="privacy_consent"
                    value="1"
                    v-model="privacyConsent"
                    required
                    class="mt-1"
                />
                <span
                    >Saya telah membaca
                    <a href="/privacy-policy" class="underline"
                        >Kebijakan Privasi</a
                    >
                    dan menyetujui pemrosesan data pendaftaran.</span
                >
            </label>
            <InputError :message="errors.privacy_consent" />
            <InputError :message="errors.privacy_document_id" />
            <label class="flex items-start gap-3 text-sm">
                <input
                    type="checkbox"
                    name="terms_consent"
                    value="1"
                    v-model="termsConsent"
                    required
                    class="mt-1"
                />
                <span
                    >Saya menyetujui
                    <a href="/terms-of-service" class="underline"
                        >Ketentuan Layanan</a
                    >.</span
                >
            </label>
            <InputError :message="errors.terms_consent" />
            <InputError :message="errors.terms_document_id" />
            <p
                v-if="oauthProviders.length"
                class="text-sm text-muted-foreground"
            >
                Persetujuan ini berlaku untuk pendaftaran dengan email maupun
                Google.
            </p>

            <Button
                type="submit"
                class="mt-2 w-full"
                :disabled="processing"
                data-test="register-user-button"
            >
                <Spinner v-if="processing" />
                {{ processing ? 'Membuat akun…' : 'Buat akun' }}
            </Button>
        </div>
    </Form>
    <div
        v-if="oauthProviders.length"
        class="mt-6 grid gap-3 border-t border-border pt-6"
    >
        <Form
            v-for="provider in oauthProviders"
            :key="provider"
            :action="`/auth/${provider}/register`"
            method="post"
            v-slot="{ errors, processing }"
            class="grid gap-2"
        >
            <input
                type="hidden"
                name="privacy_document_id"
                :value="legalDocuments.privacyId"
            />
            <input
                type="hidden"
                name="terms_document_id"
                :value="legalDocuments.termsId"
            />
            <input
                v-if="privacyConsent"
                type="hidden"
                name="privacy_consent"
                value="1"
            />
            <InputError :message="errors.privacy_consent" />
            <InputError :message="errors.privacy_document_id" />
            <input
                v-if="termsConsent"
                type="hidden"
                name="terms_consent"
                value="1"
            />
            <InputError :message="errors.terms_consent" />
            <InputError :message="errors.terms_document_id" />
            <Button
                type="submit"
                variant="outline"
                :disabled="processing || !privacyConsent || !termsConsent"
                class="min-h-11 w-full"
                >Daftar dengan Google</Button
            >
        </Form>
    </div>
    <div class="mt-6 text-center text-sm text-muted-foreground">
        Sudah punya akun?
        <TextLink :href="login()" class="underline underline-offset-4"
            >Masuk</TextLink
        >
    </div>
</template>
