export type RegistrationStatus =
    | 'draft'
    | 'submitted'
    | 'revision_required'
    | 'approved'
    | 'rejected'
    | 'withdrawn';

const labels: Record<RegistrationStatus, string> = {
    draft: 'Belum selesai',
    submitted: 'Sedang diperiksa',
    revision_required: 'Perlu dilengkapi',
    approved: 'Pendaftaran diterima',
    rejected: 'Pendaftaran belum diterima',
    withdrawn: 'Dibatalkan',
};

export function registrationStatusLabel(status: string): string {
    return status in labels
        ? labels[status as RegistrationStatus]
        : 'Status sedang diperbarui';
}

export function registrationStatusTone(status: string): string {
    switch (status) {
        case 'draft':
            return 'bg-brand-lavender text-brand-deep-purple';
        case 'submitted':
            return 'bg-brand-gold text-brand-ink';
        case 'revision_required':
            return 'bg-brand-airy-blue text-brand-ink';
        case 'approved':
            return 'bg-[#DDF2E2] text-[#175C2A]';
        case 'rejected':
            return 'bg-[#FCE4E4] text-[#8B1C1C]';
        case 'withdrawn':
        default:
            return 'bg-white text-brand-ink';
    }
}
