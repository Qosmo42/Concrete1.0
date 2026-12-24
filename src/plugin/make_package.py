#!/usr/bin/env python3
"""Makes a copy of nbt-aacp's official installer with the changed plugin and its two new iDrive menu pages.

  python3 src/plugin/make_package.py <official installer: its zip or its unpacked folder> [--allow-missing]
    -> <folder>-nbt-wireless beside it (version +nbt-wireless). The official one is not changed.
  python3 src/plugin/make_package.py --check-translations

The official installer is NBT-AndroidAuto-Installer-2026.12.14.48-be19f03d-python.zip from nbt-aacp's release
v2026.12.14.48-be19f03d (OFFICIAL_ZIP): the plugin's source is pinned to that commit in tools/get_deps.py. The plugin is
build/plugin/libNbtAndroidAutoMain.so (sh src/plugin/build.sh) or, in the zip of an nbt-wireless release, the one beside this file.
The new folder is installed like the official one, with its own nbt_aa_installer.py (into the slot, A or B, that is not in use).

What changes, against the official installer:
  slot/libNbtAndroidAutoMain.so     the plugin from build/plugin/ (src/plugin/aa_entry_plugin.patch)
  slot/NbtAndroidAuto.xml           "Settings > Touchpad" (page 58) and "Settings > Language" (page 59); every checkbox and
                                    choice whose text was written in the XML gets a text number, so that it is translated;
                                    on the "About" page nbt-wireless's address, right after the host program's
  slot/NbtAndroidAuto_ALL_Texts.zip the menu's texts in all 29 files iDrive reads (one per iDrive language), = texts-auto.zip
  slot/texts-auto.zip, texts-lt.zip new: "Automatic" (each iDrive language its own, English where there is no translation)
                                    and "Lithuanian" (iDrive has no Lithuanian: all 29 files Lithuanian). After a pick in
                                    "Settings > Language" and a reboot, the plugin copies the chosen one over the texts above
  manifest.json                     sizes, SHA-256, version
The menu's numbers (pages, actions, models, texts) are the ones the plugin uses (aa_entry_plugin.cpp: kBoxes, kChoices).
The translations are src/plugin/translations/<language>.txt (en.txt is the source; see its first lines).

Licence: PolyForm Noncommercial 1.0.0, like the plugin it changes (see src/plugin/README.md).
"""
import hashlib
import io
import json
import os
import re
import shutil
import sys
import zipfile
import xml.etree.ElementTree as ET
from pathlib import Path

HERE = Path(__file__).resolve().parent
TRANSLATIONS = HERE / 'translations'
PLUGINS = (HERE.parent.parent / 'build' / 'plugin' / 'libNbtAndroidAutoMain.so', HERE / 'libNbtAndroidAutoMain.so')
OFFICIAL_ZIP = ('https://github.com/valinet/nbt-aacp/releases/download/v2026.12.14.48-be19f03d/'
                'NBT-AndroidAuto-Installer-2026.12.14.48-be19f03d-python.zip',
                '793f5c2e52e60ff9a136d98081cee19814d1942316956a8a9bbdb532feb4cdb0')
SO = 'slot/libNbtAndroidAutoMain.so'
MARK = 'nbt-wireless'
GREY = '<properties><property id="1" value="false"/><property id="2" value="false"/></properties>'


def sha(data):
    return hashlib.sha256(data).hexdigest()


def xml_ids(x):
    """every id= outside comments (a <property id> is another numbering)"""
    return [int(i) for i in re.findall(r'<(?!property\b)\w+\b[^>]*?\sid="(\d+)"', re.sub(r'<!--.*?-->', '', x, flags=re.S))]


def insert_before(x, mark, what):
    if x.count(mark) != 1:
        raise SystemExit('XML: "%s" found %d times: the official menu has changed' % (mark, x.count(mark)))
    return x.replace(mark, what + mark)


# --- "Settings > Touchpad" (page 58): read by src/touchpad/touchpad.c ------------------------------------------------
TOUCHPAD_TEXTS = {196: 'Touchpad', 197: 'Sensitivity: lowest', 198: 'Sensitivity: very low', 199: 'Sensitivity: low',
                  200: 'Sensitivity: medium', 201: 'Sensitivity: high', 202: 'Press: double tap', 203: 'Press: hold 0.6 s',
                  204: 'Press: knob only'}
