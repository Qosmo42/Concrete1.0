#!/bin/bash
# The USB list as a whole: a real list of an NBT -> our stand-in for "usb" -> the host program's own find_phone()
cd "$(dirname "$0")"; sh build.sh || exit 2; W=$(mktemp -d /tmp/usblist.XXXXXX); mkdir $W/u $W/bin; export LIST=$W/list; printf '#!/bin/sh\ncat $LIST\n' > $W/real; chmod +x $W/real
sed -n '/^  cat > $U\/usb.new/,/^X$/p' ../src/controller/wireless.sh | sed '1d;$d' | sed -e "s#REALUSB#$W/real#g" -e "s#UDIR#$W/u#g" > $W/bin/usb; chmod +x $W/bin/usb
blk() { printf '\nDevice Address             : %s\nVendor                     : 0x%s (x)\nProduct                    : 0x%s (y)\nClass                      : 0x%s (z)\n' $1 $2 $3 $4; }
BE() { sed -n '1,/^Protocol/p' usb-list.txt; }; BAD=0
t() { # name, mode, expected, times; the list on stdin
  cat > $LIST; rm -f $W/u/*; for x in $2; do echo $$ > $W/u/$x; done; r=$(PATH=$W/bin:$PATH build/ns -1 $4); case "$r" in $3) echo "  ok   [$2] $1: $r";; *) echo "BAD  [$2] $1: $r (expected $3)"; touch $W/bad;; esac; }   # a file: t runs behind a pipe, a variable would be lost
A=usb-list.txt
cat $A | t "adapter" "" "Android? 2357:011e*" 1; { cat $A; blk 3 05ac 12a8 00; } | t "adapter+iPhone without us" "" "SEVERAL*" 1
for m in hide "hide on"; do
  { cat $A; blk 3 05ac 12a8 00; } | t "adapter+iPhone" "$m" "iPhone on the cable -> iPhone on the cable" 2
  { cat $A; blk 3 18d1 2d00 00; } | t "adapter+Android Auto" "$m" "Android accessory" 1
  { cat $A; blk 3 04e8 6860 00; } | t "adapter+Android phone" "$m" "Android? 04e8:6860" 1
  { cat $A; blk 3 05ac 12a8 00; blk 4 05ac 12a8 00; blk 5 0781 5581 00; } | t "adapter+2 iPhones+USB stick" "$m" "SEVERAL DEVICES" 1
  { BE; blk 3 05ac 12a8 00; } | t "iPhone without the adapter" "$m" "iPhone on the cable" 1; done
cat $A | t "adapter" hide "nothing -> nothing" 2; cat $A | t "adapter" "hide on" "wireless bridge" 1
{ BE; blk 7 2357 011e 00; } | t "adapter at another address" "hide on" "wireless bridge" 1
{ cat $A; blk 5 0781 5581 08; } | t "adapter+USB stick (08)" "hide on" "wireless bridge" 1
{ cat $A; blk 5 0781 5581 00; } | t "adapter+USB stick (00)" "hide on" "Android? 0781:5581 -> nothing*wireless bridge" 13
{ BE; blk 3 05ac 12a8 00; } > $LIST; for m in "" hide; do rm -f $W/u/*; [ -n "$m" ] && echo $$ > $W/u/hide; $W/bin/usb | cmp -s - $LIST && echo "  ok   [$m] without the adapter the list is byte for byte the original" || { echo "BAD  the list was changed [$m]"; BAD=1; }; done
echo 999999 > $W/u/hide; echo 999999 > $W/u/on; cat $A > $LIST; $W/bin/usb | cmp -s - $LIST && echo "  ok   controller dead: the original list" || { echo "BAD  after the controller died"; BAD=1; }
[ -f $W/bad ] && BAD=1; rm -rf $W; [ $BAD = 0 ] && echo "USB LIST GOOD" || { echo "USB LIST: ERRORS"; exit 1; }
