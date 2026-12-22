"""Reproducible local build; no FL launch, host edits, or registry changes."""
import argparse
import shutil
import subprocess
import sys
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
def run(args):subprocess.run([str(x) for x in args],cwd=ROOT,check=True)
def main():
    from importlib import metadata
    notices=ROOT/"src/fl_agent/resources/third-party-licenses";notices.mkdir(parents=True,exist_ok=True)
    for package in ("numpy","soundfile","cffi","pyinstaller"):
        try:dist=metadata.distribution(package)
        except metadata.PackageNotFoundError:continue
        for entry in dist.files or []:
            if not any(word in str(entry).lower() for word in ("license","copying")):continue
            source=Path(dist.locate_file(entry))
            if not source.is_file() or source.suffix.lower() in (".py",".pyc",".dll"):continue
            dest=notices/package/str(entry)
            if not dest.resolve().is_relative_to(notices.resolve()):continue
            dest.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(source,dest)
    python_license=Path(sys.base_prefix)/"LICENSE.txt"
    if python_license.is_file():shutil.copy2(python_license,notices/"PYTHON-LICENSE.txt")
    (notices/"BUILD-NOTICE.txt").write_text("Locally built for Windows x64. Includes Python, NumPy, soundfile/libsndfile, CFFI and PyInstaller runtime components. Native bridge links GCC libgcc/libstdc++ and MinGW winpthreads; see GCC Runtime Library Exception and the toolchain source distribution before public redistribution. This local build has not undergone a public-release license compliance review. FL binaries/content are not redistributed.\n",encoding="utf-8")
    p=argparse.ArgumentParser();p.add_argument("--native-only",action="store_true");p.add_argument("--package-only",action="store_true");args=p.parse_args()
    if args.package_only:
        run([sys.executable,"-m","PyInstaller","--noconfirm","--clean","--onefile","--console","--name","fl-agent","--add-data",str(ROOT/"src/fl_agent/resources/fl_agent_runtime.py")+";fl_agent/resources","--add-data",str(ROOT/"src/fl_agent/resources/fl_agent_contract.py")+";fl_agent/resources","--add-data",str(ROOT/"src/fl_agent/resources/fl_agent_note_codec.py")+";fl_agent/resources","--paths",ROOT/"src","--collect-data","fl_agent","--hidden-import","numpy","--hidden-import","soundfile",ROOT/"scripts/entry.py"])
        print("Built dist/fl-agent.exe from staged resources");return
    compiler=shutil.which("g++")
    if not compiler:raise SystemExit("g++ with Windows x64 support is required")
    artifacts=ROOT/"artifacts";artifacts.mkdir(exist_ok=True)
    run([compiler,"-std=c++17","-O2","-shared","-static","-o",artifacts/"fl-agent-control-v1.dll",ROOT/"native/bridge.cpp","-ladvapi32","-luser32","-lbcrypt"])
    run([compiler,"-std=c++17","-O2","-static","-municode","-o",artifacts/"fl-agent-injector.exe",ROOT/"native/injector.cpp"])
    resource=ROOT/"src/fl_agent/resources";resource.mkdir(exist_ok=True)
    for name in ("fl-agent-control-v1.dll","fl-agent-injector.exe"):shutil.copy2(artifacts/name,resource/name)
    runtime=(ROOT/"bridge/fl_agent_runtime.py").read_text(encoding="utf-8")
    import json
    specs=json.loads((resource/"operations.json").read_text(encoding="utf-8"))["operations"]
    runtime=runtime.replace('_REGISTRY_JSON = ""','_REGISTRY_JSON = '+repr(json.dumps(specs,ensure_ascii=False)))
    (resource/"fl_agent_runtime.py").write_text(runtime,encoding="utf-8")
    shutil.copy2(ROOT/"src/fl_agent/contract.py",resource/"fl_agent_contract.py")
    shutil.copy2(ROOT/"src/fl_agent/note_codec.py",resource/"fl_agent_note_codec.py")
    shutil.copytree(ROOT/"skill/fl-studio-compose",resource/"skill/fl-studio-compose",dirs_exist_ok=True)
    if not args.native_only:
        run([sys.executable,"-m","PyInstaller","--noconfirm","--clean","--onefile","--console","--name","fl-agent","--add-data",str(ROOT/"src/fl_agent/resources/fl_agent_runtime.py")+";fl_agent/resources","--add-data",str(ROOT/"src/fl_agent/resources/fl_agent_contract.py")+";fl_agent/resources","--add-data",str(ROOT/"src/fl_agent/resources/fl_agent_note_codec.py")+";fl_agent/resources","--paths",ROOT/"src","--collect-data","fl_agent","--hidden-import","numpy","--hidden-import","soundfile",ROOT/"scripts/entry.py"])
    print("Native resources staged" if args.native_only else "Built dist/fl-agent.exe")
if __name__=="__main__":main()
