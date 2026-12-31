"""Validate exposure tracks and composite a continuous, unlettered PNG sequence."""
import argparse
import json
import math
from pathlib import Path

from PIL import Image

from common import read_json, require, sha, validate_timeline


def plan_exposures(fps, duration, max_hold=1.5):
    """Return the minimum exposure budget and suggested frame boundaries."""
    require(type(fps) is int and 1 <= fps <= 60, 'fps 必须为 1–60')
    require(math.isfinite(duration) and duration > 0, '朗诵时长须为正数')
    require(math.isfinite(max_hold) and max_hold > 0, '停留上限须为正数')
    output_frames = math.ceil(duration * fps)
    hold_frames = math.floor(max_hold * fps)
    require(hold_frames >= 1, '停留上限至少须容纳一帧')
    minimum = (output_frames + hold_frames - 1) // hold_frames
    pose_budget = min(output_frames, max(16, minimum))
    return {
        'fps': fps,
        'duration_seconds': duration,
        'output_frames': output_frames,
        'max_hold_frames': hold_frames,
        'minimum_exposures': minimum,
        'main_sequence_pose_budget': pose_budget,
        'suggested_start_frames': [i * output_frames // pose_budget for i in range(pose_budget)],
    }


def validate_tracks(tracks, fps, duration, max_hold, identity=lambda file: file):
    """Check the first frame, each hold, and the final hold to the audio end."""
    require(isinstance(tracks, dict) and tracks, '曝光表至少需要一个主体')
    for name, events in tracks.items():
        require(isinstance(events, list) and events and events[0].get('frame') == 0,
                f'{name} 必须从第 0 帧开始')
        previous = -1
        run_start = 0
        last_file = None
        for event in events:
            frame, file = event['frame'], event['file']
            require(type(frame) is int and previous < frame < duration * fps,
                    f'{name} 帧号必须递增且在朗诵时长内')
            file = identity(file)
            if file != last_file:
                check_hold(name, run_start, frame / fps, fps, max_hold)
                run_start = frame
                last_file = file
            previous = frame
        check_hold(name, run_start, duration, fps, max_hold)


def check_hold(name, start, end, fps, max_hold):
    start_time = start / fps
    elapsed = end - start_time
    require(elapsed <= max_hold + 1e-8,
            f'{name} {start_time:.2f}–{end:.2f}s 同一姿态停留 {elapsed:.2f}s，超过 {max_hold:g}s')


def pose_path(job, file):
    path = (job / file).resolve()
    require(path.is_relative_to(job) and path.is_file(), f'动作图须位于任务目录内：{file}')
    return path


def open_pose(job, event):
    path = pose_path(job, event['file'])
    with Image.open(path) as image:
        pose = image.convert('RGBA')
    at = event.get('at', [0, 0])
    require(isinstance(at, list) and len(at) == 2 and all(type(p) is int for p in at),
            'at 须为两个整数像素坐标')
    return pose, tuple(at)


def render_sequence(job, exposure, output, max_hold=1.5):
    job = job.resolve()
    scene = read_json(job / 'scene.json')
    timeline = read_json(job / 'timeline.json')
    validate_timeline(job, read_json(job / 'poem.json'), timeline)
    fps, duration = scene.get('fps', 30), timeline['duration']
    require(type(fps) is int and 1 <= fps <= 60, 'fps 必须为 1–60')
    require(math.isfinite(max_hold) and max_hold > 0, '停留上限须为正数')
    plan = read_json(exposure)
    count = math.ceil(duration * fps)
    digests = {}

    def identity(file):
        path = pose_path(job, file)
        if path not in digests:
            digests[path] = sha(path)
        return digests[path]

    shots = plan.get('shots')
    if 'shots' in plan:
        require('tracks' not in plan and isinstance(shots, list) and shots,
                '分镜曝光表须使用非空 shots，且不与全局 tracks 混用')
    else:
        shots = [{'frame': 0, 'background': scene['background'], 'tracks': plan['tracks']}]
    starts = [shot['frame'] for shot in shots]
    require(all(type(frame) is int for frame in starts) and starts[0] == 0 and
            all(a < b for a, b in zip(starts, starts[1:] + [count])),
            '分镜须从第 0 帧开始，按帧号递增且位于成片时长内')
    size = (scene['width'], scene['height'])
    prepared = []
    for shot, start, end in zip(shots, starts, starts[1:] + [count]):
        tracks = shot['tracks']
        shot_duration = min(end - start, duration * fps - start) / fps
        if tracks or 'shots' not in plan:
            validate_tracks(tracks, fps, shot_duration, max_hold, identity)
        require(isinstance(tracks, dict), '分镜 tracks 须为对象')
        cues = [{event['frame']: open_pose(job, event) for event in events}
                for events in tracks.values()]
        background_path = (pose_path(job, shot['background']) if 'shots' in plan
                           else job / shot['background'])
        with Image.open(background_path) as source:
            background = source.convert('RGBA').resize(size, Image.Resampling.LANCZOS)
        prepared.append((start, end, background, cues))

    output.mkdir(parents=True, exist_ok=False)
    for start, end, background, cues in prepared:
        active = [None] * len(cues)
        for frame_number in range(start, end):
            frame = background.copy()
            for index, track in enumerate(cues):
                local = frame_number - start
                if local in track:
                    active[index] = track[local]
                pose, at = active[index]
                frame.alpha_composite(pose, at)
            frame.convert('RGB').save(output / f'frame-{frame_number:06d}.png', compress_level=1)
    return count


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('job', type=Path)
    parser.add_argument('exposure', type=Path, nargs='?')
    parser.add_argument('output', type=Path, nargs='?')
    parser.add_argument('--plan', action='store_true', help='只计算曝光预算和建议起始帧')
    parser.add_argument('--max-hold', type=float, default=1.5)
    args = parser.parse_args()
    if args.plan:
        if args.exposure or args.output:
            parser.error('--plan 只需要 JOB')
        scene = read_json(args.job / 'scene.json')
        timeline = read_json(args.job / 'timeline.json')
        plan = plan_exposures(scene.get('fps', 30), timeline['duration'], args.max_hold)
        print(json.dumps(plan, ensure_ascii=False, indent=2))
        return
    if args.exposure is None or args.output is None:
        parser.error('生成序列帧需要 EXPOSURE 和 OUTPUT')
    count = render_sequence(args.job, args.exposure, args.output, args.max_hold)
    print(f'已输出 {count} 张无字序列帧')


if __name__ == '__main__':
    main()
