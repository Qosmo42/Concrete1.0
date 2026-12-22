#!/bin/bash
# 실제 드라이브 벤치마크 (읽기 전용). 사용자가 직접 실행: sudo 필요.
#   ./bench_real.sh <disk번호> <마운트경로> <볼륨 내 폴더>
#   예: ./bench_real.sh 6 "/Volumes/MyDrive" photos
# 쓰기 없음: tar 스트림은 디스크에 저장하지 않고 바로 해시만 계산.
set -euo pipefail
[ $# -eq 3 ] || { echo "usage: $0 <disk번호> <마운트경로> <폴더>"; exit 2; }
N=$1; MP=$2; F=$3; DEV=/dev/rdisk$N
cd "$(dirname "$0")"
OUT=$(mktemp -d)
diskutil info disk$N | grep -E "Media Name|Volume Name|Disk Size" || true
read -rp "위 디스크가 대상 exFAT 볼륨 맞음? (y/N) " ok; [ "$ok" = y ] || exit 1
sudo -v

echo "== 1) 계획만 (메타데이터만 읽음)"
sudo ./ordered_tar.py --plan-only "$DEV" "$F"

echo "== 2) 물리 순서 읽기"
sudo purge
/usr/bin/time -p bash -c "sudo ./ordered_tar.py '$DEV' '$F' | ./hashcmp.py --save '$OUT/ordered.json' -"

echo "== 3) 일반 tar (마운트 경유, 파일 순서)"
sudo purge
/usr/bin/time -p bash -c "tar -cf - -C '$MP' '$F' | ./hashcmp.py --save '$OUT/plain.json' -"

echo "== 4) 해시 비교"
./hashcmp.py "$OUT/ordered.json" "$OUT/plain.json"
echo "결과 폴더: $OUT"
