#!/bin/sh
# Builds the changed iDrive plugin of nbt-aacp (libNbtAndroidAutoMain.so, QNX 6.5 x86) into build/plugin/, with Zig.
# First: python3 tools/get_deps.py (it fetches the plugin's source at the pinned nbt-aacp commit), then
#   sh src/plugin/build.sh
# The source is nbt-aacp's src/idrive/aa_entry_plugin.cpp with src/plugin/aa_entry_plugin.patch on top. Like the programs in build.sh,
# it is linked against stand-ins for the car's libraries that hold nothing but the names in src/plugin/symbols/: no file of a car
# is needed. The plugin is under the PolyForm Noncommercial License 1.0.0, see src/plugin/README.md.
set -e
cd "$(dirname "$0")/../.."; Z=deps/zig/zig; U=deps/nbt-aacp/src/idrive; O=build/plugin; T=$O/tmp
[ -x $Z ] && [ -f $U/aa_entry_plugin.cpp ] || { echo "deps/ is not complete: python3 tools/get_deps.py"; exit 1; }
rm -rf $O; mkdir -p $T/src $T/lib
cp $U/aa_entry_plugin.cpp $U/nbt_image_abi.hpp $U/pdc_state.hpp $T/src/
patch -s -p1 -d $T/src < src/plugin/aa_entry_plugin.patch

CPU="-target x86-freestanding-none -mcpu=i686 -ffreestanding -fno-stack-protector -fno-sanitize=all -mno-sse -mno-mmx -O2"
CF="$CPU -fPIC -std=gnu++11 -fno-exceptions -fno-rtti -fno-unwind-tables -fno-asynchronous-unwind-tables -fno-use-init-array -fuse-init-array"
CF="$CF -nostdinc -nostdinc++ -Isrc/plugin/qnx -I$T/src -isystem deps/zig/lib/include"
$Z c++ $CF -Wall -Wextra -c $T/src/aa_entry_plugin.cpp -o $T/plugin.o
$Z c++ $CF -fno-builtin -c src/plugin/qnx/start.cpp -o $T/start.o

# a stand-in for one of the car's libraries: stub <name in the car> [list of "<name> [weak]"]. Each name is an empty function.
# __bss_start, _end and _edata come first, in this order, as in the car: then the plugin comes out the same as with the car's own
stub() {
  { printf '.globl __bss_start\n__bss_start:\n.globl _end\n_end:\n.globl _edata\n_edata:\n.text\n'
    [ -n "$2" ] && while read -r n w; do
      [ "$w" = weak ] && echo ".weak $n" || echo ".globl $n"; printf '.type %s,@function\n%s:\nret\n' $n $n
    done < $2; } > $T/lib/$1.s
  $Z cc -target x86-freestanding-none -c $T/lib/$1.s -o $T/lib/$1.o
  $Z ld.lld -m elf_i386 -shared --hash-style=sysv -soname $1 -o $T/lib/$1 $T/lib/$1.o
}
for l in libAppFramework.A.so libCoreFramework.A.so libcpp-ne.so.4; do stub $l src/plugin/symbols/$l.txt; done
stub libc.so.3   # its names are not checked here: the plugin was built and tried against the car's C library

$Z ld.lld -m elf_i386 -shared --hash-style=sysv -soname libNbtAndroidAutoMain.so -init _init -fini _fini -z norelro -z nognustack \
  -z max-page-size=4096 -z lazy --no-rosegment --no-eh-frame-hdr --gc-sections --allow-shlib-undefined -z undefs --strip-debug \
  -u pluginAppInfo -o $O/libNbtAndroidAutoMain.so $T/start.o $T/plugin.o \
  $T/lib/libAppFramework.A.so $T/lib/libCoreFramework.A.so $T/lib/libcpp-ne.so.4 -L$T/lib -l:libc.so.3
rm -rf $T; ls -l $O/libNbtAndroidAutoMain.so
