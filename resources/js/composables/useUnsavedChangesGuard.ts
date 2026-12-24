import { router } from '@inertiajs/vue3';
import { onMounted, onUnmounted, type Ref } from 'vue';

export function useUnsavedChangesGuard(isDirty: Ref<boolean>): void {
    const message =
        'Ada perubahan yang belum disimpan. Tinggalkan halaman ini?';
    const beforeUnload = (event: BeforeUnloadEvent) => {
        if (!isDirty.value) return;
        event.preventDefault();
        event.returnValue = '';
    };
    let removeInertiaGuard: (() => void) | null = null;

    onMounted(() => {
        window.addEventListener('beforeunload', beforeUnload);
        removeInertiaGuard = router.on('before', (event) => {
            if (
                event.detail.visit.method === 'get' &&
                isDirty.value &&
                !window.confirm(message)
            ) {
                event.preventDefault();
            }
        });
    });
    onUnmounted(() => {
        window.removeEventListener('beforeunload', beforeUnload);
        removeInertiaGuard?.();
    });
}
