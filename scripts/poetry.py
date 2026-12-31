#!/usr/bin/env python3
"""Public CLI. The agent supplies checked poem data and Codex-generated artwork."""
import argparse
import json
import os
from pathlib import Path
import subprocess
import sys
from common import read_json, write_json, sha, require, probe, validate_poem_review


def verify(job):
    from render import Painter
    import music
    painter = Painter(job)
    root = painter.root
    manifest = read_json(root/'outputs/current.json')
    require(manifest['inputs'] == painter.fingerprint(music.choose(root)), '输入或引擎已改变，请重新渲染')
    video = root/manifest['video']
    require(manifest['video_sha256'] == sha(video), '视频已改变')
    info = probe(video)
    videos = [s for s in info['streams'] if s['codec_type'] == 'video']
    audios = [s for s in info['streams'] if s['codec_type'] == 'audio']
    require(len(videos) == 1 and len(audios) == 1, '必须包含一个视频流与一个音频流')
    require(not any(s['codec_type'] == 'subtitle' for s in info['streams']), '不应有重复字幕轨')
    require(videos[0]['width'] == painter.w and videos[0]['height'] == painter.h, '画幅错误')
    duration = float(info['format']['duration'])
    require(abs(duration-painter.timeline['duration']) < .15, '视频与朗读时长不一致')
    subprocess.run(['ffmpeg', '-hide_banner', '-v', 'error', '-xerror', '-i', str(video), '-f', 'null', '-'], check=True, capture_output=True)
    result = {'engineering': 'pass', 'video_sha256': sha(video), 'duration': duration, 'visual': 'not_done', 'listening': 'not_done', 'continuous_playback': 'not_done'}
    write_json(video.parent/'verification.json', result)
    return result


def check_fixed_regions(video, regions, width, height):
    import numpy as np
    require(isinstance(regions, list) and regions, '固定机位须选择动作主体附近的静止背景区域')
    for region in regions:
        x, y, w, h = region
        require(all(type(v) is int for v in region) and min(x, y) >= 0 and min(w, h) >= 16
                and x+w <= width and y+h <= height, '静区必须是画内至少 16×16 像素的矩形')
        cmd = ['ffmpeg', '-v', 'error', '-xerror', '-i', str(video), '-vf',
               f'format=rgb24,crop={w}:{h}:{x}:{y}', '-an', '-fps_mode', 'passthrough',
               '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']
        with subprocess.Popen(cmd, stdout=subprocess.PIPE) as proc:
            prev = None
            index = 0
            try:
                while data := proc.stdout.read(w*h*3):
                    require(len(data) == w*h*3, '静区帧解码不完整')
                    current = np.frombuffer(data, dtype=np.uint8).astype(np.int16)
                    if prev is not None:
                        diff = float(np.abs(current-prev).mean())
                        require(diff <= 5, f'静止背景跳变：区域 {region}，帧 {index}，平均像素差 {diff:.2f}')
                    prev = current
                    index += 1
                require(proc.wait() == 0 and index > 1, '静区视频解码失败')
            finally:
                if proc.poll() is None:
                    proc.kill()


def check_motion_script(root, motion):
    script = root/'motion-script.md'
    require(script.is_file(), '缺少按原画编写的 motion-script.md')
    require(motion.get('script_sha256') == sha(script), '剧本与验收记录不匹配')
    section = []
    in_inventory = False
    for line in script.read_text(encoding='utf-8').splitlines():
        if line.startswith('#'):
            in_inventory = line.strip() == '## 画面对象'
        elif in_inventory and line.startswith('- '):
            section.append(line[2:].split('｜', 1))
    require(section and all(len(row) == 2 and all(v.strip() for v in row) for row in section),
            '剧本须逐项记录画面对象及动作或静止依据')
    names = [row[0].strip() for row in section]
    require(len(names) == len(set(names)), '画面对象名称重复')
    evidence = motion.get('object_review')
    require(isinstance(evidence, dict) and set(evidence) == set(names)
            and all(isinstance(v, str) and v.strip() for v in evidence.values()),
            '须对照当前剧本逐项记录成片中的动作结果或静止依据')


def check_art(job):
    root = Path(job).resolve()
    require((root/'art-review.json').is_file(), '缺少原画合理性记录 art-review.json，请先查看原画')
    review = read_json(root/'art-review.json')
    name = review.get('image')
    require(isinstance(name, str) and name and not Path(name).is_absolute(), '原画须用任务内相对路径')
    image = (root/name).resolve()
    require(root in image.parents and image.is_file(), '缺少任务原画')
    require(review.get('status') == 'pass' and review.get('image_sha256') == sha(image)
            and review.get('poem_sha256') == sha(root/'poem.json'), '原画或诗文已更换，请重新看图核验')
    checks = review.get('checks')
    require(isinstance(checks, dict) and all(isinstance(checks.get(k), str) and checks[k].strip()
            for k in ('style', 'setting', 'support', 'interaction')), '缺少画风、时令、支撑或交互的看图记录')
    return review


