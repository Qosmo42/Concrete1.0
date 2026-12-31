"""Choose a scored instrumental passage for a poem and mix it under narration."""
from contextlib import closing
import argparse
import json
import math
from pathlib import Path
import subprocess
import sqlite3
from tempfile import TemporaryDirectory

from common import data_home, probe, read_json, sha, signature

LIBRARY = Path(__file__).resolve().parents[1] / 'assets/music'


def available_tracks():
    tracks = {}
    for folder in (LIBRARY, LIBRARY.parents[1] / 'local/music'):
        path = folder / 'catalog.json'
        if not path.is_file():
            continue
        catalog = read_json(path)
        for entry in catalog['tracks']:
            track = dict(entry, path=folder / entry['file'])
            if not track['path'].is_file():
                continue
            if catalog.get('license'):
                track['license'] = catalog['license'] + ' ' + catalog['license_url']
            tracks[track['id']] = track
    return tracks


def choose(job, tags=(), track_id=None):
    tracks = available_tracks()
    scene = read_json(job / 'scene.json') if job and (job / 'scene.json').exists() else {}
    preference = scene.get('music', {})
    if preference is False and not track_id:
        return None
    preference = preference or {}
    specified = track_id or preference.get('track')
    if specified:
        if specified not in tracks:
            raise ValueError('曲目无可用音源：' + specified)
        return tracks[specified]
    tags = set(tags) | set(preference.get('tags', []))
    poem = read_json(job / 'poem.json') if job and (job / 'poem.json').exists() else {}
    title = poem.get('title', '')
    words = ''.join(line['text'] for line in poem.get('lines', []))
    script = job / 'motion-script.md' if job else None
    setting = poem.get('meaning', '') + (script.read_text() if script and script.exists() else '')
    scores = {}
    for key, track in tracks.items():
        if track.get('automatic', True) is False:
            continue
        score = 0
        for term in set(track['tags']):
            if term in tags or term == title:
                score += 9
            elif term in title or term in words:
                score += 4
            elif term in setting:
                score += 1
        scores[key] = score
    best = max(scores.values())
    pool = [key for key, value in scores.items() if value == best and
            (best or tracks[key].get('neutral'))]
    if not pool:
        raise ValueError('没有适用的舒缓选段')
    # Store one stable decision per job and selection context. Serialize ties across new jobs.
    context = signature([str(job.resolve()) if job else '', title, words, setting, sorted(tags), sorted(pool)])
    directory = data_home()
    directory.mkdir(parents=True, exist_ok=True)
    with closing(sqlite3.connect(directory / 'music-choices.sqlite3', timeout=15)) as db, db:
        db.execute('BEGIN IMMEDIATE')
        db.execute('CREATE TABLE IF NOT EXISTS choices (context TEXT UNIQUE, track TEXT NOT NULL)')
        saved = db.execute('SELECT track FROM choices WHERE context=?', (context,)).fetchone()
        if saved:
            return tracks[saved[0]]
        used = dict(db.execute('SELECT track, MAX(rowid) FROM choices GROUP BY track'))
        key = min(pool, key=lambda k: (used.get(k, 0), signature([context, k])))
        db.execute('INSERT INTO choices VALUES (?, ?)', (context, key))
    return tracks[key]


def fingerprint(track):
    return {'track': track['id'], 'excerpt': track['excerpt_seconds'],
            'file': sha(track['path']), 'window': track.get('window'),
            'preleveled': track.get('preleveled', False), 'continuation': track.get('continuation_seconds'),
            'engine': sha(Path(__file__))} if track else {'enabled': False}


def mix(video, narration, output, track):
    duration = float(probe(narration)['format']['duration'])
    music = track['path']
    seconds = float(probe(music)['format']['duration'])
    fade = min(1.5, duration / 3)
    intro = min(.30, duration / 4)
    source = '[2:a]'
    filters = []
    if 'window' in track:
        start, end = track['window']
        filters.append(f'{source}atrim=start={start}:end={end},asetpts=PTS-STARTPTS[cut]')
        seconds = end - start
        source = '[cut]'
    if duration > seconds:
        copies = math.ceil((duration-.85)/(seconds-.85))
        filters.append(f'{source}asplit={copies}' + ''.join(f'[m{i}]' for i in range(copies)))
        source = '[m0]'
        for i in range(1, copies):
            filters.append(f'{source}[m{i}]acrossfade=d=0.85:c1=tri:c2=tri[join{i}]')
            source = f'[join{i}]'
    # Curated stems already carry their phrase-level gain. Keep narration ducking for both paths.
    normalize = '' if track.get('preleveled') else 'loudnorm=I=-31:TP=-7:LRA=8,'
    filters.extend([
        '[1:a]loudnorm=I=-18:TP=-3:LRA=8,aresample=48000,asplit=2[voice][control];[control]asetnsamples=n=960:p=1,apad=pad_dur=4[key]',
        f'{source}atrim=duration={duration},{normalize}aresample=48000,'
        f'afade=t=in:d={intro},afade=t=out:st={duration-fade}:d={fade},asetnsamples=n=960:p=0[music]',
        '[music][key]sidechaincompress=threshold=0.025:ratio=3:attack=55:release=600:mix=0.7[bed]',
        '[voice][bed]amix=duration=first:normalize=0,alimiter=limit=0.85:level=0:latency=1[a]',
    ])
    license_line = f"许可 {track['license']}\n" if track.get('license') else ''
    spans = [track['excerpt_seconds']]
    if track.get('continuation_seconds'):
        spans.append(track['continuation_seconds'])
    ranges = '、'.join(f'{start}–{end} 秒' for start, end in spans)
    credit = (
        f"{track['title']} — {track['artist']}.\n"
        f"来源 {track['source']}\n"
        f"{license_line}"
        f"修改 原曲 {ranges}节选、"
        "按成片裁切、音量调整、淡入淡出与朗诵混音。"
    )
    credit_file = output.with_suffix('.credits.txt')
    if output.exists() or credit_file.exists():
        raise FileExistsError('输出或署名文件已存在，请指定新文件名')
    with TemporaryDirectory(dir=output.parent) as temp:
        encoded = Path(temp) / 'mix.mp4'
        subprocess.run(
            ['ffmpeg', '-v', 'error', '-n', '-i', str(video), '-i', str(narration), '-i', str(music),
             '-filter_complex', ';'.join(filters), '-map', '0:v:0', '-map', '[a]',
             '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-t', str(duration),
             '-metadata', 'comment=' + credit.replace('\n', ' '), '-movflags', '+faststart', str(encoded)],
            check=True,
        )
        with credit_file.open('x', encoding='utf-8') as handle:
            try:
                handle.write(credit + '\n')
                handle.flush()
                output.hardlink_to(encoded)
            except BaseException:
                credit_file.unlink(missing_ok=True)
                raise
    return {'track': track['id'], 'output': str(output), 'credits': str(credit_file)}


def main():
    tracks = available_tracks()
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('video', type=Path)
    parser.add_argument('narration', type=Path)
    parser.add_argument('output', type=Path)
    parser.add_argument('--tag', action='append', default=[])
    parser.add_argument('--track', choices=sorted(tracks))
    parser.add_argument('--job', type=Path, help='含诗文和动作剧本的任务目录，默认从干声目录读取')
    args = parser.parse_args()
    track = choose(args.job or args.narration.parent, args.tag, args.track)
    if track is None:
        parser.exit(message='任务已指定无配乐，使用原干声版。\n')
    print(json.dumps(mix(args.video, args.narration, args.output, track), ensure_ascii=False))


if __name__ == '__main__':
    main()
