#!/bin/bash
# Two pretend PCs and a local bare repo. Never touches real chats. Usage: run.sh <full path of claude_chat_sync.pyw> <empty work dir>
EXE=$1; W=$2; cd "$W" || exit 1; W=$(cygpath -m "$PWD"); fail=0
git init -q --bare hub.git
mkdir -p A/data B/data
printf 'url=%s/hub.git\nproject=d:\\www\\demo\n' "$W" > A/data/config.txt
printf 'url=%s/hub.git\nproject=c:\\other place\\demo\n' "$W" > B/data/config.txt
PA=A/claude/d--www-demo; PB=B/claude/c--other-place-demo; mkdir -p $PA/memory
PW="correct horse battery"
sync() { CCS_PASSWORD="$PW" CCS_QUIET=${2:-0} CCS_DATA="$W/$1/data" CCS_PROJECTS="$W/$1/claude" python "$EXE" --once; rc=$?; OUT=$(cat $1/data/last-run.txt); return $rc; }
check() { if eval "$2"; then echo "PASS $1"; else echo "FAIL $1 | $OUT"; fail=1; fi; }
line() { printf '{"uuid":"%s","timestamp":"2026-12-%sT10:00:00.000Z","t":"বাংলা"}\n' "$1" "$2"; }
line a1 01 > $PA/s.jsonl; printf 'one\n' > $PA/memory/MEMORY.md; printf 'x\r\ny' > $PA/memory/note.md
sync A; PW="wrong password!!"; sync B
check "wrong password is refused" '[[ $OUT == error* ]] && [ ! -e $PB ]'
PW=; sync B; check "no password is refused" '[[ $OUT == error* ]] && [ ! -e $PB ]'
PW="correct horse battery"; sync B; PW=  # from here on both use the key saved on the PC
check "new files reach B byte for byte, at a different path" 'diff -r $PA $PB'
check "chat time is kept" '[ "$(date -u -r $PB/s.jsonl +%F)" = 2026-12-01 ]'
line b1 02 >> $PB/s.jsonl; sync B; sync A
check "B continues, A receives" 'cmp $PA/s.jsonl $PB/s.jsonl && grep -q b1 $PA/s.jsonl'
line a2 04 >> $PA/s.jsonl; line b2 03 >> $PB/s.jsonl; sync A; sync B; sync A
check "both continued: nothing lost, newest last" 'cmp $PA/s.jsonl $PB/s.jsonl && [ $(wc -l < $PA/s.jsonl) = 4 ] && tail -1 $PA/s.jsonl | grep -q a2'
echo fromA >> $PA/memory/MEMORY.md; echo fromB >> $PB/memory/MEMORY.md; echo A > $PA/memory/note.md; echo B > $PB/memory/note.md
sync A; sync B; sync A
check "memory edited on both: both kept" 'diff -r $PA $PB && grep -q fromA $PA/memory/MEMORY.md && grep -q fromB $PA/memory/MEMORY.md && [ $(ls $PA/memory | grep -c conflict) = 1 ]'
sync A; check "nothing to do is quiet" '[[ $OUT == "ok sent=0 received=0 deferred=0"* ]]'
line b3 05 >> $PB/s.jsonl; sync B; touch $PA/s.jsonl; sync A 120
check "chat in use is not rewritten" '[[ $OUT == *"deferred=1"* ]] && ! grep -q b3 $PA/s.jsonl'
line a3 06 >> $PA/s.jsonl; sync A 120; sync A; sync B
check "in use and continued: all lines arrive later" 'cmp $PA/s.jsonl $PB/s.jsonl && [ $(wc -l < $PA/s.jsonl) = 6 ]'
printf '{"half' >> $PA/s.jsonl; sync A; sync B
check "half-written line is not sent" '! grep -q half $PB/s.jsonl && grep -q half $PA/s.jsonl'
printf '"}\n' >> $PA/s.jsonl; sync A; sync B
check "finished line is sent" 'cmp $PA/s.jsonl $PB/s.jsonl'
rm $PB/s.jsonl; sync B; check "deleted on B stays deleted, A keeps it" '[ ! -e $PB/s.jsonl ] && [ -e $PA/s.jsonl ]'
line a4 07 > $PA/p.jsonl; line b4 07 > $PB/q.jsonl; sync A & sync B & wait; sync A; sync B; sync A
check "both syncing at once" '[ -e $PA/q.jsonl ] && [ -e $PB/p.jsonl ]'
mv hub.git gone.git; line a5 08 >> $PA/p.jsonl; sync A; check "offline gives an error" '[[ $OUT == error* ]]'
mv gone.git hub.git; sync A; sync B; check "recovers when back online" 'cmp $PA/p.jsonl $PB/p.jsonl'
git init -q --bare code.git; git init -q src; (cd src; echo code > index.php; git add .; git -c user.name=t -c user.email=t@t commit -qm x; git push -q ../code.git HEAD:main)
sed -i 's/hub.git/code.git/' A/data/config.txt; sync A
check "refuses a repo holding other code" '[[ $OUT == error* ]] && [ $(git --git-dir=code.git rev-list --count main) = 1 ]'
check "no real identity in commits" '[ "$(git --git-dir=hub.git log --format=%ae main | sort -u)" = chat-sync@localhost ]'
objects() { git --git-dir=hub.git rev-list --objects --all; git --git-dir=hub.git cat-file --batch-all-objects --batch; }
check "repo shows no chat text, file name or project name" '! objects | grep -aqiE "uuid|timestamp|MEMORY|demo|fromA|jsonl|বাংলা"'
python -c "
import random; random.seed(1)
for i in range(9000): print('{\"uuid\":\"%d\",\"timestamp\":\"2026-12-09T10:00:00.000Z\",\"t\":\"%x\"}' % (i, random.getrandbits(400)))" | tr -d '\r' > $PA/big.jsonl
sed -i 's/code.git/hub.git/' A/data/config.txt; sync A; sync B; line a9 10 >> $PA/big.jsonl; sync A; sync B
check "big chat arrives whole, a new line re-sends only its end" 'cmp $PA/big.jsonl $PB/big.jsonl && [ $(stat -c %s $PA/big.jsonl) -gt 1000000 ] && [ $(git --git-dir=hub.git diff --name-only main~1 main | wc -l) = 2 ]'
git clone -q -b main hub.git evil; f=$(cd evil; ls -S data/*/0 | head -1); printf X | dd of=evil/$f bs=1 seek=40 conv=notrunc 2>/dev/null
(cd evil; git -c user.name=t -c user.email=t@t commit -qam x; git push -q origin main); cp $PB/big.jsonl keep; rm B/data/state-*; echo '{"b":1}' >> $PB/big.jsonl; cp $PB/big.jsonl keep; sync B
check "changed repo data is noticed, local chat untouched" '[[ $OUT == error* ]] && cmp keep $PB/big.jsonl'
rm -rf old.git; git init -q --bare old.git; git init -q o; (cd o; echo x > .claude-chat-sync; git add .; git -c user.name=t -c user.email=t@t commit -qm x; git push -q ../old.git HEAD:main)
sed -i 's/hub.git/old.git/' A/data/config.txt; PW="correct horse battery"; sync A
check "unencrypted repo of the old version is refused" '[[ $OUT == error* ]] && [ $(git --git-dir=old.git rev-list --count main) = 1 ]'
exit $fail
