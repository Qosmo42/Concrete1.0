#!/usr/bin/env python3

import os
import re
import time
import ctypes
import argparse
import subprocess
import traceback

import sdl2.ext
import sdl2.sdlgfx
import sdl2.sdlttf

SQSZ = 40
BORDER = 2
SQSZ_INNER = SQSZ - 2*BORDER

class Mouse(object):

    def __init__(self):
        self.x = None
        self.y = None
        self.l = False
        self.r = False
        self.px = None
        self.py = None
        self.pl = False
        self.pr = False
        self.ldown_x = None
        self.ldown_y = None
        self.rdown_x = None
        self.rdown_y = None

    def update(self, x, y, state):
        self.px = self.x
        self.py = self.y
        self.x = x
        self.y = y
        self.pl = self.l
        self.pr = self.r
        self.l = state & 1
        self.r = state & 4

        if self.l and not self.pl:
            self.ldown_x = self.x
            self.ldown_y = self.y

        if self.r and not self.pr:
            self.rdown_x = self.x
            self.rdown_y = self.y

    def click_l(self):
        return self.pl and not self.l and self.x == self.ldown_x and self.y == self.ldown_y

    def click_r(self):
        return self.pr and not self.r and self.x == self.rdown_x and self.y == self.rdown_y


class ControlPanel(object):

    def __init__(self):
        self.x = 0
        self.width = 400

        self.options = [
            ('Anagram', 'anagram'),
            ('Suggest', 'suggest'),
            ('Clue', 'clue'),
            ('Show Unclued', 'show_unclued'),
            ('Save', 'save'),
            ('Export', 'export'),
            ('Quit', 'quit'),
        ]

        self.option_surfs = {}
        self.option_draw_data = {}

    def init(self, renderer):
        font = sdl2.sdlttf.TTF_OpenFont(b'/usr/share/fonts/truetype/freefont/FreeSans.ttf', 120)

        self.option_surfs = {}
        for opt in self.options:
            opt_text = opt[0].encode()
            surf = sdl2.sdlttf.TTF_RenderText_Solid(font, opt_text, sdl2.SDL_Color(255, 255, 255))
            self.option_surfs[opt] = sdl2.SDL_CreateTextureFromSurface(renderer, surf)

    def render(self, renderer):
        y = 10

        for option in self.options:
            surf = self.option_surfs.get(option)
            area = (self.x + 20, y, 200, 40)
            self.option_draw_data[option] = area
            if surf is not None:
                sdl2.SDL_RenderCopy(
                    renderer,
                    surf,
                    None,
                    sdl2.SDL_Rect(*area))
            y += 50

    def handle_click(self, x, y):
        x_rel = x - self.x

        for opt in self.options:
            area = self.option_draw_data.get(opt)
            if area:
                if x >= area[0] and x <= area[0] + area[2] and y >= area[1] and y <= area[1] + area[3]:
                    return opt[1]


