use std::path::Path;

use super::device_probe::{RemovableDevice, RemovableDeviceProbe};

#[derive(Debug, Clone)]
pub struct SimulatedRemovableDeviceProbe {
    devices: Vec<RemovableDevice>,
}

impl SimulatedRemovableDeviceProbe {
    pub fn new(devices: Vec<RemovableDevice>) -> Self {
        Self { devices }
    }
}

impl RemovableDeviceProbe for SimulatedRemovableDeviceProbe {
    fn enumerate_devices(&self, executable_path: &Path) -> Result<Vec<RemovableDevice>, String> {
        Ok(self
            .devices
            .iter()
            .cloned()
            .map(|mut device| {
                device.executable_path = executable_path.to_path_buf();
                device
            })
            .collect())
    }
}