TP_ACTIONS = '<hmiAction id="1130" target="58"/>' + ''.join(
    '<raAction id="%d"/>' % i for i in (1133, 1161, 1162, 1163, 1164, 1165, 1152, 1153, 1154, 1159))
TP_MODELS = ''.join('<textIdModel id="%d" textId="%d" preinst="false"/>' % x for x in ((1131, 196), (1137, 200), (1148, 202)))
TP_BOOLS = ''.join('<raBoolModel id="%d"/>' % i for i in (1134, 1166, 1167, 1168, 1169, 1170, 1155, 1156, 1157, 1160))
TP_BUTTON = '<button id="1132" action="1130" model="1131" text="Touchpad"/>\n          '


def radio(i, action, model, text):
    return '<radiobutton id="%d" action="%d" model="%d" text="%s"/>\n' % (i, action, model, text)


TP_PAGE = ('<hmiState id="58" parentId="40" textModel="1131" text="Touchpad">\n<components>\n'
    '<checkbox id="1135" action="1133" model="1134" text="Touchpad controls the phone"/>\n'
    '<label id="1136" model="1137" text="Sensitivity: medium">' + GREY + '</label>\n'
    + radio(1171, 1161, 1166, 'Lowest') + radio(1172, 1162, 1167, 'Very low') + radio(1173, 1163, 1168, 'Low')
    + radio(1174, 1164, 1169, 'Medium') + radio(1175, 1165, 1170, 'High')
    + '<label id="1147" model="1148" text="Press: double tap">' + GREY + '</label>\n'
    + radio(1149, 1152, 1155, 'Double tap') + radio(1150, 1153, 1156, 'Hold 0.6 s') + radio(1151, 1154, 1157, 'Knob only')
    + '<checkbox id="1158" action="1159" model="1160" text="Swiping sideways moves the pointer"/>\n</components>\n</hmiState>\n')


def add_touchpad_page(x):
    nl = '\r\n' if '\r\n' in x else '\n'
    before, new = xml_ids(x), xml_ids(TP_ACTIONS + TP_MODELS + TP_BOOLS + TP_BUTTON + TP_PAGE)
    if set(before) & set(new) or len(set(new)) != len(new):
        raise SystemExit('XML: numbers already taken: %s' % sorted(set(before) & set(new)))
    for mark, what in (('</actions>' + nl + '    <models>', TP_ACTIONS + '\n'), ('<textIdModel id="751"', TP_MODELS + '\n      '),
                       ('<raBoolModel id="781"/>', TP_BOOLS + '\n      '), ('<button id="825" action="715"', TP_BUTTON),
                       ('<hmiState id="42" parentId="40"', TP_PAGE)):
        x = insert_before(x, mark, what.replace('\n', nl))
    ET.fromstring(x.encode('utf-8'))
    if sorted(xml_ids(x)) != sorted(before + new):
        raise SystemExit('XML: the touchpad page was not added as it should be')
    return x


def add_touchpad_texts(members):
    """text numbers 196-204 at the end of every file of the texts archive (the order the language archives keep)"""
    out = []
    for info, data in members:
        t = data.decode('utf-8'); nl = '\r\n' if '\r\n' in t else '\n'
        if not t.endswith(nl) or re.search(r'(?m)^(19[6-9]|20[0-4])=', t):
            raise SystemExit('text numbers 196-204 are taken: ' + info.filename)
        out.append((info, (t + ''.join('%d=%s%s' % (k, v, nl) for k, v in TOUCHPAD_TEXTS.items())).encode('utf-8')))
    return out


