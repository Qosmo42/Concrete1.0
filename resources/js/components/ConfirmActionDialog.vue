<script setup lang="ts">
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';

const props = withDefaults(
    defineProps<{
        open: boolean;
        title: string;
        description: string;
        confirmLabel: string;
        processing?: boolean;
        confirmDisabled?: boolean;
        destructive?: boolean;
    }>(),
    { processing: false, confirmDisabled: false, destructive: false },
);

const emit = defineEmits<{
    'update:open': [value: boolean];
    confirm: [];
}>();
function setOpen(value: boolean): void {
    if (!value && props.processing) return;
    emit('update:open', value);
}
</script>

<template>
    <Dialog :open="open" @update:open="setOpen">
        <DialogContent
            :show-close-button="!processing"
            class="motion-reduce:animate-none motion-reduce:transition-none"
        >
            <DialogHeader>
                <DialogTitle>{{ title }}</DialogTitle>
                <DialogDescription>{{ description }}</DialogDescription>
            </DialogHeader>
            <slot />
            <DialogFooter :show-close-button="false" class="gap-2">
                <button
                    type="button"
                    class="min-h-11 rounded-lg border-2 border-brand-ink px-4 font-bold disabled:cursor-not-allowed disabled:opacity-60"
                    :disabled="processing"
                    @click="setOpen(false)"
                >
                    Batal
                </button>
                <button
                    type="button"
                    class="min-h-11 rounded-lg border-2 border-brand-ink px-4 font-bold"
                    :class="
                        destructive
                            ? 'bg-[#fff0ed] text-red-900'
                            : 'bg-brand-gold text-brand-ink'
                    "
                    :disabled="processing || confirmDisabled"
                    @click="emit('confirm')"
                >
                    {{ processing ? 'Memproses…' : confirmLabel }}
                </button>
            </DialogFooter>
        </DialogContent>
    </Dialog>
</template>
