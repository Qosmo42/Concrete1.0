#!/bin/bash
# On this computer: the real wireless.sh and bmw_iap.sh in a make-believe NBT, with the host
# program's own find_phone() (ns.c) and a real USB list.
#
#   [SPEED=5] controller.sh <dash|ksh> [scenario...]
#
# Every test sees only the processes of its own folder. ksh: its own "sleep" is switched off, so
# that it is faster too. CTL=<another version>: the same tests for another controller.
SH=${1:-dash}
shift
export SPEED=${SPEED:-5}
HERE=$(cd "$(dirname "$0")"; pwd)
SRC=$HERE/..
CTL=${CTL:-$SRC/src/controller/wireless.sh}
BAD=0

# the names of all scenarios; those with any phone first
ANY_T="conf_android android_only android_only_own any_iphone any_guest any_not_ready any_android any_last any_silent any_bt_silent"
# switching phones without giving the NBT's iPod program back in between
SWITCH_T="switch_android switch_iphone switch_none switch_same switch_broke"
# the iPhone's priority for CPWAIT s after its CarPlay dropped
HOLD_T="cp_hold_back cp_hold_away cp_hold_gone cp_hold_none cp_hold_short"
# cases found in the car
FOUND_T="departures listen_lines other_device other_number bt_old bt_failed bt_gone airplane \
key_connecting cable_connecting cp_connecting adapter_connecting stop_connecting hangs_ready \
diagnostics stuck stuck_call stuck_no_help bt_silent stuck_returning knob_waiting $ANY_T \
aabt_ended $SWITCH_T $HOLD_T"
ALL="${*:-basic known_wifi vanishes cold cold_iphone cable android leaves breaks crashes bmw \
ignition short_ignition no_key adapter no_adapter address restart kill9 kill9_bmw bmw_recovery \
stale_pid three_at_once second_bt guard reboots stopping $FOUND_T}"
[ -x $HERE/build/ns ] || sh $HERE/build.sh ||
  { echo "BAD  the test program was not built"; exit 2; }
X() { cat > "$1"; chmod +x "$1"; }

key() {
  [ -n "$1" ] &&
    echo "{\"keyPosition\":{\"running\":$1,\"starting\":0,\"accessory\":$2}}" > $T/ram/nbt-aa-keyposition ||
    rm -f $T/ram/nbt-aa-keyposition
}

usbset() {
  {
    sed -n '1,/^Protocol/p' $HERE/usb-list.txt
    for ud in $*; do
      IFS=: read a v p c <<< "$ud"
      printf '\nDevice Address             : %s\nVendor                     : 0x%s (x)\nProduct                    : 0x%s (y)\nClass                      : 0x%s (z)\n' $a $v $p $c
    done
  } > $T/c/usb.tmp
  mv $T/c/usb.tmp $T/c/usb
}

AD=2:2357:011e:00
IP=3:05ac:12a8:00

# only this test's processes
P() {
  local w=${1#/}
  case "$T" in
    /tmp/nbtwl.????????) ;;
    *)
      echo "bad test folder: '$T'" >&2
      kill -TERM $$
      return
      ;;
  esac
  ps -axo pid=,command= | while read p l; do
    case "$l" in *"$T/"*"$w"*) [ $p = $$ ] || echo $p ;; esac
  done
}

setup() {
  # $1 USB devices
  T=$(mktemp -d /tmp/nbtwl.XXXXXXXX) && [ -d "$T" ] ||
    { echo "BAD: could not make the test folder"; exit 2; }
  export T ANDR=00:AA:AA:AA:AA:AA
  mkdir -p $T/h/shim $T/ram/nbt-aa-native $T/bin $T/c
  sed \
    -e "s#^R=/fs/ram3#R=$T/ram#" \
    -e "s#REALUSB=/usr/sbin/usb#REALUSB=$T/bin/realusb#" \
    -e "s#USBNAME=/bin/usb#USBNAME=$T/bin/usb#" \
    -e 's/ln -sP/ln -sf/' \
    -e "s#sh \$B/bmw_iap#$SH \$B/bmw_iap#g; s#sh go.sh#$SH go.sh#; s#sh \$H/wireless#$SH \$H/wireless#" \
    -e "s#^STABLE=180#STABLE=${STABLE:-180}#" \
    -e "s#^AAWAIT=180#AAWAIT=${AAW:-40}#" \
    -e "s#^CPWAIT=[0-9]*#CPWAIT=${CPW:-60}#" \
    -e "s#/bin/on -p 30#$T/bin/on30 -p 30#" $CTL > $T/h/wireless.sh
  sed \
    -e "s#/fs/ram3#$T/ram#g" \
    -e "s#^\(D=.*ME=\).*#\1$T/bin/io-fs-media#" \
    -e "s#/bin/on#$T/bin/on#g" \
    -e "s#ls /fs/btipod#$T/bin/lsipod#" \
    -e "s#export LD_LIBRARY_PATH=[^;]*;#:;#" $SRC/src/controller/bmw_iap.sh > $T/h/bmw_iap.sh
  # both, or one runs at full length
  [ $SH = ksh ] && for m in wireless.sh bmw_iap.sh; do
    { echo 'builtin -d sleep'; cat $T/h/$m; } > $T/h/k
    mv $T/h/k $T/h/$m
  done
  if [ -n "$MUT" ]; then
    ch=
    for m in $MUTF; do
      cp $T/h/$m $T/c/before
      sed -i.bak -e "$MUT" $T/h/$m
      cmp -s $T/c/before $T/h/$m || ch=1
    done
    [ -n "$ch" ] || { echo "BAD: the damage changed nothing: $MUT"; exit 3; }
  fi
  printf 'PHONE=00:11:22:33:44:55\nCAR=66:77:88:99:AA:BB\nSSID="nbt-wireless test"\nPASS=secret1234\nCHANNEL=36\n' > $T/h/conf
  key 1 1
  echo state=stopped > $T/ram/nbt-aa-state
  touch $T/c/iphone
  usbset ${1-$AD}
  X $T/bin/sleep <<'Y'
#!/bin/bash
exec /bin/sleep $(printf '%d.%03d' $(($1*1000/SPEED/1000)) $(($1*1000/SPEED%1000)))
Y
  printf '#!/bin/bash\ncat $T/c/usb\n' | X $T/bin/realusb
  mkdir $T/sbin
  cp $T/bin/realusb $T/sbin/usb   # the real usb: /usr/sbin/usb, found after /bin
  X $T/bin/pidin <<'Y'
#!/bin/bash
w=
[ "$1" = -p ] && { w=$2; shift 2; }
ps -axo pid=,command= | while read p a b; do
  [ -z "$w" -o "$w" = "$p" ] || continue
  case "$a" in
    */bash|*/dash|*/ksh|*/sh|bash|dash|ksh|sh)
      l="$b"
      [ "$a" = dash -o "$a" = ksh ] && l="$a $b"
      ;;
    *) l="$a $b" ;;
  esac
  case "$l" in
    *"$T/"*)
      case $1 in ar) echo "$p $l" ;; env) echo "$p x A=1 HOSTNAME=hu-intel" ;; esac
      ;;
  esac
done
Y
  X $T/bin/slay <<'Y'
#!/bin/bash
n=${!#}
$T/bin/pidin ar | while read p a b; do case "$a" in *"/$n") kill $p ;; esac; done
Y
  X $T/bin/io-fs-media <<'Y'
#!/bin/bash
date +%s%N > $T/c/ipodtime
trap 'exit 0' 15
while :; do /bin/sleep .1; done
Y
  X $T/bin/on <<'Y'
#!/bin/bash
[ "$HOSTNAME" = hu-intel ] || echo "BAD ENVIRONMENT" >> $T/c/errors
echo x >> $T/c/bmwstarts
[ -f $T/c/bmw_refuses ] && exit 0
shift 3
"$@" </dev/null >/dev/null 2>&1 &
Y
  X $T/bin/lsipod <<'Y'
#!/bin/bash
[ -f $T/c/iphone ] && printf '.\n..\nMusic\n' ||
  { echo "ls: readdir of '/fs/btipod' failed (Corrupted file system detected)" >&2; exit 1; }
Y
  X $T/ram/nbt-aa-native/nbt_carplay.orig <<'Y'
#!/bin/bash
w=cable
case " $* " in *" --wireless "*) w=wireless ;; esac
echo "$w lib=${LD_LIBRARY_PATH%%:*} $*" >> $T/c/runs
[ $w = wireless ] && case "$LD_LIBRARY_PATH" in
  $T/h/shim*) echo $$ > $T/c/cp ;;
  *) echo "without our library" >> $T/c/errors ;;
esac
trap 'exit 0' 15
k=0
while :; do
  /bin/sleep .1
  if [ $w = cable ]; then
    grep -q 0x05ac $T/c/usb || exit 0
  else
    [ -f $T/c/cp_end ] && { rm -f $T/c/cp_end; exit 0; }
    kill -0 $(cat $T/c/wifi 2>/dev/null) 2>/dev/null && k=0 || k=$((k+1))
    [ $k -gt 20 ] && exit 1
  fi
done
Y
  # the real nbt_carplay is an ELF: "script" tells it by the first line, which is not "#!"
  mv $T/ram/nbt-aa-native/nbt_carplay.orig $T/c/nbt_carplay.sh
  cc -x c -o $T/c/elf - 2>/dev/null <<Y
#include <unistd.h>
#include <stdlib.h>
int main(int c,char**v){char*a[40]={"bash","$T/c/nbt_carplay.sh"};int i;setenv("X_NAME",v[0],1);for(i=1;i<c&&i<37;++i)a[i+1]=v[i];execv("/bin/bash",a);return 1;}
Y
  cp $T/c/elf $T/ram/nbt-aa-native/nbt_carplay
  X $T/h/nbtwifi <<'Y'
