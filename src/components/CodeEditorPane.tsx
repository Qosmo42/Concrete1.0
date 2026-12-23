import { autocompletion, type CompletionContext, type CompletionResult } from '@codemirror/autocomplete'
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands'
import { markdown } from '@codemirror/lang-markdown'
import { Compartment, EditorState, RangeSetBuilder } from '@codemirror/state'
import { Decoration, type DecorationSet, EditorView, keymap, ViewPlugin, type ViewUpdate } from '@codemirror/view'
import { BookOpen, Clock, Eye, EyeOff, Maximize2, Pause, Play, RotateCcw, Sparkles, Columns2, X } from 'lucide-react'
import React, { useEffect, useMemo, useRef, useState } from 'react'
import { countWords, rankLoreCards, readingTimeMinutes, resolveLoreCard } from '../lib/links'
import { applySmartTypography } from '../lib/v2/smartTypography'
import { estimateAudiobookMinutes, formatDuration } from '../lib/v3/workspaces'
import { AmbientMixerPopover } from './editor/AmbientMixerPopover'
import { studioDialog } from './ui/useStudioDialog'
import { useVaultStore } from '../store/useVaultStore'
import type { SceneDoc } from '../lib/types'

const spotlightCompartment = new Compartment()

const linkHighlightPlugin = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet
    constructor(view: EditorView) {
      this.decorations = this.build(view)
    }
    update(update: ViewUpdate) {
      if (update.docChanged || update.viewportChanged) {
        this.decorations = this.build(update.view)
      }
    }
    build(view: EditorView) {
      const builder = new RangeSetBuilder<Decoration>()
      const re = /\[\[[^\]\n]+\]\]|\{@[^}\n]+\}/g
      const text = view.state.doc.toString()
      let m: RegExpExecArray | null
      while ((m = re.exec(text)) !== null) {
        builder.add(m.index, m.index + m[0].length, Decoration.mark({ class: 'cm-cinnabar-link' }))
      }
      return builder.finish()
    }
  },
  { decorations: (v) => v.decorations },
)

interface CodeEditorPaneProps {
  scene: SceneDoc
  isSplit?: boolean
  onCloseSplit?: () => void
}

