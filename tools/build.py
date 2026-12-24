"""Build the Windows x64 executable from the locked NuGet packages."""
import json
from pathlib import Path
import subprocess
import sys

root = Path(__file__).resolve().parents[1]


def run(*args):
    subprocess.run(args, cwd=root, check=True)


def embed_notices():
    """Include the licenses of the actual restored packages in the single executable."""
    assets = json.loads((root / 'host/obj/project.assets.json').read_text(encoding='utf-8-sig'))
    framework = next(iter(assets['project']['frameworks'].values()))
    runtime = next(dep for dep in framework['downloadDependencies']
                   if dep['name'] == 'Microsoft.NETCore.App.Runtime.win-x64')
    runtime_version = runtime['version'].strip('[]').split(',')[0]
    webview = next(entry['path'] for entry in assets['libraries'].values()
                   if entry['path'].startswith('microsoft.web.webview2/'))
    packages = {
        f'microsoft.netcore.app.runtime.win-x64/{runtime_version}': ['LICENSE.TXT', 'THIRD-PARTY-NOTICES.TXT'],
        webview: ['LICENSE.txt', 'NOTICE.txt'],
    }
    sections = [(root / 'LICENSE').read_text(encoding='utf-8')]
    for package, names in packages.items():
        folder = next(Path(p) / package for p in assets['packageFolders'] if (Path(p) / package).is_dir())
        for name in names:
            text = (folder / name).read_text(encoding='utf-8-sig')
            sections.append(f'{package} — {name}\n\n{text}')
    (root / 'obj/notices.txt').write_text('\n\n'.join(sections), encoding='utf-8')


if __name__ == '__main__':
    run(sys.executable, 'tools/icon.py')
    project = 'host/Logbook.csproj'
    run('dotnet', 'restore', project, '-r', 'win-x64', '--locked-mode')
    embed_notices()
    run('dotnet', 'publish', project, '-c', 'Release', '--no-restore', '-o', 'dist')
