#!/bin/bash
# All situations of the controller, in both shells (dash, and ksh because the NBT's sh is a Korn shell), several groups at a time.
#   [JOBS=8] [SPEED=5] [SHELLS=dash] [CTL=<another wireless.sh>] tests/run.sh      results: tests/results/. A slow computer: fewer JOBS, a lower SPEED
cd "$(dirname "$0")"; R=$PWD/results; mkdir -p $R; rm -f $R/*.txt; ./build.sh || exit 2
for sh in ${SHELLS:-dash ksh}; do command -v $sh >/dev/null || { echo "missing: $sh"; exit 2; }; done
g=("basic known_wifi" "cold cold_iphone cable" "android leaves breaks" "crashes bmw ignition" "short_ignition no_key adapter" "no_adapter address restart" "kill9 kill9_bmw" "bmw_recovery stale_pid three_at_once second_bt" "stopping" "guard" "reboots" "vanishes" "departures listen_lines" "other_device other_number" "bt_old bt_failed bt_gone airplane" "diagnostics key_connecting cable_connecting" "cp_connecting adapter_connecting stop_connecting hangs_ready" "stuck stuck_call" "stuck_no_help bt_silent stuck_returning knob_waiting" "conf_android any_iphone any_guest" "android_only android_only_own" "any_bt_silent" "any_not_ready" "any_android" "any_last" "any_silent" "aabt_ended" "switch_android switch_iphone switch_none switch_same switch_broke" "cp_hold_back cp_hold_none" "cp_hold_away" "cp_hold_gone" "cp_hold_short")
p=(); for sh in ${SHELLS:-dash ksh}; do for i in ${!g[@]}; do while [ $(jobs -rp | wc -l) -ge ${JOBS:-8} ]; do /bin/sleep .3; done; ./controller.sh $sh ${g[$i]} > $R/$sh-$i.txt 2>&1 & p+=($!); done; done
# a group is good only when its file ends well: bash 3.2 (macOS) may have forgotten a finished job by now ("not a child"),
# so wait's answer is not enough, and a group that died halfway has no "ALL GOOD"
bad=0; for x in ${p[@]}; do wait $x 2>/dev/null; done; for f in $R/*.txt; do grep -q '^ALL GOOD' $f || bad=1; done
cat $R/*.txt | grep -E '^(BAD|ERRORS)' | sort | uniq -c
echo "situations $(cat $R/*.txt | grep -c '^=='), good $(cat $R/*.txt | grep -c '  ok'), bad $(cat $R/*.txt | grep -c '^BAD')"; [ $bad = 0 ] && echo "ALL GOOD" || echo "FAILED, see $R"; exit $bad
