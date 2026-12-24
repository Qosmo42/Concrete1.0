<script setup lang="ts">
import { Form, Head, setLayoutProps } from '@inertiajs/vue3';
import { computed, nextTick, ref, watchEffect } from 'vue';
import { Spinner } from '@/components/ui/spinner';
import { Label } from '@/components/ui/label';
import InputError from '@/components/InputError.vue';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { store } from '@/routes/two-factor/login';
import type { TwoFactorConfigContent } from '@/types';

const showRecoveryInput = ref<boolean>(false);
const code = ref<string>('');

const authConfigContent = computed<TwoFactorConfigContent>(() => {
    if (showRecoveryInput.value) {
        return {
            title: 'Masukkan kode pemulihan',
            description:
                'Gunakan salah satu kode pemulihan yang kamu simpan sebelumnya.',
            buttonText: 'Gunakan kode autentikasi',
        };
    }

    return {
        title: 'Verifikasi dua langkah',
        description:
            'Masukkan kode dari aplikasi autentikator untuk melanjutkan.',
        buttonText: 'Gunakan kode pemulihan',
    };
});

watchEffect(() => {
    setLayoutProps({
        title: authConfigContent.value.title,
        description: authConfigContent.value.description,
    });
});

const toggleRecoveryMode = async (clearErrors: () => void): Promise<void> => {
    showRecoveryInput.value = !showRecoveryInput.value;
    clearErrors();
    code.value = '';
    await nextTick();
    document
        .getElementById(showRecoveryInput.value ? 'recovery_code' : 'code')
        ?.focus();
};
</script>

<template>
    <Head :title="authConfigContent.title" />

    <div class="space-y-6">
        <template v-if="!showRecoveryInput">
            <Form
                v-bind="store.form()"
                class="space-y-4"
                reset-on-error
                @error="code = ''"
                #default="{ errors, processing, clearErrors }"
            >
                <div class="grid gap-2">
                    <Label for="code">Kode autentikasi</Label>
                    <Input
                        id="code"
                        v-model="code"
                        name="code"
                        type="text"
                        inputmode="numeric"
                        autocomplete="one-time-code"
                        maxlength="6"
                        pattern="[0-9]{6}"
                        required
                        :aria-invalid="Boolean(errors.code)"
                        :aria-describedby="
                            errors.code ? 'code-error' : undefined
                        "
                        class="font-mono tracking-widest"
                    />
                    <InputError id="code-error" :message="errors.code" />
                </div>
                <Button type="submit" class="w-full" :disabled="processing"
                    ><Spinner v-if="processing" />{{
                        processing ? 'Memeriksa…' : 'Lanjutkan'
                    }}</Button
                >
                <div class="text-center text-sm text-muted-foreground">
                    <button
                        type="button"
                        class="text-foreground underline decoration-neutral-300 underline-offset-4 transition-colors duration-300 ease-out hover:decoration-current! dark:decoration-neutral-500"
                        @click="() => toggleRecoveryMode(clearErrors)"
                    >
                        {{ authConfigContent.buttonText }}
                    </button>
                </div>
            </Form>
        </template>

        <template v-else>
            <Form
                v-bind="store.form()"
                class="space-y-4"
                reset-on-error
                #default="{ errors, processing, clearErrors }"
            >
                <Label for="recovery_code">Kode pemulihan</Label>
                <Input
                    id="recovery_code"
                    autocomplete="off"
                    spellcheck="false"
                    autocapitalize="none"
                    name="recovery_code"
                    :aria-invalid="Boolean(errors.recovery_code)"
                    :aria-describedby="
                        errors.recovery_code ? 'recovery_code-error' : undefined
                    "
                    type="text"
                    placeholder="Masukkan kode pemulihan"
                    required
                />
                <InputError
                    id="recovery_code-error"
                    :message="errors.recovery_code"
                />
                <Button type="submit" class="w-full" :disabled="processing"
                    ><Spinner v-if="processing" />{{
                        processing ? 'Memeriksa…' : 'Lanjutkan'
                    }}</Button
                >

                <div class="text-center text-sm text-muted-foreground">
                    <button
                        type="button"
                        class="text-foreground underline decoration-neutral-300 underline-offset-4 transition-colors duration-300 ease-out hover:decoration-current! dark:decoration-neutral-500"
                        @click="() => toggleRecoveryMode(clearErrors)"
                    >
                        {{ authConfigContent.buttonText }}
                    </button>
                </div>
            </Form>
        </template>
    </div>
</template>