# --- languages ---------------------------------------------------------------------------------------------------------
# iDrive's language files in the texts archive (HmiMain3D; no file: it shows en-UK) -> which translation (translations/<code>.txt)
# suits it in "Automatic"
FILES = {
    'de.txt': 'de', 'en-UK.txt': 'en', 'en-US.txt': 'en', 'es-ES.txt': 'es', 'it.txt': 'it', 'fr-FR.txt': 'fr',
    'nl-BE.txt': 'nl', 'nl-NL.txt': 'nl', 'ar.txt': 'ar', 'zh-TW.txt': 'zh-TW', 'zh-CN.txt': 'zh-CN', 'ko.txt': 'ko',
    'ja.txt': 'ja', 'pt.txt': 'pt', 'fr-CA.txt': 'fr', 'es-US.txt': 'es', 'ru.txt': 'ru', 'pl.txt': 'pl',
    'el.txt': 'el', 'tr.txt': 'tr', 'hu.txt': 'hu', 'ro.txt': 'ro', 'sv.txt': 'sv', 'sk.txt': 'sk', 'cs.txt': 'cs',
    'sl.txt': 'sl', 'da.txt': 'da', 'no.txt': 'no', 'fi.txt': 'fi',
}
# The choices of "Settings > Language": code (the plugin's kLangValues, same order), name (a translation key or '=text').
# The first is the default. 'auto' follows iDrive's language (FILES), any other is all 29 files in that language.
LANGUAGES = [('auto', 'automatic'), ('lt', '=Lietuvių')]


# --- text number -> how it is made: 'key' | ('=', text without translation) | ('P', setting, value) | function ----------
def P(label, value):
    return ('P', label, value)


def listen(what):
    return lambda v: v('listen') % what


def slot(key, letter):
    return lambda v: v(key) % letter


TEXTS = {
    1: ('=', 'CarPlay / Android Auto'),
    2: 'wait', 3: 'none_conn', 4: 'starting', 5: 'connected', 6: 'replug', 7: 'unsupported', 8: 'no_service',
    9: 'only_phone', 10: 'pic_mode', 11: 'split', 12: 'full', 13: 'tip', 14: 'wide', 15: 'switch',
    16: lambda v: '%s (%s)' % (v('split'), v('active')), 17: lambda v: '%s (%s)' % (v('full'), v('active')),
    18: 'pic_saved', 19: 'restart_service', 20: 'service_restarting', 21: 'restart_system', 22: 'reboot_q',
    23: 'restart_now', 24: 'rebooting', 25: 'not_yet', 26: 'restart_running', 27: 'open_again', 28: 'diag_unreach',
    29: 'reset_refused', 30: 'diag_noanswer',
    31: P('start_boot', 'on'), 32: P('start_boot', 'off'), 33: 'saved', 34: 'start_boot',
    35: P('widget_start', 'on'), 36: P('widget_start', 'off'), 37: 'widget_start',
    38: P('decoder', 'software'), 39: P('decoder', 'hardware'), 40: 'decoder',
    41: P('widget_size', 'full'), 42: P('widget_size', 'small'), 43: P('widget_size', 'trip_only'),
    44: P('widget_size', 'car_only'), 45: 'widget_size', 46: 'restart_please',
    50: 'settings', 51: 'advanced', 52: 'reset', 53: 'reset_q', 54: 'yes', 55: 'no', 56: 'reboot',
    57: ('=', 'Apple CarPlay'), 58: ('=', 'Android Auto'),
    59: listen('CarPlay / Android Auto'), 60: listen('Apple CarPlay'), 61: listen('Android Auto'),
    62: 'settings', 63: 'settings', 67: 'press_option1', 68: 'press_option2', 69: 'press_option2',
    70: 'wait', 71: 'none_conn', 72: 'starting', 73: 'connected', 74: 'replug', 75: 'unsupported', 76: 'no_service',
    77: 'only_phone', 78: 'restart_please', 79: 'press_option2', 80: 'star_note',
    81: P('open_conn', 'never'), 82: P('open_conn', 'at_start'), 83: P('open_conn', 'always'),
    93: P('driver_side', 'automatic'), 94: P('driver_side', 'left'), 95: P('driver_side', 'right'),
    96: P('colors', 'automatic'), 97: P('colors', 'day'), 98: P('colors', 'night'),
    102: 'voice', 105: 'open_conn', 107: 'driver_side', 108: 'colors', 109: 'back1', 110: 'back2',
    112: 'fwd_title', 113: P('fwd', 'nothing'), 114: P('fwd', '=MEDIA'), 115: P('fwd', '=TEL'),
    116: P('fwd', '=MEDIA, TEL'), 117: P('fwd', '=NAV'), 118: P('fwd', '=MEDIA, NAV'), 119: P('fwd', '=TEL, NAV'),
    120: P('fwd', '=MEDIA, TEL, NAV'), 121: 'fwd1', 122: 'fwd2',
    140: P('overlay_pos', 'right'), 141: P('overlay_pos', 'left'), 142: 'overlay_short', 143: 'overlay_pos',
    144: 'about', 145: 'title',
    146: lambda v: v('copyright') if v.has('copyright') else '© 2026 Valentin Radu. ' + v('rights'),
    147: ('=', 'https://github.com/valinet/nbt-android-auto'), 148: 'free',
    150: slot('reboot_slot', 'A'), 151: slot('reboot_slot', 'B'),
    152: slot('reboot_slot_q', 'A'), 153: slot('reboot_slot_q', 'B'),
    162: 'logging', 163: 'applies',
    192: lambda v: v('audio_src') + ' *' + v.sep + 'F3 (Online Entertainment)',
    193: lambda v: v('audio_src') + ' *' + v.sep + 'F6 (%s 2026.12.04)' % v('as_in'),
    194: 'audio_src', 195: 'play_as_src', 196: ('=', 'Touchpad'),
    197: P('sens', 'lowest'), 198: P('sens', 'very_low'), 199: P('sens', 'low'), 200: P('sens', 'medium'),
    201: P('sens', 'high'), 202: P('press', 'double_tap'), 203: P('press', 'hold06'), 204: P('press', 'knob_only'),
}
LANGUAGE_LINE_FROM = 400                                 # "Language: Lithuanian": the plugin's firstText
for _i, (_code, _name) in enumerate(LANGUAGES):
    TEXTS[LANGUAGE_LINE_FROM + _i] = P('language', _name)
