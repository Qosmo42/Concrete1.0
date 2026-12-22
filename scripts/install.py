#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-2.0-or-later
"""Check, back up and install Nemo Transfer Enhanced on Linux Mint 22.3."""
import argparse
import hashlib
import os
from pathlib import Path
import runpy
import subprocess as sp
import sys

HERE = Path(__file__).resolve().parent
RESTORE = HERE / 'restore-nemo.py'
helper = runpy.run_path(str(RESTORE))
NEW = '6.6.3+zena+transfergraph3'
CORE = {'nemo', 'libnemo-extension1', 'nemo-data'}


def packages(versions):
    if set(versions.values()) != {helper['VERSION']} or not CORE <= versions.keys():
        sys.exit('Start with stock Nemo 6.6.3+zena. No changes made.')
    if 'libnemo-extension-dev' in versions:
        sys.exit('This preview does not support the Nemo development package.')
    return CORE | (versions.keys() & {'nemo-dbg'})


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check', action='store_true', help='simulate only')
    parser.add_argument('--local-build', action='store_true',
                        help='trust your own build/ packages instead of published hashes')
    args = parser.parse_args()
    os.environ.update(LC_ALL='C', PATH='/usr/sbin:/usr/bin:/sbin:/bin')
    info = Path('/etc/linuxmint/info')
    if (os.geteuid() == 0 or not info.exists() or
            not {'RELEASE=22.3', 'EDITION="Cinnamon"'} <= set(info.read_text().splitlines()) or
            helper['output']('dpkg', '--print-architecture') != 'amd64' or
            os.getenv('XDG_SESSION_TYPE') != 'x11' or
            'cinnamon' not in os.getenv('XDG_CURRENT_DESKTOP', '').lower()):
        sys.exit('Run as a normal user in Linux Mint 22.3 Cinnamon X11, amd64.')
    versions = helper['installed']()
    wanted = packages(versions)
    if helper['output']('dpkg', '--verify', *wanted) or helper['output']('dpkg', '--audit'):
        sys.exit('Check stock package integrity and dpkg --audit before installing.')
    folder = HERE.parent / 'build' if args.local_build else HERE
    trusted = {}
    if not args.local_build:
        for line in (HERE/'tested.sha256').read_text().splitlines():
            checksum, filename = line.split()
            trusted[filename] = checksum
    files = []
    for name in sorted(wanted):
        arch = 'all' if name == 'nemo-data' else 'amd64'
        file = folder / f'{name}_{NEW}_{arch}.deb'
        if args.local_build:
            trusted[file.name] = hashlib.sha256(file.read_bytes()).hexdigest()
        for key, value in [('Package',name), ('Version',NEW), ('Architecture',arch)]:
            if helper['output']('dpkg-deb','-f',str(file),key) != value:
                sys.exit(f'Unexpected {key} in {file.name}')
        files.append(file)

    def verify():
        for file in files:
            if hashlib.sha256(file.read_bytes()).hexdigest() != trusted.get(file.name):
                sys.exit(f'Checksum mismatch for {file.name}')

    verify()
    cmd = ['apt-get', '--no-remove', '--no-install-recommends', 'install', *map(str,files)]
    plan = helper['output'](cmd[0], '-s', *cmd[1:])
    print(plan, flush=True)
    helper['check_plan'](plan, wanted, NEW)
    if args.check:
        print('Simulation passed. Backups and installation have not run.')
        return
    for name in sorted(wanted):
        helper['archive'](name)
    recovery = helper['CACHE'] / 'restore-nemo.py'
    if not recovery.exists():
        with recovery.open('xb') as backup:
            backup.write(RESTORE.read_bytes())
    if recovery.read_bytes() != RESTORE.read_bytes():
        sys.exit(f'An unrelated recovery script exists at {recovery}. Move it aside first.')
    print('Verified recovery files in', recovery.parent)
    if input('Finish transfers and save work. Type INSTALL to continue: ') != 'INSTALL':
        sys.exit('Cancelled.')
    if versions != helper['installed']():
        sys.exit('Package state changed. Run the checks again.')
    verify()
    sp.run(['sudo', *cmd], check=True)
    if (helper['installed']() != versions | dict.fromkeys(wanted,NEW)
            or helper['output']('dpkg','--verify',*wanted)):
        sys.exit('Could not verify installation. See README recovery instructions.')
    print('Installed. Log out and back in when ready.')


if __name__ == '__main__':
    try:
        main()
    except (OSError, sp.CalledProcessError, EOFError, KeyboardInterrupt) as error:
        sys.exit(f'Stopped. Installation not confirmed. {error}')
