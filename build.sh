#!/bin/sh
# The Psychology of Scarcity · Chapter 4 "How industries manufacture scarcity" (Constructivist Montage): one-command build.
# sources (SOURCES.jsonl) → print grade → voice (+ speech check) → reading check → events and cues → picture
# → score and sound → subtitles → master → poster → checks on the finished film.
# Needs the Lemo-Opuscar library (set LIB), set up with `setup.sh deps voice music`, and ffmpeg.
#   LIB=/path/to/lemo-opuscar sh build.sh
set -e
HERE=$(cd "$(dirname "$0")" && pwd)
LIB=${LIB:-/home/user/lemomo-ai/lemo-opuscar}
export LIB
[ -f "$LIB/core/render/video.mjs" ] || { echo "set LIB to the library folder"; exit 1; }
PY="$LIB/.venv/bin/python"
NAME=scarcity-ch4
cd "$HERE"
# 1. material: the archive files listed in SOURCES.jsonl (Wikimedia Commons renditions), only if raw/ is missing any
[ "$(ls raw 2>/dev/null | wc -l)" -ge 29 ] || python3 tools/fetch_sources.py
# 2. one print grade for everything, cut-outs, contact sheet
[ -f assets/dbcm1902.jpg ] || "$PY" tools/prep.py all
# 3. voice: Kokoro af_heart, then a speech check per line
[ -f voice/wav/v16.wav ] || "$PY" "$LIB/core/tts/tts.py" voice/lines.json voice/wav
"$PY" -c "import soundfile as sf,glob,json; json.dump({f[-7:-4]: round(sf.info(f).duration, 3) for f in sorted(glob.glob('voice/wav/v*.wav'))}, open('voice/wav/dur.json','w'))"
"$PY" "$LIB/core/tts/asr_check.py" voice/lines.json voice/wav --lang en || echo "(speech check: see above; proper names may differ in spelling)"
cd "$LIB"
export LEMO_ANGLE=${LEMO_ANGLE:-swiftshader}
# 4. reading time, sound events, subtitle cues (all from the page itself)
node core/render/readcheck.mjs "$HERE" --step 0.05
node core/render/events.mjs "$HERE"
node "$HERE/tools/cues.mjs"
# 5. picture
node core/render/video.mjs "$HERE" --fps 24 --workers ${WORKERS:-3} --out "$HERE/out/video.mp4"
# 6. sound, subtitles, master (grain 4)
"$PY" "$HERE/audio/mix.py"
"$PY" core/render/srt.py "$HERE/audio/cues.json" "$HERE/subtitles_en.srt"
sh core/render/mux.sh "$HERE/out/video.mp4" "$HERE/out/mix.wav" "$HERE/$NAME.mp4" 24 4
node core/render/still.mjs "$HERE" 66.9 --prefix poster_ --out "$HERE/out"
mv "$HERE/out/poster_66.9.jpg" "$HERE/poster.jpg"
# 7. checks on the finished film
"$PY" "$HERE/tools/rhythm_report.py" "$HERE/$NAME.mp4"
"$PY" "$HERE/tools/final_asr.py" "$HERE/$NAME.mp4"
echo "done: $HERE/$NAME.mp4"