def finalize(job, external_video=None):
    root = Path(job).resolve()
    manifest = {} if external_video else read_json(root/'outputs/current.json')
    video = Path(external_video).resolve() if external_video else root/manifest['video']
    if (root/'timeline.json').is_file():
        from voice import narrator_for_scene
        voice = read_json(root/'timeline.json').get('voice', {})
        if voice.get('narrator') or voice.get('synthetic'):
            require(voice.get('narrator') == narrator_for_scene(read_json(root/'scene.json')),
                    '当前出镜儿童与配音记录不匹配，请重新生成朗读')
    if external_video:
        scene = read_json(root/'scene.json')
        video_hash = sha(video)
        validate_poem_review(root)
        info = probe(video)
        videos = [s for s in info['streams'] if s['codec_type'] == 'video']
        audios = [s for s in info['streams'] if s['codec_type'] == 'audio']
        require(len(videos) == len(audios) == 1 and
                (videos[0]['width'], videos[0]['height']) == (scene['width'], scene['height']),
                '定制成片音视频轨或画幅错误')
        subprocess.run(['ffmpeg', '-v', 'error', '-xerror', '-i', str(video), '-f', 'null', '-'], check=True)
    else:
        video_hash = verify(job)['video_sha256']
    review = read_json(root/'review.json')
    expected = {'video': video_hash, 'poem': sha(root/'poem.json'), 'scene': sha(root/'scene.json'), 'audio': sha(root/'narration.wav')}
    require(review.get('sha256') == expected, '验收记录与当前文件不匹配')
    for name in ('visual', 'listening', 'continuous_playback', 'text'):
        require(review.get(name, {}).get('status') == 'pass' and review[name].get('evidence'), f'{name} 尚未验收')
    text_review = review['text']
    poem = read_json(root/'poem.json')
    for name in ('title_author', 'poem_characters_punctuation', 'pinyin_tones_alignment', 'meaning'):
        status = 'not_applicable' if name == 'pinyin_tones_alignment' and not poem.get('show_pinyin', True) else 'pass'
        require(text_review.get('checks', {}).get(name) == status, f'成品文字逐项检查未通过：{name}')
    motion = review.get('motion', {})
    for item in ('image_detail', 'support_points', 'action_response', 'environment'):
        require(isinstance(motion.get(item), str) and motion[item].strip(), f'缺少动作验收依据：{item}')
    check_motion_script(root, motion)
    if motion.get('camera') == 'fixed':
        scene = read_json(root/'scene.json')
        check_fixed_regions(video, motion.get('fixed_regions'), scene['width'], scene['height'])
    else:
        require(motion.get('camera') == 'moving_or_cut' and motion.get('shot_evidence'),
                '须说明实际运镜或切镜位置及镜内稳定性复核结果')
    art_review = check_art(root)
    receipt = {'art_review': art_review, 'status': 'complete', 'video': str(video) if external_video else manifest['video'],
               'sha256': expected, 'review': review}
    if 'cover' in manifest:
        receipt['cover'] = manifest['cover']
    (root/'outputs').mkdir(exist_ok=True)
    write_json(root/'outputs/receipt.json', receipt)
    return receipt


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('command', choices=['doctor', 'check', 'check-art', 'voice', 'poster', 'preview', 'render', 'verify', 'finalize'])
    parser.add_argument('job', nargs='?')
    parser.add_argument('--video', help='finalize 时检查的实际定制成片路径')
    args = parser.parse_args()
    if args.video and args.command != 'finalize':
        parser.error('--video 仅用于 finalize')
    from setup import setup
    if args.command == 'doctor':
        return 0 if setup(check=True) else 1
    require(args.job, '请提供任务目录')
    if args.command == 'voice':
        validate_poem_review(Path(args.job).resolve())
        check_art(args.job)
        python = setup(quiet=True)['voice_python']
        return subprocess.run([python, str(Path(__file__).with_name('voice.py')), args.job]).returncode
    if args.command != 'check-art':
        if args.command in ('poster', 'preview', 'render'):
            check_art(args.job)
        poster = args.command == 'poster'
        renderer = setup(render_only=not poster, poster=poster, quiet=True)['render_python']
        if Path(sys.executable).absolute() != Path(renderer):
            os.execv(renderer, [renderer, *sys.argv])
    if args.command == 'check':
        from render import Painter
        painter = Painter(args.job)
        result = {'valid': True, 'lines': len(painter.poem['lines']), 'duration': painter.timeline['duration'], 'semantic_and_listening_review': 'required'}
    elif args.command == 'check-art':
        result = check_art(args.job)
    elif args.command in ('poster', 'preview', 'render'):
        import render
        result = getattr(render, args.command)(args.job)
    elif args.command == 'verify':
        result = verify(args.job)
    else:
        result = finalize(args.job, args.video)
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return 0


if __name__ == '__main__':
    try:
        sys.exit(main())
    except (ValueError, RuntimeError, OSError, KeyError, subprocess.SubprocessError) as error:
        print(f'未完成：{error}', file=sys.stderr)
        sys.exit(1)
