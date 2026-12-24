<script setup lang="ts">
import { Form, Head } from '@inertiajs/vue3';
import { ArrowRight } from '@lucide/vue';
import InputError from '@/components/InputError.vue';
import PasswordInput from '@/components/PasswordInput.vue';
import TextLink from '@/components/TextLink.vue';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Spinner } from '@/components/ui/spinner';
import { store } from '@/routes/login';
import { request } from '@/routes/password';

defineOptions({
    layout: {
        title: 'Halo, pejuang!',
        description: 'Masuk ke akun COLLECTIVA untuk melanjutkan perjalananmu.',
        mascotPose: 'welcome',
    },
});

defineProps<{
    status?: string;
    canRegister: boolean;
    canResetPassword: boolean;
    oauthProviders: string[];
}>();
</script>

<template>
    <Head title="Masuk" />

    <div
        v-if="status"
        role="status"
        class="mb-4 text-center text-sm font-medium text-green-600"
    >
        {{ status }}
    </div>
    <InputError :message="$page.props.errors?.oauth" class="mb-4" />

    <Form
        v-bind="store.form()"
        :reset-on-success="['password']"
        v-slot="{ errors, processing }"
        class="flex flex-col gap-6"
    >
        <div class="grid gap-6">
            <div class="grid gap-2">
                <Label for="email">Alamat email</Label>
                <Input
                    id="email"
                    type="email"
                    name="email"
                    :aria-invalid="Boolean(errors.email)"
                    :aria-describedby="errors.email ? 'email-error' : undefined"
                    required
                    autocomplete="username"
                    placeholder="email@example.com"
                />
                <InputError id="email-error" :message="errors.email" />
            </div>

            <div class="grid gap-2">
                <div class="flex items-center justify-between">
                    <Label for="password">Kata sandi</Label>
                    <TextLink
                        v-if="canResetPassword"
                        :href="request()"
                        class="text-sm"
                    >
                        Lupa kata sandi?
                    </TextLink>
                </div>
                <PasswordInput
                    id="password"
                    name="password"
                    :aria-invalid="Boolean(errors.password)"
                    :aria-describedby="
                        errors.password ? 'password-error' : undefined
                    "
                    required
                    autocomplete="current-password"
                    placeholder="Kata sandi"
                />
                <InputError id="password-error" :message="errors.password" />
            </div>

            <Button
                type="submit"
                class="mt-4 w-full"
                :disabled="processing"
                data-test="login-button"
            >
                <Spinner v-if="processing" />
                {{ processing ? 'Sedang masuk…' : 'Masuk sekarang' }}
                <ArrowRight v-if="!processing" :size="17" aria-hidden="true" />
            </Button>
        </div>

        <div
            v-if="canRegister"
            class="text-center text-sm text-muted-foreground"
        >
            Belum punya akun?
            <TextLink href="/register">Buat akun</TextLink>
        </div>
    </Form>
    <div
        v-if="oauthProviders.length"
        class="mt-6 grid gap-3 border-t border-border pt-6"
    >
        <a
            v-if="oauthProviders.includes('google')"
            href="/auth/google/redirect"
            class="flex min-h-11 items-center justify-center rounded-md border border-input px-4 font-semibold hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-purple"
            >Masuk dengan Google</a
        >
    </div>
    <p class="mt-6 text-center text-xs text-muted-foreground">
        <a href="/privacy-policy" class="underline">Kebijakan Privasi</a>
        · <a href="/terms-of-service" class="underline">Ketentuan Layanan</a>
    </p>
</template>
