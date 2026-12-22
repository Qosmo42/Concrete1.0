#!/bin/bash
# Build a fragmented exFAT test image. Usage: make_testimg.sh <workdir>
# Result: <workdir>/test.dmg (detached). Touches nothing but <workdir>.
set -euo pipefail
W=${1:?workdir}; mkdir -p "$W"; IMG="$W/test.dmg"; MP="$W/mnt"
rm -f "$IMG"; mkdir -p "$MP"
hdiutil create -fs ExFAT -size 2g -layout GPTSPUD -volname EXTEST "$IMG" >/dev/null
hdiutil attach -nobrowse -mountpoint "$MP" "$IMG" >/dev/null
trap 'hdiutil detach "$MP" >/dev/null 2>&1 || true' EXIT
T="$MP/data"; mkdir -p "$T"

# 1) filler so later writes must reuse holes
free=$(df -k "$MP" | awk 'NR==2{print $4}')
dd if=/dev/urandom of="$MP/filler.bin" bs=1m count=$(( free/1024 - 500 )) 2>/dev/null

# 2) thousands of small files (incl. Korean names), nested
python3 - "$T" <<'PY'
import os, random, sys
random.seed(1); T = sys.argv[1]
for i in range(4000):
    d = os.path.join(T, f"폴더{i % 37:02d}", f"sub{i % 5}")
    os.makedirs(d, exist_ok=True)
    name = f"파일_{i:05d}.bin" if i % 3 else f"file_{i:05d}.dat"
    with open(os.path.join(d, name), "wb") as f:
        f.write(os.urandom(random.randint(1, 64 * 1024)))
PY
sync

# 3) punch holes: delete every 3rd file
python3 - "$T" <<'PY'
import os, sys
fs = sorted(set(os.path.join(d, f) for d, _, fn in os.walk(sys.argv[1]) for f in fn
            if f.endswith(".bin") and not f.startswith("._")))
n = 0
for p in fs[2::3]:
    for q in (p, os.path.join(os.path.dirname(p), "._" + os.path.basename(p))):
        try: os.remove(q)
        except FileNotFoundError: pass
    n += 1
print("deleted", n, "of", len(fs))
PY
sync

sync; hdiutil detach "$MP" >/dev/null; hdiutil attach -nobrowse -mountpoint "$MP" "$IMG" >/dev/null  # commit frees
echo "free after holes: $(df -k "$MP" | awk 'NR==2{print $4}')KB"
# 4) fragmented files written into holes
python3 - "$T" <<'PY'
import os, sys   # round-robin appends with fsync -> FAT-chained, fragmented files
T = sys.argv[1]
specs = {"frag_big_10m.bin": 10 << 20, "frag_small_3m.bin": 3 << 20,
         "inter_a.bin": 2 << 20, "inter_b.bin": 2 << 20}
fh = {n: open(os.path.join(T, n), "ab") for n in specs}
left = dict(specs)
while left:
    for n in list(left):
        k = min(left[n], 96 * 1024 + 123)
        fh[n].write(os.urandom(k)); fh[n].flush(); os.fsync(fh[n].fileno())
        left[n] -= k
        if not left[n]: del left[n]; fh[n].close()
PY
: > "$T/empty.bin"; : > "$T/폴더00/빈파일"
echo "AppleDouble junk" > "$T/._should_skip"
# 5) more files after fragmentation
for i in $(seq 1 150); do head -c $((RANDOM*2)) /dev/urandom > "$T/late_$i.bin"; done
sync
rm "$MP/filler.bin"   # free filler so its clusters are not part of the folder
sync
echo "files: $(find "$T" -type f | wc -l)"
