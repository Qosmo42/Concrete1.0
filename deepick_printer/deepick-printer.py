#!/usr/bin/env python3
"""deepick-printer: prints what sentinel sends to a receipt printer (ESC/POS).

Runs beside the printer, on a Raspberry Pi or any machine in the same network, and asks deepick for the next
receipt: reports, problems, logins and errors, as set on curator's Überwachung page. deepick holds the question
until a receipt comes (20 seconds at most, then it is asked again), so one is here about as soon as it is made.
It only ever connects outwards over HTTPS, so the home network needs no open port and no VPN. The receipts
arrive as the bytes for the printer; this program writes them to the device and says whether that worked.
Python 3.7 or later, nothing else.

The Debian package and the Home Assistant app start it (https://github.com/deepick/deepick-printer).

  deepick-printer                 runs with the settings from the environment or /etc/deepick-printer.conf
  deepick-printer --print-test    prints a line without asking deepick: is the device right?

Settings (environment or KEY=value lines in the file DEEPICK_PRINTER_CONF names, else /etc/deepick-printer.conf):
  DEEPICK_PRINTER_URL      the address of curator, e.g. https://curator.deepick.eu
  DEEPICK_PRINTER_KEY      the printer's key from the Überwachung page (shown once)
  DEEPICK_PRINTER_DEVICE   /dev/usb/lp0 (USB), /dev/ttyUSB0 (serial, already set up) or tcp://192.168.1.50:9100 (network)

While the printer is off, out of paper or this machine offline, no receipt is fetched (one that was fetched
when the paper ran out is given back). When the printer is back, deepick hands out the newest receipt and
discards those that waited behind it for more than a few minutes.

The printer may be shared with another program on the same machine that writes to the same device. A USB
printer's device takes one writer at a time: this program opens it only to print, waits up to three minutes
while the other prints, and every receipt starts by resetting the printer (ESC @), so neither inherits the
other's settings. The other program should wait the same way when it finds the device busy.

Elsewhere (a container, another system): run it in anything that keeps a program running, with the three
settings in its environment and the device passed through.

The log names receipts by their number and errors by their kind; it never prints a receipt's content or the key.
"""
import errno
import fcntl
import http.client
import json
import os
import select
import socket
import struct
import sys
import time
import urllib.error
import urllib.request

CONF = os.environ.get("DEEPICK_PRINTER_CONF", "/etc/deepick-printer.conf")
VERSION = "1.0.1"
HOLD = 20        # seconds deepick may hold the question
PAUSE = 10       # seconds before the next one where asking again at once makes no sense


def settings():
    out = {}
    try:
        with open(CONF, encoding="utf-8") as f:
            for line in f:
                line = line.strip()
                if line and not line.startswith("#") and "=" in line:
                    k, v = line.split("=", 1)
                    out[k.strip()] = v.strip().strip('"').strip("'")
    except (FileNotFoundError, PermissionError):
        pass        # as a service: only root reads the file, and systemd has put its settings in the environment
    out.update({k: v for k, v in os.environ.items() if k.startswith("DEEPICK_PRINTER_")})
    missing = [k for k in ("DEEPICK_PRINTER_URL", "DEEPICK_PRINTER_KEY", "DEEPICK_PRINTER_DEVICE") if not out.get(k)]
    if missing:
        sys.exit("missing settings: " + ", ".join(missing) + " (see --help)")
    return out


def log(*parts):
    print(*parts, flush=True)


class NotReady(Exception):
    """The printer cannot print now (out of paper, cover open, another program has it for too long): the
    receipt goes back to deepick and is not lost."""


class Device:
    """The printer: a device file, or a network printer's raw port.

    A USB printer's device takes one writer at a time, and that is how this program shares it with others on
    the machine (a calendar that prints a morning page): it opens the device only to print or, while the
    printer could not print, every ten seconds for a moment to ask how it is; when another program has the device, it waits."""

    def __init__(self, spec):
        self.spec = spec
        self.tcp = None
        if spec.startswith("tcp://"):
            host, _, port = spec[6:].partition(":")
            self.tcp = (host, int(port or 9100))

    def ready(self):
        """None when the printer is there, else why not; asked without opening the device. A USB printer that
        is switched off has no device."""
        try:
            if self.tcp:
                socket.create_connection(self.tcp, timeout=5).close()
            elif not os.access(self.spec, os.W_OK):
                raise OSError(errno.EACCES if os.path.exists(self.spec) else errno.ENOENT, "not writable")
            return None
        except OSError as e:
            return describe(e, self.spec)

    def probe(self):
        """None when the printer can print, else why not; opens the device to ask. Another program printing
        on it right now shows that it can."""
        if self.tcp:
            return self.ready()
        try:
            fd = os.open(self.spec, os.O_WRONLY | os.O_NONBLOCK)
        except OSError as e:
            return None if e.errno == errno.EBUSY else describe(e, self.spec)
        try:
            return self.status(fd)
        finally:
            os.close(fd)

    @staticmethod
    def status(fd):
        """What a USB printer says of itself (the kernel's LPGETSTATUS): None when it can print, else why not.
        Anything that does not answer the question (a file, a serial port) counts as able."""
        try:
            byte = struct.unpack("i", fcntl.ioctl(fd, 0x060B, struct.pack("i", 0)))[0] & 0xFF
        except OSError:
            return None
        if byte & 0x20:
            return "out of paper"
        if not byte & 0x08:
            return "printer reports an error (cover open?)"
        return None

    @staticmethod
    def drained(fd):
        if not select.select([], [fd], [], 60)[1]:
            raise OSError(errno.ETIMEDOUT, "the printer takes no more data")

    def write(self, data, patience=180):
        """Writes a receipt. While another program prints on the device (EBUSY), waits for it up to
        `patience` seconds. Raises NotReady when the printer cannot print now, OSError when the write fails."""
        until = time.time() + patience
        while True:
            try:
                return self._write(data)
            except OSError as e:
                if e.errno in (errno.ENOENT, errno.ENXIO, errno.ENODEV) and not os.path.exists(self.spec) and not self.tcp:
                    raise NotReady("printer is off")       # switched off while deepick held the question
                if e.errno != errno.EBUSY:
                    raise
                if time.time() > until:
                    raise NotReady("busy: another program holds the printer")
                time.sleep(2)

    def _write(self, data):
        if self.tcp:
            try:
                s = socket.create_connection(self.tcp, timeout=15)
            except OSError as e:
                raise NotReady(describe(e, self.spec))
            with s:
                s.sendall(data)
            return
        # appended, never truncated: a device does not care, and a file standing in for one keeps every receipt.
        # Not blocking: a printer that runs out of paper midway stops taking bytes, and the receipt fails after
        # a minute without progress instead of holding this program for good.
        fd = os.open(self.spec, os.O_WRONLY | os.O_APPEND | os.O_NONBLOCK)
        try:
            state = self.status(fd)
            if state:
                raise NotReady(state)
            view = memoryview(data)
            while view:
                try:
                    view = view[os.write(fd, view[:4096]):]
                except BlockingIOError:
                    self.drained(fd)
            # The kernel's USB printer driver counts a transfer as written when it has begun, and closing the
            # device cancels it: the receipt would lack its end. Writable again means the transfer is done.
            self.drained(fd)
        finally:
            os.close(fd)


