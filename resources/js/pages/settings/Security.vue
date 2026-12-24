<script setup lang="ts">
import { Form, Head } from '@inertiajs/vue3';
import SecurityController from '@/actions/App/Http/Controllers/Settings/SecurityController';
import Heading from '@/components/Heading.vue';
import InputError from '@/components/InputError.vue';
import PasswordInput from '@/components/PasswordInput.vue';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { edit } from '@/routes/security';
import type { Props as ManageTwoFactorProps } from '@/components/ManageTwoFactor.vue';
import ManageTwoFactor from '@/components/ManageTwoFactor.vue';

// oxfmt-ignore
type Props = {
    passwordRules: string;
    oauthProviders: string[];
    linkedOauthProviders: string[];
} &
    ManageTwoFactorProps;

const props = defineProps<Props>();

defineOptions({
    layout: {
        breadcrumbs: [
            {
                title: 'Pengaturan Keamanan',
                href: edit(),
            },
        ],
    },
});
</script>

<template>
    <Head title="Pengaturan Keamanan" />

    <h1 class="sr-only">Pengaturan Keamanan</h1>

    <div class="space-y-6">
        <Heading
            variant="small"
            title="Ubah kata sandi"
            description="Gunakan kata sandi yang kuat untuk menjaga keamanan akunmu."
        />

        <Form
            v-bind="SecurityController.update.form()"
            :options="{
                preserveScroll: true,
            }"
            reset-on-success
            :reset-on-error="[
                'password',
                'password_confirmation',
                'current_password',
            ]"
            class="space-y-6"
            v-slot="{ errors, processing, recentlySuccessful }"
        >
            <div class="grid gap-2">
                <Label for="current_password">Kata sandi saat ini</Label>
                <PasswordInput
                    id="current_password"
                    :aria-invalid="Boolean(errors.current_password)"
                    :aria-describedby="
                        errors.current_password
                            ? 'current_password-error'
                            : undefined
                    "
                    name="current_password"
                    class="mt-1 block w-full"
                    autocomplete="current-password"
                    placeholder="Kata sandi saat ini"
                />
                <InputError
                    id="current_password-error"
                    :message="errors.current_password"
                />
            </div>

            <div class="grid gap-2">
                <Label for="password">Kata sandi baru</Label>
                <PasswordInput
                    id="password"
                    :aria-invalid="Boolean(errors.password)"
                    :aria-describedby="
                        errors.password ? 'password-error' : undefined
                    "
                    name="password"
                    class="mt-1 block w-full"
                    autocomplete="new-password"
                    placeholder="Kata sandi baru"
                    :passwordrules="props.passwordRules"
                />
                <InputError id="password-error" :message="errors.password" />
            </div>

            <div class="grid gap-2">
                <Label for="password_confirmation">Konfirmasi kata sandi</Label>
                <PasswordInput
                    id="password_confirmation"
                    :aria-invalid="Boolean(errors.password_confirmation)"
                    :aria-describedby="
                        errors.password_confirmation
                            ? 'password_confirmation-error'
                            : undefined
                    "
                    name="password_confirmation"
                    class="mt-1 block w-full"
                    autocomplete="new-password"
                    placeholder="Konfirmasi kata sandi"
                    :passwordrules="props.passwordRules"
                />
                <InputError
                    id="password_confirmation-error"
                    :message="errors.password_confirmation"
                />
            </div>

            <div class="flex items-center gap-4">
                <Button
                    :disabled="processing"
                    data-test="update-password-button"
                >
                    {{ processing ? 'Menyimpan…' : 'Simpan kata sandi' }}
                </Button>
                <p role="status" class="text-sm font-medium">
                    {{ recentlySuccessful ? 'Kata sandi tersimpan.' : '' }}
                </p>
            </div>
        </Form>
    </div>

    <ManageTwoFactor
        :canManageTwoFactor="canManageTwoFactor"
        :requiresConfirmation="requiresConfirmation"
        :twoFactorEnabled="twoFactorEnabled"
        :twoFactorMandatory="twoFactorMandatory"
    />
    <section
        v-if="oauthProviders.length"
        class="space-y-3 border-t border-border pt-6"
    >
        <h2 class="text-xl font-bold">Akun terhubung</h2>
        <p class="text-sm text-muted-foreground">
            Hubungkan penyedia setelah masuk ke akun ini. Akun dengan alamat
            email yang sama tidak dihubungkan otomatis.
        </p>
        <div class="flex flex-wrap gap-3">
            <span
                v-for="provider in oauthProviders"
                :key="provider"
                class="inline-flex min-h-11 items-center rounded-md border border-input px-4 focus-visible:outline-2 focus-visible:outline-brand-purple"
            >
                <span v-if="linkedOauthProviders.includes(provider)"
                    >Google terhubung</span
                >
                <a v-else :href="`/settings/oauth/${provider}/link`"
                    >Hubungkan Google</a
                >
            </span>
        </div>
    </section>
</template>
