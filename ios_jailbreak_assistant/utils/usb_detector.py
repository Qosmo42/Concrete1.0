"""Safe, read-only USB device detection for Apple mobile devices using pyusb & libusb-package."""

from __future__ import annotations

from typing import Any

import libusb_package
import usb.core
import usb.util

# Official Apple Inc. USB Vendor ID.
APPLE_VENDOR_ID = 0x05AC

# Well-known Apple mobile USB Product IDs (read-only identification only).
APPLE_PRODUCT_IDS: dict[int, dict[str, str]] = {
    0x12A8: {
        "mode": "Normal Mode (iOS Mobile Device)",
        "device_hint": "Apple iPhone (Standard USB / iTunes / Trust Mode)",
    },
    0x1281: {
        "mode": "Recovery Mode",
        "device_hint": "Apple iOS Device in Recovery Mode (Cable-to-Computer screen)",
    },
    0x1227: {
        "mode": "DFU Mode (Device Firmware Update)",
        "device_hint": "Apple iOS Device in DFU Mode (Bootrom USB mode, black screen)",
    },
    0x1222: {
        "mode": "Diagnostic / WTF Mode",
        "device_hint": "Apple iOS Device in Diagnostic / WTF Mode",
    },
    0x12AB: {
        "mode": "Normal Mode (iPad / Legacy Mobile Device)",
        "device_hint": "Apple iPad / Mobile Device",
    },
    0x1290: {
        "mode": "Normal Mode (Legacy iPhone)",
        "device_hint": "Legacy Apple iPhone",
    },
    0x1292: {
        "mode": "Normal Mode (Legacy iPhone 3G)",
        "device_hint": "Legacy Apple iPhone",
    },
    0x1294: {
        "mode": "Normal Mode (Legacy iPhone 3GS)",
        "device_hint": "Legacy Apple iPhone",
    },
    0x1297: {
        "mode": "Normal Mode (Legacy iPhone 4)",
        "device_hint": "Legacy Apple iPhone",
    },
    0x12A0: {
        "mode": "Normal Mode (Legacy iPhone 4s)",
        "device_hint": "Legacy Apple iPhone",
    },
}


def _safe_get_usb_string(device: usb.core.Device, index: int | None) -> str | None:
    """Attempt to read a USB string descriptor without altering device state."""
    if not index:
        return None
    try:
        value = usb.util.get_string(device, index)
        return value.strip() if isinstance(value, str) and value.strip() else None
    except (usb.core.USBError, NotImplementedError, ValueError, OSError):
        # On Windows, devices bound to Apple Mobile Device USB Driver often reject
        # raw libusb string-descriptor queries unless WinUSB is used; fail gracefully.
        return None


def detect_apple_usb_devices() -> dict[str, Any]:
    """Scan local USB buses read-only for connected Apple devices.

    This function inspects USB descriptors strictly in read-only mode. It does NOT
    bypass passcodes, Activation Lock, trust prompts, or Apple security protections,
    and does NOT transmit exploits or commands to connected devices.

    Returns:
        Structured dictionary describing scan status, backend availability,
        detected Apple USB devices, and helpful diagnostic notes.
    """
    notes: list[str] = [
        "USB detection is strictly read-only and never bypasses passcodes, Activation Lock, or Trust prompts.",
        "Standard Apple USB descriptors identify Apple Inc. (0x05AC) and device mode (Normal, Recovery, or DFU). "
        "Exact model generation (e.g., iPhone 5s vs. 6s) and iOS version must be confirmed in Settings > General > About "
        "or via trusted Apple Devices / iTunes pairing.",
    ]

    try:
        backend = libusb_package.get_libusb1_backend()
    except Exception as exc:  # noqa: BLE001
        backend = None
        notes.append(f"libusb-package backend initialization notice: {exc}")

    if backend is None:
        return {
            "backend_available": False,
            "backend_name": "Unavailable",
            "connection_status": "Backend Unavailable",
            "apple_devices_count": 0,
            "total_usb_devices_scanned": 0,
            "devices": [],
            "notes": notes,
            "error": (
                "Could not initialize the libusb backend. Ensure 'libusb-package' and 'pyusb' "
                "are installed cleanly."
            ),
        }

    backend_name = getattr(backend, "__class__", type(backend)).__name__

    try:
        all_devices = list(usb.core.find(find_all=True, backend=backend) or [])
    except usb.core.NoBackendError as exc:
        return {
            "backend_available": False,
            "backend_name": backend_name,
            "connection_status": "Backend Unavailable",
            "apple_devices_count": 0,
            "total_usb_devices_scanned": 0,
            "devices": [],
            "notes": notes,
            "error": f"No active libusb backend available: {exc}",
        }
    except (usb.core.USBError, OSError) as exc:
        return {
            "backend_available": True,
            "backend_name": backend_name,
            "connection_status": "Scan Error",
            "apple_devices_count": 0,
            "total_usb_devices_scanned": 0,
            "devices": [],
            "notes": notes,
            "error": f"USB enumeration encountered an OS/driver error: {exc}",
        }

    apple_devices: list[dict[str, Any]] = []
    for dev in all_devices:
        if getattr(dev, "idVendor", None) != APPLE_VENDOR_ID:
            continue

        pid = int(getattr(dev, "idProduct", 0))
        pid_hex = f"0x{pid:04X}"
        vid_hex = f"0x{APPLE_VENDOR_ID:04X}"
        pid_info = APPLE_PRODUCT_IDS.get(
            pid,
            {
                "mode": "Apple USB Device (Unmapped PID)",
                "device_hint": f"Apple USB Device ({pid_hex})",
            },
        )

        manufacturer = _safe_get_usb_string(dev, getattr(dev, "iManufacturer", None))
        product_name = _safe_get_usb_string(dev, getattr(dev, "iProduct", None))

        bus = getattr(dev, "bus", None)
        address = getattr(dev, "address", None)
        bus_address = f"Bus {bus} / Address {address}" if bus is not None and address is not None else "Unknown"

        descriptor_note = (
            "USB string descriptor read successfully."
            if product_name
            else "Device detected at USB bus level; Windows Apple Mobile Device driver restricts raw string descriptor queries (normal behavior)."
        )

        detected_model = product_name if product_name else pid_info["device_hint"]
        if product_name and product_name.lower() == "iphone":
            detected_model = "Apple iPhone (Exact model generation requires on-device Settings check)"

        apple_devices.append(
            {
                "vendor_id": vid_hex,
                "product_id": pid_hex,
                "manufacturer": manufacturer or "Apple Inc. (by VID 0x05AC)",
                "product_name": product_name or pid_info["device_hint"],
                "detected_model": detected_model,
                "connection_mode": pid_info["mode"],
                "bus_address": bus_address,
                "descriptor_note": descriptor_note,
            }
        )

    connection_status = "Connected" if apple_devices else "Not Connected"

    return {
        "backend_available": True,
        "backend_name": backend_name,
        "connection_status": connection_status,
        "apple_devices_count": len(apple_devices),
        "total_usb_devices_scanned": len(all_devices),
        "devices": apple_devices,
        "notes": notes,
        "error": None,
    }
