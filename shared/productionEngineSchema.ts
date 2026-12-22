export const PRODUCTION_ENGINE_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    planner: {
      type: 'object',
      properties: {
        title: { type: 'string' },
        ideaSummary: { type: 'string' },
        researchNotes: { type: 'string' },
        targetAudienceRefined: { type: 'string' },
        contentAngle: { type: 'string' },
        openingHook: { type: 'string' },
        hookAlternatives: { type: 'array', items: { type: 'string' } },
        goalSummary: { type: 'string' },
        primaryCta: { type: 'string' },
        factVsIdeaNote: { type: 'string' },
      },
      required: [
        'title',
        'ideaSummary',
        'researchNotes',
        'targetAudienceRefined',
        'contentAngle',
        'openingHook',
        'hookAlternatives',
        'goalSummary',
        'primaryCta',
        'factVsIdeaNote',
      ],
    },
    scriptWriter: {
      type: 'object',
      properties: {
        fullScript: { type: 'string' },
        storytellingNotes: { type: 'string' },
        totalDuration: { type: 'string' },
        scenes: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              sceneNumber: { type: 'integer' },
              duration: { type: 'string' },
              narration: { type: 'string' },
              dialogue: { type: 'string' },
              subtitle: { type: 'string' },
              onScreenText: { type: 'string' },
              visualDirection: { type: 'string' },
            },
            required: [
              'sceneNumber',
              'duration',
              'narration',
              'dialogue',
              'subtitle',
              'onScreenText',
              'visualDirection',
            ],
          },
        },
      },
      required: ['fullScript', 'storytellingNotes', 'totalDuration', 'scenes'],
    },
    visualGenerator: {
      type: 'object',
      properties: {
        consistencyGuide: { type: 'string' },
        scenes: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              sceneNumber: { type: 'integer' },
              sceneLabel: { type: 'string' },
              imagePromptEn: { type: 'string' },
              negativePrompt: { type: 'string' },
              videoPromptEn: { type: 'string' },
              cameraDescription: { type: 'string' },
              lighting: { type: 'string' },
              objectMotion: { type: 'string' },
              aspectRatio: { type: 'string' },
            },
            required: [
              'sceneNumber',
              'sceneLabel',
              'imagePromptEn',
              'negativePrompt',
              'videoPromptEn',
              'cameraDescription',
              'lighting',
              'objectMotion',
              'aspectRatio',
            ],
          },
        },
      },
      required: ['consistencyGuide', 'scenes'],
    },
    audioGenerator: {
      type: 'object',
      properties: {
        musicPromptEn: { type: 'string' },
        asmrPromptEn: { type: 'string' },
        soundEffects: { type: 'array', items: { type: 'string' } },
        voiceOverDirection: { type: 'string' },
        audioMoodRecommendation: { type: 'string' },
        copyrightNotes: { type: 'array', items: { type: 'string' } },
      },
      required: [
        'musicPromptEn',
        'asmrPromptEn',
        'soundEffects',
        'voiceOverDirection',
        'audioMoodRecommendation',
        'copyrightNotes',
      ],
    },
    platformAdapter: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          platform: {
            type: 'string',
            enum: ['TikTok', 'Instagram Reels', 'YouTube Shorts', 'Facebook Reels'],
          },
          hook: { type: 'string' },
          structure: { type: 'string' },
          caption: { type: 'string' },
          cta: { type: 'string' },
          hashtags: { type: 'array', items: { type: 'string' } },
          formatNote: { type: 'string' },
        },
        required: ['platform', 'hook', 'structure', 'caption', 'cta', 'hashtags', 'formatNote'],
      },
    },
    seo: {
      type: 'object',
      properties: {
        titles: { type: 'array', items: { type: 'string' } },
        description: { type: 'string' },
        hashtags: { type: 'array', items: { type: 'string' } },
        primaryKeywords: { type: 'array', items: { type: 'string' } },
        longTailKeywords: { type: 'array', items: { type: 'string' } },
        thumbnailConcepts: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              visualDescription: { type: 'string' },
              overlayText: { type: 'string' },
              focalNote: { type: 'string' },
            },
            required: ['visualDescription', 'overlayText', 'focalNote'],
          },
        },
        seoHonestyNote: { type: 'string' },
      },
      required: [
        'titles',
        'description',
        'hashtags',
        'primaryKeywords',
        'longTailKeywords',
        'thumbnailConcepts',
        'seoHonestyNote',
      ],
    },
    honestyNotice: { type: 'string' },
  },
  required: [
    'planner',
    'scriptWriter',
    'visualGenerator',
    'audioGenerator',
    'platformAdapter',
    'seo',
    'honestyNotice',
  ],
};

