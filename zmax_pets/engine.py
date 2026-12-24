"""Process manager for running Shimeji Java engine instances cleanly."""
from __future__ import annotations

import os
import shutil
import subprocess
from pathlib import Path


def find_java_executable(app_root: Path) -> str | None:
    candidates = [
        app_root / "jre" / "bin" / "javaw.exe",
        app_root / "jre" / "bin" / "java.exe",
        app_root / "java" / "bin" / "javaw.exe",
        app_root / "java" / "bin" / "java.exe",
    ]
    for c in candidates:
        if c.exists():
            return str(c)

    java_home = os.environ.get("JAVA_HOME", "")
    if java_home:
        for name in ("javaw.exe", "java.exe"):
            p = Path(java_home) / "bin" / name
            if p.exists():
                return str(p)

    oracle_candidates = [
        Path(r"C:\Program Files\Common Files\Oracle\Java\javapath\javaw.exe"),
        Path(r"C:\Program Files\Common Files\Oracle\Java\javapath\java.exe"),
    ]
    for c in oracle_candidates:
        if c.exists():
            return str(c)

    for name in ("javaw", "java"):
        found = shutil.which(name)
        if found:
            return found
    return None


def get_java_major_version(java_exe: str) -> int:
    check_exe = java_exe.replace("javaw.exe", "java.exe")
    if not os.path.exists(check_exe):
        check_exe = java_exe
    try:
        out = subprocess.check_output(
            [check_exe, "-version"],
            stderr=subprocess.STDOUT,
            text=True,
            timeout=5,
            creationflags=subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0,
        )
        for token in out.split():
            token = token.strip('"')
            if token and token[0].isdigit() and "." in token:
                major = token.split(".")[0]
                if major == "1":
                    return int(token.split(".")[1])
                return int(major)
    except Exception:
        pass
    return 17


class ShimejiEngine:
    """Manages one lightweight Java Shimeji process per active character."""

    def __init__(self, app_root: Path):
        self.app_root = app_root
        zmax_jar = app_root / "ZMAX.jar"
        self.jar_path = zmax_jar if zmax_jar.exists() else (app_root / "Shimeji.jar")
        self.java_exe = find_java_executable(app_root)
        self.java_major = get_java_major_version(self.java_exe) if self.java_exe else 0
        self.processes: dict[str, subprocess.Popen] = {}

    def refresh_java(self) -> str | None:
        self.java_exe = find_java_executable(self.app_root)
        self.java_major = get_java_major_version(self.java_exe) if self.java_exe else 0
        return self.java_exe

    def cleanup_dead(self) -> None:
        dead = [name for name, proc in self.processes.items() if proc.poll() is not None]
        for name in dead:
            self.processes.pop(name, None)

    def running_characters(self) -> list[str]:
        self.cleanup_dead()
        return list(self.processes.keys())

    def is_running(self, char_id: str) -> bool:
        self.cleanup_dead()
        proc = self.processes.get(char_id)
        return proc is not None and proc.poll() is None

    def sync_primary_to_img(self, char_id: str) -> None:
        """Preserve original Shimeji img/ directory compatibility."""
        src = self.app_root / "characters" / char_id
        dst = self.app_root / "img"
        if not src.is_dir():
            return
        dst.mkdir(parents=True, exist_ok=True)
        for i in range(1, 47):
            sf = src / f"shime{i}.png"
            df = dst / f"shime{i}.png"
            if sf.exists():
                try:
                    shutil.copyfile(sf, df)
                except Exception:
                    pass

    def start_character(
        self,
        char_id: str,
        count: int = 1,
        scale: float = 1.0,
        speed: float = 1.0,
    ) -> tuple[bool, str]:
        self.cleanup_dead()
        if not self.java_exe:
            self.refresh_java()
        if not self.java_exe:
            return False, "JAVA_MISSING"
        if not self.jar_path.exists():
            zmax_jar = self.app_root / "ZMAX.jar"
            if zmax_jar.exists():
                self.jar_path = zmax_jar
            else:
                return False, f"Missing {self.jar_path}"
        char_dir = self.app_root / "characters" / char_id
        if not char_dir.is_dir():
            return False, f"Character folder not found: {char_id}"

        if self.is_running(char_id):
            return True, "already_running"

        cmd = [self.java_exe]
        if self.java_major >= 9:
            cmd.extend([
                "--add-opens", "java.desktop/sun.awt=ALL-UNNAMED",
                "--add-opens", "java.desktop/sun.awt.windows=ALL-UNNAMED",
                "--add-opens", "java.desktop/sun.java2d=ALL-UNNAMED",
                "--add-opens", "java.desktop/java.awt=ALL-UNNAMED",
                "--add-opens", "java.desktop/java.awt.peer=ALL-UNNAMED",
                "--add-opens", "java.base/java.lang=ALL-UNNAMED",
                "--add-opens", "java.base/java.lang.reflect=ALL-UNNAMED",
            ])

        cmd.extend([
            "-Xmx512m",
            f"-Dzmax.imgDir={str(char_dir)}",
            f"-Dzmax.scale={scale:.2f}",
            f"-Dzmax.speed={speed:.2f}",
            f"-Dzmax.count={max(1, min(10, int(count)))}",
            "-Dzmax.noTray=true",
            "-classpath", str(self.jar_path),
            "-Djava.util.logging.config.file=./conf/logging.properties",
            "com.group_finity.mascot.Main",
        ])

        creationflags = 0
        if os.name == "nt":
            creationflags = subprocess.CREATE_NO_WINDOW

        try:
            proc = subprocess.Popen(
                cmd,
                cwd=str(self.app_root),
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                creationflags=creationflags,
            )
            self.processes[char_id] = proc
            return True, "started"
        except Exception as exc:
            return False, str(exc)

    def stop_character(self, char_id: str) -> None:
        proc = self.processes.pop(char_id, None)
        if proc is None:
            return
        try:
            if proc.poll() is None:
                proc.terminate()
                try:
                    proc.wait(timeout=2)
                except subprocess.TimeoutExpired:
                    proc.kill()
        except Exception:
            pass

    def stop_all(self) -> None:
        for char_id in list(self.processes.keys()):
            self.stop_character(char_id)
