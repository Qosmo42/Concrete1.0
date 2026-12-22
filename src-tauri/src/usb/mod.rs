pub mod device_probe;
pub mod license;
#[cfg(any(test, debug_assertions))]
pub mod simulated_probe;
pub mod windows_probe;

pub use device_probe::{DeviceType, RemovableDevice, RemovableDeviceProbe};
pub use license::{
    authorize_device, authorize_release_device, DeviceLicense, UsbAuthorizationError,
};
#[cfg(any(test, debug_assertions))]
pub use simulated_probe::SimulatedRemovableDeviceProbe;
pub use windows_probe::WindowsRemovableDeviceProbe;