LANGUAGE_TITLE = LANGUAGE_LINE_FROM + len(LANGUAGES)     # 402 "Language" (the page's title)
TEXTS[LANGUAGE_TITLE] = 'language'
LANGUAGE_NAMES_FROM = LANGUAGE_TITLE + 1                 # 403... the choices' names ("Automatic")
for _i, (_code, _name) in enumerate(LANGUAGES):
    TEXTS[LANGUAGE_NAMES_FROM + _i] = ('=', _name[1:]) if _name.startswith('=') else _name
for _i, _dpi in enumerate(range(100, 201, 10)):          # 164..174 "Android Auto DPI: 100", not translated
    TEXTS[164 + _i] = ('=', 'Android Auto DPI: %d' % _dpi)
for _i, _db in enumerate(range(-24, 25, 3)):             # 175..191 "Audio gain: -24 dB"
    TEXTS[175 + _i] = P('gain', '=%s dB' % ('0' if _db == 0 else '%+d' % _db))

# --- XML elements whose text was written in the XML: element id -> text (a key, or a text number there is already) -----
XML_ELEMENTS = {
    827: 'auto_connect', 1110: 'resume_back', 822: 'back_opens', 823: 'show_overlay',
    902: 'resume_conn', 905: 102, 834: 'show_volume', 1117: 'mute_nav', 824: 'large_overlay', 821: 'full_width',
    831: 'sw_decode', 832: 'fps30', 833: 'show_fps', 838: 'rounded', 839: 'keep_bt', 845: 'favourites',
    847: 'bmw_app', 836: 'restore_src', 835: 'hide_pic',
    914: 'never', 915: 'at_start', 916: 'always', 965: 'automatic', 966: 'left', 967: 'right',
    978: 'automatic', 979: 'day', 980: 'night', 1016: 'right', 1017: 'left',
    1125: lambda v: 'F6 (%s 2026.12.04)' % v('as_in'),
    995: 'media_opens', 840: 'tel_opens', 846: 'nav_opens', 1091: 'persist_log',
}
TOUCHPAD_ELEMENTS = {   # only when the package has "Settings > Touchpad"
    1135: 'tp_controls', 1171: 'lowest', 1172: 'very_low', 1173: 'low', 1174: 'medium', 1175: 'high',
    1149: 'double_tap', 1150: 'hold06', 1151: 'knob_only', 1158: 'tp_swipe',
}
ABOUT_LINES = [('=', 'https://github.com/aurimelisprojects/nbt-wireless')]   # the "About" page, every language (~52 characters fit)
KEPT = {1124}            # "F3 (Online Entertainment)": no word in it to translate
NEW_TEXTS_FROM = 300
NEW_MODELS_FROM = 1200


