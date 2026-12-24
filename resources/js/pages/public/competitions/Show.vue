<script setup lang="ts">
import { Head, Link } from '@inertiajs/vue3';
import { ArrowUpRight, CalendarDays, Users } from '@lucide/vue';
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import RegistrationStatus from '@/components/public/RegistrationStatus.vue';
import TimelineItem from '@/components/public/TimelineItem.vue';
import CompetitionContentSections from '@/components/public/CompetitionContentSections.vue';
import CompetitionJudging from '@/components/public/CompetitionJudging.vue';
import { competitionIdentity } from '@/lib/competitionIdentity';
import type {
    PublicCompetitionContent,
    PublicEvent,
    PublicMeta,
    PublicTimelineItem,
} from '@/types/public';

type Requirement = {
    name: string;
    description: string | null;
    type: 'document' | 'declaration' | 'information';
    scope: 'registration' | 'member' | 'participant' | 'advisor' | 'substitute';
    required: boolean;
    groupKey: string | null;
    groupOption: string | null;
    groupPart: string | null;
};

type Competition = {
    name: string;
    slug: string;
    shortDescription: string | null;
    description: string | null;
    status: string;
    registrationStatus: string;
    registrationFeeIdr: number;
    registrationAvailable: boolean;
    registrationUnavailableReason: string | null;
    registrationStartUrl: string | null;
    registrationOpensAt: string | null;
    registrationClosesAt: string | null;
    registrationType: 'individual' | 'team' | null;
    minimumMembers: number | null;
    maximumMembers: number | null;
    eligibleLevels?: string[];
    startsAt: string | null;
    endsAt: string | null;
    competitionStartsAt: string | null;
    competitionEndsAt: string | null;
    requirements: Requirement[];
    guidebookUrl: string | null;
    structuredContent: PublicCompetitionContent | null;
    timelines: PublicTimelineItem[];
};

const props = defineProps<{
    event: PublicEvent | null;
    competition: Competition;
    preview?: boolean;
    meta: PublicMeta;
}>();

const dateLabel = (value: string | null): string =>
    value
        ? new Intl.DateTimeFormat('id-ID', {
              dateStyle: 'long',
              timeZone: 'Asia/Jakarta',
          }).format(new Date(value))
        : 'Belum diumumkan';

const registrationDateLabel = (value: string | null): string =>
    value
        ? new Intl.DateTimeFormat('id-ID', {
              dateStyle: 'long',
              timeStyle: 'short',
              timeZone: 'Asia/Jakarta',
          }).format(new Date(value)) + ' WIB'
        : 'Belum diumumkan';

const identity = computed(() => competitionIdentity(props.competition));
const overviewParagraphs = computed(() => {
    const paragraphs = props.competition.description?.split(/\n\s*\n/) ?? [];
    return props.competition.structuredContent
        ? paragraphs.slice(0, 1)
        : paragraphs;
});
const detailRoot = ref<HTMLElement | null>(null);
let motion: gsap.MatchMedia | undefined;
onMounted(() => {
    const root = detailRoot.value;
    const device = navigator as Navigator & {
        deviceMemory?: number;
        connection?: { saveData?: boolean };
    };
    if (
        !root ||
        (device.hardwareConcurrency > 0 && device.hardwareConcurrency <= 2) ||
        (device.deviceMemory !== undefined && device.deviceMemory <= 2) ||
        device.connection?.saveData
    )
        return;
    gsap.registerPlugin(ScrollTrigger);
    motion = gsap.matchMedia(root);
    motion.add('(prefers-reduced-motion: no-preference)', () => {
        const hero = root.querySelector('.competition-detail-hero__grid');
        if (hero)
            gsap.from(hero, {
                y: 12,
                duration: 0.55,
                ease: 'power2.out',
                clearProps: 'transform',
            });
        root.querySelectorAll<HTMLElement>('.detail-reveal').forEach(
            (section) => {
                gsap.from(section, {
                    y: 12,
                    duration: 0.5,
                    ease: 'power2.out',
                    clearProps: 'transform',
                    scrollTrigger: {
                        trigger: section,
                        start: 'top 95%',
                        once: true,
                    },
                });
            },
        );
        root.querySelectorAll<HTMLElement>('.judging-fill').forEach((bar) => {
            gsap.from(bar, {
                scaleX: 0.15,
                duration: 0.6,
                ease: 'power2.out',
                clearProps: 'transform',
                scrollTrigger: { trigger: bar, start: 'top 95%', once: true },
            });
        });
    });
});
onBeforeUnmount(() => motion?.revert());
</script>

