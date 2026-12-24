<script setup lang="ts">
import { Head, Link } from '@inertiajs/vue3';
import AdminLayout from '@/layouts/AdminLayout.vue';
import {
    adminAuditActionLabel,
    adminAuditSubjectLabel,
} from '@/lib/adminAuditLabels';
defineOptions({ layout: AdminLayout });
defineProps<{
    activity: {
        data: {
            id: number;
            action: string;
            actor: string;
            subject: string;
            subjectId: number | null;
            createdAt: string;
        }[];
        links: { url: string | null; label: string; active: boolean }[];
    };
}>();
function date(value: string): string {
    return new Intl.DateTimeFormat('id-ID', {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: 'Asia/Jakarta',
    }).format(new Date(value));
}
</script>
<template>
    <Head title="Aktivitas Admin" />
    <section class="space-y-5">
        <header>
            <h1 class="font-display text-3xl text-brand-deep-purple">
                Aktivitas admin
            </h1>
            <p class="mt-1 text-slate-700">
                Log operasional untuk membantu penelusuran. Catatan aplikasi
                bukan audit yang tahan manipulasi administrator database.
            </p>
        </header>
        <div
            v-if="!activity.data.length"
            class="border-2 border-brand-ink bg-white p-6"
        >
            Belum ada aktivitas.
        </div>
        <article
            v-for="item in activity.data"
            :key="item.id"
            class="flex flex-wrap justify-between gap-3 border-2 border-brand-ink bg-white p-4"
        >
            <div>
                <p class="font-bold">
                    {{ adminAuditActionLabel(item.action) }}
                </p>
                <p>
                    {{ item.actor }} ·
                    {{ adminAuditSubjectLabel(item.subject) }} #{{
                        item.subjectId
                    }}
                </p>
            </div>
            <time>{{ date(item.createdAt) }}</time>
        </article>
        <nav class="flex flex-wrap gap-2">
            <Link
                v-for="link in activity.links"
                :key="link.label"
                :href="link.url ?? '/admin/activity'"
                class="border-2 border-brand-ink px-3 py-2"
                :class="link.active ? 'bg-brand-gold font-bold' : 'bg-white'"
                >{{
                    link.label
                        .replace('&laquo; Previous', '← Sebelumnya')
                        .replace('Next &raquo;', 'Berikutnya →')
                }}</Link
            >
        </nav>
    </section>
</template>
