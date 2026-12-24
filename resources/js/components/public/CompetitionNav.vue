<script setup lang="ts">
import { Link, usePage } from '@inertiajs/vue3';
import {
    ArrowRight,
    ArrowUpRight,
    Check,
    ChevronDown,
    Flag,
} from '@lucide/vue';
import { computed } from 'vue';
import { usePublicDisclosure } from '@/composables/usePublicDisclosure';
import {
    Collapsible,
    CollapsibleContent,
    CollapsibleTrigger,
} from '@/components/ui/collapsible';
import { competitionIdentity } from '@/lib/competitionIdentity';
import { index, show } from '@/routes/competitions';
import type { CompetitionNavigation } from '@/types/public';

const props = defineProps<{
    mobile?: boolean;
    active: boolean;
    currentPath: string;
}>();
const emit = defineEmits<{ navigate: [] }>();
const page = usePage<{ competitionNavigation: CompetitionNavigation }>();
const { open, setOpen, escape, focusLeft, moveFocus, navigate, focusMain } =
    usePublicDisclosure(
        () => Boolean(props.mobile),
        () => emit('navigate'),
    );
const navigation = computed(() => page.props.competitionNavigation);
const entries = computed(() =>
    navigation.value.items.map((item) => {
        const identity = competitionIdentity(item);
        return {
            name: item.name,
            slug: item.slug,
            href: show.url(encodeURIComponent(item.slug)),
            identity,
            description:
                identity?.invitation ||
                item.shortDescription ||
                'Kenali tantangan dan ketentuan lomba ini.',
        };
    }),
);
</script>

<template>
    <div
        ref="root"
        class="competition-disclosure"
        :class="{ 'is-mobile': mobile }"
        @focusout="focusLeft"
        @keydown.esc="escape"
        @keydown.down="moveFocus($event, 1)"
        @keydown.up="moveFocus($event, -1)"
    >
        <Collapsible :open="open" @update:open="setOpen">
            <CollapsibleTrigger as-child>
                <button
                    type="button"
                    ref="trigger"
                    class="competition-trigger"
                    :class="mobile ? 'public-mobile-link' : 'public-nav-link'"
                    :data-active="active || undefined"
                    :aria-current="active ? 'location' : undefined"
                >
                    Perlombaan <ChevronDown aria-hidden="true" :size="15" />
                </button>
            </CollapsibleTrigger>
            <CollapsibleContent class="competition-panel" :aria-hidden="!open">
                <p v-if="navigation.preview" class="preview-note">
                    Jelajahi pratinjau arena. Ketentuan lengkap mengikuti
                    pengumuman panitia.
                </p>
                <ul class="competition-choices">
                    <li v-for="entry in entries" :key="entry.slug">
                        <Link
                            :href="entry.href"
                            class="competition-choice"
                            :aria-current="
                                entry.href === currentPath ? 'page' : undefined
                            "
                            @click="navigate"
                            @success="focusMain"
                        >
                            <span class="choice-art">
                                <img
                                    v-if="entry.identity"
                                    :src="`/images/collectiva/competitions/${entry.identity.artwork}.svg`"
                                    alt=""
                                    width="72"
                                    height="54"
                                />
                                <Flag v-else aria-hidden="true" :size="21" />
                            </span>
                            <span class="choice-copy">
                                <span
                                    v-if="
                                        entry.identity &&
                                        !entry.name
                                            .toLowerCase()
                                            .includes(
                                                entry.identity.discipline.toLowerCase(),
                                            )
                                    "
                                    class="choice-discipline"
                                    >{{ entry.identity.discipline }}</span
                                >
                                <strong>{{ entry.name }}</strong>
                                <span class="choice-description">{{
                                    entry.description
                                }}</span>
                            </span>
                            <Check
                                v-if="entry.href === currentPath"
                                class="choice-arrow"
                                aria-hidden="true"
                                :size="17"
                            />
                            <ArrowUpRight
                                v-else-if="entry.href"
                                class="choice-arrow"
                                aria-hidden="true"
                                :size="16"
                            />
                        </Link>
                    </li>
                </ul>
                <Link
                    :href="index()"
                    class="competition-directory"
                    :aria-current="
                        currentPath === index.url() ? 'page' : undefined
                    "
                    @click="navigate"
                    @success="focusMain"
                >
                    Lihat Semua Perlombaan
                    <Check
                        v-if="currentPath === index.url()"
                        aria-hidden="true"
                        :size="18"
                    /><ArrowRight v-else aria-hidden="true" :size="18" />
                </Link>
            </CollapsibleContent>
        </Collapsible>
    </div>
