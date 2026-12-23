import { create } from 'zustand'
import { parseFrontmatter, stringifyFrontmatter } from '../lib/frontmatter'
import { countWords, slugify } from '../lib/links'
import { buildSunkenInkVault } from '../lib/seedVault'
import { pushRecentVault, vaultIO } from '../lib/storage'
import { applyTheme, type ThemePreset } from '../lib/theme'
import type {
  ActiveView,
  CalendarDef,
  CanvasData,
  DailyStats,
  EditorMode,
  LoreCard,
  LoreCategory,
  LoreFrontmatter,
  ManuscriptOrder,
  MapData,
  NarrativeStrand,
  PlotBoard,
  ProjectMeta,
  RelationshipEdge,
  RelationshipsData,
  SceneDoc,
  SceneFrontmatter,
  SceneStatus,
  SnapshotMeta,
  TimelineData,
  WorkspaceTab,
} from '../lib/types'

const DEMO_VAULT_ID = 'sunken-ink-demo'

export type SaveStatus = 'saved' | 'saving' | 'dirty' | 'error'

interface VaultState {
  vaultPath: string | null
  isLoading: boolean
  error: string | null
  runtimeMode: 'tauri' | 'browser'

  project: ProjectMeta | null
  strands: NarrativeStrand[]
  order: ManuscriptOrder
  scenes: SceneDoc[]
  loreCards: LoreCard[]
  relationships: RelationshipsData
  board: PlotBoard
  calendars: CalendarDef[]
  timeline: TimelineData
  maps: MapData[]
  canvases: CanvasData[]
  stats: DailyStats
  snapshots: SnapshotMeta[]

  // Workspace UI state
  activeView: ActiveView
  tabs: WorkspaceTab[]
  activeTabPath: string | null
  splitTabPath: string | null
  rightDrawerOpen: boolean
  rightDrawerTab: 'scene' | 'lore' | 'mentions' | 'snapshots'
  leftSidebarOpen: boolean
  activeLorePath: string | null
  editorMode: EditorMode
  focusMode: boolean
  typewriterMode: boolean
  spotlightMode: boolean
  theme: ThemePreset
  reducedGlass: boolean
  commandPaletteOpen: boolean
  quickSwitcherOpen: boolean
  saveStatus: SaveStatus
  lastSavedAt: string | null
  sessionWordsBaseline: number

  // Actions
  initApp: () => Promise<void>
  openVault: (path: string, seedIfEmpty?: boolean) => Promise<void>
  createDemoVault: () => Promise<void>
  setActiveView: (view: ActiveView) => void
  openFileInTab: (kind: 'scene' | 'lore', path: string, title: string, inSplit?: boolean) => void
  closeTab: (path: string) => void
  setSplitTab: (path: string | null) => void
  setActiveLore: (path: string | null, openDrawer?: boolean) => void
  setRightDrawerTab: (tab: 'scene' | 'lore' | 'mentions' | 'snapshots') => void
  toggleRightDrawer: () => void
  toggleLeftSidebar: () => void
  setEditorMode: (mode: EditorMode) => void
  toggleFocusMode: () => void
  toggleTypewriterMode: () => void
  toggleSpotlightMode: () => void
  setTheme: (theme: ThemePreset) => void
  toggleReducedGlass: () => void
  setCommandPaletteOpen: (open: boolean) => void
  setQuickSwitcherOpen: (open: boolean) => void

  // Data CRUD
  updateProjectMeta: (patch: Partial<ProjectMeta>) => Promise<void>
  saveStrands: (strands: NarrativeStrand[]) => Promise<void>
  saveOrder: (order: ManuscriptOrder) => Promise<void>
  updateSceneBody: (path: string, body: string) => void
  flushSceneSave: (path: string) => Promise<void>
  updateSceneFrontmatter: (path: string, patch: Partial<SceneFrontmatter>) => Promise<void>
  createScene: (volumeId: string, chapterId: string, title: string) => Promise<SceneDoc | null>
  createVolume: (title: string) => Promise<void>
  createChapter: (volumeId: string, title: string) => Promise<void>
  deleteScene: (path: string) => Promise<void>
  createLoreCard: (category: LoreCategory, name: string, initialBody?: string) => Promise<LoreCard>
  updateLoreCard: (path: string, frontmatter: LoreFrontmatter, body: string) => Promise<void>
  deleteLoreCard: (path: string) => Promise<void>
  saveRelationships: (edges: RelationshipEdge[]) => Promise<void>
  saveBoard: (board: PlotBoard) => Promise<void>
  saveCalendars: (calendars: CalendarDef[]) => Promise<void>
  saveTimeline: (timeline: TimelineData) => Promise<void>
  saveMap: (map: MapData) => Promise<void>
  saveCanvas: (canvas: CanvasData) => Promise<void>
  createSnapshot: (scenePath: string, label?: string) => Promise<SnapshotMeta | null>
  readSnapshotContent: (snapPath: string) => Promise<string>
  restoreSnapshot: (scenePath: string, snapPath: string) => Promise<void>
}

