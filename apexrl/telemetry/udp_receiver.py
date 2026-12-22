"""UDP transport for F1 2021 telemetry.

The receiver binds a UDP socket and pumps packets into a
:class:`~apexrl.telemetry.telemetry_buffer.TelemetryBuffer` from a daemon thread.
Parsing is delegated to a caller-supplied callable so this module stays independent
of the packet format and can be reused for other F1 games by swapping the parser.

Nothing here interprets a control value: the receiver only delivers decoded frames.
"""

from __future__ import annotations

import socket
import threading
import time
from dataclasses import dataclass, field
from typing import Callable

from apexrl.telemetry.base import TelemetryFrame
from apexrl.telemetry.telemetry_buffer import TelemetryBuffer
from apexrl.utils.logging_utils import get_logger

_log = get_logger(__name__)


@dataclass
class UdpReceiverStats:
    """Counters describing the health of a UDP telemetry stream.

    ``parse_failures`` and ``datagrams_ignored`` are deliberately different things. A
    failure means the parse callable *raised*, which indicates a real defect. An
    ignored datagram means the callable handled it and chose not to publish a frame,
    which is the normal outcome for the eleven F1 2021 packet types that are not
    Motion. Conflating the two would report a healthy stream as 92% broken.
    """

    packets_received: int = 0
    bytes_received: int = 0
    frames_published: int = 0
    parse_failures: int = 0
    datagrams_ignored: int = 0
    last_packet_monotonic: float | None = None
    first_packet_monotonic: float | None = None
    started_monotonic: float = field(default_factory=time.monotonic)
    rate_hz: float = 0.0
    last_payload_size: int = 0

    def record(self, size: int) -> None:
        """Account for one received datagram."""
        now = time.monotonic()
        self.packets_received += 1
        self.bytes_received += size
        self.last_payload_size = size
        self.last_packet_monotonic = now
        if self.first_packet_monotonic is None:
            self.first_packet_monotonic = now
        elapsed = now - self.first_packet_monotonic
        if elapsed > 0:
            self.rate_hz = (self.packets_received - 1) / elapsed

    def seconds_since_last_packet(self, now: float | None = None) -> float:
        """Seconds elapsed since the last datagram, or ``inf`` if none arrived."""
        if self.last_packet_monotonic is None:
            return float("inf")
        return (now if now is not None else time.monotonic()) - self.last_packet_monotonic

    @property
    def connected(self) -> bool:
        """Whether any packet has ever been received."""
        return self.last_packet_monotonic is not None

    def summary(self) -> dict[str, object]:
        return {
            "packets_received": self.packets_received,
            "bytes_received": self.bytes_received,
            "frames_published": self.frames_published,
            "parse_failures": self.parse_failures,
            "datagrams_ignored": self.datagrams_ignored,
            "rate_hz": round(self.rate_hz, 2),
            "last_payload_size": self.last_payload_size,
        }


