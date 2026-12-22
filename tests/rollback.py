"""Exercise actual package replacement in a disposable dpkg root. No host writes."""
import hashlib
import os
import shutil
from pathlib import Path
import runpy
import subprocess as sp
import tempfile

base = Path(__file__).resolve().parents[1]
helper = runpy.run_path(str(base / 'scripts/restore-nemo.py'))
names = ['nemo', 'nemo-data', 'libnemo-extension1', 'nemo-dbg']
stock = [helper['archive'](n) for n in names]
version = helper['VERSION'] + '+transfergraph3'
enhanced = [next((base/'build').glob(f'{n}_{version}_*.deb')) for n in names]
os.environ['LC_ALL'] = 'C'

def digest(path):
    with path.open('rb') as f:
        return hashlib.file_digest(f, 'sha256').hexdigest()

with tempfile.TemporaryDirectory(dir=base/'build') as tmp:
    root = Path(tmp)
    db = root/'var/lib/dpkg'
    db.mkdir(parents=True)
    sp.run(['cp', '-r', '/var/lib/dpkg/status', '/var/lib/dpkg/info', str(db)],check=True)
    # Supply a private shell and GLib compiler for the awaited schema trigger.
    compiler = '/usr/lib/x86_64-linux-gnu/glib-2.0/glib-compile-schemas'
    binaries = {'/bin/sh', compiler}
    for binary in sorted(binaries):
        binaries.update(x for x in sp.check_output(['ldd', binary],text=True).split() if x.startswith('/'))
    for binary in binaries:
        dest = root/binary.lstrip('/')
        dest.parent.mkdir(parents=True,exist_ok=True)
        shutil.copy(binary,dest)
    # Other host services are outside the scope of this fixture.
    for trigger in (db/"info").glob("*.triggers"):
        if trigger.name != 'libglib2.0-0t64:amd64.triggers':
            trigger.unlink()
    for d in ['updates','triggers','parts']:
        (db/d).mkdir()
    (root/'var/log').mkdir()
    dpkg = ['unshare','-Ur','-m','-n','dpkg',f'--root={root}',f'--log={root}/var/log/dpkg.log','--no-triggers']
    def install(files, expected):
        sp.run([*dpkg, '-i', *files],check=True)
        actual = sp.check_output(['dpkg-query',f'--admindir={db}','-W','-f=${Status} ${Version}\\n',*names],text=True)
        if actual.splitlines() != ['install ok installed '+expected]*len(names):
            raise RuntimeError(actual)
        if sp.check_output([*dpkg,'--verify',*names]):
            raise RuntimeError('dpkg verification failed')
        if not (root/'usr/share/glib-2.0/schemas/gschemas.compiled').is_file():
            raise RuntimeError('GLib trigger did not generate schema cache')
        payload = {str(p.relative_to(root)):os.readlink(p) if p.is_symlink() else digest(p)
                   for p in (root/'usr').rglob('*') if p.is_symlink() or p.is_file()}
        print(expected, len(payload), 'files, nemo SHA256', payload['usr/bin/nemo'],flush=True)
        return payload

    # Populate shared directories before dpkg checks ownership of existing paths.
    for deb in stock:
        sp.run(["dpkg-deb","-x",deb,root],check=True)
    before = install(stock,helper['VERSION'])
    if before['usr/bin/nemo'] != '45dd4b268db277719fb89b506cd6ccf47cb1e3907bad00dd53ddae90ab6faa7a':
        raise RuntimeError('Backup does not match original executable')
    after = install(enhanced,version)
    if after['usr/bin/nemo'] == before['usr/bin/nemo'] or b'transfer-window.ini' not in (root/'usr/bin/nemo').read_bytes():
        raise RuntimeError('Missing redesigned binary')
    plan = sp.check_output(['apt-get','-s','-o',f'Dir::State::status={db}/status',
                            '--no-remove','--allow-downgrades','install',*stock],text=True)
    print(plan)
    helper['check_plan'](plan,set(names))
    if install(stock,helper['VERSION']) != before:
        raise RuntimeError('Restored payload differs from stock')
    print('PASS: private stock → enhanced → stock. All /usr files and symlinks matched.')
