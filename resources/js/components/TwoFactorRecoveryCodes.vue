<script setup lang="ts">
import { Form } from '@inertiajs/vue3';
import { Eye, EyeOff, LockKeyhole, RefreshCw } from '@lucide/vue';
import { ref } from 'vue';
import AlertError from '@/components/AlertError.vue';
import { Button } from '@/components/ui/button';
import {
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
} from '@/components/ui/card';
import { useTwoFactorAuth } from '@/composables/useTwoFactorAuth';
import { regenerateRecoveryCodes } from '@/routes/two-factor';

const { recoveryCodesList, fetchRecoveryCodes, errors } = useTwoFactorAuth();
const isRecoveryCodesVisible = ref<boolean>(false);
const fetching = ref(false);

const toggleRecoveryCodesVisibility = async () => {
    isRecoveryCodesVisible.value = !isRecoveryCodesVisible.value;

    if (
        isRecoveryCodesVisible.value &&
        !recoveryCodesList.value.length &&
        !fetching.value
    ) {
        fetching.value = true;
        try {
            await fetchRecoveryCodes();
        } finally {
            fetching.value = false;
        }
    }
};
</script>

<template>
    <Card class="w-full">
        <CardHeader>
            <CardTitle class="flex gap-3">
                <LockKeyhole class="size-4" />Kode pemulihan 2FA
            </CardTitle>
            <CardDescription>
                Kode pemulihan membantu Anda masuk kembali jika perangkat
                autentikator hilang. Simpan kode di tempat yang aman.
            </CardDescription>
        </CardHeader>
        <CardContent>
            <div
                class="flex flex-col gap-3 select-none sm:flex-row sm:items-center sm:justify-between"
            >
                <Button
                    @click="toggleRecoveryCodesVisibility"
                    :aria-expanded="isRecoveryCodesVisible"
                    aria-controls="account-recovery-codes"
                    class="w-fit"
                >
                    <component
                        :is="isRecoveryCodesVisible ? EyeOff : Eye"
                        class="size-4"
                    />
                    {{ isRecoveryCodesVisible ? 'Sembunyikan' : 'Lihat' }} kode
                    pemulihan
                </Button>

                <Form
                    v-if="isRecoveryCodesVisible && recoveryCodesList.length"
                    v-bind="regenerateRecoveryCodes.form()"
                    method="post"
                    :options="{ preserveScroll: true }"
                    @success="fetchRecoveryCodes"
                    #default="{ processing }"
                >
                    <Button
                        variant="secondary"
                        type="submit"
                        :disabled="processing"
                    >
                        <RefreshCw />
                        {{ processing ? 'Membuat kode…' : 'Buat ulang kode' }}
                    </Button>
                </Form>
            </div>
            <div
                id="account-recovery-codes"
                :hidden="!isRecoveryCodesVisible"
                :aria-busy="fetching"
            >
                <template v-if="isRecoveryCodesVisible">
                    <div v-if="errors?.length" class="mt-6">
                        <AlertError :errors="errors" />
                    </div>
                    <div v-else class="mt-3 space-y-3">
                        <div
                            class="grid gap-1 rounded-lg bg-muted p-4 font-mono text-sm"
                        >
                            <div
                                v-if="!recoveryCodesList.length"
                                class="space-y-2"
                            >
                                <div
                                    v-for="n in 8"
                                    :key="n"
                                    class="h-4 rounded bg-muted-foreground/20 motion-safe:animate-pulse"
                                ></div>
                            </div>
                            <div
                                v-else
                                v-for="(code, index) in recoveryCodesList"
                                :key="index"
                            >
                                {{ code }}
                            </div>
                        </div>
                        <p class="text-xs text-muted-foreground select-none">
                            Setiap kode hanya dapat digunakan sekali. Buat ulang
                            kode jika Anda memerlukan set baru.
                        </p>
                    </div>
                </template>
            </div>
        </CardContent>
    </Card>
</template>
