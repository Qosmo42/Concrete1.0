"""Build the integrated x64 desktop app using MinGW-w64 on PATH."""
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
import subprocess,os,sys
os.chdir(Path(__file__).resolve().parent)
run=lambda *args:subprocess.run(args,check=True)
build=Path('build')
build.mkdir(exist_ok=True)
Path('dist').mkdir(exist_ok=True)
(build/'version.h').write_text("""#pragma once
#define WB_VERSION_MAJOR 1
#define WB_VERSION_MINOR 0
#define WB_VERSION_PATCH 3
#define WB_VERSION_RESOURCE 1,0,3,0
#define WB_VERSION_STRING "1.0.3"
#define WB_VERSION_WSTRING L"1.0.3"
#define WB_BUILD_CHANNEL "release"
#define WB_OFFICIAL_RELEASE 0
""",encoding='ascii')
(build/'languages.txt').write_bytes(b''.join(b'@file '+p.stem.encode()+b'\n'+p.read_bytes()+b'\n' for p in sorted(Path('lang').glob('*.txt'))))
run('windres','-i','res/app.rc','-o','build/app_res.o','--include-dir','res','--include-dir','build')
files=sorted(Path('src').glob('*.cpp'))+sorted(Path('src/drivers').glob('*.cpp'))
files=[p for p in files if not p.stem.startswith('update_')]
files.sort(key=lambda p:(p.stem not in {'main','quota','widget'},p.name))
flags='-std=c++17 -Os -municode -D_WIN32_WINNT=0x0A00 -DWINVER=0x0A00 -ffunction-sections -fdata-sections -Wno-missing-field-initializers -Wno-stringop-overflow'.split()
flags.append('-ffile-prefix-map='+str(Path.cwd())+'=.')
def compile_one(f):
    dest=build/('_'.join(f.with_suffix('.o').parts))
    inputs=[f,Path(__file__)]
    if f.stem in ('widget','quota','main'):inputs+=list(Path('src').glob('*.h'))
    if f.stem in ('main','quota'):inputs+=[Path('src/quota.h'),Path('src/i18n.h')]
    if 'incremental' not in sys.argv or not dest.exists() or any(p.stat().st_mtime>dest.stat().st_mtime for p in inputs):
        run('g++',*flags,'-c',str(f),'-o',str(dest))
    return str(dest)
with ThreadPoolExecutor(7) as pool:
    objects=list(pool.map(compile_one,files))
libs='-lhid -lsetupapi -lcfgmgr32 -lole32 -loleaut32 -lcomctl32 -lgdi32 -lruntimeobject -lws2_32 -lwinhttp -lbcrypt -lversion -lbluetoothapis -lshell32 -lcomdlg32'.split()
# MinGW 16 adds a second manifest unless its default endfile is omitted.
specs=subprocess.check_output(['g++','-dumpspecs'],text=True)
link=[]
if 'default-manifest.o' in specs:
    end=specs.split('*endfile:\n',1)[1].split('\n\n',1)[0]
    (build/'app.specs').write_text('*endfile:\n'+end.replace('%{!shared:%:if-exists(default-manifest.o%s)}','')+'\n\n')
    link=['-specs=build/app.specs']
run('g++',*link,'-municode','-mwindows','-static','-s','-Wl,--gc-sections,--no-insert-timestamp',*objects,'build/app_res.o','-o','dist/GlanceBar.exe',*libs)
print("Built GlanceBar 1.0.3")

