<script setup lang="ts">
import { Link } from '@inertiajs/vue3';

export type LegalDocumentView = {
    introHtml: string;
    sections: { id: string; number: string; title: string; html: string }[];
    version: string;
    effectiveDate: string;
    approved: boolean;
    sha256: string;
};

defineProps<{
    document: LegalDocumentView;
    otherHref: string;
    otherLabel: string;
}>();
</script>

<template>
    <article id="atas-dokumen" class="min-h-[60vh] bg-white">
        <header
            class="legal-document-hero border-b-2 border-brand-deep-purple bg-brand-lavender/60"
        >
            <div class="public-container py-10 sm:py-14">
                <div class="mb-7 h-2 w-16 bg-brand-gold" aria-hidden="true" />
                <p
                    class="mb-5 inline-flex rounded-full border-2 border-brand-deep-purple bg-white px-4 py-2 text-xs font-bold tracking-wide text-brand-deep-purple uppercase"
                >
                    {{
                        document.approved
                            ? 'Dokumen berlaku'
                            : 'Draf untuk peninjauan — belum disahkan'
                    }}
                </p>
                <!-- Markdown is rendered server-side with raw HTML stripped and unsafe links disabled. -->
                <div
                    class="legal-copy legal-intro max-w-3xl"
                    v-html="document.introHtml"
                />
                <dl
                    class="mt-7 flex flex-wrap gap-x-8 gap-y-3 border-t border-brand-deep-purple/20 pt-5 text-sm"
                >
                    <div>
                        <dt class="font-semibold text-brand-ink/70">Versi</dt>
                        <dd class="font-bold text-brand-deep-purple">
                            {{ document.version }}
                        </dd>
                    </div>
                    <div>
                        <dt class="font-semibold text-brand-ink/70">
                            Tanggal berlaku
                        </dt>
                        <dd class="font-bold text-brand-deep-purple">
                            {{ document.effectiveDate }}
                        </dd>
                    </div>
                </dl>
            </div>
        </header>

        <div
            class="public-container grid min-w-0 gap-8 py-10 lg:grid-cols-[17rem_minmax(0,1fr)] lg:gap-12 lg:py-14"
        >
            <nav
                v-if="document.sections.length"
                aria-label="Daftar isi dokumen"
                class="min-w-0 self-start rounded-2xl border-2 border-brand-deep-purple bg-brand-lavender/40 p-5 lg:sticky lg:top-24 lg:max-h-[calc(100vh-7rem)] lg:overflow-y-auto"
            >
                <h2 class="font-display text-lg text-brand-deep-purple">
                    Daftar isi
                </h2>
                <ol
                    class="mt-4 grid gap-1 text-sm sm:grid-cols-2 lg:grid-cols-1"
                >
                    <li v-for="section in document.sections" :key="section.id">
                        <a
                            :href="`#${section.id}`"
                            class="block rounded-md px-2 py-2 leading-5 text-brand-deep-purple hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-purple"
                        >
                            <span class="font-bold text-brand-purple"
                                >{{ section.number }}.</span
                            >
                            {{ section.title }}
                        </a>
                    </li>
                </ol>
            </nav>

            <div class="max-w-3xl min-w-0">
                <div class="space-y-10">
                    <section
                        v-for="section in document.sections"
                        :id="section.id"
                        :key="section.id"
                        class="scroll-mt-24 border-b border-brand-lavender pb-9 last:border-b-0"
                        :aria-labelledby="`${section.id}-title`"
                    >
                        <h2
                            :id="`${section.id}-title`"
                            class="mb-5 border-l-4 border-brand-gold pl-4 font-display text-2xl leading-tight text-brand-deep-purple sm:text-3xl"
                        >
                            {{ section.number }}. {{ section.title }}
                        </h2>
                        <div
                            class="legal-copy overflow-x-auto"
                            v-html="section.html"
                        />
                    </section>
                </div>

                <footer
                    class="mt-10 flex flex-wrap items-center justify-between gap-4 border-t-2 border-brand-deep-purple pt-6 text-sm"
                >
                    <p>
                        Baca juga
                        <Link
                            :href="otherHref"
                            class="rounded font-bold text-brand-purple underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-purple"
                            >{{ otherLabel }}</Link
                        >.
                    </p>
                    <a
                        href="#atas-dokumen"
                        class="rounded font-bold text-brand-deep-purple underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-purple"
                        >Kembali ke atas ↑</a
                    >
                </footer>
            </div>
        </div>
    </article>
</template>

<style scoped>
.legal-copy {
    line-height: 1.8;
    overflow-wrap: anywhere;
}
.legal-copy :deep(p),
.legal-copy :deep(ul),
.legal-copy :deep(ol),
.legal-copy :deep(table) {
    margin-block: 0 1rem;
}
.legal-copy :deep(ul),
.legal-copy :deep(ol) {
    padding-left: 1.5rem;
}
.legal-copy :deep(ul) {
    list-style-type: disc;
}
.legal-copy :deep(ol) {
    list-style-type: decimal;
}
.legal-copy :deep(li) {
    margin-block: 0.3rem;
}
.legal-copy :deep(a) {
    color: #5b4b9a;
    text-decoration: underline;
    text-underline-offset: 3px;
}
.legal-copy :deep(a:focus-visible) {
    outline: 2px solid #5b4b9a;
    outline-offset: 2px;
}
.legal-copy :deep(table) {
    width: 100%;
    border-collapse: collapse;
}
.legal-copy :deep(th),
.legal-copy :deep(td) {
    border: 1px solid #5b4b9a;
    padding: 0.6rem;
    text-align: left;
}
.legal-copy :deep(h4) {
    margin-block: 1.5rem 0.75rem;
    color: #37265f;
    font-weight: 800;
}
.legal-intro :deep(h1) {
    color: #37265f;
    font-family: var(--font-display, inherit);
    font-size: clamp(2.25rem, 5vw, 3.5rem);
    line-height: 1.1;
}
.legal-intro :deep(h2) {
    margin-block: 0.5rem 1rem;
    color: #5b4b9a;
    font-size: 1.25rem;
    font-weight: 800;
}
</style>
