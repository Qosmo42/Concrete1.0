import { Download, MapPin, Plus, Ruler, Trash2, Upload } from 'lucide-react'
import React, { useEffect, useRef, useState } from 'react'
import { studioDialog } from '../components/ui/useStudioDialog'
import { saveExportBlob } from '../lib/storage'
import type { MapData, MapPin as MapPinType } from '../lib/types'
import { useVaultStore } from '../store/useVaultStore'
import { CoachmarkBanner } from '../components/onboarding/CoachmarkBanner'

export const MapsView: React.FC = () => {
  const maps = useVaultStore((s) => s.maps)
  const loreCards = useVaultStore((s) => s.loreCards)
  const saveMap = useVaultStore((s) => s.saveMap)
  const setActiveLore = useVaultStore((s) => s.setActiveLore)
  const setActiveView = useVaultStore((s) => s.setActiveView)

  const activeMap: MapData | undefined = maps[0]
  const [selectedPin, setSelectedPin] = useState<MapPinType | null>(null)
  const [rulerMode, setRulerMode] = useState(false)
  const [rulerPts, setRulerPts] = useState<Array<{ x: number; y: number }>>([])
  const [dropMode, setDropMode] = useState(false)
  const [gridMode, setGridMode] = useState<'none' | 'square' | 'hex'>('none')
  const [gridOpacity, setGridOpacity] = useState(0.28)
  const [dragPin, setDragPin] = useState<{ id: string; x: number; y: number } | null>(null)
  const mapContainerRef = useRef<HTMLDivElement | null>(null)
  const suppressClickRef = useRef(false)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDragPin(null)
        setDropMode(false)
        setRulerMode(false)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const startPinDrag = (pin: MapPinType, e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0 || !activeMap || !mapContainerRef.current) return
    e.stopPropagation()
    const startX = e.clientX
    const startY = e.clientY
    let moved = false
    let latestX = pin.x
    let latestY = pin.y

    const onMove = (ev: PointerEvent) => {
      if (!moved && Math.hypot(ev.clientX - startX, ev.clientY - startY) < 4) return
      moved = true
      suppressClickRef.current = true
      const rect = mapContainerRef.current?.getBoundingClientRect()
      if (!rect) return
      latestX = Math.max(0, Math.min(100, Math.round(((ev.clientX - rect.left) / rect.width) * 1000) / 10))
      latestY = Math.max(0, Math.min(100, Math.round(((ev.clientY - rect.top) / rect.height) * 1000) / 10))
      setDragPin({ id: pin.id, x: latestX, y: latestY })
    }

    const onUp = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      if (moved) {
        const updatedPin = { ...pin, x: latestX, y: latestY }
        void saveMap({
          ...activeMap,
          pins: activeMap.pins.map((p) => (p.id === pin.id ? updatedPin : p)),
        })
        setSelectedPin(updatedPin)
        setDragPin(null)
        window.setTimeout(() => {
          suppressClickRef.current = false
        }, 50)
      }
    }

    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  if (!activeMap) {
    return (
      <div style={{ padding: '3rem', textAlign: 'center', color: 'var(--color-ink-muted)' }}>
        No map found in this vault yet.
      </div>
    )
  }

  const handleMapClick = async (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const x = Math.round(((e.clientX - rect.left) / rect.width) * 1000) / 10
    const y = Math.round(((e.clientY - rect.top) / rect.height) * 1000) / 10

    if (rulerMode) {
      setRulerPts((prev) => [...prev, { x, y }])
      return
    }
    if (dropMode) {
      setDropMode(false)
      const res = await studioDialog.form({
        title: 'Drop Map Pin',
        confirmText: 'Place Pin',
        fields: [
          { key: 'label', label: 'Pin Label', placeholder: 'e.g. Jade Mountain Gate', required: true },
          {
            key: 'layerId',
            label: 'Layer / Category',
            type: 'select',
            defaultValue: activeMap.layers[0]?.id || 'sects',
            options: activeMap.layers.map((l) => ({ value: l.id, label: l.name })),
          },
          {
            key: 'lorePath',
            label: 'Linked Lore Card (Optional)',
            type: 'select',
            defaultValue: '',
            options: [{ value: '', label: 'None' }, ...loreCards.map((c) => ({ value: c.path, label: c.frontmatter.name }))],
          },
        ],
      })
      if (!res) return
      const layer = activeMap.layers.find((l) => l.id === res.layerId) || activeMap.layers[0]
      const pin: MapPinType = {
        id: `pin-${Date.now()}`,
        layerId: layer?.id || 'sects',
        x,
        y,
        label: res.label.trim(),
        kind: 'city',
        color: layer?.color || '#dc4c2e',
        lorePath: res.lorePath || undefined,
      }
      await saveMap({ ...activeMap, pins: [...activeMap.pins, pin] })
      setSelectedPin(pin)
      studioDialog.notify('Pin placed', pin.label, 'success')
    }
  }

  const handleUploadImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        void saveMap({ ...activeMap, imagePath: reader.result })
      }
    }
    reader.readAsDataURL(file)
  }

  const distKm =
    rulerPts.length >= 2
      ? Math.round(
          rulerPts
            .slice(1)
            .reduce((sum, pt, idx) => sum + Math.hypot(pt.x - rulerPts[idx].x, pt.y - rulerPts[idx].y), 0) *
            activeMap.scaleKmPerPercent *
            10,
        ) / 10
      : null

  const visibleLayerIds = new Set(activeMap.layers.filter((l) => l.visible).map((l) => l.id))

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
      <CoachmarkBanner
        id="maps-coachmark"
        title="Map Pins"
        description="Click 'Drop Pin' in the map toolbar to place locators. Each pin has a color (#dc4c2e cinnabar) and can be linked to a lore card."
        onDismiss={() => {}}
        autoShow={true}
      />
      <div style={{ padding: '0.65rem 1.25rem', borderBottom: '1px solid var(--color-border)', background: 'var(--color-surface)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
        <div>
          <strong style={{ fontSize: 13 }}>{activeMap.name}</strong>
          {distKm !== null && (
            <span style={{ marginLeft: 12, fontSize: 11.5, color: 'var(--color-gold)', fontWeight: 600 }}>
              Distance: {distKm} km (~{Math.max(1, Math.round(distKm / 35))}d on foot · ~{Math.max(1, Math.round(distKm / 120))}d riding)
            </span>
          )}
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button
            type="button"
            className={dropMode ? 'btn-cinnabar' : 'btn-ghost'}
            onClick={() => { setDropMode((v) => !v); setRulerMode(false) }}
          >
            <MapPin size={12} /> {dropMode ? 'Click Map…' : 'Drop Pin'}
          </button>
          <button
            type="button"
            className={rulerMode ? 'btn-cinnabar' : 'btn-ghost'}
            onClick={() => { setRulerMode((v) => !v); setDropMode(false); setRulerPts([]) }}
          >
            <Ruler size={12} /> {rulerMode ? `Route (${rulerPts.length} pts)` : 'Route Ruler'}
          </button>
          <select className="cinnabar-select" style={{ fontSize: 11 }} value={gridMode} onChange={(e) => setGridMode(e.target.value as 'none' | 'square' | 'hex')}>
            <option value="none">No Grid</option>
            <option value="square">Square Grid</option>
            <option value="hex">Hex Tactical</option>
          </select>
          {gridMode !== 'none' && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 11, color: 'var(--color-ink-muted)' }}>
              <input type="range" min={0.1} max={0.8} step={0.05} value={gridOpacity} onChange={(e) => setGridOpacity(Number(e.target.value))} style={{ width: 64, accentColor: 'var(--color-cinnabar)' }} />
              <span>{Math.round(gridOpacity * 100)}%</span>
            </div>
          )}
          <label className="btn-ghost" style={{ cursor: 'pointer' }}>
            <Upload size={12} /> Import Map
            <input type="file" accept="image/*" style={{ display: 'none' }} onChange={handleUploadImage} />
          </label>
          <button
            type="button"
            className="btn-ghost"
            onClick={() => {
              const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 720" width="1200" height="720"><image href="${activeMap.imagePath}" width="1200" height="720"/>${activeMap.pins
                .filter((p) => visibleLayerIds.has(p.layerId))
                .map((p) => `<g transform="translate(${(p.x / 100) * 1200},${(p.y / 100) * 720})"><circle r="7" fill="${p.color}" stroke="#fff" stroke-width="2"/><text y="-12" text-anchor="middle" fill="#e8e8ea" font-size="14" font-family="sans-serif">${p.label}</text></g>`)
                .join('')}</svg>`
              void saveExportBlob(`${activeMap.id}.svg`, svg, 'image/svg+xml;charset=utf-8')
              studioDialog.notify('Exported Map SVG', `${activeMap.id}.svg`, 'success')
            }}
          >
            <Download size={12} /> SVG
          </button>
        </div>
      </div>

      <div style={{ flex: 1, display: 'flex', minHeight: 0 }}>
        {/* Map Canvas */}
        <div style={{ flex: 1, padding: '1rem', overflow: 'auto', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--color-background)' }}>
          <div
            ref={mapContainerRef}
            onClick={(e) => {
              if (suppressClickRef.current) return
              void handleMapClick(e)
            }}
            style={{
              position: 'relative',
              width: '100%',
              maxWidth: 1080,
              borderRadius: 10,
              overflow: 'hidden',
              border: '1px solid var(--color-border)',
              cursor: dropMode || rulerMode ? 'crosshair' : dragPin ? 'grabbing' : 'default',
              userSelect: dragPin ? 'none' : undefined,
            }}
          >
            <img src={activeMap.imagePath} alt={activeMap.name} style={{ width: '100%', display: 'block', userSelect: 'none' }} />

            {/* Grid Overlay — exact seamless tessellation */}
            {gridMode !== 'none' && (
              <svg style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none', opacity: gridOpacity }}>
                <defs>
                  {gridMode === 'square' ? (
                    <pattern id="cinnabar-sq-grid" width="40" height="40" patternUnits="userSpaceOnUse">
                      <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#c49a3a" strokeWidth="1" />
                    </pattern>
                  ) : (
                    <pattern id="cinnabar-hex-grid" width="54" height="31.176" patternUnits="userSpaceOnUse">
                      <path
                        d="M 9 0 L 27 0 L 36 15.588 L 27 31.176 L 9 31.176 L 0 15.588 Z M 36 15.588 L 54 15.588"
                        fill="none"
                        stroke="#c49a3a"
                        strokeWidth="1"
                        vectorEffect="non-scaling-stroke"
                      />
                    </pattern>
                  )}
                </defs>
                <rect width="100%" height="100%" fill={gridMode === 'square' ? 'url(#cinnabar-sq-grid)' : 'url(#cinnabar-hex-grid)'} />
              </svg>
            )}

            {/* Multi-leg Ruler Polyline */}
            {rulerPts.length >= 2 && (
              <svg viewBox="0 0 100 100" preserveAspectRatio="none" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }}>
                <polyline
                  points={rulerPts.map((p) => `${p.x},${p.y}`).join(' ')}
                  fill="none"
                  stroke="#c49a3a"
                  strokeWidth="0.5"
                  strokeDasharray="1.4 0.9"
                />
              </svg>
            )}

            {/* Pins */}
            {activeMap.pins
              .filter((p) => visibleLayerIds.has(p.layerId))
              .map((pin) => {
                const live = dragPin?.id === pin.id ? dragPin : pin
                const isMoving = dragPin?.id === pin.id
                return (
                <button
                  key={pin.id}
                  type="button"
                  onPointerDown={(e) => startPinDrag(pin, e)}
                  onClick={(e) => {
                    e.stopPropagation()
                    if (suppressClickRef.current) return
                    setSelectedPin(pin)
                  }}
                  title={`${pin.label} — Click to inspect · Drag to reposition`}
                  style={{
                    position: 'absolute',
                    left: `${live.x}%`,
                    top: `${live.y}%`,
                    transform: isMoving ? 'translate(-50%, -100%) scale(1.12)' : 'translate(-50%, -100%)',
                    background: 'transparent',
                    border: 'none',
                    cursor: isMoving ? 'grabbing' : 'grab',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    padding: 0,
                    zIndex: isMoving ? 30 : 10,
                  }}
                >
                  <span style={{ background: 'rgba(13,13,15,0.88)', color: '#e8e8ea', fontSize: 11, fontWeight: 600, padding: '2px 7px', borderRadius: 4, border: `1px solid ${pin.color}`, whiteSpace: 'nowrap', marginBottom: 2 }}>
                    {pin.label}
                  </span>
                  <span style={{ width: 12, height: 12, borderRadius: '50%', background: pin.color, border: '2px solid #fff', boxShadow: '0 2px 6px rgba(0,0,0,0.6)' }} />
                </button>
              )})}
          </div>
        </div>

        {/* Layers + Pin Inspector */}
        <aside style={{ width: 260, borderLeft: '1px solid var(--color-border)', background: 'var(--color-surface)', padding: '0.9rem', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
              <span style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--color-ink-muted)' }}>
                Map Layers ({activeMap.layers.length})
              </span>
              <button
                type="button"
                className="btn-ghost"
                style={{ padding: '1px 5px', fontSize: 10 }}
                onClick={async () => {
                  const name = await studioDialog.prompt('New Map Layer', 'Layer name', '', 'e.g. Trade Routes')
                  if (!name) return
                  await saveMap({
                    ...activeMap,
                    layers: [...activeMap.layers, { id: `layer-${Date.now()}`, name, visible: true, color: '#d98a2b' }],
                  })
                }}
              >
                <Plus size={10} />
              </button>
            </div>
            {activeMap.layers.map((layer) => (
              <div key={layer.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 5 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={layer.visible}
                    onChange={() => {
                      const nextVisible = !layer.visible
                      if (!nextVisible && selectedPin?.layerId === layer.id) setSelectedPin(null)
                      void saveMap({
                        ...activeMap,
                        layers: activeMap.layers.map((l) => (l.id === layer.id ? { ...l, visible: nextVisible } : l)),
                      })
                    }}
                  />
                  <span style={{ width: 8, height: 8, borderRadius: '50%', background: layer.color }} />
                  {layer.name}
                </label>
                {activeMap.layers.length > 1 && (
                  <button
                    type="button"
                    onClick={() => void saveMap({ ...activeMap, layers: activeMap.layers.filter((l) => l.id !== layer.id) })}
                    style={{ background: 'none', border: 'none', color: 'var(--color-ink-muted)', cursor: 'pointer', padding: 2 }}
                    title="Delete layer"
                  >
                    <Trash2 size={10} />
                  </button>
                )}
              </div>
            ))}
          </div>

          {selectedPin && (
            <div style={{ background: 'var(--color-background)', border: '1px solid var(--color-border)', borderRadius: 8, padding: '0.75rem', display: 'flex', flexDirection: 'column', gap: 6 }}>
              <strong style={{ fontSize: 13 }}>{selectedPin.label}</strong>
              <select
                className="cinnabar-select"
                style={{ fontSize: 11.5 }}
                value={selectedPin.lorePath || ''}
                onChange={(e) => {
                  const updated = { ...selectedPin, lorePath: e.target.value }
                  setSelectedPin(updated)
                  void saveMap({
                    ...activeMap,
                    pins: activeMap.pins.map((p) => (p.id === updated.id ? updated : p)),
                  })
                }}
              >
                <option value="">Link to Lore Card…</option>
                {loreCards.map((c) => <option key={c.path} value={c.path}>{c.frontmatter.name}</option>)}
              </select>
              {selectedPin.lorePath && (
                <button
                  type="button"
                  className="btn-cinnabar"
                  onClick={() => {
                    setActiveLore(selectedPin.lorePath!, true)
                    setActiveView('bible')
                  }}
                >
                  Open Lore Article
                </button>
              )}
              <button
                type="button"
                className="btn-ghost"
                onClick={() => {
                  void saveMap({ ...activeMap, pins: activeMap.pins.filter((p) => p.id !== selectedPin.id) })
                  setSelectedPin(null)
                }}
              >
                Delete Pin
              </button>
            </div>
          )}
        </aside>
      </div>
    </div>
  )
}