class Xword(object):

    class WordStart(object):

        def __init__(self, x, y, n, across):
            self.x = x
            self.y = y
            self.n = n
            self.across = across

        def pos(self):
            return (self.x, self.y)

    def __init__(self, w, h, basename):
        self.w = w
        self.h = h

        self.basename = basename or 'crossword'

        self.highlight = None
        self.input_mode_down = False

        self.panel = ControlPanel()

        self.letters = []
        for j in range(h):
            self.letters.append([b' '] * w)

        self.mask = []
        for j in range(h):
            self.mask.append([True] * w)

        self.word_starts = []
        self.clues = {}
        self.dict = []

        self.show_unclued_words = False

        self.init_window()
        self.init_chars()
        self.init_dict()
        self.panel.init(self.renderer.sdlrenderer)

        self.mouse = Mouse()

        self.panel_actions = {
            'anagram': self.anagram,
            'suggest': self.suggest,
            'clue': self.clue,
            'show_unclued': self.show_unclued,
            'save': self.save,
            'export': self.export,
            'quit': self.quit,
        }

        self.load()

    def path(self, basename_ext=None, ext='xword'):
        if basename_ext is not None:
            return f'{self.basename}_{basename_ext}.{ext}'
        return f'{self.basename}.{ext}'

    def load(self):
        path = self.path()

        if not os.path.exists(path):
            return

        with open(path, 'rb') as f:
            d = [l.strip(b'\n') for l in f.readlines()]
            self.w = int(d[0])
            self.h = int(d[1])
            n = 2
            for j in range(self.h):
                self.letters[j] = [chr(x).encode() for x in d[n]]
                n+=1
            for j in range(self.h):
                self.mask[j] = [int(x) == 1 for x in d[n].decode()]
                n+=1
            while n+1 < len(d):
                clue_word = d[n].decode()
                clue_text = d[n+1].decode()
                self.clues[clue_word] = clue_text
                n+=2

        self.bake_word_starts()

    def save(self, basename_ext=None):
        path_to_save = self.path(basename_ext)
        with open(path_to_save, 'wb') as f:
            f.write((str(self.w) + '\n').encode())
            f.write((str(self.h) + '\n').encode())
            for j in range(self.h):
                f.write(b''.join(self.letters[j]) + b'\n')
            for j in range(self.h):
                f.write(b''.join([str(int(x)).encode() for x in self.mask[j]]) + b'\n')
            for clue_text in self.clues:
                f.write(clue_text.encode() + b'\n')
                f.write(self.clues[clue_text].encode() + b'\n')
        print('Save complete')

    def export(self):
        self.save()

        path_to_save = self.path(None, 'tex')
        with open(path_to_save, 'wb') as f:

            f.write(b'\\documentclass{article}\n')
            f.write(b'\n')
            f.write(b'\\usepackage[unboxed]{cwpuzzle}\n')
            f.write(b'\\usepackage{multicol}\n')
            f.write(b'\n')
            f.write(b'\\usepackage[a4paper, landscape, left=1cm, right=1cm]{geometry}\n')
            f.write(b'\n')
            f.write(b'\\usepackage{fancyhdr}\n')
            f.write(b'\\pagestyle{fancy}\n')
            f.write(b'\\fancyfoot{}\n')
            f.write(b'\n')
            f.write(b'\\begin{document}\n')
            f.write(b'\n')
            f.write(b'\\rule{0pt}{8ex}')
            f.write(b'\n')
            f.write(b'\\begin{multicols}{2}\n')
            f.write(b'\\rule{0pt}{1cm}\n')
            f.write(b'\n')
            f.write(f'\\begin{{Puzzle}}{{{self.w}}}{{{self.h}}}\n'.encode())

            for j in range(self.h):
                line = b''
                for i in range(self.w):
                    s = b'|'
                    if self.mask[j][i]:
                        s += b'*'
                    else:
                        word_start = self.get_word_start(i, j)
                        if word_start:
                            s += f'[{word_start.n}]'.encode()
                        s += self.letters[j][i]
                    line += s
                line += b'|.\n'
                f.write(line)

            f.write(b'\\end{Puzzle}\n')
            f.write(b'\n')
            f.write(b'\\columnbreak\n')
            f.write(b'\n')
            f.write(b'\\begin{PuzzleClues}{\\textbf{Across}}\n')
            f.write(b'\n')

            for word_start in self.word_starts:
                if not word_start.across:
                    continue
                clue_word = self.get_word_at(word_start.pos(), False)
                clue_text = self.clues.get(clue_word, '--- NO CLUE ---')
                f.write(f'\\Clue{{{word_start.n}}}{{{clue_word}}}{{{clue_text}}}\n'.encode())
                f.write(b'\n')

            f.write(b'\\end{PuzzleClues}\n')
            f.write(b'\n')
            f.write(b'\\rule{0pt}{4ex}')
            f.write(b'\n')
            f.write(b'\\begin{PuzzleClues}{\\textbf{Down}}\n')
            f.write(b'\n')

            for word_start in self.word_starts:
                if word_start.across:
                    continue
                clue_word = self.get_word_at(word_start.pos(), True)
                clue_text = self.clues.get(clue_word, '--- NO CLUE ---')
                f.write(f'\\Clue{{{word_start.n}}}{{{clue_word}}}{{{clue_text}}}\n'.encode())
                f.write(b'\n')

            f.write(b'\n')
            f.write(b'\\end{PuzzleClues}\n')
            f.write(b'\n')
            f.write(b'\\end{multicols}\n')
            f.write(b'\n')
            f.write(b'\\end{document}\n')

        print('Export to .tex complete')

        pdf_success = False
        try:
            if subprocess.run(['pdflatex', path_to_save]).returncode == 0:
                pdf_success = True
        except FileNotFoundError as e:
            print(traceback.format_exc())
            print('Please check that pdflatex is installed')
        except Exception as e:
            print(traceback.format_exc())

        print(f'Export to .pdf {pdf_success and "complete" or "failed"}')

    def get_current_word(self):
        if not self.highlight:
            return None
        return self.get_word_at(self.highlight, self.input_mode_down)

    def get_word_at(self, pos, down):
        if self[pos] is None:
            return None

        pos = self.get_position_of_word_at(pos, down)

        word = self[pos]

        off = (1, 0)
        if down:
            off = (0, 1)

        next_forward = (pos[0] + off[0], pos[1] + off[1])
        while self[next_forward] is not None:
            pos = next_forward
            word += self[pos]
            next_forward = (pos[0] + off[0], pos[1] + off[1])

        return word.decode()

    def get_words_at(self, pos):
        w_ac = self.get_word_at(pos, False)
        w_dn = self.get_word_at(pos, True)
        return [w for w in [w_ac, w_dn] if w and len(w) > 1]

    def get_position_of_word_at(self, pos, down):
        if self[pos] is None:
            return None

        off = (-1, 0)
        if down:
            off = (0, -1)

        next_back = (pos[0] + off[0], pos[1] + off[1])
        while self[next_back] is not None:
            pos = next_back
            next_back = (pos[0] + off[0], pos[1] + off[1])

        return pos

    def anagram(self):
        word = self.get_current_word()

        if word is None:
            return

        l = len(word)
        letters = str(sorted(c for c in word if c != ' '))

        for option in self.dict:
            #TODO: Store index by length
            if len(option) != l:
                continue
            if option == word:
                continue
            if str(sorted(option)).startswith(letters):
                print(option)

    def suggest(self):
        word = self.get_current_word()

        if word is None:
            return

        word_rx = word.replace(' ', '.') + '$'
        for option in self.dict:
            if re.match(word_rx, option) is not None:
                print(option)

    def clue(self):
        word = self.get_current_word()

        if word is None:
            print('No word selected')
            return

        if ' ' in word:
            print('Word not complete')
            return

        if word in self.clues:
            print(f'{word} already has clue:')
            print(self.clues[word])
            resp = input('Replace? y/N: ').strip()
            if len(resp) <= 0 or resp[0].upper() != 'Y':
                print('Clue change aborted')
                return

        print(f'Enter clue for {word}:')
        main_clue = input('CLUE> ')

        word_len = len(word)
        word_len_str = str(word_len)
        resp = input(f'Default length: {word_len_str} - override? y/N: ').strip()
        if len(resp) > 0 and resp[0].upper() == 'Y':
            override_re = '[1-9][0-9]*([-,][0-9][1-9]*)*'
            while True:
                override_len_str = input('WORD LENGTH> ').strip()
                if re.match(override_re, override_len_str) is not None:
                    groups = [int(x) for x in re.findall('[0-9]*', override_len_str) if x]
                    if sum(groups) == word_len:
                        word_len_str = override_len_str
                        break
                print(f'Must be comma or hyphen separated values summing to {word_len}')

        self.clues[word] = f'{main_clue} ({word_len_str})'
        print('Clue committed')

    def show_unclued(self):
        self.show_unclued_words = True
        for word_start in self.word_starts:
            word = self.get_word_at(word_start.pos(), not word_start.across)
            if word not in self.clues:
                print(word)

    def quit(self):
        self.running = False

    def init_window(self):
        sdl2.ext.init()
        sdl2.sdlttf.TTF_Init()

        self.panel.x = self.w*SQSZ
        self.window = sdl2.ext.Window('Xword', size=(self.panel.x + self.panel.width,
                                                     self.h*SQSZ))
        self.window.show()
        self.renderer = sdl2.ext.Renderer(self.window)

    def init_chars(self):
        font = sdl2.sdlttf.TTF_OpenFont(b'/usr/share/fonts/truetype/freefont/FreeSans.ttf', 120)

        self.chars = {}
        for c in range(ord('A'), ord('Z') + 1):
            ch = chr(c).encode()
            surf = sdl2.sdlttf.TTF_RenderText_Solid(font, ch, sdl2.SDL_Color(0, 0, 0))
            self.chars[ch] = sdl2.SDL_CreateTextureFromSurface(self.renderer.sdlrenderer, surf)

        for c in range(1, 100):
            ch = f'{c}'.encode()
            surf = sdl2.sdlttf.TTF_RenderText_Solid(font, ch, sdl2.SDL_Color(0, 0, 0))
            self.chars[c] = sdl2.SDL_CreateTextureFromSurface(self.renderer.sdlrenderer, surf)

    def init_dict(self):
        with open('/usr/share/dict/words', 'r') as f:
            self.dict = [l.strip().upper() for l in f.readlines()]

    def get_word_start(self, x, y):
        for word_start in self.word_starts:
            if word_start.pos() == (x, y):
                return word_start

    def in_highlighted_word(self, pos):
        if self.highlight is None:
            return False
        pos_hl = self.get_position_of_word_at(self.highlight, self.input_mode_down)
        pos_query = self.get_position_of_word_at(pos, self.input_mode_down)
        return pos_hl == pos_query

    def render(self):
        self.renderer.clear(0)

        word_starts_head = 0

        for j in range(self.h):
            for i in range(self.w):
                word_start = None
                if word_starts_head < len(self.word_starts):
                    c = self.word_starts[word_starts_head]
                    if c.x == i and c.y == j:
                        word_start = c.n
                        while word_start == c.n and word_starts_head < len(self.word_starts)-1:
                            word_starts_head += 1
                            c = self.word_starts[word_starts_head]
                if self[(i, j)] is not None:
                    col = (255, 255, 255, 255)

                    if self.highlight == (i, j):
                        col = self.input_mode_down and (100, 230, 255, 255) or (255, 255, 100, 255)
                    elif self.in_highlighted_word((i, j)):
                        col = self.input_mode_down and (200, 240, 255, 255) or (255, 255, 200, 255)

                    if self.show_unclued_words:
                        words = self.get_words_at((i, j))
                        if any([not word in self.clues for word in words]):
                            col = (255, 120, 255, 255)

                    x = i*SQSZ+BORDER
                    y = j*SQSZ+BORDER
                    sdl2.sdlgfx.boxRGBA(
                        self.renderer.sdlrenderer,
                        x, y, x + SQSZ_INNER, y + SQSZ_INNER,
                        *col)
                    surf = self.chars.get(self[i, j])
                    if surf is not None:
                        sdl2.SDL_RenderCopy(
                            self.renderer.sdlrenderer,
                            surf,
                            None,
                            sdl2.SDL_Rect(x+4, y+8, SQSZ_INNER-8, SQSZ_INNER-8))
                    if word_start:
                        sdl2.SDL_RenderCopy(
                            self.renderer.sdlrenderer,
                            self.chars[word_start],
                            None,
                            sdl2.SDL_Rect(x, y, int(SQSZ_INNER*0.4), int(SQSZ_INNER*0.4)))

        self.panel.render(self.renderer.sdlrenderer)

        self.renderer.present()

    def __getitem__(self, pos):
        if pos[0] < 0 or pos[1] < 0:
            return None

        try:
            if self.mask[pos[1]][pos[0]]:
                return None
            return self.letters[pos[1]][pos[0]]
        except IndexError:
            return None

    def __setitem__(self, pos, val):
        self.letters[pos[1]][pos[0]] = val

    def bake_word_starts(self):
        self.word_starts = []
        n = 1
        for j in range(self.h):
            for i in range(self.w):
                clue_added = False
                if self[(i, j)] is not None:
                    if i == 0 or self[(i-1, j)] is None:
                        l = 1
                        _i = i + 1
                        while _i < self.w and self[(_i, j)] is not None:
                            _i += 1
                            l += 1
                        if l > 1:
                            self.word_starts.append(Xword.WordStart(i, j, n, True))
                            clue_added = True
                    if j == 0 or self[(i, j-1)] is None:
                        l = 1
                        _j = j + 1
                        while _j < self.h and self[(i, _j)] is not None:
                            _j += 1
                            l += 1
                        if l > 1:
                            self.word_starts.append(Xword.WordStart(i, j, n, False))
                            clue_added = True
                if clue_added:
                    n += 1

    def toggle_square(self, x, y):
        self.mask[y][x] = not self.mask[y][x]
        if self.highlight == (x, y):
            self.highlight = None
        # Maintain rotational symmetry
        self.mask[self.h-y-1][self.w-x-1] = self.mask[y][x]

        if self.mask[y][x]:
            self.letters[y][x] = b' '
            self.letters[self.h-y-1][self.w-x-1] = b' '

        self.bake_word_starts()

    def move_highlight_offset(self, xoff, yoff):
        new_pos = (self.highlight[0] + xoff, self.highlight[1] + yoff)

        if new_pos[0] < 0 or new_pos[1] < 0:
            return

        if new_pos[0] >= self.w or new_pos[1] >= self.h:
            return

        if self[new_pos] is None:
            return

        self.highlight = new_pos

    def move_highlight(self, backward=False):
        off = backward and -1 or 1
        if self.input_mode_down:
            self.move_highlight_offset(0, off)
        else:
            self.move_highlight_offset(off, 0)

    def input_text(self, char):
        char = char.upper()
        if ord(char) < ord(b'A') or ord(char) > ord(b'Z'):
            return
        if self.highlight is None or self[self.highlight] is None:
            return
        self[self.highlight] = char
        self.move_highlight()

    def run(self):
        self.running = True

        while self.running:
            sdl2.SDL_PumpEvents()

            for event in sdl2.ext.get_events():
                if event.type == sdl2.SDL_TEXTINPUT:
                    self.input_text(event.text.text)
                if event.type == sdl2.SDL_KEYDOWN:
                    if event.key.keysym.sym == sdl2.SDLK_BACKSPACE:
                        if self.highlight:
                            self[self.highlight] = b' '
                        self.move_highlight(True)
                    if event.key.keysym.sym == sdl2.SDLK_SPACE:
                        self.input_mode_down = not self.input_mode_down
                    if event.key.keysym.sym == sdl2.SDLK_UP:
                        self.move_highlight_offset(0, -1)
                    if event.key.keysym.sym == sdl2.SDLK_DOWN:
                        self.move_highlight_offset(0, 1)
                    if event.key.keysym.sym == sdl2.SDLK_LEFT:
                        self.move_highlight_offset(-1, 0)
                    if event.key.keysym.sym == sdl2.SDLK_RIGHT:
                        self.move_highlight_offset(1, 0)

            x = ctypes.c_int(0)
            y = ctypes.c_int(0)

            state = sdl2.mouse.SDL_GetMouseState(ctypes.byref(x), ctypes.byref(y))
            self.mouse.update(x.value, y.value, state)

            def handle_click(side, x, y):
                def handle_click_inner(side, x, y):
                    self.show_unclued_words = False
                    panel_action = None
                    sqx = self.mouse.x // SQSZ
                    sqy = self.mouse.y // SQSZ
                    if sqx < self.w and sqy < self.h:
                        if side == 'l':
                            if (self.highlight == (sqx, sqy)):
                                self.input_mode_down = not self.input_mode_down
                            else:
                                self.highlight = (sqx, sqy)
                                self.input_mode_down = False
                                word = self.get_current_word()
                                if word is not None and len(word) == 1:
                                    self.input_mode_down = True
                        else:
                            self.toggle_square(sqx, sqy)
                    elif side == 'l':
                        panel_action = self.panel.handle_click(self.mouse.x, self.mouse.y)
                        if panel_action:
                            action = self.panel_actions.get(panel_action)
                            if action:
                                print(f'Panel action: {panel_action}')
                                action()
                            else:
                                print(f'Warning: No action "{panel_action}"')

                try:
                    handle_click_inner(side, x, y)
                except Exception as e:
                    self.save('CRASH')
                    raise

            if (self.mouse.click_l()):
                handle_click('l', self.mouse.x, self.mouse.y)
            if (self.mouse.click_r()):
                handle_click('r', self.mouse.x, self.mouse.y)

            self.render()
            time.sleep(1/30)

if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('basename', default='crossword')
    args = parser.parse_args()

    if args.basename.endswith('.xword'):
        args.basename = args.basename[:-6]

    if not args.basename:
        print('Invalid basename')
    else:
        Xword(15, 15, args.basename).run()
