"""Portable task contracts shared by the local renderer and voice worker."""
import hashlib
import json
import math
import os
from pathlib import Path
import re
import unicodedata
import shutil
import subprocess


BUNDLED_FONT = Path(__file__).resolve().parent.parent / 'assets/fonts/LXGWWenKai-Regular.ttf'


def data_home():
    return Path(os.environ.get('XDG_DATA_HOME', Path.home() / '.local/share')) / 'living-poem'


def read_json(path):
    return json.loads(Path(path).read_text(encoding='utf-8'))


def write_json(path, value):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(path.suffix + '.tmp')
    temporary.write_text(json.dumps(value, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    temporary.replace(path)


def sha(path):
    with Path(path).open('rb') as handle:
        return hashlib.file_digest(handle, 'sha256').hexdigest() if hasattr(hashlib, 'file_digest') else _hash(handle)


def _hash(handle):
    digest = hashlib.sha256()
    for block in iter(lambda: handle.read(1024 * 1024), b''):
        digest.update(block)
    return digest.hexdigest()


def signature(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, ensure_ascii=False).encode()).hexdigest()


def han(text):
    return re.findall(r'[\u3400-\u4dbf\u4e00-\u9fff\U00020000-\U0003134f]', text)


def require(condition, message):
    if not condition:
        raise ValueError(message)


def finite(value):
    return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value)


def probe(path):
    result = subprocess.run(['ffprobe', '-v', 'error', '-show_format', '-show_streams', '-of', 'json', str(path)], capture_output=True, text=True, check=True)
    return json.loads(result.stdout)


def runtime():
    path = Path(os.environ.get('POETRY_RUNTIME', data_home() / 'runtime.json'))
    return read_json(path) if path.is_file() else {}


def validate_poem(poem):
    for key in ('title', 'author', 'dynasty', 'meaning'):
        require(isinstance(poem.get(key), str) and poem[key].strip(), f'缺少 {key}')
    source = poem.get('source', {})
    mode = poem.get('validation_mode', 'textbook')
    require(mode in ('source', 'textbook'), '未知正文使用模式')
    if mode == 'source':
        require(source.get('type') in ('local_library', 'web', 'user') and source.get('citation') and source.get('locator'), '缺少实际采用的正文来源')
    else:
        require(source.get('verified') is True and source.get('citation'), '正文来源尚未核对')
    require(type(poem.get('show_pinyin', True)) is bool, 'show_pinyin 必须为布尔值')
    require(isinstance(poem.get('lines'), list) and len(poem['lines']) > 0, '正文不能为空')
    groups = [(poem['title'], poem.get('title_pinyin', []), poem.get('title_neutral_tone_positions', []))]
    if 'author_pinyin' in poem:
        groups.append((poem['dynasty'] + poem['author'], poem['author_pinyin'], []))
    groups += [(line.get('text', ''), line.get('pinyin', []), line.get('neutral_tone_positions', [])) for line in poem['lines']]
    for text, pinyin, neutral in groups:
        require(han(text), '标题/正文必须含汉字')
        if not poem.get('show_pinyin', True):
            continue
        require(isinstance(pinyin, list) and len(han(text)) == len(pinyin), f'拼音数量不匹配：{text}')
        require(all(isinstance(p, str) and p.strip() and not any(c.isspace() for c in p) for p in pinyin), '每字拼音必须为独立音节')
        require(isinstance(neutral, list) and all(type(i) is int and 0 <= i < len(pinyin) for i in neutral) and len(neutral) == len(set(neutral)), '轻声位置无效')
        tones = {'\u0304', '\u0301', '\u030c', '\u0300'}
        for i, syllable in enumerate(pinyin):
            normalized = unicodedata.normalize('NFD', syllable.lower())
            require(all('a' <= c <= 'z' or c in tones or c == '\u0308' for c in normalized), f'拼音含不合法字符：{syllable}')
            marks = [c for c in normalized if c in tones]
            require((len(marks) == 0 if i in neutral else len(marks) == 1), f'拼音声调标记不正确：{syllable}')
            for j, c in enumerate(normalized):
                if c == '\u0308':
                    require(j > 0 and normalized[j-1] == 'u', f'拼音两点位置不正确：{syllable}')




