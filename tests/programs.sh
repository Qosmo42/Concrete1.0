#!/bin/bash
# The programs on this computer, with sanitizers: the Wi-Fi access point, the link to nbt_carplay, the USB queue, and the Bluetooth programs with a
# make-believe car. No radio, no car.   tests/programs.sh      needs: cc, deps/ (tools/get_deps.py)
cd "$(dirname "$0")"; T=$PWD/build; mkdir -p $T; W=../src/wifi; L=../deps/lwip/src; bad=0; CC=${CC:-cc}
DEF="-std=gnu11 -D_GNU_SOURCE -D_DARWIN_C_SOURCE -g -O1 -w -fno-strict-aliasing -fsanitize=address,undefined"; INC="-I$W/compat -I$W/rtw88 -I$W/src"
OK() { if [ "$1" = 0 ]; then echo "  ok   $2"; else bad=$((bad+1)); echo "BAD    $2"; fi; }

# ---- Wi-Fi: three programs, compiled and run at the same time
ap() { $CC $DEF $INC wifi/ap_test.c $W/src/crypto.c -o $T/ap_test && $T/ap_test; }
link() { local l= f; for f in init def mem memp netif pbuf tcp tcp_in tcp_out timeouts inet_chksum ip ipv6/ethip6 ipv6/icmp6 ipv6/inet6 ipv6/ip6 ipv6/ip6_addr ipv6/nd6; do l="$l $L/core/$f.c"; done
  $CC $DEF -fno-sanitize=alignment $INC -I$W/src/lwip -I$L/include wifi/link_test.c $W/src/testnet.c $l $L/netif/ethernet.c -o $T/link_test && $T/link_test; }
usb() { $CC -std=gnu11 -D_GNU_SOURCE -D_DARWIN_C_SOURCE -g -O1 -w '-D_Static_assert(a,b)=' -I$W/src -I$W wifi/usb_test.c -lpthread -o $T/usb_test && $T/usb_test; }
for x in ap link usb; do $x > $T/$x.txt 2>&1 & eval "p_$x=$!"; done

# ---- does aabt give the NBT its IAP back exactly as Connectivity registers it
echo "== aabt"; D="-Dmain=b_main -D__get_errno_ptr=s_errno -Dclock_gettime=s_clock"; for f in open write read delay alarm signal exit getenv; do D="$D -D$f=s_$f"; done
sed 's/typedef unsigned size_t;/typedef unsigned long size_t;/' ../src/bluetooth/aabt.c > $T/aabt.c
$CC -w -fno-builtin $D -c $T/aabt.c -o $T/aabt.o && $CC -w -c bluetooth/sim_aabt.c -o $T/sim_aabt.o && $CC $T/aabt.o $T/sim_aabt.o -o $T/sim_aabt || { echo "BAD    aabt does not compile"; exit 2; }
for x in "restore bmw 0" "restore aa 0" "restore none 0" "restore aa 2" "session bmw 0" "session none 0" "lost bmw 0" "leaves bmw 0" "dead bmw 0" "stopped bmw 0" "hung bmw 0"; do o=$($T/sim_aabt $x); r=$?; OK $r "$x: $(echo "$o" | grep -E '^(  ok|BAD|STUCK)' | sed 's/^.*: //')"; done

# ---- aabt's guard: keeps the NBT's single reject place busy only while the phone may ask
echo "== aabt guard"; sed -E -e '/^typedef unsigned size_t;|^int open\(|^int printf\(|^unsigned alarm\(|^char \*strerror\(|^char \*getenv\(|^void \*mmap\(/d' ../src/bluetooth/aabt.c > $T/aabt_g.c
$CC -w -D_FORTIFY_SOURCE=0 -DAABT="\"$T/aabt_g.c\"" bluetooth/guard.c -o $T/guard || { echo "BAD    the guard does not compile"; exit 2; }
for x in - lost dead; do o=$($T/guard $x); OK $? "$(echo "$o" | sed -E 's/^ *(ok|BAD) +//')"; done

# ---- does "btlink - w" tell an iPhone from an Android phone
echo "== btlink"; D="-Dmain=b_main -D__get_errno_ptr=s_errno"; for f in open write read delay; do D="$D -D$f=s_$f"; done
$CC -w -fno-builtin $D -c ../src/bluetooth/btlink.c -o $T/btlink.o && $CC -w -c bluetooth/sim_who.c -o $T/sim_who.o && $CC $T/btlink.o $T/sim_who.o -o $T/sim_who || { echo "BAD    btlink does not compile"; exit 2; }
K() { o=$($T/sim_who "$1" 2>&1); r=$?; o=$(echo "$o" | sed -n 's/=0.*//p' | tr '\n' ' '); [ "$o" = "$3" ] && [ $r = $2 ]; OK $? "$4"; }
K i 0 "iphone " "an iPhone"; K a 0 "android " "an Android phone"; K b 0 "android " "an Android phone connected anew"; K ib 0 "iphone android " "an iPhone and an Android phone connected anew"
K ia 0 "iphone android " "both"; K ai 0 "android iphone " "both, the other way round"; K A 0 "android " "an Android phone while IAP is borrowed"; K AI 0 "android iphone " "both while IAP is borrowed"
K m 0 "other " "a Mac"; K n 0 "other " "the services are not known yet"; K iiam 0 "iphone iphone android other " "four"; K - 0 "" "nothing is connected"; K x 3 "" "Bluetooth does not answer"
$T/sim_who i | grep -qx 'iphone=00:AB:22:33:44:55'; OK $? "the address in capitals"

for x in ap link usb; do v=p_$x; wait ${!v}; r=$?; echo "== wifi: $x"; cat $T/$x.txt; OK $r "$x"; done
[ $bad = 0 ] && echo "PROGRAMS GOOD" || echo "PROGRAMS: $bad ERRORS"; [ $bad = 0 ]
