"""Deterministic text and local layer motion; never redraw source artwork."""
from bisect import bisect_right
import math
import os
import json
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
import music
from PIL import Image, ImageDraw, ImageFont
from fontTools.ttLib import TTFont
from common import BUNDLED_FONT, load_job, require, runtime, input_hashes, signature, write_json, sha, han


def intersects(a, b):
    return a[0] < b[2] and a[2] > b[0] and a[1] < b[3] and a[3] > b[1]


PINYIN_FONT = BUNDLED_FONT.with_name('OpenMono-Regular.ttf')


class Painter:
    def __init__(self, job, still=False):
        self.still = still
        self.root, self.poem, self.scene, self.timeline = load_job(job, with_audio=not still, still=still)
        if still:
            self.timeline = {'segments': [], 'duration': 0}
        self.show_pinyin = self.poem.get('show_pinyin', True)
        self.w, self.h = self.scene['width'], self.scene['height']
        default_font = str(BUNDLED_FONT) if BUNDLED_FONT.is_file() else None
        self.font_path = os.environ.get('POETRY_FONT') or default_font or runtime().get('font')
        require(self.font_path and Path(self.font_path).is_file(), '缺少中文字体；请运行 setup')
        font_file = Path(self.font_path)
        self.font_index = 0
        if font_file.suffix.lower() in {'.ttc', '.otc'}:
            self.font_index = int(self.scene.get('font_index', 6 if font_file.name == 'Songti.ttc' else 0))
        font = TTFont(self.font_path, fontNumber=self.font_index)
        coverage = font.getBestCmap()
        text = self.poem['title'] + self.poem['author'] + self.poem['dynasty'] + self.poem['meaning'] + '【释义】《》〔〕'
        text += ''.join(line['text'] for line in self.poem['lines'])
        self.pinyin_path = self.font_path
        if self.show_pinyin and font_file == BUNDLED_FONT:
            self.pinyin_path = str(PINYIN_FONT)
        missing = {c for c in text if not c.isspace() and ord(c) not in coverage}
        font.close()
        if self.show_pinyin:
            text = ''.join(''.join(line['pinyin']) for line in self.poem['lines']) + ''.join(self.poem['title_pinyin'])
            text += ''.join(self.poem.get('author_pinyin', []))
            with TTFont(self.pinyin_path, fontNumber=self.font_index) as phonetic:
                coverage = phonetic.getBestCmap()
                missing.update(c for c in text if not c.isspace() and ord(c) not in coverage)
        require(not missing, '字体缺字：' + ''.join(sorted(missing)))
        self.glyphs = self.load_lettering()
        changes = [] if still else self.scene.get('frame_sequence', [])
        self.frame_indices = [0] + [change['frame'] for change in changes]
        self.frame_files = [self.scene['background']] + [change['file'] for change in changes]
        self.current_file = self.frame_files[0]
        self.background = self.load_background(self.current_file)
        self.boxes = {key: [round(v * (self.w if i%2 == 0 else self.h)) for i, v in enumerate(box)] for key, box in self.scene['layout'].items()}
        self.layers = []
        for spec in self.scene.get('layers', []):
            sprite = Image.open(self.root/spec['file']).convert('RGBA')
            alpha = sprite.getchannel('A')
            low, high = alpha.getextrema()
            require(low < 255 and high > 0, '图层必须含透明背景及可见内容')
            sw, sh = [max(1, round(v*n)) for v, n in zip(spec['size'], (self.w, self.h))]
            sprite = sprite.resize((sw, sh), Image.Resampling.LANCZOS)
            x, y = [v*n for v, n in zip(spec['position'], (self.w, self.h))]
            px, py = spec['pivot'][0]*sw, spec['pivot'][1]*sh
            radius = max(math.hypot(cx-px, cy-py) for cx in (0, sw) for cy in (0, sh))
            motion = spec['motion']
            if motion['type'] == 'sway':
                margin = radius*math.radians(abs(motion['degrees']))+2
                bounds = [x-margin, y-margin, x+sw+margin, y+sh+margin]
            else:
                dx, dy = abs(motion.get('dx', 0))*self.w, abs(motion.get('dy', 0))*self.h
                bounds = [x-dx, y-dy, x+sw+dx, y+sh+dy]
            require(bounds[0] >= 0 and bounds[1] >= 0 and bounds[2] <= self.w and bounds[3] <= self.h, '图层运动会越出画布')
            for box in self.boxes.values():
                bx, by, bw, bh = box
                require(not intersects(bounds, [bx, by, bx+bw, by+bh]), '动态图层运动包络侵入文字区')
            side = math.ceil(radius*2+4)
            plate = Image.new('RGBA', (side, side))
            plate.alpha_composite(sprite, (round(side/2-px), round(side/2-py)))
            self.layers.append((spec, plate, x+px-side/2, y+py-side/2))
        self.byline = f"〔{self.poem['dynasty']}〕 {self.poem['author']}"
        self.byline_pinyin = self.poem.get('author_pinyin', []) if self.show_pinyin else []
        self.onsets = {}
        for segment in self.timeline['segments']:
            if 'char_starts' in segment:
                key = segment['line_index'] if segment['kind'] == 'line' else segment['kind']
                text = self.byline if key == 'author' else ('《'+self.poem['title']+'》' if key == 'title' else segment['text'])
                indices = [i for i, char in enumerate(text) if han(char)]
                starts = segment['char_starts']
                self.onsets[key] = list(zip(indices, starts, starts[1:] + [segment['end']]))
        self.fonts = {}
        self.text_layers = {-1: self.text_layer(check_spacing=True)}
        if not (still or self.onsets):
            for index in ('title', 'author', *range(len(self.poem['lines']))):
                self.text_layers[index] = self.text_layer(index)

    def load_background(self, file):
        with Image.open(self.root / file) as source:
            require(abs(source.width/source.height-self.w/self.h) < .03, f'底图与画布比例不一致：{file}')
            return source.convert('RGBA').resize((self.w, self.h), Image.Resampling.LANCZOS)

    def load_lettering(self):
        spec = self.scene.get('lettering')
        if not spec:
            return {}
        style = spec.get('style')
        require(style in {f'F{i}' for i in range(41, 51)}, '手写样式只支持 F41–F50')
        glyph_paths = spec.get('glyphs')
        require(isinstance(glyph_paths, dict), '手写样式需要逐字图层')
        characters = set(han(self.poem['title'] + ''.join(line['text'] for line in self.poem['lines'])))
        require(set(glyph_paths) == characters, '手写图层必须覆盖诗名和正文的每个不同汉字')
        review_path = (self.root / spec['review']).resolve()
        require(review_path.is_relative_to(self.root) and review_path.is_file(), '手写字核验记录必须在任务目录内')
        review = json.loads(review_path.read_text(encoding='utf-8'))
        require(review.get('status') == 'pass' and review.get('style') == style, '手写字视觉核对未通过')
        require(review.get('poem_sha256') == sha(self.root / 'poem.json'), '古诗已更改，请重新核对手写字')
        entries = review.get('glyphs', {})
        require(set(entries) == characters, '缺少逐字手写核对记录')
        result = {}
        for char, file in glyph_paths.items():
            path = (self.root / file).resolve()
            require(path.is_relative_to(self.root) and path.suffix.lower() == '.png' and path.is_file(), '手写图层须为任务内 PNG')
            entry = entries[char]
            require(isinstance(entry, dict) and entry.get('sha256') == sha(path) and entry.get('status') == 'pass' and entry.get('evidence'), f'手写字 {char} 未核对或已更改')
            image = Image.open(path).convert('RGBA')
            alpha = image.getchannel('A')
            lo, hi = alpha.getextrema()
            require(lo < 255 and hi > 0, f'手写字 {char} 必须为透明图层')
            bounds = alpha.point(lambda a: 255 if a >= 12 else 0).getbbox()
            require(bounds, f'手写字 {char} 为空')
            result[char] = alpha.crop(bounds)
        return result

    def draw_glyph(self, image, char, cx, cy, size, colour):
        mask = self.glyphs[char].copy()
        mask.thumbnail((round(size * .90), round(size * .95)), Image.Resampling.LANCZOS)
        ink = Image.new('RGBA', mask.size, colour)
        ink.putalpha(mask)
        image.alpha_composite(ink, (round(cx-mask.width/2), round(cy)))

    def font(self, size, *, pinyin=False):
        size = max(1, int(size))
        path = self.pinyin_path if pinyin else self.font_path
        key = (path, size)
        if key not in self.fonts:
            self.fonts[key] = ImageFont.truetype(path, size, index=self.font_index)
        return self.fonts[key]

    def ruby(self, draw, text, pinyin, box, colour, title=False, highlighted=(), jump=None):
        x, y, w, h = box
        count = len(text)
        size = min(w/(count+1), h/(2.0 if self.show_pinyin else 1.5), self.w*(.058 if title else .046))
        require(size >= self.w*.016, '字号过小，需重新分页或排版')
        main, ruby = self.font(size), self.font(size*.36, pinyin=True)
        step = size*1.18
        while step*count > w:
            size -= 1
            main, ruby, step = self.font(size), self.font(size*.36, pinyin=True), size*1.18
        start = x+(w-step*count)/2+step/2
        text_y = y+h*(.42 if self.show_pinyin else .30)
        # Share a baseline so punctuation retains its position within the em square.
        baseline = text_y - main.getbbox('国', anchor='ms')[1]
        pi = 0
        for i, char in enumerate(text):
            ink = '#b3674e' if i in highlighted else colour
            if char in '《》':
                ink = '#493b34'
            lift = self.lift(size, i, jump)
            cx = start+i*step
            if self.show_pinyin and han(char):
                syllable = pinyin[pi]
                require(draw.textlength(syllable, font=ruby) < step, '拼音超出字槽')
                draw.text((cx, y+h*.18-lift), syllable, font=ruby, anchor='mt', fill='#817167' if ink == '#493b34' else ink)
                pi += 1
            if char in self.glyphs:
                self.draw_glyph(draw._image, char, cx, text_y-lift, size, ink)
            else:
                draw.text((cx, baseline-lift), char, font=main, anchor='ms', fill=ink)

    def paragraph(self, draw, text, box, max_size, colour):
        x, y, w, h = box
        for size in range(max_size, max(5, int(self.w*.014)) - 1, -1):
            font, rows, current = self.font(size), [], ''
            for c in text:
                if c == '\n' or (current and draw.textlength(current+c, font=font) > w):
                    rows.append(current)
                    current = '' if c == '\n' else c
                else:
                    current += c
            if current:
                rows.append(current)
            if len(rows)*size*1.5 <= h:
                for i, row in enumerate(rows):
                    draw.text((x+w/2, y+i*size*1.5), row, font=font, anchor='mt', fill=colour)
                return
        raise ValueError('文本超出版面，请调整布局，不得删减正文')

    @staticmethod
    def lift(size, index, jump):
        return round(size * .16 * jump[1]) if jump and index == jump[0] else 0

    def draw_byline(self, draw, highlighted, jump):
        x, y, w, h = self.boxes['author']
        for size in range(round(self.w*.032), max(5, int(self.w*.014))-1, -1):
            font = self.font(size)
            ruby = self.font(size*.34, pinyin=True)
            left, top, right, bottom = font.getbbox(self.byline, anchor='ls')
            ruby_h = max((ruby.getbbox(p, anchor='lt')[3] for p in self.byline_pinyin), default=0)
            height = bottom-top + (ruby_h + round(size*.15) if ruby_h else 0)
            if right-left <= w and height <= h and all(ruby.getlength(p) < size for p in self.byline_pinyin):
                break
        else:
            raise ValueError('署名须同行显示，请加宽或加高署名区')
        ink_left, _, ink_right, _ = font.getmask(self.byline).getbbox()
        origin = x+(w-ink_right-ink_left)/2-left
        baseline = y+(h+height)/2-bottom
        pi = 0
        for i, char in enumerate(self.byline):
            pos = origin + font.getlength(self.byline[:i])
            ink = '#b3674e' if i in highlighted else '#493b34'
            lift = self.lift(size, i, jump)
            draw.text((pos, baseline-lift), char, font=font, anchor='ls', fill=ink)
            if self.byline_pinyin and han(char):
                draw.text((pos+font.getlength(char)/2, y+(h-height)/2-lift), self.byline_pinyin[pi],
                          font=ruby, anchor='mt', fill='#817167' if i not in highlighted else ink)
                pi += 1
        return ruby_h or ruby.getbbox('ā', anchor='lt')[3], size

    def reading(self, time):
        highlighted, jumps = {}, {}
        for key, entries in self.onsets.items():
            highlighted[key] = set()
            for index, start, end in entries:
                if time < start:
                    break
                highlighted[key].add(index)
                duration = min(.32, end-start)
                if time-start < duration:
                    jumps[key] = (index, math.sin(math.pi*(time-start)/duration))
                if isinstance(key, int):
                    text = self.poem['lines'][key]['text']
                    if index+1 < len(text) and not han(text[index+1]):
                        highlighted[key].add(index+1)
        return highlighted, jumps

    def text_layer(self, active=-1, highlighted=None, jumps=None, check_spacing=False):
        image = Image.new('RGBA', (self.w, self.h))
        draw = ImageDraw.Draw(image)
        normal, highlight = '#493b34', '#b3674e'
        highlighted, jumps = highlighted or {}, jumps or {}
        self.ruby(draw, '《'+self.poem['title']+'》', self.poem.get('title_pinyin', []), self.boxes['title'],
                  highlight if active == 'title' else normal, title=True,
                  highlighted=highlighted.get('title', ()), jump=jumps.get('title'))
        if check_spacing:
            title_bottom = image.getbbox()[3]
            byline = Image.new('RGBA', image.size)
        author_indices = [i for i, char in enumerate(self.byline) if han(char)] if active == 'author' else highlighted.get('author', ())
        gap, size = self.draw_byline(ImageDraw.Draw(byline) if check_spacing else draw, author_indices, jumps.get('author'))
        x, y, w, h = self.boxes['body']
        row_h = h/len(self.poem['lines'])
        if check_spacing:
            body = Image.new('RGBA', image.size)
            draw = ImageDraw.Draw(body)
        for i, line in enumerate(self.poem['lines']):
            self.ruby(draw, line['text'], line.get('pinyin', []), [x, y+i*row_h, w, row_h*.84],
                      highlight if i == active else normal, highlighted=highlighted.get(i, ()), jump=jumps.get(i))
        if check_spacing:
            _, top, _, bottom = byline.getbbox()
            upper = top-title_bottom
            lower = body.getbbox()[1]-bottom
            if self.onsets:
                upper -= round(.16*size)
                lower -= round(.16*self.w*.046)
            require(min(upper, lower) >= gap, f'署名净空不足：上 {upper}px，下 {lower}px，至少 {gap}px')
            image.alpha_composite(byline)
            image.alpha_composite(body)
            draw = ImageDraw.Draw(image)
        self.paragraph(draw, '【释义】\n'+self.poem['meaning'], self.boxes['meaning'], round(self.w*.022), '#65564c')
        return image

    def frame(self, time):
        index = math.floor(time * self.scene.get('fps', 30) + 1e-9)
        file = self.frame_files[max(0, bisect_right(self.frame_indices, index) - 1)]
        if file != self.current_file:
            self.background = self.load_background(file)
            self.current_file = file
        frame = self.background.copy()
        for spec, plate, x, y in self.layers:
            motion = spec['motion']
            angle, dx, dy = 0, 0, 0
            if motion['type'] == 'sway':
                angle = motion['degrees']*math.sin(time*math.tau/motion['period'])
            else:
                if motion['type'] == 'event' and self.still:
                    factor = 0
                elif motion['type'] == 'event':
                    segment = next(s for s in self.timeline['segments'] if s['kind'] == 'line' and s['line_index'] == motion['line'])
                    progress = (time-segment['start']-motion.get('offset', 0))/motion['duration']
                    factor = math.sin(math.pi*progress*motion.get('cycles', 1))**2 if 0 < progress < 1 else 0
                else:
                    factor = math.sin(time*math.tau/motion['period'])
                dx, dy = motion.get('dx', 0)*self.w*factor, motion.get('dy', 0)*self.h*factor
            sprite = plate.rotate(angle, resample=Image.Resampling.BICUBIC) if angle else plate
            frame.alpha_composite(sprite, (round(x+dx), round(y+dy)))
        if self.onsets:
            highlighted, jumps = self.reading(time)
            frame.alpha_composite(self.text_layer(highlighted=highlighted, jumps=jumps))
            return frame.convert('RGB')
        segment = next((s for s in self.timeline['segments'] if s['start'] <= time < s['end']), None)
        active = -1
        if segment:
            key = segment['line_index'] if segment['kind'] == 'line' else segment['kind']
            if key in self.text_layers:
                active = key
        frame.alpha_composite(self.text_layers[active])
        return frame.convert('RGB')

    def fingerprint(self, track=None):
        inputs = input_hashes(self.root, self.scene, with_audio=not self.still)
        if not self.still:
            inputs['music'] = music.fingerprint(track)
        inputs['font_sha256'] = sha(self.font_path)
        if self.pinyin_path != self.font_path:
            inputs['pinyin_font_sha256'] = sha(self.pinyin_path)
        return inputs