class UdpTelemetryReceiver:
    """Background UDP listener feeding a :class:`TelemetryBuffer`.

    Args:
        ip: Local address to bind.
        port: Local UDP port to bind. F1 2021 defaults to 20777. Pass ``0`` to let
            the OS choose an ephemeral port; read :attr:`bound_port` afterwards to
            discover what was assigned.
        parse: Callable mapping a raw datagram to a :class:`TelemetryFrame`, or to
            ``None`` when the datagram was handled but carries no frame (the normal
            case for non-Motion F1 2021 packets). Raising signals a genuine parse
            failure and is counted as one.
        buffer: Destination buffer. One is created when omitted.
        max_buffer: Frame history length for the default buffer.
        receive_buffer_bytes: ``SO_RCVBUF`` request, bytes.
        subscribe: Optional predicate ``packet_id -> bool``. When given it is
            applied by the parser, not here, so that packet-level filtering keeps
            the parse step cheap.
    """

    def __init__(
        self,
        ip: str,
        port: int,
        parse: Callable[[bytes], TelemetryFrame | None],
        *,
        buffer: TelemetryBuffer | None = None,
        max_buffer: int = 512,
        receive_buffer_bytes: int = 4 * 1024 * 1024,
    ):
        if not 0 <= int(port) <= 65535:
            raise ValueError(f"UDP port out of range: {port}")
        self.ip = ip
        self.port = int(port)
        self._parse = parse
        self.buffer = buffer if buffer is not None else TelemetryBuffer(maxlen=max_buffer)
        self.stats = UdpReceiverStats()
        self._receive_buffer_bytes = int(receive_buffer_bytes)
        self._socket: socket.socket | None = None
        self._thread: threading.Thread | None = None
        self._stop = threading.Event()
        self._running = False
        self._bind_error: str | None = None

    # ---------------------------------------------------------------- lifecycle
    def bind(self) -> None:
        """Create and bind the UDP socket.

        Raises:
            OSError: If the port cannot be bound, typically because another process
                (for example a second copy of APEXRL) already holds it.
        """
        if self._socket is not None:
            return
        sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        try:
            sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            try:
                sock.setsockopt(
                    socket.SOL_SOCKET, socket.SO_RCVBUF, self._receive_buffer_bytes
                )
            except OSError as exc:  # pragma: no cover - platform dependent
                _log.debug("Could not raise SO_RCVBUF: %s", exc)
            sock.bind((self.ip, self.port))
            sock.settimeout(0.2)
        except OSError:
            sock.close()
            raise
        self._socket = sock
        # Reflect the port the OS actually assigned when an ephemeral 0 was requested.
        self.port = int(sock.getsockname()[1])
        _log.info("UDP telemetry socket bound to %s:%d", self.ip, self.port)

    def start(self) -> None:
        """Bind if needed and start the receive thread. Idempotent."""
        if self._running:
            return
        if self._socket is None:
            self.bind()
        self._stop.clear()
        self._thread = threading.Thread(
            target=self._run, name="apexrl-udp-receiver", daemon=True
        )
        self._thread.start()
        self._running = True
        _log.info("UDP receive thread started (daemon, target %s:%d)", self.ip, self.port)

    def stop(self, timeout_s: float = 2.0) -> None:
        """Signal the receive thread to stop and wait for it to exit."""
        if not self._running:
            return
        self._stop.set()
        if self._thread is not None:
            self._thread.join(timeout=timeout_s)
            self._thread = None
        self._running = False
        _log.info("UDP receive thread stopped after %d packets", self.stats.packets_received)

    def close(self) -> None:
        """Stop the thread and close the socket."""
        self.stop()
        if self._socket is not None:
            try:
                self._socket.close()
            finally:
                self._socket = None

    def __enter__(self) -> "UdpTelemetryReceiver":
        self.start()
        return self

    def __exit__(self, *exc_info: object) -> None:
        self.close()

    # -------------------------------------------------------------- receive loop
    def _run(self) -> None:
        assert self._socket is not None
        sock = self._socket
        # Large enough for F1 2021's biggest packet (1464 bytes) with headroom.
        chunk_size = 4096
        while not self._stop.is_set():
            try:
                payload, _addr = sock.recvfrom(chunk_size)
            except socket.timeout:
                continue
            except OSError:
                if self._stop.is_set():
                    break
                _log.exception("UDP receive error; continuing")
                continue

            self.stats.record(len(payload))
            try:
                frame = self._parse(payload)
            except Exception:  # noqa: BLE001 - a bad packet must not kill the loop
                self.stats.parse_failures += 1
                if self.stats.parse_failures <= 5:
                    _log.exception("Telemetry parse raised; packet dropped")
                continue
            if frame is None:
                # Decoded fine, just nothing to publish (e.g. any non-Motion packet).
                self.stats.datagrams_ignored += 1
                continue
            self.stats.frames_published += 1
            self.buffer.push(frame)

    # ------------------------------------------------------------------ polling
    def wait_for_first_packet(self, timeout_s: float, poll_s: float = 0.25) -> bool:
        """Block until the first datagram arrives or the timeout expires.

        Args:
            timeout_s: Maximum time to wait, seconds.
            poll_s: Polling interval, seconds.

        Returns:
            ``True`` if a packet arrived within the timeout.
        """
        deadline = time.monotonic() + timeout_s
        while time.monotonic() < deadline:
            if self.stats.packets_received > 0:
                return True
            time.sleep(poll_s)
        return self.stats.packets_received > 0

    def wait_for_frames(
        self, count: int, timeout_s: float, poll_s: float = 0.1
    ) -> bool:
        """Block until at least ``count`` frames have been published.

        Args:
            count: Required number of published frames.
            timeout_s: Maximum time to wait, seconds.
            poll_s: Polling interval, seconds.

        Returns:
            ``True`` if the target was reached within the timeout.
        """
        deadline = time.monotonic() + timeout_s
        while time.monotonic() < deadline:
            if self.stats.frames_published >= count:
                return True
            time.sleep(poll_s)
        return self.stats.frames_published >= count

    def is_stale(self, stale_after_s: float) -> bool:
        """Whether no datagram has arrived within ``stale_after_s``."""
        return self.stats.seconds_since_last_packet() > stale_after_s

    def latest_frame(self) -> TelemetryFrame | None:
        """Newest frame in the buffer, or ``None``."""
        return self.buffer.latest

    @property
    def connected(self) -> bool:
        """Whether a packet has been received and the thread is running."""
        return self._running and self.stats.packets_received > 0

    @property
    def running(self) -> bool:
        return self._running

    @property
    def bound_port(self) -> int:
        """The port actually bound, which differs from the request when 0 was passed."""
        if self._socket is None:
            return self.port
        return int(self._socket.getsockname()[1])

    def describe(self) -> str:
        return (
            f"UdpTelemetryReceiver({self.ip}:{self.port}, running={self._running}, "
            f"packets={self.stats.packets_received}, rate={self.stats.rate_hz:.1f} Hz)"
        )
