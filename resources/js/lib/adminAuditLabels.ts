const actionLabels: Record<string, string> = {
    'event.created': 'Edisi dibuat',
    'event.updated': 'Edisi diperbarui',
    'event.published': 'Edisi dipublikasikan',
    'event.unpublished': 'Publikasi edisi ditarik',
    'event.registration_privacy_approved': 'Kesiapan kebijakan dicatat',
    'competition.created': 'Kompetisi dibuat',
    'competition.updated': 'Kompetisi diperbarui',
    'competition.published': 'Kompetisi dipublikasikan',
    'competition.unpublished': 'Publikasi kompetisi ditarik',
    'competition.registration_activated': 'Pendaftaran kompetisi diaktifkan',
    'competition.registration_deactivated':
        'Pendaftaran kompetisi dinonaktifkan',
    'competition.content_drafted': 'Konten kompetisi disimpan sebagai draf',
    'registration.approved': 'Pendaftaran disetujui',
    'registration.revision_requested': 'Revisi pendaftaran diminta',
    'registration.rejected': 'Pendaftaran ditolak',
    'registration.document_downloaded': 'Dokumen diunduh',
    'registration.document_previewed': 'Dokumen ditinjau',
    'registration.document_review_accepted': 'Dokumen ditandai sesuai',
    'registration.document_review_rejected': 'Perbaikan dokumen diminta',
    'requirement.created': 'Persyaratan dibuat',
    'requirement.updated': 'Persyaratan diperbarui',
    'timeline.created': 'Jadwal dibuat',
    'timeline.updated': 'Jadwal diperbarui',
    'announcement.created': 'Pengumuman dibuat',
    'announcement.updated': 'Pengumuman diperbarui',
    'partner.created': 'Partner dibuat',
    'partner.updated': 'Partner diperbarui',
    'partner.deleted': 'Partner dihapus',
    'partner_category.created': 'Kategori partner dibuat',
    'partner_category.updated': 'Kategori partner diperbarui',
    'partner_category.deleted': 'Kategori partner dihapus',
};

const subjectLabels: Record<string, string> = {
    Event: 'edisi',
    Competition: 'kompetisi',
    Registration: 'pendaftaran',
    RegistrationDocument: 'dokumen',
    Requirement: 'persyaratan',
    Timeline: 'jadwal',
    Announcement: 'pengumuman',
    Partnership: 'partner',
    PartnershipCategory: 'kategori partner',
};

export const adminAuditActionLabel = (value: string): string =>
    actionLabels[value] ?? 'Aktivitas administrasi';

export const adminAuditSubjectLabel = (value: string): string =>
    subjectLabels[value.split('\\').pop() ?? ''] ?? 'data';