class Translation:
    def __init__(self, code):
        self.code = code
        self.t = {}
        path = TRANSLATIONS / (code + '.txt')
        for n, line in enumerate(path.read_text(encoding='utf-8').splitlines() if path.exists() else [], 1):
            if not line.strip() or line.startswith('#'):
                continue
            key, sep, value = line.partition('=')
            if not sep or key in self.t:
                raise SystemExit('%s.txt:%d: wrong or repeated: %r' % (code, n, line))
            self.t[key] = value
        self.sep = self.t.pop('@sep', '": "').strip('"')
        self.lower = self.t.pop('@lower', '0') == '1'
        self.en = None if code == 'en' else Translation('en')
        self.missing = set()

    def has(self, key):
        return key in self.t

    def __call__(self, key):
        if key in self.t:
            return self.t[key]
        if self.en is None:
            raise SystemExit('en.txt: no key %s' % key)
        self.missing.add(key)
        return self.en(key)

    def make(self, spec):
        if isinstance(spec, str):
            return self(spec)
        if callable(spec):
            return spec(self)
        if spec[0] == '=':
            return spec[1]
        _, label, value = spec
        value = value[1:] if value.startswith('=') else self(value)
        if self.lower and not spec[2].startswith('='):
            value = value[:1].lower() + value[1:]
        return self(label) + self.sep + value


def pad_like(old, new):
    return old[:len(old) - len(old.lstrip(' '))] + new


def give_text_models(x):
    """A textModel for the checkboxes and choices. Returns (new XML, {new text number: spec})."""
    nl = '\r\n' if '\r\n' in x else '\n'
    elements = dict(XML_ELEMENTS)
    if re.search(r'<checkbox\b[^>]*\sid="1135"', x):
        elements.update(TOUCHPAD_ELEMENTS)
    # a new checkbox of the official menu without a translation: stop, so that it is not forgotten
    for m in re.finditer(r'<(checkbox|radiobutton)\b([^>]*)>', x):
        i = int(re.search(r'\sid="(\d+)"', m.group(2)).group(1))
        if 'textModel=' not in m.group(2) and i not in elements and i not in KEPT:
            raise SystemExit('XML: %s id=%d has no translation: add it to XML_ELEMENTS in src/plugin/make_package.py' % (m.group(1), i))
    taken = set(xml_ids(x))
    numbers = {}                      # spec (key / function / number) -> text number
    new = {}                          # new text number -> spec
    models = {}                       # text number -> textIdModel id
    next_text, next_model = NEW_TEXTS_FROM, NEW_MODELS_FROM
    for el_id, spec in elements.items():
        if isinstance(spec, int):
            nr = spec
        elif spec in numbers:
            nr = numbers[spec]
        else:
            nr = numbers[spec] = next_text
            new[nr] = spec
            next_text += 1
        if nr not in models:
            while next_model in taken:
                next_model += 1
            models[nr] = next_model
            taken.add(next_model)
        pattern = re.compile(r'(<(?:checkbox|radiobutton)\b[^>]*?\sid="%d"[^>]*?\smodel="\d+")([^>]*>)' % el_id)
        found = pattern.findall(x)
        if len(found) != 1 or 'textModel=' in found[0][0] + found[0][1]:
            raise SystemExit('XML: element id=%d found %d times or it has a textModel already: the official menu has changed'
                             % (el_id, len(found)))
        x = pattern.sub(lambda m: m.group(1) + ' textModel="%d"' % models[nr] + m.group(2), x)
    # on the "About" page our line right after the host program's address (label 1032): the two addresses together
    after = re.compile(r'(<label id="1032"[^>]*>.*?</label>)(\s*)', re.S)
    if len(after.findall(x)) != 1:
        raise SystemExit('XML: label 1032 of the "About" page not found')
    for spec in reversed(ABOUT_LINES):
        nr = next_text
        new[nr] = spec
        next_text += 1
        while next_model in taken:
            next_model += 1
        models[nr] = next_model
        taken.add(next_model)
        el = max(taken) + 1
        taken.add(el)
        # grey as the host program's lines (property 1 = enabled: false), but selectable (property 2): with our line the
        # page has 8 rows and 7 fit, and while the button was the only selectable row the knob could not scroll down to it
        # (car 2026-12-20). Pressing the line does nothing: a label has no action.
        label = ('<label id="%d" model="%d" text="%s"><properties><property id="1" value="false"/>'
                 '<property id="2" value="true"/></properties></label>' % (el, models[nr], spec[1]))
        x = after.sub(lambda m: m.group(1) + m.group(2) + label + m.group(2), x)
    x = insert_before(x, '<textIdModel id="751"', ''.join('<textIdModel id="%d" textId="%d" preinst="false"/>%s      ' % (m, t, nl)
                                                         for t, m in sorted(models.items(), key=lambda a: a[1])))
    ET.fromstring(x.encode('utf-8'))
    return x, new


