"""Rebuild from the pinned alphaTab asset with fonttools 4.60.2 and Brotli 1.2.0."""
import re
from pathlib import Path
from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.pens.recordingPen import RecordingPen

src = Path('node_modules/@coderline/alphatab/dist/font/Bravura.woff2')
dst = Path('packages/studio/fonts/VoxScoreSymbols.woff2')
original = TTFont(src, recalcTimestamp=False)
font = TTFont(src, recalcTimestamp=False)
original_map = original.getBestCmap()
# Retain standard Unicode, common SMuFL ranges, and every referenced private-use glyph.
codes = {cp for cp in original_map if cp <= 0xE4FF or cp >= 0xF900}
for p in Path('packages/studio/src').iterdir():
    if p.suffix not in ['.ts', '.tsx', '.css']:
        continue
    text = p.read_text()
    codes.update(ord(c) for c in text if ord(c) in original_map)
    codes.update(int(m, 16) for m in re.findall(r'(?:\\u\{?|0x|&#x|\\)([eEfF][a-fA-F0-9]{3})', text))
codes &= original_map.keys()
options = subset.Options()
options.name_IDs = ['*']
options.name_languages = ['*']
options.name_legacy = True
options.layout_features = ['*']
subsetter = subset.Subsetter(options=options)
subsetter.populate(unicodes=codes)
subsetter.subset(font)
for entry in font['name'].names:
    if entry.nameID in (1, 3, 4, 6, 16, 18, 21, 25):
        entry.string = entry.toUnicode().replace('Bravura','VoxScoreSymbols').encode(entry.getEncoding())
cff = font['CFF '].cff
cff.fontNames = ['VoxScoreSymbols']
cff.topDictIndex[0].FamilyName = 'VoxScoreSymbols'
cff.topDictIndex[0].FullName = 'VoxScoreSymbols'
font.flavor = 'woff2'
font.save(dst)
result = TTFont(dst)
assert result['name'].getDebugName(1) == 'VoxScoreSymbols'
assert dst.stat().st_size < 150000
glyphs = [f.getGlyphSet() for f in (original, result)]
for cp in codes:
    traces = []
    for f, gs in zip([original, result], glyphs):
        name = f.getBestCmap()[cp]
        pen = RecordingPen()
        gs[name].draw(pen)
        traces.append((pen.value, f['hmtx'][name]))
    assert traces[0] == traces[1], hex(cp)
print('Compared outlines and horizontal metrics:',len(codes), 'bytes:',dst.stat().st_size)
