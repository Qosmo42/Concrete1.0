export type Locale = 'en' | 'tr' | 'es' | 'de' | 'fr' | 'pt' | 'ja' | 'zh';

export interface UiStrings {
  subtitle: string;
  staticScan: string;
  liveScan: string;
  demoMode: string;
  exportSvg: string;
  contextWindow: string;
  tokensPerTurn: string;
  activeServers: string;
  disabledServers: string;
  totalTools: string;
  auditFindings: string;
  switchboardTitle: string;
  searchPlaceholder: string;
  saveProfile: string;
  applyProfile: string;
  topToolsTitle: string;
  findingsTitle: string;
  noFindings: string;
  noServers: string;
  openConfig: string;
  estimatedNote: string;
  demoNote: string;
  colServer: string;
  colClient: string;
  colTools: string;
  colTokens: string;
  colContext: string;
  colState: string;
  noToolsLoaded: string;
  expandTools: string;
}

const EN: UiStrings = {
  subtitle: 'Local MCP token profiler and switchboard',
  staticScan: 'Static audit',
  liveScan: 'Live X-Ray',
  demoMode: 'Demo',
  exportSvg: 'Export SVG',
  contextWindow: 'Context window',
  tokensPerTurn: 'tokens / turn',
  activeServers: 'active',
  disabledServers: 'paused',
  totalTools: 'tools',
  auditFindings: 'findings',
  switchboardTitle: 'Servers',
  searchPlaceholder: 'Filter servers or tools',
  saveProfile: 'Save profile',
  applyProfile: 'Profiles',
  topToolsTitle: 'Heaviest tools',
  findingsTitle: 'Audit findings',
  noFindings: 'No secret leaks, duplicate tools, or heavy schemas found.',
  noServers: 'No MCP configs found in default paths. Load Demo or set mcpxray.extraConfigPaths.',
  openConfig: 'Open file',
  estimatedNote: 'Static mode reads configs and cached schemas without starting servers. Run Live X-Ray for exact tools/list counts.',
  demoNote: 'Sample workspace loaded. Toggle servers to preview token savings without writing to disk.',
  colServer: 'Server',
  colClient: 'Client',
  colTools: 'Tools',
  colTokens: 'Tokens',
  colContext: 'Share',
  colState: 'Active',
  noToolsLoaded: 'No tool schemas loaded yet. Run Live X-Ray to inspect this server.',
  expandTools: 'Inspect tools',
};

const TRANSLATIONS: Record<Locale, UiStrings> = {
  en: EN,
  tr: {
    subtitle: 'Yerel MCP token analizörü ve kontrol paneli',
    staticScan: 'Statik tarama',
    liveScan: 'Canlı X-Ray',
    demoMode: 'Demo',
    exportSvg: 'SVG indir',
    contextWindow: 'Context penceresi',
    tokensPerTurn: 'token / tur',
    activeServers: 'aktif',
    disabledServers: 'kapalı',
    totalTools: 'tool',
    auditFindings: 'bulgu',
    switchboardTitle: 'Server listesi',
    searchPlaceholder: 'Server veya tool ara',
    saveProfile: 'Profil kaydet',
    applyProfile: 'Profiller',
    topToolsTitle: 'En ağır tool şemaları',
    findingsTitle: 'Denetim bulguları',
    noFindings: 'Açık anahtar, çakışan tool veya aşırı şema bulunmadı.',
    noServers: 'Varsayılan yollarda MCP ayarı bulunamadı. Demo açabilir veya mcpxray.extraConfigPaths ekleyebilirsin.',
    openConfig: 'Dosyayı aç',
    estimatedNote: 'Statik mod server başlatmadan ayarları ve yerel önbelleği okur. Kesin ölçüm için Canlı X-Ray çalıştır.',
    demoNote: 'Örnek veri yüklü. Anahtarları kapatıp açarak token tasarrufunu diske yazmadan görebilirsin.',
    colServer: 'Server',
    colClient: 'İstemci',
    colTools: 'Tool',
    colTokens: 'Token',
    colContext: 'Pay',
    colState: 'Durum',
    noToolsLoaded: 'Henüz tool şeması yüklenmedi. İncelemek için Canlı X-Ray çalıştır.',
    expandTools: 'Tool listesini aç',
  },
  es: {
    ...EN,
    subtitle: 'Perfilador local de tokens MCP',
    staticScan: 'Auditoría estática',
    liveScan: 'X-Ray en vivo',
    exportSvg: 'Exportar SVG',
    switchboardTitle: 'Servidores',
    searchPlaceholder: 'Filtrar servidores o herramientas',
    topToolsTitle: 'Herramientas más pesadas',
    findingsTitle: 'Hallazgos',
    noFindings: 'Sin secretos expuestos ni herramientas duplicadas.',
  },
  de: {
    ...EN,
    subtitle: 'Lokaler MCP-Token-Profiler',
    staticScan: 'Statischer Scan',
    liveScan: 'Live X-Ray',
    exportSvg: 'SVG exportieren',
    switchboardTitle: 'Server',
    searchPlaceholder: 'Server oder Tools filtern',
    topToolsTitle: 'Größte Tools',
    findingsTitle: 'Prüfergebnisse',
    noFindings: 'Keine offenen Schlüssel oder doppelten Tools gefunden.',
  },
  fr: {
    ...EN,
    subtitle: 'Profileur local de tokens MCP',
    staticScan: 'Audit statique',
    liveScan: 'X-Ray en direct',
    exportSvg: 'Exporter SVG',
    switchboardTitle: 'Serveurs',
    searchPlaceholder: 'Filtrer serveurs ou outils',
    topToolsTitle: 'Outils les plus lourds',
    findingsTitle: 'Résultats',
    noFindings: 'Aucun secret exposé ni outil en double.',
  },
  pt: {
    ...EN,
    subtitle: 'Profiler local de tokens MCP',
    staticScan: 'Auditoria estática',
    liveScan: 'X-Ray ao vivo',
    exportSvg: 'Exportar SVG',
    switchboardTitle: 'Servidores',
    searchPlaceholder: 'Filtrar servidores ou ferramentas',
    topToolsTitle: 'Ferramentas mais pesadas',
    findingsTitle: 'Achados',
    noFindings: 'Nenhum segredo exposto ou ferramenta duplicada.',
  },
  ja: {
    ...EN,
    subtitle: 'ローカル MCP トークンプロファイラー',
    staticScan: '静的スキャン',
    liveScan: 'ライブ X-Ray',
    exportSvg: 'SVG 出力',
    switchboardTitle: 'サーバー',
    searchPlaceholder: 'サーバー・ツールを検索',
    topToolsTitle: '重いツール定義',
    findingsTitle: '監査結果',
    noFindings: '問題は見つかりませんでした。',
  },
  zh: {
    ...EN,
    subtitle: '本地 MCP Token 分析与开关面板',
    staticScan: '静态扫描',
    liveScan: '实时 X-Ray',
    exportSvg: '导出 SVG',
    switchboardTitle: '服务器列表',
    searchPlaceholder: '筛选服务器或工具',
    topToolsTitle: '高开销工具',
    findingsTitle: '审计结果',
    noFindings: '未发现泄露密钥或重复工具。',
  },
};

export function getStrings(locale: string): UiStrings {
  const key = (locale || 'en').toLowerCase().slice(0, 2) as Locale;
  return TRANSLATIONS[key] ?? EN;
}
