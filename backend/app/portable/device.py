from __future__ import annotations

import json
import re
import subprocess
from dataclasses import dataclass
from pathlib import Path
from typing import Literal, Protocol

from app.portable.errors import PortableAuthorizationError

DeviceType = Literal["removable", "fixed"]


@dataclass(frozen=True, slots=True)
class RemovableDevice:
    device_type: DeviceType
    mount_root: Path
    disk_serial: str | None
    vid: str | None
    pid: str | None
    device_instance_id: str | None
    writable: bool
    present: bool
    executable_path: Path


class RemovableDeviceProbe(Protocol):
    def enumerate_devices(self, *, executable_path: Path) -> list[RemovableDevice]: ...


_VID = re.compile(r"(?i)(?:VID|VEN)_([0-9A-F]{4})")
_PID = re.compile(r"(?i)(?:PID|DEV)_([0-9A-F]{4})")


def stable_device_instance(value: str | None) -> str:
    if not value:
        return ""
    normalized = "".join(value.strip().upper().split())
    return normalized.split("&0&", maxsplit=1)[0]


def parse_vid_pid(value: str | None) -> tuple[str | None, str | None]:
    if not value:
        return None, None
    vid_match = _VID.search(value)
    pid_match = _PID.search(value)
    return (
        vid_match.group(1).upper() if vid_match else None,
        pid_match.group(1).upper() if pid_match else None,
    )


class WindowsRemovableDeviceProbe:
    """Centralized Windows device enumeration used by production licensing code."""

    _SCRIPT = r"""
$systemDrive = $env:SystemDrive
$rows = @()
Get-CimInstance Win32_DiskDrive | Where-Object {
  $_.InterfaceType -eq 'USB' -or $_.MediaType -match 'Removable'
} | ForEach-Object {
  $disk = $_
  $pnpDeviceId = [string]$disk.PNPDeviceID
  $currentDeviceId = $pnpDeviceId
  for ($level = 0; $level -lt 4 -and $currentDeviceId; $level++) {
    if ($currentDeviceId -match '(?i)VID_[0-9A-F]{4}' -and
        $currentDeviceId -match '(?i)PID_[0-9A-F]{4}') {
      $pnpDeviceId = $currentDeviceId
      break
    }
    try {
      $currentDeviceId = [string](Get-PnpDeviceProperty `
        -InstanceId $currentDeviceId `
        -KeyName 'DEVPKEY_Device_Parent' `
        -ErrorAction Stop).Data
    } catch {
      $currentDeviceId = $null
    }
  }
  Get-CimAssociatedInstance -InputObject $disk |
    Where-Object {$_.CimClass.CimClassName -eq 'Win32_DiskPartition'} |
    ForEach-Object {
    Get-CimAssociatedInstance -InputObject $_ |
      Where-Object {$_.CimClass.CimClassName -eq 'Win32_LogicalDisk'} |
      ForEach-Object {
      if ($_.DeviceID -and $_.DeviceID -ne $systemDrive) {
        $rows += [pscustomobject]@{
          mount_root = ($_.DeviceID + '\')
          disk_serial = $disk.SerialNumber
          pnp_device_id = $pnpDeviceId
          writable = (-not $_.Access -or $_.Access -ne 1)
        }
      }
    }
  }
}
ConvertTo-Json -Compress -InputObject @($rows)
"""

    def enumerate_devices(self, *, executable_path: Path) -> list[RemovableDevice]:
        try:
            completed = subprocess.run(
                [
                    "powershell.exe",
                    "-NoProfile",
                    "-NonInteractive",
                    "-Command",
                    self._SCRIPT,
                ],
                check=True,
                capture_output=True,
                text=True,
                timeout=15,
            )
            payload = json.loads(completed.stdout or "[]")
        except (OSError, subprocess.SubprocessError, json.JSONDecodeError) as exc:
            raise PortableAuthorizationError("USB_NOT_FOUND") from exc
        if not isinstance(payload, list):
            payload = [payload]
        devices: list[RemovableDevice] = []
        for row in payload:
            if not isinstance(row, dict) or not row.get("mount_root"):
                continue
            instance = str(row.get("pnp_device_id") or "")
            vid, pid = parse_vid_pid(instance)
            mount_root = Path(str(row["mount_root"]))
            devices.append(
                RemovableDevice(
                    device_type="removable",
                    mount_root=mount_root,
                    disk_serial=(str(row.get("disk_serial") or "").strip() or None),
                    vid=vid,
                    pid=pid,
                    device_instance_id=stable_device_instance(instance) or None,
                    writable=bool(row.get("writable", True)),
                    present=mount_root.exists(),
                    executable_path=executable_path,
                )
            )
        return devices


class SimulatedRemovableDeviceProbe:
    """Explicitly injected test double; production settings never construct it."""

    def __init__(self, devices: list[RemovableDevice]) -> None:
        self.devices = devices

    def enumerate_devices(self, *, executable_path: Path) -> list[RemovableDevice]:
        return [
            RemovableDevice(
                device_type=item.device_type,
                mount_root=item.mount_root,
                disk_serial=item.disk_serial,
                vid=item.vid,
                pid=item.pid,
                device_instance_id=item.device_instance_id,
                writable=item.writable,
                present=item.present,
                executable_path=executable_path,
            )
            for item in self.devices
        ]