#!/bin/bash
[ "$2" = "nbt-wireless test" ] && [ "$NBTWIFI_PASS" = secret1234 ] && [ "$3" = 36 ] &&
  [ "$5" = 66:77:88:99:AA:BB ] || {
    echo "bad arguments"
    echo "bad arguments $*" >> $T/c/errors
    exit 1
  }
kill -0 $(cat $T/c/wifi 2>/dev/null) 2>/dev/null &&
  echo "two nbtwifi at the same time" >> $T/c/errors
[ -n "$(cat $T/c/bmwruns 2>/dev/null)" ] && :
echo $$ > $T/c/wifi
trap 'exit 0' 15
was=
j=
N=1
rm -f $T/c/bt
echo "  1.0 waiting for nbt_carplay"
while [ ! -f $T/c/wifi_crash ]; do
  cp=
  [ -f $T/c/cp ] && read cp < $T/c/cp
  kill -0 $cp 2>/dev/null || cp=
  grep -q 0x2357 $T/c/usb || { echo "USB receive failed"; exit 1; }
  # nbtwifi closes the old session's channel, btlink ends
  if [ -n "$was" ] && [ "$cp" != "$was" ]; then
    was=
    echo "nbt_carplay is gone"
    [ -f $T/c/bt ] && kill $(cat $T/c/bt)
    rm -f $T/c/bt
  fi
  if [ -n "$cp" ] && [ -z "$was" ]; then
    was=$cp
    j=
    echo "nbt_carplay is here"
    [ -f $T/c/known_wifi -a ! -f $T/c/away ] && echo "station 1 joined"
    echo "nbt_carplay is ready: \"BMW\" [x]:7000, waiting for the iPhone over Bluetooth"
  fi
  b=
  [ -f $T/c/bt ] && read b < $T/c/bt
  if [ -n "$was" -a -z "$j" -a -n "$b" -a -f $T/c/iphone -a ! -f $T/c/nobt -a ! -f $T/c/hangs ]; then
    j=1
    echo "iAP2 over Bluetooth begins"
    /bin/sleep .1
    [ -f $T/c/known_wifi ] || echo "station 1 joined"
    [ -f $T/c/nojoin -o -f $T/c/away ] || echo "  2.0 the iPhone joined the Wi-Fi: station 1"
  fi
  [ -f $T/c/nobt ] && [ -z "$j" ] && [ -n "$was" -a -n "$b" ] && [ "$b" != "$nb" ] && {
    nb=$b
    rm -f $T/c/bt
    k=$(cat $T/c/nobt)
    [ $k -gt 1 ] && echo $((k-1)) > $T/c/nobt || rm -f $T/c/nobt
    kill $b
    echo "  2.0 no Bluetooth channel to the iPhone"
  }
  [ -f $T/c/inject ] && { mv $T/c/inject $T/c/inj2; cat $T/c/inj2; }
  [ -f $T/c/went ] && { rm -f $T/c/went; echo "reason 8: station 1 gone: left"; }
  [ -f $T/c/came ] && {
    rm -f $T/c/came
    echo "station 1 joined"
    echo "  3.0 the iPhone joined the Wi-Fi: station 1"
  }
  /bin/sleep .05
done
rm -f $T/c/wifi_crash
exit 139
Y
  X $T/h/btlink <<'Y'
#!/bin/bash
echo "$1 $2" >> $T/c/btcalls
[ "$2" = w ] && {
  [ -f $T/c/bt_mute ] && { echo "btlink: no answer from the Bluetooth service"; exit 3; }
  cat $T/c/connected 2>/dev/null
  exit 0
}
if [ -f $T/c/connected ]; then
  # ANYPHONE: the list says who is connected; the channel to the one in "badphone" does not open
  grep -q "=$1$" $T/c/connected && touch $T/c/iphone || rm -f $T/c/iphone
  [ -z "$2" ] && {
    [ "$(cat $T/c/badphone 2>/dev/null)" = "$1" ] && echo 99 > $T/c/nobt || rm -f $T/c/nobt
    echo "$1" >> $T/c/whom
  }
fi
[ "$2" = s ] && [ "$1" = "$ANDR" ] && [ ! -f $T/c/connected ] &&
  { [ -f $T/c/android_on ]; exit $?; }
[ "$2" = s ] && [ -f $T/c/bt_mute ] &&
  { echo "btlink: no answer from the Bluetooth service"; exit 3; }
[ "$2" = d ] && {
  echo x >> $T/c/offs
  [ -f $T/c/iphone ] || exit 1
  [ -f $T/c/no_help ] || rm -f $T/c/nobt $T/c/jammed
  /bin/sleep .5
  exit 0
}
[ "$2" = s ] && {
  [ -f $T/c/another ] && o=1 || o=0
  [ -f $T/c/iphone ] && { echo "btlink: iPhone connected, others $o"; exit 0; }
  echo "btlink: iPhone absent, others $o"
  exit 1
}
[ "$2" = c ] && {
  date +%s >> $T/c/cwhen
  [ -f $T/c/iphone ] && [ ! -f $T/c/jammed ] && echo "btlink: IAP connected for BMW's program"
  exit
}
[ -n "$($T/bin/pidin ar | grep 'dev=/dev/IAP1' | grep -v bmw_iap)" ] &&
  echo "btlink while the NBT's iPod program runs" >> $T/c/errors
[ -f $T/c/borrowed ] && echo "btlink while the IAP is borrowed" >> $T/c/errors
echo x >> $T/c/channels
echo $$ > $T/c/bt
trap 'exit 0' 15
while :; do /bin/sleep .1; done
Y
  # wireless Android Auto: make-believe nbtwifi-aa, aabt, oneplus_native
  mkdir -p $T/h/aashim
  touch $T/h/aashim/libusbdi.so.2
  cp $T/c/elf $T/ram/nbt-aa-native/oneplus_native
  printf '#!/bin/bash\nshift 2; exec "$@"\n' | X $T/bin/on30
  X $T/h/nbtwifi-aa <<'Y'
#!/bin/bash
[ "$NBTWIFI_AA_NOHUS$NBTWIFI_NOHOLD" = 11 ] || echo "nbtwifi-aa environment" >> $T/c/errors
kill -0 $(cat $T/c/wifi 2>/dev/null) 2>/dev/null &&
  echo "two nbtwifi at the same time" >> $T/c/errors
echo $$ > $T/c/wifi
trap 'exit 0' 15
echo "  1.0 Android Auto: listening on 192.168.77.1:5288, our address (BSSID) 66:77:88:99:aa:cc"
echo "  1.0 waiting for nbt_carplay"
v=
while :; do
  if [ -f $T/c/aashow ]; then
    [ -n "$v" ] ||
      { v=1; echo "  2.0 Android Auto: the phone answers (it connected to port 5288)"; }
  else
    [ -z "$v" ] || { v=; echo "  3.0 Android Auto relay ended"; }
  fi
  /bin/sleep .05
done
Y
  X $T/h/aabt <<'Y'
#!/bin/bash
[ "$1" = restore ] && { rm -f $T/c/borrowed; echo "1 aabt: BMW's IAP back"; exit 0; }
[ "$4" = 66:77:88:99:aa:cc ] && [ "$3" = "nbt-wireless test" ] && [ "$NBTWIFI_PASS" = secret1234 ] ||
  echo "aabt arguments $*" >> $T/c/errors
[ -n "$($T/bin/pidin ar | grep 'dev=/dev/IAP1' | grep -v bmw_iap)" ] &&
  echo "aabt while the NBT's iPod program runs" >> $T/c/errors
echo "$2" >> $T/c/aawhom
touch $T/c/borrowed
echo "4 aabt: IAP borrowed, waiting for the phone"
trap 'rm -f $T/c/borrowed; echo "9 aabt: BMW'"'"'s IAP back"; echo "9 aabt: over"; exit 0' 15
while :; do /bin/sleep .1; done
Y
  cp $T/h/btlink $T/c/
  touch $T/h/rtw8821a_fw.bin
  export PATH=$T/bin:$T/sbin:/usr/bin:/bin:/usr/sbin:/sbin:/opt/homebrew/bin
  hash -r
  $T/bin/io-fs-media -dipod,acp=x,transport=ser:nosyncbyte:dev=/dev/IAP1,mount=/fs/btipod,playback </dev/null >/dev/null 2>&1 &
  disown
}

ns() {
  (
    cd $T/ram/nbt-aa-native
    cp $HERE/build/ns $T/bin/native_ns
    LD_LIBRARY_PATH=/lib exec $T/bin/native_ns $T
  ) </dev/null >/dev/null 2>&1 &
  disown
}

ctl() { ($SH $T/h/wireless.sh run) </dev/null >>$T/c/ctl.txt 2>&1 & disown; }
auto() { $SH $T/h/wireless.sh auto </dev/null >>$T/c/ctl.txt 2>&1; }   # like boot.sh through cluster-trace.sh
st0() { cat $T/h/starts 2>/dev/null; }

# the NBT restarted: the RAM is empty, the disk (h) stays
death() {
  kill -9 $(P wireless.sh) $(P bmw_iap.sh) $(P h/nbtwifi) $(P h/btlink) $(P nbt_carplay) $(P native_ns) $(P "io-fs-media -dipod") 2>/dev/null
  /bin/sleep .2
  rm -rf $T/ram/nbt-wl $T/ram/nbt-bmw $T/ram/nbt-usb $T/bin/usb
  cp $T/c/elf $T/ram/nbt-aa-native/nbt_carplay
  rm -f $T/ram/nbt-aa-native/nbt_carplay.real $T/c/bt $T/c/wifi $T/c/cp
  echo state=stopped > $T/ram/nbt-aa-state
  $T/bin/io-fs-media -dipod,acp=x,transport=ser:nosyncbyte:dev=/dev/IAP1,mount=/fs/btipod,playback </dev/null >/dev/null 2>&1 &
  disown
}