# "Settings > Language" (page 59): the numbers of aa_entry_plugin.cpp, kChoices "language"
LANGUAGE_PAGE, LANGUAGE_ACTIONS, LANGUAGE_MODELS, LANGUAGE_LINE_MODEL = 59, 1300, 1330, 1360
LANGUAGE_BUTTON, LANGUAGE_OPEN, LANGUAGE_NOTE, LANGUAGE_TITLE_MODEL, LANGUAGE_CHOICES = 1361, 1362, 1363, 1364, 1370
LANGUAGE_NAME_MODELS = 1380   # textIdModel of the choices' names (-> LANGUAGE_NAMES_FROM...)


def add_language_page(x):
    """A "Language" line in "Settings" (before "Advanced") and page 59 (Automatic / Lithuanian)."""
    nl = '\r\n' if '\r\n' in x else '\n'
    n = len(LANGUAGES)
    actions = '<hmiAction id="%d" target="%d"/>' % (LANGUAGE_OPEN, LANGUAGE_PAGE) + ''.join(
        '<raAction id="%d"/>' % (LANGUAGE_ACTIONS + i) for i in range(n))
    models = ('<textIdModel id="%d" textId="%d" preinst="false"/>' % (LANGUAGE_LINE_MODEL, LANGUAGE_LINE_FROM)
              + '<textIdModel id="%d" textId="%d" preinst="false"/>' % (LANGUAGE_TITLE_MODEL, LANGUAGE_TITLE)
              + ''.join('<textIdModel id="%d" textId="%d" preinst="false"/>' % (LANGUAGE_NAME_MODELS + i,
                        LANGUAGE_NAMES_FROM + i) for i in range(n)))
    bools = ''.join('<raBoolModel id="%d"/>' % (LANGUAGE_MODELS + i) for i in range(n))
    button = '<button id="%d" action="%d" model="%d" text="Language: Automatic"/>%s          ' % (
        LANGUAGE_BUTTON, LANGUAGE_OPEN, LANGUAGE_LINE_MODEL, nl)
    page = ('<hmiState id="%d" parentId="40" textModel="%d" text="Language">%s<components>%s' % (
        LANGUAGE_PAGE, LANGUAGE_TITLE_MODEL, nl, nl)
        + '<label id="%d" model="1103" text="* Applies after a reboot">%s</label>%s' % (LANGUAGE_NOTE, GREY, nl)
        + ''.join('<radiobutton id="%d" action="%d" model="%d" textModel="%d" text="%s"/>%s' % (
            LANGUAGE_CHOICES + i, LANGUAGE_ACTIONS + i, LANGUAGE_MODELS + i, LANGUAGE_NAME_MODELS + i,
            Translation('en').make(TEXTS[LANGUAGE_NAMES_FROM + i]), nl) for i in range(n))
        + '</components>%s</hmiState>%s' % (nl, nl))
    before = xml_ids(x)
    new = xml_ids(actions + models + bools + button + page)
    if set(before) & set(new) or len(set(new)) != len(new):
        raise SystemExit('XML: numbers of the language page already taken: %s' % sorted(set(before) & set(new)))
    for mark, what in (('</actions>' + nl + '    <models>', actions + nl),
                       ('<textIdModel id="751"', models + nl + '      '),
                       ('<raBoolModel id="781"/>', bools + nl + '      '),
                       ('<button id="825" action="715"', button),
                       ('<hmiState id="42" parentId="40"', page)):
        x = insert_before(x, mark, what)
    ET.fromstring(x.encode('utf-8'))
    if sorted(xml_ids(x)) != sorted(before + new):
        raise SystemExit('XML: the language page was not added as it should be')
    return x


