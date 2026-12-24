import { usePage } from '@inertiajs/vue3';
import { onClickOutside, useEventListener } from '@vueuse/core';
import { nextTick, ref, useTemplateRef, watch } from 'vue';

declare global {
    interface WindowEventMap {
        'public-nav-open': CustomEvent<HTMLElement | null>;
    }
}

export function usePublicDisclosure(
    mobile: () => boolean,
    onNavigate: () => void,
) {
    const page = usePage();
    const open = ref(false);
    const root = useTemplateRef<HTMLElement>('root');
    const trigger = useTemplateRef<HTMLButtonElement>('trigger');
    function setOpen(value: boolean) {
        open.value = value;
        if (value) {
            window.dispatchEvent(
                new CustomEvent('public-nav-open', { detail: root.value }),
            );
        }
    }
    useEventListener('public-nav-open', (event: Event) => {
        if ((event as CustomEvent).detail !== root.value) open.value = false;
    });
    function escape(event: KeyboardEvent) {
        if (!open.value) return;
        event.preventDefault();
        event.stopPropagation();
        open.value = false;
        trigger.value?.focus({ preventScroll: true });
    }
    function focusLeft(event: FocusEvent) {
        if (
            !mobile() &&
            event.relatedTarget instanceof Node &&
            !root.value?.contains(event.relatedTarget)
        )
            open.value = false;
    }
    onClickOutside(root, () => {
        if (mobile() || !open.value) return;
        open.value = false;
        if (
            document.activeElement === document.body ||
            root.value?.contains(document.activeElement)
        )
            trigger.value?.focus({ preventScroll: true });
    });
    watch(
        () => page.url,
        () => {
            open.value = false;
        },
    );
    async function moveFocus(event: KeyboardEvent, direction: number) {
        event.preventDefault();
        if (!open.value) {
            setOpen(true);
            await new Promise<void>((resolve) =>
                requestAnimationFrame(() => resolve()),
            );
        }
        if (!open.value || !root.value?.contains(document.activeElement))
            return;
        const links = [
            ...root.value.querySelectorAll<HTMLAnchorElement>('a[href]'),
        ];
        const current = links.findIndex(
            (link) => link === document.activeElement,
        );
        const target =
            current < 0
                ? direction > 0
                    ? 0
                    : links.length - 1
                : (current + direction + links.length) % links.length;
        links[target]?.focus();
    }
    function navigate() {
        open.value = false;
        onNavigate();
    }
    function focusMain() {
        void nextTick(() =>
            document
                .getElementById('main-content')
                ?.focus({ preventScroll: true }),
        );
    }
    return { open, setOpen, escape, focusLeft, moveFocus, navigate, focusMain };
}
