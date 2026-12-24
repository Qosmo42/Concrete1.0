<script setup lang="ts">
import { Link, usePage } from '@inertiajs/vue3';
import {
    ArrowRight,
    Award,
    CalendarDays,
    Check,
    ChevronDown,
    ClipboardCheck,
    Megaphone,
    Trophy,
} from '@lucide/vue';
import { computed } from 'vue';
import { usePublicDisclosure } from '@/composables/usePublicDisclosure';
import {
    Collapsible,
    CollapsibleContent,
    CollapsibleTrigger,
} from '@/components/ui/collapsible';
import { announcementCategories } from '@/lib/announcementCategories';

const props = defineProps<{
    mobile?: boolean;
    active: boolean;
    currentPath: string;
}>();
const emit = defineEmits<{ navigate: [] }>();
const { open, setOpen, escape, focusLeft, moveFocus, navigate, focusMain } =
    usePublicDisclosure(
        () => Boolean(props.mobile),
        () => emit('navigate'),
    );
const icons = {
    megaphone: Megaphone,
    'clipboard-check': ClipboardCheck,
    'calendar-days': CalendarDays,
    trophy: Trophy,
    award: Award,
};
const page = usePage<{ filters?: { category?: string | null } }>();
const selectedCategory = computed(() =>
    props.currentPath === '/announcements'
        ? page.props.filters?.category
        : undefined,
);
const allSelected = computed(
    () => props.currentPath === '/announcements' && !selectedCategory.value,
);
const entries = computed(() =>
    announcementCategories.map((category) => ({
        ...category,
        href: `/announcements?category=${category.value}`,
    })),
);
</script>
<template>
    <div
        ref="root"
        class="announcement-disclosure"
        :class="{ 'is-mobile': mobile }"
        @focusout="focusLeft"
        @keydown.esc="escape"
        @keydown.down="moveFocus($event, 1)"
        @keydown.up="moveFocus($event, -1)"
    >
        <Collapsible :open="open" @update:open="setOpen">
            <CollapsibleTrigger as-child>
                <button
                    ref="trigger"
                    type="button"
                    class="competition-trigger announcement-trigger"
                    :class="mobile ? 'public-mobile-link' : 'public-nav-link'"
                    :data-active="active || undefined"
                    :aria-current="active ? 'location' : undefined"
                >
                    Pengumuman <ChevronDown aria-hidden="true" :size="15" />
                </button>
            </CollapsibleTrigger>
            <CollapsibleContent class="announcement-panel">
                <ul class="announcement-choices">
                    <li v-for="entry in entries" :key="entry.value">
                        <Link
                            :href="entry.href"
                            class="announcement-choice"
                            :aria-current="
                                selectedCategory === entry.value
                                    ? 'page'
                                    : undefined
                            "
                            @click="navigate"
                            @success="focusMain"
                        >
                            <component
                                :is="icons[entry.icon]"
                                aria-hidden="true"
                                :size="20"
                            />
                            <span
                                ><strong>{{ entry.label }}</strong
                                ><small>{{ entry.description }}</small></span
                            >
                        </Link>
                    </li>
                </ul>
                <Link
                    href="/announcements"
                    class="competition-directory"
                    :aria-current="allSelected ? 'page' : undefined"
                    @click="navigate"
                    @success="focusMain"
                    >Lihat Semua Pengumuman
                    <Check v-if="allSelected" :size="18" /><ArrowRight
                        v-else
                        :size="18"
                /></Link>
            </CollapsibleContent>
        </Collapsible>
    </div>
</template>
<style scoped>
.announcement-disclosure {
    position: relative;
    min-width: 0;
}
.announcement-trigger {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
}
.announcement-panel {
    position: absolute;
    z-index: 20;
    inset-block-start: calc(100% + 0.45rem);
    left: 50%;
    translate: -50% 0;
    width: min(40rem, calc(100vw - 2rem));
    max-height: calc(100dvh - 6rem);
    overflow-y: auto;
    color: var(--color-brand-deep-purple);
    background: #fffdf8;
    border: 2px solid var(--color-brand-purple);
    border-top: 5px solid var(--color-brand-gold);
    border-radius: 0.85rem;
    box-shadow: 6px 7px 0 var(--color-brand-lavender);
}
.announcement-choices {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.25rem;
    padding: 0.7rem;
}
.announcement-choice {
    display: flex;
    align-items: flex-start;
    gap: 0.7rem;
    min-height: 4.8rem;
    padding: 0.8rem 0.7rem;
    border: 1px solid transparent;
    border-radius: 0.55rem;
}
.announcement-choice > svg {
    flex: 0 0 auto;
    margin-top: 0.15rem;
    color: var(--color-brand-purple);
}
.announcement-choice svg {
    box-sizing: content-box;
    background: var(--color-brand-lavender);
    padding: 0.45rem;
    border-radius: 0.4rem;
}
.announcement-choices li:nth-child(2n) svg {
    background: var(--color-brand-gold);
}
.announcement-choices li:nth-child(3n) svg {
    background: var(--color-brand-blue);
}
.announcement-choice[aria-current='page'] strong {
    text-decoration: underline;
    text-underline-offset: 0.2em;
}
.announcement-panel :focus-visible {
    outline: 2px solid var(--color-brand-purple) !important;
    outline-offset: -3px;
}
.is-mobile .announcement-trigger {
    width: 100%;
    justify-content: space-between;
}
.announcement-trigger[aria-expanded='true'] svg {
    transform: rotate(180deg);
}
@media (prefers-reduced-motion: no-preference) {
    .announcement-trigger svg {
        transition: transform var(--motion-fast) var(--ease-enter);
    }
    .announcement-panel[data-state='open'] {
        animation: panel-reveal var(--motion-fast) var(--ease-enter);
    }
    .announcement-panel[data-state='closed']:not([hidden]) {
        animation: panel-reveal var(--motion-fast) ease-in reverse;
    }
    @keyframes panel-reveal {
        from {
            opacity: 0.7;
            transform: translateY(-4px);
        }
        to {
            opacity: 1;
            transform: translateY(0);
        }
    }
}
.announcement-choice:hover,
.announcement-choice:focus-visible {
    background: var(--color-brand-lavender);
    border-color: rgb(91 75 154 / 25%);
    outline: none;
}
.announcement-choice span {
    display: grid;
    gap: 0.2rem;
    text-align: left;
}
.announcement-choice small {
    color: var(--color-brand-ink);
    line-height: 1.4;
}
.announcement-panel > .competition-directory {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    min-height: 3.25rem;
    padding: 0.8rem 1rem;
    color: var(--color-brand-deep-purple);
    background: var(--color-brand-gold);
    font-weight: 800;
    border-top: 2px solid var(--color-brand-ink);
}
.announcement-panel > .competition-directory:hover,
.announcement-panel > .competition-directory:focus-visible {
    background: #f7aa25;
    outline: none;
}
.is-mobile .announcement-panel {
    position: static;
    max-height: none;
    width: auto;
    translate: none;
    border: 0;
    border-top: 1px solid var(--color-brand-lavender);
    border-radius: 0;
    box-shadow: none;
}
.is-mobile .announcement-choices {
    grid-template-columns: 1fr;
}
@media (max-width: 639px) {
    .announcement-choices {
        grid-template-columns: 1fr;
    }
}
</style>
