/**
 * Lightweight i18n helper — English (LTR) & Urdu (RTL).
 * Zero external runtime dependencies. Only the selected language code ('en' | 'ur')
 * is persisted in localStorage; no personal data or tokens are stored.
 */

export type Lang = 'en' | 'ur'
export const LANG_STORAGE_KEY = 'model-studio-lang'

const EN = {
  // Brand & Header
  appName: 'Model Studio',
  open: 'Open',
  openFile: 'Open file',
  tryDemo: 'Try the demo',
  skipToControls: 'Skip to controls',
  langToggleAria: 'Switch language to Urdu',
  langToggleLabel: 'اردو',
  installApp: 'Install',
  installAppAria: 'Install Model Studio app',
  installIosTitle: 'Install on iPhone or iPad',
  installIosStep1: 'Tap the Share button in Safari.',
  installIosStep2: 'Scroll down and tap "Add to Home Screen".',
  installIosStep3: 'Tap "Add" to launch Model Studio like a native app.',
  close: 'Close',
  dismiss: 'Dismiss',
  offlineMessage: 'You are offline. Local 3D viewing and export still work.',

  // Empty / Loading / Drop
  emptyHeading: 'Preview any 3D character or object',
  emptyBody: 'Open a .glb, a .gltf with its files, or a .zip. Textures inside a ZIP are found automatically.',
  loadingModel: 'Loading model…',
  loadingTab: 'Loading…',
  dropHint: 'Drop a .glb, .gltf or .zip to open it',
  largeFileHint: 'Large file detected — Smooth mode active.',

  // Tabs
  controlsAria: 'Controls',
  tabAnimation: 'Animation',
  tabScene: 'Scene',
  tabEffects: 'Effects',
  tabMaterials: 'Materials',
  tabOutfits: 'Outfits',
  tabExport: 'Export',
  tabRig: 'Rig',
  tabGenerate: '3D Gen',
  tabInfo: 'Details',
  resetCamera: 'Reset camera',
  saveScreenshot: 'Save screenshot',

  // Animation Tab
  animNeedModel: 'Load a model to see its animations.',
  animNone: 'This model has no animations. You can still rotate and light it.',
  animClip: 'Clip',
  animSpeed: 'Speed',
  pause: 'Pause',
  play: 'Play',

  // Scene Tab
  lighting: 'Lighting',
  exposure: 'Exposure',
  quality: 'Quality',
  qualityAuto: 'Auto (recommended)',
  qualitySmooth: 'Smooth (best FPS)',
  qualityHigh: 'High quality',
  autoSmoothNote: 'Large model detected — Smooth mode active automatically to reduce lag.',
  display: 'Display',
  shadow: 'Shadow',
  grid: 'Grid',
  autoRotate: 'Auto-rotate',
  backdrop: 'Backdrop',

  // Effects Tab
  glow: 'Glow',
  bloom: 'Bloom',
  wireframe: 'Wireframe',
  strength: 'Strength',
  radius: 'Radius',
  threshold: 'Threshold',
  bloomHint: "Only bright areas glow. Raise a material's emissive intensity in Materials to make parts shine.",
  particles: 'Particles',
  amount: 'Amount',
  size: 'Size',
  look: 'Look',
  saveLook: 'Save look',
  loadLook: 'Load look',
  lookHint: 'A look stores lighting, glow, particles and colour edits. Images are not saved.',
  lookLoaded: 'Look loaded. Material edits apply to materials with the same names.',
  lookTooLarge: 'This look file is too large.',

  // Materials Tab
  matNeedModel: 'Load a model to edit its materials.',
  matReading: 'Reading materials…',
  material: 'Material',
  colour: 'Colour',
  emissive: 'Emissive',
  glowPower: 'Glow power',
  roughness: 'Roughness',
  metalness: 'Metalness',
  opacity: 'Opacity',
  images: 'Images',
  modelOwn: 'Model’s own',
  none: 'None',
  addImage: 'Add image',
  resetMaterial: 'Reset material',

  // Outfits Tab
  outfitsNeedModel: 'Load a base character model first to add outfits or hide body parts.',
  outfits: 'Outfits',
  addOutfit: 'Add outfit',
  opening: 'Opening…',
  clearAll: 'Clear all',
  outfitsHint: 'Add a .glb, .gltf or .zip outfit exported with matching bone names. Outfit animations retarget automatically.',
  bodyPartsTitle: 'Body parts (hide to stop clipping)',
  readingParts: 'Reading character parts…',
  showAll: 'Show all',
  individualMeshes: 'Individual meshes',

  // Info Tab
  infoNeedModel: 'Load a model to see its details.',
  infoReading: 'Reading model…',
  statFileSize: 'File size',
  statTriangles: 'Triangles',
  statVertices: 'Vertices',
  statMeshes: 'Meshes',
  statMaterials: 'Materials',
  statTextures: 'Textures',
  statBones: 'Bones',
  statSize: 'Size (m)',

  // Auto-Rig Tab
  rigNeedModel: 'Load an unrigged, upright, front-facing A-pose model to add bones.',
  rigHint: 'Use an upright, front-facing A-pose model. Adds 16 humanoid bones and 4 starter animations (Idle, Wave, Explain, Walk). No finger bones.',
  rigShoulderY: 'Shoulder height',
  rigShoulderX: 'Shoulder width',
  rigHandY: 'Wrist height',
  rigHandX: 'Wrist distance',
  rigHipY: 'Hip height',
  rigHipX: 'Leg distance',
  rigAddBones: 'Add bones',
  rigAddingBones: 'Adding bones…',
  rigResetDefaults: 'Reset sliders',
  rigDownloadGlb: 'Download rigged GLB',
  rigDoneNotice: 'Auto-rig complete — added 16 bones and 4 animations (Idle, Wave, Explain, Walk).',

  // Unified In-App 3D Gen (Instant Browser 3D + Kaggle Hunyuan3D 2.1 GPU API)
  genTitle: 'Image → 3D Character (In-App)',
  genRefLabel: 'Photo',
  genPickImage: 'Pick image',
  genChangeImage: 'Change image',
  genModeLabel: 'Engine',
  genModeBrowser: 'Instant 3D (Browser)',
  genModeKaggle: 'Full AI 3D (Kaggle GPU)',
  genBrowserNote: 'Works instantly on GitHub Pages & phone with zero server. Creates a textured, inflated 3D mesh from your photo. For full 360° AI anatomy, switch to Kaggle GPU mode.',
  genKaggleNote: 'Sends your photo straight from this tab to your running Kaggle T4×2 Hunyuan3D 2.1 server and displays the returned PBR-textured GLB right above.',
  genDepth: 'Thickness',
  genDetail: 'Mesh detail',
  genRemoveBg: 'Remove background',
  genBgTol: 'BG tolerance',
  genRelief: 'Surface relief',
  genCreateBtn: 'Create 3D character',
  genCreating: 'Creating 3D…',
  genCancel: 'Cancel',
  genDownloadGlb: 'Download GLB',
  genOpenGlbZip: 'Open GLB / ZIP',
  genBrowserDone: 'Created in-browser 3D character and displayed it above.',
  genKaggleDone: 'Received full AI 3D GLB from Kaggle GPU and displayed it above.',
  genNeedImage: 'Pick a PNG, JPG, or WebP character image first.',
  genNeedKaggleUrl: 'Enter your running Kaggle GPU HTTPS URL (https://*.trycloudflare.com) first.',
  genKaggleUrlLabel: 'GPU API URL',
  genCheckGpu: 'Check GPU',
  genChecking: 'Checking…',
  genGpuOnline: 'Kaggle GPU connected',
  genKaggleSetupSummary: 'Kaggle GPU API setup (one-time per session)',
  genStep1: 'Open the Kaggle Hunyuan3D 2.1 notebook (phone-verified account, GPU T4×2, Internet On).',
  genStep2: 'Run cells 1–4 once, then paste the Server Cell below to get an https://*.trycloudflare.com URL.',
  genStep3: 'Paste that HTTPS URL above, pick your image right here, and tap Create 3D character.',
  genCopyServerCell: 'Copy Server Cell',
  genCopySettings: 'Copy SETTINGS',
  genCopiedServer: 'Copied Kaggle API Server cell. Paste it as a new cell after cell 4.',
  genCopiedSettings: 'Copied Kaggle SETTINGS block. Paste it into cell 5.',
  genCopyFailed: 'Clipboard unavailable — select and copy the code box below.',
  genOpenMain: 'Open Kaggle Notebook',
  genOpenWeights: 'Weights Builder',
  genOctree: 'Octree res',
  genMaxFaces: 'Max faces',
  genViews: 'Texture views',
  genTexRes: 'Texture res',
  genSteps: 'Steps',
  genSeed: 'Seed',
} as const

