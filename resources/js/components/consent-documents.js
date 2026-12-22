import { el } from './ui.js';

export function consentDocuments(policies, heading = 'h3') {
    return el('div', { class: 'privacy-document stack' }, ['program_terms', 'progress_data'].map(type => {
        const document = policies.find(policy => policy.type === type)?.document;
        if (!document) throw new Error('Naskah persetujuan belum tersedia. Muat ulang halaman atau hubungi pengelola.');
        return el('section', { class: 'stack privacy-topic' }, el(heading, {}, document.title),
            document.paragraphs.map(text => el('p', {}, text)),
            document.rights ? el('ol', {}, document.rights.map(text => el('li', {}, text))) : null);
    }));
}
