"""BLE client for PineTime watches running InfiniTime."""

from __future__ import annotations

from collections.abc import Callable
from datetime import datetime
from typing import Self

from bleak import BleakClient
from bleak.backends.device import BLEDevice
from bleak.exc import BleakError

from .constants import (
    CURRENT_TIME_UUID,
    HEART_RATE_MEASUREMENT_UUID,
    NEW_ALERT_UUID,
    STEP_COUNT_UUID,
    AlertCategory,
)
from .exceptions import InfiniTimeConnectionError, InfiniTimeNotConnectedError
from .protocol import (
    decode_heart_rate,
    decode_step_count,
    encode_current_time,
    encode_notification,
)


class InfiniTime:
    """Async BLE connection to an InfiniTime watch."""

    def __init__(
        self,
        device: str | BLEDevice,
        *,
        disconnected_callback: Callable[[], None] | None = None,
    ) -> None:
        """Initialize the client.

        ``device`` is a BLE address or a ``BLEDevice`` from Home Assistant's
        Bluetooth integration. ``disconnected_callback`` is called if the watch
        disconnects unexpectedly.
        """
        self._device = device
        self._disconnected_callback = disconnected_callback
        self._client: BleakClient | None = None
        self._heart_rate_callback: Callable[[int], None] | None = None
        self._heart_rate_notifying = False

    @property
    def address(self) -> str:
        """Return the Bluetooth address of the watch."""
        if isinstance(self._device, str):
            return self._device
        return self._device.address

    @property
    def is_connected(self) -> bool:
        """Return whether the watch is connected."""
        return self._client is not None and self._client.is_connected

    async def async_connect(self) -> None:
        """Connect to the watch."""
        if self.is_connected:
            return

        client = BleakClient(self._device, disconnected_callback=self._on_disconnect)
        self._client = client
        try:
            await client.connect()
        except BleakError as err:
            self._client = None
            raise InfiniTimeConnectionError(
                f"Could not connect to {self.address}: {err}"
            ) from err

    async def async_disconnect(self) -> None:
        """Disconnect from the watch."""
        client = self._client
        self._client = None
        self._heart_rate_callback = None
        self._heart_rate_notifying = False
        if client is None:
            return

        try:
            await client.disconnect()
        except BleakError as err:
            raise InfiniTimeConnectionError(
                f"Could not disconnect from {self.address}: {err}"
            ) from err

    async def __aenter__(self) -> Self:
        """Connect and return the client."""
        await self.async_connect()
        return self

    async def __aexit__(self, *args: object) -> None:
        """Disconnect from the watch."""
        await self.async_disconnect()

    async def async_set_time(self, when: datetime | None = None) -> None:
        """Set the watch's time.

        A timezone-aware datetime is converted to local time. A naive datetime
        is sent as-is. Defaults to the current local time.
        """
        client = self._require_connected()
        if when is None:
            when = datetime.now().astimezone()
        elif when.tzinfo is not None:
            when = when.astimezone()

        try:
            await client.write_gatt_char(
                CURRENT_TIME_UUID, encode_current_time(when), response=True
            )
        except BleakError as err:
            raise InfiniTimeConnectionError(f"Could not set time: {err}") from err

    async def async_send_notification(
        self,
        title: str,
        message: str = "",
        category: AlertCategory = AlertCategory.SIMPLE_ALERT,
    ) -> None:
        """Send a notification to the watch."""
        client = self._require_connected()
        payload = encode_notification(title, message, category)

        try:
            await client.write_gatt_char(NEW_ALERT_UUID, payload, response=True)
        except BleakError as err:
            raise InfiniTimeConnectionError(
                f"Could not send notification: {err}"
            ) from err

    async def async_read_heart_rate(self) -> int:
        """Read the watch's last heart rate value in beats per minute."""
        client = self._require_connected()
        try:
            data = await client.read_gatt_char(HEART_RATE_MEASUREMENT_UUID)
        except BleakError as err:
            raise InfiniTimeConnectionError(
                f"Could not read heart rate: {err}"
            ) from err
        return decode_heart_rate(bytes(data))

    async def async_read_steps(self) -> int:
        """Read the watch's current step count."""
        client = self._require_connected()
        try:
            data = await client.read_gatt_char(STEP_COUNT_UUID)
        except BleakError as err:
            raise InfiniTimeConnectionError(f"Could not read steps: {err}") from err
        return decode_step_count(bytes(data))

    async def async_start_heart_rate(self, callback: Callable[[int], None]) -> None:
        """Start receiving heart rate notifications.

        ``callback`` is called with each new value in beats per minute.
        """
        client = self._require_connected()
        self._heart_rate_callback = callback
        if self._heart_rate_notifying:
            return

        try:
            await client.start_notify(
                HEART_RATE_MEASUREMENT_UUID, self._on_heart_rate
            )
        except BleakError as err:
            self._heart_rate_callback = None
            raise InfiniTimeConnectionError(
                f"Could not start heart rate notifications: {err}"
            ) from err
        self._heart_rate_notifying = True

    async def async_stop_heart_rate(self) -> None:
        """Stop receiving heart rate notifications."""
        self._heart_rate_callback = None
        client = self._client
        if client is None or not client.is_connected or not self._heart_rate_notifying:
            self._heart_rate_notifying = False
            return

        self._heart_rate_notifying = False
        try:
            await client.stop_notify(HEART_RATE_MEASUREMENT_UUID)
        except BleakError as err:
            raise InfiniTimeConnectionError(
                f"Could not stop heart rate notifications: {err}"
            ) from err

    def _on_heart_rate(self, _sender: object, data: bytearray) -> None:
        """Handle a heart rate notification."""
        if self._heart_rate_callback is not None:
            self._heart_rate_callback(decode_heart_rate(bytes(data)))

    def _on_disconnect(self, client: BleakClient) -> None:
        """Reset state and notify the caller when the connection drops."""
        if self._client is not client:
            return
        self._client = None
        self._heart_rate_callback = None
        self._heart_rate_notifying = False
        if self._disconnected_callback is not None:
            self._disconnected_callback()

    def _require_connected(self) -> BleakClient:
        """Return the connected client or raise."""
        if self._client is None or not self._client.is_connected:
            raise InfiniTimeNotConnectedError("Not connected to InfiniTime")
        return self._client