def validate_poem_review(root):
    root = Path(root)
    poem = read_json(root / 'poem.json')
    if poem.get('validation_mode', 'textbook') == 'source':
        validate_poem(poem)
        return {'status': 'selected', 'mode': 'source', 'source': poem['source']}
    path = root / 'poem-check.json'
    require(path.is_file(), '缺少教材古诗校验记录 poem-check.json')
    review = read_json(path)
    require(review.get('status') == 'pass', '教材古诗校验尚未通过')
    require(review.get('poem_sha256') == sha(root / 'poem.json'), '正文或注音已改变，请重新核验教材版本')
    target = review.get('target', {})
    require(isinstance(target, dict) and isinstance(target.get('version'), str) and target['version'].strip(), '缺少所选教材/用户版本')
    sources = review.get('sources')
    require(isinstance(sources, list) and sources, '缺少实际核对的来源')
    for source in sources:
        require(isinstance(source, dict) and all(isinstance(source.get(key), str) and source[key].strip() for key in ('citation', 'locator', 'checked_on')), '来源须有名称、定位和核对日期')
    checks = review.get('checks', {})
    require(isinstance(checks, dict), '核验项目格式错误')
    for key in ('identity', 'text', 'completeness', 'pinyin', 'meaning'):
        check = checks.get(key, {})
        status = 'not_applicable' if key == 'pinyin' and not poem.get('show_pinyin', True) else 'pass'
        require(isinstance(check, dict) and check.get('status') == status and isinstance(check.get('evidence'), str) and check['evidence'].strip(), f'古诗核验项目未通过或缺少依据：{key}')
    require(review.get('unresolved') == [], '古诗校验仍有未解决项')
    require(isinstance(review.get('differences'), list), '缺少输入差异记录')
    return review


def validate_timeline(root, poem, timeline):
    require(timeline.get('poem_sha256') == sha(root / 'poem.json'), '古诗已改变，请重新配音')
    require(timeline.get('audio_sha256') == sha(root / 'narration.wav'), '音频已改变，请重新对齐')
    duration = timeline.get('duration')
    require(finite(duration) and duration > 0, '音频时长无效')
    previous = 0
    lines = []
    segments = timeline.get('segments', [])
    char_level = any('char_starts' in s for s in segments)
    if char_level:
        require([s.get('kind') for s in segments] == ['title', 'author'] + ['line'] * len(poem['lines']),
                '逐字时间轴须依次覆盖题名、朝代作者和全部正文')
        require(han(segments[0].get('text', '')) == han(poem['title']) and
                han(segments[1].get('text', '')) == han(poem['dynasty'] + poem['author']),
                '逐字时间轴的题名或署名与原文不一致')
    for segment in segments:
        start, end = segment.get('start'), segment.get('end')
        require(finite(start) and finite(end) and 0 <= previous <= start < end <= duration + .001, '时间轴重叠、倒序或越界')
        previous = end
        if char_level:
            starts = segment.get('char_starts')
            require(isinstance(starts, list) and len(starts) == len(han(segment.get('text', ''))) > 0
                    and all(finite(t) and start <= t < end for t in starts)
                    and all(a < b for a, b in zip(starts, starts[1:])),
                    '逐字起音须与汉字一一对应、严格递增且在本段内')
        if segment.get('kind') == 'line':
            index = segment.get('line_index')
            require(isinstance(index, int) and 0 <= index < len(poem['lines']), '诗句序号错误')
            require(segment.get('text') == poem['lines'][index]['text'], '时间轴诗句与原文不一致')
            lines.append(index)
    require(lines == list(range(len(poem['lines']))), '时间轴必须按顺序完整覆盖正文')
    actual = float(probe(root / 'narration.wav')['format']['duration'])
    require(abs(actual - duration) < .05, '时间轴与音频实测时长不一致')


