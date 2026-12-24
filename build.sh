#!/bin/sh
# Builds everything that runs in the car (QNX 6.5 x86) into build/, with Zig. First: python3 tools/get_deps.py
#   ./build.sh            all programs
# No file of the car is needed: the programs are linked against stand-ins for its libraries that contain nothing but the names
# listed in src/qnx-symbols/. The car's own libraries are used at run time.
set -e
cd "$(dirname "$0")"; Z=deps/zig/zig; T=build/tmp
[ -x $Z ] && [ -d deps/lwip ] && [ -f deps/rtw8821a_fw.bin ] && [ -f deps/nbt-aacp/src/idrive/aa_entry_plugin.cpp ] || { echo "deps/ is not complete: python3 tools/get_deps.py"; exit 1; }
rm -rf build; mkdir -p $T
CPU="-target x86-freestanding-none -mcpu=i686 -ffreestanding -fno-stack-protector -fno-sanitize=all -mno-sse -mno-mmx -std=gnu11 -O2"
LD="$Z ld.lld -m elf_i386 --hash-style=sysv"
PAGE="-z norelro -z nognustack -z max-page-size=4096 --no-rosegment --no-eh-frame-hdr --allow-shlib-undefined"

# a stand-in for one of the car's libraries: lib <name in the car> [list of names [folder]]. The names in the car's libsocket.so.3 carry
# the version "libsocket.so.2"; the programs ask for it, so the stand-in has it too
lib() {
  n=${2:-src/qnx-symbols/$1.txt}; sed 's/.*/void &(void){}/' $n > $T/stub.c
  $Z cc $CPU -w -fPIC -fno-builtin -c $T/stub.c -o $T/stub.o
  v=; [ $1 = libsocket.so.3 ] && { echo 'libsocket.so.2 { global: *; };' > $T/versions; v="--version-script=$T/versions"; }
  $LD -shared -soname $1 $v -o ${3:-$T}/$1 $T/stub.o
}
# what the object $1 needs and neither the car's C library nor the pattern $2 has, is an error now and not in the car
need() {
  nm -u $1 | sed -e 's/^.*: *//' -e 's/^ *U *//' | grep -v -e '^_GLOBAL_OFFSET_TABLE_' -e '^$' | sort -u | grep -v -x -E "$2" > $T/need.txt || true
  for x in $(cat $T/need.txt); do grep -q -x "$x" src/qnx-symbols/libc.so.3.txt || { echo "$1: \"$x\" is not in src/qnx-symbols/libc.so.3.txt"; exit 1; }; done
}
SOCKET='socket|connect|bind|listen|accept|recv|send|setsockopt|shutdown'
lib libsocket.so.3; lib libusbdi.so.2
$Z cc $CPU -fno-pic -c src/wifi/start.S -o $T/start.o

program() {   # program <folder for its parts> <output> <libraries> -- <objects>
  d=$1; o=$2; l=$3; shift 4
  $LD -r -o $d/all.o $T/start.o "$@"; need $d/all.o "usbd_.*|$SOCKET"; lib libc.so.3 $T/need.txt $d
  $LD -o $o --dynamic-linker=/usr/lib/ldqnx.so.2 $PAGE -z lazy --gc-sections --image-base=0x08048000 -s $d/all.o $l $d/libc.so.3
}
for p in aabt btlink; do
  mkdir -p $T/$p; $Z cc $CPU -fno-pic -fno-builtin -Wall -Wextra -c src/bluetooth/$p.c -o $T/$p/$p.o
  s=; [ $p = btlink ] && s=$T/libsocket.so.3
  program $T/$p build/$p "$s" -- $T/$p/$p.o
done

# the iDrive Touch pad for CarPlay and Android Auto (src/touchpad/): the car's C library also has dlopen and the threads
mkdir -p $T/touchpad; $Z cc $CPU -fno-pic -fno-builtin -fno-strict-aliasing -Wall -Wextra -c src/touchpad/touchpad.c -o $T/touchpad/touchpad.o
program $T/touchpad build/touchpad "" -- $T/touchpad/touchpad.o

# the connecting animation (src/langas/): the program, and its ready-made pictures beside it
mkdir -p $T/langas; $Z cc $CPU -fno-pic -fno-builtin -Wall -Wextra -c src/langas/langas.c -o $T/langas/langas.o
program $T/langas build/langas "" -- $T/langas/langas.o
cp src/langas/langas-lt.bin src/langas/langas-en.bin build/

shim() {   # shim <source> <output folder>: a stand-in for libusbdi.so.2, see src/usb-shim/
  mkdir -p $2; $Z cc $CPU -fPIC -fno-builtin -Wall -Wextra -c src/usb-shim/$1.c -o $T/$1.o; need $T/$1.o "$SOCKET"
  $LD -shared -soname libusbdi.so.2 $PAGE -s -o $2/libusbdi.so.2 $T/$1.o $T/libsocket.so.3     # -s: no debug sections (they hold the build folder)
}
shim usbshim build/shim; shim aashim build/aashim

# a list of "<source> <object>", several at a time, from src/wifi/ (the driver's messages contain the names of its files)
compile() { ( cd src/wifi; Z=../../$Z C=$1 xargs -P ${JOBS:-6} -n 2 sh -c '$Z cc $C -c $0 -o ../../$1' ) < $2; }
wifi() {   # wifi <output> <more compiler flags> <more lwIP files>
  o=$T/$1; mkdir -p $o; W=deps/lwip/src
  C="$CPU -fno-pic -w -Iqnx/include -Icompat -Irtw88 -Isrc $2"
  for f in util efuse mac phy rtw88xxa rtw8821a rtw8821a_table tx rx fw sec bf coex regd sar ps main mac80211; do
    echo rtw88/$f.c $o/$f.o; done > $o/list
  for f in compat usbio_qnx hci_usb crypto ap testnet sock_qnx nbtwifi; do echo src/$f.c $o/$f.o; done >> $o/list
  compile "$C" $o/list; C="$C -Isrc/lwip -I../../$W/include"; echo src/carlink.c $o/carlink.o > $o/list2
  for f in core/init core/def core/mem core/memp core/netif core/pbuf core/tcp core/tcp_in core/tcp_out core/timeouts core/inet_chksum core/ip \
    core/ipv6/ethip6 core/ipv6/icmp6 core/ipv6/inet6 core/ipv6/ip6 core/ipv6/ip6_addr core/ipv6/nd6 $3 netif/ethernet; do
    echo ../../$W/$f.c $o/lw_$(basename $f).o; done >> $o/list2
  compile "$C" $o/list2; L=$(cut -d" " -f2 $o/list $o/list2)
  program $o build/$1 "$T/libusbdi.so.2 $T/libsocket.so.3" -- $L
}
wifi nbtwifi
wifi nbtwifi-aa -DNBT_AA_WPP "core/ipv4/ip4 core/ipv4/ip4_addr core/ipv4/icmp core/ipv4/etharp"   # for Android Auto: also IPv4

cp deps/rtw8821a_fw.bin deps/LICENCE.rtlwifi_firmware.txt build/; rm -rf $T

# the changed iDrive plugin of nbt-aacp (src/plugin/, PolyForm Noncommercial 1.0.0): build/plugin/libNbtAndroidAutoMain.so
sh src/plugin/build.sh >/dev/null
ls -l build build/shim build/aashim build/plugin
