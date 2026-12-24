# Halaman detail kompetisi

Satu route publik dinamis `/competitions/{slug}` dipakai untuk empat identitas resmi:

- PLAITHON — Hackathon Competition
- PLAI FLAGHUNT — Capture The Flag Competition
- PLAI CLASH — Mobile Legends: Bang Bang
- PLAI SONIC — Band Competition

`Show.vue` memakai identitas visual bersama, ilustrasi SVG Phase 9.6, status pendaftaran dari resolver, ringkasan format, tanggal, persyaratan, jadwal, buku panduan jika file publik tersedia, dan kompetisi terkait. Preview kategori juga membuka detail dengan label pratinjau. Preview tidak membuat record kompetisi, tidak membuka pendaftaran, dan tidak mengekspos data draft.

Guidebook PLAITHON dan PLAI FLAGHUNT belum ada di workspace. Karena itu halaman memakai informasi terkonfirmasi dari model dan dokumentasi event, sementara subtema, equipment, assessment, FAQ, template, dan aturan yang hanya ada di PDF tetap menunggu sumber resmi.

## Task B.2 structured content

Competition records have edition-scoped JSONB public content and a synchronization fingerprint. Ordered sections and finalized judging stages use stable IDs. Official definitions validate unique IDs and require finalized weighted stages to total 100%. A differing manual fingerprint blocks synchronization. Existing guidebook handling remains separate; admin structured editing and the full presentation UI remain future work. Pending migrations are never applied automatically to a non-test database.

The existing detail route supplies a typed `structuredContent` prop containing ordered section IDs, titles and items, plus finalized judging stages and criteria. It omits synchronization fingerprints, pending decisions and unfinalized stages. The UI has not yet been redesigned to render this contract; that is Task C. Existing guidebook resource visibility rules remain separate.

## Task C public UI

Published competition details render ordered sections and finalized judging stages directly from the existing `structuredContent` Inertia contract. The journey is an ordered list, while judging percentages remain explicit text with decorative bars. Content and figures are not calculated from frontend competition constants. GSAP reveals are scoped to the page, skipped on reduced-motion and low-tier devices, and reverted on unmount. Official resources and registration actions remain controlled by existing server props. The structured-content admin editor and approval workflow are still deferred.
