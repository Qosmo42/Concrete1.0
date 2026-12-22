"""Keyboard input: the human's own override, and manual driving.

Two jobs, deliberately kept apart.

The **safety** job is reading the kill key. It has to work while the APEXRL window is not
focused, and it has to be edge-triggered, because a gate that is closed on every frame the
key happens to be held would also re-close on the frame the key is released, making the
toggle key unusable.

The **driving** job is turning held keys into a :class:`ControlAction` for the human, so
that a human and the AI can share the same loop and the same code path. That mapping is
pure arithmetic on key state and is fully testable without an OS input library; only the
key polling itself needs one.
"""

from __future__ import annotations

from typing import Protocol, runtime_checkable

from apexrl.control.actions import ControlAction
from apexrl.utils.logging_utils import get_logger

_log = get_logger(__name__)


@runtime_checkable
class KeyboardSource(Protocol):
    """The minimum a key reader has to provide.

    Implemented over ``pynput``/``pywin32`` in production and over a plain set in tests, so
    the safety logic above it can be tested exhaustively without an input device.
    """

    def is_pressed(self, key: str) -> bool:
        """Whether the key is held right now."""
        ...

    def just_pressed(self, key: str) -> bool:
        """Whether the key went down since the last call. Clears when polled."""
        ...


class ManualController:
    """Held keys to a control action, with ramps so a key is not full lock instantly.

    The ramps are the point. A digital key is 0 or 1, and writing that straight to a wheel
    is a step input the car cannot follow; ``keyboard_ramp_per_s`` and
    ``keyboard_return_rate_per_s`` turn it into something with a rate the car can track,
    which also means manual driving goes through the same filter as the AI's.

    Args:
        steer_left_keys: Keys that steer left.
        steer_right_keys: Keys that steer right.
        throttle_keys: Keys that apply throttle.
        brake_keys: Keys that apply brake.
        ramp_per_s: How fast a key moves its axis towards full.
        return_rate_per_s: How fast steering returns to centre when released.
    """

    def __init__(
        self,
        steer_left_keys: tuple[str, ...] = ("a", "left"),
        steer_right_keys: tuple[str, ...] = ("d", "right"),
        throttle_keys: tuple[str, ...] = ("w", "up"),
        brake_keys: tuple[str, ...] = ("s", "down"),
        ramp_per_s: float = 6.0,
        return_rate_per_s: float = 9.0,
    ) -> None:
        self.steer_left_keys = tuple(k.lower() for k in steer_left_keys)
        self.steer_right_keys = tuple(k.lower() for k in steer_right_keys)
        self.throttle_keys = tuple(k.lower() for k in throttle_keys)
        self.brake_keys = tuple(k.lower() for k in brake_keys)
        if ramp_per_s <= 0.0 or return_rate_per_s <= 0.0:
            raise ValueError("keyboard ramp rates must be > 0")
        self.ramp_per_s = float(ramp_per_s)
        self.return_rate_per_s = float(return_rate_per_s)
        self._steering = 0.0
        self._throttle = 0.0
        self._brake = 0.0

    def reset(self) -> None:
        """Return every axis to neutral."""
        self._steering = 0.0
        self._throttle = 0.0
        self._brake = 0.0

    def update(self, keys: KeyboardSource, dt_s: float) -> ControlAction:
        """Advance the axes by one step and return the resulting command.

        Opposing keys cancel rather than fight, so holding both does not oscillate.
        """
        dt = max(0.0, float(dt_s)) if _is_number(dt_s) else 0.0
        left = _any_pressed(keys, self.steer_left_keys)
        right = _any_pressed(keys, self.steer_right_keys)
        if left and right:
            self._steering = 0.0
        elif left:
            self._steering = _approach(self._steering, -1.0, self.ramp_per_s * dt)
        elif right:
            self._steering = _approach(self._steering, 1.0, self.ramp_per_s * dt)
        else:
            # Returning to centre is a separate, faster rate: a released key should feel
            # like the wheel centring itself, not like the car still turning.
            self._steering = _approach(self._steering, 0.0, self.return_rate_per_s * dt)

        self._throttle = _approach(
            self._throttle, 1.0 if _any_pressed(keys, self.throttle_keys) else 0.0,
            self.ramp_per_s * dt,
        )
        self._brake = _approach(
            self._brake, 1.0 if _any_pressed(keys, self.brake_keys) else 0.0,
            self.ramp_per_s * dt,
        )
        return ControlAction(steering=self._steering, throttle=self._throttle, brake=self._brake)