</template>
<style scoped>
.competition-disclosure {
    position: relative;
    min-width: 0;
}
.competition-trigger {
    display: flex;
    min-height: 44px;
    align-items: center;
    gap: 0.35rem;
    cursor: pointer;
}
.competition-trigger[aria-current],
.competition-directory[aria-current] {
    text-decoration: underline;
    text-underline-offset: 0.24em;
}
.competition-trigger[aria-expanded='true'],
.competition-trigger:hover {
    background: var(--color-brand-lavender);
}
.competition-trigger[aria-expanded='true'] svg {
    transform: rotate(180deg);
}
.competition-panel {
    position: absolute;
    z-index: 1;
    inset-block-start: calc(100% + 0.45rem);
    left: 50%;
    translate: -50% 0;
    width: min(38rem, calc(100vw - 2rem));
    max-height: calc(100dvh - 6rem);
    overflow-y: auto;
    overscroll-behavior: contain;
    color: var(--color-brand-deep-purple);
    background: white;
    border: 1px solid var(--color-brand-purple);
    border-top: 4px solid var(--color-brand-purple);
    border-radius: 0.75rem;
    box-shadow: 4px 5px 0 var(--color-brand-lavender);
}
.competition-choices {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.35rem;
    padding: 0.65rem;
}
.competition-choice {
    display: flex;
    align-items: center;
    min-height: 4.9rem;
    gap: 0.65rem;
    padding: 0.55rem;
    border-radius: 0.45rem;
}
a.competition-choice:hover,
a.competition-choice:focus-visible,
.competition-choice[aria-current] {
    background: var(--color-brand-lavender);
}
.choice-art {
    display: grid;
    flex: none;
    place-items: center;
    width: 3.7rem;
    height: 3.15rem;
    overflow: hidden;
    background: var(--color-brand-lavender);
    border-radius: 0.3rem;
}
.choice-art img {
    width: 100%;
    height: 100%;
    object-fit: cover;
}
.choice-copy {
    flex: 1;
    min-width: 0;
    overflow-wrap: anywhere;
}
.choice-copy strong {
    display: block;
    font-size: 0.88rem;
    line-height: 1.25;
}
.choice-discipline {
    display: block;
    margin-bottom: 0.18rem;
    color: var(--color-brand-purple);
    font-size: 0.65rem;
    font-weight: 750;
}
.choice-description {
    display: -webkit-box;
    margin-top: 0.22rem;
    overflow: hidden;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    color: var(--color-brand-ink);
    font-size: 0.76rem;
    line-height: 1.45;
}
.choice-arrow {
    flex: none;
}
.competition-directory {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    padding: 0.75rem 1.2rem;
    min-height: 44px;
    border-top: 1px solid var(--color-brand-lavender);
    background: var(--color-brand-gold);
    font-size: 0.86rem;
    font-weight: 800;
}
.competition-directory:hover {
    text-decoration: underline;
}
.competition-panel :focus-visible {
    outline: 2px solid var(--color-brand-purple);
    outline-offset: -3px;
}
.preview-note {
    margin: 0.9rem 1.2rem 0;
    font-size: 0.8rem;
    line-height: 1.5;
}
.is-mobile .competition-trigger {
    width: 100%;
    justify-content: space-between;
}
.is-mobile .competition-panel {
    position: static;
    width: auto;
    translate: none;
    max-height: none;
    overflow: visible;
    border-width: 0 0 0 2px;
    border-radius: 0;
    box-shadow: none;
    margin: 0.2rem 0 0.65rem 0.9rem;
}
.is-mobile .competition-choices {
    grid-template-columns: 1fr;
    padding: 0.3rem;
}
.is-mobile .competition-choice {
    min-height: 3.5rem;
}
.is-mobile .choice-art {
    width: 3rem;
    height: 2.6rem;
}
@media (prefers-reduced-motion: no-preference) {
    .competition-trigger svg {
        transition: transform var(--motion-fast) ease;
    }
    .competition-panel[data-state='open'] {
        animation: reveal var(--motion-fast) ease-out;
    }
    .competition-panel[data-state='closed']:not([hidden]) {
        animation: reveal var(--motion-fast) ease-in reverse;
    }
    @keyframes reveal {
        from {
            opacity: 0;
            transform: translateY(-4px);
        }
        to {
            opacity: 1;
            transform: translateY(0);
        }
    }
}
</style>
