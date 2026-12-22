import type { AudioTrack, DynamicScoreState } from './bridge.js'

export class DynamicScore {
  readonly state: DynamicScoreState
  private sequence = 0

  constructor(initial?: Partial<DynamicScoreState>) {
    this.state = {
      tracks: [],
      mode: 'scroll',
      cursorColor: '#ef4444',
      cursorWidth: 2,
      highlightMeasure: true,
      measureBackground: '',
      videoRatio: '16:9',
      watermark: '',
      watermarkFont: null,
      loopRange: null,
      step: 0,
      ...initial,
    }
  }

  addTrack(name: string, waveform: number[] = [], offsetSec = 0): AudioTrack {
    const track: AudioTrack = {
      id: `tr${++this.sequence}`,
      name,
      offsetSec,
      muted: false,
      solo: false,
      volume: 80,
      waveform,
      sourceUrl: '',
      clips: [],
    }
    this.state.tracks.push(track)
    return track
  }

  removeTrack(id: string) {
    this.state.tracks = this.state.tracks.filter(t => t.id !== id)
  }

  updateTrack(id: string, patch: Partial<AudioTrack>) {
    const track = this.state.tracks.find(t => t.id === id)
    if (track) Object.assign(track, patch)
  }

  setMode(mode: DynamicScoreState['mode']) { this.state.mode = mode }

  setLoopRange(range: DynamicScoreState['loopRange']) { this.state.loopRange = range }

  audibleTracks(): AudioTrack[] {
    const soloed = this.state.tracks.filter(t => t.solo)
    return (soloed.length > 0 ? soloed : this.state.tracks).filter(t => !t.muted)
  }
}