export type TranslationKey = keyof typeof EN

const UR: Record<TranslationKey, string> = {
  // Brand & Header
  appName: 'ماڈل اسٹوڈیو',
  open: 'کھولیں',
  openFile: 'فائل کھولیں',
  tryDemo: 'ڈیمو دیکھیں',
  skipToControls: 'کنٹرولز پر جائیں',
  langToggleAria: 'Switch language to English',
  langToggleLabel: 'EN',
  installApp: 'انسٹال',
  installAppAria: 'ماڈل اسٹوڈیو ایپ انسٹال کریں',
  installIosTitle: 'آئی فون یا آئی پیڈ پر انسٹال کریں',
  installIosStep1: 'Safari میں شیئر (Share) بٹن دبائیں۔',
  installIosStep2: 'نیچے جا کر "Add to Home Screen" منتخب کریں۔',
  installIosStep3: '"Add" دبائیں اور ایپ کی طرح استعمال کریں۔',
  close: 'بند کریں',
  dismiss: 'ختم کریں',
  offlineMessage: 'آپ آف لائن ہیں۔ لوکل 3D ویو اور ایکسپورٹ کام کرتے رہیں گے۔',

  // Empty / Loading / Drop
  emptyHeading: 'کسی بھی 3D کریکٹر یا ماڈل کا پیش نظارہ کریں',
  emptyBody: '.glb، .gltf یا .zip فائل کھولیں۔ ZIP کے اندر موجود ٹیکسچر خودکار طور پر مل جاتے ہیں۔',
  loadingModel: 'ماڈل لوڈ ہو رہا ہے…',
  loadingTab: 'لوڈ ہو رہا ہے…',
  dropHint: 'کھولنے کے لیے .glb، .gltf یا .zip یہاں چھوڑیں',
  largeFileHint: 'بڑی فائل ہے — سموتھ موڈ خودکار طور پر فعال کر دیا گیا ہے۔',

  // Tabs
  controlsAria: 'کنٹرولز',
  tabAnimation: 'اینیمیشن',
  tabScene: 'سین',
  tabEffects: 'ایفیکٹس',
  tabMaterials: 'میٹیریلز',
  tabOutfits: 'کپڑے',
  tabExport: 'ایکسپورٹ',
  tabRig: 'ہڈیاں',
  tabGenerate: '3D جنریٹ',
  tabInfo: 'تفصیلات',
  resetCamera: 'کیمرہ ری سیٹ کریں',
  saveScreenshot: 'اسکرین شاٹ محفوظ کریں',

  // Animation Tab
  animNeedModel: 'اینیمیشن دیکھنے کے لیے پہلے ماڈل لوڈ کریں۔',
  animNone: 'اس ماڈل میں کوئی اینیمیشن نہیں ہے، آپ اسے گھما اور لائٹ کر سکتے ہیں۔',
  animClip: 'کلپ',
  animSpeed: 'رفتار',
  pause: 'روکیں',
  play: 'چلائیں',

  // Scene Tab
  lighting: 'روشنی',
  exposure: 'ایکسپوژر',
  quality: 'کوالٹی',
  qualityAuto: 'آٹو (تجویز کردہ)',
  qualitySmooth: 'سموتھ (بہترین FPS)',
  qualityHigh: 'ہائی کوالٹی',
  autoSmoothNote: 'بڑا ماڈل ہے — لیگ کم کرنے کے لیے سموتھ موڈ فعال ہے۔',
  display: 'ڈسپلے',
  shadow: 'سایہ',
  grid: 'گرڈ',
  autoRotate: 'خودکار گھوماؤ',
  backdrop: 'پس منظر',

  // Effects Tab
  glow: 'چمک',
  bloom: 'بلوم',
  wireframe: 'وائر فریم',
  strength: 'طاقت',
  radius: 'دائرہ',
  threshold: 'حد',
  bloomHint: 'صرف روشن حصے چمکتے ہیں۔ مزید چمک کے لیے میٹیریلز میں امیسیو طاقت بڑھائیں۔',
  particles: 'پارٹیکلز',
  amount: 'تعداد',
  size: 'سائز',
  look: 'لُک',
  saveLook: 'لُک محفوظ کریں',
  loadLook: 'لُک لوڈ کریں',
  lookHint: 'لُک فائل روشنی، بلوم، پارٹیکلز اور رنگ محفوظ کرتی ہے۔ تصاویر محفوظ نہیں ہوتیں۔',
  lookLoaded: 'لُک لوڈ ہو گئی۔ یکساں نام والے میٹیریلز پر تبدیلیاں لاگو ہو جائیں گی۔',
  lookTooLarge: 'یہ لُک فائل بہت بڑی ہے۔',

  // Materials Tab
  matNeedModel: 'میٹیریل تبدیل کرنے کے لیے ماڈل لوڈ کریں۔',
  matReading: 'میٹیریلز پڑھے جا رہے ہیں…',
  material: 'میٹیریل',
  colour: 'رنگ',
  emissive: 'امیسیو رنگ',
  glowPower: 'چمک طاقت',
  roughness: 'کھردرا پن',
  metalness: 'دھاتی پن',
  opacity: 'شفافیت',
  images: 'تصاویر',
  modelOwn: 'ماڈل کی اپنی',
  none: 'کوئی نہیں',
  addImage: 'تصویر شامل کریں',
  resetMaterial: 'میٹیریل ری سیٹ',

  // Outfits Tab
  outfitsNeedModel: 'کپڑے شامل کرنے یا حصے چھپانے کے لیے پہلے بنیادی ماڈل لوڈ کریں۔',
  outfits: 'کپڑے',
  addOutfit: 'کپڑا شامل کریں',
  opening: 'کھل رہا ہے…',
  clearAll: 'سب ہٹائیں',
  outfitsHint: 'ملتی جلتی ہڈیوں کے نام والی .glb، .gltf یا .zip فائل شامل کریں۔ اینیمیشن خودکار طور پر لگ جاتی ہے۔',
  bodyPartsTitle: 'جسم کے حصے (اوور لیپ روکنے کے لیے چھپائیں)',
  readingParts: 'کریکٹر کے حصے پڑھے جا رہے ہیں…',
  showAll: 'سب دکھائیں',
  individualMeshes: 'الگ میشز',

  // Info Tab
  infoNeedModel: 'تفصیلات دیکھنے کے لیے ماڈل لوڈ کریں۔',
  infoReading: 'ماڈل پڑھا جا رہا ہے…',
  statFileSize: 'فائل سائز',
  statTriangles: 'مثلث (Triangles)',
  statVertices: 'ورٹیسز',
  statMeshes: 'میشز',
  statMaterials: 'میٹیریلز',
  statTextures: 'ٹیکسچرز',
  statBones: 'ہڈیاں (Bones)',
  statSize: 'سائز (میٹر)',

  // Auto-Rig Tab
  rigNeedModel: 'ہڈیاں لگانے کے لیے سیدھا کھڑا، سامنے رخ، A-pose ماڈل کھولیں۔',
  rigHint: 'سیدھا کھڑا، سامنے رخ، A-pose والا ماڈل کھولیں۔ یہ 16 ہڈیاں اور 4 اینیمیشن (Idle، Wave، Explain، Walk) لگاتا ہے۔ انگلیوں کی ہڈیاں شامل نہیں۔',
  rigShoulderY: 'کندھے کی اونچائی',
  rigShoulderX: 'کندھوں کی چوڑائی',
  rigHandY: 'کلائی کی اونچائی',
  rigHandX: 'کلائی کا فاصلہ',
  rigHipY: 'کولہے کی اونچائی',
  rigHipX: 'ٹانگوں کا فاصلہ',
  rigAddBones: 'ہڈیاں لگائیں',
  rigAddingBones: 'ہڈیاں بن رہی ہیں…',
  rigResetDefaults: 'ری سیٹ',
  rigDownloadGlb: 'GLB ڈاؤن لوڈ کریں',
  rigDoneNotice: 'آٹو رِگ مکمل — 16 ہڈیاں اور 4 اینیمیشن شامل ہو گئیں۔',

  // Unified In-App 3D Gen (Instant Browser 3D + Kaggle Hunyuan3D 2.1 GPU API)
  genTitle: 'تصویر سے 3D کریکٹر (ویب سائٹ کے اندر)',
  genRefLabel: 'تصویر',
  genPickImage: 'تصویر چنیں',
  genChangeImage: 'تصویر بدلیں',
  genModeLabel: 'انجن',
  genModeBrowser: 'فوری 3D (براؤزر)',
  genModeKaggle: 'مکمل AI 3D (Kaggle GPU)',
  genBrowserNote: 'بغیر کسی سرور کے فوراً GitHub Pages اور فون پر کام کرتا ہے۔ آپ کی تصویر سے ٹیکسچرڈ 3D ماڈل بناتا ہے۔ مکمل 360° AI کریکٹر کے لیے Kaggle GPU موڈ استعمال کریں۔',
  genKaggleNote: 'آپ کی تصویر سیدھی یہیں سے آپ کے چلتے ہوئے Kaggle T4×2 Hunyuan3D 2.1 سرور پر بھیج کر تیار شدہ GLB اوپر ڈسپلے پر دکھاتا ہے۔',
  genDepth: 'موٹائی',
  genDetail: 'میش کوالٹی',
  genRemoveBg: 'پس منظر ہٹائیں',
  genBgTol: 'BG حد',
  genRelief: 'سطحی ابھار',
  genCreateBtn: '3D کریکٹر بنائیں',
  genCreating: '3D بن رہا ہے…',
  genCancel: 'منسوخ کریں',
  genDownloadGlb: 'GLB ڈاؤن لوڈ کریں',
  genOpenGlbZip: 'GLB / ZIP کھولیں',
  genBrowserDone: 'براؤزر میں 3D کریکٹر تیار ہو گیا اور اوپر ڈسپلے پر لوڈ ہو گیا۔',
  genKaggleDone: 'Kaggle GPU سے مکمل AI 3D GLB موصول ہو گیا اور اوپر ڈسپلے پر لوڈ ہو گیا۔',
  genNeedImage: 'پہلے PNG، JPG یا WebP تصویر منتخب کریں۔',
  genNeedKaggleUrl: 'پہلے چلتے ہوئے Kaggle GPU کا HTTPS لنک (https://*.trycloudflare.com) درج کریں۔',
  genKaggleUrlLabel: 'GPU API لنک',
  genCheckGpu: 'GPU چیک کریں',
  genChecking: 'چیک ہو رہا ہے…',
  genGpuOnline: 'Kaggle GPU جڑا ہوا ہے',
  genKaggleSetupSummary: 'Kaggle GPU API سیٹ اپ (ایک بار فی سیشن)',
  genStep1: 'Kaggle Hunyuan3D 2.1 نوٹ بک کھولیں (فون verify اکاؤنٹ، GPU T4×2، Internet آن)۔',
  genStep2: 'Cells 1–4 ایک بار چلائیں، پھر نیچے دیا گیا Server Cell چلا کر https://*.trycloudflare.com لنک حاصل کریں۔',
  genStep3: 'وہ HTTPS لنک اوپر پیسٹ کریں، یہیں تصویر چنیں اور 3D کریکٹر بنائیں دبائیں۔',
  genCopyServerCell: 'Server Cell کاپی کریں',
  genCopySettings: 'SETTINGS کاپی کریں',
  genCopiedServer: 'Kaggle Server Cell کاپی ہو گیا۔ Cell 4 کے بعد نئے سیل میں پیسٹ کریں۔',
  genCopiedSettings: 'Kaggle SETTINGS کاپی ہو گیا۔ Cell 5 میں پیسٹ کریں۔',
  genCopyFailed: 'کلپ بورڈ دستیاب نہیں — نیچے سے کوڈ منتخب کر کے کاپی کریں۔',
  genOpenMain: 'Kaggle نوٹ بک کھولیں',
  genOpenWeights: 'Weights Builder',
  genOctree: 'Octree کوالٹی',
  genMaxFaces: 'زیادہ سے زیادہ faces',
  genViews: 'ٹیکسچر views',
  genTexRes: 'ٹیکسچر ریزولوشن',
  genSteps: 'Steps',
  genSeed: 'Seed',
}

export const DICTIONARIES: Record<Lang, Record<TranslationKey, string>> = { en: EN, ur: UR }

export function t(lang: Lang, key: TranslationKey): string {
  return DICTIONARIES[lang][key] ?? EN[key]
}

export function getDirection(lang: Lang): 'ltr' | 'rtl' {
  return lang === 'ur' ? 'rtl' : 'ltr'
}

export function loadSavedLang(): Lang {
  try {
    const val = typeof localStorage !== 'undefined' ? localStorage.getItem(LANG_STORAGE_KEY) : null
    return val === 'ur' ? 'ur' : 'en'
  } catch {
    return 'en'
  }
}

export function saveLang(lang: Lang): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(LANG_STORAGE_KEY, lang)
  } catch {
    // Storage unavailable (private mode / restricted iframe)
  }
}

export function applyDocumentLocale(lang: Lang): void {
  if (typeof document === 'undefined') return
  document.documentElement.lang = lang
  document.documentElement.dir = getDirection(lang)
}