def language_archives(members, new):
    """The numbers and their leading spaces come from en-UK.txt. Returns ({code: zip bytes}, {code: keys not translated})."""
    infos = {i.filename: i for i, _ in members}
    sample = dict((i.filename, d) for i, d in members)['en-UK.txt'].decode('utf-8')
    nl = '\r\n' if '\r\n' in sample else '\n'
    spaces, order = {}, []
    for line in sample.splitlines():
        key, sep, value = line.partition('=')
        if sep and key.isdigit() and int(key) != 100000:
            order.append(int(key))
            spaces[int(key)] = value
    unknown = [n for n in order if n not in TEXTS]
    if unknown:
        raise SystemExit('text numbers without a translation: %s: add them to TEXTS in src/plugin/make_package.py' % unknown)
    order += sorted(set(new) | set(n for n in TEXTS if n >= LANGUAGE_LINE_FROM) - set(order))
    specs = dict(TEXTS)
    specs.update(new)
    date = infos['en-UK.txt'].date_time
    lines_of, missing = {}, {}

    def language(code):           # the lines of one translation (without the 100000= heading)
        if code not in lines_of:
            v = Translation(code)
            lines = []
            for n in order:
                text = v.make(specs[n])
                if '\n' in text or '\r' in text:
                    raise SystemExit('%s: text %d is on more than one line' % (code, n))
                lines.append('%d=%s' % (n, pad_like(spaces.get(n, ''), text)))
            if v.missing:
                missing[code] = sorted(v.missing)
            lines_of[code] = lines
        return lines_of[code]

    archives = {}
    for code, _ in LANGUAGES:
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, 'w', zipfile.ZIP_DEFLATED) as z:
            for name, own in FILES.items():       # all 29 iDrive files: auto = each its own language, else the chosen one
                info = zipfile.ZipInfo(name, date_time=date)
                info.compress_type = zipfile.ZIP_DEFLATED
                lines = language(own if code == 'auto' else code)
                z.writestr(info, (nl.join(['100000=' + name[:-4]] + lines) + nl).encode('utf-8'))
        archives[code] = buf.getvalue()
    return archives, missing


def change_slot(slot, strict=True):
    """slot: payload/slot. Writes NbtAndroidAuto.xml, NbtAndroidAuto_ALL_Texts.zip (= auto) and texts-<code>.zip.
    Returns the keys that are not translated."""
    xml_path, zip_path = slot / 'NbtAndroidAuto.xml', slot / 'NbtAndroidAuto_ALL_Texts.zip'
    x = add_touchpad_page(xml_path.read_bytes().decode('utf-8'))
    x, new = give_text_models(x)
    x = add_language_page(x)
    with zipfile.ZipFile(zip_path) as z:
        members = add_touchpad_texts([(i, z.read(i)) for i in z.infolist()])
    archives, missing = language_archives(members, new)
    if missing and strict:
        raise SystemExit('not translated: ' + '; '.join('%s: %s' % kv for kv in missing.items()))
    xml_path.write_bytes(x.encode('utf-8'))
    for code, data in archives.items():
        (slot / ('texts-%s.zip' % code)).write_bytes(data)
    zip_path.write_bytes(archives[LANGUAGES[0][0]])
    return missing


def files_of(d):
    return {os.path.relpath(os.path.join(r, f), d): sha(open(os.path.join(r, f), 'rb').read()) for r, _, fs in os.walk(d) for f in fs}


def check_translations():
    en = Translation('en')
    ok = True
    for code in sorted(set(FILES.values()) | {'lt'}):
        v = Translation(code)
        missing = sorted(set(en.t) - set(v.t) - {'copyright'})
        extra = sorted(set(v.t) - set(en.t) - {'copyright'})
        for key in ('listen', 'reboot_slot', 'reboot_slot_q'):
            if key in v.t and v.t[key].count('%s') != 1:
                print('%s: %s must have one %%s' % (code, key)); ok = False
        if missing or extra:
            ok = False
            print('%s: missing %s, not needed %s' % (code, missing, extra))
    print('translations are in order' if ok else 'TRANSLATIONS HAVE ERRORS')
    return ok


