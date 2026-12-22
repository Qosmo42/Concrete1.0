import { useEffect, useState } from 'react'

/**
 * Mapa de desplazamiento para la refracción de los bordes.
 * Rojo = desplazamiento en X, verde = en Y. Se genera una vez en un canvas.
 */
function buildMap(size = 256) {
  const c = document.createElement('canvas')
  c.width = c.height = size
  const ctx = c.getContext('2d')!
  const img = ctx.createImageData(size, size)
  const band = 0.22
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const nx = (x / (size - 1)) * 2 - 1
      const ny = (y / (size - 1)) * 2 - 1
      // distancia a un borde tipo "squircle"
      const d = Math.pow(Math.pow(Math.abs(nx), 4) + Math.pow(Math.abs(ny), 4), 0.25)
      const edge = Math.min(1, Math.max(0, (d - (1 - band)) / band))
      const k = edge * edge
      const len = Math.hypot(nx, ny) || 1
      const i = (y * size + x) * 4
      img.data[i] = 128 - (nx / len) * k * 127
      img.data[i + 1] = 128 - (ny / len) * k * 127
      img.data[i + 2] = 128
      img.data[i + 3] = 255
    }
  }
  ctx.putImageData(img, 0, 0)
  return c.toDataURL()
}

export function LiquidFilter() {
  const [map, setMap] = useState<string | null>(null)
  useEffect(() => {
    const brands = (navigator as Navigator & { userAgentData?: { brands: { brand: string }[] } }).userAgentData?.brands ?? []
    const chromium = brands.some((b) => /Chromium|Google Chrome|Microsoft Edge/.test(b.brand))
    if (!chromium) return
    setMap(buildMap())
    document.documentElement.classList.add('liquid-on')
  }, [])
  if (!map) return null
  return (
    <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true" focusable="false">
      <filter id="chk-liquid" x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB" primitiveUnits="objectBoundingBox">
        <feImage href={map} x="0" y="0" width="1" height="1" preserveAspectRatio="none" result="map" />
        <feDisplacementMap in="SourceGraphic" in2="map" scale="0.08" xChannelSelector="R" yChannelSelector="G" />
      </filter>
    </svg>
  )
}