def describe(e, device):
    """An error as one line without content: its kind, its number, the device."""
    return f"{type(e).__name__} errno={getattr(e, 'errno', None)} device={device}"


def call(cfg, method, path, body=None):
    """(status, headers, bytes) of a request to deepick; raises OSError when it cannot be reached."""
    req = urllib.request.Request(cfg["DEEPICK_PRINTER_URL"].rstrip("/") + path, method=method,
                                 data=json.dumps(body).encode() if body is not None else None,
                                 headers={"Authorization": "Printer " + cfg["DEEPICK_PRINTER_KEY"], "Content-Type": "application/json",
                                          "User-Agent": "deepick-printer/" + VERSION})
    try:
        with urllib.request.urlopen(req, timeout=HOLD + 20) as r:
            return r.status, r.headers, r.read()
    except urllib.error.HTTPError as e:
        return e.code, e.headers, e.read()


def refusal(body):
    try:
        return json.loads(body).get("error", "")
    except ValueError:
        return ""


def run(cfg):
    device = Device(cfg["DEEPICK_PRINTER_DEVICE"])
    log(f"deepick-printer {VERSION}: device {device.spec}")
    wait, said, unable = PAUSE, None, False
    while True:
        # A receipt is only fetched while the printer can print. What piles up meanwhile stays with deepick,
        # which hands out the newest and discards the outdated ones when this program asks again: after a
        # weekend without paper comes one receipt, not the weekend's. Whether the printer is there is asked
        # without opening it; after it could not print (no paper), it is opened now and then to ask.
        if unable:
            time.sleep(PAUSE)
        state = device.probe() if unable else device.ready()
        unable = unable and bool(state)
        if state:
            if said != state:
                log("printer not ready:", state)
            said = state
            time.sleep(PAUSE)
            continue
        asked = time.monotonic()
        try:
            status, headers, body = call(cfg, "GET", f"/v2/sentinel/printer/jobs/next?wait={HOLD}")
        except (OSError, http.client.HTTPException) as e:
            if said != "unreachable":
                log("deepick not reached:", type(e).__name__, getattr(e, "reason", ""))
            said = "unreachable"
            time.sleep(wait)
            wait = min(60, wait * 2)
            continue
        if status == 204:
            if said:
                log("ready")
            said, wait = None, PAUSE
            if time.monotonic() - asked < 1:      # not held: never ask in a tight loop
                time.sleep(PAUSE)
            continue
        if status != 200:
            code = refusal(body)
            if said != (status, code):
                log(f"refused: HTTP {status} {code}")
            said = (status, code)
            time.sleep(300 if status in (401, 403) else PAUSE)      # a wrong or ended key does not become right by asking
            continue
        job, kind = headers.get("X-Print-Job"), headers.get("X-Print-Kind")
        try:
            device.write(body)
            result = {"status": "printed"}
            log(f"printed: job {job} ({kind}, {len(body)} bytes)")
        except NotReady as e:
            result, unable = {"status": "deferred", "reason": str(e)}, True
            log(f"given back: job {job}: {e}")
        except OSError as e:
            result = {"status": "failed", "reason": describe(e, device.spec)}
            log(f"not printed: job {job}: {result['reason']}")
        try:
            call(cfg, "POST", f"/v2/sentinel/printer/jobs/{job}", result)
        except (OSError, http.client.HTTPException) as e:
            log(f"result of job {job} not reported:", type(e).__name__)
        said, wait = None, PAUSE


def main():
    args = sys.argv[1:]
    if "--help" in args or "-h" in args:
        print(__doc__)
        return
    cfg = settings()
    if "--print-test" in args:
        Device(cfg["DEEPICK_PRINTER_DEVICE"]).write(b"\x1b@deepick-printer: der Drucker ist erreichbar.\n\n\n\n")
        return
    run(cfg)


if __name__ == "__main__":
    main()
