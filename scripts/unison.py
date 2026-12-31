"""Synchronize two readings at phrase boundaries without repeating waveform grains."""
import subprocess

import numpy as np


def voiced_span(samples):
    hop = 480
    windows = np.pad(samples, (0, -len(samples) % hop)).reshape(-1, hop)
    rms = np.sqrt(np.mean(np.square(windows), axis=1))
    threshold = max(np.percentile(rms, 90) * .045, np.max(rms) * .012)
    voiced = np.flatnonzero(rms > threshold)
    if not len(voiced):
        raise ValueError('齐读片段没有可用人声')
    return max(0, (voiced[0]-3)*hop), min(len(samples), (voiced[-1]+5)*hop)


def align_voice(lead, other):
    start, end = voiced_span(lead)
    a, b = voiced_span(other)
    ratio = (b-a)/(end-start)
    filters = []
    while ratio < .5:
        filters.append('atempo=0.5')
        ratio *= 2
    while ratio > 2:
        filters.append('atempo=2')
        ratio /= 2
    filters.append(f'atempo={ratio:.8f}')
    data = subprocess.run(
        ['ffmpeg', '-v', 'error', '-f', 'f32le', '-ar', '48000', '-ac', '1',
         '-i', '-', '-af', ','.join(filters), '-f', 'f32le', '-'],
        input=other[a:b].astype('<f4').tobytes(), stdout=subprocess.PIPE, check=True)
    voice = np.frombuffer(data.stdout, dtype='<f4')
    aligned = np.zeros_like(lead)
    length = min(len(voice), len(lead)-start)
    aligned[start:start+length] = voice[:length]
    return aligned


def mix_tracks(girl, boy, first, second):
    result = np.zeros_like(girl)
    for a, b in zip(first['segments'], second['segments'], strict=True):
        if (a['kind'], a['text']) != (b['kind'], b['text']):
            raise ValueError('两轨朗读内容不一致')
        lo, hi = (round(a[k]*48000) for k in ('start','end'))
        left = girl[lo:hi]
        right = align_voice(left, boy[round(b['start']*48000):round(b['end']*48000)])
        gain = np.sqrt(np.mean(left**2) / max(np.mean(right**2), 1e-12))
        result[lo:hi] = left * .59 + right * gain * .41
    return result / max(1, np.max(abs(result))/.93)
