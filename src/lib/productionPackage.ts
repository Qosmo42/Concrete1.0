import type { ContentDraft, Platform, ProductionPackage } from '../types/studio';

function normalizePlatform(input: string): Platform {
  const lower = input.toLowerCase();
  if (lower.includes('instagram')) return 'Instagram';
  if (lower.includes('youtube')) return 'YouTube';
  if (lower.includes('facebook')) return 'Facebook';
  return 'TikTok';
}

export function buildImagePromptsText(pkg: ProductionPackage): string {
  const header = `Panduan Konsistensi Visual & Karakter:\n${pkg.visualGenerator.consistencyGuide}`;
  const blocks = pkg.visualGenerator.scenes.map(
    (s) =>
      `[Adegan ${s.sceneNumber} - ${s.sceneLabel}]\nRasio: ${s.aspectRatio}\nKamera: ${s.cameraDescription}\nPencahayaan: ${s.lighting}\nGerakan: ${s.objectMotion}\nPrompt Gambar (EN): ${s.imagePromptEn}\nNegative Prompt: ${s.negativePrompt}`
  );
  return [header, ...blocks].join('\n\n');
}

export function buildVideoPromptsText(pkg: ProductionPackage): string {
  const header = `Panduan Konsistensi Gerakan & Suasana:\n${pkg.visualGenerator.consistencyGuide}`;
  const blocks = pkg.visualGenerator.scenes.map(
    (s) =>
      `[Adegan ${s.sceneNumber} - ${s.sceneLabel}]\nKamera: ${s.cameraDescription}\nGerakan Objek: ${s.objectMotion}\nPencahayaan: ${s.lighting}\nPrompt Image-to-Video (EN): ${s.videoPromptEn}`
  );
  return [header, ...blocks].join('\n\n');
}

export function buildAudioPromptsText(pkg: ProductionPackage): string {
  const a = pkg.audioGenerator;
  return [
    `Rekomendasi Suasana Audio:\n${a.audioMoodRecommendation}`,
    `Prompt Musik Orisinal (EN):\n${a.musicPromptEn}`,
    `Prompt ASMR (EN):\n${a.asmrPromptEn}`,
    `Sound Effects (SFX):\n${a.soundEffects.map((x) => `- ${x}`).join('\n')}`,
    `Arahan Voice-Over:\n${a.voiceOverDirection}`,
    `Checklist Keamanan Hak Cipta:\n${a.copyrightNotes.map((x) => `- ${x}`).join('\n')}`,
  ].join('\n\n');
}

export function productionPackageToDraftPayload(
  pkg: ProductionPackage,
  options?: {
    existingDraft?: ContentDraft | null;
    ownerApproved?: boolean;
    status?: ContentDraft['status'];
  }
): Omit<ContentDraft, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> & { id?: string } {
  const existing = options?.existingDraft;
  const approved = options?.ownerApproved ?? existing?.ownerApproved ?? false;
  const status =
    options?.status ?? (approved ? 'Menunggu Persetujuan' : 'Ide');

  const firstThumb = pkg.seo.thumbnailConcepts[0];
  const thumbnailConcept = firstThumb
    ? `${firstThumb.visualDescription} | Teks: ${firstThumb.overlayText} | Fokus: ${firstThumb.focalNote}`
    : '';

  return {
    ...(existing?.id ? { id: existing.id } : {}),
    title: pkg.planner.title || pkg.input.topic.slice(0, 120) || 'Paket Produksi Baru',
    businessType: pkg.input.businessType,
    platform: normalizePlatform(pkg.input.primaryPlatform),
    status,
    niche: pkg.input.topic.slice(0, 180),
    language: pkg.input.language,
    targetAudience: pkg.planner.targetAudienceRefined || pkg.input.targetAudience,
    duration: pkg.scriptWriter.totalDuration || pkg.input.duration,
    contentStyle: pkg.input.visualStyle,
    contentGoal: pkg.input.contentGoal,
    hook: pkg.planner.openingHook,
    script: pkg.scriptWriter.fullScript,
    cta: pkg.planner.primaryCta,
    storyboard: pkg.scriptWriter.scenes.map((s) => ({
      sceneNumber: s.sceneNumber,
      duration: s.duration,
      visual: s.visualDirection,
      onScreenText: s.onScreenText || s.subtitle,
      voiceOver: [s.narration, s.dialogue ? `Dialog: ${s.dialogue}` : ''].filter(Boolean).join('\n'),
      audioNote: pkg.audioGenerator.audioMoodRecommendation,
    })),
    platformAdaptations: pkg.platformAdapter.map((p) => ({
      platform: p.platform,
      formatAndDuration: p.formatNote,
      hook: p.hook,
      structure: p.structure,
      styleAndTone: p.caption,
      cta: `${p.cta} | ${p.hashtags.join(' ')}`,
    })),
    imagePrompts: buildImagePromptsText(pkg),
    videoPrompts: buildVideoPromptsText(pkg),
    audioPrompts: buildAudioPromptsText(pkg),
    seoMetadata: {
      titles: pkg.seo.titles,
      description: pkg.seo.description,
      hashtags: pkg.seo.hashtags,
      keywords: [...pkg.seo.primaryKeywords, ...pkg.seo.longTailKeywords],
      thumbnailConcept,
      contentId: pkg.contentId,
      productionPackage: pkg,
    },
    researchNotes: `${pkg.planner.ideaSummary}\n\nRiset & Pertimbangan:\n${pkg.planner.researchNotes}\n\nCatatan Fakta vs Ide:\n${pkg.planner.factVsIdeaNote}`,
    notes: `Paket Produksi ID: ${pkg.contentId}\n${pkg.honestyNotice}`,
    ownerApproved: approved,
  };
}

