/* 
 * Cinnabar Studio — Command Palette (Ctrl+P)
 * Command search, file navigation, view switching, and onboarding/help commands.
 * Warm orange #dc4c2e accent — NO cyan, NO purple, NO sky/indigo/violet/fuchsia.
 */ 

import { Command } from 'cmdk'
import React from 'react'
import { useOnboarding } from '../components/onboarding/useOnboarding'
import { THEME_PRESETS } from '../lib/theme'
import { getCategoryMeta } from '../lib/types'
import { useVaultStore } from '../store/useVaultStore'

export const CommandPalette: React.FC = () => {
  const open = useVaultStore((s) => s.commandPaletteOpen || s.quickSwitcherOpen)
  const isQuick = useVaultStore((s) => s.quickSwitcherOpen && !s.commandPaletteOpen)
  const setCmdOpen = useVaultStore((s) => s.setCommandPaletteOpen)
  const setQuickOpen = useVaultStore((s) => s.setQuickSwitcherOpen)

  const scenes = useVaultStore((s) => s.scenes)
  const loreCards = useVaultStore((s) => s.loreCards)
  const openFileInTab = useVaultStore((s) => s.openFileInTab)
  const setActiveView = useVaultStore((s) => s.setActiveView)
  const setActiveLore = useVaultStore((s) => s.setActiveLore)
  const toggleFocusMode = useVaultStore((s) => s.toggleFocusMode)
  const toggleTypewriterMode = useVaultStore((s) => s.toggleTypewriterMode)
  const toggleSpotlightMode = useVaultStore((s) => s.toggleSpotlightMode)
  const setTheme = useVaultStore((s) => s.setTheme)
  const createSnapshot = useVaultStore((s) => s.createSnapshot)
  const activeTabPath = useVaultStore((s) => s.activeTabPath)

  const { reopenWizard, startTour, setHelpOpen } = useOnboarding()

  const close = () => {
    setCmdOpen(false)
    setQuickOpen(false)
  }

  return (
    <Command.Dialog open={open} onOpenChange={(v) => { if (!v) close() }} label="Command Palette">
      <Command.Input placeholder={isQuick ? 'Jump to scene or lore card…' : 'Type a command or search vault…'} />
      <Command.List>
        <Command.Empty style={{ padding: '1rem', fontSize: 13, color: 'var(--color-ink-muted)' }}>No results found.</Command.Empty>

        <Command.Group heading="Manuscript Scenes">
          {scenes.map((sc) => (
            <Command.Item
              key={sc.path}
              value={`scene ${sc.frontmatter.title} ${sc.path}`}
              onSelect={() => {
                openFileInTab('scene', sc.path, sc.frontmatter.title)
                close()
              }}
            >
              <span>{sc.frontmatter.title}</span>
              <span style={{ fontSize: 10, color: 'var(--color-ink-muted)' }}>{sc.wordCount}w</span>
            </Command.Item>
          ))}
        </Command.Group>

        <Command.Group heading="World Bible">
          {loreCards.map((c) => (
            <Command.Item
              key={c.path}
              value={`lore ${c.frontmatter.name} ${c.category}`}
              onSelect={() => {
                setActiveLore(c.path, true)
                setActiveView('bible')
                close()
              }}
            >
              <span>{c.frontmatter.name}</span>
              <span style={{ fontSize: 10, color: getCategoryMeta(c.category).color }}>
                {getCategoryMeta(c.category).singular}
              </span>
            </Command.Item>
          ))}
        </Command.Group>

        {!isQuick && (
          <Command.Group heading="Views & Commands">
            <Command.Item onSelect={() => { setActiveView('architecture'); close() }}>Open Story Architecture</Command.Item>
            <Command.Item onSelect={() => { setActiveView('bible'); close() }}>Open World Bible Studio</Command.Item>
            <Command.Item onSelect={() => { setActiveView('graph'); close() }}>Open Force-Directed Lore Graph</Command.Item>
            <Command.Item onSelect={() => { setActiveView('relationships'); close() }}>Open Relationship Web</Command.Item>
            <Command.Item onSelect={() => { setActiveView('maps'); close() }}>Open Interactive World Maps</Command.Item>
            <Command.Item onSelect={() => { setActiveView('timeline'); close() }}>Open Multi-Track Timelines</Command.Item>
            <Command.Item onSelect={() => { setActiveView('canvas'); close() }}>Open Infinite Spatial Canvas</Command.Item>
            <Command.Item onSelect={() => { setActiveView('plot'); close() }}>Open Craft Plot Board</Command.Item>
            <Command.Item onSelect={() => { setActiveView('analytics'); close() }}>Open Export & Compile Studio</Command.Item>
            <Command.Item onSelect={() => { toggleFocusMode(); close() }}>Toggle Focus Mode (F11)</Command.Item>
            <Command.Item onSelect={() => { toggleTypewriterMode(); close() }}>Toggle Typewriter Scrolling</Command.Item>
            <Command.Item onSelect={() => { toggleSpotlightMode(); close() }}>Toggle Spotlight Mode</Command.Item>
            {activeTabPath && (
              <Command.Item onSelect={() => { void createSnapshot(activeTabPath, 'Quick Snapshot'); close() }}>
                Take Snapshot of Active Scene
              </Command.Item>
            )}
            {THEME_PRESETS.map((t) => (
              <Command.Item key={t.id} onSelect={() => { setTheme(t.id); close() }}>
                Switch Theme: {t.label}
              </Command.Item>
            ))}
          </Command.Group>
        )}

        {/* Onboarding & Help group (always visible) */}
        <Command.Group heading="Onboarding & Help">
          <Command.Item onSelect={() => { startTour(); close() }}>Replay Interactive Tutorial</Command.Item>
          <Command.Item onSelect={() => { reopenWizard(); close() }}>Open Welcome Setup Wizard</Command.Item>
          <Command.Item onSelect={() => { setHelpOpen(true); close() }}>Keyboard Shortcuts &amp; Syntax Guide</Command.Item>
        </Command.Group>
      </Command.List>
    </Command.Dialog>
  )
}