# KB: the controller and its listener
rss() {
  local k=0 x
  for p in $(P wireless.sh); do x=$(ps -o rss= -p $p); k=$((k+${x:-0})); done
  echo $k
}

L() { cat $T/ram/nbt-wl/log $T/ram/nbt-wl/log.prev 2>/dev/null | grep -c "$1"; }

until_() {
  local t=0
  while [ $t -lt $(($1*10/SPEED+20)) ]; do
    eval "$2" && return 0
    /bin/sleep .1
    t=$((t+1))
  done
  return 1
}

OK() {
  if eval "$2"; then
    echo "  ok   $1"
  else
    echo "BAD  $1"
    BAD=1
    BL=1
  fi
}

connected() { until_ 60 '[ "$(L "iPhone connected$")" -ge '$1' ]'; }
wired() { grep -c "^cable lib=/lib" $T/c/runs 2>/dev/null; }
# what is left? empty: nothing
left() {
  local r=
  for x in h/nbtwifi "h/btlink 00" "nbt_carplay.sh --wireless" bmw_iap.sh; do
    [ -n "$(P "$x")" ] && r="$r process:$x"
  done
  [ -f $T/ram/nbt-usb/on ] && r="$r mark:on"
  [ -f $T/ram/nbt-aa-native/nbt_carplay.real ] && r="$r file:nbt_carplay.real"
  cmp -s $T/c/elf $T/ram/nbt-aa-native/nbt_carplay || r="$r nbt_carplay:not_the_original"
  [ -f $T/c/borrowed ] && r="$r IAP_borrowed"
  [ -n "$(P h/aabt)" ] && r="$r process:aabt"
  [ -f $T/ram/nbt-usb/aa ] && r="$r mark:aa"
  cmp -s $T/c/elf $T/ram/nbt-aa-native/oneplus_native || r="$r oneplus_native:not_the_original"
  [ -f $T/ram/nbt-aa-native/oneplus_native.real ] && r="$r file:oneplus_native.real"
  n=$(P "io-fs-media -dipod" | wc -l)
  [ $n = 1 ] || r="$r iPod_programs:$((n))"
  [ -s $T/c/errors ] && r="$r ERRORS:$(sort -u $T/c/errors | tr '\n' ',')"
  echo "$r"
}

CLEAN() {
  until_ ${2:-30} '[ -z "$(left)" ]'
  r=$(left)
  OK "$1${r:+ - LEFT:$r}" '[ -z "$r" ]'
}

finish() {
  $SH $T/h/wireless.sh stop > $T/c/stop.txt
  OK "stop: $(cat $T/c/stop.txt)" 'grep -q "stopped\|not running" $T/c/stop.txt'
  CLEAN "after the stop everything is as before" 5
  touch $T/c/over
  [ -n "$BL" ] && {
    sed 's/^/       | /' $T/ram/nbt-wl/log
    sed 's/^/       ns| /' $T/c/ns.log
    sed 's/^/       bmw| /' $T/ram/nbt-bmw/log
    cat $T/c/runs | sed 's/^/       cp| /'
  }
  /bin/sleep .3
  kill $(P "") 2>/dev/null
  /bin/sleep .2
  [ -z "$(P "")" ] || kill -9 $(P "")
  rm -rf $T
}

# real lines of nbtwifi
I() {
  printf '%s\n' "$@" > $T/c/inj
  mv $T/c/inj $T/c/inject
  until_ 10 '[ ! -f $T/c/inject ]'
  /bin/sleep .3
}

W_() { cat $T/ram/nbt-wl/st 2>/dev/null; }
JW() { echo "  4.0 the iPhone joined the Wi-Fi: station $1"; }
now() { date +%s; }

# a running session
pr() {
  setup
  touch $T/c/known_wifi
  ns
  ctl
  connected 1
  sleep 3
}

# begin waits for the phone
jng() {
  setup
  touch $T/c/nojoin
  ns
  ctl
  until_ 60 '[ -f $T/c/channels ]'
  sleep 3
  t0=$(now)
}

alive_() {
  [ "$(L failed)" = 0 ] && [ "$(L ended:)" = 0 ] && [ "$(L "connecting wireless")" = 1 ] &&
    [ "$(L "connecting again")" = 0 ]
}

took() { echo $(( ($(now)-t0)*SPEED )); }
M1=00:11:22:33:44:55
M2=00:22:22:22:22:22
A1=00:AA:AA:AA:AA:AA
A2=00:BB:BB:BB:BB:BB   # own iPhone (conf), a guest's iPhone, own Android phone (conf), a guest's Android phone

phones() {
  for x in "$@"; do echo "$x"; done > $T/c/phones.n
  mv $T/c/phones.n $T/c/connected
}

vs() {
  setup
  echo "ANDROID=${CA-$A1}" >> $T/h/conf
  echo ANYPHONE=1 >> $T/h/conf
  phones "$@"
}

