import type { CapabilityResult, CompatReport } from './types.js'

function result(id: CapabilityResult['id'], supported: boolean, reasonCode = '', message = ''): CapabilityResult {
  return supported ? { id, supported: true } : { id, supported: false, reasonCode, message }
}

export function detectCompatibility(): CompatReport {
  const capabilities: CapabilityResult[] = []

  capabilities.push(result('dom', typeof document !== 'undefined', 'NO_DOM', '当前环境没有 DOM，无法运行编辑器'))
  capabilities.push(result('xmlParser', typeof DOMParser !== 'undefined' && typeof XMLSerializer !== 'undefined', 'NO_XML', '当前环境不支持 XML 解析'))
  capabilities.push(result('svg', typeof document !== 'undefined' && !!document.createElementNS?.('http://www.w3.org/2000/svg', 'svg').createSVGPoint, 'NO_SVG', '当前环境不支持 SVG 谱面渲染'))
  capabilities.push(result('webAudio', typeof window !== 'undefined' && !!(window.AudioContext || (window as unknown as { webkitAudioContext?: unknown }).webkitAudioContext), 'NO_WEB_AUDIO', '浏览器不支持 Web Audio，无法试听'))
  capabilities.push(result('midi', typeof navigator !== 'undefined' && !!(navigator as Navigator & { requestMIDIAccess?: unknown }).requestMIDIAccess, 'NO_MIDI', '浏览器不支持 Web MIDI，无法接 MIDI 键盘'))
  capabilities.push(result('localFonts', typeof document !== 'undefined' && 'fonts' in document, 'NO_LOCAL_FONTS', '浏览器不支持本地字体访问'))
  capabilities.push(result('clipboard', typeof navigator !== 'undefined' && !!navigator.clipboard?.writeText, 'NO_CLIPBOARD', '浏览器不支持剪贴板 API'))
  capabilities.push(result('storage', typeof localStorage !== 'undefined', 'NO_STORAGE', '浏览器不支持本地存储'))
  capabilities.push(result('fileSystem', typeof FileReader !== 'undefined', 'NO_FILE_READER', '浏览器不支持文件读取'))
  capabilities.push(result('videoEncode', typeof MediaRecorder !== 'undefined' && typeof HTMLCanvasElement !== 'undefined' && !!(HTMLCanvasElement.prototype as { captureStream?: unknown }).captureStream, 'NO_VIDEO_ENCODE', '浏览器不支持视频编码，动态谱视频导出不可用'))

  const unsupported = capabilities.filter(c => !c.supported)
  const required: CapabilityResult['id'][] = ['dom', 'xmlParser', 'svg']
  const blocked = unsupported.filter(c => required.includes(c.id))
  return {
    supported: blocked.length === 0,
    capabilities,
    unsupported,
    summary: blocked.length === 0
      ? unsupported.length === 0
        ? '全部能力可用'
        : `核心能力可用，${unsupported.length} 项增强能力不可用`
      : `缺少 ${blocked.length} 项核心能力，无法运行编辑器`,
  }
}
