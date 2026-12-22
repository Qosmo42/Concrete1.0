/**
 * Bottom transport bar with Play/Pause, high-precision scrubber,
 * auto-generated clickable DAW `<Markers>` chips, and Loop Section toggle.
 */

import { formatTimePrecise } from '@monquixote/music-viz';

export function createTransport({ onTogglePlay, onSeek, onLoopToggle }) {
  const btnPlay = document.getElementById('btn-play');
  const scrubber = document.getElementById('transport-scrubber');
  const timeEl = document.getElementById('transport-time');
  const barInfoEl = document.getElementById('transport-bar-info');
  const chkLoop = document.getElementById('chk-loop-section');
  const chipsEl = document.getElementById('marker-chips');

  let duration = 0;
  let bpm = 120;
  let isScrubbing = false;
  let chipNodes = [];

  btnPlay.addEventListener('click', () => onTogglePlay());

  scrubber.addEventListener('pointerdown', () => {
    isScrubbing = true;
  });
  scrubber.addEventListener('pointerup', () => {
    isScrubbing = false;
  });
  scrubber.addEventListener('input', () => {
    const pct = Number.parseFloat(scrubber.value) / 100;
    onSeek(pct * duration);
  });

  chkLoop.addEventListener('change', () => {
    onLoopToggle(chkLoop.checked);
  });

  function setProjectMeta({ nextDuration, nextBpm, markers }) {
    duration = Math.max(0, nextDuration || 0);
    bpm = nextBpm || 120;
    chipsEl.innerHTML = '';
    chipNodes = [];

    const list = markers && markers.length > 0 ? markers : [{ name: 'Start', timeSec: 0, bar: 1, color: '#00f5ff' }];
    for (let i = 0; i < list.length; i++) {
      const m = list[i];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'marker-chip';
      btn.textContent = m.name;
      btn.dataset.sectionIndex = String(i);
      if (m.color) btn.style.setProperty('--chip-color', m.color);
      btn.addEventListener('click', () => onSeek(m.timeSec || 0));
      chipsEl.appendChild(btn);
      chipNodes.push(btn);
    }
  }

  function update({ t, playing, timeInfo }) {
    btnPlay.textContent = playing ? 'PAUSE' : 'PLAY';
    if (!isScrubbing) {
      const pct = duration > 0 ? Math.max(0, Math.min(100, (t / duration) * 100)) : 0;
      scrubber.value = pct.toFixed(2);
    }
    timeEl.textContent = `${formatTimePrecise(t)} / ${formatTimePrecise(duration)}`;
    const barStr = timeInfo ? String(timeInfo.bar).padStart(3, '0') : '001';
    const section = timeInfo?.section ? String(timeInfo.section).toUpperCase() : 'INTRO';
    barInfoEl.textContent = `BAR ${barStr} • ${section} • ${Math.round(bpm)} BPM`;

    const activeIdx = timeInfo?.sectionIndex ?? 0;
    for (let i = 0; i < chipNodes.length; i++) {
      chipNodes[i].classList.toggle('is-active', i === activeIdx);
    }
  }

  return { setProjectMeta, update };
}