def main():
    if '--check-translations' in sys.argv:
        sys.exit(0 if check_translations() else 1)
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    if len(args) != 1:
        raise SystemExit(__doc__)
    plugin = next((p for p in PLUGINS if p.is_file()), None)
    if plugin is None:
        raise SystemExit('no plugin: sh src/plugin/build.sh')
    src = Path(args[0]).resolve()
    if src.is_file():
        build(unpack(src), src.parent, plugin)
    else:
        build(src, src.parent, plugin)


def unpack(zip_path):
    """the official zip, checked, unpacked into a folder beside it (it is the zip's own top folder)"""
    data = zip_path.read_bytes()
    if sha(data) != OFFICIAL_ZIP[1]:
        raise SystemExit('%s is not the official installer the plugin is built for:\n  %s\n  SHA-256 %s'
                         % (zip_path.name, OFFICIAL_ZIP[0], OFFICIAL_ZIP[1]))
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        tops = {n.split('/')[0] for n in z.namelist()}
        if len(tops) != 1 or any(n.startswith('/') or '..' in n.split('/') for n in z.namelist()):
            raise SystemExit('unexpected files in %s' % zip_path)
        top = zip_path.parent / tops.pop()
        if not top.exists():
            part = zip_path.parent / (top.name + '.part')
            shutil.rmtree(part, ignore_errors=True)
            z.extractall(part)
            os.rename(part / top.name, top)
            part.rmdir()
    return top


def build(src, where, plugin):
    payload = src / 'payload'
    if not (payload / 'manifest.json').is_file():
        raise SystemExit('not an installer folder (no payload/manifest.json): %s' % src)
    version = json.loads((payload / 'manifest.json').read_text(encoding='utf-8'))['version']
    if 'be19f03d' not in src.name and 'be19f03d' not in version:
        raise SystemExit('the plugin is built from nbt-aacp be19f03d; this installer is another release: %s' % version)
    dst = where / (src.name + '-' + MARK)
    if dst.exists():
        raise SystemExit('there is already, not written over: %s' % dst)
    tmp = where / (src.name + '-' + MARK + '.part')
    shutil.rmtree(tmp, ignore_errors=True)
    shutil.copytree(src, tmp)
    slot = tmp / 'payload' / 'slot'
    missing = change_slot(slot, strict='--allow-missing' not in sys.argv)
    if missing:
        print('FOR A TRY ONLY: not translated, in English: %s' % ', '.join(sorted(missing)))
    shutil.copyfile(plugin, tmp / 'payload' / SO)
    # manifest: the language archives (like the other files of the slot), the sizes and SHA-256 of all, the version
    m_path = tmp / 'payload' / 'manifest.json'
    m = json.loads(m_path.read_text(encoding='utf-8'))
    have = {f['source'] for f in m['files']}
    for code, _ in LANGUAGES:
        if 'slot/texts-%s.zip' % code not in have:
            m['files'].append({'source': 'slot/texts-%s.zip' % code, 'target': '{slot}/texts-%s.zip' % code, 'mode': '644'})
    if [f for f in m['files'] if f['source'] == SO] == []:
        raise SystemExit('manifest.json has no %s' % SO)
    for f in m['files']:
        data = (tmp / 'payload' / f['source']).read_bytes()
        f['size'] = len(data)
        f['sha256'] = sha(data)
    m['version'] = m['version'].replace('+CLEAN', '') + '+' + MARK
    m['version'].encode('ascii')
    m_path.write_text(json.dumps(m, indent=1) + '\n', encoding='utf-8')
    a, b = files_of(src), files_of(tmp)
    changed = sorted(x for x in set(a) | set(b) if a.get(x) != b.get(x))
    added = [x for x in changed if x.startswith('payload/slot/texts-') and x not in a]
    if len(changed) - len(added) != 4 or len(added) != len(LANGUAGES):
        raise SystemExit('4 files and the language archives should have changed, these did: %s' % changed)
    os.rename(tmp, dst)
    print('READY %s\n%s\nChanged against the official installer: %s\nInstall it with its own nbt_aa_installer.py.'
          % (m['version'], dst, ', '.join(changed)))


if __name__ == '__main__':
    main()