const saveTimers = new Map<string, ReturnType<typeof setTimeout>>()

function inferCategory(relPath: string): LoreCategory {
  const seg = relPath.split('/')[1] || 'characters'
  const valid: LoreCategory[] = [
    'characters',
    'locations',
    'factions',
    'systems',
    'items',
    'species',
    'religions',
    'cultures',
    'languages',
    'events',
  ]
  return valid.includes(seg as LoreCategory) ? (seg as LoreCategory) : 'characters'
}

function emptyOrder(): ManuscriptOrder {
  return { volumes: [] }
}

export const useVaultStore = create<VaultState>((set, get) => ({
  vaultPath: null,
  isLoading: false,
  error: null,
  runtimeMode: vaultIO.isTauri() ? 'tauri' : 'browser',

  project: null,
  strands: [],
  order: emptyOrder(),
  scenes: [],
  loreCards: [],
  relationships: { edges: [], updatedAt: '' },
  board: { template: 'xianxia-arc', nodes: [], updatedAt: '' },
  calendars: [],
  timeline: { tracks: [], events: [], updatedAt: '' },
  maps: [],
  canvases: [],
  stats: { dailyWords: {}, updatedAt: '' },
  snapshots: [],

  activeView: 'editor',
  tabs: [],
  activeTabPath: null,
  splitTabPath: null,
  rightDrawerOpen: true,
  rightDrawerTab: 'scene',
  leftSidebarOpen: true,
  activeLorePath: null,
  editorMode: 'live',
  focusMode: false,
  typewriterMode: false,
  spotlightMode: false,
  theme: 'dark',
  reducedGlass: false,
  commandPaletteOpen: false,
  quickSwitcherOpen: false,
  saveStatus: 'saved',
  lastSavedAt: null,
  sessionWordsBaseline: 0,

  initApp: async () => {
    const savedTheme = (localStorage.getItem('cinnabar_theme') as ThemePreset) || 'dark'
    const savedGlass = localStorage.getItem('cinnabar_reduced_glass') === '1'
    applyTheme(savedTheme, savedGlass)
    set({ theme: savedTheme, reducedGlass: savedGlass })

    const lastVault = localStorage.getItem('cinnabar_last_vault')
    if (lastVault && vaultIO.isTauri()) {
      try {
        await get().openVault(lastVault, false)
        return
      } catch {
        // fall through to demo vault
      }
    }
    await get().createDemoVault()
  },

  createDemoVault: async () => {
    const files = await vaultIO.listFiles(DEMO_VAULT_ID).catch(() => [])
    const hasProject = files.some((f) => f.path === 'project.json')
    if (!hasProject) {
      const seed = buildSunkenInkVault()
      for (const [rel, content] of Object.entries(seed)) {
        await vaultIO.writeFile(DEMO_VAULT_ID, rel, content)
      }
    }
    await get().openVault(DEMO_VAULT_ID, false)
  },

  openVault: async (path: string, seedIfEmpty = false) => {
    set({ isLoading: true, error: null })
    try {
      const normalizedRoot = await vaultIO.setActiveVault(path)
      let files = await vaultIO.listFiles(normalizedRoot)
      const hasProject = files.some((f) => f.path === 'project.json')

      if (!hasProject && seedIfEmpty) {
        const seed = buildSunkenInkVault()
        for (const [rel, content] of Object.entries(seed)) {
          await vaultIO.writeFile(normalizedRoot, rel, content)
        }
        files = await vaultIO.listFiles(normalizedRoot)
      }

      const readJson = async <T,>(rel: string, fallback: T): Promise<T> => {
        if (!files.some((f) => f.path === rel)) return fallback
        try {
          return JSON.parse(await vaultIO.readFile(normalizedRoot, rel)) as T
        } catch {
          return fallback
        }
      }

      const rawProject = await readJson<ProjectMeta>(
        'project.json',
        {
          title: path.split(/[/\\]/).pop() || 'Untitled Novel',
          author: 'Author',
          genre: 'Fantasy',
          targetWordCount: 80000,
          status: 'drafting',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      )
      // Bug 1A migration guard: never let a template label overwrite a real novel title
      const TEMPLATE_LABELS = ['Web Serial / Light Novel', 'Blank Novel', 'Short Story Collection', 'Audiobook / Script']
      const project: ProjectMeta = TEMPLATE_LABELS.includes(rawProject.title)
        ? { ...rawProject, title: path.includes('demo') ? 'Sunken Ink' : (path.split(/[/\\]/).pop() || 'Untitled Novel') }
        : rawProject

      const strands = await readJson<NarrativeStrand[]>('plot/strands.json', [
        { id: 'main-plot', name: 'Main Plot', color: '#dc4c2e', description: 'Primary narrative arc' },
      ])
      const order = await readJson<ManuscriptOrder>('manuscript/_order.json', emptyOrder())
      const relationships = await readJson<RelationshipsData>('plot/relationships.json', {
        edges: [],
        updatedAt: '',
      })
      const board = await readJson<PlotBoard>('plot/board.json', {
        template: 'xianxia-arc',
        nodes: [],
        updatedAt: '',
      })
      const calendars = await readJson<CalendarDef[]>('plot/calendars.json', [])
      const timeline = await readJson<TimelineData>('plot/timelines.json', {
        tracks: [],
        events: [],
        updatedAt: '',
      })
      const stats = await readJson<DailyStats>('.cinnabar/stats.json', {
        dailyWords: {},
        updatedAt: '',
      })

      // Load scenes
      const sceneFiles = files.filter((f) => !f.is_dir && f.path.startsWith('manuscript/') && f.path.endsWith('.md'))
      const scenes: SceneDoc[] = []
      for (const sf of sceneFiles) {
        const raw = await vaultIO.readFile(normalizedRoot, sf.path)
        const { frontmatter, body } = parseFrontmatter(raw)
        scenes.push({
          path: sf.path,
          frontmatter: {
            id: String(frontmatter.id || sf.name.replace(/\.md$/, '')),
            type: 'scene',
            title: String(frontmatter.title || sf.name.replace(/\.md$/, '')),
            status: (frontmatter.status as SceneStatus) || 'draft',
            ...frontmatter,
          } as SceneFrontmatter,
          body,
          raw,
          wordCount: countWords(body),
        })
      }
      scenes.sort((a, b) => (a.frontmatter.order ?? 999) - (b.frontmatter.order ?? 999) || a.path.localeCompare(b.path))

      // Load lore cards
      const loreFiles = files.filter((f) => !f.is_dir && f.path.startsWith('bible/') && f.path.endsWith('.md'))
      const loreCards: LoreCard[] = []
      for (const lf of loreFiles) {
        const raw = await vaultIO.readFile(normalizedRoot, lf.path)
        const { frontmatter, body } = parseFrontmatter(raw)
        const cat = inferCategory(lf.path)
        loreCards.push({
          path: lf.path,
          category: cat,
          frontmatter: {
            id: String(frontmatter.id || lf.name.replace(/\.md$/, '')),
            type: String(frontmatter.type || cat),
            name: String(frontmatter.name || frontmatter.title || lf.name.replace(/\.md$/, '')),
            ...frontmatter,
          } as LoreFrontmatter,
          body,
          raw,
        })
      }
      loreCards.sort((a, b) => a.category.localeCompare(b.category) || a.frontmatter.name.localeCompare(b.frontmatter.name))

      // Load maps
      const mapFiles = files.filter((f) => !f.is_dir && f.path.startsWith('maps/') && f.path.endsWith('.map.json'))
      const maps: MapData[] = []
      for (const mf of mapFiles) {
        try {
          maps.push(JSON.parse(await vaultIO.readFile(normalizedRoot, mf.path)) as MapData)
        } catch {
          // ignore malformed
        }
      }

      // Load canvases
      const canvasFiles = files.filter((f) => !f.is_dir && f.path.startsWith('canvases/') && f.path.endsWith('.canvas.json'))
      const canvases: CanvasData[] = []
      for (const cf of canvasFiles) {
        try {
          canvases.push(JSON.parse(await vaultIO.readFile(normalizedRoot, cf.path)) as CanvasData)
        } catch {
          // ignore malformed
        }
      }

      // Load snapshots metadata
      const snapFiles = files.filter((f) => !f.is_dir && f.path.startsWith('snapshots/') && f.path.endsWith('.md'))
      const snapshots: SnapshotMeta[] = snapFiles
        .map((sf) => {
          const parts = sf.name.replace(/\.md$/, '').split('__')
          return {
            path: sf.path,
            targetPath: parts[1] ? parts[1].replace(/_/g, '/') : '',
            createdAt: parts[0] || '',
            label: parts[2] ? parts[2].replace(/-/g, ' ') : 'Snapshot',
            wordCount: 0,
          }
        })
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))

      // Ensure order has at least discovered scenes if empty
      let resolvedOrder = order
      if (resolvedOrder.volumes.length === 0 && scenes.length > 0) {
        resolvedOrder = {
          volumes: [
            {
              id: 'vol-01',
              title: 'Volume I',
              chapters: [
                {
                  id: 'ch-01',
                  title: 'Chapter 1',
                  scenes: scenes.map((s) => s.path),
                },
              ],
            },
          ],
        }
      }

      const totalWords = scenes.reduce((sum, s) => sum + s.wordCount, 0)
      const firstScene = scenes[0]
      const initialTabs: WorkspaceTab[] = firstScene
        ? [{ id: firstScene.path, kind: 'scene', path: firstScene.path, title: firstScene.frontmatter.title }]
        : []

      pushRecentVault(normalizedRoot)
      localStorage.setItem('cinnabar_last_vault', normalizedRoot)

      set({
        vaultPath: normalizedRoot,
        isLoading: false,
        project,
        strands,
        order: resolvedOrder,
        scenes,
        loreCards,
        relationships,
        board,
        calendars,
        timeline,
        maps,
        canvases,
        stats,
        snapshots,
        tabs: initialTabs,
        activeTabPath: firstScene?.path ?? null,
        activeLorePath: loreCards[0]?.path ?? null,
        sessionWordsBaseline: totalWords,
        saveStatus: 'saved',
      })
    } catch (err) {
      set({ isLoading: false, error: err instanceof Error ? err.message : String(err) })
    }
  },

  setActiveView: (view) => set({ activeView: view }),

  openFileInTab: (kind, path, title, inSplit = false) => {
    const state = get()
    if (inSplit) {
      set({ splitTabPath: path, activeView: 'editor' })
      return
    }
    const exists = state.tabs.some((t) => t.path === path)
    set({
      tabs: exists ? state.tabs : [...state.tabs, { id: path, kind, path, title }],
      activeTabPath: path,
      activeView: 'editor',
      ...(kind === 'lore' ? { activeLorePath: path, rightDrawerTab: 'lore' } : { rightDrawerTab: 'scene' }),
    })
  },

  closeTab: (path) => {
    const { tabs, activeTabPath, splitTabPath } = get()
    const next = tabs.filter((t) => t.path !== path)
    let nextActive = activeTabPath
    if (activeTabPath === path) {
      nextActive = next[next.length - 1]?.path ?? null
    }
    set({
      tabs: next,
      activeTabPath: nextActive,
      splitTabPath: splitTabPath === path ? null : splitTabPath,
    })
  },

  setSplitTab: (path) => set({ splitTabPath: path }),

  setActiveLore: (path, openDrawer = true) =>
    set({
      activeLorePath: path,
      ...(openDrawer ? { rightDrawerOpen: true, rightDrawerTab: 'lore' as const } : {}),
    }),

  setRightDrawerTab: (tab) => set({ rightDrawerTab: tab, rightDrawerOpen: true }),
  toggleRightDrawer: () => set((s) => ({ rightDrawerOpen: !s.rightDrawerOpen })),
  toggleLeftSidebar: () => set((s) => ({ leftSidebarOpen: !s.leftSidebarOpen })),
  setEditorMode: (mode) => set({ editorMode: mode }),
  toggleFocusMode: () => set((s) => ({ focusMode: !s.focusMode })),
  toggleTypewriterMode: () => set((s) => ({ typewriterMode: !s.typewriterMode })),
  toggleSpotlightMode: () => set((s) => ({ spotlightMode: !s.spotlightMode })),

  setTheme: (theme) => {
    applyTheme(theme, get().reducedGlass)
    localStorage.setItem('cinnabar_theme', theme)
    set({ theme })
  },

  toggleReducedGlass: () => {
    const next = !get().reducedGlass
    applyTheme(get().theme, next)
    localStorage.setItem('cinnabar_reduced_glass', next ? '1' : '0')
    set({ reducedGlass: next })
  },

  setCommandPaletteOpen: (open) => set({ commandPaletteOpen: open }),
  setQuickSwitcherOpen: (open) => set({ quickSwitcherOpen: open }),

  updateProjectMeta: async (patch) => {
    const { vaultPath, project } = get()
    if (!vaultPath || !project) return
    const next = { ...project, ...patch, updatedAt: new Date().toISOString() }
    set({ project: next, saveStatus: 'saving' })
    await vaultIO.writeFile(vaultPath, 'project.json', JSON.stringify(next, null, 2))
    set({ saveStatus: 'saved', lastSavedAt: new Date().toLocaleTimeString() })
  },

  saveStrands: async (strands) => {
    const { vaultPath } = get()
    if (!vaultPath) return
    set({ strands })
    await vaultIO.writeFile(vaultPath, 'plot/strands.json', JSON.stringify(strands, null, 2))
  },

  saveOrder: async (order) => {
    const { vaultPath } = get()
    if (!vaultPath) return
    set({ order })
    await vaultIO.writeFile(vaultPath, 'manuscript/_order.json', JSON.stringify(order, null, 2))
  },

  updateSceneBody: (path, body) => {
    const prevScenes = get().scenes
    const target = prevScenes.find((s) => s.path === path)
    if (!target) return

    const oldWords = target.wordCount
    const newWords = countWords(body)
    const delta = Math.max(0, newWords - oldWords)
    const nextFm: SceneFrontmatter = {
      ...target.frontmatter,
      updated_at: new Date().toISOString(),
    }
    const raw = stringifyFrontmatter(nextFm as unknown as Record<string, unknown>, body)
    const nextScenes = prevScenes.map((s) =>
      s.path === path ? { ...s, body, raw, frontmatter: nextFm, wordCount: newWords } : s,
    )

    // Track daily words
    const today = new Date().toISOString().slice(0, 10)
    const nextStats: DailyStats =
      delta > 0
        ? {
            dailyWords: {
              ...get().stats.dailyWords,
              [today]: (get().stats.dailyWords[today] || 0) + delta,
            },
            updatedAt: new Date().toISOString(),
          }
        : get().stats

    set({ scenes: nextScenes, stats: nextStats, saveStatus: 'dirty' })

    const existingTimer = saveTimers.get(path)
    if (existingTimer) clearTimeout(existingTimer)
    const timer = setTimeout(() => {
      void get().flushSceneSave(path)
    }, 650)
    saveTimers.set(path, timer)
  },

  flushSceneSave: async (path) => {
    const existingTimer = saveTimers.get(path)
    if (existingTimer) {
      clearTimeout(existingTimer)
      saveTimers.delete(path)
    }
    const { vaultPath, scenes, stats } = get()
    const target = scenes.find((s) => s.path === path)
    if (!vaultPath || !target) return
    set({ saveStatus: 'saving' })
    try {
      await vaultIO.writeFile(vaultPath, target.path, target.raw)
      await vaultIO.writeFile(vaultPath, '.cinnabar/stats.json', JSON.stringify(stats, null, 2))
      set({ saveStatus: 'saved', lastSavedAt: new Date().toLocaleTimeString() })
    } catch (err) {
      set({ saveStatus: 'error', error: err instanceof Error ? err.message : String(err) })
    }
  },

  updateSceneFrontmatter: async (path, patch) => {
    const { vaultPath, scenes, tabs } = get()
    const target = scenes.find((s) => s.path === path)
    if (!vaultPath || !target) return
    const nextFm: SceneFrontmatter = {
      ...target.frontmatter,
      ...patch,
      updated_at: new Date().toISOString(),
    }
    const raw = stringifyFrontmatter(nextFm as unknown as Record<string, unknown>, target.body)
    const nextScenes = scenes.map((s) => (s.path === path ? { ...s, frontmatter: nextFm, raw } : s))
    const nextTabs = patch.title
      ? tabs.map((t) => (t.path === path ? { ...t, title: patch.title! } : t))
      : tabs
    set({ scenes: nextScenes, tabs: nextTabs, saveStatus: 'saving' })
    await vaultIO.writeFile(vaultPath, path, raw)
    set({ saveStatus: 'saved', lastSavedAt: new Date().toLocaleTimeString() })
  },

  createVolume: async (title) => {
    const { order, saveOrder } = get()
    const id = `vol-${String(order.volumes.length + 1).padStart(2, '0')}-${slugify(title)}`
    await saveOrder({
      volumes: [...order.volumes, { id, title, chapters: [] }],
    })
  },

  createChapter: async (volumeId, title) => {
    const { order, saveOrder } = get()
    const next: ManuscriptOrder = {
      volumes: order.volumes.map((v) => {
        if (v.id !== volumeId) return v
        const id = `ch-${String(v.chapters.length + 1).padStart(2, '0')}-${slugify(title)}`
        return { ...v, chapters: [...v.chapters, { id, title, scenes: [] }] }
      }),
    }
    await saveOrder(next)
  },

  createScene: async (volumeId, chapterId, title) => {
    const { vaultPath, order, scenes, saveOrder, openFileInTab } = get()
    if (!vaultPath) return null
    const slug = slugify(title)
    const relPath = `manuscript/${volumeId}/${chapterId}/sc-${Date.now().toString().slice(-4)}-${slug}.md`
    const fm: SceneFrontmatter = {
      id: slug,
      type: 'scene',
      title,
      volume: volumeId,
      chapter: chapterId,
      status: 'outline',
      strands: [],
      tags: [],
      order: scenes.length + 1,
      updated_at: new Date().toISOString(),
    }
    const body = ''
    const raw = stringifyFrontmatter(fm as unknown as Record<string, unknown>, body)
    await vaultIO.writeFile(vaultPath, relPath, raw)

    const doc: SceneDoc = { path: relPath, frontmatter: fm, body, raw, wordCount: 0 }
    set({ scenes: [...scenes, doc] })

    const nextOrder: ManuscriptOrder = {
      volumes: order.volumes.map((v) =>
        v.id !== volumeId
          ? v
          : {
              ...v,
              chapters: v.chapters.map((c) =>
                c.id !== chapterId ? c : { ...c, scenes: [...c.scenes, relPath] },
              ),
            },
      ),
    }
    await saveOrder(nextOrder)
    openFileInTab('scene', relPath, title)
    return doc
  },

  deleteScene: async (path) => {
    const { vaultPath, scenes, order, saveOrder, closeTab } = get()
    if (!vaultPath) return
    await vaultIO.deletePath(vaultPath, path)
    set({ scenes: scenes.filter((s) => s.path !== path) })
    await saveOrder({
      volumes: order.volumes.map((v) => ({
        ...v,
        chapters: v.chapters.map((c) => ({
          ...c,
          scenes: c.scenes.filter((p) => p !== path),
        })),
      })),
    })
    closeTab(path)
  },

  createLoreCard: async (category, name, initialBody = '') => {
    const { vaultPath, loreCards } = get()
    const slug = slugify(name)
    const relPath = `bible/${category}/${slug}.md`
    const fm: LoreFrontmatter = {
      id: slug,
      type: category.replace(/s$/, ''),
      name,
      aliases: [],
      role: '',
      status: 'Active',
      tags: [],
      infobox: {},
      panels: [],
      secrets: [],
      updated_at: new Date().toISOString(),
    }
    const raw = stringifyFrontmatter(fm as unknown as Record<string, unknown>, initialBody)
    if (vaultPath) {
      await vaultIO.writeFile(vaultPath, relPath, raw)
    }
    const card: LoreCard = { path: relPath, category, frontmatter: fm, body: initialBody, raw }
    const filtered = loreCards.filter((c) => c.path !== relPath)
    set({
      loreCards: [...filtered, card].sort(
        (a, b) => a.category.localeCompare(b.category) || a.frontmatter.name.localeCompare(b.frontmatter.name),
      ),
      activeLorePath: relPath,
    })
    return card
  },

  updateLoreCard: async (path, frontmatter, body) => {
    const { vaultPath, loreCards, tabs } = get()
    if (!vaultPath) return
    const nextFm = { ...frontmatter, updated_at: new Date().toISOString() }
    const raw = stringifyFrontmatter(nextFm as unknown as Record<string, unknown>, body)
    await vaultIO.writeFile(vaultPath, path, raw)
    set({
      loreCards: loreCards.map((c) => (c.path === path ? { ...c, frontmatter: nextFm, body, raw } : c)),
      tabs: tabs.map((t) => (t.path === path ? { ...t, title: nextFm.name } : t)),
      saveStatus: 'saved',
      lastSavedAt: new Date().toLocaleTimeString(),
    })
  },

  deleteLoreCard: async (path) => {
    const { vaultPath, loreCards, closeTab } = get()
    if (!vaultPath) return
    await vaultIO.deletePath(vaultPath, path)
    set({
      loreCards: loreCards.filter((c) => c.path !== path),
      activeLorePath: get().activeLorePath === path ? null : get().activeLorePath,
    })
    closeTab(path)
  },

  saveRelationships: async (edges) => {
    const { vaultPath } = get()
    if (!vaultPath) return
    const data: RelationshipsData = { edges, updatedAt: new Date().toISOString() }
    set({ relationships: data })
    await vaultIO.writeFile(vaultPath, 'plot/relationships.json', JSON.stringify(data, null, 2))
  },

  saveBoard: async (board) => {
    const { vaultPath } = get()
    if (!vaultPath) return
    const next: PlotBoard = { ...board, updatedAt: new Date().toISOString() }
    set({ board: next })
    await vaultIO.writeFile(vaultPath, 'plot/board.json', JSON.stringify(next, null, 2))
  },

  saveCalendars: async (calendars) => {
    const { vaultPath } = get()
    if (!vaultPath) return
    set({ calendars })
    await vaultIO.writeFile(vaultPath, 'plot/calendars.json', JSON.stringify(calendars, null, 2))
  },

  saveTimeline: async (timeline) => {
    const { vaultPath } = get()
    if (!vaultPath) return
    const next = { ...timeline, updatedAt: new Date().toISOString() }
    set({ timeline: next })
    await vaultIO.writeFile(vaultPath, 'plot/timelines.json', JSON.stringify(next, null, 2))
  },

  saveMap: async (map) => {
    const { vaultPath, maps } = get()
    if (!vaultPath) return
    const next = { ...map, updatedAt: new Date().toISOString() }
    const exists = maps.some((m) => m.id === map.id)
    set({ maps: exists ? maps.map((m) => (m.id === map.id ? next : m)) : [...maps, next] })
    await vaultIO.writeFile(vaultPath, `maps/${map.id}.map.json`, JSON.stringify(next, null, 2))
  },

  saveCanvas: async (canvas) => {
    const { vaultPath, canvases } = get()
    if (!vaultPath) return
    const next = { ...canvas, updatedAt: new Date().toISOString() }
    const exists = canvases.some((c) => c.id === canvas.id)
    set({
      canvases: exists ? canvases.map((c) => (c.id === canvas.id ? next : c)) : [...canvases, next],
    })
    await vaultIO.writeFile(vaultPath, `canvases/${canvas.id}.canvas.json`, JSON.stringify(next, null, 2))
  },

  createSnapshot: async (scenePath, label = 'Manual Snapshot') => {
    const { vaultPath, scenes, snapshots } = get()
    const target = scenes.find((s) => s.path === scenePath)
    if (!vaultPath || !target) return null
    const stamp = new Date().toISOString().replace(/[:.]/g, '-')
    const safeTarget = scenePath.replace(/\//g, '_')
    const safeLabel = slugify(label)
    const snapPath = `snapshots/${stamp}__${safeTarget}__${safeLabel}.md`
    await vaultIO.writeFile(vaultPath, snapPath, target.raw)
    const meta: SnapshotMeta = {
      path: snapPath,
      targetPath: scenePath,
      createdAt: stamp,
      label,
      wordCount: target.wordCount,
    }
    set({ snapshots: [meta, ...snapshots] })
    return meta
  },

  readSnapshotContent: async (snapPath) => {
    const { vaultPath } = get()
    if (!vaultPath) return ''
    return vaultIO.readFile(vaultPath, snapPath)
  },

  restoreSnapshot: async (scenePath, snapPath) => {
    const raw = await get().readSnapshotContent(snapPath)
    const { body } = parseFrontmatter(raw)
    get().updateSceneBody(scenePath, body)
    await get().flushSceneSave(scenePath)
  },
}))
