use std::path::{Path, PathBuf};

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum DeviceType {
    Removable,
    Fixed,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RemovableDevice {
    pub device_type: DeviceType,
    pub mount_root: PathBuf,
    pub disk_serial: Option<String>,
    pub vid: Option<String>,
    pub pid: Option<String>,
    pub device_instance_id: Option<String>,
    pub writable: bool,
    pub present: bool,
    pub executable_path: PathBuf,
}

pub trait RemovableDeviceProbe: Send + Sync {
    fn enumerate_devices(&self, executable_path: &Path) -> Result<Vec<RemovableDevice>, String>;
}