export function buildProductionEnginePrompt(input: {
  businessType: string;
  topic: string;
  primaryPlatform: string;
  targetAudience: string;
  language: string;
  duration: string;
  visualStyle: string;
  contentGoal: string;
  sceneCount: number;
}): string {
  return `Ubah SATU ide berikut menjadi SATU PAKET PRODUKSI KONTEN LENGKAP siap produksi untuk kreator faceless (tanpa tampil di kamera).

DATA INPUT:
- Jenis Bisnis: ${input.businessType}
- Topik / Ide Utama: ${input.topic}
- Platform Fokus Utama: ${input.primaryPlatform}
- Target Audiens: ${input.targetAudience}
- Bahasa Output Utama (Ide, Script, Caption, SEO): ${input.language}
- Target Durasi: ${input.duration}
- Gaya Visual: ${input.visualStyle}
- Tujuan Konten: ${input.contentGoal}
- Jumlah Adegan Storyboard & Visual: ${input.sceneCount} adegan

INSTRUKSI KUALITAS WAJIB:
1. PLANNER: Bangun judul menarik yang natural, ringkasan ide, catatan riset praktis (bedakan pola umum yang perlu diverifikasi vs ide kreatif), target audiens spesifik, sudut pandang berbeda (hindari klise repetitif), hook pembuka + 3 alternatif hook yang benar-benar beda gaya, tujuan, dan CTA.
2. SCRIPT WRITER: Tulis naskah lengkap + pecah ke tepat ${input.sceneCount} adegan (sceneNumber 1..${input.sceneCount}). Setiap adegan wajib punya durasi, narasi, dialog (tulis '-' atau kosong bila narasi saja/ASMR tanpa dialog), subtitle ringkas siap layar, teks layar, dan arahan visual.
3. VISUAL GENERATOR: Tulis panduan konsistensi karakter, objek, palet warna, dan suasana (consistencyGuide). Buat tepat ${input.sceneCount} adegan yang selaras dengan storyboard. Untuk setiap adegan tulis prompt gambar bahasa Inggris detail (imagePromptEn), negativePrompt, prompt image-to-video bahasa Inggris (videoPromptEn), deskripsi kamera, pencahayaan, gerakan objek, dan rasio aspek (9:16 untuk short-form atau 16:9 bila ASMR panjang).
4. AUDIO GENERATOR: Tulis prompt musik orisinal bahasa Inggris (musicPromptEn), prompt ASMR bahasa Inggris (asmrPromptEn), 4-6 sound effect spesifik (soundEffects), arahan voice-over (voiceOverDirection), rekomendasi suasana audio, dan checklist keamanan hak cipta (copyrightNotes).
5. PLATFORM ADAPTER: Wajib menghasilkan TEPAT 4 entri berbeda: "TikTok", "Instagram Reels", "YouTube Shorts", dan "Facebook Reels". Setiap platform harus memiliki hook, struktur alur, caption, CTA, set hashtag, dan catatan format yang BERBEDA secara substansial sesuai kebiasaan audiens platform masing-masing. DILARANG menyalin teks yang sama antar platform.
6. SEO GENERATOR: Buat 5 variasi judul kreatif, deskripsi lengkap, hashtag relevan, keyword utama, long-tail keyword, 2 konsep thumbnail terperinci, dan seoHonestyNote (tanpa volume pencarian/angka fiktif).
7. HONESTY NOTICE: Jelaskan tegas bahwa paket ini berisi rencana teks, naskah, dan prompt untuk ditinjau & disetujui pemilik secara manual — bukan file gambar, video, musik jadi, dan belum diterbitkan ke media sosial.`;
}
