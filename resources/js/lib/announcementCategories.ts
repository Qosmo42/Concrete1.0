export const announcementCategories = [
    {
        value: 'general',
        label: 'Pengumuman Umum',
        description: 'Informasi dan kabar terbaru COLLECTIVA.',
        icon: 'megaphone',
    },
    {
        value: 'registration',
        label: 'Pendaftaran & Seleksi',
        description: 'Informasi pendaftaran dan hasil seleksi peserta.',
        icon: 'clipboard-check',
    },
    {
        value: 'schedule',
        label: 'Technical Meeting & Jadwal',
        description: 'Jadwal, pengarahan, dan persiapan lomba.',
        icon: 'calendar-days',
    },
    {
        value: 'competition',
        label: 'Informasi Perlombaan',
        description: 'Ketentuan dan informasi setiap arena.',
        icon: 'trophy',
    },
    {
        value: 'results',
        label: 'Hasil & Pemenang',
        description: 'Hasil perlombaan dan pengumuman juara.',
        icon: 'award',
    },
] as const;

export type AnnouncementCategoryValue =
    (typeof announcementCategories)[number]['value'];

export function announcementCategoryLabel(value?: string): string {
    return (
        announcementCategories.find((category) => category.value === value)
            ?.label ?? 'Pengumuman Umum'
    );
}
