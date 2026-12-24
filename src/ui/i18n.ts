import type { SurfaceKey, ThemeSyntax } from '../shared/types.js';

export type Locale = 'zh' | 'en';

export function detectDefaultLocale(hostLocale?: string): Locale {
  const candidate =
    hostLocale ||
    (typeof navigator !== 'undefined' ? navigator.language : '') ||
    'en';
  return candidate.toLowerCase().startsWith('zh') ? 'zh' : 'en';
}

export interface I18nStrings {
  appTitle: string;
  demoModeBadge: string;
  connectedBadge: string;
  presetCount: (count: number, max: number) => string;
  builtinTag: string;
  customTag: string;
  unsavedBadge: string;
  themeLabelPlaceholder: string;
  reservedLabelWarning: string;
  emptyLabelWarning: string;
  modeDark: string;
  modeLight: string;
  btnNew: string;
  btnDuplicate: string;
  btnDelete: string;
  btnResetBuiltin: string;
  btnConfirmDelete: string;
  btnConfirmReset: string;
  btnCancel: string;
  btnExport: string;
  btnImport: string;
  btnSave: string;
  btnSaving: string;
  howToApplyBtn: string;
  howToApplyTitle: string;
  howToApplySteps: [string, string, string];
  limitReachedHint: (max: number) => string;

  // Tabs
  tabWallpaper: string;
  tabEffects: string;
  tabPalette: string;
  tabSyntax: string;

  // LivePreview
  previewTitle: string;
  viewHome: string;
  viewChat: string;
  strongContrast: string;
  reducedMotionActive: string;
  homeGreetingTitle: string;
  homeGreetingSub: string;
  composerPlaceholder: string;
  composerSend: string;
  chip1: string;
  chip2: string;
  chip3: string;
  chatUserMsg: string;
  chatAssistantIntro: string;
  chatAssistantLink: string;
  chatAssistantNote: string;
  statusReady: string;
  statusWarning: string;
  statusError: string;
  codeBlockCaption: string;

  // Surfaces
  surfaceHome: string;
  surfaceChat: string;
  surfaceChatColumn: string;
  surfaceDescriptions: Record<SurfaceKey, string>;

  // WallpaperTab
  dropzoneTitle: string;
  dropzoneSub: string;
  replaceImage: string;
  clearImage: string;
  imageReadOnlySvgHint: string;
  opacityLabel: string;
  brightnessLabel: string;
  contrastLabel: string;
  saturationLabel: string;
  renderingLabel: string;
  renderingAuto: string;
  renderingPixelated: string;
  resetFilters: string;
  budgetTitle: string;
  budgetModeHybrid: string;
  budgetModeOverlay: string;
  budgetModeRaster: string;
  budgetModeEmpty: string;
  budgetCalculating: string;
  budgetWithinLimit: string;
  budgetNearLimit: string;
  budgetOverLimit: string;
  noImageSelected: string;
  invalidImageError: string;

  // EffectTab
  effectSurfaceHint: string;
  intensityLabel: string;
  intensityLow: string;
  intensityMedium: string;
  intensityHigh: string;
  speedLabel: string;
  speedSlow: string;
  speedNormal: string;
  speedFast: string;
  accentTintLabel: string;
  accentTintDefault: string;
  reducedMotionToggle: string;
  reducedMotionHint: string;
  recommendedFor: string;

  // PaletteTab
  extractPaletteTitle: string;
  extractPaletteDesc: string;
  extractPaletteBtn: string;
  extractPaletteNoImage: string;
  dominantColorsLabel: string;
  coreSeedsTitle: string;
  glassSeedsTitle: string;
  strongStatusTitle: string;
  alphaLabel: string;
  resetToModeDefaults: string;
  wcagTitle: string;
  wcagPassCount: (pass: number, total: number) => string;
  wcagAllPassed: string;
  wcagNeedsFix: string;
  autoFixContrastBtn: string;
  wcagPassBadge: string;
  wcagFailBadge: string;
  seedLabels: Record<string, string>;

  // SyntaxTab
  syntaxTitle: string;
  syntaxSubtitle: string;
  syntaxPreviewTitle: string;
  syntaxResetBtn: string;
  syntaxTokenLabels: Record<keyof ThemeSyntax, string>;

  // Toasts
  toastSaved: (label: string, summary: string) => string;
  toastSaveError: (msg: string) => string;
  toastDeleted: (label: string) => string;
  toastDuplicated: (label: string) => string;
  toastReset: (label: string) => string;
  toastExported: (filename: string) => string;
  toastImported: (label: string) => string;
  toastImportError: (msg: string) => string;
  toastPaletteExtracted: string;
  toastContrastFixed: string;
  toastValidationFailed: (msg: string) => string;
}