export function formatProductionPackageAsTxt(
  pkg: ProductionPackage,
  meta?: { projectId?: string | null; status?: string; ownerApproved?: boolean }
): string {
  const lines: string[] = [
    '========================================',
    'AI CREATOR STUDIO — PAKET PRODUKSI KONTEN',
    '========================================',
    `Project ID   : ${meta?.projectId || pkg.projectId || '-'}`,
    `Content ID   : ${pkg.contentId}`,
    `Status       : ${meta?.ownerApproved ? 'Disetujui Pemilik (Manual)' : `Draft (${meta?.status || 'Menunggu Persetujuan'})`}`,
    `Dibuat pada  : ${pkg.generatedAt}`,
    `Jenis Bisnis : ${pkg.input.businessType}`,
    `Topik        : ${pkg.input.topic}`,
    `Platform Utama: ${pkg.input.primaryPlatform}`,
    `Bahasa       : ${pkg.input.language}`,
    `Durasi       : ${pkg.input.duration}`,
    `Gaya Visual  : ${pkg.input.visualStyle}`,
    `Tujuan       : ${pkg.input.contentGoal}`,
    '',
    'CATATAN KEJUJURAN:',
    pkg.honestyNotice,
    '',
    '----------------------------------------',
    '1. IDE & PERENCANAAN KONTEN',
    '----------------------------------------',
    `Judul         : ${pkg.planner.title}`,
    `Ringkasan Ide : ${pkg.planner.ideaSummary}`,
    `Sudut Pandang : ${pkg.planner.contentAngle}`,
    `Audiens       : ${pkg.planner.targetAudienceRefined}`,
    `Hook Pembuka  : ${pkg.planner.openingHook}`,
    'Alternatif Hook:',
    ...pkg.planner.hookAlternatives.map((h, i) => `  ${i + 1}. ${h}`),
    `Tujuan Konten : ${pkg.planner.goalSummary}`,
    `CTA Utama     : ${pkg.planner.primaryCta}`,
    `Riset/Konteks : ${pkg.planner.researchNotes}`,
    `Fakta vs Ide  : ${pkg.planner.factVsIdeaNote}`,
    '',
    '----------------------------------------',
    '2. SCRIPT LENGKAP',
    '----------------------------------------',
    pkg.scriptWriter.fullScript,
    '',
    `Catatan Storytelling: ${pkg.scriptWriter.storytellingNotes}`,
    '',
    '----------------------------------------',
    '3. STORYBOARD PER ADEGAN',
    '----------------------------------------',
    ...pkg.scriptWriter.scenes.flatMap((s) => [
      `Adegan ${s.sceneNumber} (${s.duration})`,
      `  Visual      : ${s.visualDirection}`,
      `  Narasi      : ${s.narration}`,
      s.dialogue ? `  Dialog      : ${s.dialogue}` : '',
      `  Subtitle    : ${s.subtitle}`,
      `  Teks Layar  : ${s.onScreenText}`,
      '',
    ]),
    '----------------------------------------',
    '4. PROMPT GAMBAR & IMAGE-TO-VIDEO',
    '----------------------------------------',
    `Konsistensi Karakter & Suasana: ${pkg.visualGenerator.consistencyGuide}`,
    '',
    ...pkg.visualGenerator.scenes.flatMap((s) => [
      `Adegan ${s.sceneNumber} - ${s.sceneLabel} (${s.aspectRatio})`,
      `  Kamera          : ${s.cameraDescription}`,
      `  Pencahayaan     : ${s.lighting}`,
      `  Gerakan Objek   : ${s.objectMotion}`,
      `  Prompt Gambar   : ${s.imagePromptEn}`,
      `  Negative Prompt : ${s.negativePrompt}`,
      `  Image-to-Video  : ${s.videoPromptEn}`,
      '',
    ]),
    '----------------------------------------',
    '5. AUDIO & ASMR',
    '----------------------------------------',
    buildAudioPromptsText(pkg),
    '',
    '----------------------------------------',
    '6. ADAPTASI & CAPTION PER PLATFORM',
    '----------------------------------------',
    ...pkg.platformAdapter.flatMap((p) => [
      `[${p.platform}]`,
      `  Format/Durasi : ${p.formatNote}`,
      `  Hook          : ${p.hook}`,
      `  Struktur      : ${p.structure}`,
      `  Caption       : ${p.caption}`,
      `  CTA           : ${p.cta}`,
      `  Hashtag       : ${p.hashtags.join(' ')}`,
      '',
    ]),
    '----------------------------------------',
    '7. SEO & THUMBNAIL',
    '----------------------------------------',
    'Variasi Judul:',
    ...pkg.seo.titles.map((t, i) => `  ${i + 1}. ${t}`),
    '',
    'Deskripsi:',
    pkg.seo.description,
    '',
    `Keyword Utama     : ${pkg.seo.primaryKeywords.join(', ')}`,
    `Long-Tail Keyword : ${pkg.seo.longTailKeywords.join(', ')}`,
    `Hashtag           : ${pkg.seo.hashtags.join(' ')}`,
    '',
    'Konsep Thumbnail:',
    ...pkg.seo.thumbnailConcepts.map(
      (c, i) =>
        `  ${i + 1}. ${c.visualDescription}\n     Teks Overlay: ${c.overlayText}\n     Fokus: ${c.focalNote}`
    ),
    '',
    `Catatan SEO: ${pkg.seo.seoHonestyNote}`,
  ];
  return lines.filter((line) => line !== undefined).join('\n');
}

export function triggerFileDownload(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
