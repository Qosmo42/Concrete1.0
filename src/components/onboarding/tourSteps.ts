import type { TourStep } from './types'

export const TOUR_STEPS: TourStep[] = [
  {
    id: 'manuscript',
    target: 'sidebar-manuscript',
    title: 'Your Novel Folder, Visualized',
    description: 'Volumes, Chapters, and Scenes live in a plain folder on disk. Drag to reorder anytime; status dots track Outline → Draft → Revision → Polished.',
    tip: 'Click any scene to jump right into its prose.',
    view: 'editor',
  },
  {
    id: 'editor',
    target: 'editor-main',
    title: 'Live-Preview Writing Studio',
    description: 'Write in clean Markdown. Type [[ or @ to fuzzy-link characters and places—or wrap author-only twists in :::secret ... :::.',
    tip: 'Toggle Live / Source / Reader modes above the editor.',
    view: 'editor',
  },
  {
    id: 'focus',
    target: 'editor-toolbar-focus',
    title: 'Distraction-Free Flow',
    description: 'Press F11 to collapse sidebars into Focus Mode, enable Typewriter Scrolling, or start the 25-minute Sprint Timer.',
    tip: 'Edits autosave atomically every 650ms.',
    view: 'editor',
  },
  {
    id: 'drawer',
    target: 'right-drawer',
    title: "Your Story's Second Brain",
    description: 'Inspect Scene craft goals, preview Lore Cards, catch Unlinked Mentions in one click, and save or restore Snapshots.',
    tip: 'Switch to the Links tab to auto-wrap plain-text mentions in [[...]].',
    view: 'editor',
    drawerTab: 'mentions',
  },
  {
    id: 'bible',
    target: 'nav-world-bible',
    title: '10-Module World Bible',
    description: 'Characters, Sects, Cultivation Realms, Artifacts, Species, Cultures, and Glossaries—switch between Studio Edit and Wiki Reader mode.',
    tip: 'Every card supports infoboxes, custom panels, and author secrets.',
    view: 'bible',
  },
  {
    id: 'visuals',
    target: 'nav-visual-views',
    title: 'Plot Boards, Maps, Timelines & Graph',
    description: 'Plan visually with Kanban, Story Grids, Infinite Spatial Canvas, pin-drop World Maps with a travel ruler, Custom Calendars, and a live Lore Graph.',
    tip: 'Every view reads the same vault—edit once, everything updates.',
  },
  {
    id: 'palette',
    target: 'command-palette-trigger',
    title: 'One Shortcut Rules Everything',
    description: 'Press Ctrl+P (or Ctrl+K) to jump to any chapter, switch themes, toggle Focus Mode, or replay this tour without touching the mouse.',
    tip: 'Press Ctrl+O anytime to quick-switch files.',
  },
  {
    id: 'export',
    target: 'nav-export',
    title: 'Export Anywhere, Own Everything',
    description: 'Compile to .md, .docx, .epub 3.0, Print HTML/PDF, or a searchable Offline Lore Wiki with secrets stripped—plus optional local Git backups.',
    tip: 'Reopen Help & Shortcuts anytime from the ? button in the sidebar.',
  },
]

export const COACHMARK_TIPS: Record<string, string> = {
  maps: 'Click Drop Pin to add cities or sects, link them to Lore Cards, or toggle Ruler to compute travel days.',
  timeline: 'Add a character birth_tick in the World Bible to see their exact age at every timeline event.',
  canvas: 'Drag scenes or lore cards onto the board, connect handles with arrows, and double-click linked cards to open.',
  plot: 'Switch between Kanban and Story Grid—or append a Beat Sheet preset like Xianxia Arc or Save the Cat.',
}
