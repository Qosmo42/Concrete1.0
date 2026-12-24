<script setup lang="ts">
import { Form } from '@inertiajs/vue3';
import { ShieldCheck } from '@lucide/vue';
import { onUnmounted, ref } from 'vue';
import Heading from '@/components/Heading.vue';
import TwoFactorRecoveryCodes from '@/components/TwoFactorRecoveryCodes.vue';
import TwoFactorSetupModal from '@/components/TwoFactorSetupModal.vue';
import { Button } from '@/components/ui/button';
import { useTwoFactorAuth } from '@/composables/useTwoFactorAuth';
import { disable, enable } from '@/routes/two-factor';

export type Props = {
    canManageTwoFactor?: boolean;
    requiresConfirmation?: boolean;
    twoFactorEnabled?: boolean;
    twoFactorMandatory?: boolean;
};

withDefaults(defineProps<Props>(), {
    canManageTwoFactor: false,
    requiresConfirmation: false,
    twoFactorEnabled: false,
    twoFactorMandatory: false,
});

const { hasSetupData, clearTwoFactorAuthData } = useTwoFactorAuth();
const showSetupModal = ref<boolean>(false);

onUnmounted(() => clearTwoFactorAuthData());
</script>

<template>
    <div v-if="canManageTwoFactor" class="space-y-6">
        <Heading
            variant="small"
            title="Autentikasi dua faktor"
            :description="
                twoFactorMandatory
                    ? 'Wajib untuk akun administrator.'
                    : 'Tambahkan perlindungan ekstra untuk akun Anda.'
            "
        />

        <div
            v-if="!twoFactorEnabled"
            class="flex flex-col items-start justify-start space-y-4"
        >
            <p class="text-sm text-muted-foreground">
                Saat diaktifkan, Anda akan diminta memasukkan kode dari aplikasi
                autentikator ketika masuk.
            </p>

            <div>
                <Button v-if="hasSetupData" @click="showSetupModal = true">
                    <ShieldCheck />Lanjutkan pengaturan
                </Button>
                <Form
                    v-else
                    v-bind="enable.form()"
                    @success="showSetupModal = true"
                    #default="{ processing }"
                >
                    <Button type="submit" :disabled="processing">
                        {{
                            processing
                                ? 'Menyiapkan…'
                                : 'Aktifkan autentikasi dua faktor'
                        }}
                    </Button>
                </Form>
            </div>
        </div>

        <div v-else class="flex flex-col items-start justify-start space-y-4">
            <p class="text-sm text-muted-foreground">
                Autentikasi dua faktor aktif untuk akun ini.
            </p>

            <div class="relative inline">
                <Form
                    v-if="!twoFactorMandatory"
                    v-bind="disable.form()"
                    #default="{ processing }"
                >
                    <Button
                        variant="destructive"
                        type="submit"
                        :disabled="processing"
                    >
                        {{
                            processing
                                ? 'Memproses…'
                                : 'Nonaktifkan autentikasi dua faktor'
                        }}
                    </Button>
                </Form>
            </div>

            <TwoFactorRecoveryCodes v-if="twoFactorEnabled" />
        </div>

        <TwoFactorSetupModal
            v-model:isOpen="showSetupModal"
            :requiresConfirmation="requiresConfirmation"
            :twoFactorEnabled="twoFactorEnabled"
        />
    </div>
</template>