<template>
    <Head :title="meta.title">
        <meta
            head-key="description"
            name="description"
            :content="meta.description"
        />
        <link head-key="canonical" rel="canonical" :href="meta.canonical" />
        <meta head-key="og:title" property="og:title" :content="meta.title" />
        <meta
            head-key="og:description"
            property="og:description"
            :content="meta.description"
        />
        <meta head-key="robots" name="robots" :content="meta.robots" />
    </Head>
    <div ref="detailRoot">
        <section
            class="competition-detail-hero"
            :class="`competition-detail-hero--${identity?.artwork ?? 'default'}`"
        >
            <div class="public-container relative z-10">
                <div class="competition-detail-hero__grid">
                    <div class="competition-detail-hero__content">
                        <p class="public-eyebrow">
                            {{ identity?.category ?? 'Arena kompetisi' }}
                            <span v-if="event">· Edisi {{ event.year }}</span>
                        </p>
                        <h1
                            class="mt-4 max-w-4xl font-display text-4xl leading-tight text-brand-deep-purple sm:text-6xl"
                        >
                            {{ competition.name }}
                        </h1>
                        <p
                            v-if="identity"
                            class="competition-detail-hero__tagline"
                        >
                            {{ identity.invitation }}
                        </p>
                        <p
                            v-if="competition.shortDescription"
                            class="competition-detail-hero__description"
                        >
                            {{ competition.shortDescription }}
                        </p>
                        <div class="mt-7">
                            <RegistrationStatus
                                :status="competition.registrationStatus"
                            />
                        </div>
                        <p v-if="preview" class="preview-badge mt-3">
                            Pratinjau kategori · detail resmi menyusul
                        </p>
                        <p v-if="!preview" class="mt-3 font-bold">
                            Biaya ikut:
                            {{
                                competition.registrationFeeIdr === 0
                                    ? 'Gratis (Rp0)'
                                    : `Rp${competition.registrationFeeIdr.toLocaleString('id-ID')}`
                            }}
                        </p>
                        <div
                            class="competition-detail-facts"
                            aria-label="Ringkasan lomba"
                        >
                            <span v-if="competition.registrationType">
                                <Users aria-hidden="true" :size="17" />
                                {{
                                    competition.registrationType === 'team'
                                        ? 'Tim'
                                        : 'Individu'
                                }}
                            </span>
                            <span v-if="competition.competitionStartsAt">
                                <CalendarDays aria-hidden="true" :size="17" />
                                {{ dateLabel(competition.competitionStartsAt) }}
                            </span>
                        </div>
                    </div>
                    <img
                        v-if="identity"
                        class="competition-detail-hero__art"
                        :src="`/images/collectiva/competitions/${identity.artwork}-hero.png`"
                        :alt="`${competition.name}, ilustrasi kategori ${identity.category}`"
                        width="768"
                        height="512"
                    />
                </div>
            </div>
        </section>
        <section class="public-section public-container">
            <div class="detail-grid">
                <article class="prose-event">
                    <p v-if="identity" class="public-eyebrow text-brand-purple">
                        {{ identity.discipline }}
                    </p>
                    <h2>Tentang lomba ini</h2>
                    <div v-if="competition.description" class="space-y-4">
                        <p
                            v-for="(paragraph, index) in overviewParagraphs"
                            :key="index"
                            class="whitespace-pre-line"
                        >
                            {{ paragraph }}
                        </p>
                    </div>
                    <p v-else>
                        Cerita dan detail lomba ini akan dibagikan segera.
                    </p>
                    <div class="mt-9 border-t-2 border-brand-ink/20 pt-7">
                        <h2>Siapa yang bisa ikut?</h2>
                        <ul>
                            <li v-if="competition.registrationType">
                                Format:
                                {{
                                    competition.registrationType === 'team'
                                        ? 'Tim'
                                        : 'Individu'
                                }}
                            </li>
                            <li
                                v-if="
                                    competition.registrationType === 'team' &&
                                    competition.minimumMembers !== null &&
                                    competition.maximumMembers !== null
                                "
                            >
                                Jumlah anggota:
                                {{
                                    competition.minimumMembers ===
                                    competition.maximumMembers
                                        ? competition.minimumMembers
                                        : `${competition.minimumMembers}–${competition.maximumMembers}`
                                }}
                                orang
                            </li>
                            <li v-if="competition.registrationType === null">
                                Format peserta akan diumumkan setelah
                                dikonfirmasi.
                            </li>
                            <li
                                v-if="
                                    competition.registrationType === 'team' &&
                                    (competition.minimumMembers === null ||
                                        competition.maximumMembers === null)
                                "
                            >
                                Jumlah anggota tim akan diumumkan setelah
                                dikonfirmasi.
                            </li>
                            <li v-if="competition.eligibleLevels?.length">
                                Jenjang:
                                {{
                                    competition.eligibleLevels
                                        .map((level) => level.toUpperCase())
                                        .join(', ')
                                }}.
                            </li>
                            <li v-else>
                                Syarat peserta akan diumumkan panitia.
                            </li>
                        </ul>
                    </div>
                    <div class="mt-9 border-t-2 border-brand-ink/20 pt-7">
                        <h2>Catat tanggalnya!</h2>
                        <div
                            v-if="competition.timelines.length"
                            class="timeline-list mt-5"
                        >
                            <TimelineItem
                                v-for="(item, index) in competition.timelines"
                                :key="`${item.title}-${index}`"
                                :item="item"
                                :event-starts-at="event?.startsAt"
                                :event-ends-at="event?.endsAt"
                            />
                        </div>
                        <p v-else>
                            Jadwal khusus lomba ini akan diumumkan segera.
                        </p>
                    </div>
                    <div class="mt-9 border-t-2 border-brand-ink/20 pt-7">
                        <h2>Apa yang perlu disiapkan?</h2>
                        <ul v-if="competition.requirements.length">
                            <li
                                v-for="(
                                    requirement, index
                                ) in competition.requirements"
                                :key="`${requirement.name}-${index}`"
                            >
                                <strong>{{ requirement.name }}</strong
                                ><span v-if="requirement.required">{{
                                    requirement.groupKey
                                        ? ' · Wajib (opsi alternatif)'
                                        : ' · Wajib'
                                }}</span
                                ><span v-else> · Opsional</span>
                                <span v-if="requirement.description">
                                    — {{ requirement.description }}</span
                                >
                                <span
                                    v-if="requirement.groupKey"
                                    class="block text-xs font-semibold text-brand-deep-purple"
                                >
                                    {{
                                        requirement.groupOption === 'combined'
                                            ? 'Opsi gabungan'
                                            : `Opsi terpisah · ${requirement.groupPart === 'pact' ? 'Pakta Integritas' : 'AI Usage Log'}`
                                    }}
                                </span>
                            </li>
                        </ul>
                        <p v-else>
                            Daftar berkas dan kebutuhan lainnya menyusul, ya.
                        </p>
                    </div>
                    <CompetitionContentSections
                        v-if="competition.structuredContent?.sections.length"
                        :sections="competition.structuredContent.sections"
                    />
                    <CompetitionJudging
                        v-if="competition.structuredContent?.judging.length"
                        :stages="competition.structuredContent.judging"
                    />
                </article>
                <aside class="detail-aside">
                    <div class="detail-aside__block">
                        <p class="public-eyebrow">STATUS PENDAFTARAN</p>
                        <div class="mt-3">
                            <RegistrationStatus
                                :status="competition.registrationStatus"
                            />
                        </div>
                        <p
                            v-if="!competition.registrationAvailable"
                            class="mt-4 text-sm leading-6 text-brand-ink/75"
                        >
                            {{
                                competition.registrationUnavailableReason ||
                                'Pendaftaran online belum tersedia.'
                            }}
                        </p>
                        <a
                            v-if="
                                competition.registrationAvailable &&
                                competition.registrationStartUrl
                            "
                            :href="competition.registrationStartUrl"
                            class="public-button public-button--gold mt-5 w-full justify-center"
                            >Mulai pendaftaran</a
                        >
                        <p
                            v-if="competition.registrationOpensAt"
                            class="mt-3 text-sm font-semibold"
                        >
                            Dibuka:
                            {{
                                registrationDateLabel(
                                    competition.registrationOpensAt,
                                )
                            }}
                        </p>
                        <p
                            v-if="competition.registrationClosesAt"
                            class="mt-2 text-sm font-semibold"
                        >
                            Ditutup:
                            {{
                                registrationDateLabel(
                                    competition.registrationClosesAt,
                                )
                            }}
                        </p>
                    </div>
                    <div class="detail-aside__block">
                        <p class="public-eyebrow">JADWAL KOMPETISI</p>
                        <p class="mt-3 font-bold">
                            Mulai:
                            {{ dateLabel(competition.competitionStartsAt) }}
                        </p>
                        <p class="mt-2 font-bold">
                            Selesai:
                            {{ dateLabel(competition.competitionEndsAt) }}
                        </p>
                    </div>
                    <a
                        v-if="competition.guidebookUrl"
                        :href="competition.guidebookUrl"
                        target="_blank"
                        rel="noopener noreferrer"
                        class="public-button public-button--gold w-full justify-center"
                        >Buka buku panduan ↗</a
                    >
                    <p v-else class="text-sm text-brand-ink/75">
                        Buku panduan belum tersedia.
                    </p>
                    <Link href="/contact" class="public-inline-link"
                        >Tanya panitia</Link
                    >
                </aside>
            </div>
        </section>
    </div>
</template>

<style scoped>
.competition-detail-hero h1 {
    letter-spacing: -0.055em;
    text-wrap: balance;
    overflow-wrap: anywhere;
}
.competition-detail-hero__art {
    width: min(100%, 26rem);
    aspect-ratio: 3 / 2;
    object-fit: cover;
    box-shadow: none;
    border: 0;
    border-radius: 0;
}
.competition-detail-hero--ctf {
    background: var(--color-brand-deep-purple);
    color: white;
}
.competition-detail-hero--ctf
    :is(
        h1,
        .competition-detail-hero__tagline,
        .public-eyebrow,
        .competition-detail-hero__description
    ) {
    color: inherit;
}
.competition-detail-hero--ctf
    :is(.preview-badge, .competition-detail-facts span) {
    background: var(--color-brand-lavender);
    color: var(--color-brand-deep-purple);
}
.competition-detail-hero--band {
    background: var(--color-brand-lavender);
}
</style>
