<script setup lang="ts">
import { Link, usePage } from '@inertiajs/vue3';
import { Megaphone, X } from '@lucide/vue';
import { computed, nextTick, onUnmounted, ref, watch } from 'vue';

const storageKey = 'collectiva:welcome-announcement:2027:v1';
const duration = 3000;
let fallbackSeen = false;

const page = usePage<{ welcomeAnnouncement?: { show: boolean } }>();
const eligible = computed(() => page.props.welcomeAnnouncement?.show === true);
const visible = ref(false);
const card = ref<HTMLElement | null>(null);
let timer: ReturnType<typeof setTimeout> | undefined;
let remaining = duration;
let startedAt = 0;
let hovered = false;
let focused = false;

function seen(): boolean {
    try {
        return window.sessionStorage.getItem(storageKey) === '1';
    } catch {
        return fallbackSeen;
    }
}

function markSeen(): void {
    fallbackSeen = true;
    try {
        window.sessionStorage.setItem(storageKey, '1');
    } catch {
        // The in-memory marker still prevents repeat display during navigation.
    }
}

function dismiss(): void {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
    visible.value = false;
}

function startTimer(): void {
    if (!visible.value || timer !== undefined || hovered || focused) return;
    startedAt = Date.now();
    timer = setTimeout(dismiss, remaining);
}

function pauseTimer(): void {
    if (timer === undefined) return;
    clearTimeout(timer);
    timer = undefined;
    remaining = Math.max(0, remaining - (Date.now() - startedAt));
}

function pauseForHover(): void {
    hovered = true;
    pauseTimer();
}

function resumeAfterHover(): void {
    hovered = false;
    startTimer();
}

function pauseForFocus(): void {
    focused = true;
    pauseTimer();
}

function resumeAfterFocus(event: FocusEvent): void {
    if (card.value?.contains(event.relatedTarget as Node | null)) return;
    focused = false;
    startTimer();
}

watch(
    eligible,
    async (show) => {
        if (!show) {
            dismiss();
            return;
        }
        if (typeof window === 'undefined' || visible.value || seen()) return;
        markSeen();
        visible.value = true;
        await nextTick();
        startTimer();
    },
    { immediate: true },
);

onUnmounted(dismiss);
</script>

<template>
    <div
        class="pointer-events-none fixed inset-x-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-40 flex justify-end sm:inset-x-6 sm:bottom-6"
    >
        <Transition name="welcome-announcement">
            <aside
                v-if="visible && eligible"
                ref="card"
                role="status"
                aria-live="polite"
                class="pointer-events-auto w-full max-w-md rounded-2xl border-2 border-[#37265F] bg-white p-4 text-[#37265F] shadow-[6px_6px_0_#5B4B9A] sm:p-5"
                @mouseenter="pauseForHover"
                @mouseleave="resumeAfterHover"
                @focusin="pauseForFocus"
                @focusout="resumeAfterFocus"
            >
                <div class="flex items-start gap-3">
                    <span
                        class="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#FBB83B] text-[#37265F]"
                        aria-hidden="true"
                    >
                        <Megaphone :size="20" />
                    </span>
                    <div class="min-w-0 flex-1">
                        <p
                            class="font-display text-base leading-snug text-[#37265F]"
                        >
                            Pendaftaran Segera Dibuka!
                        </p>
                        <p class="mt-1 text-sm leading-relaxed text-[#37265F]">
                            Pantau terus informasi terbaru PLAI COLLECTIVA 2027
                            melalui Instagram dan website resmi kami.
                        </p>
                        <Link
                            href="/announcements"
                            class="mt-3 inline-flex rounded text-sm font-bold text-[#5B4B9A] underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#5B4B9A]"
                        >
                            Lihat pengumuman
                        </Link>
                    </div>
                    <button
                        type="button"
                        class="-mt-1 -mr-1 flex size-9 shrink-0 items-center justify-center rounded-lg text-[#37265F] hover:bg-[#E6E1F5] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#5B4B9A]"
                        aria-label="Tutup pengumuman sambutan"
                        @click="dismiss"
                    >
                        <X :size="18" aria-hidden="true" />
                    </button>
                </div>
            </aside>
        </Transition>
    </div>
</template>

<style scoped>
@media (prefers-reduced-motion: no-preference) {
    .welcome-announcement-enter-active,
    .welcome-announcement-leave-active {
        transition:
            opacity 180ms ease,
            transform 180ms ease;
    }

    .welcome-announcement-enter-from,
    .welcome-announcement-leave-to {
        opacity: 0;
        transform: translateY(8px);
    }
}
</style>
