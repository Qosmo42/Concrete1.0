#!/bin/bash
# Do the tests catch mistakes? Every damage done on purpose must end in "ERRORS" and a code that is not 0, the undamaged controller in 0.
cd "$(dirname "$0")"; V=./controller.sh; BAD=0
N=0; R=$(mktemp -d); trap "rm -rf $R" 0
run() { # name, file, sed, scenario
  o=$(MUTF=$2 MUT=$3 $V dash $4 2>&1); k=$?; if [ $k = 1 ] && grep -q "ERRORS" <<< "$o"; then echo "  ok   caught ($4): $1 -> $(grep -m1 BAD <<< "$o" | cut -c1-110)"; else echo "BAD  not caught ($4, code $k): $1"; echo x >> $R/bad; fi; }
g() { N=$((N+1)); while [ $(jobs -rp | wc -l) -ge ${JOBS:-6} ]; do /bin/sleep .3; done; run "$@" > $R/$(printf %02d $N) & }
python3 -I commands.py | tail -3 | sed "s/^/  /" ; [ ${PIPESTATUS[0]} = 0 ] || BAD=1   # does the NBT have every command (it has no printf)
o=$($V dash basic 2>&1); [ $? = 0 ] && grep -q "ALL GOOD" <<< "$o" && echo "  ok   undamaged: code 0" || { echo "BAD  the undamaged one does not pass"; BAD=1; }
g "adapter not hidden" wireless.sh 's/echo \$ME > \$U\/hide \&\& HID=1/HID=1/' cold_iphone
g "btlink not stopped" "wireless.sh bmw_iap.sh" 's/alive "\$BP" \&\& kill \$BP$/:/; s/slay -f -s TERM btlink/:/' crashes   # not "cable": there nbtwifi itself closes btlink
g "iPod program not brought back" bmw_iap.sh 's/exec .*\/bin\/on -d.*/exit 0 )/' ignition
g "nbt_carplay not put back" "wireless.sh bmw_iap.sh" 's/^original() {/original() { return; /; s/mv -f $N\/nbt_carplay.real $N\/nbt_carplay;;/:;;/' basic
g "Wi-Fi program not stopped" wireless.sh 's/alive \$P \&\& kill \$P$/:/; s/while alive \$P /while false /; s/alive \$P \&\& kill -9 \$P/:/' ignition
g "stale PID taken for our own" wireless.sh 's/^is() {$/is() { kill -0 "$1" 2>\/dev\/null; return/' stale_pid
g "cable not noticed" wireless.sh 's/^wired() {$/wired() { return 1/' cable
g "stop test: iPod program not brought back" bmw_iap.sh 's/exec .*\/bin\/on -d.*/exit 0 )/' stopping
g "restart guard switched off" wireless.sh 's/\[ $n -ge 2 \]/[ $n -ge 99 ]/' reboots
g "counter not set back to 0" wireless.sh 's/^disarm() {$/disarm() { return/' guard
g "farewell with a reason not recognised" wireless.sh 's/\*"station "\*" gone: "\*)$/"station "*" gone: "*)/; s/a=.{l#\*station }/a=${l#station }/' departures
g "any device taken for the iPhone" wireless.sh 's/\*"the iPhone joined the Wi-Fi: station "\*)$/"station "*" joined")/; s/j=.{l##\*station }/a=${l#station }; j=${a%% *}/' other_device
g "ignition not looked at while connecting" wireless.sh 's/^ *may 1 || return 1$/:/' key_connecting
g "Bluetooth channel not tried again" wireless.sh 's/\[ $nb -le 3 \] || return 1/return 1/' bt_failed
g "the iPhone's priority after CarPlay dropped switched off" wireless.sh 's/^keeps() {$/keeps() { return 1/' cp_hold_back
wait; cat $R/[0-9]*; [ -f $R/bad ] && BAD=1; [ $BAD = 0 ] && echo "SELF-TEST GOOD" || { echo "SELF-TEST FAILED"; exit 1; }
