"""Output devices: the last place a command leaves the process.

The rules this project cares about are enforced in :mod:`apexrl.control.safety`, not here.
A device is deliberately dumb: it takes a :class:`~apexrl.control.actions.ControlAction` and
puts it on a controller. What it does own is the part that can fail without warning, so
:attr:`DeviceWriter.ok` is part of the interface rather than an implementation detail, and
:func:`open_device` fails loudly and specifically when a driver is missing instead of
silently degrading to a no-op that looks like it is working.

Nothing here is imported at module scope from ``vgamepad``, ``netjoystick``, ``pynput`` or
``win32api``. Those are optional: the value conversion and the simulated device below are
the parts worth testing, and they must stay importable with none of them installed.
"""

from __future__ import annotations

import math
from typing import Any, Protocol, runtime_checkable

from apexrl.control.actions import ControlAction, NEUTRAL_ACTION
from apexrl.utils.logging_utils import get_logger

_log = get_logger(__name__)


def _safe_unit(value: object, low: float, high: float) -> float:
    """Clamp to ``[low, high]``, mapping anything unusable to zero.

    The non-finite check has to come first and be explicit. ``min(1.0, nan)`` is ``1.0`` in
    Python, because every comparison with NaN is false, so an ordinary clamp would turn a
    NaN steering into *full lock* rather than neutral. A diverged policy must not steer.

    The fallback is ``0.0`` and not ``low``: for a signed axis the low bound is full lock in
    one direction, so falling back to it would steer the car rather than release it.
    """
    try:
        number = float(value)  # type: ignore[arg-type]
    except (TypeError, ValueError):
        return 0.0
    if not math.isfinite(number):
        return 0.0
    return low if number < low else high if number > high else number


def to_axis(value: float, minimum: int = -32768, maximum: int = 32767) -> int:
    """Scale ``value`` in ``[-1, 1]`` onto a signed axis range.

    The negative end gets one extra count, which is how a signed 16-bit axis is actually
    laid out: ``-32768`` has no positive twin, so a symmetric ``value * 32767`` would clip it
    and a symmetric ``value * 32768`` would overflow. Quantising with ``round`` rather than
    ``int`` keeps the centre at exactly 0 instead of biasing the wheel to one side.
    """
    clamped = _safe_unit(value, -1.0, 1.0)
    span = maximum - minimum
    return int(round(minimum + (clamped + 1.0) * 0.5 * span))


def to_trigger(value: float, minimum: int = 0, maximum: int = 255) -> int:
    """Scale ``value`` in ``[0, 1]`` onto an unsigned trigger range.

    A NaN becomes zero, never full throttle.
    """
    clamped = _safe_unit(value, 0.0, 1.0)
    return int(round(minimum + clamped * (maximum - minimum)))


class DeviceUnavailable(RuntimeError):
    """A configured device or its driver is not usable on this machine."""


@runtime_checkable
class DeviceWriter(Protocol):
    """Where APEXRL writes, and nothing else.

    Attributes:
        ok: Whether the last write succeeded. Read by the safety gate every frame, so a
            device that has failed reports it here rather than swallowing the error.
    """

    ok: bool

    def write(self, action: ControlAction) -> None:
        """Write one command. Must raise on failure rather than return quietly."""
        ...

    def close(self) -> None:
        """Release the device."""
        ...


class SimulatedDevice:
    """An in-memory device that records what it was told.

    This is what the test suite and ``--device simulated`` use. It is also the honest way
    to check a whole session end to end: :attr:`history` holds every command that would
    have reached a real controller, so a test can assert that none of them was unsafe.
    """

    def __init__(self, name: str = "simulated") -> None:
        self.name = name
        self.ok = True
        self.history: list[ControlAction] = []
        self.closed = False
        #: Set by tests to make the next write raise, as a real driver would.
        self.fail_next_write: bool = False

    def write(self, action: ControlAction) -> None:
        if self.fail_next_write:
            self.fail_next_write = False
            self.ok = False
            raise DeviceUnavailable(f"{self.name} write failed")
        self.history.append(action)

    def close(self) -> None:
        self.closed = True

    @property
    def last(self) -> ControlAction:
        """The most recent command, neutral if nothing was written."""
        return self.history[-1] if self.history else NEUTRAL_ACTION


def open_device(config: Any) -> DeviceWriter:
    """Open the device named in ``controller.device``.

    Args:
        config: The loaded configuration.

    Returns:
        A writable device.

    Raises:
        DeviceUnavailable: If the driver is not installed or the device cannot be created,
            naming the package to install. Never falls back to a silent no-op: a control
            system that appears to be driving while writing nothing is the worst outcome
            available here.
    """
    name = str(config.get_path("controller.device", "simulated")).lower()

    if name == "simulated":
        return SimulatedDevice()
    if name == "vgamepad":
        return _open_vgamepad(config)
    if name == "netjoystick":
        return _open_netjoystick(config)
    if name == "keyboard":
        return _open_keyboard_device(config)
    raise DeviceUnavailable(
        f"controller.device is {name!r}; expected simulated, vgamepad, netjoystick or keyboard"
    )


def _open_vgamepad(config: Any) -> DeviceWriter:
    try:
        from vgamepad import vgamepad  # type: ignore[import-not-found]
    except ImportError as exc:
        raise DeviceUnavailable(
            "controller.device is 'vgamepad' but the vgamepad package is not installed. "
            "Install the vgamepad Windows driver, then: pip install vgamepad"
        ) from exc
    try:
        return vgamepad.VGamePad(
            name=str(config.get_path("controller.vgamepad.name", "APEXRL Virtual Pad")),
            count=int(config.get_path("controller.vgamepad.count", 1)),
        )
    except Exception as exc:  # pragma: no cover - depends on a Windows driver
        raise DeviceUnavailable(f"could not open vgamepad: {exc}") from exc


def _open_netjoystick(config: Any) -> DeviceWriter:  # pragma: no cover - needs a pad
    try:
        import netjoystick  # type: ignore[import-not-found]
    except ImportError as exc:
        raise DeviceUnavailable(
            "controller.device is 'netjoystick' but the netjoystick package is not "
            "installed. Install: pip install netjoystick"
        ) from exc
    raise DeviceUnavailable(
        "netjoystick needs a NETDEV pad bound to APEXRL's port; wire it up before use"
    )


def _open_keyboard_device(config: Any) -> DeviceWriter:  # pragma: no cover - needs input
    raise DeviceUnavailable(
        "controller.device is 'keyboard': APEXRL writes to a virtual gamepad, never to "
        "the keyboard the human drives with. Choose vgamepad or netjoystick."
    )
