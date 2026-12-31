"""Generate a designed child voice locally, then measure sentence audio precisely."""
import argparse
import json
import os
import re
from pathlib import Path
import subprocess
import shutil
from common import read_json, write_json, runtime, sha, signature, validate_poem, validate_poem_review, require

VOICE_DESIGNS = {
    'boy': '自然的男童普通话朗诵，声音清澈，字音清楚，随诗句自然停连。',
    'girl': '自然的女童普通话朗诵，声音清亮柔和，吐字清楚，舒缓有节奏。',
}
ANCHOR_TEXT = '春天来了，我们一起听风，看花，慢慢读一首古诗。'


def narrator_for_scene(scene):
    if 'narrator_override' in scene:
        narrator = scene['narrator_override']
        require(narrator in ('boy', 'girl'), 'narrator_override 仅支持 boy 或 girl')
        return narrator
    cast = scene.get('child_cast', scene.get('child_voices', []))
    if isinstance(cast, str):
        cast = re.split(r'[、，,＋+/与和及\s]+', cast)
    adults = {'爸爸', '妈妈', '父亲', '母亲', '家长', '老师', '爷爷', '奶奶', '外公', '外婆'}
    children = [role for role in cast if role and role not in adults]
    return 'girl' if len(children) == 1 and children[0] in ('girl', '女孩', '小女孩', '女童', '女儿') else 'boy'


def local_reference(role):
    directory = Path(__file__).resolve().parents[1]/'local/child-voices'
    manifest = directory/'profiles.json'
    if not manifest.is_file():
        return None
    profile = read_json(manifest).get(role)
    if profile is None:
        return None
    path = directory/profile['file']
    require(path.is_file() and profile['transcript'].strip(), f'缺少 {role} 角色参考音频或逐字稿')
    return path, profile['transcript']


def run(job):
    root = Path(job).resolve()
    poem = read_json(root/'poem.json')
    validate_poem(poem)
    validate_poem_review(root)
    config = runtime()
    model_path = Path(config.get('model') or '')
    require((model_path/'config.json').is_file(), '缺少本地模型，请先运行 setup')
    scene = read_json(root/'scene.json') if (root/'scene.json').is_file() else {}
    narrator = narrator_for_scene(scene)
    settings = poem.get('voice', {})
    seed = int(settings.get('seed', 2026))
    design = settings.get('design', VOICE_DESIGNS[narrator])
    profile = None if 'design' in settings else local_reference(narrator)
    cache = solo(root, poem, config, model_path, design, seed, profile)
    shutil.copy2(cache/'narration.wav', root/'narration.wav')
    timeline = read_json(cache/'timeline.json')
    timeline['voice']['narrator'] = narrator
    write_json(root/'timeline.json', timeline)


def line_padding(previous, current):
    """Count existing quiet tails toward the two seconds between 48 kHz PCM lines."""
    def quiet_edge(samples):
        for i, value in enumerate(samples):
            if abs(int(value)) > 327:  # approximately -40 dBFS in signed 16-bit PCM
                return i
        raise ValueError('正文未检测到有效人声，请复核干声')

    return max(0, 96000 - quiet_edge(reversed(previous)) - quiet_edge(current))