export const STRINGS: Record<Locale, I18nStrings> = {
  en: {
    appTitle: 'Theme Studio',
    demoModeBadge: 'Preview Mode',
    connectedBadge: 'MCP Connected',
    presetCount: (count, max) => `${count}/${max}`,
    builtinTag: 'Built-in',
    customTag: 'Custom',
    unsavedBadge: 'Unsaved',
    themeLabelPlaceholder: 'Theme preset name...',
    reservedLabelWarning: 'Reserved built-in Antigravity name — please choose another label.',
    emptyLabelWarning: 'Theme label cannot be empty.',
    modeDark: 'Dark',
    modeLight: 'Light',
    btnNew: 'New',
    btnDuplicate: 'Duplicate',
    btnDelete: 'Delete',
    btnResetBuiltin: 'Reset Built-in',
    btnConfirmDelete: 'Confirm Delete',
    btnConfirmReset: 'Confirm Reset',
    btnCancel: 'Cancel',
    btnExport: 'Export',
    btnImport: 'Import',
    btnSave: 'Save',
    btnSaving: 'Saving...',
    howToApplyBtn: 'How to Apply',
    howToApplyTitle: 'Applying Your Theme in Antigravity',
    howToApplySteps: [
      'Click Save above to write your theme JSON and optimized wallpaper assets directly to the plugin folder.',
      'Open Settings > Appearance > Preset and click Apply once on your preset name.',
      'After applying once, every subsequent Save in Theme Studio automatically hot-reloads in real time!',
    ],
    limitReachedHint: (max) => `Maximum of ${max} presets reached. Delete one to create more.`,

    tabWallpaper: 'Wallpaper & Filters',
    tabEffects: 'Light Effects',
    tabPalette: 'Eye-Care Palette',
    tabSyntax: 'Syntax',

    previewTitle: 'Live Antigravity Preview',
    viewHome: 'Home View',
    viewChat: 'Chat View',
    strongContrast: 'Strong Contrast',
    reducedMotionActive: 'Reduced Motion',
    homeGreetingTitle: 'Good evening, Builder',
    homeGreetingSub: 'What would you like to design or ship today?',
    composerPlaceholder: 'Ask Antigravity anything...',
    composerSend: 'Send',
    chip1: 'Audit WCAG contrast',
    chip2: 'Optimize SVG bundle',
    chip3: 'Refactor theme seeds',
    chatUserMsg: 'Can you tune the chat wallpaper opacity and verify readable code syntax?',
    chatAssistantIntro:
      'Done. Assistant prose stays legible directly over your wallpaper, while fenced code blocks use frosted glass surfaces and ',
    chatAssistantLink: 'WCAG AA verified tokens',
    chatAssistantNote: 'Check `theme.seeds.codeForeground` for inline snippets.',
    statusReady: 'AA Passed',
    statusWarning: '465 KiB Cap',
    statusError: 'Check Failed',
    codeBlockCaption: 'theme-engine.ts',

    surfaceHome: 'Home',
    surfaceChat: 'Chat',
    surfaceChatColumn: 'Chat Column',
    surfaceDescriptions: {
      home: 'Top hero backdrop on the Home screen with a smooth vertical fade mask into your background color.',
      chat: 'Full-canvas background behind the Chat workspace. Keep opacity subtle (0.18–0.38) for eye comfort.',
      chatColumn: 'Foreground ambient SVG overlay framed around the centered conversation column.',
    },

    dropzoneTitle: 'Drop PNG, JPG, or WebP wallpaper here',
    dropzoneSub: 'or click to browse · auto-compressed on device before saving',
    replaceImage: 'Replace Image',
    clearImage: 'Clear',
    imageReadOnlySvgHint: 'Using vector SVG wallpaper for this surface. Upload a photo to replace or layer with effects.',
    opacityLabel: 'Opacity',
    brightnessLabel: 'Brightness',
    contrastLabel: 'Contrast',
    saturationLabel: 'Saturation',
    renderingLabel: 'Rendering',
    renderingAuto: 'Auto (Smooth)',
    renderingPixelated: 'Pixelated',
    resetFilters: 'Reset Filters',
    budgetTitle: 'Surface Asset Size Budget',
    budgetModeHybrid: 'Hybrid SVG + WebP (512 KiB max)',
    budgetModeOverlay: 'Pure SVG+CSS Effect (512 KiB max)',
    budgetModeRaster: 'Raster WebP/PNG (4 MiB max)',
    budgetModeEmpty: 'No wallpaper asset on this surface',
    budgetCalculating: 'Estimating...',
    budgetWithinLimit: 'Optimal size',
    budgetNearLimit: 'Near ceiling — auto-stepping active',
    budgetOverLimit: 'Exceeds limit',
    noImageSelected: 'No raster image uploaded',
    invalidImageError: 'Please choose a valid PNG, JPEG, or WebP image file.',

    effectSurfaceHint: 'Editing effect layer for surface:',
    intensityLabel: 'Intensity',
    intensityLow: 'Low',
    intensityMedium: 'Medium',
    intensityHigh: 'High',
    speedLabel: 'Motion Speed',
    speedSlow: 'Slow',
    speedNormal: 'Normal',
    speedFast: 'Fast',
    accentTintLabel: 'Custom Glow / Particle Tint',
    accentTintDefault: 'Use Default',
    reducedMotionToggle: 'Preview prefers-reduced-motion',
    reducedMotionHint: 'Pauses CSS animations in Live Preview to check static visual calm.',
    recommendedFor: 'Best on',

    extractPaletteTitle: 'Smart Eye-Care Palette',
    extractPaletteDesc: 'Extract dominant hues from your wallpaper and craft a balanced WCAG AA palette.',
    extractPaletteBtn: 'Extract Eye-Care Palette from Wallpaper',
    extractPaletteNoImage: 'Upload a wallpaper image first (or generate from current accent hue).',
    dominantColorsLabel: 'Extracted Hues',
    coreSeedsTitle: 'Core Seeds (Opaque)',
    glassSeedsTitle: 'Glass Surfaces & Ambient Glow',
    strongStatusTitle: 'Strong Contrast & Status Seeds',
    alphaLabel: 'Alpha',
    resetToModeDefaults: 'Reset Mode Defaults',
    wcagTitle: 'WCAG AA Contrast Audit',
    wcagPassCount: (pass, total) => `${pass}/${total} Passed`,
    wcagAllPassed: 'All AA Checks Passed',
    wcagNeedsFix: 'Needs Attention',
    autoFixContrastBtn: 'Auto-Fix Contrast',
    wcagPassBadge: 'PASS',
    wcagFailBadge: 'FAIL',
    seedLabels: {
      background: 'Background',
      foreground: 'Foreground Text',
      primary: 'Primary Accent',
      primaryForeground: 'Primary Text',
      codeForeground: 'Inline Code',
      card: 'Card Glass',
      sidebar: 'Sidebar Glass',
      border: 'Border',
      cardBorder: 'Card Border',
      homeGlow: 'Home Glow',
      link: 'Link',
      success: 'Success',
      warning: 'Warning',
      error: 'Error',
      cardStrong: 'Card (Strong)',
      sidebarStrong: 'Sidebar (Strong)',
      borderStrong: 'Border (Strong)',
      cardBorderStrong: 'Card Border (Strong)',
    },

    syntaxTitle: 'Prism Syntax Highlighting',
    syntaxSubtitle: 'Fine-tune all 18 code token colors against your theme background & glass cards.',
    syntaxPreviewTitle: 'Live Code Sample',
    syntaxResetBtn: 'Reset Syntax',
    syntaxTokenLabels: {
      comment: 'Comment',
      punctuation: 'Punctuation',
      property: 'Property',
      deleted: 'Deleted',
      inserted: 'Inserted',
      tag: 'Tag',
      constant: 'Constant',
      number: 'Number',
      string: 'String',
      attrName: 'Attr Name',
      builtin: 'Builtin',
      operator: 'Operator',
      variable: 'Variable',
      attrValue: 'Attr Value',
      keyword: 'Keyword',
      function: 'Function',
      className: 'Class Name',
      regex: 'Regex',
    },

    toastSaved: (label, summary) => `Saved "${label}"${summary ? ` · ${summary}` : ''}`,
    toastSaveError: (msg) => `Save failed: ${msg}`,
    toastDeleted: (label) => `Deleted preset "${label}"`,
    toastDuplicated: (label) => `Duplicated preset as "${label}"`,
    toastReset: (label) => `Restored built-in preset "${label}"`,
    toastExported: (filename) => `Exported ${filename}`,
    toastImported: (label) => `Imported preset "${label}"`,
    toastImportError: (msg) => `Import failed: ${msg}`,
    toastPaletteExtracted: 'Applied eye-care WCAG AA palette from wallpaper hues.',
    toastContrastFixed: 'Auto-adjusted seed & syntax colors to satisfy WCAG AA.',
    toastValidationFailed: (msg) => `Validation error: ${msg}`,
  },

  zh: {
    appTitle: 'Theme Studio 主题工坊',
    demoModeBadge: '预览模式',
    connectedBadge: 'MCP 已连接',
    presetCount: (count, max) => `${count}/${max}`,
    builtinTag: '内置',
    customTag: '自定义',
    unsavedBadge: '未保存',
    themeLabelPlaceholder: '输入主题预设名称...',
    reservedLabelWarning: '该名称为 Antigravity 内置保留名称，请换一个名称。',
    emptyLabelWarning: '主题名称不能为空。',
    modeDark: '深色',
    modeLight: '浅色',
    btnNew: '新建',
    btnDuplicate: '复制',
    btnDelete: '删除',
    btnResetBuiltin: '还原内置',
    btnConfirmDelete: '确认删除',
    btnConfirmReset: '确认还原',
    btnCancel: '取消',
    btnExport: '导出 JSON',
    btnImport: '导入 JSON',
    btnSave: '保存主题',
    btnSaving: '保存中...',
    howToApplyBtn: '如何应用',
    howToApplyTitle: '如何在 Antigravity 中应用主题',
    howToApplySteps: [
      '点击上方「保存主题」，将主题配置与优化后的壁纸资源写入插件目录。',
      '前往「设置 > 外观 > 预设 (Settings > Appearance > Preset)」，点击一次「应用 (Apply)」。',
      '首次应用后，后续在主题工坊中每次点击保存都会自动热重载生效！',
    ],
    limitReachedHint: (max) => `已达到上限（${max} 个主题），请先删除旧主题再新建。`,

    tabWallpaper: '壁纸与滤镜',
    tabEffects: '光影特效',
    tabPalette: '护眼配色',
    tabSyntax: '代码高亮',

    previewTitle: 'Antigravity 实时仿真预览',
    viewHome: '首页视图',
    viewChat: '对话视图',
    strongContrast: '强对比遮罩',
    reducedMotionActive: '减弱动态效果',
    homeGreetingTitle: '晚上好，开发者',
    homeGreetingSub: '今天想一起构思或构建什么？',
    composerPlaceholder: '向 Antigravity 提问或描述任务...',
    composerSend: '发送',
    chip1: '检查 WCAG 对比度',
    chip2: '压缩 SVG 壁纸包',
    chip3: '微调护眼色彩种子',
    chatUserMsg: '能帮我调低对话背景壁纸透明度，并确认代码块高亮在护眼模式下足够清晰吗？',
    chatAssistantIntro:
      '已优化。助手正文直接呈现在壁纸之上依然清晰易读，代码块采用半透明毛玻璃卡片与 ',
    chatAssistantLink: 'WCAG AA 认证高亮色',
    chatAssistantNote: '行内代码使用 `theme.seeds.codeForeground` 渲染。',
    statusReady: 'AA 通过',
    statusWarning: '465 KiB 上限',
    statusError: '对比度不足',
    codeBlockCaption: 'theme-engine.ts',

    surfaceHome: '首页 (Home)',
    surfaceChat: '对话背景 (Chat)',
    surfaceChatColumn: '对话列层 (Column)',
    surfaceDescriptions: {
      home: '首页顶部主视觉壁纸，底部通过 Antigravity 垂直渐变遮罩自然过渡到主题背景色。',
      chat: '对话界面全屏底图，建议保持较低透明度（0.18–0.38）以确保长时间阅读不疲劳。',
      chatColumn: '叠加在居中对话列上的轻量 SVG 氛围动效层（如萤火微光或柔光微尘）。',
    },

    dropzoneTitle: '拖拽 PNG / JPG / WebP 壁纸到此处',
    dropzoneSub: '或点击选择图片 · 本地自动压缩优化，零 Token 消耗',
    replaceImage: '更换图片',
    clearImage: '清除',
    imageReadOnlySvgHint: '当前表面正在使用矢量 SVG 壁纸。可上传图片替换，或叠加光影特效。',
    opacityLabel: '透明度',
    brightnessLabel: '亮度',
    contrastLabel: '对比度',
    saturationLabel: '饱和度',
    renderingLabel: '渲染模式',
    renderingAuto: '自动平滑',
    renderingPixelated: '像素清晰 (Pixelated)',
    resetFilters: '重置滤镜',
    budgetTitle: '单表面资源体积预算',
    budgetModeHybrid: '混合 SVG + WebP（上限 512 KiB）',
    budgetModeOverlay: '纯 SVG+CSS 光效（上限 512 KiB）',
    budgetModeRaster: '位图 WebP/PNG（上限 4 MiB）',
    budgetModeEmpty: '当前表面暂无壁纸资源',
    budgetCalculating: '正在估算体积...',
    budgetWithinLimit: '体积健康',
    budgetNearLimit: '接近上限 · 自动阶梯压缩已启用',
    budgetOverLimit: '超出体积限制',
    noImageSelected: '尚未上传位图壁纸',
    invalidImageError: '请选择有效的 PNG、JPEG 或 WebP 图片文件。',

    effectSurfaceHint: '当前正在配置光效的表面：',
    intensityLabel: '光效密度',
    intensityLow: '柔和',
    intensityMedium: '适中',
    intensityHigh: '丰富',
    speedLabel: '流动速度',
    speedSlow: '舒缓',
    speedNormal: '自然',
    speedFast: '轻快',
    accentTintLabel: '自定义光点/氛围色调',
    accentTintDefault: '恢复默认',
    reducedMotionToggle: '预览减弱动态 (prefers-reduced-motion)',
    reducedMotionHint: '暂停预览中的 CSS 动画，检查静态视觉舒适度。',
    recommendedFor: '推荐模式',

    extractPaletteTitle: '智能护眼取色',
    extractPaletteDesc: '从壁纸中提取主色调，一键生成柔和、低疲劳的 WCAG AA 护眼配色方案。',
    extractPaletteBtn: '从壁纸一键提取护眼配色',
    extractPaletteNoImage: '请先上传一张壁纸图片（或基于当前主色直接生成）。',
    dominantColorsLabel: '提取主色',
    coreSeedsTitle: '核心色彩种子（不透明）',
    glassSeedsTitle: '毛玻璃表面与氛围光晕',
    strongStatusTitle: '强对比模式与状态色',
    alphaLabel: '不透明度',
    resetToModeDefaults: '恢复默认配色',
    wcagTitle: 'WCAG AA 对比度实时审计',
    wcagPassCount: (pass, total) => `${pass}/${total} 项通过`,
    wcagAllPassed: '全部通过 AA 标准',
    wcagNeedsFix: '存在低对比项',
    autoFixContrastBtn: '一键修复对比度',
    wcagPassBadge: '通过',
    wcagFailBadge: '未通过',
    seedLabels: {
      background: '背景色',
      foreground: '正文前景色',
      primary: '主题主色',
      primaryForeground: '主色按钮文字',
      codeForeground: '行内代码色',
      card: '卡片毛玻璃',
      sidebar: '侧边栏毛玻璃',
      border: '分割线边框',
      cardBorder: '卡片边框',
      homeGlow: '首页氛围光晕',
      link: '超链接',
      success: '成功状态',
      warning: '警告状态',
      error: '错误状态',
      cardStrong: '强对比卡片',
      sidebarStrong: '强对比侧边栏',
      borderStrong: '强对比边框',
      cardBorderStrong: '强对比卡片框',
    },

    syntaxTitle: 'Prism 代码语法高亮',
    syntaxSubtitle: '自由微调全部 18 个代码语法 Token 颜色，实时核对阅读清晰度。',
    syntaxPreviewTitle: '实时代码预览',
    syntaxResetBtn: '重置语法色',
    syntaxTokenLabels: {
      comment: '注释 (Comment)',
      punctuation: '标点 (Punctuation)',
      property: '属性 (Property)',
      deleted: '删除行 (Deleted)',
      inserted: '新增行 (Inserted)',
      tag: '标签 (Tag)',
      constant: '常量 (Constant)',
      number: '数字 (Number)',
      string: '字符串 (String)',
      attrName: '属性名 (Attr Name)',
      builtin: '内置类型 (Builtin)',
      operator: '运算符 (Operator)',
      variable: '变量 (Variable)',
      attrValue: '属性值 (Attr Value)',
      keyword: '关键字 (Keyword)',
      function: '函数名 (Function)',
      className: '类名 (Class Name)',
      regex: '正则 (Regex)',
    },

    toastSaved: (label, summary) => `已保存「${label}」${summary ? ` · ${summary}` : ''}`,
    toastSaveError: (msg) => `保存失败：${msg}`,
    toastDeleted: (label) => `已删除预设「${label}」`,
    toastDuplicated: (label) => `已复制为新预设「${label}」`,
    toastReset: (label) => `已还原内置预设「${label}」`,
    toastExported: (filename) => `已导出 ${filename}`,
    toastImported: (label) => `已导入预设「${label}」`,
    toastImportError: (msg) => `导入失败：${msg}`,
    toastPaletteExtracted: '已根据壁纸主色生成 WCAG AA 护眼配色。',
    toastContrastFixed: '已自动调整配色以满足 WCAG AA 对比度标准。',
    toastValidationFailed: (msg) => `配置校验未通过：${msg}`,
  },
};