def load_job(job, with_audio=True, still=False):
    root = Path(job).resolve()
    poem, scene = read_json(root / 'poem.json'), read_json(root / 'scene.json')
    validate_poem(poem)
    validate_poem_review(root)
    width, height, fps = scene.get('width'), scene.get('height'), scene.get('fps', 30)
    require(all(isinstance(n, int) and n > 0 and n % 2 == 0 for n in (width, height)), '宽高必须是正偶数')
    require(isinstance(fps, int) and 1 <= fps <= 60, 'fps 必须为 1–60')
    require((root / scene['background']).is_file(), '缺少无字底图')
    changes = scene.get('frame_sequence')
    if not still and 'frame_sequence' in scene:
        require(isinstance(changes, list) and changes, 'frame_sequence 至少需要一张后续动作图')
        previous = 0
        files = {scene['background']}
        for change in changes:
            require(isinstance(change, dict), '动作帧格式错误')
            index = change.get('frame')
            require(type(index) is int and index > previous, '动作帧序号必须递增且大于零')
            file = change.get('file')
            require(isinstance(file, str) and (root / file).is_file(), '缺少动作帧图片')
            files.add(file)
            previous = index
        require(len(files) >= 2, '至少需要两张不同的动作图')
    elif not still:
        require(scene.get('layers'), '缺少局部动态图层，不能把静态海报当动画交付')
    for layer in scene.get('layers', []):
        require((root / layer['file']).is_file(), '缺少图层文件')
        for key in ('position', 'size', 'pivot'):
            require(len(layer[key]) == 2 and all(finite(n) for n in layer[key]), f'{key} 无效')
        require(all(n > 0 for n in layer['size']), '图层尺寸无效')
        require(all(0 <= n <= 1 for n in layer['pivot']), 'pivot 必须在图层内')
        motion = layer['motion']
        require(motion['type'] in ('sway', 'drift', 'event'), '不支持的运动类型')
        for key in ('degrees', 'dx', 'dy', 'offset'):
            require(finite(motion.get(key, 0)), f'{key} 必须是有限数字')
        if motion['type'] == 'sway':
            require(0 < abs(motion.get('degrees', 0)) <= 10, '摆动角度须为非零且不超过10度')
        else:
            require(abs(motion.get('dx', 0)) + abs(motion.get('dy', 0)) > 0, '位移幅度不能为零')
        period = motion.get('duration' if motion['type'] == 'event' else 'period', 0)
        require(finite(period) and period > 0, '运动周期/时长无效')
        if motion['type'] == 'event':
            require(isinstance(motion.get('line'), int) and 0 <= motion['line'] < len(poem['lines']), '事件句索引无效')
            require(isinstance(motion.get('cycles', 1), int) and motion.get('cycles', 1) >= 1, '事件次数必须是正整数')
    for name in ('title', 'author', 'body', 'meaning'):
        box = scene['layout'][name]
        require(len(box) == 4 and all(finite(n) for n in box), f'{name} 布局无效')
        x, y, w, h = box
        require(x >= 0 and y >= 0 and w > 0 and h > 0 and x+w <= 1 and y+h <= 1, '文字区域越界')
    timeline = read_json(root / 'timeline.json') if with_audio else None
    if timeline:
        validate_timeline(root, poem, timeline)
        if changes and not still:
            require(previous / fps < timeline['duration'], '动作帧超出朗诵时长')
    return root, poem, scene, timeline


def input_hashes(root, scene, with_audio=True):
    files = ['poem.json', 'scene.json', scene['background']]
    if read_json(root / 'poem.json').get('validation_mode', 'textbook') == 'textbook':
        files.append('poem-check.json')
    if with_audio:
        files += ['timeline.json', 'narration.wav']
        files += [change['file'] for change in scene.get('frame_sequence', [])]
    files += [layer['file'] for layer in scene.get('layers', [])]
    lettering = scene.get('lettering')
    if lettering:
        files += [lettering['review']] + list(lettering['glyphs'].values())
    result = {file: sha(root / file) for file in dict.fromkeys(files)}
    for name in ('common.py', 'render.py'):
        result['engine:' + name] = sha(Path(__file__).parent / name)
    return result