def solo(root, poem, config, model_path, design, seed, profile=None):
    import numpy as np
    import soundfile as sf
    backend = config.get('voice_backend')
    model_id = {'config': sha(model_path/'config.json'), 'weights': [(p.name, p.stat().st_size, p.stat().st_mtime_ns) for p in sorted(model_path.rglob('*.safetensors'))]}
    prompt_text = profile[1] if profile else ANCHOR_TEXT
    reference_sha = sha(profile[0]) if profile else None
    key = signature({'reference': reference_sha, 'prompt_text': prompt_text, 'poem': poem, 'model': model_id, 'engine': sha(__file__), 'design': design, 'seed': seed, 'backend': backend})
    cache = root/'work/voice'/key
    cache.mkdir(parents=True, exist_ok=True)
    if (cache/'narration.wav').is_file() and (cache/'timeline.json').is_file():
        cached_timeline = read_json(cache/'timeline.json')
        require(cached_timeline.get('audio_sha256') == sha(cache/'narration.wav'), '音频缓存已损坏，请保留现场并移出该缓存后重试')
        require(cached_timeline.get('poem_sha256') == sha(root/'poem.json'), '配音缓存与正文不匹配')
        return cache
    os.environ['HF_HUB_OFFLINE'] = '1'
    os.environ['TRANSFORMERS_OFFLINE'] = '1'
    if backend == 'mlx':
        import mlx.core as mx
        from mlx_audio.tts.utils import load
        model = load(str(model_path))

        def generate(text, output, reference=None, index=0):
            mx.random.seed(seed + index)
            kwargs = {'text': text, 'inference_timesteps': 10, 'cfg_value': 2.0, 'max_tokens': len(text)*8+30}
            if reference:
                kwargs.update(ref_audio=str(reference), prompt_audio=str(reference), prompt_text=prompt_text)
            else:
                kwargs['instruct'] = design
            chunks = list(model.generate(**kwargs))
            require(chunks, '语音模型返回空音频')
            samples = np.concatenate([np.asarray(c.audio).reshape(-1) for c in chunks])
            sf.write(output, samples, chunks[0].sample_rate, subtype='PCM_16')
    elif backend == 'torch':
        from voxcpm import VoxCPM
        model = VoxCPM.from_pretrained(str(model_path), load_denoiser=False, optimize=False, local_files_only=True)

        def generate(text, output, reference=None, index=0):
            kwargs = {'text': text if reference else f'({design}){text}', 'cfg_value': 2.0, 'inference_timesteps': 10, 'seed': seed+index}
            if reference:
                kwargs.update(reference_wav_path=str(reference), prompt_wav_path=str(reference), prompt_text=prompt_text)
            samples = model.generate(**kwargs)
            sf.write(output, samples, model.tts_model.sample_rate, subtype='PCM_16')
    else:
        raise ValueError('未知语音后端')
    reference = profile[0] if profile else cache/'reference.wav'
    if not reference.is_file():
        generate(ANCHOR_TEXT, reference)
    entries = [('title', None, poem['title'], poem.get('title_say', poem['title'])), ('author', None, f"{poem['dynasty']}，{poem['author']}", poem.get('author_say', f"{poem['dynasty']}，{poem['author']}"))]
    entries += [('line', i, line['text'], line.get('say', line['text'])) for i, line in enumerate(poem['lines'])]
    pieces = [np.zeros(24000, dtype=np.int16)]
    cursor, segments = 24000, []
    def synthesize(say, stem, seed_index):
        raw, normalized = cache/f'{stem}-raw.wav', cache/f'{stem}.wav'
        if not raw.is_file():
            generate(say, raw, reference, seed_index)
        if not normalized.is_file():
            subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-i', str(raw), '-ar', '48000', '-ac', '1', '-c:a', 'pcm_s16le', '-n', str(normalized)], check=True)
        samples, rate = sf.read(normalized, dtype='int16')
        require(rate == 48000 and len(samples) > 2400, '音频过短')
        peak = float(np.max(np.abs(samples.astype(np.float64)))) / 32768
        require(peak > .003, '生成的语音接近静音')
        require(np.mean(np.abs(samples.astype(np.float64)) >= 32760) < .001, '生成语音存在明显削波')
        return samples

    for number, (kind, index, text, say) in enumerate(entries):
        print(f'合成 {number+1}/{len(entries)}', flush=True)
        stem = f'{number:03d}'
        parts = re.split(r'[，,、；;。]+', say, maxsplit=1) if kind == 'author' else [say]
        if kind == 'author' and len(parts) == 1 and say.startswith(poem['dynasty']):
            parts = [poem['dynasty'], say[len(poem['dynasty']):]]
        if len(parts) == 2 and all(part.strip() for part in parts):
            dynasty = synthesize(parts[0].strip(), stem+'-dynasty', number+1)
            author = synthesize(parts[1].strip(), stem+'-author', number+1)
            # Trim only the two inward-facing quiet tails before inserting the pause.
            end = np.flatnonzero(np.abs(dynasty.astype(np.int32)) > 64)[-1] + 1
            onset = np.flatnonzero(np.abs(author.astype(np.int32)) > 64)[0]
            samples = np.concatenate([dynasty[:min(len(dynasty), end+960)],
                                      np.zeros(31200, dtype=np.int16),
                                      author[max(0, onset-960):]])
        else:
            samples = synthesize(say, stem, number+1)
        if number:
            padding = line_padding(pieces[-1], samples) if kind == 'line' and index > 0 else 31200
            pieces.append(np.zeros(padding, dtype=np.int16))
            cursor += padding
        segments.append({'kind': kind, 'line_index': index, 'text': text,
                         'start': cursor / 48000, 'end': (cursor + len(samples)) / 48000})
        pieces.append(samples)
        cursor += len(samples)
    pieces.append(np.zeros(31200 + 96000, dtype=np.int16))
    master = np.concatenate(pieces)
    sf.write(cache/'narration.wav', master, 48000, subtype='PCM_16')
    timeline = {'poem_sha256': sha(root/'poem.json'), 'audio_sha256': sha(cache/'narration.wav'), 'duration': len(master)/48000, 'method': 'measured_sentence_samples', 'segments': segments, 'voice': {'backend': backend, 'synthetic': True, 'design': design, 'reference_sha256': reference_sha, 'listening': 'not_done'}}
    write_json(cache/'timeline.json', timeline)
    return cache



if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('job')
    run(parser.parse_args().job)
