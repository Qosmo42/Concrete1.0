import os
import subprocess
from pathlib import Path

def find_mpcmdrun():
    candidates = []
    program_data = Path(os.environ.get("ProgramData", r"C:\ProgramData"))
    platform_root = program_data / "Microsoft" / "Windows Defender" / "Platform"
    if platform_root.exists():
        candidates.extend(platform_root.glob("*/MpCmdRun.exe"))
    candidates.append(program_data / "Microsoft" / "Windows Defender" / "MpCmdRun.exe")
    for candidate in sorted(candidates, reverse=True):
        if candidate.is_file():
            return candidate
    return None

def scan_with_defender(file_path, timeout=900):
    exe = find_mpcmdrun()
    if not exe:
        return {
            "status": "UNAVAILABLE",
            "details": "MpCmdRun.exe was not found. Check Microsoft Defender availability in Windows Security."
        }

    command = [str(exe), "-Scan", "-ScanType", "3", "-File", str(Path(file_path).resolve())]
    try:
        result = subprocess.run(
            command, capture_output=True, text=True, timeout=timeout,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0)
        )
        output = "\n".join(part for part in (result.stdout, result.stderr) if part).strip()
        lowered = output.lower()

        # Be conservative: only label a threat when Defender's output explicitly indicates one.
        threat_markers = ("threat detected", "threats detected", "found malware", "found virus")
        if any(marker in lowered for marker in threat_markers):
            status = "THREAT_REPORTED"
        elif result.returncode == 0:
            status = "NO_THREAT_REPORTED"
        else:
            status = "SCAN_ERROR"

        return {
            "status": status,
            "details": (output[-5000:] if output else f"Defender exited with code {result.returncode}.")
        }
    except subprocess.TimeoutExpired:
        return {"status": "SCAN_TIMEOUT", "details": f"Defender scan exceeded {timeout} seconds."}
    except Exception as exc:
        return {"status": "SCAN_ERROR", "details": str(exc)}
