#!/bin/sh
# Wireless CarPlay and Android Auto on the NBT: starts and ends nbtwifi, btlink and nbt_carplay
# --wireless by itself.
#
#   wireless.sh start | stop | status
#   ("run" is the program itself; "auto" is called at boot from cluster-trace.sh, see armed below)
#
# Beside it: conf (PHONE CAR SSID PASS CHANNEL, optional STATE ANDROID ANYPHONE), nbtwifi,
# rtw8821a_fw.bin, btlink, bmw_iap.sh, shim/libusbdi.so.2.
#
# When it begins: the key is on, native_service waits for a phone, the Wi-Fi adapter is there and
# the iPhone is connected to the car over Bluetooth. It makes way for an iPhone on the cable. BMW's
# own iPod program is stopped only meanwhile.
#
# Wireless Android Auto (optional: conf ANDROID=<the Android phone's Bluetooth address>, nbtwifi-aa,
# aashim/libusbdi.so.2): when no iPhone but that phone is connected to the car over Bluetooth, our
# Wi-Fi runs with nbtwifi-aa; once the phone's Android Auto "head unit server" answers on it,
# native_service is shown an Android phone in accessory mode (usb list: 18d1:2d01 on bus 9 device 1)
# and ./oneplus_native for it loads aashim (USB over our Wi-Fi). The iPhone's path is not changed by
# any of this. ANDROID=no: no Android Auto.
#
# With aabt beside it (aabt.c) the phone gets our Wi-Fi over the car's Bluetooth instead (no head
# unit server): BMW's iPod program stops and BMW's 'IAP' is lent to the Android phone only during
# its session, then both come back.
#
# conf ANYPHONE=1: any phone that is connected to the car over Bluetooth, not only PHONE and ANDROID
# (those two then only count as known ones): "btlink - w" says which are iPhones and which have
# Android Auto. Of several the one used last; a running session is never ended for another phone. A
# phone that never worked here gets two tries and is then left alone until it leaves ("skip").
#
# Writes to /fs/ram3. Beside itself only: the start counter, "last-phone" (the phone used last),
# "known-phones" (those that worked), logs ("logs", at most ~10 MB) and the CarPlay identity
# (STATE). Shell builtins where possible: the NBT is busy.
case $0 in /*) H=${0%/*} ;; */*) H=$(cd ${0%/*}; pwd) ;; *) H=$(pwd) ;; esac
R=/fs/ram3
W=$R/nbt-wl
B=$R/nbt-bmw
U=$R/nbt-usb
N=$R/nbt-aa-native
REALUSB=/usr/sbin/usb
USBNAME=/bin/usb
LIBS=/lib:/usr/lib:/opt/sys/lib:/opt/conn/lib
TMPDIR=$R   # here-docs: the NBT has no writable /tmp; not exported, BMW's program must not inherit it
STABLE=180   # seconds after which a start, or a session, counts as survived
TICK=2   # seconds between looks at a running session
IDLE=5   # ... and while waiting
# seconds an Android phone may take to show Android Auto when an iPhone waits, or when it never
# worked here (BMW lets it in after up to 146 s)
AAWAIT=180
# switching phones: after a session, seconds to wait for the next phone before BMW's iPod program
# gets back (next_ready); after a CarPlay that only broke off (the iPhone stayed on our Wi-Fi), this
# long for the iPhone alone
SWAP=12
KNOB=25
# seconds the same iPhone keeps priority after its CarPlay dropped (it left our Wi-Fi or the session
# ended): an Android phone waits meanwhile (keeps), unless the driver chose another phone in iDrive's
# Bluetooth menu. Not when the iPhone is gone from the car's Bluetooth too: that can be told only when
# the host program keeps it there during CarPlay ("Maintain Bluetooth" ticked)
CPWAIT=20
Z=$H/logs
# on the disk: events.txt, every line of say at once (survives a sudden restart), and the full logs
# of the last KEEP sessions
KEEP=20

say() {
  l="$(date +%T) $*"
  echo "$l" >> $W/log
  echo "$l" >> $Z/events.txt
} 2>/dev/null

alive() { [ -n "$1" ] && kill -0 $1 2>/dev/null; }

has() {
  l=
  while read l; do
    case "$l" in *"$2"*) return 0 ;; esac
  done < $1
  return 1
} 2>/dev/null

pid_of() {
  x=
  [ -f $1 ] && read x < $1
  echo "$x"
}

# Guard against a restart loop: "starts" counts the starts and sessions during which the NBT died.
# It goes up before one begins and back to 0 when it was survived: STABLE seconds, an ended session,
# the key off, a stop. With 2, "auto" starts nothing any more. (The disk is qnx6: what was written
# less than ~10 s before a sudden restart may be lost.)
put() { echo "$2" > $1.n && mv -f $1.n $1; } 2>/dev/null

count() {
  x=$(pid_of $H/starts)
  case "$x" in ""|*[!0-9]*) x=0 ;; esac
  echo $x
}

arm() {
  SINCE=0
  x=$(count)
  [ -n "$ARMED" ] && [ "$x" = "$ARMED" ] && return
  ARMED=$((x+1))
  put $H/starts $ARMED
}

disarm() {
  [ -n "$ARMED" ] || return
  ARMED=
  put $H/starts 0
}

older() {
  SINCE=$((SINCE+$1))
  [ $SINCE -lt $STABLE ] || disarm
}

keep_log() {
  # $1: how the session ended
  x=$(pid_of $Z/nr)
  case "$x" in ""|*[!0-9]*) x=0 ;; esac
  x=$((x%KEEP+1))
  put $Z/nr $x
  {
    echo "$(date) $1"
    pidin info | grep FreeMem
    tail -100 $W/log
    echo "--- BMW iPod"
    cat $B/log
    echo "--- Bluetooth"
    tail -200 $W/bt.log
    echo "--- native_service"
    tail -200 $N/native.log
    for y in $(ls -t $N/carplay-*.log); do
      echo "--- $y"
      tail -1500 $y
      break
    done
    echo "--- Wi-Fi"
    tail -3000 $W/wifi.log
  } > $Z/new.txt 2>/dev/null
  mv -f $Z/new.txt $Z/session-$x.txt
} 2>/dev/null

# 0 on, 1 off, 2 unknown (no file, or not what it should be): nothing begins with 2, but a session
# does not end because of it
key_on() {
  k=
  [ -f $R/nbt-aa-keyposition ] && read k < $R/nbt-aa-keyposition
  case "$k" in
    *'"accessory":1'*|*'"running":1'*) return 0 ;;
    *'"running":0'*'"accessory":0'*) return 1 ;;
  esac
  return 2
}

# is process $1 really a $2? (a number from a file may belong to somebody else by now)
is() {
  [ -n "$1" ] && kill -0 $1 2>/dev/null || return 1
  case "$(pidin -p $1 ar 2>/dev/null)" in *"$2"*) return 0 ;; esac
  return 1
}

procs() {
  pidin ar 2>/dev/null | while read p n a; do
    case "$p $n $a" in [0-9]*"$1"*) [ $p = $$ ] || echo $p ;; esac
  done
}

usb_now() { USBS=$(LD_LIBRARY_PATH=$LIBS $REALUSB 2>/dev/null); }

adapter() {
  case "$USBS" in *0x2357*0x011e*) return 0 ;; esac
  return 1
}

# an iPhone, or Android Auto running
wired() {
  case "$USBS" in *0x05ac*|*0x18d1*0x2d0[01]*) return 0 ;; esac
  return 1
}

# a stand-in, not the real program
script() {
  l=
  read l < $1
  case "$l" in "#!"*) return 0 ;; esac
  return 1
} 2>/dev/null

# 0 there, 1 not there, 3 not known (the Bluetooth service did not answer, also after a second
# look): that is not "gone"
near_s() {
  v=$(LD_LIBRARY_PATH=$LIBS $H/btlink $PHONE s 2>/dev/null)
  r=$?
  [ $r = 3 ] && { sleep 1; v=$(LD_LIBRARY_PATH=$LIBS $H/btlink $PHONE s 2>/dev/null); r=$?; }
  return $r
}

iphone_near() {
  near_s
  [ -n "$ANYPHONE" ] && return $r
  case "$v" in
    *"others 0"*|*"no answer"*|"") ;;
    *)
      [ "$v" = "$OTHERS" ] ||
        say "WARNING: one more device is connected over Bluetooth, the iPhone may connect slowly ($v)"
      ;;
  esac
  OTHERS=$v
  return $r
}

# ---- any phone (ANYPHONE=1)
# $FOUND: "iphone=<address> android=<address> other=<address>", what is connected now; 3 not known
who() {
  v=$(LD_LIBRARY_PATH=$LIBS $H/btlink - w 2>/dev/null)
  r=$?
  [ $r = 0 ] || { sleep 1; v=$(LD_LIBRARY_PATH=$LIBS $H/btlink - w 2>/dev/null); r=$?; }
  [ $r = 0 ] || { r=3; return 3; }
  FOUND=
  n=0
  for x in $v; do
    case $x in
      iphone=*|android=*|other=*)
        y=${x#*=}
        [ "$y" = "$ANDROID0" ] && x=android=$y
        # the two in conf: their kind is known, whatever BMW's list says (car 2026-12-19)
        [ "$y" = "$PHONE0" ] && x=iphone=$y
        FOUND="$FOUND $x"
        n=$((n+1))
        ;;
    esac
  done
  o=$SKIP
  SKIP=
  # gone: next time it gets new tries
  for x in $o; do case "$FOUND " in *"=$x "*) SKIP="$SKIP $x" ;; esac; done
  [ "$n" = "$OTHERS" ] || {
    [ $n -gt 1 ] &&
      say "WARNING: $n devices are connected over Bluetooth, connecting may be slow"
    OTHERS=$n
  }
  return 0
}

skipped() {
  case "$SKIP " in *" $1 "*) return 0 ;; esac
  return 1
}

known() {
  [ "$1" = "$PHONE0" ] || [ "$1" = "$ANDROID0" ] && return 0
  [ -f $H/known-phones ] || return 1
  while read x; do
    [ "$x" = "$1" ] && return 0
  done < $H/known-phones
  return 1
}

# it works with this phone: known from now on, and the one used last (the disk is written only when
# that changes)
used() {
  [ -n "$ANYPHONE" ] || return 0
  GUEST=
  known $1 || { echo $1 >> $H/known-phones; say "new phone remembered"; }
  [ "$(pid_of $H/last-phone)" = "$1" ] || put $H/last-phone $1
}

# a try with a phone that never worked failed. Not counted among the 5 failures: somebody's phone
# must not stop the driver's
guest() {
  if [ "$GUEST" = "$1" ]; then
    GN=$((GN+1))
  else
    GUEST=$1
    GN=1
  fi
  [ $GN -ge 2 ] && {
    SKIP="$SKIP $1"
    GUEST=
    say "this phone is not ready (connect it with the cable once), left alone until it leaves"
  }
  return 0
}

# ---- the iPhone's priority after its CarPlay dropped (CPWAIT)
# CPHOLD: seconds since it dropped, empty: no priority. CPAA: an Android phone that waits for it. ATURN:
# the Android phone's turn next, also before an iPhone on the car's Bluetooth
dropped() {
  CPHOLD=
  CPAA=
  ATURN=
  # with "Maintain Bluetooth" ticked the host program leaves the iPhone on the car's Bluetooth during
  # CarPlay: "the iPhone left" then means it is gone from there too. Unticked (or not known: an older
  # host program, which never took it off) it is off the car's Bluetooth anyway (car 2026-12-20)
  [ "$(pid_of $R/nbt-cp-bt-mode)" = off ] || return 0
  CPHOLD=0
  CPSAID=
  CPMENU=$(menu)
}

cp_older() { [ -z "$CPHOLD" ] || CPHOLD=$((CPHOLD+$1)); }

no_hold() {
  CPHOLD=
  CPAA=
  ATURN=
}

# the last use of iDrive's own Bluetooth device menu, as the host program's nbt_knob saw it: "[BT]
# iDrive's device menu (from 2021): 00:11:22:33:44:55 selection 03" (car 2026-12-19; 01 telephone, 02 audio)
menu() { grep "iDrive's device menu" $N/knob.log 2>/dev/null | tail -1; }

# a line of menu(): another phone ticked, or the iPhone unticked
chose() {
  case "$1" in *"device menu"*" selection "*) ;; *) return 1 ;; esac
  x=${1##*"): "}
  y=$(echo "${x%% *}" | sed 'y/abcdef/ABCDEF/')
  if [ "$y" = "$PHONE" ]; then
    [ "${x##* }" = 00 ]
  else
    [ "${x##* }" != 00 ]
  fi
}

# 0: the iPhone still has priority
keeps() {
  [ -n "$CPHOLD" ] || return 1
  if [ $CPHOLD -ge $CPWAIT ]; then
    CPHOLD=
    [ -n "$CPSAID" ] && say "the iPhone's priority is over"
    return 1
  fi
  x=$(menu)
  if [ -n "$x" ] && [ "$x" != "$CPMENU" ] && chose "$x"; then
    CPHOLD=
    ATURN=1
    say "the driver chose another phone in iDrive's Bluetooth menu: the iPhone's priority ends"
    return 1
  fi
  return 0
}

# the Android phone $1 waits for the iPhone? (WAITS: one does)
held_back() {
  keeps || return 1
  CPAA=$1
  WAITS=1
  [ -n "$CPSAID" ] || { CPSAID=1; say "the iPhone keeps priority $CPWAIT s after CarPlay dropped: Android Auto waits"; }
  return 0
}

# whom to connect: 0 an iPhone ($PHONE), 2 an Android phone ($ANDROID), 1 nobody (WAITS: an Android
# phone waits for the iPhone's priority), 3 Bluetooth does not answer
pick() {
  WAITS=
  if [ -z "$ANYPHONE" ]; then
    iphone_near
    case $r in
      0)
        [ -n "$CPHOLD$ATURN" ] && android_near && {
          [ -n "$ATURN" ] && return 2
          CPAA=$ANDROID
        }
        return 0
        ;;
      3) return 3 ;;
    esac
    [ $r = 1 ] && android_near && { held_back $ANDROID && return 1; return 2; }
    return 1
  fi
  who || return 3
  l=$(pid_of $H/last-phone)
  i=
  a=
  li=
  la=
  # the last one; else a known phone before a new one
  for x in $FOUND; do
    y=${x#*=}
    skipped $y && continue
    case $x in
      iphone=*)
        [ "$y" = "$l" ] && { li=$y; continue; }
        [ -n "$i" ] && { known $i || ! known $y; } || i=$y
        ;;
      android=*)
        [ "$ANDROID0" = no ] || [ ! -x $H/nbtwifi-aa ] && continue
        [ "$y" = "$l" ] && { la=$y; continue; }
        [ -n "$a" ] && { known $a || ! known $y; } || a=$y
        ;;
    esac
  done
  [ -n "$li" ] && i=$li
  [ -n "$la" ] && a=$la
  # an iPhone first, unless the Android phone was used last or has its turn
  if [ -n "$i" ] && [ -z "$la" ] && [ -z "$ATURN" -o -z "$a" ]; then
    [ -n "$CPHOLD" ] && [ -n "$a" ] && CPAA=$a
    PHONE=$i
    return 0
  fi
  [ -n "$a" ] || return 1
  held_back $a && return 1
  ANDROID=$a
  return 2
}

# an Android phone that has not shown anything for $1 seconds: does an iPhone get its turn? At once,
# unless the Android phone was used last
iphone_waits() {
  if [ -z "$ANYPHONE" ]; then
    iphone_near
    return $?
  fi
  who || return 1
  i=
  for x in $FOUND; do
    case $x in iphone=*) skipped ${x#*=} || i=1 ;; esac
  done
  if [ $1 -ge $AAWAIT ]; then
    if [ -n "$i" ]; then
      SKIP="$SKIP $ANDROID"
      return 0
    fi
    return 1
  fi
  [ -n "$i" ] && [ "$(pid_of $H/last-phone)" != "$ANDROID" ]
}

# what nbtwifi says, as one word in $W/st (no search through a growing log); the log is cut at 3000
# lines "wifi" = a session: the iPhone is on our Wi-Fi AND iAP2 began. Either may come first: one
# that knows the network joins before Bluetooth. Which station is the iPhone, nbtwifi tells ("the
# iPhone joined the Wi-Fi: station 2"), anew for every run of nbt_carplay; "station 2 joined" alone
# may be any device. j: the iPhone's station. A farewell comes as "reason 8: station 1 gone: left".
listen() {
  n=0
  s=0
  j=
  b=
  m=0
  while read l; do
    echo "$l" >> $W/wifi.log
    n=$((n+1))
    [ $n -ge 3000 ] && { mv -f $W/wifi.log $W/wifi.prev; n=0; }
    case "$l" in
      *"Android Auto: the phone answers"*) echo aa > $W/st ;;
      *"Android Auto: oneplus_native is here"*) echo aarun > $W/st ;;
      *"Android Auto relay ended"*) echo aaend > $W/st ;;
      *"waiting for nbt_carplay"*) b=; echo up > $W/st ;;
      *"nbt_carplay is ready"*)
        b=
        j=
        s=$((s+1))
        echo "ready $s" > $W/st
        ;;
      *"iAP2 over Bluetooth begins"*)
        b=1
        if [ -n "$j" ]; then
          echo wifi > $W/st
        else
          echo bt > $W/st
        fi
        ;;
      *"the iPhone joined the Wi-Fi: station "*)
        j=${l##*station }
        rm -f $W/left
        [ -n "$b" ] && echo wifi > $W/st
        ;;
      *"station "*" gone: network ends"*) ;;   # our own end, "ended" follows
      # watch: back within 60 s, or over
      *"station "*" gone: "*)
        a=${l#*station }
        [ "${a%% *}" = "$j" ] && { j=; : > $W/left; [ -n "$b" ] && echo bt > $W/st; }
        ;;
      *"nbt_carplay is gone"*)
        b=
        j=
        echo gone > $W/st
        ;;
      # only a note: nothing is restarted because of it
      *"link check: "*)
        m=$((m+1))
        [ $m -le 20 ] && say "NOTE: ${l#*link check: }"
        ;;
      *"no Bluetooth channel"*) echo nobt > $W/st ;;
    esac
  done
  echo ended > $W/st
}

st() {
  S=
  [ -f $W/st ] && read S X < $W/st
  [ -n "$S" ]
}

# must we end? $1: seconds since the last look. 1: yes, $WHY says why; END=1: that is no failure
may() {
  [ -f $W/stop ] && { WHY="asked to stop"; END=1; return 1; }
  key_on
  case $? in
    1)
      off=$((off+$1))
      [ $off -ge 8 ] && { WHY="the ignition is off"; END=1; return 1; }
      ;;
    *) off=0 ;;
  esac
  looked=$((looked+$1))
  [ $looked -ge 4 ] || return 0
  looked=0
  usb_now   # 4 s: this starts a program
  wired && { WHY="an iPhone is on the cable"; END=1; return 1; }
  adapter || { WHY="the Wi-Fi adapter was pulled out"; return 1; }
  return 0
}

# waits for one of the words $2.. up to $1 seconds; stops early when nbtwifi ends or "may" says so
await() {
  t=$1
  shift
  while [ $t -gt 0 ]; do
    st
    for a in $*; do [ "$S" = $a ] && return 0; done
    [ "$S" = ended ] && return 1
    may 1 || return 1
    sleep 1
    t=$((t-1))
    cp_older 1
  done
  return 1
}

no() {
  [ -n "$WHY" ] || say "$1"
  return 1
}

names() {
  # native_service finds phones with "usb" and runs ./nbt_carplay: stand-ins
  mkdir -p $U
  cat > $U/usb.new <<'X'
#!/bin/sh
TMPDIR=UDIR   # for the here-doc below: the NBT has no writable /tmp
# Exactly the real tool, unless wireless.sh lives and our adapter is in (its number is in the file
# "hide"). Then the real list without the adapter: native_service takes it for an Android phone and,
# with a phone plugged in at the same time, sees "several devices" and starts nothing (its
# find_phone). With the file "on" also the wireless bridge, but never beside a phone on the cable.
p=
[ $# = 0 ] && [ -f UDIR/hide ] && read p < UDIR/hide
[ -n "$p" ] && kill -0 $p 2>/dev/null || exec REALUSB "$@"

out() {
  if [ -n "$b" ] && [ -z "$h" ]; then
    cat <<E   # no printf on the NBT; the here-doc gives back the last newline
${b%"$NL"}
E
    case "$v" in
      ""|2239) ;;
      05ac|18d1) phone=1 ;;
      *) case "$c" in 01|02|03|08|09|0e) ;; *) other="$other $a/$v" ;; esac ;;
    esac
  fi
  b=
  h=
  v=
  c=
  a=
}

b=
h=
v=
c=
a=
phone=
other=
NL='
'
REALUSB 2>/dev/null | {
  while IFS= read -r l; do
    case "$l" in "Device Address"*|"USB "*) out ;; esac
    case "$l" in
      "Device Address"*) a=${l##*: } ;;
      "Vendor "*) v=${l#*0x}; v=${v%% *} ;;
      "Product "*0x011e*) [ "$v" = 2357 ] && h=1 ;;
      "Class "*)
        [ -z "$c" ] && { c=${l#*0x}; c=${c%% *}; }
        ;;
    esac
    b="$b$l$NL"
  done
  out
  if [ -f UDIR/aa ] && [ -z "$phone" ]; then
    echo '
USB 9 (wireless)

Device Address             : 1
Vendor                     : 0x18d1 (Google)
Product                    : 0x2d01 (Android Auto, Wi-Fi)
Class                      : 0x00 (Independent per interface)
'
    exit 0
  fi
  [ -f UDIR/on ] && [ -z "$phone" ] || exit 0
  # something that might be an Android phone: native_service first looks at it alone (10 looks);
  # what it then leaves alone is none
  if [ -n "$other" ]; then
    n=0
    o=
    [ -f UDIR/other ] && read n o < UDIR/other
    [ " $o" = "$other" ] || n=0
    n=$((n+1))
    echo "$n$other" > UDIR/other
    [ $n -gt 10 ] || exit 0
  fi
  echo '
USB 9 (wireless)

Device Address             : 1
Vendor                     : 0x1d6b (NBT)
Product                    : 0x0104 (wireless CarPlay)
Class                      : 0x00 (Independent per interface)
'
}
exit 0
X
  sed -e "s#REALUSB#$REALUSB#g" -e "s#UDIR#$U#g" $U/usb.new > $U/usb.tmp && [ -s $U/usb.tmp ] &&
    chmod 755 $U/usb.tmp && mv -f $U/usb.tmp $U/usb
  rm -f $U/usb.new
  [ -s $U/usb ] || { rm -f $U/usb; say "failed to make the usb list program"; return 1; }
  case "$(ls -l $USBNAME 2>/dev/null)" in *nbt-usb*) ;; *) ln -sP $U/usb $USBNAME ;; esac
  case "$(ls -l $USBNAME 2>/dev/null)" in
    *nbt-usb*) ;;
    *) say "failed to make the usb list name"; return 1 ;;
  esac
}

player() {
  # only while a wireless session runs; finish puts the original back
  [ -x $N/nbt_carplay ] || { say "missing: $N/nbt_carplay"; return 1; }
  # also when boot.sh put a fresh one there
  script $N/nbt_carplay || mv -f $N/nbt_carplay $N/nbt_carplay.real
  {
    echo '#!/bin/sh'
    echo 'case " $* " in *" --wireless "*)'
    echo "export LD_LIBRARY_PATH=$H/shim:\$LD_LIBRARY_PATH NBT_MIC_PREPRO=0"
    echo "set -- \"\$@\" --state ${STATE:-$R/nbt-wl-state};; esac"
    echo "exec $N/nbt_carplay.real \"\$@\""
  } > $N/nbt_carplay.tmp
  chmod 700 $N/nbt_carplay.tmp && mv -f $N/nbt_carplay.tmp $N/nbt_carplay
  mkdir -p ${STATE:-$R/nbt-wl-state}
  chmod 700 ${STATE:-$R/nbt-wl-state}
}

aa_player() {
  # only while an Android session runs; finish_aa puts the original back. Bus 9 device 1 only: a
  # phone on the cable as before
  [ -x $N/oneplus_native ] || { say "missing: $N/oneplus_native"; return 1; }
  script $N/oneplus_native || mv -f $N/oneplus_native $N/oneplus_native.real
  {
    echo '#!/bin/sh'
    echo 'case " $* " in *" 9 1 "*)'
    echo "export LD_LIBRARY_PATH=$H/aashim:\$LD_LIBRARY_PATH NBT_AA_WIFI_PORT=7277 NBT_AA_BUS=9 NBT_AA_DEV=1;; esac"
    echo "exec $N/oneplus_native.real \"\$@\""
  } > $N/oneplus_native.tmp
  chmod 700 $N/oneplus_native.tmp && mv -f $N/oneplus_native.tmp $N/oneplus_native
}

original_aa() {
  [ -f $N/oneplus_native.real ] || return
  if script $N/oneplus_native || [ ! -f $N/oneplus_native ]; then
    mv -f $N/oneplus_native.real $N/oneplus_native
  else
    rm -f $N/oneplus_native.real
  fi
}

# 0 the Android phone is connected to the car over Bluetooth, 1 not, 3 not known
android_near() {
  [ -n "$ANDROID" ] || return 1
  LD_LIBRARY_PATH=$LIBS $H/btlink $ANDROID s >/dev/null 2>&1
  a=$?
  [ $a = 3 ] && { sleep 1; LD_LIBRARY_PATH=$LIBS $H/btlink $ANDROID s >/dev/null 2>&1; a=$?; }
  return $a
}

begin_aa() {
  UPNOW=1
  AA=1
  rm -f $W/st $U/aa
  [ -f $W/wifi.log ] && mv -f $W/wifi.log $W/wifi.prev
  [ -x $H/nbtwifi-aa ] && [ -f $H/aashim/libusbdi.so.2 ] ||
    { say "missing: nbtwifi-aa or aashim"; return 1; }
  BTAA=
  [ -x $H/aabt ] && BTAA=1
  (
    cd $W
    # beacons not held: an Android phone dozes, else it loses them (2026-12-18)
    export LD_LIBRARY_PATH=$LIBS NBTWIFI_FW=$H NBTWIFI_PASS="$PASS" NBTWIFI_NOHOLD=1
    # the phone comes to us (TCP 5288), we do not go to its head unit server
    [ -n "$BTAA" ] && export NBTWIFI_AA_NOHUS=1
    (
      echo 'exec 2>&1; echo $$ > wifi.pid; exec "$@"' | cat > go.sh
      sh go.sh $H/nbtwifi-aa carplay "$SSID" "$CHANNEL" 864000 $CAR
    ) | listen
  ) </dev/null >/dev/null 2>&1 &
  await 25 up aa aarun || { no "the Wi-Fi part did not start"; return 1; }
  names && aa_player || return 1
  TRIED=1
  if [ -n "$BTAA" ]; then
    aa_bt || return 1
    say "Android Auto: the Wi-Fi is on, the phone gets it over Bluetooth"
  else
    say "Android Auto: the Wi-Fi is on, waiting for the phone (its Android Auto: Start head unit server)"
  fi
  return 0
}

# Android Auto's start over the car's Bluetooth (aabt.c): BMW's iPod program stopped as for CarPlay,
# then aabt borrows BMW's 'IAP' for the phone; $R/nbt-bt-iap says so until BMW's is back (leftovers
# puts it back when we were killed meanwhile)
aa_bt() {
  bs=
  t=0
  while [ -z "$bs" ] && [ $t -lt 10 ]; do
    l=
    while read l; do
      case "$l" in *"(BSSID) "*) bs=${l##*"(BSSID) "}; bs=${bs%% *} ;; esac
    done < $W/wifi.log
    [ -n "$bs" ] || { sleep 1; t=$((t+1)); }
  done 2>/dev/null
  [ -n "$bs" ] || { no "nbtwifi-aa did not tell its address"; return 1; }
  if held; then
    rm -f $B/phone   # no iPhone address: bmw_iap.sh does not call one
  else
    rm -f $B/done $B/log
    mkdir -p $B
    chmod 700 $B
    # no iPhone address: bmw_iap.sh does not call one
    cp $H/bmw_iap.sh $H/btlink $B/ && chmod 700 $B/btlink && rm -f $B/phone ||
      { say "failed to copy"; return 1; }
    OWNER=$ME sh $B/bmw_iap.sh 86400 </dev/null >/dev/null 2>&1 &
    BMW=$!
    t=0
    until has $B/log stopped; do
      t=$((t+1))
      if [ $t -gt 15 ] || ! alive $BMW; then
        say "could not stop BMW's iPod program: $(cat $B/log 2>/dev/null)"
        return 1
      fi
      may 1 || return 1
      sleep 1
    done
  fi
  case "$bs" in
    ??:??:??:??:??:??) ;;
    *) no "nbtwifi-aa told a bad address: $bs"; return 1 ;;
  esac
  rm -f $W/aabt.log
  (
    cd $W
    # the guard keeps BMW's single "turn down" place busy when the phone asks (aabt.c)
    export LD_LIBRARY_PATH=$LIBS NBTWIFI_PASS="$PASS" NBTAA_GUARD="${AAGUARD:-1}"
    exec /bin/on -p 30 $H/aabt 86400 $ANDROID "$SSID" $bs
  ) </dev/null > $W/aabt.log 2>&1 &
  # $R/nbt-bt-iap only once aabt has touched BMW's IAP: before that (bad arguments, no Bluetooth
  # service) there is nothing to give back
  t=0
  until has $W/aabt.log "IAP borrowed"; do
    t=$((t+1))
    has $W/aabt.log "IAP not borrowed" && touch $R/nbt-bt-iap
    if [ $t -gt 10 ] || has $W/aabt.log "aabt: over" || has $W/aabt.log "bad arguments"; then
      no "aabt did not get ready: $(tail -1 $W/aabt.log 2>/dev/null)"
      return 1
    fi
    sleep 1
  done
  touch $R/nbt-bt-iap
}

aabt_end() {
  # aabt gives BMW its IAP back itself; when it cannot, or was killed, "aabt restore"
  [ -f $R/nbt-bt-iap ] || return 0
  for p in $(procs "$H/aabt"); do kill $p 2>/dev/null; done
  t=0
  while [ -n "$(procs "$H/aabt")" ] && [ $t -lt 25 ]; do
    sleep 1
    t=$((t+1))
  done
  if has $W/aabt.log "BMW's IAP back"; then
    say "BMW's IAP is back"
  else
    LD_LIBRARY_PATH=$LIBS $H/aabt restore >> $W/aabt.log 2>&1
    if has $W/aabt.log "BMW's IAP back"; then
      say "BMW's IAP is back (restore)"
    else
      say "BMW's IAP DID NOT COME BACK: $(tail -1 $W/aabt.log 2>/dev/null)"
    fi
  fi
  rm -f $R/nbt-bt-iap
}

# the Android session: as long as the phone is connected to the car; Android Auto itself may come
# and go meanwhile
watch_aa() {
  shown=
  c=0
  q=0
  away=0
  mute=0
  while :; do
    sleep $TICK
    older $TICK
    may $TICK || return 1
    st
    case "$S" in
      ended) WHY="the Wi-Fi program ended"; return 1 ;;
      aa|aarun)
        [ -n "$shown" ] || {
          touch $U/aa
          shown=1
          AAOK=1
          say "Android Auto: the phone answered, showing it on the screen"
          used $ANDROID
        }
        ;;
      aaend)
        [ -n "$shown" ] && {
          rm -f $U/aa
          shown=
          say "Android Auto: the link ended, waiting again"
        }
        ;;
    esac
    # the phone off the car's Bluetooth: twice in a row, 4 s apart (it was 30 s: switching phones
    # in iDrive waited for it)
    q=$((q+TICK))
    if [ $q -ge 4 ]; then
      q=0
      android_near
      case $? in
        1)
          away=$((away+4))
          [ $away -ge 8 ] && { WHY="the Android phone left the car"; END=1; return 1; }
          ;;
        0) away=0 ;;
      esac
    fi
    c=$((c+TICK))
    [ $c -ge 10 ] || continue
    c=0
    [ -z "$shown" ] || { mute=0; continue; }   # not while Android Auto is on the screen
    # nobody left to let the phone in (2026-12-19: the phone was back within 30 s and waited for
    # nothing): from the beginning
    [ -n "$BTAA" ] && [ -z "$(procs "$H/aabt")" ] && {
      WHY="the Bluetooth part of Android Auto stopped"
      [ -n "$AAOK" ] && END=1
      return 1
    }
    mute=$((mute+10))
    iphone_waits $mute && { WHY="an iPhone came: CarPlay for it"; END=1; return 1; }
    [ -n "$ANYPHONE" ] && [ $mute -ge $AAWAIT ] && ! known $ANDROID && {
      WHY="Android Auto did not answer within $mute s"
      SKIP="$SKIP $ANDROID"
      return 1
    }
  done
}

finish_aa() {
  rm -f $U/aa
  P=$(pid_of $W/wifi.pid)
  alive $P && kill $P
  t=0
  while alive $P && [ $t -lt 8 ]; do
    sleep 1
    t=$((t+1))
  done
  alive $P && kill -9 $P
  rm -f $W/wifi.pid
  t=0
  while [ -n "$(procs 'oneplus_native.real')" ] && [ $t -lt 10 ]; do
    sleep 1
    t=$((t+1))
  done
  original_aa
  [ -n "$BTAA" ] || return 0
  BTAA=
  aabt_end
  next_ready && return 0
  touch $B/done
  t=0
  while alive $BMW && [ $t -lt 150 ]; do
    sleep 1
    t=$((t+1))
  done
  has $B/log finished || bmw_again
  l=
  while read x; do
    case "$x" in *btipod*|*"DID NOT START"*|*"did not stop"*) l=$x ;; esac
  done < $B/log
  say "BMW's iPod program: ${l:-no word}"
} 2>/dev/null

# the Bluetooth channel did not open: up to 3 more tries ($nb) in the same session
bt_again() {
  nb=$((nb+1))
  [ $nb -le 3 ] || return 1
  if [ $nb = 2 ] && [ -z "$HEALED" ]; then
    heal || return 1
  fi
  say "${1:-the Bluetooth channel did not open}, trying again ($nb)"
  echo "ready $SEEN" > $W/st
  bt_go
}

# The iPhone's link to the car can get stuck: "connected", but neither CarPlay's channel nor the
# calls' one opens, until the phone's Bluetooth is switched off and on. The same from here: the
# whole phone off once, it comes back by itself (car 2026-12-14: 15 s). Never during a call.
nocall() {
  x=
  [ -f $R/nbt-cp-call ] && read x < $R/nbt-cp-call
  case "$x" in ""|"0 0"*) ;; *) return 1 ;; esac
  [ ! -s $R/nbt-aa-callinfo ] || grep '"number":" *"' $R/nbt-aa-callinfo >/dev/null
}

heal() {
  HEALED=1
  nocall ||
    { say "Bluetooth is stuck, but there is a call: the phone is not disconnected"; return 0; }
  alive "$BP" && { kill $BP; sleep 1; }
  BP=
  say "Bluetooth is stuck: disconnecting the phone and waiting until it is back"
  LD_LIBRARY_PATH=$LIBS $H/btlink $PHONE d >> $W/bt.log 2>&1 &
  HP=$!
  t=0
  while alive $HP && [ $t -lt 65 ]; do
    may 1 || { kill $HP; return 1; }
    sleep 1
    t=$((t+1))
  done
  if wait $HP; then
    say "the phone is back after $t s"
  else
    say "the phone did not come back ($t s)"
  fi
  HP=
  st
  [ "$S" = gone ] && { await 40 ready || return 1; }
  [ "$S" = ready ] && SEEN=$X
  return 0
}

bt_go() {
  alive "$BP" && { kill $BP; sleep 1; }
  LD_LIBRARY_PATH=$LIBS $H/btlink $PHONE >> $W/bt.log 2>&1 &
  BP=$!
}

begin() {
  UPNOW=1
  HEALED=
  [ -n "$ANYPHONE" ] && ! known $PHONE && HEALED=1   # a guest's phone is never taken off the car's Bluetooth
  rm -f $W/st $W/bt.log $W/left
  [ -f $W/wifi.log ] && mv -f $W/wifi.log $W/wifi.prev
  if held; then
    # bmw_iap.sh reads it only when it gives BMW's program back
    echo $PHONE > $B/phone.n && chmod 600 $B/phone.n && mv -f $B/phone.n $B/phone ||
      { say "failed to copy"; return 1; }
  else
    rm -f $B/done $B/log
    mkdir -p $B
    chmod 700 $B
    cp $H/bmw_iap.sh $H/btlink $B/ && chmod 700 $B/btlink && echo $PHONE > $B/phone &&
      chmod 600 $B/phone || { say "failed to copy"; return 1; }
    OWNER=$ME sh $B/bmw_iap.sh 86400 </dev/null >/dev/null 2>&1 &
    BMW=$!
    t=0
    until has $B/log stopped; do
      t=$((t+1))
      if [ $t -gt 15 ] || ! alive $BMW; then
        say "could not stop BMW's iPod program: $(cat $B/log 2>/dev/null)"
        return 1
      fi
      may 1 || return 1
      sleep 1
    done
  fi
  (
    cd $W
    export LD_LIBRARY_PATH=$LIBS NBTWIFI_FW=$H NBTWIFI_PASS="$PASS"
    (
      echo 'exec 2>&1; echo $$ > wifi.pid; exec "$@"' | cat > go.sh
      sh go.sh $H/nbtwifi carplay "$SSID" "$CHANNEL" 864000 $CAR
    ) | listen
  ) </dev/null >/dev/null 2>&1 &
  await 25 up || { no "the Wi-Fi part did not start"; return 1; }
  names && player || return 1
  touch $U/on
  await 40 ready || { no "nbt_carplay did not get ready ($S)"; return 1; }
  SEEN=$X
  nb=0
  TRIED=1
  bt_go
  while :; do
    # the iPhone's priority after CarPlay dropped, with an Android phone waiting: only until it is over
    jw=60
    [ -n "$CPHOLD" ] && [ -n "$CPAA" ] && jw=$((CPWAIT-CPHOLD))
    [ $jw -gt 60 ] && jw=60
    [ $jw -lt 1 ] && jw=1
    await $jw wifi nobt gone || {
      if [ -z "$WHY" ] && [ -n "$CPHOLD" ] && [ -n "$CPAA" ] && [ $CPHOLD -ge $CPWAIT ]; then
        CPHOLD=
        ATURN=1
        WHY="the iPhone did not come back within $CPWAIT s after CarPlay dropped"
        END=1
        return 1
      fi
      no "the iPhone did not join the Wi-Fi ($S)"
      return 1
    }
    e=
    case $S in
      wifi) break ;;
      gone)
        e="nbt_carplay ended before the iPhone came"
        await 40 ready || { no "nbt_carplay did not get ready ($S)"; return 1; }
        SEEN=$X
        ;;
    esac
    bt_again "$e" || { no "${e:-the Bluetooth channel does not open}"; return 1; }
  done
  say "iPhone connected"
  no_hold
  used $PHONE
  return 0
}

lost() {
  wait_s=$((wait_s+1))
  [ $((wait_s*TICK)) -gt 60 ] && { WHY="the link did not come back ($S)"; return 1; }
  return 0
}

# the session; comes back when it is over: reason in $WHY, END=1 it ended well
watch() {
  again=0
  was=
  while :; do
    sleep $TICK
    older $TICK
    may $TICK || return 1
    st || continue
    [ "$S" = "$was" ] || { was=$S; wait_s=0; }
    case $S in
      ended) WHY="the Wi-Fi program ended"; return 1 ;;
      wifi)
        joined=$((joined+1))
        [ $joined -gt 30 ] && again=0
        ;;
      ready)
        [ "$X" = "$SEEN" ] && { lost || return 1; continue; }   # still waiting for the Bluetooth channel
        # ours was used up: the session ended, nbt_carplay waits for the next
        SEEN=$X
        nb=0
        joined=0
        again=$((again+1))
        [ $again -gt 3 ] && { WHY="the link broke $again times in a row"; return 1; }
        iphone_near
        [ $? = 1 ] && { WHY="the iPhone left"; END=1; dropped; return 1; }
        say "the link broke, connecting again ($again)"
        bt_go
        wait_s=0
        ;;
      nobt)
        iphone_near
        [ $? = 1 ] && { WHY="the iPhone left"; END=1; dropped; return 1; }
        bt_again || { WHY=${WHY:-the Bluetooth channel does not open}; return 1; }
        was=ready
        wait_s=0
        continue
        ;;
      bt|gone)
        script $N/nbt_carplay || {
          [ -f $N/nbt_carplay ] && {
            say "native_service restarted: our nbt_carplay again"
            player
            end_carplay
          }
        }
        lost || return 1
        continue
        ;;
    esac
    wait_s=0
  done
}

finish() {
  # whatever was started goes, BMW's program comes back
  [ -n "$UPNOW" ] || return
  UPNOW=
  [ -n "$AA" ] && { AA=; finish_aa; return; }
  rm -f $U/on
  alive "$BP" && kill $BP
  BP=
  alive "$HP" && kill $HP
  HP=
  for p in 1 2 3 4; do
    end_carplay || break
    sleep 1
  done
  P=$(pid_of $W/wifi.pid)
  alive $P && kill $P
  t=0
  while alive $P && [ $t -lt 8 ]; do
    sleep 1
    t=$((t+1))
  done
  alive $P && kill -9 $P
  rm -f $W/wifi.pid
  if next_ready cp; then
    for p in 1 2 3 4; do
      end_carplay
      sleep 1
    done
    original
    return
  fi
  touch $B/done
  # native_service may have been about to start one more: it would sit there for a minute and keep
  # the cable's CarPlay away
  t=0
  while alive $BMW && [ $t -lt 150 ]; do
    [ $t -lt 8 ] && end_carplay
    sleep 1
    t=$((t+1))
  done
  end_carplay
  original
  has $B/log finished || bmw_again
  l=
  while read x; do
    case "$x" in *btipod*|*"DID NOT START"*|*"did not stop"*) l=$x ;; esac
  done < $B/log
  say "BMW's iPod program: ${l:-no word}"
} 2>/dev/null

carplay_pid() {
  pidin ar 2>/dev/null | while read p n a; do
    case "$n $a" in *nbt_carplay*" --wireless"*) echo $p ;; esac
  done
}

# BMW's iPod program did not come back (its script ended badly or was killed): with the saved
# arguments, up to 5 times
bmw_again() {
  [ -s $B/args ] || return
  [ -n "$(procs bmw_iap.sh)" ] && return
  [ -n "$(procs dev=/dev/IAP1)" ] && { BMWTRY=0; return; }
  BMWTRY=$((BMWTRY+1))
  [ $BMWTRY -gt 5 ] && return
  say "BMW's iPod program is not running, starting it ($BMWTRY)"
  [ -f $B/bmw_iap.sh ] || cp $H/bmw_iap.sh $H/btlink $B/
  sh $B/bmw_iap.sh restore </dev/null >/dev/null 2>&1
}

# Switching phones: a session ended well and a phone is connected to the car already (another, or
# the same one again): BMW's iPod program stays stopped and the next session begins at once. Giving
# it back and stopping it again cost 8-24 s, and when an iPhone that wanted CarPlay was back, about
# 2 minutes. During CarPlay the host program takes the iPhone off the car's Bluetooth ("Maintain
# Bluetooth" off), so after CarPlay ($1=cp) an Android phone is taken only when the iPhone left our
# Wi-Fi first ($W/left, from listen). HELD: bmw_iap.sh still holds BMW's program stopped.
next_ready() {
  [ -n "$END" ] && [ -z "$QUIT" ] && [ ! -f $W/stop ] && alive "$BMW" &&
    has $B/log stopped && ! has $B/log finished || return 1
  m=$SWAP
  [ "$1" = cp ] && [ ! -f $W/left ] && m=$KNOB
  t=0
  hw=
  while :; do
    key_on || return 1
    [ -f $W/stop ] && return 1
    usb_now
    wired && return 1
    adapter || return 1
    pick
    case $? in
      0) HELD=1 ;;
      2) [ "$1" = cp ] && [ ! -f $W/left ] && [ -z "$ATURN$hw" ] || HELD=1 ;;
    esac
    [ -n "$HELD" ] && { say "the next phone is connected already: BMW's iPod program stays stopped"; return 0; }
    # an Android phone waits for the iPhone's priority: BMW's iPod program stays stopped meanwhile
    [ -n "$WAITS" ] && hw=1
    [ $t -ge $m ] && [ -z "$WAITS" ] && return 1
    sleep 2
    t=$((t+2))
    cp_older 2
  done
}

# the held stop of BMW's program is taken over by the session that begins now
held() {
  [ -n "$HELD" ] || return 1
  HELD=
  alive "$BMW" && has $B/log stopped && ! has $B/log finished
}

# no session took it after all: BMW's program comes back
let_go() {
  HELD=
  touch $B/done
  t=0
  while alive $BMW && [ $t -lt 150 ]; do
    sleep 1
    t=$((t+1))
  done
  has $B/log finished || bmw_again
  l=
  while read x; do
    case "$x" in *btipod*|*"DID NOT START"*|*"did not stop"*) l=$x ;; esac
  done < $B/log
  say "BMW's iPod program: ${l:-no word}"
} 2>/dev/null

# what an earlier one of us left when it was killed
hide() {
  if adapter; then
    [ -n "$HID" -a -f $U/hide ] || {
      mkdir -p $U
      names && echo $ME > $U/hide && HID=1
    }
  elif [ -n "$HID" ]; then
    rm -f $U/hide
    HID=
  fi
}

leftovers() {
  rm -f $U/on $U/aa
  [ -f $R/nbt-bt-iap ] && { say "an earlier controller left BMW's IAP borrowed"; aabt_end; }
  for x in "$H/nbtwifi" "$H/btlink"; do
    for p in $(procs "$x"); do say "leftover process $p ($x)"; kill $p 2>/dev/null; done
  done
  end_carplay
  t=0
  while [ -n "$(procs bmw_iap.sh)" ] && [ $t -lt 200 ]; do
    [ $t = 0 ] && say "waiting until the earlier one has brought BMW's program back"
    sleep 1
    t=$((t+1))
  done
  [ -z "$(procs 'nbt_carplay.real')" ] && original
  [ -z "$(procs 'oneplus_native.real')" ] && original_aa
  bmw_again
}

original() {
  [ -f $N/nbt_carplay.real ] || return
  if script $N/nbt_carplay || [ ! -f $N/nbt_carplay ]; then
    mv -f $N/nbt_carplay.real $N/nbt_carplay
  else
    rm -f $N/nbt_carplay.real
  fi
}

end_carplay() {
  P=$(carplay_pid)
  [ -n "$P" ] && kill $P 2>/dev/null
  [ -n "$P" ]
}

# a session ended badly: one more failure, unless it was the turn (TRIED) of a phone that never
# worked here
failed() {
  if [ -n "$ANYPHONE" ] && [ -n "$TRIED" ] && ! known $1; then
    guest $1
  else
    fails=$((fails+1))
  fi
}

over() {
  say "$E"
  finish
  [ -n "$HELD" ] && [ -z "$END" ] && let_go   # a failed session never keeps BMW's program held
  disarm
  keep_log "$E"
  d=$((fails*10))
  while [ $d -gt 0 -a ! -f $W/stop ]; do
    sleep 1
    d=$((d-1))
  done
}

run() {
  trap "" 1
  mkdir -p $W
  chmod 700 $W
  old=$(pid_of $W/pid)
  if is "$old" wireless.sh; then
    echo "already running ($old)"
    exit 1
  fi
  # a lock without its owner is old
  if ! mkdir $W/lock 2>/dev/null; then
    sleep 2
    old=$(pid_of $W/pid)
    if is "$old" wireless.sh; then
      echo "already running ($old)"
      exit 1
    fi
  fi
  mkdir -p $W/lock
  rm -f $W/stop
  ME=$$
  echo $ME > $W/pid
  HID=
  usb_now
  hide
  sleep 1
  [ "$(pid_of $W/pid)" = $ME ] || { echo "another one is already running"; exit 1; }
  BMWTRY=0   # a stop asked in the first second stays (it was removed here: the stop test lost it)
  [ -f $W/log ] && mv -f $W/log $W/log.prev
  . $H/conf || exit 1
  for v in "$PHONE" "$CAR" "$SSID" "$PASS" "$CHANNEL"; do
    [ -n "$v" ] || { say "conf is incomplete"; bye; exit 1; }
  done
  PHONE0=$PHONE
  ANDROID0=$ANDROID
  SKIP=
  GUEST=
  GN=0
  OTHERS=
  HELD=
  QUIT=
  no_hold
  trap 'QUIT=1; say "got a signal"; finish; [ -n "$HELD" ] && let_go; bye; exit 0' 15 2
  mkdir -p $Z 2>/dev/null
  [ -f $Z/events.txt ] && tail -3000 $Z/events.txt > $Z/events.n 2>/dev/null &&
    mv -f $Z/events.n $Z/events.txt
  echo "=== $(date)" >> $Z/events.txt
  ARMED=
  arm
  V=
  [ -f $H/version ] && read V < $H/version
  say "controller started${V:+ ($V)}"
  fails=0
  last=
  leftovers
  while [ ! -f $W/stop ]; do
    usb_now
    hide
    [ -f $B/log ] && ! has $B/log finished && bmw_again
    key_on
    case $? in
      0) key=1 ;;
      1)
        key=
        fails=0
        SKIP=
        GUEST=
        no_hold
        disarm
        ;;
      *) key= ;;
    esac
    if [ -z "$key" ]; then
      [ "$k" = "" ] && w="the ignition state is not known" || w="the ignition is off"
    elif ! has $R/nbt-aa-state state=waiting_for_phone; then
      w="the CarPlay service is busy or not ready yet"
    else
      if wired; then
        w="an iPhone is on the cable"
        SKIP=
        GUEST=   # the cable is what makes a new phone ready
      elif ! adapter; then
        w="no Wi-Fi adapter"
        fails=0
      elif [ $fails -ge 5 ]; then
        w="5 failures in a row: waiting until the ignition goes off or the adapter is pulled out"
      else
        pick
        case $? in
          0)
            arm
            say "connecting wireless CarPlay"
            last=
            WHY=
            END=
            TRIED=
            joined=0
            off=0
            looked=0
            wait_s=0
            begin && watch
            if [ -n "$END" ]; then
              fails=0
              E="ended: $WHY"
            else
              [ $joined -gt 30 ] && fails=0
              failed $PHONE
              E="failed ($fails): ${WHY:-did not start}"
            fi
            over
            continue
            ;;
          2)
            arm
            say "connecting wireless Android Auto"
            no_hold
            last=
            WHY=
            END=
            TRIED=
            AAOK=
            off=0
            looked=0
            begin_aa && watch_aa
            if [ -n "$END" ]; then
              fails=0
              E="Android Auto ended: $WHY"
            else
              [ -n "$AAOK" ] && fails=0
              failed $ANDROID
              E="Android Auto failed ($fails): ${WHY:-did not start}"
            fi
            over
            continue
            ;;
          3) w="Bluetooth does not answer" ;;
          *)
            w="the iPhone is not connected to the car's Bluetooth"
            [ -n "$ANYPHONE" ] && w="no phone with CarPlay or Android Auto on Bluetooth"
            [ -n "$WAITS" ] && w="the iPhone's priority after CarPlay dropped, Android Auto waits"
            ;;
        esac
      fi
    fi
    [ -n "$HELD" ] && let_go
    [ "$w" = "$last" ] || { say "waiting: $w"; last=$w; }
    d=$IDLE
    [ -n "$HID" ] || d=$((IDLE*2))
    sleep $d
    older $d
    cp_older $d
  done
  [ -n "$HELD" ] && let_go
  say "controller stopped"
  bye
}

# no rmdir on the NBT
bye() {
  disarm
  rm -f $U/hide $U/on $U/aa $W/pid $W/stop
  rm -rf $W/lock 2>/dev/null
}

case $1 in
  run) run ;;
  start)
    trap "" 1
    sh $H/wireless.sh run </dev/null >/dev/null 2>&1 &
    sleep 1
    echo "started"
    ;;
  auto)
    trap "" 1
    old=$(pid_of $W/pid)
    is "$old" wireless.sh && exit 0   # boot.sh also runs when only the CarPlay programs restart
    n=$(count)
    if [ $n -ge 2 ]; then
      [ -f $H/gave-up ] ||
        put $H/gave-up "$(date): $n starts in a row did not end well (the NBT restarted), no more automatic starts"
      exit 1
    fi
    sh $H/wireless.sh run </dev/null >/dev/null 2>&1 &
    ;;
  stop)
    P=$(pid_of $W/pid)
    if ! is "$P" wireless.sh; then
      echo "not running"
      exit 0
    fi
    touch $W/stop
    t=0
    while alive $P && [ $t -lt 200 ]; do
      sleep 1
      t=$((t+1))
    done
    alive $P && { echo "DID NOT STOP"; exit 1; }
    echo "stopped"
    ;;
  status)
    P=$(pid_of $W/pid)
    is "$P" wireless.sh && echo "running ($P)" || echo "not running"
    echo "unfinished starts: $(count)"
    cat $H/gave-up 2>/dev/null
    cat $W/log 2>/dev/null | tail -12
    ;;
  *) echo "wireless.sh start|stop|status|auto"; exit 2 ;;
esac
