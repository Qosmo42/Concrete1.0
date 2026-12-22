use std::{path::Path, process::Command};

use serde::Deserialize;

use super::device_probe::{DeviceType, RemovableDevice, RemovableDeviceProbe};

#[derive(Default)]
pub struct WindowsRemovableDeviceProbe;

#[derive(Deserialize)]
struct ProbeRow {
    mount_root: String,
    disk_serial: Option<String>,
    pnp_device_id: Option<String>,
    writable: bool,
}

const SCRIPT: &str = r#"
$systemDrive=$env:SystemDrive
$rows=@()
Get-CimInstance Win32_DiskDrive | Where-Object {
  $_.InterfaceType -eq 'USB' -or $_.MediaType -match 'Removable'
} | ForEach-Object {
  $disk=$_
  $pnpDeviceId=[string]$disk.PNPDeviceID
  $currentDeviceId=$pnpDeviceId
  for ($level=0; $level -lt 4 -and $currentDeviceId; $level++) {
    if ($currentDeviceId -match '(?i)VID_[0-9A-F]{4}' -and
        $currentDeviceId -match '(?i)PID_[0-9A-F]{4}') {
      $pnpDeviceId=$currentDeviceId
      break
    }
    try {
      $currentDeviceId=[string](Get-PnpDeviceProperty `
        -InstanceId $currentDeviceId `
        -KeyName 'DEVPKEY_Device_Parent' `
        -ErrorAction Stop).Data
    } catch {
      $currentDeviceId=$null
    }
  }
  Get-CimAssociatedInstance -InputObject $disk | Where-Object {
    $_.CimClass.CimClassName -eq 'Win32_DiskPartition'
  } | ForEach-Object {
    Get-CimAssociatedInstance -InputObject $_ | Where-Object {
      $_.CimClass.CimClassName -eq 'Win32_LogicalDisk'
    } | ForEach-Object {
      if ($_.DeviceID -and $_.DeviceID -ne $systemDrive) {
        $rows += [pscustomobject]@{
          mount_root=($_.DeviceID + '\')
          disk_serial=$disk.SerialNumber
          pnp_device_id=$pnpDeviceId
          writable=(-not $_.Access -or $_.Access -ne 1)
        }
      }
    }
  }
}

ConvertTo-Json -Compress -InputObject @($rows)
"#;

fn component(instance: &str, prefix: &str) -> Option<String> {
    instance
        .split(|character: char| !character.is_ascii_alphanumeric() && character != '_')
        .find_map(|part| {
            let uppercase = part.to_ascii_uppercase();
            uppercase.strip_prefix(prefix).and_then(|value| {
                (value.len() == 4 && value.chars().all(|item| item.is_ascii_hexdigit()))
                    .then(|| value.to_string())
            })
        })
}

impl RemovableDeviceProbe for WindowsRemovableDeviceProbe {
    fn enumerate_devices(&self, executable_path: &Path) -> Result<Vec<RemovableDevice>, String> {
        if !cfg!(windows) {
            return Err("USB_NOT_FOUND".to_string());
        }
        let output = Command::new("powershell.exe")
            .args(["-NoProfile", "-NonInteractive", "-Command", SCRIPT])
            .output()
            .map_err(|_| "USB_NOT_FOUND".to_string())?;
        if !output.status.success() {
            return Err("USB_NOT_FOUND".to_string());
        }
        let rows: Vec<ProbeRow> =
            serde_json::from_slice(&output.stdout).map_err(|_| "USB_NOT_FOUND".to_string())?;
        Ok(rows
            .into_iter()
            .map(|row| {
                let instance = row.pnp_device_id.unwrap_or_default();
                RemovableDevice {
                    device_type: DeviceType::Removable,
                    mount_root: row.mount_root.into(),
                    disk_serial: row.disk_serial.filter(|value| !value.trim().is_empty()),
                    vid: component(&instance, "VID_").or_else(|| component(&instance, "VEN_")),
                    pid: component(&instance, "PID_").or_else(|| component(&instance, "DEV_")),
                    device_instance_id: (!instance.is_empty()).then_some(instance),
                    writable: row.writable,
                    present: true,
                    executable_path: executable_path.to_path_buf(),
                }
            })
            .collect())
    }
}

#[cfg(test)]
mod tests {
    use super::component;

    #[test]
    fn parses_vid_and_pid_from_parent_usb_instance() {
        let instance = r"USB\VID_1234&PID_ABCD\SERIAL";
        assert_eq!(component(instance, "VID_").as_deref(), Some("1234"));
        assert_eq!(component(instance, "PID_").as_deref(), Some("ABCD"));
    }

    #[test]
    fn disk_child_without_hex_usb_ids_is_not_misidentified() {
        let instance = r"USBSTOR\DISK&VEN_VENDOR&PROD_DEVICE\SERIAL";
        assert_eq!(component(instance, "VEN_"), None);
        assert_eq!(component(instance, "DEV_"), None);
    }
}
