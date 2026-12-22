from __future__ import annotations

from app.portable.device import parse_vid_pid, stable_device_instance


def test_parent_usb_instance_exposes_vid_and_pid() -> None:
    instance = r"USB\VID_1234&PID_ABCD\SERIAL"

    assert parse_vid_pid(instance) == ("1234", "ABCD")
    assert stable_device_instance(instance) == instance


def test_disk_child_without_hex_usb_ids_is_not_misidentified() -> None:
    instance = r"USBSTOR\DISK&VEN_VENDOR&PROD_DEVICE\SERIAL"

    assert parse_vid_pid(instance) == (None, None)
