<script setup lang="ts">
import { router, useForm } from '@inertiajs/vue3';
import { onUnmounted, ref, watch } from 'vue';
import ConfirmActionDialog from '@/components/ConfirmActionDialog.vue';

const props = defineProps<{
    registrationId: number;
    disabled?: boolean;
    competition: {
        gameIdRequired: boolean;
        serverZoneIdRequired: boolean | null;
        instrumentRolesRequired: boolean;
    };
    member: {
        id: number;
        fullName: string;
        schoolName: string | null;
        schoolLevel: string | null;
        nisn: string | null;
        nip: string | null;
        gameId: string | null;
        gameServerId: string | null;
        instrumentRoles: string[];
        role: string;
    };
}>();
const emit = defineEmits<{ dirtyChange: [id: number, dirty: boolean] }>();
const removeOpen = ref(false);
const removing = ref(false);

const form = useForm({
    fullName: props.member.fullName,
    schoolName: props.member.schoolName ?? '',
    schoolLevel: props.member.schoolLevel ?? '',
    nisn: props.member.nisn ?? '',
    nip: props.member.nip ?? '',
    gameId: props.member.gameId ?? '',
    gameServerId: props.member.gameServerId ?? '',
    instrumentRoles: props.member.instrumentRoles ?? [],
});

const save = () =>
    form.patch(
        `/registrations/${props.registrationId}/members/${props.member.id}`,
        { preserveScroll: true, onSuccess: () => form.defaults() },
    );
const remove = () => {
    removing.value = true;
    router.delete(
        `/registrations/${props.registrationId}/members/${props.member.id}`,
        {
            preserveScroll: true,
            onSuccess: () => {
                removeOpen.value = false;
            },
            onFinish: () => {
                removing.value = false;
            },
        },
    );
};
watch(
    () => form.isDirty,
    (dirty) => emit('dirtyChange', props.member.id, dirty),
    { immediate: true },
);
onUnmounted(() => emit('dirtyChange', props.member.id, false));
</script>

<template>
    <form
        class="grid gap-3 border-2 border-brand-ink/30 bg-white p-4 sm:grid-cols-2"
        @submit.prevent="save"
    >
        <label class="grid gap-1 text-sm font-semibold"
            >Nama lengkap
            <input
                v-model="form.fullName"
                :disabled="disabled || form.processing"
                required
                maxlength="160"
                class="registration-input"
            />
        </label>
        <label
            v-if="member.role !== 'advisor'"
            class="grid gap-1 text-sm font-semibold"
            >Nama sekolah
            <input
                v-model="form.schoolName"
                :disabled="disabled || form.processing"
                required
                maxlength="255"
                class="registration-input"
            />
        </label>
        <label
            v-if="member.role !== 'advisor'"
            class="grid gap-1 text-sm font-semibold"
            >Jenjang
            <select
                v-model="form.schoolLevel"
                :disabled="disabled || form.processing"
                required
                class="registration-input"
            >
                <option value="">Pilih jenjang</option>
                <option value="sma">SMA</option>
                <option value="smk">SMK</option>
                <option value="ma">MA</option>
                <option value="sederajat">Sederajat</option>
            </select>
        </label>
        <label
            v-if="member.role === 'advisor'"
            class="grid gap-1 text-sm font-semibold"
            >NIP<input
                v-model="form.nip"
                required
                maxlength="64"
                class="registration-input"
        /></label>
        <label v-else class="grid gap-1 text-sm font-semibold"
            >NISN<input
                v-model="form.nisn"
                required
                maxlength="64"
                class="registration-input"
        /></label>
        <label
            v-if="competition.gameIdRequired && member.role !== 'advisor'"
            class="grid gap-1 text-sm font-semibold"
            >Game ID<input
                v-model="form.gameId"
                required
                class="registration-input"
        /></label>
        <label
            v-if="
                competition.serverZoneIdRequired === true &&
                member.role !== 'advisor'
            "
            class="grid gap-1 text-sm font-semibold"
            >ID server/zona<input
                v-model="form.gameServerId"
                required
                class="registration-input"
        /></label>
        <label
            v-if="
                competition.instrumentRolesRequired && member.role !== 'advisor'
            "
            class="grid gap-1 text-sm font-semibold"
            >Instrumen/peran<input
                :value="form.instrumentRoles.join(', ')"
                required
                class="registration-input"
                @input="
                    form.instrumentRoles = (
                        $event.target as HTMLInputElement
                    ).value
                        .split(',')
                        .map((item) => item.trim())
                        .filter(Boolean)
                "
        /></label>
        <div class="flex flex-wrap items-end gap-4">
            <button
                class="public-button public-button--secondary"
                type="submit"
                :disabled="disabled || form.processing"
            >
                Simpan
            </button>
            <button
                v-if="member.role !== 'leader'"
                class="font-bold text-red-800 underline"
                type="button"
                :disabled="disabled || form.processing"
                @click="removeOpen = true"
            >
                Hapus anggota
            </button>
            <span v-else class="text-sm font-bold">Ketua peserta</span>
        </div>
        <p
            v-if="
                form.errors.fullName ||
                form.errors.schoolName ||
                form.errors.schoolLevel
            "
            class="text-sm font-semibold text-red-800 sm:col-span-2"
            role="alert"
        >
            {{
                form.errors.fullName ||
                form.errors.schoolName ||
                form.errors.schoolLevel
            }}
        </p>
    </form>
    <ConfirmActionDialog
        v-model:open="removeOpen"
        title="Hapus anggota tim?"
        :description="`Data ${member.fullName} akan dihapus dari draf pendaftaran. Tindakan ini tidak dapat dibatalkan.`"
        confirm-label="Hapus anggota"
        :processing="removing"
        destructive
        @confirm="remove"
    />
</template>
