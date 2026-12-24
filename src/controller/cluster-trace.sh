#!/bin/sh
# nbt-wireless-launcher: wireless CarPlay and Android Auto at boot. The host program's boot.sh runs this file when "trace-cluster"
# lies beside it. Off: delete "trace-cluster" (install.py disable). It starts the iDrive Touch pad if touchpad/on is there
# (install.py install --touchpad; it waits for a phone session and stays), then the controller, and ends.
H=${0%/*}/nbt-wireless
# the connecting animation (langas/README.md), installed with us in its own folder langas/ beside ours. It ends by itself on a screen
# that is not 1280x480. Off: a file langas/isjungta ("switched off")
L=${0%/*}/langas
[ -x $L/langas ] && [ ! -f $L/isjungta ] && LD_LIBRARY_PATH=/lib:/usr/lib $L/langas $L </dev/null >/dev/null 2>&1 &
T=$H/touchpad
[ -x $T/touchpad ] && [ -f $T/on ] && LD_LIBRARY_PATH=/opt/sys/lib:/lib:/usr/lib $T/touchpad $T </dev/null >/dev/null 2>&1 &
[ -f $H/wireless.sh ] && sh $H/wireless.sh auto
exit 0