export const CodeEditorPane: React.FC<CodeEditorPaneProps> = ({ scene, isSplit, onCloseSplit }) => {
  const editorRef = useRef<HTMLDivElement | null>(null)
  const viewRef = useRef<EditorView | null>(null)
  const currentScenePathRef = useRef<string>(scene.path)

  const loreCards = useVaultStore((s) => s.loreCards)
  const editorMode = useVaultStore((s) => s.editorMode)
  const setEditorMode = useVaultStore((s) => s.setEditorMode)
  const focusMode = useVaultStore((s) => s.focusMode)
  const toggleFocusMode = useVaultStore((s) => s.toggleFocusMode)
  const typewriterMode = useVaultStore((s) => s.typewriterMode)
  const toggleTypewriterMode = useVaultStore((s) => s.toggleTypewriterMode)
  const spotlightMode = useVaultStore((s) => s.spotlightMode)
  const toggleSpotlightMode = useVaultStore((s) => s.toggleSpotlightMode)
  const updateSceneBody = useVaultStore((s) => s.updateSceneBody)
  const flushSceneSave = useVaultStore((s) => s.flushSceneSave)
  const setActiveLore = useVaultStore((s) => s.setActiveLore)
  const createLoreCard = useVaultStore((s) => s.createLoreCard)
  const saveStatus = useVaultStore((s) => s.saveStatus)
  const lastSavedAt = useVaultStore((s) => s.lastSavedAt)

  const [showSecretsInReader, setShowSecretsInReader] = useState(false)
  const [sprintSeconds, setSprintSeconds] = useState(25 * 60)
  const [sprintRunning, setSprintRunning] = useState(false)

  // Sprint timer
  useEffect(() => {
    if (!sprintRunning) return
    const id = setInterval(() => {
      setSprintSeconds((s) => {
        if (s <= 1) {
          setSprintRunning(false)
          return 0
        }
        return s - 1
      })
    }, 1000)
    return () => clearInterval(id)
  }, [sprintRunning])

  const formatTimer = (secs: number) => {
    const m = Math.floor(secs / 60)
    const s = secs % 60
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
  }

  // Keep latest callbacks in refs for CM6 extensions
  const loreRef = useRef(loreCards)
  loreRef.current = loreCards
  const typewriterRef = useRef(typewriterMode)
  typewriterRef.current = typewriterMode

  useEffect(() => {
    if (editorMode === 'reader' || !editorRef.current) return
    currentScenePathRef.current = scene.path

    const mentionSource = (context: CompletionContext): CompletionResult | null => {
      const wiki = context.matchBefore(/\[\[[^\]]*/)
      const at = context.matchBefore(/(^|\s)@[\w-]*/)
      if (wiki) {
        const query = wiki.text.slice(2)
        const ranked = rankLoreCards(loreRef.current, query)
        return {
          from: wiki.from + 2,
          options: ranked.map((c) => ({
            label: c.frontmatter.name || c.frontmatter.id,
            detail: c.category,
            apply: `${c.frontmatter.name || c.frontmatter.id}]]`,
          })),
        }
      }
      if (at) {
        const query = at.text.trimStart().slice(1)
        const from = at.from + (at.text.length - at.text.trimStart().length)
        const ranked = rankLoreCards(loreRef.current, query)
        return {
          from,
          options: ranked.map((c) => ({
            label: `@${c.frontmatter.name || c.frontmatter.id}`,
            detail: c.category,
            apply: `{@${c.path}}`,
          })),
        }
      }
      return null
    }

    const createFromSelection = (view: EditorView) => {
      const sel = view.state.selection.main
      if (sel.empty) return false
      const text = view.state.doc.sliceString(sel.from, sel.to).trim()
      if (!text) return false
      void createLoreCard('characters', text).then(() => {
        view.dispatch({
          changes: { from: sel.from, to: sel.to, insert: `[[${text}]]` },
        })
      })
      return true
    }

    const state = EditorState.create({
      doc: scene.body,
      extensions: [
        history(),
        markdown(),
        EditorView.lineWrapping,
        linkHighlightPlugin,
        spotlightCompartment.of(spotlightMode ? EditorView.editorAttributes.of({ class: 'cm-spotlight' }) : []),
        autocompletion({ override: [mentionSource] }),
        keymap.of([
          ...defaultKeymap,
          ...historyKeymap,
          {
            key: 'Mod-s',
            run: () => {
              void flushSceneSave(currentScenePathRef.current)
              return true
            },
          },
          {
            key: 'Mod-Shift-l',
            run: createFromSelection,
          },
        ]),
        EditorView.domEventHandlers({
          click: (_e, view) => {
            const pos = view.state.selection.main.head
            const line = view.state.doc.lineAt(pos)
            const local = pos - line.from
            const re = /\[\[([^\]|\n]+)(?:\|[^\]]+)?\]\]|\{@([^}\n]+)\}/g
            let m: RegExpExecArray | null
            while ((m = re.exec(line.text)) !== null) {
              if (local >= m.index && local <= m.index + m[0].length) {
                const target = m[1] || m[2]
                const card = resolveLoreCard(target, loreRef.current)
                if (card) setActiveLore(card.path, true)
                break
              }
            }
          },
        }),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) {
            updateSceneBody(currentScenePathRef.current, update.state.doc.toString())
          }
          if (update.selectionSet && typewriterRef.current) {
            const pos = update.state.selection.main.head
            update.view.dispatch({
              effects: EditorView.scrollIntoView(pos, { y: 'center' }),
            })
          }
        }),
      ],
    })

    const view = new EditorView({ state, parent: editorRef.current })
    viewRef.current = view

    return () => {
      view.destroy()
      viewRef.current = null
    }
    // Re-create editor only when switching scene path or leaving reader mode
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scene.path, editorMode === 'reader'])

  // Dynamically toggle spotlight class
  useEffect(() => {
    const view = viewRef.current
    if (!view) return
    view.dispatch({
      effects: spotlightCompartment.reconfigure(
        spotlightMode ? EditorView.editorAttributes.of({ class: 'cm-spotlight' }) : [],
      ),
    })
  }, [spotlightMode])

  // Sync external body changes (e.g., from Unlinked Mention 1-click link or Snapshot restore)
  useEffect(() => {
    const view = viewRef.current
    if (!view) return
    const current = view.state.doc.toString()
    if (current !== scene.body) {
      view.dispatch({
        changes: { from: 0, to: current.length, insert: scene.body },
      })
    }
  }, [scene.body])

  const words = countWords(scene.body)
  const mins = readingTimeMinutes(words)
  const target = scene.frontmatter.word_target || 2000
  const pct = Math.min(100, Math.round((words / target) * 100))

  // Reader mode rich rendering with interactive WikiLinks & :::secret blocks
  const readerNodes = useMemo(() => {
    if (editorMode !== 'reader') return null
    const blocks = scene.body.split(/(:::secret[\s\S]*?:::)/gi)
    return blocks.map((block, bIdx) => {
      if (block.toLowerCase().startsWith(':::secret')) {
        if (!showSecretsInReader) return null
        const inner = block.replace(/^:::secret\s*/i, '').replace(/\s*:::$/, '')
        return (
          <div
            key={bIdx}
            style={{
              borderLeft: '3px solid var(--color-cinnabar)',
              background: 'rgba(220,76,46,0.08)',
              padding: '0.8rem 1rem',
              borderRadius: '0 6px 6px 0',
              margin: '1.2rem 0',
              fontSize: '14px',
            }}
          >
            <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.08em', color: 'var(--color-cinnabar)', marginBottom: 4 }}>
              AUTHOR SECRET
            </div>
            <div>{inner}</div>
          </div>
        )
      }
      return block
        .split(/\n\s*\n/)
        .filter((p) => p.trim())
        .map((para, pIdx) => {
          const parts = para.split(/(\[\[[^\]\n]+\]\]|\{@[^}\n]+\})/g)
          return (
            <p key={`${bIdx}-${pIdx}`} style={{ marginBottom: '1.15rem', lineHeight: 1.85 }}>
              {parts.map((part, i) => {
                const wikiMatch = part.match(/^\[\[([^\]|\n]+)(?:\|([^\]]+))?\]\]$/)
                const mentionMatch = part.match(/^\{@([^}\n]+)\}$/)
                if (wikiMatch || mentionMatch) {
                  const target = wikiMatch ? wikiMatch[1] : mentionMatch![1]
                  const label = wikiMatch ? wikiMatch[2] || wikiMatch[1] : resolveLoreCard(target, loreCards)?.frontmatter.name || target
                  const card = resolveLoreCard(target, loreCards)
                  return (
                    <button
                      key={i}
                      type="button"
                      onClick={() => card && setActiveLore(card.path, true)}
                      title={card ? `${card.frontmatter.name} (${card.category})` : `Unresolved: ${target}`}
                      style={{
                        background: 'rgba(220,76,46,0.1)',
                        border: 'none',
                        borderBottom: '1px solid var(--color-cinnabar)',
                        color: 'var(--color-cinnabar)',
                        padding: '0 3px',
                        borderRadius: 3,
                        cursor: card ? 'pointer' : 'default',
                        fontFamily: 'inherit',
                        fontSize: 'inherit',
                      }}
                    >
                      {label}
                    </button>
                  )
                }
                return <React.Fragment key={i}>{part}</React.Fragment>
              })}
            </p>
          )
        })
    })
  }, [editorMode, scene.body, showSecretsInReader, loreCards, setActiveLore])

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minWidth: 0, background: 'var(--color-background)' }}>
      {/* Editor Toolbar */}
      <div
        data-tour="editor-toolbar-focus"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '0.45rem 1rem',
          borderBottom: '1px solid var(--color-border)',
          background: 'var(--color-surface)',
          gap: '0.5rem',
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', minWidth: 0 }}>
          {isSplit && <Columns2 size={14} color="var(--color-cinnabar)" />}
          <span style={{ fontWeight: 600, fontSize: 13, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {scene.frontmatter.title}
          </span>
          <span
            style={{
              fontSize: 10,
              textTransform: 'uppercase',
              letterSpacing: '0.07em',
              padding: '2px 6px',
              borderRadius: 4,
              background: 'var(--color-surface-hover)',
              color: scene.frontmatter.status === 'polished' ? 'var(--color-jade)' : 'var(--color-cinnabar)',
              fontWeight: 700,
            }}
          >
            {scene.frontmatter.status}
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
          {/* Mode toggle */}
          {(['live', 'source', 'reader'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setEditorMode(m)}
              className="btn-ghost"
              style={{
                padding: '2px 8px',
                fontSize: 11,
                borderColor: editorMode === m ? 'var(--color-cinnabar)' : 'var(--color-border)',
                color: editorMode === m ? 'var(--color-cinnabar)' : 'var(--color-ink-muted)',
              }}
            >
              {m === 'live' ? 'Live' : m === 'source' ? 'Source' : <><BookOpen size={11} /> Reader</>}
            </button>
          ))}
          {editorMode === 'reader' && (
            <button
              type="button"
              onClick={() => setShowSecretsInReader((v) => !v)}
              className="btn-ghost"
              style={{ padding: '2px 8px', fontSize: 11 }}
              title="Toggle author secrets visibility"
            >
              {showSecretsInReader ? <Eye size={11} /> : <EyeOff size={11} />}
            </button>
          )}
          <button
            type="button"
            onClick={toggleTypewriterMode}
            className="btn-ghost"
            style={{ padding: '2px 7px', fontSize: 11, borderColor: typewriterMode ? 'var(--color-cinnabar)' : undefined }}
            title="Typewriter scroll (center active line)"
          >
            TW
          </button>
          <button
            type="button"
            onClick={toggleSpotlightMode}
            className="btn-ghost"
            style={{ padding: '2px 7px', fontSize: 11, borderColor: spotlightMode ? 'var(--color-cinnabar)' : undefined }}
            title="Spotlight mode (dim inactive lines)"
          >
            <Sparkles size={11} />
          </button>
          <AmbientMixerPopover />
          <button
            type="button"
            onClick={() => {
              const next = applySmartTypography(scene.body)
              if (next !== scene.body) {
                updateSceneBody(scene.path, next)
                void flushSceneSave(scene.path)
                studioDialog.notify('Smart typography applied', 'Curly quotes, em-dashes & ellipses updated', 'success')
              }
            }}
            className="btn-ghost"
            style={{ padding: '2px 7px', fontSize: 11 }}
            title="Apply smart typography (quotes, em-dashes, ellipses)"
          >
            “…”
          </button>
          <button
            type="button"
            onClick={toggleFocusMode}
            className="btn-ghost"
            style={{ padding: '2px 7px', fontSize: 11, borderColor: focusMode ? 'var(--color-cinnabar)' : undefined }}
            title="Focus mode (F11)"
          >
            <Maximize2 size={11} />
          </button>
          {isSplit && onCloseSplit && (
            <button type="button" onClick={onCloseSplit} className="btn-ghost" style={{ padding: '2px 6px' }} title="Close split pane">
              <X size={12} />
            </button>
          )}
        </div>
      </div>

      {/* Hook Note Strip */}
      {!focusMode && scene.frontmatter.hook && (
        <div
          style={{
            padding: '0.4rem 1.5rem',
            fontSize: 12,
            color: 'var(--color-ink-muted)',
            borderBottom: '1px solid var(--color-border)',
            background: 'rgba(220,76,46,0.03)',
            fontStyle: 'italic',
          }}
        >
          <strong style={{ color: 'var(--color-cinnabar)', fontStyle: 'normal', marginRight: 6 }}>Hook:</strong>
          {scene.frontmatter.hook}
        </div>
      )}

      {/* Editor Body */}
      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden', position: 'relative' }}>
        {editorMode === 'reader' ? (
          <div
            style={{
              height: '100%',
              overflowY: 'auto',
              padding: '2.5rem 2rem 8rem',
              fontFamily: 'var(--font-serif)',
              fontSize: 17.5,
            }}
          >
            <div style={{ maxWidth: '68ch', margin: '0 auto' }}>
              <h1 style={{ fontSize: 28, marginBottom: '0.5rem', fontWeight: 700 }}>{scene.frontmatter.title}</h1>
              {scene.frontmatter.in_world_date && (
                <div style={{ fontSize: 12, color: 'var(--color-ink-muted)', marginBottom: '2rem', fontFamily: 'var(--font-sans)' }}>
                  {scene.frontmatter.in_world_date}
                </div>
              )}
              {readerNodes}
            </div>
          </div>
        ) : (
          <div ref={editorRef} style={{ height: '100%', width: '100%' }} />
        )}
      </div>

      {/* Footer Status Bar */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '0.35rem 1rem',
          borderTop: '1px solid var(--color-border)',
          background: 'var(--color-surface)',
          fontSize: 11,
          color: 'var(--color-ink-muted)',
          fontFamily: 'var(--font-mono)',
          gap: '0.75rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.9rem' }}>
          <span>{words.toLocaleString()} words</span>
          <span>~{mins} min read</span>
          <span title="Estimated audiobook duration at 150 WPM">Audio: {formatDuration(estimateAudiobookMinutes(words, 150))}</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <div style={{ width: 64, height: 5, borderRadius: 3, background: 'var(--color-border)', overflow: 'hidden' }}>
              <div style={{ width: `${pct}%`, height: '100%', background: pct >= 100 ? 'var(--color-jade)' : 'var(--color-cinnabar)' }} />
            </div>
            <span>{pct}%</span>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
          {/* Writing Sprint Timer */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <Clock size={11} />
            <span>{formatTimer(sprintSeconds)}</span>
            <button type="button" onClick={() => setSprintRunning((r) => !r)} style={{ background: 'none', border: 'none', color: 'var(--color-ink-muted)', cursor: 'pointer', padding: 1 }}>
              {sprintRunning ? <Pause size={11} /> : <Play size={11} />}
            </button>
            <button type="button" onClick={() => { setSprintRunning(false); setSprintSeconds(25 * 60) }} style={{ background: 'none', border: 'none', color: 'var(--color-ink-muted)', cursor: 'pointer', padding: 1 }}>
              <RotateCcw size={10} />
            </button>
          </div>
          <span style={{ color: saveStatus === 'saved' ? 'var(--color-jade)' : saveStatus === 'error' ? 'var(--color-crimson)' : 'var(--color-amber)' }}>
            ● {saveStatus === 'saved' ? `Saved${lastSavedAt ? ` ${lastSavedAt}` : ''}` : saveStatus === 'saving' ? 'Saving…' : saveStatus === 'dirty' ? 'Unsaved' : 'Error'}
          </span>
        </div>
      </div>
    </div>
  )
}