def poster(job):
    painter = Painter(job, still=True)
    inputs = painter.fingerprint()
    out = painter.root / 'outputs' / signature(inputs)[:16]
    out.mkdir(parents=True, exist_ok=True)
    path = out / 'poster.png'
    painter.frame(0).save(path)
    manifest = {'image': str(path.relative_to(painter.root)), 'image_sha256': sha(path),
                'inputs': inputs, 'show_pinyin': painter.show_pinyin, 'review': 'not_done'}
    write_json(out / 'image-manifest.json', manifest)
    write_json(painter.root / 'outputs/current-image.json', manifest)
    return manifest


def preview(job):
    painter = Painter(job)
    out = painter.root/'work/preview'
    out.mkdir(parents=True, exist_ok=True)
    times = [0, painter.timeline['duration']/2, max(0, painter.timeline['duration']-.2)]
    times += [s['start']+.1 for s in painter.timeline['segments'] if s['kind'] == 'line']
    paths = []
    for index, time in enumerate(times):
        path = out/f'{index:02d}-{time:.2f}.png'
        painter.frame(time).save(path)
        paths.append(str(path))
    return paths


def render(job):
    painter = Painter(job)
    track = music.choose(painter.root)
    inputs = painter.fingerprint(track)
    digest = signature(inputs)[:16]
    out = painter.root/'outputs'/digest
    out.mkdir(parents=True, exist_ok=True)
    video = out/'video.mp4'
    if not video.is_file():
        workspace = TemporaryDirectory(dir=out)
        temporary = Path(workspace.name)/'rendering.mp4'
        fps = painter.scene['fps']
        duration = painter.timeline['duration']
        command = ['ffmpeg', '-hide_banner', '-loglevel', 'error', '-f', 'rawvideo', '-pixel_format', 'rgb24', '-video_size', f'{painter.w}x{painter.h}', '-framerate', str(fps), '-i', 'pipe:0', '-i', str(painter.root/'narration.wav'), '-map', '0:v:0', '-map', '1:a:0', '-c:v', 'libx264', '-preset', 'fast', '-crf', '19', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', '-t', str(duration), '-y', str(temporary)]
        process = subprocess.Popen(command, stdin=subprocess.PIPE, stderr=subprocess.PIPE)
        try:
            for frame in range(math.ceil(duration*fps)):
                process.stdin.write(painter.frame(frame/fps).tobytes())
            process.stdin.close()
            error = process.stderr.read().decode(errors='replace')
            require(process.wait() == 0, 'FFmpeg 渲染失败：'+error)
            if track:
                scored = temporary.with_name('video.mp4')
                music.mix(temporary, painter.root/'narration.wav', scored, track)
                scored.with_suffix('.credits.txt').replace(video.with_suffix('.credits.txt'))
                scored.replace(video)
            else:
                temporary.replace(video)
        except BaseException:
            process.kill()
            process.wait()
            raise
        finally:
            if process.stdin and not process.stdin.closed:
                process.stdin.close()
            process.stderr.close()
            workspace.cleanup()
    painter.frame(0).save(out/'cover.png')
    manifest = {'video': str(video.relative_to(painter.root)), 'cover': str((out/'cover.png').relative_to(painter.root)), 'video_sha256': sha(video), 'inputs': inputs, 'duration': painter.timeline['duration'], 'review': 'not_done'}
    write_json(out/'manifest.json', manifest)
    write_json(painter.root/'outputs/current.json', manifest)
    return manifest