whom() { tail -1 $T/c/$1 2>/dev/null; }
lastphone() { cat $T/h/last-phone 2>/dev/null; }
aashow() { until_ ${2:-60} '[ "$(L "showing it on the screen")" -ge '$1' ]'; }
# "Maintain Bluetooth" of the host program this boot: off, the iPhone is off the car's Bluetooth during CarPlay
btmode() { echo $1 > $T/ram/nbt-cp-bt-mode; }
# iDrive's Bluetooth device menu, as nbt_knob writes it
menu_() { echo "  $1 [BT] iDrive's device menu (from 2021): $2 selection $3" >> $T/ram/nbt-aa-native/knob.log; }
# a CarPlay session for the iPhone with the Android phone on the car's Bluetooth too; then the iPhone
# leaves our Wi-Fi and the session ends, the host program has taken it off the car's Bluetooth
cp_drop() {
  vs iphone=$M1 android=$A1
  btmode ${1:-off}
  echo $M1 > $T/h/last-phone
  ns
  ctl
  connected 1
  phones android=$A1
  I "reason 8: station 1 gone: left"
  touch $T/c/aashow $T/c/cp_end
  until_ 60 '[ "$(L "the iPhone left")" = 1 ]'
  t0=$(now)
}
for sc in $ALL; do
  BL=
  echo "== $sc ($SH)"
  case $sc in
    basic)
      setup
      ns
      ctl
      connected 1
      OK "connected by itself" '[ "$(L "iPhone connected$")" = 1 ]'
      OK "the adapter was not tried as an Android phone (or once, before the controller)" \
        '[ "$(grep -c 2357 $T/c/ns.log)" -le 1 ]'
      sleep 10
      OK "still running after 10 s" '[ "$(L ended:)" = 0 ] && [ "$(L failed)" = 0 ]'
      finish
      ;;
    known_wifi)
      setup
      touch $T/c/known_wifi
      ns
      ctl
      connected 1
      OK "the iPhone knows the Wi-Fi and joins first: connected" '[ "$(L "iPhone connected$")" = 1 ]'
      sleep 70
      OK "session not ended after 70 s" \
        '[ "$(L failed)" = 0 ] && [ "$(L ended:)" = 0 ] && [ "$(L "connecting again")" = 0 ]'
      touch $T/c/cp_end
      until_ 40 '[ "$(L "connecting again")" = 1 ]'
      sleep 70
      OK "after a break connected again and stays" \
        '[ "$(L "connecting again")" = 1 ] && [ "$(L failed)" = 0 ] && [ "$(L ended:)" = 0 ]'
      finish
      ;;
    vanishes)
      setup
      touch $T/c/known_wifi
      ns
      ctl
      connected 1
      touch $T/c/went
      sleep 20
      touch $T/c/came
      sleep 70
      OK "the phone left the Wi-Fi for 20 s: the same session" \
        '[ "$(L failed)" = 0 ] && [ "$(L ended:)" = 0 ] && [ "$(L "connecting wireless")" = 1 ]'
      touch $T/c/went
      until_ 90 '[ "$(L "the link did not come back (bt)")" = 1 ]'
      OK "gone and not back, nbt_carplay hangs: ended after 60 s" \
        '[ "$(L "the link did not come back (bt)")" = 1 ]'
      connected 2
      OK "connected again" '[ "$(L "iPhone connected$")" = 2 ]'
      finish
      ;;
    departures)
      pr
      n=0
      for g in "reason 8: station 1 gone: left" "station 1 gone: silent for 5 minutes" "station 1 gone: joins again" "station 1 gone: its place is needed" "reason 3:   5.0 nothing"; do
        n=$((n+1))
        [ $n = 5 ] && {
          I "$g"
          OK "other text does not change the state" '[ "$(W_)" = wifi ]'
          continue
        }
        I "$g"
        OK "\"$g\": the phone is gone" '[ "$(W_)" = bt ]'
        I "station 1 joined" "$(JW 1)"
        OK "   back" '[ "$(W_)" = wifi ]'
      done
      I "station 1 gone: network ends"
      OK "\"network ends\" is our own closing, not the phone leaving" '[ "$(W_)" = wifi ]'
      I "station 1 joined" "$(JW 1)"
      I "reason 8: station 1 gone: left"
      until_ 90 '[ "$(L "the link did not come back (bt)")" = 1 ]'
      OK "left and not back, nbt_carplay hangs: ended after 60 s" \
        '[ "$(L "the link did not come back (bt)")" = 1 ]'
      connected 2
      OK "and connected again" '[ "$(L "iPhone connected$")" = 2 ]'
      finish
      ;;
    listen_lines)
      setup
      sed -n '/^listen() {/,/^}/p' $T/h/wireless.sh | grep -v 'echo ended > \$W/st' > $T/c/l.sh

      lines() {
        mkdir -p $T/c/w
        rm -f $T/c/w/*
        local a=$1
        shift
        printf '%s\n' "$@" > $T/c/in
        (
          echo "W=$T/c/w; say() { :; }"
          cat $T/c/l.sh
          echo "listen < $T/c/in"
        ) > $T/c/r.sh
        $SH $T/c/r.sh
        g=$(cat $T/c/w/st 2>/dev/null)
        OK "$a (got: $g)" '[ "$g" = "'"${a##*-> }"'" ]'
      }

      R="  1.0 nbt_carplay is ready: \"BMW\" [x]:7000, waiting for the iPhone over Bluetooth"
      B="  1.0 iAP2 over Bluetooth begins"
      lines "Bluetooth first -> wifi" "$R" "$B" "station 1 joined" "$(JW 1)"
      lines "Wi-Fi first -> wifi" "station 1 joined" "$R" "$B" "$(JW 1)"
      lines "on the Wi-Fi, but not known yet -> bt" "station 1 joined" "$R" "$B"
      lines "another one came and left -> wifi" "$R" "$B" "station 1 joined" "$(JW 1)" "station 2 joined" "station 2 gone: silent for 5 minutes"
      lines "another one came, the iPhone left -> bt" "$R" "$B" "station 1 joined" "$(JW 1)" "station 2 joined" "reason 8: station 1 gone: left"
      lines "the iPhone is back with another number, the old one went -> wifi" "$R" "$B" "station 1 joined" "$(JW 1)" "station 2 joined" "$(JW 2)" "station 1 gone: silent for 5 minutes"
      lines "a new nbt_carplay: no old state -> ready 2" "$R" "$B" "station 1 joined" "$(JW 1)" "  1.0 nbt_carplay is gone" "$R"
      lines "a new nbt_carplay, the phone not known yet -> bt" "$R" "$B" "station 1 joined" "$(JW 1)" "  1.0 nbt_carplay is gone" "$R" "$B"
      finish
      ;;
    other_device)
      pr
      I "station 2 joined" "  5.0 station 2 is on the Wi-Fi, not known yet whether it is the iPhone"
      sleep 5
      I "station 2 gone: silent for 5 minutes"
      sleep 80
      OK "another device came and left: the iPhone's session goes on" alive_
      I "station 2 joined"
      I "reason 8: station 1 gone: left"
      OK "when the iPhone leaves, another device does not stand in for it" '[ "$(W_)" = bt ]'
      finish
      ;;
    other_number)
      pr
      I "station 2 joined" "$(JW 2)"
      sleep 3
      I "station 1 gone: silent for 5 minutes"
      sleep 80
      OK "the iPhone is back as station 2, the old number went: the same session" alive_
      I "reason 8: station 2 gone: left"
      OK "and when the new number leaves, it is noticed" '[ "$(W_)" = bt ]'
      finish
      ;;
    bt_old)
      pr
      n=$(($(wc -l < $T/c/channels)))
      kill -9 $(P "nbt_carplay.sh --wireless")
      until_ 60 '[ "$(wc -l < $T/c/channels)" -gt '$n' ]'
      OK "nbt_carplay crashed: the Bluetooth channel was opened again" \
        '[ "$(wc -l < $T/c/channels)" -gt '$n' ]'
      until_ 30 '[ "$(W_)" = wifi ]'
      OK "the session runs again" '[ "$(W_)" = wifi ] && [ "$(L failed)" = 0 ]'
      finish
      ;;
    bt_failed)
      setup
      echo 2 > $T/c/nobt
      ns
      ctl
      t0=$(now)
      connected 1
      OK "the Bluetooth channel failed twice: connected in the same try, after $(took) s" \
        '[ "$(L "iPhone connected$")" = 1 ] && [ "$(L failed)" = 0 ]'
      finish
      ;;
    bt_gone)
      pr
      echo 1 > $T/c/nobt
      touch $T/c/cp_end
      until_ 60 '[ "$(wc -l < $T/c/channels)" -ge 3 ]'
      sleep 5
      OK "the Bluetooth channel failed when connecting again: tried once more, the session is back" \
        '[ "$(W_)" = wifi ] && [ "$(L failed)" = 0 ]'
      finish
      ;;
    airplane)
      pr
      echo 1 > $T/c/away
      rm $T/c/iphone
      I "reason 8: station 1 gone: left" "  6.0 iAP2 over Bluetooth ended (by the iPhone or by btlink, see its log)"
      sleep 10
      touch $T/c/cp_end
      until_ 60 '[ "$(L "the iPhone left")" = 1 ]'
      OK "airplane mode, Bluetooth off: the session ended, that is no failure" \
        '[ "$(L "the iPhone left")" = 1 ] && [ "$(L failed)" = 0 ]'
      CLEAN "the NBT's iPod program is back" 90
      echo 1 > $T/c/nobt
      rm $T/c/away
      touch $T/c/iphone
      connected 2
      OK "when back, connected at the first try, although the first Bluetooth channel failed" \
        '[ "$(L "iPhone connected$")" = 2 ] && [ "$(L failed)" = 0 ]'
      finish
      ;;
    key_connecting)
      jng
      key 0 0
      until_ 60 '[ "$(L "ended: the ignition")" = 1 ]'
      d=$(took)
      OK "ignition off while connecting: noticed after $d s, that is no failure" \
        '[ "$(L "ended: the ignition")" = 1 ] && [ '$d' -le 20 ] && [ "$(L failed)" = 0 ]'
      CLEAN "everything is back" 60
      finish
      ;;
    cable_connecting)
      jng
      usbset $AD $IP
      until_ 60 '[ "$(wired)" = 1 ]'
      d=$(took)
      OK "cable plugged in while connecting: wired CarPlay started after $d s" \
        '[ "$(wired)" = 1 ] && [ '$d' -le 25 ] && [ "$(L failed)" = 0 ]'
      finish
      ;;
    adapter_connecting)
      jng
      touch $T/c/nojoin
      usbset
      until_ 60 '[ "$(L failed)" = 1 ]'
      d=$(took)
      OK "adapter pulled out while connecting: noticed after $d s" '[ "$(L failed)" = 1 ] && [ '$d' -le 15 ]'
      CLEAN "everything is back" 60
      usbset $AD
      rm $T/c/nojoin
      connected 1
      OK "plugged in again: connected" '[ "$(L "iPhone connected$")" = 1 ]'
      finish
      ;;
    stop_connecting)
      jng
      $SH $T/h/wireless.sh stop >/dev/null
      d=$(took)
      OK "stop while connecting: done after $d s (with the NBT's iPod program brought back)" '[ '$d' -le 30 ]'
      finish
      ;;
    cp_connecting)
      setup
      touch $T/c/hangs
      ns
      ctl
      until_ 60 '[ -f $T/c/channels ]'
      sleep 3
      rm $T/c/hangs
      touch $T/c/away $T/c/cp_end
      until_ 30 '[ "$(wc -l < $T/c/channels)" -ge 2 ]'
      rm -f $T/c/away
      I "$(JW 1)"
      t0=$(now)
      connected 1
      OK "nbt_carplay ended while connecting: the same try goes on" \
        '[ "$(L "iPhone connected$")" = 1 ] && [ "$(L failed)" = 0 ] && [ "$(L "before the iPhone came, trying again")" = 1 ]'
      finish
      ;;
    hangs_ready)
      pr
      touch $T/c/hangs
      touch $T/c/cp_end
      until_ 60 '[ "$(L "connecting again")" = 1 ]'
      until_ 100 '[ "$(L "failed")" = 1 ]'
      OK "the Bluetooth channel neither opens nor fails: no endless wait" \
        '[ "$(L "the link did not come back (ready)")" = 1 ]'
      rm $T/c/hangs
      connected 2
      OK "and connected again" '[ "$(L "iPhone connected$")" = 2 ]'
      finish
      ;;
    diagnostics)
      pr
      I "  7.0 link check: nbt_carplay does not answer for 15 s"
      sleep 20
      OK "the note is in the controller's log" '[ "$(L "NOTE: nbt_carplay does not answer")" = 1 ]'
      OK "but nothing was ended or restarted because of it" alive_
      for k in 1 2 3 4 5 6; do
        I "  7.0 link check: a" "  7.0 link check: b" "  7.0 link check: c" "  7.0 link check: d"
      done
      OK "at most 20 notes took session on the disk: $(L NOTE:)" '[ "$(L NOTE:)" -le 20 ]'
      finish
      ;;
    stuck)
      setup
      echo 99 > $T/c/nobt
      ns
      ctl
      t0=$(now)
      connected 1
      OK "a stuck phone was disconnected once, connected in the same try, after $(took) s" \
        '[ "$(L "iPhone connected$")" = 1 ] && [ "$(L failed)" = 0 ] && [ "$(wc -l < $T/c/offs)" -eq 1 ] && [ "$(L "the phone is back")" = 1 ]'
      sleep 70
      OK "the session stays" alive_
      finish
      ;;
    stuck_call)
      setup
      echo 99 > $T/c/nobt
      echo "1 0" > $T/ram/nbt-cp-call
      ns
      ctl
      until_ 90 '[ "$(L "failed (1)")" = 1 ]'
      OK "during a call (nbt-cp-call) the phone is not disconnected" \
        '[ ! -f $T/c/offs ] && [ "$(L "there is a call")" -ge 1 ]'
      echo "0 0" > $T/ram/nbt-cp-call
      printf '\n{"currentCallInfo":{"name":"A","number":"+370"}}\n' > $T/ram/nbt-aa-callinfo
      until_ 120 '[ "$(L "there is a call")" -ge 2 ]'
      OK "nor during a call of the NBT's telephone" '[ ! -f $T/c/offs ] && [ "$(L "there is a call")" -ge 2 ]'
      printf '\n{"currentCallInfo":{"name":" ","number":" "}}\n' > $T/ram/nbt-aa-callinfo
      connected 1
      OK "after the call: disconnected, then connected" \
        '[ "$(L "iPhone connected$")" = 1 ] && [ "$(wc -l < $T/c/offs)" -ge 1 ]'
      finish
      ;;
    stuck_no_help)
      setup
      echo 99 > $T/c/nobt
      touch $T/c/no_help
      ns
      ctl
      until_ 120 '[ "$(L "failed (1)")" = 1 ]'
      OK "when it does not help: disconnected only once took try" \
        '[ "$(L "failed (1)")" = 1 ] && [ "$(wc -l < $T/c/offs)" -eq 1 ]'
      rm -f $T/c/nobt
      connected 1
      OK "the next try works" '[ "$(L "iPhone connected$")" = 1 ]'
      finish
      ;;
    bt_silent)
      pr
      touch $T/c/bt_mute
      touch $T/c/cp_end
      until_ 60 '[ "$(L "connecting again")" = 1 ]'
      sleep 10
      OK "no answer from Bluetooth is not taken for the phone leaving" \
        '[ "$(L "the iPhone left")" = 0 ] && [ "$(W_)" = wifi ] && [ "$(L WARNING)" = 0 ]'
      rm $T/c/bt_mute
      finish
      ;;
    stuck_returning)
      pr
      touch $T/c/jammed
      echo 99 > $T/c/nobt
      $SH $T/h/wireless.sh stop >/dev/null
      OK "stuck while the NBT's iPod program comes back: disconnected once, the NBT's iPod program works" \
        '[ "$(wc -l < $T/c/offs)" -eq 1 ] && grep -q "btipod WORKS" $T/ram/nbt-bmw/log'
      ctl
      sleep 2
      connected 1
      OK "the next session at the first try" '[ "$(L failed)" = 0 ] && [ "$(L "trying again")" = 0 ]'
      finish
      ;;
    knob_waiting)
      pr
      K=$T/ram/nbt-aa-native/knob.log
      echo " 1.0 [BT] x Audio off, telephone off (selection 00, handle 1): sent" > $K
      (
        sleep 6
        echo " 2.0 [BT] x Audio on (selection 03, handle 2): sent" >> $K
        sleep 8
        echo " 3.0 [BT] x BTDConnectAs 03 (connected: y, handle 3): sent" >> $K
        sleep 2
        date +%s > $T/c/kwhen
        echo " 4.0 [BT] handle 3 (fkt C11): done x 00" >> $K
      ) &
      $SH $T/h/wireless.sh stop >/dev/null
      OK "the channel for the NBT's iPod program is opened only after the host program is done: $(grep "waited for" $T/ram/nbt-bmw/log)" \
        '[ "$(head -1 $T/c/cwhen)" -ge "$(cat $T/c/kwhen)" ] && [ ! -f $T/c/offs ]'
      finish
      ;;
    cold)
      setup
      ctl
      sleep 8
      OK "touches nothing without native_service" '[ ! -f $T/c/wifi ]'
      ns
      connected 1
      OK "connected" '[ "$(L "iPhone connected$")" = 1 ]'
      OK "the adapter was never taken for an Android phone" '! grep -q 2357 $T/c/ns.log'
      finish
      ;;
    cold_iphone)
      setup "$AD $IP"
      ns
      until_ 30 'grep -q several $T/ram/nbt-aa-state'
      sleep 4
      OK "without the controller: several devices, wired CarPlay does not start" \
        'grep -q several $T/ram/nbt-aa-state && [ ! -f $T/c/runs ]'
      ctl
      until_ 20 '[ "$(wired)" = 1 ]'
      OK "with the controller wired CarPlay started" '[ "$(wired)" = 1 ]'
      OK "wireless was not tried" '[ ! -f $T/c/wifi ]'
      usbset $AD
      connected 1
      OK "cable out: wireless" '[ "$(L "iPhone connected$")" = 1 ]'
      finish
      ;;
    cable)
      setup
      ns
      ctl
      connected 1
      usbset $AD $IP
      until_ 40 '[ "$(wired)" = 1 ]'
      OK "cable in: wired CarPlay, without our library" '[ "$(wired)" = 1 ]'
      CLEAN "wireless made way"
      usbset $AD
      connected 2
      OK "cable out: wireless again" '[ "$(L "iPhone connected$")" = 2 ]'
      finish
      ;;
    android)
      setup
      ns
      ctl
      connected 1
      usbset $AD 4:18d1:2d00:00
      until_ 40 'grep -q "Android Auto" $T/c/ns.log'
      OK "Android Auto got its place" 'grep -q "Android Auto" $T/c/ns.log'
      CLEAN "wireless made way"
      finish
      ;;
    leaves)
      setup
      ns
      ctl
      connected 1
      rm $T/c/iphone
      touch $T/c/cp_end
      until_ 40 '[ "$(L "the iPhone left")" = 1 ]'
      OK "the phone left: the session ended" '[ "$(L "the iPhone left")" = 1 ]'
      CLEAN "the NBT's iPod program is back while there is no phone" 90
      touch $T/c/iphone
      connected 2
      OK "back: connected again" '[ "$(L "iPhone connected$")" = 2 ]'
      finish
      ;;
    breaks)
      setup
      ns
      ctl
      connected 1
      sleep 3
      touch $T/c/cp_end
      until_ 40 '[ "$(L "connecting again")" = 1 ] && [ "$(wc -l < $T/c/channels)" -ge 2 ]'
      sleep 10
      OK "after a break connected at once, the NBT's iPod program untouched, the host program's pause of 2 s waited for" \
        '[ "$(L "connecting again")" = 1 ] && [ ! -f $T/c/bmwstarts ] && [ "$(L failed)" = 0 ]'
      finish
      ;;
    crashes)
      setup
      ns
      ctl
      connected 1
      touch $T/c/wifi_crash
      until_ 30 '[ "$(L "failed (1)")" = 1 ]'
      OK "the crash of the Wi-Fi program was noticed" '[ "$(L "the Wi-Fi program ended")" = 1 ]'
      connected 2
      OK "started again" '[ "$(L "iPhone connected$")" = 2 ]'
      finish
      ;;
    bmw)
      setup
      printf '#!/bin/bash\ntrap "" 15; while :; do /bin/sleep .1; done\n' > $T/c/hard
      kill $(P "io-fs-media -dipod")
      cp $T/c/hard $T/bin/io-fs-media
      chmod +x $T/bin/io-fs-media
      $T/bin/io-fs-media -dipod,x:dev=/dev/IAP1,mount=/fs/btipod,y &
      disown
      ns
      ctl
      until_ 60 '[ "$(L "failed (1)")" = 1 ]'
      OK "the NBT's iPod program did not stop: nothing was started" '[ ! -f $T/c/wifi ] && [ "$(L "failed (1)")" = 1 ]'
      finish
      ;;
    ignition)
      setup
      ns
      ctl
      connected 1
      key 0 0
      until_ 40 '[ "$(L "ended: the ignition")" = 1 ]'
      CLEAN "ignition off: everything is closed" 90
      key 1 1
      connected 2
      OK "ignition on: wireless again" '[ "$(L "iPhone connected$")" = 2 ]'
      finish
      ;;
    short_ignition)
      setup
      ns
      ctl
      connected 1
      key 0 1
      sleep 2
      key 0 0
      sleep 2
      key 1 1
      sleep 12
      OK "the ignition gone for 2 s does not end the session" '[ "$(L ended:)" = 0 ] && [ "$(L failed)" = 0 ]'
      finish
      ;;
    no_key)
      setup
      key
      ns
      ctl
      sleep 12
      OK "does not begin without keyPosition" '[ ! -f $T/c/wifi ] && [ "$(L "state is not known")" = 1 ]'
      echo '{"error":400}' > $T/ram/nbt-aa-keyposition
      sleep 8
      OK "does not begin with a wrong value" '[ ! -f $T/c/wifi ]'
      key 1 1
      connected 1
      OK "when it appears: connected" '[ "$(L "iPhone connected$")" = 1 ]'
      key
      sleep 14
      OK "a missing file does not end the session" '[ "$(L ended:)" = 0 ]'
      finish
      ;;
    adapter)
      setup ""
      ns
      ctl
      sleep 8
      OK "does nothing without the adapter" '[ ! -f $T/c/wifi ]'
      usbset $AD
      connected 1
      OK "plugged in again: connected" '[ "$(L "iPhone connected$")" = 1 ]'
      usbset
      until_ 40 '[ "$(L failed)" = 1 ]'
      CLEAN "pulled out: everything is closed" 90
      finish
      ;;
    no_adapter)
      setup ""
      ctl
      ns
      sleep 8
      OK "without the adapter: no stand-in, no marks, the iPod program untouched" \
        '[ ! -e $T/bin/usb ] && [ ! -f $T/ram/nbt-usb/hide ] && [ ! -d $T/ram/nbt-bmw ] && [ -z "$(left)" ]'
      usbset $IP
      until_ 30 '[ "$(wired)" = 1 ]'
      OK "wired CarPlay started as usual, with the same arguments" \
        '[ "$(cat $T/c/runs)" = "cable lib=/lib " ]'
      sleep 5
      usbset
      sleep 4
      usbset $IP
      until_ 30 '[ "$(wired)" = 2 ]'
      OK "and a second time" '[ "$(wired)" = 2 ] && [ ! -e $T/bin/usb ] && [ ! -f $T/c/wifi ]'
      finish
      ;;
    address)
      setup
      ns
      ctl
      connected 1
      usbset
      sleep 3
      usbset 7:2357:011e:00
      connected 2
      OK "the adapter came back with another address: connected again" '[ "$(L "iPhone connected$")" = 2 ]'
      OK "the new address was not tried as an Android phone" '! grep -q 2357 <(tail -n +2 $T/c/ns.log)'
      finish
      ;;
    restart)
      setup
      ns
      ctl
      connected 1
      kill $(P native_ns)
      kill $(P "nbt_carplay.sh --wireless")
      rm -f $T/ram/nbt-aa-native/nbt_carplay
      cp $T/c/elf $T/ram/nbt-aa-native/nbt_carplay
      ns
      until_ 60 '[ "$(wc -l < $T/c/channels)" -ge 2 ] || [ "$(L "iPhone connected$")" = 2 ]'
      sleep 10
      n=$(grep -c "^without our library$" $T/c/errors 2>/dev/null)
      OK "a fresh nbt_carplay was run without our library at most once (${n:-0}), no other errors: $(grep -v "^without our library$" $T/c/errors 2>/dev/null | tr '\n' ',')" \
        '[ "${n:-0}" -le 1 ] && ! grep -qv "^without our library$" $T/c/errors 2>/dev/null'
      sed -i.bak '/^without our library$/d' $T/c/errors 2>/dev/null
      OK "native_service restarted: wireless is back" \
        '[ "$(wc -l < $T/c/channels)" -ge 2 ] && [ -n "$(P "nbt_carplay.sh --wireless")" ]'
      finish
      ;;
    kill9)
      setup
      ns
      ctl
      connected 1
      kill -9 $(cat $T/ram/nbt-wl/pid)
      CLEAN "controller killed: everything is back (the iPod program, USB, nbt_carplay)" 90
      OK "the USB list is the original one" 'usb | cmp -s - $T/c/usb'
      ctl
      connected 2
      OK "a new controller connects again" '[ "$(L "iPhone connected$")" = 2 ]'
      finish
      ;;
    kill9_bmw)
      setup
      ns
      ctl
      connected 1
      kill -9 $(P bmw_iap.sh) $(cat $T/ram/nbt-wl/pid)
      sleep 3
      OK "both killed: the NBT's iPod program is not there" '[ -z "$(P "io-fs-media -dipod")" ]'
      ctl
      until_ 60 '[ -n "$(P "io-fs-media -dipod")" ] || [ "$(L "iPhone connected$")" = 2 ]'
      connected 2
      OK "the next controller cleans up and connects" \
        '[ "$(L "iPhone connected$")" = 2 ] && [ "$(L leftover)" -ge 1 ]'
      finish
      ;;
    bmw_recovery)
      setup
      ns
      ctl
      connected 1
      touch $T/c/bmw_refuses
      key 0 0
      until_ 120 '[ "$(L "program is not running, starting it")" -ge 2 ]'
      OK "bringing it back failed: tries again" '[ "$(L "program is not running, starting it")" -ge 2 ]'
      rm $T/c/bmw_refuses
      CLEAN "as soon as possible the NBT's iPod program is back" 120
      finish
      ;;
    stale_pid)
      setup
      ns
      mkdir -p $T/ram/nbt-wl/lock
      $T/bin/sleep 900 &
      echo $! > $T/ram/nbt-wl/pid
      disown
      ctl
      connected 1
      OK "another process with that number does not matter" '[ "$(L "iPhone connected$")" = 1 ]'
      finish
      ;;
    three_at_once)
      setup
      ns
      ctl
      ctl
      ctl
      connected 1
      sleep 6
      OK "of three started together one runs" \
        '[ "$(P "wireless.sh run" | wc -l)" -le 4 ] && [ "$(grep -c "already running" $T/c/ctl.txt)" = 2 ] && [ ! -s $T/c/errors ]'
      finish
      ;;
    second_bt)
      setup
      touch $T/c/another
      ns
      ctl
      connected 1
      OK "warns about another Bluetooth device" '[ "$(L WARNING)" = 1 ]'
      finish
      ;;
    guard)
      STABLE=60 setup
      ns
      auto
      connected 1
      OK "the start is counted on the disk (1)" '[ "$(st0)" = 1 ]'
      v0="$(cat $T/ram/nbt-wl/pid) $(P "wireless.sh run" | wc -l)"
      auto
      auto
      sleep 4
      v1="$(cat $T/ram/nbt-wl/pid) $(P "wireless.sh run" | wc -l)"
      OK "boot.sh again: no second one, not counted" '[ "$v0" = "$v1" ] && [ "$(st0)" = 1 ]'
      until_ 60 '[ "$(st0)" = 0 ]'
      OK "the counter is 0 after a stable time" '[ "$(st0)" = 0 ] && [ "$(L ended:)" = 0 ]'
      touch $T/c/wifi_crash
      until_ 40 '[ "$(L "failed (1)")" = 1 ]'
      connected 2
      OK "the log of the failure is on the disk, the new session is counted again" \
        'grep -q "the Wi-Fi program ended" $T/h/logs/session-1.txt && grep -q "joined the Wi-Fi" $T/h/logs/session-1.txt && [ "$(st0)" = 1 ]'
      echo 20 > $T/h/logs/nr
      key 0 0
      until_ 40 '[ "$(st0)" = 0 ]'
      OK "ignition off: the counter is 0 (a short trip is no failure)" '[ "$(st0)" = 0 ]'
      until_ 90 'grep -q "the ignition is off" $T/h/logs/session-1.txt'
      OK "after the 20th session the 1st is written again" \
        'grep -q "the ignition is off" $T/h/logs/session-1.txt && [ "$(cat $T/h/logs/nr)" = 1 ] && [ "$(ls $T/h/logs | wc -l)" -eq 3 ]'
      finish
      ;;
    reboots)
      setup
      ns
      auto
      connected 1
      OK "1st start" '[ "$(st0)" = 1 ]'
      death
      OK "after an unexpected restart the events are on the disk" \
        'grep -q "iPhone connected$" $T/h/logs/events.txt'
      ns
      auto
      connected 1
      OK "starts after 1 unexpected restart" '[ "$(st0)" = 2 ] && [ "$(L "iPhone connected$")" = 1 ]'
      death
      ns
      auto
      k=$?
      sleep 10
      OK "after 2 it does not start any more and says why: $(cat $T/h/gave-up 2>/dev/null | cut -c1-120)" \
        '[ $k = 1 ] && [ -z "$(P "wireless.sh run")" ] && [ -s $T/h/gave-up ] && [ ! -f $T/ram/nbt-wl/log ]'
      echo 0 > $T/h/starts
      rm $T/h/gave-up
      auto
      connected 1
      OK "counter set to 0: starts again" '[ "$(L "iPhone connected$")" = 1 ]'
      finish
      ;;
    stopping)
      for sd in 1 2 3 4 5 6 7 8; do
        setup
        ns
        ctl
        /bin/sleep .$((sd*11+5))
        BL=
        echo "   stopped after .$((sd*11+5)) s"
        finish > /tmp/ctl.$$
        grep -v "  ok" /tmp/ctl.$$
        rm -f /tmp/ctl.$$
      done
      # and at events: when the NBT's iPod program was just stopped, and when the iPhone is connected
      for when in bmw iphone; do
        setup
        ns
        ctl
        if [ $when = bmw ]; then
          until_ 60 'grep -q stopped $T/ram/nbt-bmw/log 2>/dev/null'
        else
          connected 1
        fi
        BL=
        echo "   stopped at: $when"
        finish > /tmp/ctl.$$
        grep -v "  ok" /tmp/ctl.$$
        rm -f /tmp/ctl.$$
      done
      ;;
    conf_android)
      setup
      echo "ANDROID=$A1" >> $T/h/conf
      rm $T/c/iphone
      touch $T/c/android_on $T/c/aashow
      ns
      ctl
      aashow 1
      OK "without ANYPHONE: the Android phone in conf is shown" \
        '[ "$(L "showing it on the screen")" = 1 ] && [ "$(whom aawhom)" = $A1 ] && [ ! -e $T/h/last-phone ]'
      touch $T/c/iphone
      sleep 25
      OK "an iPhone does not end a shown Android session" '[ "$(L "Android Auto ended")" = 0 ]'
      rm $T/c/android_on $T/c/aashow
      connected 1
      OK "the Android phone left: CarPlay" '[ "$(L "iPhone connected$")" = 1 ]'
      finish
      ;;
    android_only)
      # nobody ever used an iPhone here: install.py writes an address that never connects
      vs android=$A2
      sed -i.bak "s/^PHONE=.*/PHONE=00:00:00:00:00:00/" $T/h/conf
      rm -f $T/c/iphone
      touch $T/c/aashow
      ns
      ctl
      aashow 1
      OK "no iPhone known: an Android phone is shown and remembered" \
        '[ "$(whom aawhom)" = $A2 ] && [ "$(lastphone)" = $A2 ] && [ ! -f $T/c/whom ]'
      OK "without a failed try before" '[ "$(L failed)" = 0 ]'
      finish
      ;;
    android_only_own)
      setup
      sed -i.bak "s/^PHONE=.*/PHONE=00:00:00:00:00:00/" $T/h/conf
      echo "ANDROID=$A1" >> $T/h/conf
      rm -f $T/c/iphone
      touch $T/c/android_on $T/c/aashow
      ns
      ctl
      aashow 1
      OK "no iPhone known, only the own Android phone may connect: shown" \
        '[ "$(L "showing it on the screen")" = 1 ] && [ "$(whom aawhom)" = $A1 ]'
      finish
      ;;
    any_iphone)
      vs iphone=$M1
      ns
      ctl
      connected 1
      sleep 3
      OK "own iPhone: connected and remembered as the last one" \
        '[ "$(whom whom)" = $M1 ] && [ "$(lastphone)" = $M1 ] && [ ! -e $T/h/known-phones ]'
      sleep 40
      OK "the session stays" '[ "$(L ended:)" = 0 ] && [ "$(L failed)" = 0 ]'
      phones
      touch $T/c/cp_end
      until_ 60 '[ "$(L "the iPhone left")" = 1 ]'
      OK "it left: ended" '[ "$(L "the iPhone left")" = 1 ]'
      finish
      ;;
    any_guest)
      vs iphone=$M2 other=00:CC:CC:CC:CC:CC
      ns
      ctl
      connected 1
      sleep 3
      OK "a guest's iPhone connects and is remembered" \
        '[ "$(whom whom)" = $M2 ] && [ "$(lastphone)" = $M2 ] && grep -q "^$M2$" $T/h/known-phones'
      phones iphone=$M2 iphone=$M1
      sleep 30
      OK "the own iPhone coming does not end the running session" \
        '[ "$(L ended:)" = 0 ] && [ "$(sort -u $T/c/whom)" = $M2 ]'
      phones iphone=$M1
      touch $T/c/cp_end
      connected 2
      OK "the guest left: the own one connects" '[ "$(whom whom)" = $M1 ] && [ "$(lastphone)" = $M1 ]'
      finish
      ;;
    any_not_ready)
      vs iphone=$M2
      echo $M2 > $T/c/badphone
      ns
      ctl
      until_ 400 '[ "$(L "this phone is not ready")" = 1 ]'
      OK "a guest's phone that is not ready gets 2 tries and is not thrown off Bluetooth" \
        '[ "$(L "failed (0)")" = 2 ] && [ "$(L "disconnecting the phone")" = 0 ]'
      n=$(($(wc -l < $T/c/whom)))
      CLEAN "then the NBT's iPod program is back" 60
      sleep 20
      OK "and is left alone" '[ $(wc -l < $T/c/whom) -eq '$n' ]'
      phones iphone=$M2 iphone=$M1
      connected 1
      OK "it is not in the way of the own iPhone" '[ "$(whom whom)" = $M1 ]'
      phones iphone=$M1
      sleep 3
      rm $T/c/badphone
      touch $T/c/cp_end
      phones
      until_ 60 '[ "$(L "the iPhone left")" = 1 ]'
      CLEAN "in between" 90
      sleep 8
      phones iphone=$M2
      connected 2
      OK "left and back: tried again" '[ "$(whom whom)" = $M2 ]'
      finish
      vs iphone=$M2
      rm $T/h/nbtwifi
      printf '#!/bin/bash\nexit 1\n' | X $T/h/nbtwifi
      ns
      ctl
      until_ 200 '[ "$(L "failed (2)")" = 1 ]'
      OK "Wi-Fi that did not start is not the guest phone's fault" \
        '[ "$(L "failed (2)")" = 1 ] && [ "$(L "this phone is not ready")" = 0 ]'
      finish
      ;;
    any_android)
      vs android=$A2
      ns
      touch $T/c/aashow
      ctl
      aashow 1
      sleep 3
      OK "a guest's Android phone is shown and remembered" \
        '[ "$(whom aawhom)" = $A2 ] && [ "$(lastphone)" = $A2 ] && grep -q "^$A2$" $T/h/known-phones'
      phones android=$A2 iphone=$M1
      sleep 30
      OK "an iPhone coming does not end a shown Android session" \
        '[ "$(L "Android Auto ended")" = 0 ] && [ ! -f $T/c/whom ]'
      rm $T/c/aashow
      phones iphone=$M1
      connected 1
      OK "the Android phone left: IAP is back, CarPlay without errors" \
        '[ "$(whom whom)" = $M1 ] && [ "$(L "BMW.s IAP is back")" = 1 ] && [ ! -s $T/c/errors ]'
      finish
      ;;
    aabt_ended)
      vs android=$A1
      ns
      touch $T/c/aashow
      ctl
      aashow 1
      kill $(P h/aabt)
      sleep 15
      OK "that does not end a shown Android session" '[ "$(L "Android Auto ended")" = 0 ]'
      rm $T/c/aashow
      until_ 90 '[ "$(wc -l < $T/c/aawhom)" -ge 2 ]'
      touch $T/c/aashow
      aashow 2
      OK "the phone stayed, the Bluetooth part ended: from the beginning" \
        '[ "$(L "Bluetooth part of Android Auto stopped")" = 1 ] && [ "$(L failed)" = 0 ] && [ "$(L "showing it on the screen")" -ge 2 ] && [ ! -s $T/c/errors ]'
      finish
      ;;
    switch_android)
      vs iphone=$M1 android=$A1
      echo $M1 > $T/h/last-phone
      ns
      ctl
      connected 1
      phones android=$A1
      I "reason 8: station 1 gone: left"
      touch $T/c/aashow $T/c/cp_end
      t0=$(now)
      aashow 1
      d=$(took)
      OK "the iPhone left, Android was connected: Android shown after $d s, the NBT's iPod program not given back" \
        '[ "$(L "the iPhone left")" = 1 ] && [ "$(L "stays stopped")" = 1 ] && [ ! -f $T/c/bmwstarts ] && [ "$(whom aawhom)" = $A1 ] && [ ! -s $T/c/errors ]'
      finish
      ;;
    switch_iphone)
      vs android=$A1
      ns
      touch $T/c/aashow
      ctl
      aashow 1
      t0=$(now)
      phones iphone=$M1
      connected 1
      d=$(took)
      OK "Android left, the iPhone was connected: CarPlay after $d s, the NBT's iPod program not given back" \
        '[ "$(L "the Android phone left the car")" = 1 ] && [ "$(L "stays stopped")" = 1 ] && [ ! -f $T/c/bmwstarts ] && [ "$(L "BMW.s IAP is back")" = 1 ] && [ ! -s $T/c/errors ] && [ '$d' -le 40 ]'
      rm -f $T/c/aashow
      finish
      ;;
    switch_none)
      vs android=$A1
      ns
      touch $T/c/aashow
      ctl
      aashow 1
      phones
      CLEAN "Android left, no other phone: the NBT's iPod program is back" 90
      OK "   once, without a handover" \
        '[ "$(L "stays stopped")" = 0 ] && [ "$(wc -l < $T/c/bmwstarts)" -eq 1 ] && [ "$(L "BMW.s IAP is back")" = 1 ]'
      rm -f $T/c/aashow
      finish
      ;;
    switch_same)
      vs iphone=$M1
      ns
      ctl
      connected 1
      phones
      touch $T/c/cp_end
      until_ 40 '[ "$(L "the iPhone left")" = 1 ]'
      phones iphone=$M1
      connected 2
      OK "the iPhone was gone for a moment and came back: CarPlay again, the NBT's iPod program not given back" \
        '[ "$(L "iPhone connected$")" = 2 ] && [ "$(L "stays stopped")" = 1 ] && [ ! -f $T/c/bmwstarts ] && [ ! -s $T/c/errors ]'
      finish
      ;;
    switch_broke)
      vs iphone=$M1 android=$A1
      echo $M1 > $T/h/last-phone
      ns
      ctl
      connected 1
      phones android=$A1
      touch $T/c/cp_end
      until_ 40 '[ "$(L "the iPhone left")" = 1 ]'
      sleep 8
      phones iphone=$M1 android=$A1
      connected 2
      OK "CarPlay broke off, the iPhone stayed on our Wi-Fi (off Bluetooth, as the host program does): CarPlay again, not Android" \
        '[ "$(L "iPhone connected$")" = 2 ] && [ ! -f $T/c/aawhom ] && [ "$(L "stays stopped")" = 1 ] && [ ! -f $T/c/bmwstarts ] && [ ! -s $T/c/errors ]'
      finish
      ;;
    cp_hold_back)
      cp_drop
      until_ 30 '[ "$(L "keeps priority")" = 1 ]'
      sleep 20
      OK "CarPlay dropped, the iPhone left our Wi-Fi: it keeps priority, no Android for $(took) s" \
        '[ ! -f $T/c/aawhom ] && [ "$(L "keeps priority 60 s after CarPlay dropped")" = 1 ]'
      phones iphone=$M1 android=$A1
      connected 2
      d=$(took)
      OK "the iPhone back within 60 s ($d s): CarPlay again, not Android, the NBT's iPod program not given back" \
        '[ "$(L "iPhone connected$")" = 2 ] && [ ! -f $T/c/aawhom ] && [ "$(L "stays stopped")" = 1 ] && [ ! -f $T/c/bmwstarts ] && [ ! -s $T/c/errors ]'
      sleep 70
      OK "the priority is not left over: the session stays, Android waits" \
        '[ ! -f $T/c/aawhom ] && [ "$(L "ended:")" = 1 ] && [ "$(L failed)" = 0 ] && [ "$(L "priority is over")" = 0 ]'
      rm -f $T/c/aashow
      finish
      ;;
    cp_hold_short)
      # the others test the rule with 60 s (room for the timings); this one the value the car gets
      OK "the controller's own value: 20 s" 'grep -q "^CPWAIT=20$" $CTL'
      CPW=20; cp_drop; unset CPW   # cp_drop makes the test folder (setup): with the car's value
      aashow 1 150
      d=$(took)
      OK "the iPhone stayed away: Android after $d s, not before 20" \
        '[ '$d' -ge 18 ] && [ '$d' -le 75 ] && [ "$(L "keeps priority 20 s after CarPlay dropped")" = 1 ] && [ "$(L "priority is over")" = 1 ] && [ "$(whom aawhom)" = $A1 ] && [ ! -f $T/c/bmwstarts ] && [ ! -s $T/c/errors ]'
      rm -f $T/c/aashow
      finish
      ;;
    cp_hold_away)
      cp_drop
      aashow 1 150
      d=$(took)
      OK "the iPhone stayed away (off the car's Bluetooth, as the host program left it): Android after $d s, not before 60" \
        '[ '$d' -ge 55 ] && [ '$d' -le 110 ] && [ "$(L "priority is over")" = 1 ] && [ "$(whom aawhom)" = $A1 ] && [ "$(L "stays stopped")" = 1 ] && [ ! -f $T/c/bmwstarts ] && [ ! -s $T/c/errors ]'
      rm -f $T/c/aashow
      finish
      cp_drop
      echo 1 > $T/c/away
      phones iphone=$M1 android=$A1
      aashow 1 150
      d=$(took)
      OK "the iPhone back on the car's Bluetooth, not on our Wi-Fi: CarPlay tried again, Android after $d s, no failure" \
        '[ '$d' -ge 55 ] && [ '$d' -le 110 ] && [ "$(L "did not come back within 60 s")" = 1 ] && [ "$(wc -l < $T/c/whom)" -ge 2 ] && [ "$(whom aawhom)" = $A1 ] && [ "$(L failed)" = 0 ] && [ ! -s $T/c/errors ]'
      sleep 30
      OK "   and the iPhone does not take the Android session back" '[ "$(L "Android Auto ended")" = 0 ]'
      rm -f $T/c/aashow
      finish
      # only the two phones of conf (no ANYPHONE)
      setup
      echo "ANDROID=$A1" >> $T/h/conf
      btmode off
      touch $T/c/android_on
      ns
      ctl
      connected 1
      rm $T/c/iphone
      I "reason 8: station 1 gone: left"
      touch $T/c/aashow $T/c/cp_end
      until_ 60 '[ "$(L "the iPhone left")" = 1 ]'
      t0=$(now)
      aashow 1 150
      d=$(took)
      OK "own phones only: the same, Android after $d s" \
        '[ '$d' -ge 55 ] && [ '$d' -le 110 ] && [ "$(L "keeps priority")" = 1 ] && [ "$(whom aawhom)" = $A1 ] && [ ! -s $T/c/errors ]'
      rm -f $T/c/aashow
      finish
      ;;
    cp_hold_gone)
      cp_drop on
      aashow 1
      d=$(took)
      OK "\"Maintain Bluetooth\" ticked: off the car's Bluetooth is really gone, Android after $d s without waiting" \
        '[ '$d' -le 40 ] && [ "$(L "keeps priority")" = 0 ] && [ "$(whom aawhom)" = $A1 ] && [ "$(L "stays stopped")" = 1 ] && [ ! -f $T/c/bmwstarts ] && [ ! -s $T/c/errors ]'
      rm -f $T/c/aashow
      finish
      vs iphone=$M1 android=$A1
      btmode off
      echo $M1 > $T/h/last-phone
      menu_ 20.000 00:aa:aa:aa:aa:aa 03   # from before: does not count
      ns
      ctl
      connected 1
      phones android=$A1
      I "reason 8: station 1 gone: left"
      touch $T/c/aashow $T/c/cp_end
      until_ 60 '[ "$(L "keeps priority")" = 1 ]'
      sleep 10
      OK "an earlier choice in iDrive's menu does not end the priority" '[ ! -f $T/c/aawhom ]'
      menu_ 300.000 00:11:22:33:44:55 03   # the iPhone itself: does not count either
      sleep 6
      t0=$(now)
      menu_ 306.000 00:aa:aa:aa:aa:aa 03
      aashow 1
      d=$(took)
      OK "the driver chose the Android phone in iDrive's Bluetooth menu: Android after $d s" \
        '[ '$d' -le 40 ] && [ "$(L "the driver chose another phone")" = 1 ] && [ "$(whom aawhom)" = $A1 ] && [ ! -s $T/c/errors ]'
      rm -f $T/c/aashow
      finish
      ;;
    cp_hold_none)
      vs iphone=$M1
      btmode off
      ns
      ctl
      connected 1
      phones
      I "reason 8: station 1 gone: left"
      touch $T/c/cp_end
      until_ 40 '[ "$(L "the iPhone left")" = 1 ]'
      t0=$(now)
      until_ 60 '[ -f $T/c/bmwstarts ]'
      d=$(took)
      CLEAN "no Android phone: the NBT's iPod program is back after $d s, as before" 90
      OK "   nothing waited for" '[ '$d' -le 40 ] && [ "$(L "keeps priority")" = 0 ] && [ "$(L "priority")" = 0 ]'
      phones iphone=$M1
      connected 2
      OK "the iPhone back: CarPlay again" '[ "$(L "iPhone connected$")" = 2 ] && [ "$(L failed)" = 0 ]'
      finish
      ;;
    any_last)
      vs iphone=$M1 android=$A1
      echo $A1 > $T/h/last-phone
      ns
      touch $T/c/aashow
      ctl
      aashow 1
      OK "both connected, Android was the last one: Android" \
        '[ "$(whom aawhom)" = $A1 ] && [ ! -f $T/c/whom ]'
      finish
      vs android=$A1 iphone=$M2 iphone=$M1
      echo $M2 > $T/h/last-phone
      ns
      ctl
      connected 1
      OK "a guest's iPhone was the last one: it, not the own one and not Android" \
        '[ "$(whom whom)" = $M2 ] && [ ! -f $T/c/aawhom ]'
      finish
      vs android=$A1 iphone=$M2 iphone=$M1
      ns
      ctl
      connected 1
      OK "no last one: a known iPhone before a new one" '[ "$(whom whom)" = $M1 ]'
      finish
      ;;
    any_silent)
      vs android=$A1 iphone=$M1
      echo $A1 > $T/h/last-phone
      ns
      ctl
      until_ 60 '[ -f $T/c/aawhom ]'
      sleep 15
      OK "the last one, Android, is still silent: the iPhone waits for now" \
        '[ "$(L "Android Auto ended")" = 0 ]'
      connected 1
      OK "Android did not show up: the iPhone gets CarPlay" \
        '[ "$(whom whom)" = $M1 ] && [ "$(wc -l < $T/c/aawhom)" -eq 1 ] && [ ! -s $T/c/errors ]'
      finish
      vs android=$A2
      ns
      ctl
      until_ 60 '[ -f $T/c/aawhom ]'
      sleep 5
      phones android=$A2 iphone=$M1
      connected 1
      OK "a new Android phone is silent: an iPhone coming gets CarPlay at once" '[ "$(whom whom)" = $M1 ]'
      finish
      vs android=$A2
      ns
      ctl
      until_ 300 '[ "$(L "this phone is not ready")" -ge 1 ] || [ "$(L "did not answer within")" -ge 1 ]'
      CLEAN "a new phone without Android Auto: the NBT's IAP and iPod program are back" 60
      n=$(($(wc -l < $T/c/aawhom)))
      sleep 30
      OK "and it is not tried again until it leaves" '[ $(wc -l < $T/c/aawhom) -eq '$n' ]'
      finish
      ;;
    any_bt_silent)
      vs iphone=$M1
      touch $T/c/bt_mute
      ns
      ctl
      sleep 15
      OK "does not begin while Bluetooth does not answer" \
        '[ ! -f $T/c/wifi ] && [ "$(L "waiting: Bluetooth does not answer")" = 1 ]'
      rm $T/c/bt_mute
      connected 1
      OK "connects when it answers" '[ "$(L "iPhone connected$")" = 1 ]'
      finish
      vs other=$A1
      ns
      touch $T/c/aashow
      ctl
      aashow 1
      OK "the own Android phone is known by its address, even when the NBT's list is not enough" \
        '[ "$(whom aawhom)" = $A1 ]'
      finish
      CA=no vs android=$A1 other=$M2
      ns
      ctl
      sleep 20
      OK "ANDROID=no: leaves Android phones alone" \
        '[ ! -f $T/c/aawhom ] && [ ! -f $T/c/wifi ] && [ "$(L "no phone with CarPlay")" = 1 ]'
      finish
      ;;
    cycles)
      setup
      ns
      ctl
      N=${CYCLES:-100}
      for ((c=1;c<=N;c++)); do
        connected $c || { OK "cycle $c did not connect" false; break; }
        [ $c = 2 ] && {
          q=$(rss)
          a=$(P "" | wc -l)
          m=$(du -sk $T/ram | cut -f1)
          f=$(lsof -p $(cat $T/ram/nbt-wl/pid) 2>/dev/null | wc -l)
        }
        rm -f $T/c/iphone
        touch $T/c/cp_end
        until_ 60 '[ "$(L "the iPhone left")" -ge '$c' ]'
        until_ 120 '[ -z "$(left)" ]' || { OK "after cycle $c left:$(left)" false; break; }
        touch $T/c/iphone
      done
      connected $((N+1))
      OK "$N cycles: connections $(L "iPhone connected$"), failures $(L failed)" \
        '[ "$(L "iPhone connected$")" = '$((N+1))' ] && [ "$(L failed)" = 0 ]'
      q2=$(rss)
      a2=$(P "" | wc -l)
      m2=$(du -sk $T/ram | cut -f1)
      f2=$(lsof -p $(cat $T/ram/nbt-wl/pid) 2>/dev/null | wc -l)
      OK "resources (2nd cycle -> end): processes $((a))->$((a2)), files on the RAM disk $m->$m2 KB, the controller's RSS $q->$q2 KB, open files $((f))->$((f2))" \
        '[ $a2 -le $((a+2)) ] && [ $m2 -le $((m+120)) ] && [ $q -gt 0 ] && [ $q2 -le $((q+q/4+500)) ] && [ $f2 -le $((f+1)) ]'
      finish
      ;;
  esac
done
[ $BAD = 0 ] && echo "ALL GOOD ($SH)" || { echo "ERRORS ($SH)"; exit 1; }