def _is_number(value: object) -> bool:
    try:
        float(value)  # type: ignore[arg-type]
    except (TypeError, ValueError):
        return False
    return True


def _any_pressed(keys: KeyboardSource, names: tuple[str, ...]) -> bool:
    return any(keys.is_pressed(name) for name in names)


def _approach(current: float, target: float, maximum_step: float) -> float:
    """Move towards ``target`` by at most ``maximum_step``, never past it."""
    if maximum_step <= 0.0:
        return target
    if current < target:
        return min(target, current + maximum_step)
    if current > target:
        return max(target, current - maximum_step)
    return current


class PollingKeyboard:
    """Global key polling over ``pynput``, loaded lazily so tests need no input library.

    ``pynput`` is a dependency the project does not require, so it is imported inside
    :meth:`__init__` and its absence is reported as a clear install message instead of an
    ``ImportError`` from three frames deep in a control loop.
    """

    def __init__(self) -> None:
        try:
            from pynput import keyboard  # type: ignore[import-not-found]
        except ImportError as exc:
            raise RuntimeError(
                "global key polling needs pynput. Install it with: pip install pynput"
            ) from exc
        self._keyboard = keyboard
        self._down: set[str] = set()
        self._new: set[str] = set()
        self._listener = keyboard.Listener(
            on_press=self._on_press, on_release=self._on_release
        )
        self._listener.start()

    def _on_press(self, key: object) -> None:
        name = _key_name(key)
        if name is not None and name not in self._down:
            self._new.add(name)
        if name is not None:
            self._down.add(name)

    def _on_release(self, key: object) -> None:
        name = _key_name(key)
        if name is not None:
            self._down.discard(name)

    def is_pressed(self, key: str) -> bool:
        return key.lower() in self._down

    def just_pressed(self, key: str) -> bool:
        """Consume the press, so a held key is an event rather than a state.

        Consuming matters: the toggle key must flip once per press, not once per frame the
        key is down.
        """
        name = key.lower()
        if name in self._new:
            self._new.discard(name)
            return True
        return False

    def close(self) -> None:
        self._listener.stop()


class ScriptedKeyboard:
    """A :class:`KeyboardSource` for tests and offline runs, driven by a set of names."""

    def __init__(self, held: set[str] | None = None) -> None:
        self.held: set[str] = {k.lower() for k in (held or set())}
        self.pressed_now: set[str] = set()

    def press(self, key: str) -> None:
        name = key.lower()
        if name not in self.held:
            self.pressed_now.add(name)
        self.held.add(name)

    def release(self, key: str) -> None:
        self.held.discard(key.lower())

    def tap(self, key: str) -> None:
        """A complete press and release between two frames."""
        self.press(key)
        self.release(key)

    def is_pressed(self, key: str) -> bool:
        return key.lower() in self.held

    def just_pressed(self, key: str) -> bool:
        name = key.lower()
        if name in self.pressed_now:
            self.pressed_now.discard(name)
            return True
        return False

    def end_frame(self) -> None:
        """Drop unconsumed presses, as a real poller's next frame would."""
        self.pressed_now.clear()


def _key_name(key: object) -> str | None:
    """Normalise a pynput key to the lowercase name the config uses."""
    special = {
        "alt": "alt", "alt_gr": "altgr", "alt_l": "alt", "alt_r": "altgr",
        "ctrl": "ctrl", "ctrl_l": "ctrl", "ctrl_r": "ctrl",
        "shift": "shift", "shift_l": "shift", "shift_r": "shift",
        "space": "space", "enter": "enter", "tab": "tab", "esc": "escape",
        "left": "left", "right": "right", "up": "up", "down": "down",
    }
    char = getattr(key, "char", None)
    if isinstance(char, str) and char:
        return char.lower()
    name = getattr(key, "name", None)
    if isinstance(name, str) and name:
        return special.get(name.lower(), name.lower())
    key_name = getattr(key, "key", None)
    if isinstance(key_name, str) and key_name:
        return special.get(key_name.lower(), key_name.lower())
    return None
