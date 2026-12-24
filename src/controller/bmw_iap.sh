#!/bin/sh
trap "" 1
# On the NBT, from RAM: stops BMW's io-fs-media that reads the iPhone's Bluetooth channel (/dev/IAP1), and starts it again
# with its own arguments and environment when the file "done" appears, or after <seconds> whatever happened to the caller.
#   bmw_iap.sh <seconds>      folder: the script's own. OWNER=<pid>: also when that program is gone (wireless.sh), then our others end too
D=/fs/ram3/nbt-bmw; LOG=$D/log; ME=/opt/share/bin/io-fs-media
find_it() { pidin ar | while read p n a; do case "$n $a" in "$ME "*dev=/dev/IAP1,*mount=/fs/btipod,*) echo $p;; esac; done; }
P=$(find_it); set -- "$1" $P
if [ "$1" = restore ]; then   # only the second half, with what was saved: nobody brought it back
  [ -n "$P" ] && { echo "BMW's program is already running: $P" >> $LOG; echo finished >> $LOG; exit 0; }
  [ -s $D/args -a -s $D/env ] || { echo "no saved arguments" >> $LOG; exit 1; }
  echo "starting it with the saved arguments" > $LOG
else
if [ $# -ne 2 ]; then echo "not exactly one process found: $P - doing nothing" > $LOG; exit 1; fi
pidin -p $2 ar | while read p n a; do [ "$n" = "$ME" ] && echo "$a"; done > $D/args
pidin -p $2 env | while read p n e; do [ "$p" = "$2" ] && echo "$e"; done > $D/env
if [ ! -s $D/args -o ! -s $D/env ]; then echo "could not save its arguments - doing nothing" > $LOG; exit 1; fi
if [ "$1" = check ]; then echo "check: found $2" > $LOG; exit 0; fi
echo "stopping $2" > $LOG; kill -TERM $2
t=0; while [ -n "$(find_it)" -a $t -lt 10 ]; do sleep 1; t=$((t+1)); done
if [ -n "$(find_it)" ]; then echo "did not stop" >> $LOG; exit 1; fi
echo "stopped" >> $LOG
t=0; while [ ! -f $D/done -a $t -lt $1 ]; do sleep 1; t=$((t+1))
  [ -z "$OWNER" ] || kill -0 $OWNER 2>/dev/null || { echo "the controller $OWNER is gone" >> $LOG; slay -f -s TERM nbtwifi >/dev/null 2>&1; break; }; done
fi
rm -f /fs/ram3/nbt-usb/on; N=/fs/ram3/nbt-aa-native; if [ -f $N/nbt_carplay.real ]; then x=; [ -f $N/nbt_carplay ] && read x < $N/nbt_carplay 2>/dev/null
  case "$x" in "#!"*|"") mv -f $N/nbt_carplay.real $N/nbt_carplay;; *) rm -f $N/nbt_carplay.real;; esac; fi   # a fresh real one is there already: keep it
slay -f -s TERM btlink >/dev/null 2>&1; sleep 2
if [ -n "$(find_it)" ]; then echo "BMW already started it itself: $(find_it)" >> $LOG
else
  # subshell: BMW's environment stays out of the rest of this script
  ( cd /; unset SSH_CLIENT SSH_CONNECTION SSH_TTY USER LOGNAME MAIL HOME; for v in $(cat $D/env); do export "$v"; done
    exec /bin/on -d -p 10r $ME $(cat $D/args) </dev/null >/dev/null 2>&1 )
  t=0; while [ -z "$(find_it)" -a $t -lt 10 ]; do sleep 1; t=$((t+1)); done
  if [ -z "$(find_it)" ]; then echo "DID NOT START again" >> $LOG; [ -n "$OWNER" -o "$1" = restore ] || echo finished >> $LOG; exit 1; fi
  sleep 2; echo "started again: $(find_it)" >> $LOG
fi
# "Corrupted file system detected" (errno 302) from /fs/btipod is not damage: it is the answer as long as the iPhone has
# not yet let BMW's program in. So: a new Bluetooth connection, then wait until the folder opens.
look() { rm -f $D/ls; ls /fs/btipod > $D/ls 2>&1 & l=$!; w=0; while kill -0 $l 2>/dev/null && [ $w -lt 4 ]; do sleep 1; w=$((w+1)); done
  if kill -0 $l 2>/dev/null; then kill -9 $l; echo "ls does not answer" > $D/ls; return 2; fi
  grep "failed" $D/ls >/dev/null && return 1; grep "^Music" $D/ls >/dev/null; }
bl() { ( export LD_LIBRARY_PATH=/lib:/usr/lib:/opt/sys/lib:/opt/conn/lib; exec $D/btlink $(cat $D/phone) $1 ) >> $LOG 2>&1; }
# After a session nbt_knob gives the iPhone back to the car too (selection, ~8 s later BTDConnectAs). Both at the same time: the Bluetooth
# service stopped answering and the iPhone's link was stuck, no CarPlay and no calls (car 2026-12-13, 2 of 6). So: first it, then we.
settle() { t=0; while [ $t -lt 25 ]; do l=; grep "\[BT\]" /fs/ram3/nbt-aa-native/knob.log 2>/dev/null | tail -30 > $D/bt
    while read x; do case "$x" in *"fkt C11): "*|*"no connect needed"*|*"nothing to connect"*|*"given up"*) l=;; *"Audio off"*|*"Audio on ("*|*"no phone is the car"*|*BTDConnectAs*) l=1;; esac; done < $D/bt
    [ -n "$l" ] || break; sleep 1; t=$((t+1)); done; [ $t = 0 ] || { echo "waited for nbt_knob's Bluetooth: $t s" >> $LOG; sleep 1; }; }
nocall() { x=; [ -f /fs/ram3/nbt-cp-call ] && read x < /fs/ram3/nbt-cp-call; case "$x" in ""|"0 0"*) ;; *) return 1;; esac
  [ ! -s /fs/ram3/nbt-aa-callinfo ] || grep '"number":" *"' /fs/ram3/nbt-aa-callinfo >/dev/null; }
[ -s $D/phone ] || { echo "btipod: no iPhone address (Android session), BMW's program waits by itself" >> $LOG; echo finished >> $LOG; exit 0; }
settle; h=
r=1; while [ $r -le 2 ]; do
  if ! bl c; then
    if [ -z "$h" ] && nocall && bl d; then h=1; echo "the phone was disconnected and is connected again" >> $LOG; continue; fi
    echo "btipod: the iPhone did not connect, BMW's program waits for it by itself" >> $LOG; break; fi
  t=0; while [ $t -lt 15 ]; do sleep 2; t=$((t+1)); look; k=$?
    if [ $k = 0 ]; then echo "btipod WORKS (connection $r, look $t)" >> $LOG; r=9; break; fi
    if [ $k = 2 ]; then echo "btipod: BMW's program does not answer, no more looks" >> $LOG; r=9; break; fi; done
  [ $r -lt 9 ] && { x=; read x < $D/ls; echo "btipod did not open yet (connection $r): $x" >> $LOG; }
  r=$((r+1))
done
echo finished >> $LOG
